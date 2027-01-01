package main

import (
	"errors"
	"math"
	"slices"
	"testing"
	"time"
)

// The same inputs give the same score regardless of query order or how old the movie is.
func TestScore(t *testing.T) {
	for _, test := range []struct {
		m          movie
		preference float64
		adjusted   float64
		score      float64
	}{
		{movie{}, 0, 6.5, 26.875},
		{movie{Rating: 10}, 0, 6.5, 26.875},
		{movie{Votes: 99999}, 0, 6.5, 56.875},
		{movie{Votes: 999, Popularity: 100}, 1, 6.5, 58.625},
		{movie{Votes: 500, Rating: 8.5}, 0, 7.5, 49.32402635520347},
		{movie{Votes: 500, Rating: 1}, -4, 3.75, 16.199026355203475},
		{movie{Votes: 999999, Rating: 10}, 6, 9.998250872814465, 90},
	} {
		got := rank(test.m, test.preference)
		if math.Abs(got.adjusted-test.adjusted) > 1e-9 || math.Abs(got.score-test.score) > 1e-9 {
			t.Errorf("%+v gave adjusted %v and score %v, want %v and %v", test.m, got.adjusted, got.score, test.adjusted, test.score)
		}
	}
}

func TestMix(t *testing.T) {
	film := func(id, votes int, rating, preference float64) candidate {
		return rank(movie{ID: id, Votes: votes, Rating: rating, Language: "en"}, preference)
	}
	all := []candidate{
		film(10, 10000, 7, 0), film(7, 10000, 7, 0), film(4, 10000, 7, 0), film(1, 10000, 7, 0),
		film(9, 1000, 6.5, 0.41), film(5, 1000, 7, 0.4), film(2, 1000, 6.5, 0.8),
		film(8, 1000, 9.5, 0), film(3, 5000, 9, 0), film(6, 999, 7, 0),
	}
	same(t, "ten places, close tastes, adjusted rating and ties", mix(slices.Clone(all), 20), from(1, 10))
	same(t, "part of a deck", mix(slices.Clone(all), 3), from(1, 3))
	same(t, "personal taste at a tenth", mix([]candidate{
		film(1, 10000, 7, 0), film(2, 1000, 7, -24.0/15), film(3, 1000, 9, -26.0/16),
	}, 2), []int{1, 2})
	same(t, "no movies", mix(nil, deckSize), nil)
	same(t, "duplicate", mix([]candidate{all[0], all[0]}, deckSize), []int{10})
}

func TestProviderLimit(t *testing.T) {
	w := newWorld(t, 1)
	p := newPace(func() time.Time { return w.now })
	ctx := p.paidBy(t.Context(), "ann")
	if err := spend(ctx, paceBurst+1); err != nil {
		t.Fatal(err)
	}
	home, failures, err := w.atHome(ctx, []movie{{ID: 1}}, true)
	if len(home) != 0 || failures != 1 || !errors.Is(err, errSlowDown) {
		t.Errorf("at limit got %v, %d failed, %v", home, failures, err)
	}
}

func TestSuitabilityAndFallback(t *testing.T) {
	left := allowances{international: 2, lowerRated: true}
	for _, test := range []struct {
		p          place
		votes      int
		rating     float64
		language   string
		preference float64
		priority   int
	}{
		{blockbuster, 9999, 8, "en", 0, 1},
		{blockbuster, 10000, 6, "en", 0, 0},
		{blockbuster, 10000, 5.999, "en", 0, 5},
		{personal, 1000, 6.5, "en", -1, 0},
		{personal, 999, 6.5, "en", 0, 1},
		{personal, 1000, 8, "fr", 0, 0},
		{personal, 1000, 7.999, "fr", 0, 3},
		{personal, 1000, 10, "", 0, 3},
		{topRated, 1000, 8, "en", -0.5, 0},
		{topRated, 1000, 8, "en", -0.501, 2},
		{topRated, 1000, 8, "", -1, 4},
		{discovery, 999, 6.5, "en", 0, 0},
		{discovery, 1000, 6.5, "en", 0, 1},
		{discovery, 999, 6.49, "en", -1, 6},
		{discovery, 0, 0, "", 0, 7},
		{discovery, 0, 0, "", -1, 8},
	} {
		m := movie{Votes: test.votes, Rating: test.rating, Language: test.language}
		if got := left.priority(rank(m, test.preference), test.p); got != test.priority {
			t.Errorf("for %+v got %d", test, got)
		}
	}
}

func TestClassicAndTopRatedOutsidePopularityPool(t *testing.T) {
	w := genreWorld(t)
	w.tmdb.released = map[int]string{200: "1931-03-01"}
	w.tmdb.votes = map[int]int{200: 10000}
	w.tmdb.rating = map[int]float64{230: 9, 250: 8.9}
	same(t, "outside the first hundred", w.dealt(0, viewer{})[:3], []int{200, 230, 250})
	w.tmdb.requests()
	same(t, "cached, with a new mark", w.dealt(0, viewer{marks: marks{200: at(no, 1)}})[:2], []int{230, 250})
	same(t, "asked again", w.tmdb.requests(), nil)
}

