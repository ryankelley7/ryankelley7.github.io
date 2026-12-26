package main

import (
	"cmp"
	"context"
	"log"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"
)

// movieAnswer is the Movie of SPEC.md's contract.
type movieAnswer struct {
	ID       int      `json:"id"`
	Title    string   `json:"title"`
	Year     *int     `json:"year"`
	Poster   *string  `json:"poster"`
	Genres   []string `json:"genres"`
	Overview string   `json:"overview"`
	Rating   float64  `json:"rating"`
}

func (m movie) answer() movieAnswer {
	answer := movieAnswer{ID: m.ID, Title: m.Title, Genres: make([]string, len(m.Genres)), Overview: m.Overview, Rating: m.Rating}
	if m.Year != 0 {
		answer.Year = &m.Year
	}
	if m.Poster != "" {
		poster := "https://image.tmdb.org/t/p/w500" + m.Poster
		answer.Poster = &poster
	}
	for index, genre := range m.Genres {
		answer.Genres[index] = genre.Name
	}
	return answer
}

func answers(movies []movie) []movieAnswer {
	all := make([]movieAnswer, len(movies))
	for index, m := range movies {
		all[index] = m.answer()
	}
	return all
}

// inOrder returns the details of these movies in the order of the ids. A movie nothing is known about
// has only its id, so that its mark can still be cleared.
func inOrder(ids []int, details map[int]movie) []movie {
	movies := make([]movie, len(ids))
	for index, id := range ids {
		movies[index] = details[id]
		movies[index].ID = id
	}
	return movies
}

func (s *server) getMarks(w http.ResponseWriter, r *http.Request, me person) error {
	all, err := s.store.marksOf(r.Context(), me.ID)
	if err != nil {
		return err
	}
	details, err := s.library.details(r.Context(), slices.Concat(all[0].newest(want), all[0].newest(seen), all[0].newest(no)))
	if err != nil {
		return err
	}
	answer := map[string][]movieAnswer{}
	for _, kind := range kinds {
		answer[kind] = answers(inOrder(all[0].newest(kind), details))
	}
	return reply(w, r, http.StatusOK, answer)
}

func (s *server) putMark(w http.ResponseWriter, r *http.Request, me person) error {
	id, err := movieID(r)
	if err != nil {
		return err
	}
	var sent struct {
		Mark string `json:"mark"`
	}
	if read(w, r, &sent); !slices.Contains(kinds, sent.Mark) {
		return errBadMark
	}
	if err := s.library.keep(r.Context(), id); err != nil {
		return err
	}
	return s.setMark(w, r, me, id, sent.Mark)
}

func (s *server) deleteMark(w http.ResponseWriter, r *http.Request, me person) error {
	id, err := movieID(r)
	if err != nil {
		return err
	}
	if _, err := s.store.setMark(r.Context(), me.ID, id, ""); err != nil {
		return err
	}
	return done(w)
}

// setMark answers with the mark that this one replaced, so that the page can put it back.
func (s *server) setMark(w http.ResponseWriter, r *http.Request, me person, id int, kind string) error {
	before, err := s.store.setMark(r.Context(), me.ID, id, kind)
	if err != nil {
		return err
	}
	answer := map[string]*string{"before": nil}
	if before != "" {
		answer["before"] = &before
	}
	return reply(w, r, http.StatusOK, answer)
}

func (s *server) getGenres(w http.ResponseWriter, r *http.Request, _ person) error {
	all, err := s.library.allGenres(r.Context())
	if err != nil {
		return err
	}
	return reply(w, r, http.StatusOK, map[string][]genre{"genres": all})
}

type foundAnswer struct {
	movieAnswer
	Mark *string `json:"mark"`
}

// longestSearch is longer than any title a person types.
const longestSearch = 200

func (s *server) getSearch(w http.ResponseWriter, r *http.Request, me person) error {
	found := []foundAnswer{}
	if text := strings.TrimSpace(r.URL.Query().Get("q")); text != "" && len(text) <= longestSearch {
		movies, err := s.library.search(r.Context(), text)
		if err != nil {
			return err
		}
		all, err := s.store.marksOf(r.Context(), me.ID)
		if err != nil {
			return err
		}
		for _, m := range movies {
			answer := foundAnswer{movieAnswer: m.answer()}
			if mark, ok := all[0][m.ID]; ok {
				answer.Mark = &mark.kind
			}
			found = append(found, answer)
		}
	}
	return reply(w, r, http.StatusOK, map[string][]foundAnswer{"movies": found})
}

