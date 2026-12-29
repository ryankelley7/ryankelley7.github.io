package main

import (
	"fmt"
	"maps"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"
)

func TestSettings(t *testing.T) {
	live := map[string]string{"FIREBASE_PROJECT_ID": "cinevenn", "TMDB_TOKEN": " token "}
	with := func(changes map[string]string) (settings, error) {
		all := maps.Clone(live)
		maps.Copy(all, changes)
		return readSettings(func(name string) string { return all[name] })
	}

	got, err := with(nil)
	if err != nil {
		t.Fatal(err)
	}
	if want := (settings{"8080", "cinevenn", "token", "https://api.themoviedb.org/3", "https://identitytoolkit.googleapis.com/v1", liveKey, []string{liveSite}}); fmt.Sprint(got) != fmt.Sprint(want) {
		t.Errorf("got %+v, want %+v", got, want)
	}
	got, err = with(map[string]string{"ALLOWED_ORIGINS": "https://one.example, https://two.example"})
	if err != nil {
		t.Fatal(err)
	}
	same(t, "origins", got.origins, []string{"https://one.example", "https://two.example"})
	if got, err := with(map[string]string{"FIREBASE_PROJECT_ID": "demo-cinevenn", "FIREBASE_AUTH_EMULATOR_HOST": "127.0.0.1:9099", "ALLOWED_ORIGINS": "http://localhost:5173"}); err != nil {
		t.Errorf("on the emulators: %v", err)
	} else if got.authURL != "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1" || got.authKey == liveKey {
		t.Errorf("on the emulators, accounts are at %s with the key %s", got.authURL, got.authKey)
	}

	for name, changes := range map[string]map[string]string{
		"no project":                      {"FIREBASE_PROJECT_ID": ""},
		"no token":                        {"TMDB_TOKEN": " "},
		"the emulators in a live project": {"FIREBASE_AUTH_EMULATOR_HOST": "127.0.0.1:9099"},
		"localhost in production":         {"ALLOWED_ORIGINS": "http://localhost:5173"},
		"every page":                      {"ALLOWED_ORIGINS": "*"},
		"a page's path":                   {"ALLOWED_ORIGINS": liveSite + "/cinevenn/"},
	} {
		if _, err := with(changes); err == nil {
			t.Errorf("%s was accepted", name)
		} else if strings.Contains(err.Error(), "token") {
			t.Errorf("%s: the error tells the token: %v", name, err)
		}
	}
}

func TestNames(t *testing.T) {
	for name, good := range map[string]bool{
		"Al": true, strings.Repeat("é", 30): true, "<b>Ben</b>": true, "👩‍🚀": true,
		"": false, strings.Repeat("x", 31): false, "two\nlines": false, "\u200b": false, "\u00a0\u3000": false,
	} {
		if goodName(name) != good {
			t.Errorf("goodName(%q) is %v", name, !good)
		}
	}
}

func TestDeckQuery(t *testing.T) {
	genre, skip, err := deckQuery(httptest.NewRequest("GET", "/api/deck?genre=35&skip=1,,2,1", nil))
	if err != nil || genre != 35 {
		t.Errorf("got genre %d and %v", genre, err)
	}
	same(t, "skipped", slices.Sorted(maps.Keys(skip)), []int{1, 2})
	for _, query := range []string{"genre=comedy", "genre=-1", "skip=one"} {
		if _, _, err := deckQuery(httptest.NewRequest("GET", "/api/deck?"+query, nil)); err != errBadRequest {
			t.Errorf("%s: %v", query, err)
		}
	}
}

// at makes a mark. The higher the number, the newer it is.
func at(word string, number int64) mark { return markAs(word, time.Unix(number, 0)) }

func TestNewestMarkFirst(t *testing.T) {
	mine := marks{1: at(want, 1), 2: at(want, 3), 3: at(want, 2), 4: at(seen, 4), 5: at(want, 3)}
	same(t, "want", mine.newest(want), []int{5, 2, 3, 1})
	same(t, "not interested", mine.newest(no), nil)
}

func TestWhatAGroupWants(t *testing.T) {
	group := []marks{
		{1: at(want, 1), 2: at(want, 1), 3: at(want, 1), 4: at(want, 1), 5: at(seen, 1)},
		{1: at(want, 1), 2: at(want, 1), 3: at(seen, 1), 5: at(want, 1)},
		{1: at(want, 1), 4: at(no, 1), 6: at(no, 1)},
	}
	wanted := wantedBy(group)
	same(t, "wanted movies", slices.Sorted(maps.Keys(wanted)), []int{1, 2, 3, 4, 5})
	same(t, "who wants 1", wanted[1], []int{0, 1, 2})
	same(t, "who wants 2", wanted[2], []int{0, 1})
	for id, left := range map[int]bool{1: false, 2: false, 3: true, 4: true, 5: true} {
		if turnedDown(group, id) != left {
			t.Errorf("turnedDown(%d) is %v", id, !left)
		}
	}
}

func TestBetterMoviesFirst(t *testing.T) {
	details := map[int]movie{
		1: {ID: 1, Title: "beta", Rating: 8}, 2: {ID: 2, Title: "Alpha", Rating: 8}, 3: {ID: 3, Title: "Alpha", Rating: 8},
		4: {ID: 4, Title: "Best", Rating: 8.1}, 5: {ID: 5, Title: "Not rated"},
	}
	ids := []int{6, 5, 3, 1, 2, 4}
	slices.SortFunc(ids, func(a, b int) int { return better(details, a, b) })
	same(t, "in order", ids, []int{4, 2, 3, 1, 5, 6})
}
