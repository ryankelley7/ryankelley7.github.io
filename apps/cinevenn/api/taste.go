package main

import (
	"cmp"
	"context"
	"errors"
	"iter"
	"maps"
	"net/http"
	"slices"
	"sync"
	"time"
)

// The deck follows a person's taste by counting, as R25 of SPEC.md says. TMDB's terms rule out more than
// that, such as training a model on its data.

const (
	// With fewer marks than this and no favourite genre, the deck has the popular movies.
	enoughMarks = 5
	// How many of someone's newest marks count, and how many of the movies that they saw without saying more.
	tasteMarks = 100
	seenMarks  = 50
	// A favourite genre counts as much as this many movies of it that they liked.
	favouriteMarks = 3
	// As if they had this many more neutral movies of each genre, so that one mark alone doesn't say much.
	doubt = 3
	// From here on someone likes a genre enough to look for more of it than the popular movies hold.
	likedGenre = 0.5
	// Somebody who likes a movie less than this clearly doesn't like its genres.
	clearDislike = -0.5
	// The most of such genres, and the most movies whose like are asked for.
	moreGenres = 3
	moreLike   = 6
	// How many popular movies are put in order at a time, and how much the first one is ahead of the last.
	poolSize       = 100
	popularityLead = 0.1
	// A movie with this rating is neither better nor worse than others. One that is rated this many points higher
	// would gain as much as one of a favourite genre. No movie is, so that somebody's taste counts more.
	middleRating = 6.5
	ratingPoints = 4
	// As if this many more people had given the middle rating, so that a few votes don't say much.
	middleVotes = 500
	// The most movies like another one that TMDB is asked about for one deck, to see if they are out at home.
	mostUnsure = 15
	// Each card at this place is simply the next of the popular movies, so that the deck stays varied.
	popularEvery = 6
	// How long one deck collects movies. It goes on with those that have come by then.
	pickTime = 5 * time.Second
	// The part of that in which it fetches old details of the marked movies again. The next one goes on with the rest.
	tasteTime = 2 * time.Second
)

// weights say how much a mark counts for the genres of its movie.
var weights = map[string]float64{liked: 2, want: 1, seen: 0.5, neutral: 0, no: -1, disliked: -2}

// viewer is somebody that the deck is for.
type viewer struct {
	favourites []int
	marks      marks
}

// taste is how much somebody likes each genre, from -2 to 2. A genre that is missing counts as 0.
type taste map[int]float64

// A movie that they saw without saying more says little, so it only fills gaps: it never lowers a genre that
// they like, and never raises one that their other marks count against.
func tasteOf(who viewer, details map[int]movie) taste {
	points, count := map[int]float64{}, map[int]float64{}
	found := taste{}
	add := func(ids []int) {
		for _, id := range ids {
			for _, genre := range details[id].Genres {
				points[genre.ID] += weights[who.marks[id].word()]
				count[genre.ID]++
			}
		}
	}
	for _, genre := range who.favourites {
		points[genre] += favouriteMarks * weights[liked]
		count[genre] += favouriteMarks
	}
	say, only := who.marks.telling()
	add(say)
	for genre := range count {
		found[genre] = points[genre] / (count[genre] + doubt)
	}
	add(only)
	for genre := range count {
		if now := found[genre]; now >= 0 {
			found[genre] = max(now, points[genre]/(count[genre]+doubt))
		}
	}
	return found
}

// telling returns the newest movies whose marks say what somebody likes, and the newest that they only saw.
func (m marks) telling() (say, only []int) {
	for _, id := range m.recent(len(m)) {
		if m[id].word() == seen {
			only = append(only, id)
		} else {
			say = append(say, id)
		}
	}
	return say[:min(len(say), tasteMarks)], only[:min(len(only), seenMarks)]
}

// of returns how much somebody with this taste likes the movie's genres. Half of that is their average, and half
// the ones they like most and least, because most movies have other genres besides the one that they like.
func (t taste) of(m movie) float64 {
	if len(m.Genres) == 0 {
		return 0
	}
	sum, most, least := 0.0, 0.0, 0.0
	for _, genre := range m.Genres {
		one := t[genre.ID]
		sum, most, least = sum+one, max(most, one), min(least, one)
	}
	return (sum/float64(len(m.Genres)) + most + least) / 2
}

// quality says how good most people find a movie, from -1 to 1.
func quality(m movie) float64 {
	votes := float64(m.Votes)
	over := (m.Rating - middleRating) * votes / (votes + middleVotes)
	return min(max(over/ratingPoints, -1), 1)
}

