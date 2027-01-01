package main

import (
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"net/http"
	"net/http/httptest"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
)

// fakeTMDB has as many movies as it is told, the most popular one first, and notes what it is asked.
type fakeTMDB struct {
	mu     sync.Mutex
	movies int
	down   bool
	broken string // the number of a page that fails in every list
	title  string // what every movie is called, with its number behind it
	places string // the answer for the US about where to watch a movie
	asked  []string

	released map[int]string // when a movie came out, if not in 1999
	offers   map[int]string // like places, for one movie
	lost     int            // the movie whose places fail
	query    url.Values     // what the last request for the popular movies said

	genres map[int]string // the genres there are besides comedy
	kind   map[int][]int  // the genres of a movie
	alike  map[int][]int  // the movies that TMDB recommends to someone who liked this one

	rating map[int]float64 // what a movie is rated, if not 7.5
	votes  map[int]int     // how many people rated it, if not 5000
}

const listSize = 20

func (f *fakeTMDB) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.asked = append(f.asked, r.URL.Path)
	if f.down {
		w.WriteHeader(http.StatusInternalServerError)
		return
	}
	path := strings.Split(strings.Trim(r.URL.Path, "/"), "/")
	full := func(id int) map[string]any {
		released, ok := f.released[id]
		if !ok {
			released = "1999-03-31"
		}
		movie := map[string]any{"id": id, "title": fmt.Sprintf("%s %d", f.title, id), "release_date": released, "vote_average": f.ratingOf(id), "vote_count": f.votesFor(id)}
		movie["original_language"] = "en"
		if len(path) != 2 {
			movie["genre_ids"] = f.kind[id]
			return movie
		}
		genres := []genre{}
		for _, kind := range f.kind[id] {
			genres = append(genres, genre{kind, f.genres[kind]})
		}
		movie["genres"] = genres
		return movie
	}
	// Without a genre these are all movies.
	of := func(kind int) []int {
		return slices.DeleteFunc(from(1, f.movies), func(id int) bool { return kind != 0 && !slices.Contains(f.kind[id], kind) })
	}
	send := func(answer any) { _ = json.NewEncoder(w).Encode(answer) }
	switch {
	case r.URL.Path == "/genre/movie/list":
		all := []genre{{35, "Comedy"}}
		for _, id := range slices.Sorted(maps.Keys(f.genres)) {
			all = append(all, genre{id, f.genres[id]})
		}
		send(map[string]any{"genres": all})
	case r.URL.Path == "/discover/movie", r.URL.Path == "/search/movie":
		if r.URL.Path == "/discover/movie" {
			f.query = r.URL.Query()
		}
		if f.broken != "" && f.broken == r.URL.Query().Get("page") {
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
		page, _ := strconv.Atoi(cmp.Or(r.URL.Query().Get("page"), "1"))
		results := []any{}
		if page > 1 && r.URL.Path == "/search/movie" {
			// The order has changed since the page before, so its last movie is on this one too.
			results = append(results, full((page-1)*listSize))
		}
		kind, _ := strconv.Atoi(r.URL.Query().Get("with_genres"))
		all := of(kind)
		for name, value := range map[string]func(id int) float64{
			"vote_count": func(id int) float64 { return float64(f.votesFor(id)) }, "vote_average": f.ratingOf,
		} {
			if least, err := strconv.ParseFloat(r.URL.Query().Get(name+".gte"), 64); err == nil {
				all = slices.DeleteFunc(all, func(id int) bool { return value(id) < least })
			}
			if most, err := strconv.ParseFloat(r.URL.Query().Get(name+".lte"), 64); err == nil {
				all = slices.DeleteFunc(all, func(id int) bool { return value(id) > most })
			}
		}
		switch r.URL.Query().Get("sort_by") {
		case "vote_count.desc":
			slices.SortStableFunc(all, func(a, b int) int { return cmp.Compare(f.votesFor(b), f.votesFor(a)) })
		case "vote_average.desc":
			slices.SortStableFunc(all, func(a, b int) int { return cmp.Compare(f.ratingOf(b), f.ratingOf(a)) })
		}
		for _, id := range all[min((page-1)*listSize, len(all)):min(page*listSize, len(all))] {
			results = append(results, full(id))
		}
		send(map[string]any{"results": results, "total_pages": (len(all) + listSize - 1) / listSize})
	case len(path) == 3 && path[2] == "recommendations":
		id, _ := strconv.Atoi(path[1])
		results := []any{}
		for _, other := range f.alike[id] {
			results = append(results, full(other))
		}
		send(map[string]any{"results": results, "total_pages": 1})
	case len(path) == 4 && path[2] == "watch":
		id, _ := strconv.Atoi(path[1])
		if id == f.lost {
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
		_, _ = fmt.Fprintf(w, `{"results": {"US": %s}}`, cmp.Or(f.offers[id], f.places))
	default:
		id, _ := strconv.Atoi(path[1])
		if id > f.movies {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		send(full(id))
	}
}

func (f *fakeTMDB) votesFor(id int) int { return cmp.Or(f.votes[id], 5000) }

func (f *fakeTMDB) ratingOf(id int) float64 { return cmp.Or(f.rating[id], 7.5) }

func (f *fakeTMDB) set(change func()) {
	f.mu.Lock()
	defer f.mu.Unlock()
	change()
}

// requests returns what was asked since the last call.
func (f *fakeTMDB) requests() []string {
	f.mu.Lock()
	defer f.mu.Unlock()
	asked := f.asked
	f.asked = nil
	return asked
}

// memoryShelf stands in for Firestore.
type memoryShelf struct {
	mu     sync.Mutex
	movies map[int]movie
	full   bool // it takes nothing more
}

func (s *memoryShelf) load(_ context.Context, ids []int) (map[int]movie, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	found := map[int]movie{}
	for _, id := range ids {
		if m, ok := s.movies[id]; ok {
			found[id] = m
		}
	}
	return found, nil
}

func (s *memoryShelf) save(_ context.Context, movies []movie) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.full {
		return errors.New("the shelf is full")
	}
	for _, m := range movies {
		s.movies[m.ID] = m
	}
	return nil
}

func (s *memoryShelf) drop(_ context.Context, before time.Time) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	maps.DeleteFunc(s.movies, func(_ int, m movie) bool { return m.Fetched.Before(before) })
	return nil
}

