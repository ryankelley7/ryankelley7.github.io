package main

import (
	"context"
	"sync"
	"time"
)

const (
	// How many requests one person can send at once, and how many more each second after that. Swiping
	// takes about two a second at most.
	paceBurst  = 600
	paceSecond = 5
	// One that can ask TMDB for many things counts as this many to begin with, because everybody waits in the
	// same line there.
	paceMovies = 5
	// What each question to TMDB counts besides. Answers that are still kept take none.
	paceLookup = 2
	// This many documents read from the database count as one request, because each of them costs money.
	paceReads = 20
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
	have := p.of(uid)
	allowed := have.requests >= cost
	if allowed {
		have.requests -= cost
	}
	p.left[uid] = have
	return allowed
}

// owes counts what a request turns out to need after it was let through. That can be more than the person
// has left, and then their next requests wait until it has come back. It returns errSlowDown for someone
// who owes something already, so that many requests at the same time can't all do this.
func (p *pace) owes(uid string, cost float64) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	have := p.of(uid)
	owing := have.requests < 0
	if !owing {
		have.requests -= cost
	}
	p.left[uid] = have
	if owing {
		return errSlowDown
	}
	return nil
}

// took counts what a request has used already, also for someone who owes something.
func (p *pace) took(uid string, cost float64) {
	p.mu.Lock()
	defer p.mu.Unlock()
	have := p.of(uid)
	have.requests -= cost
	p.left[uid] = have
}

// of returns what this person has left now. Whoever calls it holds the lock and saves the answer.
func (p *pace) of(uid string) allowance {
	now := p.now()
	have, ok := p.left[uid]
	if !ok {
		makeRoom(p.left, maxPaces)
		have = allowance{paceBurst, now}
	}
	have.requests = min(paceBurst, have.requests+now.Sub(have.at).Seconds()*paceSecond)
	have.at = now
	return have
}

type payerKey struct{}

// payer is whose request a context belongs to.
type payer struct {
	pace *pace
	uid  string
}

// paidBy returns a context whose reads and lookups count for this person.
func (p *pace) paidBy(ctx context.Context, uid string) context.Context {
	return context.WithValue(ctx, payerKey{}, payer{p, uid})
}

// alreadyPaid returns a context that counts for nobody, for work that has been paid for in another way.
func alreadyPaid(ctx context.Context) context.Context {
	return context.WithValue(ctx, payerKey{}, nil)
}

// spend counts this for whoever sent the request. What the server does by itself counts for nobody.
func spend(ctx context.Context, cost float64) error {
	if who, ok := ctx.Value(payerKey{}).(payer); ok {
		return who.pace.owes(who.uid, cost)
	}
	return nil
}

// spendReads does that for documents that are about to be read.
func spendReads(ctx context.Context, documents int) error {
	return spend(ctx, float64(documents)/paceReads)
}

// spentReads does it for documents that have been read, when their number wasn't known before.
func spentReads(ctx context.Context, documents int) {
	if who, ok := ctx.Value(payerKey{}).(payer); ok {
		who.pace.took(who.uid, float64(documents)/paceReads)
	}
}
