package main

import (
	"cmp"
	"maps"
	"math"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"
)

const (
	action  = 28
	comedy  = 35
	horror  = 27
	service = `{"rent": [{"provider_name": "Shop", "display_priority": 1}]}`
)

// genreWorld has 300 movies. By default every third one is a horror movie and the others are comedies.
func genreWorld(t *testing.T) *world {
	w := newWorld(t, 300)
	w.tmdb.genres = map[int]string{action: "Action", horror: "Horror"}
	w.tmdb.kind = map[int][]int{}
	w.tmdb.alike = map[int][]int{}
	for id := 1; id <= 300; id++ {
		w.tmdb.kind[id] = []int{comedy}
		if id%3 == 0 {
			w.tmdb.kind[id] = []int{horror}
		}
	}
	return w
}

// marked returns someone with these marks, whose movies' details are saved as they are when someone marks one.
func (w *world) marked(word string, movies ...int) viewer {
	w.t.Helper()
	mine := marks{}
	for index, id := range movies {
		if err := w.keep(w.t.Context(), id); err != nil {
			w.t.Fatal(err)
		}
		mine[id] = markAs(word, w.now.Add(time.Duration(index)*time.Minute))
	}
	return viewer{marks: mine}
}

func (v viewer) and(other viewer) viewer {
	maps.Copy(v.marks, other.marks)
	return v
}

// dealt returns the ids of a deck for these people.
func (w *world) dealt(genre int, audience ...viewer) []int {
	w.t.Helper()
	cards, err := w.pick(w.t.Context(), audience, genre, deckSize, audience[0].used())
	if err != nil {
		w.t.Fatal(err)
	}
	all := []int{}
	for _, card := range cards {
		all = append(all, card.movie.ID)
	}
	return all
}

func (v viewer) used() map[int]bool {
	used := map[int]bool{}
	for id := range v.marks {
		used[id] = true
	}
	return used
}

func TestTasteCountsMarks(t *testing.T) {
	details := map[int]movie{}
	for id, genres := range map[int][]genre{1: {{action, ""}}, 2: {{action, ""}, {comedy, ""}}, 3: {{horror, ""}}, 4: {{comedy, ""}}} {
		details[id] = movie{ID: id, Genres: genres}
	}
	for name, test := range map[string]struct {
		who  viewer
		want taste
	}{
		"nothing":       {viewer{}, taste{}},
		"a favourite":   {viewer{favourites: []int{action}}, taste{action: 1}},
		"liked":         {viewer{marks: marks{2: at(liked, 1)}}, taste{action: 0.5, comedy: 0.5}},
		"wanted":        {viewer{marks: marks{1: at(want, 1)}}, taste{action: 0.25}},
		"seen":          {viewer{marks: marks{1: at(seen, 1)}}, taste{action: 0.125}},
		"neutral":       {viewer{marks: marks{1: at(neutral, 1)}}, taste{action: 0}},
		"turned down":   {viewer{marks: marks{3: at(no, 1)}}, taste{horror: -0.25}},
		"disliked":      {viewer{marks: marks{3: at(disliked, 1)}}, taste{horror: -0.5}},
		"both ways":     {viewer{marks: marks{2: at(liked, 1), 4: at(disliked, 2)}}, taste{action: 0.5, comedy: 0}},
		"a changed one": {viewer{favourites: []int{comedy}, marks: marks{4: at(disliked, 1)}}, taste{comedy: 4.0 / 7}},
		"no details":    {viewer{marks: marks{99: at(liked, 1)}}, taste{}},
	} {
		if got := tasteOf(test.who, details); !maps.EqualFunc(got, test.want, func(a, b float64) bool { return math.Abs(a-b) < 1e-9 }) {
			t.Errorf("%s: got %v, want %v", name, got, test.want)
		}
	}
}

func TestOnlyTheNewestMarksCountForTaste(t *testing.T) {
	details, mine := map[int]movie{}, marks{}
	for id := 1; id <= tasteMarks+50; id++ {
		details[id] = movie{ID: id, Genres: []genre{{horror, "Horror"}}}
		mine[id] = at(liked, int64(id))
	}
	for id := 51; id <= tasteMarks+50; id++ {
		mine[id] = at(neutral, int64(id))
	}
	if got := tasteOf(viewer{marks: mine}, details)[horror]; got != 0 {
		t.Errorf("movies that were liked long ago still count: %v", got)
	}
}