// world is a library with a TMDB, a shelf and a clock of its own.
type world struct {
	t     *testing.T
	tmdb  *fakeTMDB
	shelf *memoryShelf
	now   time.Time
	url   string
	*library
}

func newWorld(t *testing.T, movies int) *world {
	w := &world{t: t, tmdb: &fakeTMDB{movies: movies, title: "Movie", places: "{}"}, shelf: &memoryShelf{movies: map[int]movie{}}, now: time.Date(2027, 1, 1, 12, 0, 0, 0, time.UTC)}
	server := httptest.NewServer(w.tmdb)
	t.Cleanup(server.Close)
	w.url = server.URL
	w.restart()
	return w
}

// restart starts the server again. It remembers only what is on the shelf.
func (w *world) restart() {
	w.library = newLibrary(newTMDB(w.url, "made-up-token"), w.shelf, func() time.Time { return w.now })
}

func (w *world) titles(ids ...int) []string {
	w.t.Helper()
	details, err := w.details(w.t.Context(), ids)
	if err != nil {
		w.t.Fatal(err)
	}
	titles := make([]string, len(ids))
	for index, m := range inOrder(ids, details) {
		titles[index] = m.Title
	}
	return titles
}

func same[T comparable](t *testing.T, what string, got, want []T) {
	t.Helper()
	if !slices.Equal(got, want) {
		t.Errorf("%s: got %v, want %v", what, got, want)
	}
}

