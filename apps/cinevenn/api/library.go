package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"slices"
	"strconv"
	"sync"
	"sync/atomic"
	"time"
)

const (
	day = 24 * time.Hour
	// Details this old are never used again. TMDB's terms allow six months at most.
	keepDetails = 30 * day
	// From this age they are fetched again as soon as a list needs them. Between the two ages, the
	// saved ones still do while TMDB is down.
	refreshDetails = 25 * day
	// One request spends about this long at most on fetching details again. The next one goes on with the rest.
	refreshTime    = 4 * time.Second
	refreshWorkers = 10
	// After this many failures in one request, TMDB counts as down and the rest isn't tried.
	refreshFailures = 3
	// How long the popular lists, the names of the genres and where to watch a movie are used before
	// they are fetched again. They are kept in memory only.
	keepPages  = time.Hour
	keepGenres = day
	keepPlaces = day
	// The same for the well-known movies of a genre and those like another one.
	keepLists = day
	// For this many years after a movie came out, atHome asks where it can be watched.
	newYears = 1
	// How long one deck asks about the new movies that friends want. The answers are kept, so the next
	// one goes on with the rest.
	homeTime = 2 * time.Second
	// The most that is kept in memory, at about a kilobyte for each movie.
	maxKnown  = 20_000
	maxPages  = 500
	maxLists  = 1_000
	maxPlaces = 5_000
	// A movie that this many people have rated at TMDB is well known. TMDB's popularity alone doesn't say that:
	// it follows what is new and looked at this week.
	knownVotes       = 1_000
	blockbusterVotes = 10_000
	// One that is rated at least this well at TMDB is good.
	goodRating = 6.5
	// The most pages of the popular list fetched at the same time.
	maxAtOnce = 8
	// The most pages of a search that are read, with 20 movies each. Whoever looks for another one types
	// more of its title.
	searchPages = 5
	// How long the pages after the first one may take. The search goes on with those that have come by then.
	searchTime = 2 * time.Second
)

// movie is what is saved about a movie. The marks hold only its id.
type movie struct {
	ID       int       `firestore:"id"`
	Title    string    `firestore:"title"`    // empty when nothing is known about the movie
	Year     int       `firestore:"year"`     // 0 when TMDB doesn't say
	Released string    `firestore:"released"` // the day, as in 2006-01-02, or empty when TMDB doesn't say
	Poster   string    `firestore:"poster"`   // the picture's path at TMDB, or empty
	Genres   []genre   `firestore:"genres"`
	Overview string    `firestore:"overview"`
	Rating   float64   `firestore:"rating"`
	Votes    int       `firestore:"votes"` // how many people have rated it
	Fetched  time.Time `firestore:"fetched"`
	// These are needed only for ranking live discovery and recommendation results.
	Popularity float64 `firestore:"-"`
	Language   string  `firestore:"-"`
}

func (m movie) hasGenre(id int) bool {
	for _, genre := range m.Genres {
		if genre.ID == id {
			return true
		}
	}
	return false
}

// shelf is where details stay when the server stops: Firestore, or a map in tests.
type shelf interface {
	load(ctx context.Context, ids []int) (map[int]movie, error)
	save(ctx context.Context, movies []movie) error
	// drop throws away the details that were fetched before this time.
	drop(ctx context.Context, before time.Time) error
}

// library knows about movies. It asks its memory first, then the shelf, then TMDB.
type library struct {
	tmdb  *tmdb
	shelf shelf
	now   func() time.Time

	mu     sync.Mutex
	known  map[int]knownMovie
	gone   map[int]time.Time // when TMDB said that it has no such movie
	pages  map[pageKey]page
	lists  map[listKey]page
	genres genreList
	places map[int]places
}

type knownMovie struct {
	movie
	saved bool
}

// Sorting and vote filters are part of the key so distinct lists never share a page.
type pageKey struct {
	genre, number int
	pool          pool
}

type pool int

const (
	byPopularity pool = iota
	byVotes
	byRating
	lessKnown
	byGenre
)

// listKey names a list that has only one page: the well-known movies of a genre, or those like a movie.
type listKey struct {
	kind string
	id   int
}

type page struct {
	movies  []movie
	last    int
	fetched time.Time
}

type genreList struct {
	all     []genre
	fetched time.Time
}

