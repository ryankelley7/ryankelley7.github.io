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

// markedAnswer is a movie in one of the person's own lists. Nobody else's answer holds an opinion.
type markedAnswer struct {
	movieAnswer
	Opinion string `json:"opinion,omitempty"`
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
	answer := map[string][]markedAnswer{}
	for _, kind := range kinds {
		answer[kind] = []markedAnswer{}
		for _, m := range answers(inOrder(all[0].newest(kind), details)) {
			answer[kind] = append(answer[kind], markedAnswer{m, all[0][m.ID].opinion})
		}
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
	if read(w, r, &sent); !slices.Contains(saved, sent.Mark) {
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
func (s *server) setMark(w http.ResponseWriter, r *http.Request, me person, id int, word string) error {
	before, err := s.store.setMark(r.Context(), me.ID, id, word)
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
	markedAnswer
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
			mark, ok := all[0][m.ID]
			answer := foundAnswer{markedAnswer: markedAnswer{m.answer(), mark.opinion}}
			if ok {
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

// cardAnswer is a movie in the deck.
type cardAnswer struct {
	movieAnswer
	Because *reason `json:"because,omitempty"`
}

// getDeck deals the movies that friends want first, and then those that fit the person's taste. In a party
// the others in it take the place of the friends, and everyone's taste counts.
func (s *server) getDeck(w http.ResponseWriter, r *http.Request, me person) error {
	genre, used, err := deckQuery(r)
	if err != nil {
		return err
	}
	var others []person
	id := r.URL.Query().Get("party")
	if id == "" {
		others, err = s.store.friendsOf(r.Context(), me)
	} else {
		var in party
		var people map[string]person
		in, people, err = s.partyOf(r.Context(), me, id)
		others = othersAmong(me, in, people)
	}
	if err != nil {
		return err
	}
	all, err := s.store.marksOf(r.Context(), idsOf(append([]person{me}, others...))...)
	if err != nil {
		return err
	}
	for id := range all[0] {
		used[id] = true
	}
	audience := []viewer{{me.Genres, all[0]}}
	for index, theirs := range all[1:] {
		// A friend outside a party adds only what they want.
		if id == "" {
			break
		}
		audience = append(audience, viewer{others[index].Genres, theirs.shared()})
		// It can't become a match any more. The person is not told that it is missing, or why.
		for id, mark := range theirs {
			if mark.kind != want {
				used[id] = true
			}
		}
	}
	wanted, err := s.wantedByFriends(r.Context(), all[1:], genre, used)
	if err != nil {
		return err
	}
	deck := make([]cardAnswer, 0, deckSize)
	for _, m := range answers(wanted) {
		deck = append(deck, cardAnswer{movieAnswer: m})
	}
	if len(deck) < deckSize {
		cards, err := s.library.pick(r.Context(), audience, genre, deckSize-len(deck), used)
		for _, card := range cards {
			deck = append(deck, cardAnswer{card.movie.answer(), card.because})
		}
		// Without all of TMDB's lists, what friends want still shows from its saved details, and so does the
		// part of the lists that came.
		if err != nil && len(deck) == 0 {
			return err
		}
		if err != nil && r.Context().Err() == nil {
			log.Printf("%s goes on without all of TMDB's lists: %v", r.Pattern, err)
		}
	}
	return reply(w, r, http.StatusOK, map[string]any{"movies": deck})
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
	failures := 0
	enough := time.Now().Add(refreshTime)
	// What is left of the time to ask where to watch them. Fetching details takes none of it, and ends in
	// time for it.
	left := homeTime
	for some := range slices.Chunk(ids, 100) {
		details, err := s.library.detailsWithin(ctx, some, time.Until(enough)-left)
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
			begin := time.Now()
			limited, stop := context.WithTimeout(ctx, left)
			home, failed, _ := s.library.atHome(limited, few, false)
			stop()
			left = max(0, left-time.Since(begin))
			if failures += failed; failures >= refreshFailures {
				// TMDB counts as down. This keeps the rest from asking it too.
				left = 0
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
	skipped, err := idList(query.Get("skip"))
	if err != nil {
		return 0, nil, err
	}
	skip = map[int]bool{}
	for _, id := range skipped {
		skip[id] = true
	}
	return genre, skip, nil
}

// idList reads ids with commas between them.
func idList(text string) (ids []int, err error) {
	for one := range strings.SplitSeq(text, ",") {
		if one == "" {
			continue
		}
		id, err := strconv.Atoi(one)
		if err != nil {
			return nil, errBadRequest
		}
		ids = append(ids, id)
	}
	return ids, nil
}
