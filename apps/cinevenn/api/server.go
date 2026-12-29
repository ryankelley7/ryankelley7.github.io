package main

import (
	"bytes"
	"cmp"
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"firebase.google.com/go/v4/auth"
)

// refusal is an answer that isn't what was asked for. SPEC.md lists the codes, which the page knows.
type refusal struct {
	status int
	code   string
}

func (r refusal) Error() string { return r.code }

var (
	errSignIn = refusal{http.StatusUnauthorized, "sign-in"}
	// This one means that joining comes first. Its name is from when that took an invite.
	errInviteNeeded    = refusal{http.StatusForbidden, "invite-needed"}
	errInviteInvalid   = refusal{http.StatusNotFound, "invite-invalid"}
	errAlreadyJoined   = refusal{http.StatusConflict, "already-joined"}
	errOwnInvite       = refusal{http.StatusConflict, "own-invite"}
	errBadName         = refusal{http.StatusBadRequest, "bad-name"}
	errBadUsername     = refusal{http.StatusBadRequest, "bad-username"}
	errUsernameTaken   = refusal{http.StatusConflict, "username-taken"}
	errOwnUsername     = refusal{http.StatusConflict, "own-username"}
	errTooManyRequests = refusal{http.StatusConflict, "too-many-requests"}
	errBadMark         = refusal{http.StatusBadRequest, "bad-mark"}
	errBadGenres       = refusal{http.StatusBadRequest, "bad-genres"}
	errBadRequest      = refusal{http.StatusBadRequest, "bad-request"}
	errNoFriends       = refusal{http.StatusBadRequest, "no-friends"}
	errNotFound        = refusal{http.StatusNotFound, "not-found"}
	errMarksFull       = refusal{http.StatusConflict, "marks-full"}
	errPartyFull       = refusal{http.StatusConflict, "party-full"}
	errTooManyParties  = refusal{http.StatusConflict, "too-many-parties"}
	errSlowDown        = refusal{http.StatusTooManyRequests, "slow-down"}
	errMovieData       = refusal{http.StatusServiceUnavailable, "movie-data"}
	errServer          = refusal{http.StatusInternalServerError, "server"}
)

type server struct {
	settings
	auth     *auth.Client
	accounts *accounts
	store    *store
	library  *library
	pace     *pace
}

// account is who sent a request, as their verified ID token says. Their email address is verified too.
type account struct {
	uid     string
	address string // a fingerprint of their email address
	token   string
	since   time.Time // when they signed in
}

func (s *server) handler() http.Handler {
	mux := http.NewServeMux()
	// Someone who hasn't joined yet can ask only these.
	mux.HandleFunc("GET /api/invites/{code}", s.signedIn(s.getInvite))
	mux.HandleFunc("POST /api/me", s.signedIn(s.join))

	mux.HandleFunc("GET /api/me", s.joined(s.getMe))
	mux.HandleFunc("POST /api/me/invite", s.joined(s.newInvite))
	mux.HandleFunc("PUT /api/me/username", s.joined(s.putUsername))
	mux.HandleFunc("PUT /api/me/taste", s.joined(s.putTaste))
	mux.HandleFunc("GET /api/starters", s.joined(s.getStarters))
	mux.HandleFunc("POST /api/invites/{code}/accept", s.joined(s.acceptInvite))
	mux.HandleFunc("GET /api/friends/{id}", s.joined(s.getFriend))
	mux.HandleFunc("DELETE /api/friends/{id}", s.joined(s.deleteFriend))
	mux.HandleFunc("POST /api/requests", s.joined(s.sendRequest))
	mux.HandleFunc("POST /api/requests/{id}/accept", s.joined(s.acceptRequest))
	mux.HandleFunc("DELETE /api/requests/{id}", s.joined(s.deleteRequest))
	mux.HandleFunc("GET /api/genres", s.joined(s.getGenres))
	mux.HandleFunc("GET /api/deck", s.joined(s.getDeck))
	mux.HandleFunc("GET /api/search", s.joined(s.getSearch))
	mux.HandleFunc("GET /api/marks", s.joined(s.getMarks))
	mux.HandleFunc("PUT /api/marks/{movie}", s.joined(s.putMark))
	mux.HandleFunc("DELETE /api/marks/{movie}", s.joined(s.deleteMark))
	mux.HandleFunc("GET /api/matches", s.joined(s.getMatches))
	mux.HandleFunc("GET /api/parties", s.joined(s.getParties))
	mux.HandleFunc("POST /api/parties", s.joined(s.startParty))
	mux.HandleFunc("GET /api/parties/{id}", s.joined(s.getParty))
	mux.HandleFunc("GET /api/parties/{id}/news", s.joined(s.getPartyNews))
	mux.HandleFunc("DELETE /api/parties/{id}", s.joined(s.leaveParty))
	mux.HandleFunc("GET /api/movies/{movie}/where", s.joined(s.getPlaces))

	mux.HandleFunc("/", s.signedIn(func(http.ResponseWriter, *http.Request, account) error { return errNotFound }))
	return s.allowPages(mux)
}

// allowPages lets a page from an allowed address read the answers, errors included. The browser keeps
// them from every other page.
func (s *server) allowPages(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		header := w.Header()
		header.Add("Vary", "Origin")
		if origin := r.Header.Get("Origin"); slices.Contains(s.origins, origin) {
			header.Set("Access-Control-Allow-Origin", origin)
			header.Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE")
			header.Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
			header.Set("Access-Control-Max-Age", "7200")
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// signedIn passes on a request with a valid ID token. Every other route goes through it too.
func (s *server) signedIn(next func(http.ResponseWriter, *http.Request, account) error) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		who, err := s.whoIs(r)
		if err == nil && !s.pace.allows(who.uid, costOf(r.Pattern)) {
			err = errSlowDown
		}
		if err == nil {
			err = next(w, r.WithContext(s.pace.paidBy(r.Context(), who.uid)), who)
		}
		if err != nil {
			refuse(w, r, err)
		}
	}
}