// forAll joins what each person of a group makes of something: as much as it is worth to the one who likes
// it least. The average counts a little as well, but never for something that somebody doesn't like.
func forAll(worth []float64) float64 {
	least, sum := slices.Min(worth), 0.0
	if least < 0 {
		return least
	}
	for _, one := range worth {
		sum += one
	}
	return least + sum/float64(len(worth))/4
}

// shared returns the marks that count for somebody else's deck: all but what this person turned down,
// which is theirs alone.
func (m marks) shared() marks {
	left := maps.Clone(m)
	maps.DeleteFunc(left, func(_ int, mark mark) bool { return mark.kind == no })
	return left
}

// reason is the movie of the person's own that a card comes from.
type reason struct {
	Title string `json:"title"`
	Mark  string `json:"mark"`
}

type card struct {
	movie   movie
	because *reason
}

// source is a movie that somebody liked or wants to watch, whose like are asked for.
type source struct {
	id    int
	who   int // whose it is, by their place in the audience
	word  string
	found []movie
}

// sourcesOf returns the newest movies that these people liked or want to watch, the same number for each
// person. Half of them are ones that they liked, as far as there are enough of both. For the others in a group
// those only fill up, because what they want shows in a party, and what they liked doesn't.
func sourcesOf(audience []viewer) []source {
	var all []source
	each := max(1, moreLike/len(audience))
	for who, one := range audience {
		var loved, wanted []source
		for _, id := range one.marks.recent(len(one.marks)) {
			switch word := one.marks[id].word(); word {
			case liked:
				loved = append(loved, source{id: id, who: who, word: word})
			case want:
				wanted = append(wanted, source{id: id, who: who, word: word})
			}
		}
		half := each - each/2
		if who > 0 {
			half = 0
		}
		loved = loved[:min(len(loved), max(half, each-len(wanted)))]
		all = append(append(all, loved...), wanted[:min(len(wanted), each-len(loved))]...)
	}
	return all
}

// pick returns up to `count` movies that these people are likely to enjoy and that aren't in `used`. With
// a genre other than 0 they are all of that genre. Like `popular`, it returns fewer only when there are no
// more, or with the error that kept it from the rest.
func (l *library) pick(ctx context.Context, audience []viewer, genre, count int, used map[int]bool) ([]card, error) {
	if !slices.ContainsFunc(audience, func(one viewer) bool { return len(one.favourites) > 0 || len(one.marks) >= enoughMarks }) {
		movies, err := l.popular(ctx, genre, count, used)
		cards := make([]card, len(movies))
		for index, m := range movies {
			cards[index].movie = m
		}
		return cards, err
	}

	limited, stop := context.WithTimeout(ctx, pickTime)
	defer stop()
	sources := sourcesOf(audience)
	var rated []int
	for _, from := range sources {
		rated = append(rated, from.id)
	}
	var seenOnly []int
	for _, one := range audience {
		say, only := one.marks.telling()
		rated, seenOnly = append(rated, say...), append(seenOnly, only...)
	}
	rated = append(rated, seenOnly...)
	// Without the details of some, the others still say enough.
	details, err := l.detailsWithin(ctx, eachOnce(rated), tasteTime)
	if err != nil {
		return nil, err
	}
	tastes := make([]taste, len(audience))
	for index, one := range audience {
		tastes[index] = tasteOf(one, details)
	}

	found := l.collect(ctx, limited, tastes, sources, genre, used)
	order := found.order(maps.Keys(found.movies), func(m movie) float64 { return found.worth(tastes, m) })
	cards := make([]card, 0, count)
	for _, id := range mix(order, found.varied(tastes), count) {
		one := card{movie: found.movies[id]}
		// In a group it would give away what somebody else marked.
		if from := found.because[id]; from != nil && len(audience) == 1 && details[from.id].Title != "" {
			one.because = &reason{details[from.id].Title, from.word}
		}
		cards = append(cards, one)
	}
	return cards, found.problem
}

// eachOnce returns these ids in the same order, without those that were there before.
func eachOnce(ids []int) []int {
	seen := make(map[int]bool, len(ids))
	return slices.DeleteFunc(ids, func(id int) bool {
		before := seen[id]
		seen[id] = true
		return before
	})
}

// collection holds the movies that a deck can be made of.
type collection struct {
	movies  map[int]movie
	popular []int // the popular ones, in TMDB's order
	place   map[int]int
	alike   map[int][]float64 // how much more a movie is worth to each person, because it is like others
	because map[int]*source   // the best reason to show a movie
	problem error             // what kept it from having more
}