func TestTheGenreTheyLikeCountsBesidesOthers(t *testing.T) {
	has := func(ids ...int) (m movie) {
		for _, id := range ids {
			m.Genres = append(m.Genres, genre{ID: id})
		}
		return m
	}
	mine := taste{horror: 1, action: -1}
	for name, test := range map[string]struct {
		m    movie
		want float64
	}{
		"no genre":           {has(), 0},
		"only that one":      {has(horror), 1},
		"with two others":    {has(1, horror, 2), 2.0 / 3},
		"one they dislike":   {has(action, 1, 2), -2.0 / 3},
		"both":               {has(horror, action), 0},
		"others, not theirs": {has(1, 2), 0},
	} {
		if got := mine.of(test.m); math.Abs(got-test.want) > 1e-9 {
			t.Errorf("%s: got %v, want %v", name, got, test.want)
		}
	}
	if got := (taste{horror: -0.3, action: -0.3}).of(has(horror, action)); math.Abs(got+0.3) > 1e-9 {
		t.Errorf("two genres that they like as little: %v", got)
	}
}

func TestSomebodyNewGetsThePopularMovies(t *testing.T) {
	w := genreWorld(t)
	same(t, "without a mark", w.dealt(0, viewer{}), from(1, 20))
	same(t, "with four", w.dealt(0, w.marked(liked, 3, 6, 9, 12)), append([]int{1, 2, 4, 5, 7, 8, 10, 11}, from(13, 24)...))
	if asked := slices.DeleteFunc(w.tmdb.requests(), func(path string) bool { return !strings.HasSuffix(path, "/recommendations") }); len(asked) > 0 {
		t.Errorf("asked for movies like others: %v", asked)
	}
}

func TestTheDeckFollowsAGenre(t *testing.T) {
	w := genreWorld(t)
	varied := func(what string, deck []int, main []int) {
		t.Helper()
		var others []int
		for index, id := range deck {
			if index%popularEvery == popularEvery-1 {
				others = append(others, id)
			} else {
				main = slices.DeleteFunc(main, func(other int) bool { return other == id })
			}
		}
		same(t, what+": left out", main, nil)
		same(t, what+": every sixth card", others, []int{1, 2, 4})
	}
	varied("picked", w.dealt(0, viewer{favourites: []int{horror}}), []int{3, 6, 9, 12, 15, 18, 21, 24, 27, 30, 33, 36, 39, 42, 45, 48, 51})

	liked := w.marked(liked, 3, 6, 9, 12, 15)
	varied("liked", w.dealt(0, liked), []int{18, 21, 24, 27, 30, 33, 36, 39, 42, 45, 48, 51, 54, 57, 60, 63, 66})
}

func TestTheDeckAvoidsADislikedGenre(t *testing.T) {
	w := genreWorld(t)
	for _, word := range []string{no, disliked} {
		deck := w.dealt(0, w.marked(word, 3, 6, 9, 12, 15))
		for index, id := range deck {
			if id%3 == 0 {
				t.Errorf("%s: movie %d is at place %d", word, id, index)
			}
		}
		if len(deck) != deckSize {
			t.Errorf("%s: only %d cards", word, len(deck))
		}
	}
}

