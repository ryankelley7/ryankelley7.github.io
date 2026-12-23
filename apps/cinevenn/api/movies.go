package main

import (
	"net/http"
	"slices"
	"strconv"
	"strings"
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

const deckSize = 20

func (s *server) getDeck(w http.ResponseWriter, r *http.Request, me person) error {
	genre, used, err := deckQuery(r)
	if err != nil {
		return err
	}
	all, err := s.store.marksOf(r.Context(), me.ID)
	if err != nil {
		return err
	}
	for id := range all[0] {
		used[id] = true
	}
	deck, err := s.library.popular(r.Context(), genre, deckSize, used)
	if err != nil {
		return err
	}
	return reply(w, r, http.StatusOK, map[string]any{"movies": answers(deck)})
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