func newLibrary(tmdb *tmdb, shelf shelf, now func() time.Time) *library {
	return &library{
		tmdb: tmdb, shelf: shelf, now: now,
		known: map[int]knownMovie{}, gone: map[int]time.Time{}, pages: map[pageKey]page{}, lists: map[listKey]page{}, places: map[int]places{},
	}
}

// younger says whether something fetched then is still younger than this age.
func (l *library) younger(fetched time.Time, age time.Duration) bool {
	return l.now().Sub(fetched) < age
}

func (l *library) remember(saved bool, movies ...movie) {
	l.mu.Lock()
	defer l.mu.Unlock()
	for _, m := range movies {
		makeRoom(l.known, maxKnown)
		l.known[m.ID] = knownMovie{m, saved}
	}
}

// makeRoom drops any one entry of a map that holds as many as it may.
func makeRoom[K comparable, V any](kept map[K]V, most int) {
	if len(kept) < most {
		return
	}
	for key := range kept {
		delete(kept, key)
		return
	}
}

// fromTMDB turns TMDB's answer into a movie. names is needed for a movie in a list, which has only the
// ids of its genres.
func (l *library) fromTMDB(found tmdbMovie, names map[int]string) movie {
	m := movie{
		Popularity: found.Popularity, Language: found.Language,
		ID: found.ID, Title: found.Title, Poster: found.PosterPath, Genres: found.Genres,
		Overview: found.Overview, Rating: found.VoteAverage, Votes: found.VoteCount, Released: found.ReleaseDate, Fetched: l.now(),
	}
	if len(found.ReleaseDate) >= 4 {
		m.Year, _ = strconv.Atoi(found.ReleaseDate[:4])
	}
	for _, id := range found.GenreIDs {
		if name, ok := names[id]; ok {
			m.Genres = append(m.Genres, genre{id, name})
		}
	}
	return m
}

// details returns what is known about these movies. One that has no saved details, and that TMDB can't
// tell about right now, is missing from the answer. Each id may be there only once.
func (l *library) details(ctx context.Context, ids []int) (map[int]movie, error) {
	return l.detailsWithin(ctx, ids, refreshTime)
}

// detailsWithin is the same with a limit of its own for the time that fetching details may take.
func (l *library) detailsWithin(ctx context.Context, ids []int, most time.Duration) (map[int]movie, error) {
	found, err := l.kept(ctx, ids)
	if err != nil {
		return nil, err
	}
	var old []int
	for _, id := range ids {
		if m, ok := found[id]; !ok || !l.younger(m.Fetched, refreshDetails) {
			old = append(old, id)
		}
	}
	for _, m := range l.refresh(ctx, old, most) {
		found[m.ID] = m
	}
	return found, nil
}

// kept is the same without asking TMDB.
func (l *library) kept(ctx context.Context, ids []int) (map[int]movie, error) {
	found := make(map[int]movie, len(ids))
	var unknown []int
	l.mu.Lock()
	for _, id := range ids {
		if m, ok := l.known[id]; ok && l.younger(m.Fetched, keepDetails) {
			found[id] = m.movie
		} else {
			unknown = append(unknown, id)
		}
	}
	l.mu.Unlock()

	if len(unknown) > 0 {
		// All at once, because half a list would be of no use and would have to be read again.
		if err := spendReads(ctx, len(unknown)); err != nil {
			return nil, err
		}
		saved, err := l.shelf.load(ctx, unknown)
		if err != nil {
			return nil, err
		}
		for id, m := range saved {
			if l.younger(m.Fetched, keepDetails) {
				found[id] = m
				l.remember(true, m)
			}
		}
	}
	return found, nil
}

// tidy throws away the details that are too old to be used, saved ones included. Without it, those of
// a movie that nobody looks at again would stay forever.
func (l *library) tidy(ctx context.Context) error {
	l.mu.Lock()
	for id, m := range l.known {
		if !l.younger(m.Fetched, keepDetails) {
			delete(l.known, id)
		}
	}
	l.mu.Unlock()
	return l.shelf.drop(ctx, l.now().Add(-keepDetails))
}