func TestWellKnownMoviesComeBeforeTheOthers(t *testing.T) {
	w := genreWorld(t)
	w.tmdb.votes, w.tmdb.rating = map[int]int{}, map[int]float64{}
	// Most of what is popular this week is known to hardly anybody, however good those few say it is. Of the
	// others, every second one is good.
	for id := 1; id <= 300; id++ {
		switch id % 10 {
		case 0:
		case 5:
			w.tmdb.rating[id] = 5
		default:
			w.tmdb.votes[id], w.tmdb.rating[id] = knownVotes-1, 9.9
		}
	}
	tens := func(first, last int) (all []int) {
		for id := first; id <= last; id += 10 {
			all = append(all, id)
		}
		return all
	}
	same(t, "somebody new", w.dealt(0, viewer{}), tens(10, 200))
	horrors, err := w.popular(t.Context(), horror, 22, map[int]bool{})
	if err != nil {
		t.Fatal(err)
	}
	same(t, "a genre", ids(horrors), []int{30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 15, 45, 75, 105, 135, 165, 195, 225, 255, 285, 3, 6})

	who := w.marked(liked, 10, 20, 40, 50, 70)
	w.tmdb.alike = map[int][]int{10: {298, 80}}
	w.tmdb.places = service
	w.tmdb.requests()
	deck := w.dealt(0, who)
	if slices.Contains(w.tmdb.requests(), "/movie/298/watch/providers") {
		t.Error("asked where to watch one that is hardly known, though it is like one of theirs")
	}
	for index, id := range deck {
		if id%10 != 0 {
			t.Errorf("movie %d at place %d is hardly known", id, index)
		}
	}
	if deck[0] != 80 || len(deck) != deckSize {
		t.Errorf("got %v", deck)
	}

	// Once they have marked all of the good ones, the other well-known ones follow, and then the rest.
	w.tmdb.alike = nil
	for _, next := range []int{5, 0} {
		for id := 5 + next; id <= 300; id += 10 {
			who.marks[id] = at(seen, int64(id))
		}
		deck := w.dealt(0, who)
		if known := !slices.ContainsFunc(deck, func(id int) bool { return id%10 != 5 }); len(deck) != deckSize || known != (next == 5) {
			t.Errorf("after those that end with %d: %v", next, deck)
		}
	}
}

func TestTheBestRatedComeFirst(t *testing.T) {
	w := genreWorld(t)
	w.tmdb.rating = map[int]float64{80: 8.8, 50: 8.2, 90: 8.5, 45: 6.6}
	for id := 1; id <= 300; id++ {
		if w.tmdb.rating[id] == 0 {
			w.tmdb.rating[id] = 5
		}
	}
	comedies := viewer{favourites: []int{comedy}, marks: marks{}}
	// 80 and 50 are comedies, and 90 and 45 are horror movies. No other one is good.
	same(t, "what is good", w.dealt(0, comedies)[:4], []int{80, 50, 90, 45})
	same(t, "somebody new", w.dealt(0, viewer{})[:6], []int{45, 50, 80, 90, 1, 2})

	for id := 1; id <= 300; id++ {
		w.tmdb.rating[id] = 7
	}
	w.tmdb.rating[80] = 8
	w.restart()
	same(t, "of many good ones", w.dealt(0, comedies)[:3], []int{80, 1, 2})
}

// Most movies have several genres, and only one of them may be one that somebody picked.
func TestAPickedGenreCountsMoreThanTheRating(t *testing.T) {
	const drama, thriller = 18, 53
	w := genreWorld(t)
	w.tmdb.genres[drama], w.tmdb.genres[thriller] = "Drama", "Thriller"
	w.tmdb.rating = map[int]float64{}
	for id := 1; id <= 300; id++ {
		w.tmdb.kind[id], w.tmdb.rating[id] = []int{comedy, drama}, 8.4
		if id%3 == 0 {
			w.tmdb.kind[id], w.tmdb.rating[id] = []int{thriller, horror, drama}, 7
		}
	}
	w.tmdb.rating[50], w.tmdb.rating[80], w.tmdb.rating[100] = 9.4, 9.2, 9
	var between []int
	for index, id := range w.dealt(0, viewer{favourites: []int{horror}}) {
		if index%popularEvery == popularEvery-1 {
			between = append(between, id)
		} else if id%3 != 0 {
			t.Errorf("movie %d at place %d has none of their genres", id, index)
		}
	}
	same(t, "the best of the popular ones in between", between, []int{50, 80, 100})
}

