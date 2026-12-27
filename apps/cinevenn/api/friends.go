package main

import (
	"cmp"
	"context"
	"net/http"
	"slices"
	"strings"
)

func (s *server) acceptInvite(w http.ResponseWriter, r *http.Request, me person) error {
	from, err := s.store.accept(r.Context(), me.ID, r.PathValue("code"))
	if err != nil {
		return err
	}
	answer := struct {
		named
		Party string `json:"party,omitempty"`
	}{named: from.host.named()}
	if from.party != nil {
		answer.Party = from.party.ID
	}
	return reply(w, r, http.StatusOK, answer)
}

func (s *server) newInvite(w http.ResponseWriter, r *http.Request, me person) error {
	code, err := s.store.newInvite(r.Context(), me.ID)
	if err != nil {
		return err
	}
	return reply(w, r, http.StatusOK, map[string]string{"invite": code})
}

// getFriend answers with a friend's lists. What they are not interested in and what they thought of a
// movie are theirs alone, so nothing here may look at either.
func (s *server) getFriend(w http.ResponseWriter, r *http.Request, me person) error {
	found, err := s.store.friendsWith(r.Context(), me, []string{r.PathValue("id")})
	if err != nil {
		return err
	}
	friend := found[0]
	all, err := s.store.marksOf(r.Context(), friend.ID, me.ID)
	if err != nil {
		return err
	}
	wants, saw := all[0].newest(want), all[0].newest(seen)
	details, err := s.library.details(r.Context(), slices.Concat(wants, saw))
	if err != nil {
		return err
	}
	both := slices.DeleteFunc(slices.Clone(saw), func(id int) bool { return all[1][id].kind != seen })
	return reply(w, r, http.StatusOK, struct {
		named
		Want     []movieAnswer `json:"want"`
		Seen     []movieAnswer `json:"seen"`
		BothSeen []movieAnswer `json:"bothSeen"`
	}{friend.named(), answers(inOrder(wants, details)), answers(inOrder(saw, details)), answers(inOrder(both, details))})
}

// deleteFriend answers the same for someone who isn't a friend, because then nothing is left to do.
func (s *server) deleteFriend(w http.ResponseWriter, r *http.Request, me person) error {
	if id := r.PathValue("id"); me.has(id) {
		if err := s.store.unfriend(r.Context(), me.ID, id); err != nil {
			return err
		}
	}
	return done(w)
}

type almostAnswer struct {
	Movie    movieAnswer `json:"movie"`
	WantedBy []named     `json:"wantedBy"`
}

func (s *server) getMatches(w http.ResponseWriter, r *http.Request, me person) error {
	var ids []string
	for id := range strings.SplitSeq(r.URL.Query().Get("with"), ",") {
		if id != "" && !slices.Contains(ids, id) {
			ids = append(ids, id)
		}
	}
	if len(ids) == 0 {
		return errNoFriends
	}
	picked, err := s.store.friendsWith(r.Context(), me, ids)
	if err != nil {
		return err
	}
	found, err := s.compare(r.Context(), append([]person{me}, picked...))
	if err != nil {
		return err
	}
	return reply(w, r, http.StatusOK, found)
}

// comparison is what a group wants to watch.
type comparison struct {
	Matches []movieAnswer  `json:"matches"`
	Almost  []almostAnswer `json:"almost"`
}

// compare finds the movies that all of these people want, and those that come close.
func (s *server) compare(ctx context.Context, group []person) (*comparison, error) {
	all, err := s.store.marksOf(ctx, idsOf(group)...)
	if err != nil {
		return nil, err
	}

	wanted := wantedBy(all)
	matches, almost := inCommon(all, wanted)
	details, err := s.library.details(ctx, slices.Concat(matches, almost))
	if err != nil {
		return nil, err
	}
	slices.SortFunc(matches, func(a, b int) int { return better(details, a, b) })
	slices.SortFunc(almost, func(a, b int) int {
		return cmp.Or(len(wanted[b])-len(wanted[a]), better(details, a, b))
	})

	near := make([]almostAnswer, len(almost))
	for index, m := range answers(inOrder(almost, details)) {
		near[index] = almostAnswer{Movie: m, WantedBy: []named{}}
		for _, who := range wanted[m.ID] {
			near[index].WantedBy = append(near[index].WantedBy, group[who].named())
		}
	}
	return &comparison{answers(inOrder(matches, details)), near}, nil
}

// wantedBy says who wants each movie that somebody in this group wants, by their places in the group.
func wantedBy(group []marks) map[int][]int {
	wanted := map[int][]int{}
	for who, marks := range group {
		for id, mark := range marks {
			if mark.kind == want {
				wanted[id] = append(wanted[id], who)
			}
		}
	}
	return wanted
}

// inCommon returns the movies that everyone in this group wants, and those that come close, in no order.
func inCommon(group []marks, wanted map[int][]int) (matches, almost []int) {
	matches, almost = []int{}, []int{}
	for id, who := range wanted {
		if len(who) == len(group) {
			matches = append(matches, id)
		} else if !turnedDown(group, id) {
			almost = append(almost, id)
		}
	}
	return matches, almost
}

func idsOf(people []person) []string {
	ids := make([]string, len(people))
	for index, one := range people {
		ids[index] = one.ID
	}
	return ids
}

// turnedDown says whether somebody in this group has seen the movie or is not interested. The answer
// never tells which of the two it was, or that the movie was left out.
func turnedDown(group []marks, id int) bool {
	return slices.ContainsFunc(group, func(m marks) bool { return m[id].kind == seen || m[id].kind == no })
}

// better puts the movie with the higher rating first, then goes by title. One that nothing is known
// about comes last.
func better(details map[int]movie, a, b int) int {
	one, knownA := details[a]
	two, knownB := details[b]
	if knownA != knownB {
		if knownA {
			return -1
		}
		return 1
	}
	return cmp.Or(
		cmp.Compare(two.Rating, one.Rating),
		strings.Compare(strings.ToLower(one.Title), strings.ToLower(two.Title)),
		a-b,
	)
}
