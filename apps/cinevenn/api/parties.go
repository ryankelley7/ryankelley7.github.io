package main

import (
	"context"
	"crypto/rand"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode"

	"cloud.google.com/go/firestore"
)

const (
	// How long a party goes on unless it is ended sooner.
	partyTime = 24 * time.Hour
	// The most people in one party, and the most parties that one person has started and not ended.
	maxMembers = 10
	maxParties = 10
)

// party is a group of people who look for a movie together. Everyone in it opened its link.
type party struct {
	ID      string    `firestore:"-"`
	Host    string    `firestore:"host"`    // who started it
	Members []string  `firestore:"members"` // everyone in it, the host too
	Invite  string    `firestore:"invite"`
	Started time.Time `firestore:"started"`
	Joined  bool      `firestore:"joined"` // somebody has joined it, and may have left again
}

func (p party) has(uid string) bool { return slices.Contains(p.Members, uid) }
func (p party) ends() time.Time     { return p.Started.Add(partyTime) }

// isOver says whether its time is up. Then it counts as gone, also while its document is still there.
func (p party) isOver() bool { return !time.Now().Before(p.ends()) }

// partyAnswer is the Party of SPEC.md's contract: a party as one person in it sees it.
type partyAnswer struct {
	ID     string    `json:"id"`
	Host   known     `json:"host"`
	Others []known   `json:"others"`
	Ends   time.Time `json:"ends"`
	Invite string    `json:"invite,omitempty"`
}

// othersAmong returns everyone in this party but this person, by name. An account that was deleted counts as
// gone.
func othersAmong(me person, in party, people map[string]person) []person {
	others := []person{}
	for _, id := range in.Members {
		if other, ok := people[id]; ok && id != me.ID {
			others = append(others, other)
		}
	}
	slices.SortFunc(others, byName)
	return others
}

func allKnown(people []person) []known {
	all := make([]known, len(people))
	for index, one := range people {
		all[index] = one.known()
	}
	return all
}

// answerFor returns nil for a party whose host's account was deleted, because nobody could end it.
func answerFor(me person, in party, people map[string]person) *partyAnswer {
	host, ok := people[in.Host]
	if !ok {
		return nil
	}
	answer := &partyAnswer{ID: in.ID, Host: host.known(), Others: allKnown(othersAmong(me, in, people)), Ends: in.ends().UTC().Truncate(time.Second)}
	if in.Host == me.ID {
		answer.Invite = in.Invite
	}
	return answer
}

func (s *server) getParties(w http.ResponseWriter, r *http.Request, me person) error {
	mine, err := s.store.partiesOf(r.Context(), me.ID)
	if err != nil {
		return err
	}
	var ids []string
	for _, one := range mine {
		ids = append(ids, one.Members...)
	}
	slices.Sort(ids)
	people, err := s.store.peopleOf(r.Context(), slices.Compact(ids))
	if err != nil {
		return err
	}
	all := []*partyAnswer{}
	for _, one := range mine {
		if answer := answerFor(me, one, people); answer != nil {
			all = append(all, answer)
		}
	}
	return reply(w, r, http.StatusOK, map[string]any{"parties": all})
}

func (s *server) startParty(w http.ResponseWriter, r *http.Request, me person) error {
	started, isNew, err := s.store.startParty(r.Context(), me.ID)
	if err != nil {
		return err
	}
	status := http.StatusOK
	if isNew {
		status = http.StatusCreated
	}
	return reply(w, r, status, answerFor(me, started, map[string]person{me.ID: me}))
}

// partyOf returns this party and the people in it, or errNotFound for someone who isn't in it.
func (s *server) partyOf(ctx context.Context, me person, id string) (party, map[string]person, error) {
	in, err := s.store.party(ctx, me.ID, id)
	if err != nil {
		return party{}, nil, err
	}
	people, err := s.store.peopleOf(ctx, slices.DeleteFunc(slices.Clone(in.Members), func(uid string) bool { return uid == me.ID }))
	if err != nil {
		return party{}, nil, err
	}
	people[me.ID] = me
	if _, ok := people[in.Host]; !ok {
		return party{}, nil, errNotFound
	}
	return in, people, nil
}

// getParty answers with what they all want too.
func (s *server) getParty(w http.ResponseWriter, r *http.Request, me person) error {
	in, people, err := s.partyOf(r.Context(), me, r.PathValue("id"))
	if err != nil {
		return err
	}
	found := &comparison{[]movieAnswer{}, []almostAnswer{}}
	// What one person wants alone is no match.
	if others := othersAmong(me, in, people); len(others) > 0 {
		if found, err = s.compare(r.Context(), append([]person{me}, others...)); err != nil {
			return err
		}
	}
	return reply(w, r, http.StatusOK, struct {
		*partyAnswer
		*comparison
	}{answerFor(me, in, people), found})
}

// getPartyNews answers with who is in it and the ids of the movies that they all want. Pages ask for this
// every few seconds, so it reads no details of movies.
func (s *server) getPartyNews(w http.ResponseWriter, r *http.Request, me person) error {
	in, people, err := s.partyOf(r.Context(), me, r.PathValue("id"))
	if err != nil {
		return err
	}
	others := othersAmong(me, in, people)
	matches := []int{}
	if len(others) > 0 {
		all, err := s.store.marksOf(r.Context(), idsOf(append([]person{me}, others...))...)
		if err != nil {
			return err
		}
		matches, _ = inCommon(all, wantedBy(all))
		slices.Sort(matches)
	}
	return reply(w, r, http.StatusOK, struct {
		Others  []known `json:"others"`
		Matches []int   `json:"matches"`
	}{allKnown(others), matches})
}