func TestDuplicateRecommendationsCountOncePerSource(t *testing.T) {
	w := genreWorld(t)
	w.tmdb.alike = map[int][]int{1: {2, 2, 2}, 3: {2}}
	sources := []source{{id: 1, who: 0, word: liked}, {id: 1, who: 1, word: want}, {id: 3, who: 1, word: liked}}
	tastes := []taste{{}, {}}
	found := w.collect(t.Context(), t.Context(), tastes, sources, 0, map[int]bool{})
	if found.problem != nil {
		t.Fatal(found.problem)
	}
	same(t, "one contribution per viewer and source", found.alike[2], []float64{1, 1.5})
	if got := found.liking(tastes, found.movies[2]); got != 1.3125 {
		t.Errorf("party preference %v", got)
	}
	asked := slices.DeleteFunc(w.tmdb.requests(), func(s string) bool { return s != "/movie/1/recommendations" })
	same(t, "shared source fetched once", asked, []string{"/movie/1/recommendations"})
}

func TestNeutralViewerInParty(t *testing.T) {
	w := genreWorld(t)
	ann := viewer{favourites: []int{comedy}}
	ben := w.marked(liked, 3, 6, 9, 12)
	w.tmdb.alike = map[int][]int{12: {15}}
	ben.marks[13] = at(no, 13)
	ben.marks = ben.marks.shared()
	firstTwo := func() []int {
		t.Helper()
		cards, err := w.pick(t.Context(), []viewer{ann, ben}, 0, 2, ben.used())
		if err != nil || len(cards) != 2 {
			t.Fatalf("got %d movies and %v", len(cards), err)
		}
		return []int{cards[0].movie.ID, cards[1].movie.ID}
	}
	// Ben's four likes cannot make horror outrank a comedy yet.
	same(t, "four marks", firstTwo(), []int{1, 2})
	ben = ben.and(w.marked(liked, 18))
	same(t, "five marks", firstTwo(), []int{15, 21})
	if forAll([]float64{1}) != 1 || forAll([]float64{1, 0}) != 0.125 || forAll([]float64{1, -0.6}) != -0.6 {
		t.Error("solo and party preferences combined incorrectly")
	}
}

// Last request's unsuitable movies are still unused. They must not keep a
// whole list from reaching the next page, including after a cache hit.
func TestLookPastUnsuitablePages(t *testing.T) {
	for _, source := range []pool{byPopularity, byVotes, byRating, lessKnown, byGenre} {
		w := newWorld(t, 0)
		votes := knownVotes
		if source == byVotes {
			votes = blockbusterVotes
		} else if source == lessKnown {
			votes = knownVotes - 1
		}
		first := page{last: 2, fetched: w.now}
		for id := 1; id <= deckSize; id++ {
			m := movie{ID: id, Rating: 7, Votes: votes, Language: "en"}
			switch source {
			case byPopularity, byVotes:
				m.Rating = 5
			case byRating:
				m.Genres = []genre{{ID: horror}}
				m.Rating = 8
			default:
				m.Language = "fr"
			}
			first.movies = append(first.movies, m)
		}
		next := movie{ID: 21, Rating: 7, Votes: votes, Language: "en"}
		w.pages[pageKey{number: 1, pool: source}] = first
		w.pages[pageKey{number: 2, pool: source}] = page{movies: []movie{next}, last: 2, fetched: w.now}
		found, err := w.discover(t.Context(), pageKey{pool: source}, deckSize, map[int]bool{}, []taste{{horror: -1}})
		if err != nil || !slices.Equal(ids(found), from(1, 21)) {
			t.Errorf("pool %d: got %v and %v, want the next page and the fallback movies", source, ids(found), err)
		}
	}
}

func TestSupplementaryPagesAreBoundedAndResume(t *testing.T) {
	w := newWorld(t, 400)
	used := map[int]bool{}
	for id := 1; id <= maxAtOnce*listSize; id++ {
		used[id] = true
	}
	next := func() []int {
		t.Helper()
		found, err := w.discover(t.Context(), pageKey{pool: byRating}, deckSize, used, nil)
		if err != nil {
			t.Fatal(err)
		}
		pages := slices.DeleteFunc(w.tmdb.requests(), func(path string) bool { return path != "/discover/movie" })
		if len(pages) > maxAtOnce {
			t.Errorf("fetched %d pages", len(pages))
		}
		return ids(found)
	}
	same(t, "past the budget", next(), nil)
	same(t, "cached pages cost nothing", next(), from(161, 180))
}
