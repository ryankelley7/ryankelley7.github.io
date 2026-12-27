package main

import (
	"context"
	"errors"
	"testing"
	"time"
)

func TestPace(t *testing.T) {
	now := time.Date(2027, 1, 1, 12, 0, 0, 0, time.UTC)
	p := newPace(func() time.Time { return now })
	allowed := func(uid string, tries int) (count int) {
		for range tries {
			if p.allows(uid, 1) {
				count++
			}
		}
		return count
	}
	for _, step := range []struct {
		wait time.Duration
		uid  string
		want int
	}{
		{0, "ann", paceBurst}, {0, "ann", 0}, {0, "ben", paceBurst},
		{100 * time.Millisecond, "ann", 0}, {900 * time.Millisecond, "ann", paceSecond},
		{time.Hour, "ann", paceBurst},
	} {
		now = now.Add(step.wait)
		if got := allowed(step.uid, paceBurst+50); got != step.want {
			t.Errorf("%s, %v later: %d requests got through, want %d", step.uid, step.wait, got, step.want)
		}
	}
	now = now.Add(time.Hour)
	for number := range paceBurst / paceMovies {
		if !p.allows("ann", costOf("GET /api/deck")) {
			t.Fatalf("deck %d didn't get through", number+1)
		}
	}
	if p.allows("ann", 1) {
		t.Error("the decks count no more than other requests")
	}
}

func TestReadsAndLookupsCount(t *testing.T) {
	w := newWorld(t, 20_000)
	p := newPace(func() time.Time { return w.now })
	ann, ben := p.paidBy(t.Context(), "ann"), p.paidBy(t.Context(), "ben")
	details := func(ctx context.Context, first, count int) error {
		_, err := w.kept(ctx, from(first, first+count-1))
		return err
	}
	left := func(uid string) float64 { return p.left[uid].requests }

	// A long list comes, although it takes more than Ann has left. Then she has to wait, and nobody else.
	if err := details(ann, 1, paceBurst*paceReads+10*paceReads); err != nil || left("ann") != -10 {
		t.Fatalf("a long list: %v, with %v requests left", err, left("ann"))
	}
	if err := details(ann, 1, 1); !errors.Is(err, errSlowDown) || p.allows("ann", 1) {
		t.Errorf("Ann can go on at once: %v", err)
	}
	if err := details(ben, 1, 2*paceReads); err != nil || left("ben") != paceBurst-2 {
		t.Errorf("Ben: %v, with %v requests left", err, left("ben"))
	}
	// What has been read already counts even then.
	if spentReads(ann, 5*paceReads); left("ann") != -15 {
		t.Errorf("reads that are done left Ann with %v requests, want -15", left("ann"))
	}
	w.now = w.now.Add(15 * time.Second / paceSecond)
	if err := details(ann, 1, paceReads); err != nil {
		t.Errorf("after waiting: %v", err)
	}

	// What is known already costs nothing, and neither does what the server does by itself.
	w.now = w.now.Add(time.Hour)
	for _, step := range []struct {
		what string
		do   func() error
		want float64
	}{
		{"asking where to watch a movie", func() error { _, err := w.placesOf(ben, 1); return err }, paceLookup},
		{"asking that again", func() error { _, err := w.placesOf(ben, 1); return err }, 0},
		{"marking a movie that nobody has seen here", func() error { return w.keep(ben, 7) }, paceLookup},
		{"marking it again", func() error { return w.keep(ben, 7) }, 0},
		{"its details", func() error { return details(ben, 7, 1) }, 0},
		{"a deck's look at what is out at home", func() error { w.atHome(ben, []movie{{ID: 9}}, true); return nil }, paceLookup},
		// One page of the popular movies, and the names of the genres.
		{"new cards", func() error { _, err := w.popular(ben, 0, deckSize, map[int]bool{}); return err }, 2 * paceLookup},
		{"cards from a page that is kept", func() error { _, err := w.popular(ben, 0, deckSize, map[int]bool{}); return err }, 0},
		{"the server's own reads", func() error { return details(t.Context(), 100, 500) }, 0},
	} {
		p.left["ben"] = allowance{paceBurst, w.now}
		if err := step.do(); err != nil || paceBurst-left("ben") != step.want {
			t.Errorf("%s: %v, and it counted as %v, want %v", step.what, err, paceBurst-left("ben"), step.want)
		}
	}
}
