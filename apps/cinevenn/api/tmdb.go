package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"sync"
	"time"
)

var (
	// errNoMovie means that TMDB answered, and has no such movie.
	errNoMovie = errors.New("TMDB has no such movie")
	// errTMDB means that TMDB gave no usable answer: it is down, slow or refuses the token.
	errTMDB = errors.New("TMDB gave no usable answer")
)

// tmdb asks TMDB, the only source of movie data. Nothing else in the API calls it.
type tmdb struct {
	base  string
	token string
	http  *http.Client

	// TMDB refuses more than about 50 requests a second, so each one waits for its turn.
	turns sync.Mutex
	next  time.Time
}

const (
	// The page gives up on the API after ten seconds, and by then it should know that TMDB is to blame.
	tmdbTimeout = 4 * time.Second
	tmdbSpacing = 25 * time.Millisecond
	// Nobody waits longer than this for a turn. When the line is that long, TMDB counts as down.
	tmdbLine = 4 * time.Second
	// TMDB refuses to show any list beyond this page.
	tmdbLastPage = 500
)

func newTMDB(base, token string) *tmdb {
	return &tmdb{base: base, token: token, http: &http.Client{Timeout: tmdbTimeout}}
}

type genre struct {
	ID   int    `json:"id" firestore:"id"`
	Name string `json:"name" firestore:"name"`
}

// tmdbMovie holds the parts of TMDB's answers that are used. A movie in a list has GenreIDs, and one
// asked for by its id has Genres.
type tmdbMovie struct {
	ID          int     `json:"id"`
	Title       string  `json:"title"`
	ReleaseDate string  `json:"release_date"`
	PosterPath  string  `json:"poster_path"`
	Overview    string  `json:"overview"`
	VoteAverage float64 `json:"vote_average"`
	VoteCount   int     `json:"vote_count"`
	Popularity  float64 `json:"popularity"`
	Language    string  `json:"original_language"`
	GenreIDs    []int   `json:"genre_ids"`
	Genres      []genre `json:"genres"`
}

type tmdbList struct {
	Results    []tmdbMovie `json:"results"`
	TotalPages int         `json:"total_pages"`
}

func (t *tmdb) movie(ctx context.Context, id int) (tmdbMovie, error) {
	var found tmdbMovie
	err := t.get(ctx, fmt.Sprintf("/movie/%d", id), nil, &found)
	return found, err
}

// All discovery lists have the same US availability, release and genre restrictions.
func (t *tmdb) popular(ctx context.Context, key pageKey, day string) (tmdbList, error) {
	query := url.Values{
		"sort_by":                  {"popularity.desc"},
		"include_adult":            {"false"},
		"primary_release_date.lte": {day},
		"watch_region":             {"US"},
		// The same ways as in atHome. Without "buy", because pre-orders of movies that are still in
		// theaters count as that.
		"with_watch_monetization_types": {"flatrate|free|ads|rent"},
		"page":                          {strconv.Itoa(key.number)},
	}
	switch key.pool {
	case byGenre:
		query.Set("vote_count.gte", strconv.Itoa(knownVotes))
		query.Set("vote_average.gte", strconv.FormatFloat(goodRating, 'f', -1, 64))
	case byVotes:
		query.Set("sort_by", "vote_count.desc")
		query.Set("vote_count.gte", strconv.Itoa(blockbusterVotes))
	case byRating:
		query.Set("sort_by", "vote_average.desc")
		query.Set("vote_count.gte", strconv.Itoa(knownVotes))
	case lessKnown:
		query.Set("vote_count.lte", strconv.Itoa(knownVotes-1))
	}
	if key.genre != 0 {
		query.Set("with_genres", strconv.Itoa(key.genre))
	}
	var list tmdbList
	err := t.get(ctx, "/discover/movie", query, &list)
	return list, err
}

// wellKnown returns the movies of one genre that the most people have voted for at TMDB.
func (t *tmdb) wellKnown(ctx context.Context, genre int) (tmdbList, error) {
	var list tmdbList
	err := t.get(ctx, "/discover/movie", url.Values{"sort_by": {"vote_count.desc"}, "include_adult": {"false"}, "with_genres": {strconv.Itoa(genre)}}, &list)
	return list, err
}