func TestTheDeckStaysVaried(t *testing.T) {
	w := genreWorld(t)
	for id := 2; id <= 300; id += 3 {
		w.tmdb.kind[id] = []int{action}
	}
	kinds := func(who viewer) map[int]int {
		count := map[int]int{}
		for _, id := range w.dealt(0, who) {
			count[w.tmdb.kind[id][0]]++
		}
		return count
	}
	// Turning down one comedy doesn't take all the others away.
	if got := kinds(w.marked(want, 3, 6, 9, 12).and(w.marked(no, 1))); got[comedy] == 0 || got[action] == 0 {
		t.Errorf("after one comedy that they turned down: %v", got)
	}
	// Nor does turning down nearly everything.
	picky := w.marked(no, from(1, 60)...).and(w.marked(want, 3, 6, 9, 12, 15))
	if got := kinds(picky); got[comedy] == 0 || got[action] == 0 || got[horror] < deckSize/2 {
		t.Errorf("for somebody who turns down nearly everything: %v", got)
	}
}

// What somebody saw without saying more fills gaps, for example after they marked many old ones as seen.
func TestSeenWithoutAnOpinionOnlyFillsGaps(t *testing.T) {
	const drama = 18
	details, before, after := map[int]movie{}, marks{}, marks{}
	mark := func(word string, kind, count int, all ...marks) {
		for range count {
			id := len(details) + 1
			details[id] = movie{ID: id, Genres: []genre{{kind, ""}}}
			for _, mine := range all {
				mine[id] = at(word, int64(id))
			}
		}
	}
	mark(liked, horror, 8, before, after)
	mark(want, comedy, 4, before, after)
	mark(disliked, action, 5, before, after)
	mark(seen, comedy, 30, after)
	mark(seen, drama, 30, after)
	mark(seen, action, 20, after)
	mark(seen, horror, 10, after)
	old, now := tasteOf(viewer{marks: before}, details), tasteOf(viewer{marks: after}, details)
	if now[horror] != old[horror] || now[action] != old[action] {
		t.Errorf("what they said counts for less: %v before and %v after", old, now)
	}
	if len(now) != 4 || now[comedy] < old[comedy] || now[drama] <= 0 || now[drama] >= now[horror] {
		t.Errorf("what they saw doesn't fill the gaps: %v before and %v after", old, now)
	}
}

func TestMoviesLikeBothLikedAndWantedOnes(t *testing.T) {
	likes, wants := marks{}, marks{}
	for number := range 10 {
		likes[100+number] = at(liked, int64(number))
		wants[200+number] = at(want, int64(100+number))
	}
	sources := func(audience ...viewer) (all []int) {
		for _, one := range sourcesOf(audience) {
			all = append(all, one.id)
		}
		return all
	}
	with := func(all marks, more ...int) viewer {
		mine := maps.Clone(all)
		for _, id := range more {
			mine[id] = cmp.Or(likes[id], wants[id])
		}
		return viewer{marks: mine}
	}
	both := maps.Clone(likes)
	maps.Copy(both, wants)
	same(t, "of both", sources(viewer{marks: both}), []int{109, 108, 107, 209, 208, 207})
	same(t, "only liked ones", sources(viewer{marks: likes}), []int{109, 108, 107, 106, 105, 104})
	same(t, "one liked one", sources(with(wants, 100)), []int{100, 209, 208, 207, 206, 205})
	same(t, "one wanted one", sources(with(likes, 200)), []int{109, 108, 107, 106, 105, 200})
	same(t, "of two people", sources(viewer{marks: both}, viewer{marks: likes}), []int{109, 108, 209, 109, 108, 107})
	// What the others liked is theirs alone, so it only fills up.
	same(t, "of the other one", sources(viewer{marks: marks{}}, viewer{marks: both}), []int{209, 208, 207})
	same(t, "of four people", sources(viewer{marks: both}, viewer{marks: both}, viewer{marks: likes}, viewer{marks: both}), []int{109, 209, 109, 209})
}

func TestQuality(t *testing.T) {
	of := func(rating float64, votes int) float64 { return quality(movie{Rating: rating, Votes: votes}) }
	if good, middle, bad := of(8.5, 20_000), of(middleRating, 20_000), of(4.5, 20_000); good < 0.45 || good > 0.5 || middle != 0 || bad != -good {
		t.Errorf("got %v, %v and %v", good, middle, bad)
	}
	if of(10, 3) > of(7, 5_000) {
		t.Error("three votes count more than thousands")
	}
	if of(10, 1_000_000) > 1 || of(0, 1_000_000) < -1 || of(0, 0) != 0 {
		t.Error("it isn't between -1 and 1, or no votes say something")
	}
}