func TestDetailsAreFetchedAgainBefore30Days(t *testing.T) {
	w := newWorld(t, 100)
	if err := w.keep(t.Context(), 1); err != nil {
		t.Fatal(err)
	}
	same(t, "asked for a new movie", w.tmdb.requests(), []string{"/movie/1"})

	w.tmdb.set(func() { w.tmdb.title = "Renamed" })
	for _, restarted := range []bool{false, true} {
		if restarted {
			w.restart()
		}
		w.now = time.Date(2027, 1, 25, 0, 0, 0, 0, time.UTC)
		same(t, "after 24 days", w.titles(1), []string{"Movie 1"})
		same(t, "asked after 24 days", w.tmdb.requests(), nil)
	}

	// The saved details still do while TMDB is down, but not beyond 30 days.
	w.tmdb.set(func() { w.tmdb.down = true })
	w.now = time.Date(2027, 1, 31, 11, 0, 0, 0, time.UTC)
	same(t, "just before 30 days, with TMDB down", w.titles(1), []string{"Movie 1"})
	w.now = time.Date(2027, 1, 31, 12, 0, 0, 0, time.UTC)
	same(t, "after 30 days, with TMDB down", w.titles(1), []string{""})

	w.tmdb.set(func() { w.tmdb.down = false })
	same(t, "after 30 days", w.titles(1), []string{"Renamed 1"})
	if saved := w.shelf.movies[1]; saved.Title != "Renamed 1" || !saved.Fetched.Equal(w.now) {
		t.Errorf("the new details were not saved: %+v", saved)
	}
	w.tmdb.requests()
	same(t, "from then on", w.titles(1), []string{"Renamed 1"})
	same(t, "asked from then on", w.tmdb.requests(), nil)
}

func TestMarkingAMovieFetchesOldDetailsAgain(t *testing.T) {
	w := newWorld(t, 100)
	keep := func(id int, want error) {
		t.Helper()
		if err := w.keep(t.Context(), id); !errors.Is(err, want) {
			t.Errorf("marking movie %d: got %v, want %v", id, err, want)
		}
	}
	keep(101, errNoMovie)
	w.shelf.movies[1] = movie{ID: 1, Title: "Old", Fetched: w.now.Add(-26 * day)}
	keep(1, nil)
	same(t, "the saved details", w.titles(1), []string{"Movie 1"})
	w.tmdb.set(func() { w.tmdb.title = "Renamed" })
	w.now = w.now.Add(26 * day)
	keep(1, nil)
	same(t, "the details in memory", w.titles(1), []string{"Renamed 1"})

	// While TMDB is down, a movie with saved details can still be marked.
	w.tmdb.set(func() { w.tmdb.down = true })
	w.now = w.now.Add(26 * day)
	keep(1, nil)
	keep(2, errTMDB)
	w.now = w.now.Add(4 * day)
	keep(1, errTMDB)
}

// The server can stop at any time. What a list shows has to be on the shelf from the first mark on.
func TestMarkingAMovieSavesItsDetails(t *testing.T) {
	w := newWorld(t, 100)
	if _, err := w.popular(t.Context(), 0, 1, map[int]bool{}); err != nil {
		t.Fatal(err)
	}
	// This one isn't in that list, and its details can't be saved when they are fetched.
	w.shelf.full = true
	same(t, "with a shelf that is full", w.titles(50), []string{"Movie 50"})
	w.shelf.full = false
	w.tmdb.requests()
	for _, id := range []int{1, 50} {
		if err := w.keep(t.Context(), id); err != nil {
			t.Fatal(err)
		}
	}
	same(t, "asked for movies it knows already", w.tmdb.requests(), nil)
	w.restart()
	w.tmdb.set(func() { w.tmdb.down = true })
	same(t, "after a restart, with TMDB down", w.titles(1, 50), []string{"Movie 1", "Movie 50"})
}