func (s *server) getPlaces(w http.ResponseWriter, r *http.Request, _ person) error {
	id, err := movieID(r)
	if err != nil {
		return err
	}
	found, err := s.library.placesOf(r.Context(), id)
	if err != nil {
		return err
	}
	var link *string
	if found.link != "" && len(found.stream)+len(found.rent) > 0 {
		link = &found.link
	}
	return reply(w, r, http.StatusOK, map[string]any{"stream": found.stream, "rent": found.rent, "link": link})
}

const deckSize = 20

// getDeck deals the movies that friends want first, and then the popular ones.
func (s *server) getDeck(w http.ResponseWriter, r *http.Request, me person) error {
	genre, used, err := deckQuery(r)
	if err != nil {
		return err
	}
	theirs, err := s.store.friendsOf(r.Context(), me)
	if err != nil {
		return err
	}
	uids := []string{me.ID}
	for _, friend := range theirs {
		uids = append(uids, friend.ID)
	}
	all, err := s.store.marksOf(r.Context(), uids...)
	if err != nil {
		return err
	}
	for id := range all[0] {
		used[id] = true
	}
	deck, err := s.wantedByFriends(r.Context(), all[1:], genre, used)
	if err != nil {
		return err
	}
	if len(deck) < deckSize {
		popular, err := s.library.popular(r.Context(), genre, deckSize-len(deck), used)
		deck = append(deck, popular...)
		// Without all of TMDB's list, what friends want still shows from its saved details, and so does the
		// part of the list that came.
		if err != nil && len(deck) == 0 {
			return err
		}
		if err != nil && r.Context().Err() == nil {
			log.Printf("%s goes on without all popular movies: %v", r.Pattern, err)
		}
	}
	return reply(w, r, http.StatusOK, map[string]any{"movies": answers(deck)})
}

// wantedByFriends returns up to one deck of movies that these friends want, that can be watched at home
// and that aren't in `used`, and adds them to it. The movies that the most friends want come first, then
// the newest marks. One without details is left out, because a card with nothing on it helps nobody.
func (s *server) wantedByFriends(ctx context.Context, theirs []marks, genre int, used map[int]bool) ([]movie, error) {
	wanted := wantedBy(theirs)
	newest := map[int]time.Time{}
	var ids []int
	for id, who := range wanted {
		if used[id] {
			continue
		}
		ids = append(ids, id)
		for _, friend := range who {
			if at := theirs[friend][id].at; at.After(newest[id]) {
				newest[id] = at
			}
		}
	}
	slices.SortFunc(ids, func(a, b int) int {
		return cmp.Or(len(wanted[b])-len(wanted[a]), newest[b].Compare(newest[a]), a-b)
	})

	var deck []movie
	enough := time.Now().Add(refreshTime)
	limited, stop := context.WithDeadline(ctx, enough)
	defer stop()
	for some := range slices.Chunk(ids, 100) {
		details, err := s.library.details(ctx, some)
		if err != nil {
			return nil, err
		}
		var fitting []movie
		for _, id := range some {
			if m, ok := details[id]; ok && (genre == 0 || m.hasGenre(genre)) {
				fitting = append(fitting, m)
			}
		}
		for few := range slices.Chunk(fitting, deckSize) {
			home, err := s.library.atHome(limited, few)
			if err != nil && limited.Err() == nil {
				log.Printf("a deck goes on without some of what friends want: %v", err)
				// TMDB counts as down. This keeps the rest from asking it too.
				stop()
			}
			for _, m := range home {
				used[m.ID] = true
				if deck = append(deck, m); len(deck) == deckSize {
					return deck, nil
				}
			}
		}
		if time.Now().After(enough) {
			break
		}
	}
	return deck, nil
}

// deckQuery reads the genre, 0 for any, and the movies to leave out.
func deckQuery(r *http.Request) (genre int, skip map[int]bool, err error) {
	query := r.URL.Query()
	if text := query.Get("genre"); text != "" {
		if genre, err = strconv.Atoi(text); err != nil || genre < 1 {
			return 0, nil, errBadRequest
		}
	}
	skip = map[int]bool{}
	for text := range strings.SplitSeq(query.Get("skip"), ",") {
		if text == "" {
			continue
		}
		id, err := strconv.Atoi(text)
		if err != nil {
			return 0, nil, errBadRequest
		}
		skip[id] = true
	}
	return genre, skip, nil
}
