package main

import (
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