// collect gets the popular movies, more of the genres that these people like, and movies like their own.
// `limited` is the part of `ctx` that this may take, unless nothing has come by then.
func (l *library) collect(ctx, limited context.Context, tastes []taste, sources []source, genre int, used map[int]bool) collection {
	var (
		found    = collection{movies: map[int]movie{}, place: map[int]int{}, alike: map[int][]float64{}, because: map[int]*source{}}
		popular  []movie
		problems = make([]error, 3)
		more     [][]movie
		work     sync.WaitGroup
	)
	work.Go(func() {
		popular, problems[0] = l.popular(limited, genre, poolSize, maps.Clone(used))
		// Someone with thousands of marks has to get past all of those first. The pages so far are kept, so
		// this goes on from there.
		if len(popular) == 0 && limited.Err() != nil {
			popular, problems[0] = l.popular(ctx, genre, deckSize, maps.Clone(used))
		}
	})
	if genre == 0 {
		liked := likedGenres(tastes)
		work.Go(func() {
			more, problems[1] = atOnce(0, len(liked)-1, func(index int) ([]movie, error) {
				return l.popular(limited, liked[index], deckSize, maps.Clone(used))
			})
		})
	}
	work.Go(func() {
		var like [][]movie
		like, problems[2] = atOnce(0, len(sources)-1, func(index int) ([]movie, error) { return l.similar(limited, sources[index].id) })
		for index := range like {
			sources[index].found = like[index]
		}
	})
	work.Wait()

	add := func(m movie) {
		if _, ok := found.movies[m.ID]; !ok {
			found.movies[m.ID] = m
			found.place[m.ID] = len(found.place)
		}
	}
	for _, m := range popular {
		add(m)
		found.popular = append(found.popular, m.ID)
	}
	for _, list := range more {
		for _, m := range list {
			add(m)
		}
	}
	var unsure []movie
	for index := range sources {
		from := &sources[index]
		for _, m := range from.found {
			if used[m.ID] || m.tier() != bestTier || (genre != 0 && !m.hasGenre(genre)) {
				continue
			}
			if found.alike[m.ID] == nil {
				found.alike[m.ID] = make([]float64, len(tastes))
				if _, ok := found.movies[m.ID]; !ok && !l.isAway(m) {
					unsure = append(unsure, m)
				}
			}
			found.alike[m.ID][from.who] += weights[from.word] / 2
			if best := found.because[m.ID]; best == nil || weights[from.word] > weights[best.word] {
				found.because[m.ID] = from
			}
		}
	}
	// TMDB's popular lists hold only what can be watched at home. It has to be asked about the others.
	slices.SortStableFunc(unsure, func(a, b movie) int {
		return cmp.Compare(found.worth(tastes, b), found.worth(tastes, a))
	})
	home, _ := l.atHome(limited, unsure[:min(len(unsure), mostUnsure)], true)
	for _, m := range home {
		add(m)
	}
	found.problem = errors.Join(problems...)
	return found
}

// varied returns the popular movies in any genre, the best first. It leaves out what these people clearly don't
// like, unless that is most of it: whoever turns down nearly everything would get only one kind of movie.
func (c collection) varied(tastes []taste) []int {
	all := c.order(slices.Values(c.popular), quality)
	left := slices.DeleteFunc(slices.Clone(all), func(id int) bool { return c.liking(tastes, c.movies[id]) < clearDislike })
	if len(left) < len(all)/2 {
		return all
	}
	return left
}

// worth says how much these people are likely to enjoy a movie, by their taste and its rating.
func (c collection) worth(tastes []taste, m movie) float64 { return c.liking(tastes, m) + quality(m) }

// liking is the part of that which is their taste.
func (c collection) liking(tastes []taste, m movie) float64 {
	each := make([]float64, len(tastes))
	for index, one := range tastes {
		each[index] = one.of(m)
		if alike := c.alike[m.ID]; alike != nil {
			each[index] += alike[index]
		}
	}
	return forAll(each)
}

// order puts these movies in order: tier by tier, and in each the one that is worth most first. What is popular
// is a little ahead.
func (c collection) order(ids iter.Seq[int], worth func(movie) float64) []int {
	points := map[int]float64{}
	for id := range ids {
		points[id] = worth(c.movies[id]) - popularityLead*float64(c.place[id])/poolSize
	}
	return slices.SortedFunc(maps.Keys(points), func(a, b int) int {
		return cmp.Or(cmp.Compare(c.movies[a].tier(), c.movies[b].tier()), cmp.Compare(points[b], points[a]), c.place[a]-c.place[b])
	})
}

// likedGenres returns the genres that these people like best, if they like them enough.
func likedGenres(tastes []taste) []int {
	worth := map[int]float64{}
	for _, one := range tastes {
		for genre := range one {
			each := make([]float64, len(tastes))
			for index, other := range tastes {
				each[index] = other[genre]
			}
			worth[genre] = forAll(each)
		}
	}
	maps.DeleteFunc(worth, func(_ int, one float64) bool { return one < likedGenre })
	all := slices.SortedFunc(maps.Keys(worth), func(a, b int) int { return cmp.Or(cmp.Compare(worth[b], worth[a]), a-b) })
	return all[:min(len(all), moreGenres)]
}