// leaveParty answers the same for a party that this person isn't in, because then nothing is left to do.
func (s *server) leaveParty(w http.ResponseWriter, r *http.Request, me person) error {
	if err := s.store.leaveParty(r.Context(), me.ID, r.PathValue("id")); err != nil && err != errNotFound {
		return err
	}
	return done(w)
}

// byName is the order in which people are listed.
func byName(a, b person) int {
	if order := strings.Compare(strings.ToLower(a.Name), strings.ToLower(b.Name)); order != 0 {
		return order
	}
	return strings.Compare(a.ID, b.ID)
}

// --- In the database ---

func readParty(snap *firestore.DocumentSnapshot) (party, error) {
	var found party
	err := snap.DataTo(&found)
	found.ID = snap.Ref.ID
	return found, err
}

// readParties reads a query's answer, the newest party first. The ones that are over are in it too.
func readParties(ctx context.Context, found *firestore.DocumentIterator) ([]party, error) {
	snaps, err := found.GetAll()
	if err != nil {
		return nil, err
	}
	// Someone can join any number of parties, and only now it is known how many there were.
	spentReads(ctx, len(snaps))
	all := make([]party, len(snaps))
	for index, snap := range snaps {
		if all[index], err = readParty(snap); err != nil {
			return nil, err
		}
	}
	slices.SortFunc(all, func(a, b party) int {
		if order := b.Started.Compare(a.Started); order != 0 {
			return order
		}
		return strings.Compare(a.ID, b.ID)
	})
	return all, nil
}

// partiesWith is the query for the parties that this person is in.
func (s *store) partiesWith(uid string) firestore.Query {
	return s.parties.Where("members", "array-contains", uid)
}

// partiesOf returns the parties that this person is in, and deletes the ones that are over.
func (s *store) partiesOf(ctx context.Context, uid string) ([]party, error) {
	all, err := readParties(ctx, s.partiesWith(uid).Documents(ctx))
	if err != nil {
		return nil, err
	}
	mine := all[:0]
	for _, one := range all {
		if !one.isOver() {
			mine = append(mine, one)
			continue
		}
		// It counts as gone either way, so the next time will do as well.
		_ = s.endIfOver(ctx, one.ID)
	}
	return mine, nil
}

// endIfOver deletes a party that is over. It looks once more, because whoever started it can have opened it
// again since.
func (s *store) endIfOver(ctx context.Context, id string) error {
	return s.db.RunTransaction(ctx, func(_ context.Context, tx *firestore.Transaction) error {
		snap, err := existing(tx.Get(s.parties.Doc(id)))
		if err != nil || snap == nil {
			return err
		}
		if found, err := readParty(snap); err != nil || !found.isOver() {
			return err
		}
		return tx.Delete(snap.Ref)
	}, attempts)
}

// isPartyID says whether Firestore can have made this id. It takes others for a path, or for a mistake.
func isPartyID(id string) bool {
	return id != "" && !strings.ContainsFunc(id, func(r rune) bool { return r > unicode.MaxASCII || !unicode.IsLetter(r) && !unicode.IsDigit(r) })
}

// partyIn returns the party that was read, or errNotFound when it is over or this person isn't in it.
func partyIn(snap *firestore.DocumentSnapshot, err error, uid string) (party, error) {
	snap, err = existing(snap, err)
	if err != nil {
		return party{}, err
	}
	if snap == nil {
		return party{}, errNotFound
	}
	found, err := readParty(snap)
	if err == nil && (!found.has(uid) || found.isOver()) {
		err = errNotFound
	}
	return found, err
}

func (s *store) party(ctx context.Context, uid, id string) (party, error) {
	if !isPartyID(id) {
		return party{}, errNotFound
	}
	snap, err := s.parties.Doc(id).Get(ctx)
	return partyIn(snap, err, uid)
}

// startParty makes a party. When nobody has joined the last one that this person started, it returns that,
// with its time starting over.
func (s *store) startParty(ctx context.Context, uid string) (started party, isNew bool, err error) {
	err = s.db.RunTransaction(ctx, func(_ context.Context, tx *firestore.Transaction) error {
		all, err := readParties(ctx, tx.Documents(s.partiesWith(uid)))
		if err != nil {
			return err
		}
		mine := slices.DeleteFunc(all, func(one party) bool { return one.Host != uid || one.isOver() })
		if index := slices.IndexFunc(mine, func(one party) bool { return !one.Joined }); index >= 0 {
			started, isNew = mine[index], false
			started.Started = time.Now()
			return tx.Update(s.parties.Doc(started.ID), []firestore.Update{{Path: "started", Value: started.Started}})
		}
		if len(mine) >= maxParties {
			return errTooManyParties
		}
		ref := s.parties.NewDoc()
		started, isNew = party{ID: ref.ID, Host: uid, Members: []string{uid}, Invite: rand.Text(), Started: time.Now()}, true
		return tx.Create(ref, started)
	}, attempts)
	return started, isNew, err
}

// leaveParty ends the party when this person started it, and otherwise takes them out of it.
func (s *store) leaveParty(ctx context.Context, uid, id string) error {
	if !isPartyID(id) {
		return errNotFound
	}
	return s.db.RunTransaction(ctx, func(_ context.Context, tx *firestore.Transaction) error {
		snap, err := tx.Get(s.parties.Doc(id))
		found, err := partyIn(snap, err, uid)
		if err != nil {
			return err
		}
		if found.Host == uid {
			return tx.Delete(s.parties.Doc(id))
		}
		return tx.Update(s.parties.Doc(id), without(uid))
	}, attempts)
}

func without(uid string) []firestore.Update {
	return []firestore.Update{{Path: "members", Value: firestore.ArrayRemove(uid)}}
}
