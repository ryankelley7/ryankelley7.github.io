package main

import (
	"context"
	"net/http"
	"slices"
	"strings"
)

// sessionAnswer is the Session of SPEC.md's contract: a matching session as one person in it may see it.
type sessionAnswer struct {
	ID      string         `json:"id"`
	Host    named          `json:"host"`
	Others  []memberAnswer `json:"others"`
	Missing int            `json:"missing"`
	Joined  bool           `json:"joined"`
	Invite  string         `json:"invite,omitempty"`
}

type memberAnswer struct {
	named
	Joined bool `json:"joined"`
}

// companyOf returns the others in this session that this person may see, by name, and how many there are
// besides them. Someone who was asked and hasn't joined has agreed to nothing yet, so only their own
// friends see them. An account that was deleted counts as gone.
func companyOf(me person, in session, people map[string]person) (others []person, missing int) {
	for _, id := range in.Members {
		other, ok := people[id]
		switch {
		case !ok || id == me.ID:
		case in.hasJoined(id) || friends(me, other):
			others = append(others, other)
		default:
			missing++
		}
	}
	slices.SortFunc(others, byName)
	return others, missing
}

// answerFor returns nil for a session whose host's account was deleted, because nobody could end it.
func answerFor(me person, in session, people map[string]person) *sessionAnswer {
	host, ok := people[in.Host]
	if !ok {
		return nil
	}
	others, missing := companyOf(me, in, people)
	answer := &sessionAnswer{ID: in.ID, Host: host.named(), Others: make([]memberAnswer, len(others)), Missing: missing, Joined: in.hasJoined(me.ID)}
	for index, other := range others {
		answer.Others[index] = memberAnswer{other.named(), in.hasJoined(other.ID)}
	}
	if in.Host == me.ID {
		answer.Invite = in.Invite
	}
	return answer
}

func (s *server) getSessions(w http.ResponseWriter, r *http.Request, me person) error {
	mine, err := s.store.sessionsOf(r.Context(), me.ID)
	if err != nil {
		return err
	}
	var ids []string
	for _, one := range mine {
		ids = append(ids, one.Members...)
	}
	slices.Sort(ids)
	people, err := s.store.peopleOf(r.Context(), slices.Compact(ids))
	if err != nil {
		return err
	}
	all := []*sessionAnswer{}
	for _, one := range mine {
		if answer := answerFor(me, one, people); answer != nil {
			all = append(all, answer)
		}
	}
	return reply(w, r, http.StatusOK, map[string]any{"sessions": all})
}

func (s *server) startSession(w http.ResponseWriter, r *http.Request, me person) error {
	var sent struct {
		With []string `json:"with"`
	}
	read(w, r, &sent)
	slices.Sort(sent.With)
	ids := slices.Compact(sent.With)
	if len(ids) >= maxMembers {
		return errSessionFull
	}
	if _, err := s.store.friendsWith(r.Context(), me, ids); err != nil {
		return err
	}
	started, isNew, err := s.store.startSession(r.Context(), me.ID, ids)
	if err != nil {
		return err
	}
	status := http.StatusOK
	if isNew {
		status = http.StatusCreated
	}
	return s.sendSession(w, r, status, me, started)
}

func (s *server) sendSession(w http.ResponseWriter, r *http.Request, status int, me person, in session) error {
	people, err := s.store.peopleOf(r.Context(), in.Members)
	if err != nil {
		return err
	}
	answer := answerFor(me, in, people)
	if answer == nil {
		return errNotFound
	}
	return reply(w, r, status, answer)
}

// getSession answers with what the group wants too, once this person has joined.
func (s *server) getSession(w http.ResponseWriter, r *http.Request, me person) error {
	in, err := s.store.session(r.Context(), me.ID, r.PathValue("id"))
	if err != nil {
		return err
	}
	people, err := s.store.peopleOf(r.Context(), in.Members)
	if err != nil {
		return err
	}
	answer := struct {
		*sessionAnswer
		*comparison
	}{sessionAnswer: answerFor(me, in, people)}
	if answer.sessionAnswer == nil {
		return errNotFound
	}
	if answer.Joined {
		answer.comparison = &comparison{[]movieAnswer{}, []almostAnswer{}}
		// What one person wants alone is no match.
		if others, _ := companyOf(me, in, people); len(others) > 0 {
			if answer.comparison, err = s.compare(r.Context(), append([]person{me}, others...)); err != nil {
				return err
			}
		}
	}
	return reply(w, r, http.StatusOK, answer)
}

// othersIn returns whose marks and taste count in this session besides this person's own.
func (s *server) othersIn(ctx context.Context, me person, id string) ([]person, error) {
	in, err := s.store.session(ctx, me.ID, id)
	if err != nil {
		return nil, err
	}
	people, err := s.store.peopleOf(ctx, in.Members)
	if err != nil {
		return nil, err
	}
	if _, ok := people[in.Host]; !ok || !in.hasJoined(me.ID) {
		return nil, errNotFound
	}
	others, _ := companyOf(me, in, people)
	return others, nil
}

func (s *server) joinSession(w http.ResponseWriter, r *http.Request, me person) error {
	id := r.PathValue("id")
	if err := s.store.joinSession(r.Context(), me.ID, id); err != nil {
		return err
	}
	in, err := s.store.session(r.Context(), me.ID, id)
	if err != nil {
		return err
	}
	return s.sendSession(w, r, http.StatusOK, me, in)
}

// leaveSession answers the same for a session that this person isn't in, because then nothing is left to do.
func (s *server) leaveSession(w http.ResponseWriter, r *http.Request, me person) error {
	if err := s.store.leaveSession(r.Context(), me.ID, r.PathValue("id")); err != nil && err != errNotFound {
		return err
	}
	return done(w)
}

// byName is the order in which people are listed.
func byName(a, b person) int {
	if order := strings.Compare(strings.ToLower(a.Name), strings.ToLower(b.Name)); order != 0 {
		return order
	}
	return strings.Compare(a.ID, b.ID)
}