func TestTheDeckKeepsToAGenreAndRunsOut(t *testing.T) {
	w := genreWorld(t)
	who := w.marked(liked, from(1, 6)...)
	w.tmdb.alike = map[int][]int{1: {150, 151}}
	w.tmdb.places = service
	who.favourites = []int{comedy}
	used, dealt := who.used(), 0
	for {
		cards, err := w.pick(t.Context(), []viewer{who}, horror, deckSize, used)
		if err != nil {
			t.Fatal(err)
		}
		if len(cards) == 0 {
			break
		}
		for _, card := range cards {
			if card.movie.ID%3 != 0 || used[card.movie.ID] {
				t.Errorf("dealt movie %d", card.movie.ID)
			}
			used[card.movie.ID] = true
			dealt++
		}
	}
	if dealt != 98 {
		t.Errorf("dealt %d of the 98 that are left", dealt)
	}
}

func TestMoviesLikeOnesTheyLiked(t *testing.T) {
	w := genreWorld(t)
	w.now = time.Date(2027, 1, 1, 12, 0, 0, 0, time.UTC)
	who := w.marked(want, 1, 2).and(w.marked(liked, 4)).and(w.marked(no, 5, 7))
	w.tmdb.alike = map[int][]int{4: {250, 251, 252, 5, 10}, 1: {251, 253}, 5: {254}}
	// Nobody can watch 252 at home, though it came out long ago.
	w.tmdb.offers = map[int]string{250: service, 251: service, 253: service, 254: service}
	cards, err := w.pick(t.Context(), []viewer{who}, 0, deckSize, who.used())
	if err != nil {
		t.Fatal(err)
	}
	reasons := map[int]reason{}
	var order []int
	for _, card := range cards {
		if card.because != nil {
			reasons[card.movie.ID] = *card.because
			order = append(order, card.movie.ID)
		}
	}
	if want := (map[int]reason{250: {"Movie 4", liked}, 251: {"Movie 4", liked}, 10: {"Movie 4", liked}, 253: {"Movie 1", want}}); !maps.Equal(reasons, want) {
		t.Errorf("got the reasons %v, want %v", reasons, want)
	}
	// Two of theirs lead to 251. Movie 10 is popular as well.
	same(t, "in order", order, []int{251, 10, 250, 253})
	for _, id := range []int{252, 254, 5} {
		if slices.ContainsFunc(cards, func(card card) bool { return card.movie.ID == id }) {
			t.Errorf("dealt movie %d", id)
		}
	}

	w.tmdb.requests()
	w.now = w.now.Add(day - time.Second)
	w.dealt(0, who)
	if asked := slices.DeleteFunc(w.tmdb.requests(), func(path string) bool { return !strings.HasSuffix(path, "/recommendations") }); len(asked) > 0 {
		t.Errorf("asked again within a day: %v", asked)
	}
}

func TestADeckWithoutAllOfTMDBsAnswers(t *testing.T) {
	w := genreWorld(t)
	who := w.marked(liked, 3, 6, 9, 12, 15)
	w.tmdb.broken = "2"
	cards, err := w.pick(t.Context(), []viewer{who}, 0, deckSize, who.used())
	if err == nil || len(cards) == 0 {
		t.Errorf("got %d cards and %v", len(cards), err)
	}
	w.restart()
	w.tmdb.down = true
	if cards, err := w.pick(t.Context(), []viewer{who}, 0, deckSize, who.used()); err == nil || len(cards) > 0 {
		t.Errorf("with TMDB down: got %d cards and %v", len(cards), err)
	}
}