// joined passes on a request from someone who has an account.
func (s *server) joined(next func(http.ResponseWriter, *http.Request, person) error) http.HandlerFunc {
	return s.signedIn(func(w http.ResponseWriter, r *http.Request, who account) error {
		me, err := s.store.person(r.Context(), who.uid)
		if err == errInviteNeeded {
			// The page asks for a name next, so this is the time to say that they have to sign in again.
			err = cmp.Or(s.startsAfresh(r.Context(), who, r.URL.Query().Get("account") == "old"), err)
		} else if err == nil {
			err = s.keepsAddress(r.Context(), who, me)
		}
		if err != nil {
			return err
		}
		return next(w, r, me)
	})
}

// startsAfresh lets someone new go on only with an account that this sign-in of theirs has made (E20 in
// SPEC.md). It removes any other one, which holds nothing of CineVenn's yet, and returns errSignIn: signing
// in again makes a new one. The page can say that the account is old, because Firebase told it so.
func (s *server) startsAfresh(ctx context.Context, who account, old bool) error {
	if !old {
		if isNew, err := s.accounts.isNew(ctx, who); isNew || err != nil {
			return err
		}
	}
	// They may have joined meanwhile, in another browser.
	if _, err := s.store.person(ctx, who.uid); err != errInviteNeeded {
		return err
	}
	return cmp.Or(s.accounts.remove(ctx, who), error(errSignIn))
}

// keepsAddress lets a person go on only while their account has the address they joined with, because that is
// whose account it is (E17 in SPEC.md). One that has another address by now is removed as in startsAfresh, so
// whoever signs in with that address starts with an account of their own. What the person saved isn't touched.
func (s *server) keepsAddress(ctx context.Context, who account, me person) error {
	joinedWith := me.Address
	if joinedWith == "" {
		// They joined before the API kept it.
		var err error
		if joinedWith, err = s.store.keepAddress(ctx, who.uid, who.address); err != nil {
			return err
		}
	}
	if joinedWith == who.address {
		return nil
	}
	if err := s.accounts.remove(ctx, who); err != nil {
		return err
	}
	// Firebase no longer lists the account, so this is how to find what the person saved.
	log.Printf("Removed the Firebase account %s, which had another address than its person joined with", who.uid)
	return errSignIn
}

func (s *server) whoIs(r *http.Request) (account, error) {
	token, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
	if !ok {
		return account{}, errSignIn
	}
	verified, err := s.auth.VerifyIDToken(r.Context(), token)
	if err != nil {
		// Google's keys could not be fetched. The token may be fine, so asking to sign in again would not help.
		if auth.IsCertificateFetchFailed(err) {
			return account{}, err
		}
		return account{}, errSignIn
	}
	// Anyone can make an account with a password for someone else's address, by asking Firebase itself. The
	// address's owner later gets that same account, so until then nothing may be done with it.
	email, _ := verified.Claims["email"].(string)
	if checked, _ := verified.Claims["email_verified"].(bool); !checked || email == "" {
		return account{}, errInviteNeeded
	}
	return account{verified.UID, fingerprint(verified.UID, email), token, time.Unix(verified.AuthTime, 0)}, nil
}

// refuse sends the error's code. An error without one is this server's own, so only the log says what it is.
func refuse(w http.ResponseWriter, r *http.Request, err error) {
	var known refusal
	switch {
	case errors.As(err, &known):
	case errors.Is(err, errNoMovie):
		known = errNotFound
	case errors.Is(err, errTMDB):
		log.Printf("%s: %v", r.Pattern, err)
		known = errMovieData
	default:
		if r.Context().Err() == nil {
			log.Printf("%s: %v", r.Pattern, err)
		}
		known = errServer
	}
	_ = reply(w, r, known.status, map[string]string{"error": known.code})
}

// reply sends a JSON answer, compressed when it is long enough for that to matter.
func reply(w http.ResponseWriter, r *http.Request, status int, answer any) error {
	body, err := json.Marshal(answer)
	if err != nil {
		return err
	}
	header := w.Header()
	header.Set("Content-Type", "application/json")
	header.Set("X-Content-Type-Options", "nosniff")
	// Every answer is about one person.
	header.Set("Cache-Control", "no-store")
	if len(body) > 1400 && strings.Contains(r.Header.Get("Accept-Encoding"), "gzip") {
		var short bytes.Buffer
		writer := gzip.NewWriter(&short)
		_, _ = writer.Write(body)
		_ = writer.Close()
		header.Set("Content-Encoding", "gzip")
		body = short.Bytes()
	}
	header.Set("Content-Length", strconv.Itoa(len(body)))
	w.WriteHeader(status)
	_, _ = w.Write(body)
	return nil
}

func done(w http.ResponseWriter) error {
	w.WriteHeader(http.StatusNoContent)
	return nil
}

// read reads a small JSON body. Whatever can't be read stays empty, and the check of its values refuses it.
func read(w http.ResponseWriter, r *http.Request, into any) {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 4096))
	if err == nil {
		_ = json.Unmarshal(body, into)
	}
}

// movieID reads a movie's id from the address.
func movieID(r *http.Request) (int, error) {
	id, err := strconv.ParseInt(r.PathValue("movie"), 10, 32)
	if err != nil || id < 1 {
		return 0, errNotFound
	}
	return int(id), nil
}