func TestAMovieThatIsGoneIsAskedForOnceADay(t *testing.T) {
	w := newWorld(t, 100)
	for range 3 {
		same(t, "a movie that TMDB no longer has", w.titles(101), []string{""})
	}
	same(t, "asked", w.tmdb.requests(), []string{"/movie/101"})
	w.now = w.now.Add(day)
	w.titles(101)
	same(t, "asked a day later", w.tmdb.requests(), []string{"/movie/101"})
}

func TestOldDetailsAreThrownAway(t *testing.T) {
	w := newWorld(t, 100)
	for id, age := range map[int]time.Duration{1: 31 * day, 2: 29 * day, 3: 0} {
		w.shelf.movies[id] = movie{ID: id, Title: "Movie", Fetched: w.now.Add(-age)}
	}
	w.remember(true, w.shelf.movies[1], w.shelf.movies[2])
	if err := w.tidy(t.Context()); err != nil {
		t.Fatal(err)
	}
	same(t, "saved", slices.Sorted(maps.Keys(w.shelf.movies)), []int{2, 3})
	same(t, "in memory", slices.Sorted(maps.Keys(w.known)), []int{2})
}

func TestDetailsGiveUpSoonWhileTMDBIsDown(t *testing.T) {
	w := newWorld(t, 1000)
	w.tmdb.down = true
	w.titles(from(1, 500)...)
	// Three failures, and the ten that can be on their way by then.
	if asked := len(w.tmdb.requests()); asked > 13 {
		t.Errorf("asked TMDB %d times", asked)
	}
}

// The page gives up after ten seconds. By then it has to know that it is TMDB, and lists have to show
// what there is.
func TestASlowTMDBHoldsNobodyUp(t *testing.T) {
	soon := func(t *testing.T, begin time.Time) {
		t.Helper()
		if took := time.Since(begin); took > 7*time.Second {
			t.Errorf("took %v", took)
		}
	}
	t.Run("silent", func(t *testing.T) {
		t.Parallel()
		w := newWorld(t, 100)
		server := httptest.NewServer(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) { <-r.Context().Done() }))
		defer server.Close()
		w.url = server.URL
		w.restart()
		begin := time.Now()
		if _, err := w.popular(t.Context(), 0, 20, map[int]bool{}); !errors.Is(err, errTMDB) {
			t.Errorf("got %v", err)
		}
		soon(t, begin)
	})
	t.Run("silent about what friends want", func(t *testing.T) {
		t.Parallel()
		w := newWorld(t, 100)
		server := httptest.NewServer(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) { <-r.Context().Done() }))
		defer server.Close()
		w.url = server.URL
		w.restart()
		for _, id := range from(1, 500) {
			w.shelf.movies[id] = movie{ID: id, Title: "New", Released: "2026-12-18", Fetched: w.now}
		}
		begin := time.Now()
		same(t, "shown", w.wants(from(1, 500)...), []int{})
		// The deck goes on with these.
		if _, err := w.popular(t.Context(), 0, 20, map[int]bool{}); !errors.Is(err, errTMDB) {
			t.Errorf("got %v", err)
		}
		soon(t, begin)
	})
	t.Run("slow about the details of what friends want", func(t *testing.T) {
		t.Parallel()
		w := newWorld(t, 100)
		w.tmdb.places = `{"rent": [{"provider_name": "Shop", "display_priority": 1}]}`
		// The details of movie 3 don't come at all, so they take all the time that there is for details.
		server := httptest.NewServer(http.HandlerFunc(func(answer http.ResponseWriter, r *http.Request) {
			if r.URL.Path == "/movie/3" {
				<-r.Context().Done()
				return
			}
			w.tmdb.ServeHTTP(answer, r)
		}))
		defer server.Close()
		w.url = server.URL
		w.restart()
		w.tmdb.released = map[int]string{1: "2026-12-18", 2: "2026-12-18"}
		begin := time.Now()
		same(t, "shown", w.wants(1, 2, 3, 4), []int{1, 2, 4})
		soon(t, begin)
	})
	t.Run("silent after the first page of a search", func(t *testing.T) {
		t.Parallel()
		w := newWorld(t, 100)
		server := httptest.NewServer(http.HandlerFunc(func(answer http.ResponseWriter, r *http.Request) {
			if page := r.URL.Query().Get("page"); page != "" && page != "1" {
				<-r.Context().Done()
				return
			}
			w.tmdb.ServeHTTP(answer, r)
		}))
		defer server.Close()
		w.url = server.URL
		w.restart()
		begin := time.Now()
		found, err := w.search(t.Context(), "movie")
		if err != nil {
			t.Fatal(err)
		}
		same(t, "found", ids(found), from(1, 20))
		if took := time.Since(begin); took > 3*time.Second {
			t.Errorf("took %v", took)
		}
	})
	t.Run("slow", func(t *testing.T) {
		t.Parallel()
		w := newWorld(t, 1000)
		server := httptest.NewServer(http.HandlerFunc(func(answer http.ResponseWriter, r *http.Request) {
			time.Sleep(300 * time.Millisecond)
			w.tmdb.ServeHTTP(answer, r)
		}))
		defer server.Close()
		w.url = server.URL
		w.restart()
		begin := time.Now()
		found, err := w.details(t.Context(), from(1, 500))
		if err != nil || len(found) < 20 {
			t.Errorf("found %d movies, and %v", len(found), err)
		}
		soon(t, begin)
	})
}