func TestADeckForAGroup(t *testing.T) {
	w := genreWorld(t)
	for id := 100; id <= 300; id += 2 {
		w.tmdb.kind[id] = []int{action}
	}
	// One likes horror and action, and the other one action and comedy, but not horror.
	ann := viewer{favourites: []int{horror, action}, marks: marks{}}
	ben := viewer{favourites: []int{action}, marks: marks{}}.and(w.marked(disliked, 3, 6, 9))
	deck := w.dealt(0, ann, ben)
	for index, id := range deck {
		if index%popularEvery != popularEvery-1 && w.tmdb.kind[id][0] != action {
			t.Errorf("movie %d at place %d isn't one that both like", id, index)
		}
		if w.tmdb.kind[id][0] == horror {
			t.Errorf("movie %d at place %d is one that Ben doesn't like", id, index)
		}
	}

	// A group is told no reason, because that could be somebody else's.
	w.tmdb.alike = map[int][]int{200: {202}}
	w.tmdb.offers = map[int]string{202: service}
	fan := viewer{favourites: []int{action}, marks: marks{}}.and(w.marked(liked, 200))
	for _, audience := range [][]viewer{{fan}, {ann, fan}} {
		cards, err := w.pick(t.Context(), audience, 0, deckSize, map[int]bool{200: true})
		if err != nil {
			t.Fatal(err)
		}
		index := slices.IndexFunc(cards, func(one card) bool { return one.movie.ID == 202 })
		if index < 0 {
			t.Fatalf("movie 202 isn't in the deck of %d", len(audience))
		}
		if says := cards[index].because != nil; says != (len(audience) == 1) {
			t.Errorf("in the deck of %d, movie 202 says why: %v", len(audience), says)
		}
	}
}

func TestWhatOthersTurnedDownIsNotShared(t *testing.T) {
	mine := marks{1: at(want, 1), 2: at(no, 2), 3: at(disliked, 3), 4: at(seen, 4)}
	same(t, "shared", slices.Sorted(maps.Keys(mine.shared())), []int{1, 3, 4})
	if len(mine) != 4 {
		t.Error("the marks themselves have changed")
	}
}

func TestWhatAGroupLikesGoesByTheOneWhoLikesItLeast(t *testing.T) {
	if forAll([]float64{2, -1}) >= forAll([]float64{0.2, 0.2}) {
		t.Error("one who loves it outweighs one who doesn't")
	}
	if forAll([]float64{0, 1}) <= forAll([]float64{0, 0}) {
		t.Error("the average doesn't decide")
	}
	if forAll([]float64{-0.5, 4}) >= forAll([]float64{-0.1, -0.1}) {
		t.Error("somebody's favourite makes up for what somebody else doesn't like")
	}
}

func TestAMovieLikeMoreOfTheirsGoesFirst(t *testing.T) {
	w := genreWorld(t)
	w.tmdb.places = service
	who := w.marked(liked, 1, 2, 4, 5, 7, 8)
	w.tmdb.alike = map[int][]int{1: {300, 299, 298}, 2: {300, 299, 298}, 4: {299, 298}, 5: {298}, 7: {298}, 8: {298}}
	same(t, "the first cards", w.dealt(0, who)[:2], []int{298, 299})
}

// Someone comes back after two months. Nothing about their movies may be kept for that long.
func TestTasteOutlivesTheSavedDetails(t *testing.T) {
	w := genreWorld(t)
	w.tmdb.alike = map[int][]int{3: {300}}
	w.tmdb.offers = map[int]string{300: service}
	who := w.marked(liked, 3, 6, 9, 12, 15)
	before := w.dealt(0, who)
	w.now = w.now.Add(60 * day)
	if err := w.tidy(t.Context()); err != nil {
		t.Fatal(err)
	}
	w.restart()
	cards, err := w.pick(t.Context(), []viewer{who}, 0, deckSize, who.used())
	if err != nil {
		t.Fatal(err)
	}
	after := []int{}
	for _, card := range cards {
		after = append(after, card.movie.ID)
		if card.movie.ID == 300 && (card.because == nil || card.because.Title != "Movie 3") {
			t.Errorf("movie 300 comes with the reason %v", card.because)
		}
	}
	same(t, "after two months", after, before)
	if !slices.Contains(after, 300) {
		t.Error("the movie like one of theirs is missing")
	}
}