// mix deals from the first list, and at each place set by popularEvery the next one from the second. Each movie comes once.
func mix(order, popular []int, count int) []int {
	var dealt []int
	used := map[int]bool{}
	next := func(from *[]int) bool {
		for len(*from) > 0 {
			id := (*from)[0]
			if *from = (*from)[1:]; !used[id] {
				used[id] = true
				dealt = append(dealt, id)
				return true
			}
		}
		return false
	}
	for len(dealt) < count {
		if len(dealt)%popularEvery == popularEvery-1 && next(&popular) {
			continue
		}
		if !next(&order) {
			break
		}
	}
	return dealt
}

// --- The questions about taste ---

func (s *server) putTaste(w http.ResponseWriter, r *http.Request, me person) error {
	var sent struct {
		Genres []int `json:"genres"`
	}
	// No list is no answer, and an empty one says that they skipped it.
	if read(w, r, &sent); sent.Genres == nil {
		return errBadGenres
	}
	slices.Sort(sent.Genres)
	genres := slices.Compact(sent.Genres)
	if len(genres) > 0 {
		all, err := s.library.allGenres(r.Context())
		if err != nil {
			return err
		}
		if slices.ContainsFunc(genres, func(id int) bool { return !isGenre(all, id) }) {
			return errBadGenres
		}
	}
	if err := s.store.setTaste(r.Context(), me.ID, genres); err != nil {
		return err
	}
	return reply(w, r, http.StatusOK, tasteAnswer{genres})
}

func isGenre(all []genre, id int) bool {
	return slices.ContainsFunc(all, func(one genre) bool { return one.ID == id })
}

const startersSize = 12

// broadGenres are TMDB's genres in the order that they are asked about: first those that the most
// different movies are in. A genre that TMDB doesn't have any more is passed over.
var broadGenres = []int{28, 35, 18, 878, 27, 10749, 16, 53, 12, 80, 14, 10751, 9648, 36, 10752, 10402, 37, 99}

func (s *server) getStarters(w http.ResponseWriter, r *http.Request, me person) error {
	picked, err := idList(r.URL.Query().Get("genres"))
	if err != nil {
		return err
	}
	skipped, err := idList(r.URL.Query().Get("skip"))
	if err != nil {
		return err
	}
	all, err := s.store.marksOf(r.Context(), me.ID)
	if err != nil {
		return err
	}
	used := map[int]bool{}
	for _, id := range slices.AppendSeq(skipped, maps.Keys(all[0])) {
		used[id] = true
	}
	movies, err := s.library.starters(r.Context(), eachOnce(picked), used)
	if err != nil {
		return err
	}
	return reply(w, r, http.StatusOK, map[string]any{"movies": answers(movies)})
}

// starters returns well-known movies that aren't in `used`, and adds them to it: two of three from the
// genres that this person picked, and the others from the other ones. It takes the best known one of each
// genre before the second.
func (l *library) starters(ctx context.Context, picked []int, used map[int]bool) ([]movie, error) {
	genres, err := l.allGenres(ctx)
	if err != nil {
		return nil, err
	}
	picked = slices.DeleteFunc(picked, func(id int) bool { return !isGenre(genres, id) })
	others := slices.DeleteFunc(slices.Clone(broadGenres), func(id int) bool { return !isGenre(genres, id) || slices.Contains(picked, id) })
	asked := slices.Concat(picked, others)
	lists, err := atOnce(0, len(asked)-1, func(index int) ([]movie, error) { return l.wellKnown(ctx, asked[index]) })

	var found []movie
	// next takes the best known movie that is left from the first list that has one, and puts that list last.
	next := func(from *[][]movie) bool {
		for range len(*from) {
			list := (*from)[0]
			*from = (*from)[1:]
			for len(list) > 0 && used[list[0].ID] {
				list = list[1:]
			}
			if len(list) == 0 {
				continue
			}
			used[list[0].ID] = true
			found = append(found, list[0])
			*from = append(*from, list[1:])
			return true
		}
		return false
	}
	first, second := slices.Clone(lists[:len(picked)]), slices.Clone(lists[len(picked):])
	for len(found) < startersSize {
		some, rest := &first, &second
		if len(found)%3 == 2 {
			some, rest = rest, some
		}
		if !next(some) && !next(rest) {
			break
		}
	}
	if len(found) > 0 {
		return found, nil
	}
	return []movie{}, err
}