// Everyone's requests wait in the same line.
func TestARequestThatWasGivenUpTakesNoTurn(t *testing.T) {
	w := newWorld(t, 100)
	given, up := context.WithCancel(t.Context())
	up()
	for range 200 {
		if _, err := w.library.tmdb.movie(given, 1); !errors.Is(err, context.Canceled) {
			t.Fatal(err)
		}
	}
	begin := time.Now()
	same(t, "the next one", w.titles(1), []string{"Movie 1"})
	if took := time.Since(begin); took > 2*time.Second {
		t.Errorf("took %v", took)
	}
}

func TestOnlyThoseWhoWaitTakeATurn(t *testing.T) {
	t.Parallel()
	w := newWorld(t, 100)
	limited, stop := context.WithTimeout(t.Context(), 200*time.Millisecond)
	defer stop()
	_, err := atOnce(1, 100, func(id int) (tmdbMovie, error) { return w.library.tmdb.movie(limited, id) })
	if !errors.Is(err, errTMDB) || !errors.Is(err, context.DeadlineExceeded) {
		t.Errorf("got %v", err)
	}
	begin := time.Now()
	w.titles(1)
	if took := time.Since(begin); took > 200*time.Millisecond {
		t.Errorf("the next one waited %v for those that had given up", took)
	}

	// A line that nobody would wait to the end of doesn't get longer.
	begin = time.Now()
	_, err = atOnce(1, 1000, func(id int) (tmdbMovie, error) { return w.library.tmdb.movie(t.Context(), 1) })
	if took := time.Since(begin); !errors.Is(err, errTMDB) || took > tmdbLine+2*time.Second {
		t.Errorf("a thousand at once took %v, and %v", took, err)
	}
}

