package main

import (
	"slices"
	"strings"
	"testing"
	"time"
)

// wants returns what someone's deck gets from a friend who wants these movies, the first one marked last.
func (w *world) wants(movies ...int) []int {
	w.t.Helper()
	theirs := marks{}
	for index, id := range movies {
		theirs[id] = mark{kind: want, at: w.now.Add(-time.Duration(index) * time.Minute)}
	}
	deck, err := (&server{library: w.library}).wantedByFriends(w.t.Context(), []marks{theirs}, 0, map[int]bool{})
	if err != nil {
		w.t.Fatal(err)
	}
	return ids(deck)
}

// placesAsked returns the movies that TMDB was asked about since the last call, for where to watch them.
func (w *world) placesAsked() []string {
	asked := slices.DeleteFunc(w.tmdb.requests(), func(path string) bool { return !strings.HasSuffix(path, "/watch/providers") })
	slices.Sort(asked)
	return asked
}

func TestWhatAFriendWantsWaitsUntilItIsOutAtHome(t *testing.T) {
	const service = `[{"provider_name": "Service", "display_priority": 1}]`
	w := newWorld(t, 100)
	w.tmdb.released = map[int]string{
		1: "2027-03-01", 2: "2026-12-18", 3: "2026-12-18", 4: "2026-12-18", 5: "2026-12-18", 6: "2026-12-18", 7: "2026-12-18",
		8: "2026-01-02", 9: "2026-01-01", 10: "",
	}
	w.tmdb.offers = map[int]string{
		1: `{"rent": ` + service + `}`, // not out yet, whatever a service says
		3: `{"buy": ` + service + `}`,  // what a pre-order looks like
		4: `{"rent": ` + service + `}`,
		5: `{"flatrate": ` + service + `}`,
		6: `{"free": ` + service + `}`,
		7: `{"ads": ` + service + `}`,
	}
	same(t, "shown", w.wants(from(1, 11)...), []int{4, 5, 6, 7, 9, 10, 11})
	same(t, "asked about", w.placesAsked(), []string{
		"/movie/2/watch/providers", "/movie/3/watch/providers", "/movie/4/watch/providers", "/movie/5/watch/providers",
		"/movie/6/watch/providers", "/movie/7/watch/providers", "/movie/8/watch/providers",
	})

	w.tmdb.set(func() { w.tmdb.offers[2] = `{"rent": ` + service + `}` })
	w.now = w.now.Add(day - time.Second)
	same(t, "within a day", w.wants(2, 11), []int{11})
	w.now = w.now.Add(time.Second)
	same(t, "after a day", w.wants(2, 11), []int{2, 11})
}

// The first ones can all be in theaters, and the deck still has to be full.
func TestWhatFriendsWantFillsTheDeckPastWhatIsNotOut(t *testing.T) {
	w := newWorld(t, 100)
	for id := 1; id <= 100; id++ {
		released := "1999-03-31"
		if id <= 30 {
			released = "2026-12-18"
		}
		w.shelf.movies[id] = movie{ID: id, Title: "Movie", Released: released, Fetched: w.now}
	}
	same(t, "shown", w.wants(from(1, 100)...), from(31, 50))
}

func TestWhatAFriendWantsWhileTMDBIsDown(t *testing.T) {
	w := newWorld(t, 200)
	w.tmdb.down = true
	for id := 1; id <= 60; id++ {
		w.shelf.movies[id] = movie{ID: id, Title: "New", Year: 2026, Released: "2026-12-18", Fetched: w.now}
	}
	w.shelf.movies[61] = movie{ID: 61, Title: "Old", Year: 1999, Released: "1999-03-31", Fetched: w.now}
	same(t, "shown", w.wants(from(1, 61)...), []int{61})
	if asked := len(w.placesAsked()); asked > deckSize {
		t.Errorf("asked TMDB %d times", asked)
	}
}

// The others that a friend wants show all the same.
func TestWhatAFriendWantsWhenOneAnswerFails(t *testing.T) {
	w := newWorld(t, 100)
	w.tmdb.places = `{"rent": [{"provider_name": "Shop", "display_priority": 1}]}`
	w.tmdb.lost = 5
	for _, id := range from(1, 30) {
		w.shelf.movies[id] = movie{ID: id, Title: "New", Released: "2026-12-18", Fetched: w.now}
	}
	same(t, "shown", w.wants(from(1, 30)...), append(from(1, 4), from(6, 21)...))
}

// Details that were saved before the release date was kept have only the year.
func TestWhatAFriendWantsWithOnlyAYear(t *testing.T) {
	w := newWorld(t, 100)
	w.tmdb.offers = map[int]string{1: `{"rent": [{"provider_name": "Shop", "display_priority": 1}]}`}
	for id, year := range map[int]int{1: 2026, 2: 2026, 3: 2027, 4: 2025, 5: 0} {
		w.shelf.movies[id] = movie{ID: id, Title: "Movie", Year: year, Fetched: w.now}
	}
	same(t, "shown", w.wants(from(1, 5)...), []int{1, 4, 5})
}