// similar returns the movies that TMDB recommends to someone who liked this one, the best ones first.
func (t *tmdb) similar(ctx context.Context, id int) (tmdbList, error) {
	var list tmdbList
	err := t.get(ctx, fmt.Sprintf("/movie/%d/recommendations", id), nil, &list)
	return list, err
}

// search returns one page of the movies that TMDB finds for this text.
func (t *tmdb) search(ctx context.Context, text string, page int) (tmdbList, error) {
	var list tmdbList
	err := t.get(ctx, "/search/movie", url.Values{"query": {text}, "include_adult": {"false"}, "page": {strconv.Itoa(page)}}, &list)
	return list, err
}

// tmdbPlaces are the services that offer a movie in one country, by how they offer it.
type tmdbPlaces struct {
	Link     string        `json:"link"`
	Flatrate []tmdbService `json:"flatrate"`
	Free     []tmdbService `json:"free"`
	Ads      []tmdbService `json:"ads"`
	Rent     []tmdbService `json:"rent"`
	Buy      []tmdbService `json:"buy"`
}

// atHome says whether the movie can be watched at home now, and not only be ordered for later.
func (p tmdbPlaces) atHome() bool {
	return len(p.Flatrate)+len(p.Free)+len(p.Ads)+len(p.Rent) > 0
}

type tmdbService struct {
	Name     string `json:"provider_name"`
	Priority int    `json:"display_priority"`
}

// places returns where a movie can be watched in the United States.
func (t *tmdb) places(ctx context.Context, id int) (tmdbPlaces, error) {
	var found struct {
		Results map[string]tmdbPlaces `json:"results"`
	}
	err := t.get(ctx, fmt.Sprintf("/movie/%d/watch/providers", id), nil, &found)
	return found.Results["US"], err
}

func (t *tmdb) genres(ctx context.Context) ([]genre, error) {
	var list struct {
		Genres []genre `json:"genres"`
	}
	err := t.get(ctx, "/genre/movie/list", nil, &list)
	return list.Genres, err
}

// get reads TMDB's JSON answer into `into`. It returns errNoMovie or errTMDB, or errSlowDown for
// someone who has asked for too much.
func (t *tmdb) get(ctx context.Context, path string, query url.Values, into any) error {
	if err := spend(ctx, paceLookup); err != nil {
		return err
	}
	if err := t.wait(ctx); err != nil {
		return fmt.Errorf("%w: %s: waiting for a turn: %w", errTMDB, path, err)
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, t.base+path+"?"+query.Encode(), nil)
	if err != nil {
		return err
	}
	// The token goes in a header, never in the address, because errors and logs name the address.
	request.Header.Set("Authorization", "Bearer "+t.token)
	request.Header.Set("Accept", "application/json")
	response, err := t.http.Do(request)
	if err != nil {
		// This error names the whole address, and with it what someone searched for.
		var failed *url.Error
		if errors.As(err, &failed) {
			err = failed.Err
		}
		return fmt.Errorf("%w: %s: %v", errTMDB, path, err)
	}
	defer response.Body.Close()
	if response.StatusCode == http.StatusNotFound {
		return errNoMovie
	}
	if response.StatusCode != http.StatusOK {
		// Reading a short answer to its end lets the connection be used again.
		_, _ = io.CopyN(io.Discard, response.Body, 4096)
		return fmt.Errorf("%w: %s: status %d", errTMDB, path, response.StatusCode)
	}
	if err := json.NewDecoder(response.Body).Decode(into); err != nil {
		return fmt.Errorf("%w: %s: %v", errTMDB, path, err)
	}
	return nil
}

// wait returns when it is this request's turn.
func (t *tmdb) wait(ctx context.Context) error {
	// One that was given up already would only make the others wait longer.
	if err := ctx.Err(); err != nil {
		return err
	}
	t.turns.Lock()
	now := time.Now()
	if t.next.Before(now) {
		t.next = now
	}
	pause := t.next.Sub(now)
	until, limited := ctx.Deadline()
	switch {
	case pause > tmdbLine:
		t.turns.Unlock()
		return errors.New("the line is too long")
	case limited && t.next.After(until):
		// It would be too late, so it leaves the turn to somebody else.
		t.turns.Unlock()
		<-ctx.Done()
		return ctx.Err()
	}
	t.next = t.next.Add(tmdbSpacing)
	t.turns.Unlock()
	if pause == 0 {
		return ctx.Err()
	}
	select {
	case <-time.After(pause):
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}