// keepTidy tidies up at once and then every day, until the server stops.
func (l *library) keepTidy(ctx context.Context) {
	for {
		if err := l.tidy(ctx); err != nil && ctx.Err() == nil {
			log.Printf("throwing away old details: %v", err)
		}
		select {
		case <-time.After(day):
		case <-ctx.Done():
			return
		}
	}
}

// refresh fetches as many of these movies from TMDB as it can in this time, and saves them.
func (l *library) refresh(ctx context.Context, ids []int, most time.Duration) []movie {
	l.mu.Lock()
	var asked []int
	for _, id := range ids {
		if when, ok := l.gone[id]; !ok || !l.younger(when, day) {
			asked = append(asked, id)
		}
	}
	l.mu.Unlock()
	if len(asked) == 0 {
		return nil
	}

	// Reading these details has counted already, and nobody can make them grow old sooner.
	limited, stop := context.WithTimeout(alreadyPaid(ctx), most)
	defer stop()
	var (
		mu       sync.Mutex
		fetched  []movie
		failures int
		workers  sync.WaitGroup
	)
	next := make(chan int)
	for range min(refreshWorkers, len(asked)) {
		workers.Go(func() {
			for id := range next {
				answer, err := l.tmdb.movie(limited, id)
				mu.Lock()
				switch {
				case err == nil:
					fetched = append(fetched, l.fromTMDB(answer, nil))
				case errors.Is(err, errNoMovie):
					l.mu.Lock()
					l.gone[id] = l.now()
					l.mu.Unlock()
				case limited.Err() == nil:
					log.Printf("details of movie %d: %v", id, err)
					if failures++; failures == refreshFailures {
						stop()
					}
				}
				mu.Unlock()
			}
		})
	}
	for _, id := range asked {
		select {
		case next <- id:
		case <-limited.Done():
		}
	}
	close(next)
	workers.Wait()

	if len(fetched) > 0 {
		// The details are good even when they can't be saved, and then the next request fetches them again.
		err := l.shelf.save(ctx, fetched)
		if err != nil {
			log.Printf("saving the details of %d movies: %v", len(fetched), err)
		}
		l.remember(err == nil, fetched...)
	}
	return fetched
}

// keep makes sure that this movie exists and that its details are saved, so that lists can show it
// while TMDB is down. It returns errNoMovie when TMDB has no such movie.
func (l *library) keep(ctx context.Context, id int) error {
	l.mu.Lock()
	m, ok := l.known[id]
	l.mu.Unlock()
	if !ok || !l.younger(m.Fetched, refreshDetails) {
		saved, err := l.shelf.load(ctx, []int{id})
		if err != nil {
			return err
		}
		m = knownMovie{saved[id], true}
		if !l.younger(m.Fetched, refreshDetails) {
			answer, err := l.tmdb.movie(ctx, id)
			if err == nil {
				m = knownMovie{l.fromTMDB(answer, nil), false}
			} else if errors.Is(err, errNoMovie) || !l.younger(m.Fetched, keepDetails) {
				return err
			}
		}
	}
	if !m.saved {
		if err := l.shelf.save(ctx, []movie{m.movie}); err != nil {
			return err
		}
	}
	l.remember(true, m.movie)
	return nil
}

