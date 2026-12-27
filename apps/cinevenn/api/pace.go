package main

import (
	"sync"
	"time"
)

const (
	// How many requests one person can send at once, and how many more each second after that. Swiping
	// takes about two a second at most.
	paceBurst  = 300
	paceSecond = 5
	// One that can ask TMDB for many things counts as this many, because everybody waits in the same line there.
	paceMovies = 5
	// The most people that are kept in memory. Each one takes only a few bytes.
	maxPaces = 20_000
)

// pace keeps one account from asking for more than a person could, because anyone can sign up and every
// request costs a little. It is enough to count in memory, because there is only one server.
type pace struct {
	now func() time.Time

	mu   sync.Mutex
	left map[string]allowance
}

type allowance struct {
	requests float64
	at       time.Time
}

func newPace(now func() time.Time) *pace {
	return &pace{now: now, left: map[string]allowance{}}
}

// costOf returns as how many requests one for this route counts.
func costOf(route string) float64 {
	switch route {
	case "GET /api/deck", "GET /api/search", "GET /api/starters":
		return paceMovies
	}
	return 1
}

// allows says whether this person may send another request now, and counts it as this many.
func (p *pace) allows(uid string, cost float64) bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	now := p.now()
	have, ok := p.left[uid]
	if !ok {
		makeRoom(p.left, maxPaces)
		have = allowance{paceBurst, now}
	}
	have.requests = min(paceBurst, have.requests+now.Sub(have.at).Seconds()*paceSecond)
	have.at = now
	allowed := have.requests >= cost
	if allowed {
		have.requests -= cost
	}
	p.left[uid] = have
	return allowed
}