func TestPlacesAreFetchedAgainAfterADay(t *testing.T) {
	w := newWorld(t, 100)
	w.tmdb.places = `{"link": "https://tmdb.example/1", "flatrate": [{"provider_name": "Before", "display_priority": 1}]}`
	stream := func() []string {
		t.Helper()
		found, err := w.placesOf(t.Context(), 1)
		if err != nil {
			t.Fatal(err)
		}
		return found.stream
	}
	same(t, "at first", stream(), []string{"Before"})
	w.tmdb.set(func() { w.tmdb.places = `{"flatrate": [{"provider_name": "After", "display_priority": 1}]}` })
	w.now = w.now.Add(day - time.Second)
	same(t, "within a day", stream(), []string{"Before"})
	w.now = w.now.Add(time.Second)
	same(t, "after a day", stream(), []string{"After"})
	same(t, "asked", w.tmdb.requests(), []string{"/movie/1/watch/providers", "/movie/1/watch/providers"})

	// An answer that is too old is not used either when there is no new one.
	w.now = w.now.Add(day)
	w.tmdb.set(func() { w.tmdb.down = true })
	if _, err := w.placesOf(t.Context(), 1); !errors.Is(err, errTMDB) {
		t.Errorf("with TMDB down after a day: %v", err)
	}
}

func TestServicesAreListedOnceInTMDBsOrder(t *testing.T) {
	first, second, third := tmdbService{"First", 1}, tmdbService{"Second", 5}, tmdbService{"Third", 9}
	same(t, "names", services([]tmdbService{third, second}, nil, []tmdbService{first, second}), []string{"First", "Second", "Third"})
	if services(nil) == nil {
		t.Error("no services have to be an empty list, not null")
	}
}

func TestPopularPassesOverMarkedMovies(t *testing.T) {
	w := newWorld(t, 1000)
	used := map[int]bool{}
	for id := 1; id <= 990; id++ {
		used[id] = true
	}
	numbers := func(count int) []int {
		t.Helper()
		found, err := w.popular(t.Context(), 0, count, used)
		if err != nil {
			t.Fatal(err)
		}
		return ids(found)
	}
	same(t, "the next ones", numbers(3), []int{991, 992, 993})
	same(t, "the last ones", numbers(20), []int{994, 995, 996, 997, 998, 999, 1000})
	same(t, "after the last one", numbers(20), []int{})
	if pages := len(w.tmdb.requests()) - 1; pages != 50 {
		t.Errorf("asked for %d pages of the 50 there are", pages)
	}
}

func ids(movies []movie) []int {
	all := []int{}
	for _, m := range movies {
		all = append(all, m.ID)
	}
	return all
}

// from returns the numbers from `first` to `last`.
func from(first, last int) []int {
	numbers := []int{}
	for number := first; number <= last; number++ {
		numbers = append(numbers, number)
	}
	return numbers
}

func TestPopularGoesOnWithoutAPageThatFails(t *testing.T) {
	w := newWorld(t, 60)
	used := map[int]bool{}
	for id := 1; id <= 25; id++ {
		used[id] = true
	}
	// The first page has only marked movies, the second one fails and the third one comes.
	w.tmdb.broken = "2"
	found, err := w.popular(t.Context(), 0, 30, used)
	if !errors.Is(err, errTMDB) {
		t.Errorf("without the second page: %v", err)
	}
	same(t, "without the second page", ids(found), from(41, 60))
	// It is asked for again, and nobody hears that the list has come to its end before it is there.
	found, err = w.popular(t.Context(), 0, 30, used)
	if !errors.Is(err, errTMDB) || len(found) != 0 {
		t.Errorf("still without it: %v and %v", ids(found), err)
	}
	w.tmdb.set(func() { w.tmdb.broken = "" })
	found, err = w.popular(t.Context(), 0, 30, used)
	if err != nil {
		t.Fatal(err)
	}
	same(t, "with the second page", ids(found), from(26, 40))
}