func TestMoviesLikeOlderOnesWhenTheNewestMarksSayNothing(t *testing.T) {
	w := genreWorld(t)
	w.tmdb.alike = map[int][]int{1: {300}}
	w.tmdb.offers = map[int]string{300: service}
	who := w.marked(liked, 1).and(viewer{marks: marks{}})
	for id := 2; id <= tasteMarks+20; id++ {
		who.marks[id] = markAs(no, w.now.Add(time.Duration(id)*time.Hour))
	}
	cards, err := w.pick(t.Context(), []viewer{who}, 0, deckSize, who.used())
	if err != nil {
		t.Fatal(err)
	}
	if !slices.ContainsFunc(cards, func(card card) bool { return card.movie.ID == 300 && *card.because == reason{"Movie 1", liked} }) {
		t.Errorf("movie 300 is missing, or its reason: %v", cards)
	}
}

func TestMoviesThatAreNotOutAtHomeTakeNobodysPlace(t *testing.T) {
	w := genreWorld(t)
	// Those like the newest one come first, and none of them is out at home.
	w.tmdb.alike = map[int][]int{7: from(200, 219), 1: from(220, 230)}
	w.tmdb.offers = map[int]string{}
	for id := 200; id <= 230; id++ {
		w.tmdb.kind[id] = []int{comedy}
		if id >= 220 {
			w.tmdb.offers[id] = service
		}
	}
	who := w.marked(liked, 1, 2, 4, 5, 7)
	reasons := func() (count int) {
		cards, err := w.pick(t.Context(), []viewer{who}, 0, deckSize, who.used())
		if err != nil {
			t.Fatal(err)
		}
		for _, card := range cards {
			if card.because != nil {
				count++
			}
		}
		return count
	}
	same(t, "cards with a reason, deck by deck", []int{reasons(), reasons(), reasons()}, []int{0, 10, 11})
}

// The popular movies that this person hasn't marked are so far down the list that one deck can't get there
// in its time. It goes on nevertheless.
func TestThousandsOfMarksOnAColdServer(t *testing.T) {
	t.Parallel()
	w := genreWorld(t)
	w.tmdb.movies = 3000
	for id := 1; id <= 3000; id++ {
		w.tmdb.kind[id] = []int{comedy}
	}
	server := httptest.NewServer(http.HandlerFunc(func(answer http.ResponseWriter, r *http.Request) {
		time.Sleep(250 * time.Millisecond)
		w.tmdb.ServeHTTP(answer, r)
	}))
	defer server.Close()
	w.url = server.URL
	w.restart()
	who := viewer{marks: marks{}}
	for id := 1; id <= 2400; id++ {
		who.marks[id] = at(no, int64(id))
	}
	same(t, "the deck", w.dealt(0, who), from(2401, 2420))
}

func TestMix(t *testing.T) {
	same(t, "mixed", mix([]int{9, 8, 1, 7, 6, 5, 4, 10, 11, 12, 13}, []int{1, 2, 3, 4}, 12), []int{9, 8, 1, 7, 6, 2, 5, 4, 10, 11, 12, 3})
	same(t, "one list is empty", mix(nil, []int{1}, 3), nil)
	same(t, "too few", mix([]int{1, 2, 3, 4, 5}, []int{1}, 9), []int{1, 2, 3, 4, 5})
}

func TestStarters(t *testing.T) {
	w := genreWorld(t)
	for id := 200; id <= 300; id++ {
		w.tmdb.kind[id] = []int{action}
	}
	starters := func(used []int, picked ...int) []int {
		t.Helper()
		without := map[int]bool{}
		for _, id := range used {
			without[id] = true
		}
		found, err := w.starters(t.Context(), picked, without)
		if err != nil {
			t.Fatal(err)
		}
		return ids(found)
	}
	// The genres take turns: action, comedy, horror.
	same(t, "without a genre", starters(nil), []int{200, 1, 3, 201, 2, 6, 202, 4, 9, 203, 5, 12})
	same(t, "with one", starters(nil, horror, 999), []int{3, 6, 200, 9, 12, 1, 15, 18, 201, 21, 24, 2})
	same(t, "without some", starters([]int{3, 200}, horror), []int{6, 9, 201, 12, 15, 1, 18, 21, 202, 24, 27, 2})
	same(t, "with every genre", starters(nil, action, comedy, horror)[:4], []int{200, 1, 3, 201})

	w.restart()
	w.tmdb.down = true
	if found, err := w.starters(t.Context(), nil, map[int]bool{}); err == nil {
		t.Errorf("with TMDB down: got %v", ids(found))
	}
}