// allGenres returns TMDB's genres, in TMDB's order.
func (l *library) allGenres(ctx context.Context) ([]genre, error) {
	l.mu.Lock()
	list := l.genres
	l.mu.Unlock()
	if list.all != nil && l.younger(list.fetched, keepGenres) {
		return list.all, nil
	}
	all, err := l.tmdb.genres(ctx)
	if err != nil {
		return nil, err
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	l.genres = genreList{all, l.now()}
	return all, nil
}

// fromList turns one of TMDB's lists into movies and remembers them, so that marking one of them needs
// no other request.
func (l *library) fromList(ctx context.Context, list []tmdbMovie) ([]movie, error) {
	genres, err := l.allGenres(ctx)
	if err != nil {
		return nil, err
	}
	names := make(map[int]string, len(genres))
	for _, genre := range genres {
		names[genre.ID] = genre.Name
	}
	movies := make([]movie, 0, len(list))
	for _, found := range list {
		movies = append(movies, l.fromTMDB(found, names))
	}
	l.remember(false, movies...)
	return movies, nil
}

// popular is the broad list. Keep looking past marked movies even for someone with thousands of marks.
func (l *library) popular(ctx context.Context, genre, count int, used map[int]bool) ([]movie, error) {
	return l.discover(ctx, pageKey{genre: genre, pool: byPopularity}, count, used, nil)
}

// Each list looks past cached pages and fetches at most one batch of new pages.
// Only the broad list may go farther, to get past a long history of marks.
func (l *library) discover(ctx context.Context, key pageKey, count int, used map[int]bool, tastes []taste) ([]movie, error) {
	limit := tmdbLastPage
	l.mu.Lock()
	for number := 1; number <= tmdbLastPage; number++ {
		p, ok := l.pages[pageKey{key.genre, number, key.pool}]
		if !ok || !l.younger(p.fetched, keepPages) {
			limit = min(limit, number+maxAtOnce-1)
			break
		}
	}
	l.mu.Unlock()

	// Keep alternatives for international films, the lower-rated blockbuster and E32.
	// They cannot fill every place, so look beyond them for good English originals.
	// Similar-movie bonuses are still coming in. Use genres only to guide the search.
	preferred := 0
	var found []movie
	last := 1
	for first, width := 1, 1; first <= last; first, width = first+width, min(width*2, maxAtOnce) {
		pages, err := atOnce(first, min(first+width-1, last), func(number int) (page, error) {
			return l.popularPage(ctx, pageKey{key.genre, number, key.pool})
		})
		for _, page := range pages {
			last = min(page.last, limit)
			for _, m := range page.movies {
				if used[m.ID] {
					continue
				}
				used[m.ID] = true
				fits := m.Language == "en" && m.Rating >= goodRating
				if fits && len(tastes) > 0 && (key.pool == byRating || key.pool == lessKnown) {
					fits = collection{}.liking(tastes, m) >= clearDislike
				}
				if fits {
					preferred++
				}
				found = append(found, m)
				if preferred == count {
					return found, nil
				}
			}
			if key.pool == byPopularity && len(found) < count {
				last = min(page.last, tmdbLastPage)
			}
		}
		if err != nil {
			return found, err
		}
	}
	return found, nil
}

// atOnce asks for everything from number `first` to `last`, such as pages, at the same time. It returns
// the answers in their order, with an empty one in place of each that failed, and what went wrong.
func atOnce[T any](first, last int, ask func(number int) (T, error)) ([]T, error) {
	answers := make([]T, max(0, last-first+1))
	problems := make([]error, len(answers))
	var requests sync.WaitGroup
	for index := range answers {
		requests.Go(func() { answers[index], problems[index] = ask(first + index) })
	}
	requests.Wait()
	return answers, errors.Join(problems...)
}

func (l *library) popularPage(ctx context.Context, key pageKey) (page, error) {
	l.mu.Lock()
	kept, ok := l.pages[key]
	l.mu.Unlock()
	if ok && l.younger(kept.fetched, keepPages) {
		return kept, nil
	}
	list, err := l.tmdb.popular(ctx, key, l.now().UTC().Format(time.DateOnly))
	if err != nil {
		return page{}, err
	}
	movies, err := l.fromList(ctx, list.Results)
	if err != nil {
		return page{}, err
	}
	kept = page{movies, list.TotalPages, l.now()}
	l.mu.Lock()
	defer l.mu.Unlock()
	makeRoom(l.pages, maxPages)
	l.pages[key] = kept
	return kept, nil
}

// wellKnown returns the 20 best known movies of a genre.
func (l *library) wellKnown(ctx context.Context, genre int) ([]movie, error) {
	return l.list(ctx, listKey{"well-known", genre}, l.tmdb.wellKnown)
}

// similar returns up to 20 movies that TMDB recommends to someone who liked this one.
func (l *library) similar(ctx context.Context, id int) ([]movie, error) {
	return l.list(ctx, listKey{"similar", id}, l.tmdb.similar)
}

func (l *library) list(ctx context.Context, key listKey, ask func(context.Context, int) (tmdbList, error)) ([]movie, error) {
	l.mu.Lock()
	kept, ok := l.lists[key]
	l.mu.Unlock()
	if ok && l.younger(kept.fetched, keepLists) {
		return kept.movies, nil
	}
	list, err := ask(ctx, key.id)
	if err != nil && !errors.Is(err, errNoMovie) {
		return nil, err
	}
	movies, err := l.fromList(ctx, list.Results)
	if err != nil {
		return nil, err
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	makeRoom(l.lists, maxLists)
	l.lists[key] = page{movies: movies, fetched: l.now()}
	return movies, nil
}

// search returns the movies that TMDB finds for this text, the best ones first, and at most the first hundred.
func (l *library) search(ctx context.Context, text string) ([]movie, error) {
	first, err := l.tmdb.search(ctx, text, 1)
	if err != nil {
		return nil, err
	}
	limited, stop := context.WithTimeout(ctx, searchTime)
	defer stop()
	more, err := atOnce(2, min(first.TotalPages, searchPages), func(number int) (tmdbList, error) {
		return l.tmdb.search(limited, text, number)
	})
	if err != nil && ctx.Err() == nil {
		log.Printf("a search goes on without some of its pages: %v", err)
	}
	list := first.Results
	for _, page := range more {
		list = append(list, page.Results...)
	}
	// TMDB's order can change between two pages, and then one movie is on both.
	seen := map[int]bool{}
	list = slices.DeleteFunc(list, func(found tmdbMovie) bool {
		before := seen[found.ID]
		seen[found.ID] = true
		return before
	})
	return l.fromList(ctx, list)
}

// places are the services where a movie can be watched in the United States.
type places struct {
	stream  []string // with a subscription, free or with ads
	rent    []string // for rent or for sale
	link    string   // TMDB's page about it
	atHome  bool     // it can be watched now, and not only be ordered for later
	fetched time.Time
}

func (l *library) placesOf(ctx context.Context, id int) (places, error) {
	l.mu.Lock()
	kept, ok := l.places[id]
	l.mu.Unlock()
	if ok && l.younger(kept.fetched, keepPlaces) {
		return kept, nil
	}
	found, err := l.tmdb.places(ctx, id)
	if err != nil {
		return places{}, err
	}
	kept = places{
		stream:  services(found.Flatrate, found.Free, found.Ads),
		rent:    services(found.Rent, found.Buy),
		link:    found.Link,
		atHome:  found.atHome(),
		fetched: l.now(),
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	makeRoom(l.places, maxPlaces)
	l.places[id] = kept
	return kept, nil
}

// isAway says whether it is known, without asking TMDB, that this movie can't be watched at home.
func (l *library) isAway(m movie) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	kept, ok := l.places[m.ID]
	return ok && !kept.atHome && l.younger(kept.fetched, keepPlaces)
}

// atHome returns those of these movies that are out and can be watched at home. Unless it is `strict`, it
// asks TMDB only about the new ones, because a movie that has been out for longer has left the theaters,
// and it takes the old ones as they are. One that TMDB can't tell about right now is missing, and
// `failures` says how many of those there are.
func (l *library) atHome(ctx context.Context, movies []movie, strict bool) (kept []movie, failures int, problem error) {
	var failed atomic.Int32
	now := l.now().UTC()
	today, old := now.Format(time.DateOnly), now.AddDate(-newYears, 0, 0).Format(time.DateOnly)
	home, err := atOnce(0, len(movies)-1, func(index int) (bool, error) {
		m := movies[index]
		if m.Released > today {
			return false, nil
		}
		released := m.Released
		if released == "" && m.Year != 0 {
			// These details were saved before the day was. Until they are fetched again, the year has to do.
			released = fmt.Sprintf("%d-12-31", m.Year)
		}
		if released <= old && !strict {
			return true, nil
		}
		found, err := l.placesOf(ctx, m.ID)
		if errors.Is(err, errNoMovie) {
			return false, nil
		}
		if err != nil {
			failed.Add(1)
		}
		return found.atHome, err
	})
	if err != nil && ctx.Err() == nil {
		log.Printf("leaving out movies that may not be out at home: %v", err)
	}
	for index, m := range movies {
		if home[index] {
			kept = append(kept, m)
		}
	}
	return kept, int(failed.Load()), err
}

// services returns the names in these lists in TMDB's order, each one once.
func services(lists ...[]tmdbService) []string {
	all := slices.Concat(lists...)
	slices.SortStableFunc(all, func(a, b tmdbService) int { return a.Priority - b.Priority })
	names := []string{}
	for _, service := range all {
		if !slices.Contains(names, service.Name) {
			names = append(names, service.Name)
		}
	}
	return names
}
