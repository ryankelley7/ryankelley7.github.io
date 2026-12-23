package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"net/http"
	"net/http/httptest"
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
	title  string // what every movie is called, with its number behind it
	places string // the answer for the US about where to watch a movie
	asked  []string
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
	full := func(id int) map[string]any {
		return map[string]any{"id": id, "title": fmt.Sprintf("%s %d", f.title, id), "release_date": "1999-03-31", "vote_average": 7.5}
	}
	send := func(answer any) { _ = json.NewEncoder(w).Encode(answer) }
	switch path := strings.Split(strings.Trim(r.URL.Path, "/"), "/"); {
	case r.URL.Path == "/genre/movie/list":
		send(map[string]any{"genres": []genre{{35, "Comedy"}}})
	case r.URL.Path == "/movie/popular":
		page, _ := strconv.Atoi(r.URL.Query().Get("page"))
		results := []any{}
		for id := (page-1)*listSize + 1; id <= min(page*listSize, f.movies); id++ {
			results = append(results, full(id))
		}
		send(map[string]any{"results": results, "total_pages": (f.movies + listSize - 1) / listSize})
	case len(path) == 4 && path[2] == "watch":
		_, _ = fmt.Fprintf(w, `{"results": {"US": %s}}`, f.places)
	default:
		id, _ := strconv.Atoi(path[1])
		if id > f.movies {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		send(full(id))
	}
}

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
	ids := make([]int, 500)
	for index := range ids {
		ids[index] = index + 1
	}
	w.titles(ids...)
	if asked := len(w.tmdb.requests()); asked > 20 {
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
		ids := make([]int, 500)
		for index := range ids {
			ids[index] = index + 1
		}
		begin := time.Now()
		found, err := w.details(t.Context(), ids)
		if err != nil || len(found) < 20 {
			t.Errorf("found %d movies, and %v", len(found), err)
		}
		soon(t, begin)
	})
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
		ids := []int{}
		for _, m := range found {
			ids = append(ids, m.ID)
		}
		return ids
	}
	same(t, "the next ones", numbers(3), []int{991, 992, 993})
	same(t, "the last ones", numbers(20), []int{994, 995, 996, 997, 998, 999, 1000})
	same(t, "after the last one", numbers(20), []int{})
	if pages := len(w.tmdb.requests()) - 1; pages != 50 {
		t.Errorf("asked for %d pages of the 50 there are", pages)
	}
}

// TMDB says how many pages there are, and then refuses every one beyond the 500th.
func TestPopularEndsAtTMDBsLastPage(t *testing.T) {
	w := newWorld(t, 0)
	for number := 1; number <= 500; number++ {
		w.pages[pageKey{0, number}] = page{movies: []movie{{ID: 1}}, last: 900, fetched: w.now}
	}
	found, err := w.popular(t.Context(), 0, 20, map[int]bool{1: true})
	if err != nil || len(found) != 0 {
		t.Errorf("got %v and %v", found, err)
	}
	same(t, "asked", w.tmdb.requests(), nil)
}

func TestErrorsDoNotTellTheToken(t *testing.T) {
	const token = "a-secret-token"
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusUnauthorized) }))
	client := newTMDB(server.URL, token)
	_, refused := client.movie(t.Context(), 1)
	server.Close()
	_, unreachable := client.movie(t.Context(), 1)
	for _, err := range []error{refused, unreachable} {
		if !errors.Is(err, errTMDB) || strings.Contains(err.Error(), token) {
			t.Errorf("got %v", err)
		}
	}
}
