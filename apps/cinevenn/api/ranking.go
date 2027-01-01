package main

import (
	"cmp"
	"math"
	"slices"
)

// R25 compares recommendations in groups of ten, starting after friends' picks.
type place int

const (
	blockbuster place = iota
	personal
	topRated
	discovery
)

var sequence = [...]place{blockbuster, personal, topRated, blockbuster, personal, discovery, blockbuster, topRated, personal, blockbuster}

type candidate struct {
	movie
	adjusted  float64
	score     float64
	tasteStep int
	disliked  bool
}

func rank(m movie, preference float64) candidate {
	votes := float64(m.Votes)
	adjusted := (votes*cmp.Or(m.Rating, middleRating) + middleVotes*middleRating) / (votes + middleVotes)
	taste := min(1, max(0, 0.5+preference/4))
	recognition := min(1, math.Log10(1+votes)/5)
	quality := min(1, max(0, (adjusted-5)/4))
	popularity := m.Popularity / (m.Popularity + 100)
	// Scale preference before adding the midpoint so that, for example,
	// -1.6 lands on step 1 instead of just below it. Keep the score unrounded.
	step := min(10, max(0, int(5+float64(2.5*preference))))
	return candidate{
		movie: m, adjusted: adjusted, tasteStep: step, disliked: preference < clearDislike,
		score: 35*taste + 30*recognition + 25*quality + 10*popularity,
	}
}

type allowances struct {
	international int
	lowerRated    bool
}

// A lower number wins. First try the requested place, then fall back in the order in E32.
// At each fallback step for top rated and discovery, disliked movies wait behind the rest.
func (left allowances) priority(c candidate, p place) int {
	language := c.Language == "en" || (left.international > 0 && c.Language != "" && c.Language != "xx" && c.Language != "und" && c.adjusted >= 7.5)
	good := c.Rating >= goodRating
	avoid := (p == topRated || p == discovery) && c.disliked
	if language && !avoid {
		switch p {
		case blockbuster:
			if c.Votes >= blockbusterVotes && (good || left.lowerRated && c.Rating >= 6) {
				return 0
			}
		case personal, topRated:
			if good && c.Votes >= knownVotes {
				return 0
			}
		case discovery:
			if good && c.Votes < knownVotes {
				return 0
			}
		}
	}
	step := 1
	switch {
	case c.Rating == 0:
		step = 7
	case !good:
		step = 5
	case !language:
		step = 3
	}
	if avoid {
		step++
	}
	return step
}

func byScore(a, b candidate) int {
	return cmp.Or(cmp.Compare(b.score, a.score), cmp.Compare(a.ID, b.ID))
}

func mix(remaining []candidate, count int) []int {
	var dealt []int
	var left allowances
	for len(dealt) < count && len(remaining) > 0 {
		index := len(dealt) % len(sequence)
		if index == 0 {
			left = allowances{international: 2, lowerRated: true}
		}
		p := sequence[index]
		best := slices.MinFunc(remaining, func(a, b candidate) int {
			x, y := left.priority(a, p), left.priority(b, p)
			if x != y {
				return cmp.Compare(x, y)
			}
			if x == 0 {
				switch p {
				case personal:
					return cmp.Or(cmp.Compare(b.tasteStep, a.tasteStep), byScore(a, b))
				case topRated:
					return cmp.Or(cmp.Compare(b.adjusted, a.adjusted), byScore(a, b))
				}
			}
			return byScore(a, b)
		})
		if best.Language != "en" {
			left.international--
		}
		if p == blockbuster && best.Rating < goodRating {
			left.lowerRated = false
		}
		dealt = append(dealt, best.ID)
		remaining = slices.DeleteFunc(remaining, func(c candidate) bool { return c.ID == best.ID })
	}
	return dealt
}