// All pools, including lifetime votes and top ratings, have to filter out movies still in theaters.
func TestPopularAsksOnlyForWhatIsOutAtHome(t *testing.T) {
	w := newWorld(t, 100)
	for _, key := range []pageKey{
		{number: 1}, {number: 1, pool: byVotes}, {number: 1, pool: byRating}, {number: 1, pool: lessKnown},
		{genre: 35, number: 1}, {genre: 35, number: 1, pool: byVotes}, {genre: 35, number: 1, pool: byRating},
		{genre: 35, number: 1, pool: lessKnown}, {genre: 35, number: 1, pool: byGenre},
	} {
		if _, err := w.popularPage(t.Context(), key); err != nil {
			t.Fatal(err)
		}
		want := url.Values{
			"watch_region":                  {"US"},
			"with_watch_monetization_types": {"flatrate|free|ads|rent"},
			"primary_release_date.lte":      {"2027-01-01"},
			"sort_by":                       {"popularity.desc"},
			"include_adult":                 {"false"},
			"page":                          {"1"},
		}
		maps.Copy(want, map[pool]url.Values{
			byVotes:   {"sort_by": {"vote_count.desc"}, "vote_count.gte": {"10000"}},
			byRating:  {"sort_by": {"vote_average.desc"}, "vote_count.gte": {"1000"}},
			lessKnown: {"vote_count.lte": {"999"}},
			byGenre:   {"vote_count.gte": {"1000"}, "vote_average.gte": {"6.5"}},
		}[key.pool])
		if key.genre != 0 {
			want.Set("with_genres", strconv.Itoa(key.genre))
		}
		if got := w.tmdb.query.Encode(); got != want.Encode() {
			t.Errorf("%+v: asked for %s, not %s", key, got, want.Encode())
		}
	}
}

func TestSearchReadsMoreThanOnePage(t *testing.T) {
	for _, test := range []struct {
		movies   int
		broken   string
		found    []int
		requests int
	}{
		{movies: 0, found: []int{}, requests: 1},
		{movies: 20, found: from(1, 20), requests: 1},
		{movies: 45, found: from(1, 45), requests: 3},
		{movies: 1000, found: from(1, 100), requests: 5},
		{movies: 45, broken: "2", found: append(from(1, 20), from(40, 45)...), requests: 3},
	} {
		w := newWorld(t, test.movies)
		w.tmdb.broken = test.broken
		found, err := w.search(t.Context(), "movie")
		if err != nil {
			t.Fatal(err)
		}
		name := fmt.Sprintf("%d movies, page %q broken", test.movies, test.broken)
		same(t, name, ids(found), test.found)
		asked := slices.DeleteFunc(w.tmdb.requests(), func(path string) bool { return path != "/search/movie" })
		if len(asked) != test.requests {
			t.Errorf("%s: asked for %d pages, not %d", name, len(asked), test.requests)
		}
	}

	w := newWorld(t, 45)
	w.tmdb.broken = "1"
	if _, err := w.search(t.Context(), "movie"); !errors.Is(err, errTMDB) {
		t.Errorf("without the first page: %v", err)
	}
}

// TMDB says how many pages there are, and then refuses every one beyond the 500th.
func TestPopularEndsAtTMDBsLastPage(t *testing.T) {
	w := newWorld(t, 0)
	for number := 1; number <= 500; number++ {
		for _, pool := range []pool{byPopularity, byVotes, byRating, lessKnown, byGenre} {
			w.pages[pageKey{number: number, pool: pool}] = page{movies: []movie{{ID: 1}}, last: 900, fetched: w.now}
		}
	}
	found, err := w.popular(t.Context(), 0, 20, map[int]bool{1: true})
	if err != nil || len(found) != 0 {
		t.Errorf("got %v and %v", found, err)
	}
	same(t, "asked", w.tmdb.requests(), nil)
}

// The log holds these errors.
func TestErrorsTellNeitherTheTokenNorASearch(t *testing.T) {
	const token, text = "a-secret-token", "secret plans"
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusUnauthorized) }))
	client := newTMDB(server.URL, token)
	_, refused := client.search(t.Context(), text, 1)
	server.Close()
	_, unreachable := client.search(t.Context(), text, 1)
	for _, err := range []error{refused, unreachable} {
		if !errors.Is(err, errTMDB) || !strings.Contains(err.Error(), "/search/movie") || strings.Contains(err.Error(), "secret") {
			t.Errorf("got %v", err)
		}
	}
}
