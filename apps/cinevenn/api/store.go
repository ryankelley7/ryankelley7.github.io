package main

import (
	"cmp"
	"context"
	"crypto/rand"
	"hash/maphash"
	"maps"
	"slices"
	"strconv"
	"sync"
	"time"

	"cloud.google.com/go/firestore"
)

// store keeps the people, their marks, their parties and the saved movie details in Firestore:
//
//   - people/{uid}: a person's name, username, invite code, friends, requests to be friends, favourite
//     genres, and a fingerprint of the address they joined with. Friends are on both people's lists. A
//     request is on the lists of both too, until the one who was asked turns it down.
//   - usernames/@{username}: whose username it is. usernames.go says what that is for.
//   - marks/{uid}: all marks of one person, so that comparing people takes one read for each of them.
//   - parties/{id}: who is in a party, and its invite code. Nobody's marks or friends are in it, so it can
//     go without a trace.
//   - movies/{id}: a movie's saved details.
//
// The uid is the person's Firebase account. firestore.rules keeps browsers out of all of it.
type store struct {
	db        *firestore.Client
	people    *firestore.CollectionRef
	usernames *firestore.CollectionRef
	marks     *firestore.CollectionRef
	parties   *firestore.CollectionRef
	movies    *firestore.CollectionRef

	// Marks that one person makes at the same time take turns here, so that their transactions don't
	// have to start over. The transactions keep the marks right without it.
	seed  maphash.Seed
	turns [64]sync.Mutex
}

func newStore(db *firestore.Client) *store {
	return &store{
		db: db, people: db.Collection("people"), usernames: db.Collection("usernames"), marks: db.Collection("marks"), parties: db.Collection("parties"), movies: db.Collection("movies"),
		seed: maphash.MakeSeed(),
	}
}

// attempts is how often a transaction starts over when another one got in its way.
var attempts = firestore.MaxAttempts(10)

type person struct {
	ID       string    `firestore:"-"`
	Name     string    `firestore:"name"`
	Username string    `firestore:"username"` // empty until they have chosen one
	Invite   string    `firestore:"invite"`
	Friends  []string  `firestore:"friends"`
	Requests []string  `firestore:"requests"` // who asks them to be friends, the newest last
	Sent     []string  `firestore:"sent"`     // whom they have asked, also those who turned it down
	Declined []string  `firestore:"declined"` // whose requests they have turned down, which don't show again
	Joined   time.Time `firestore:"joined"`
	Genres   []int     `firestore:"genres"`  // the ones they like best
	Asked    bool      `firestore:"asked"`   // they have answered or skipped the questions about their taste
	Address  string    `firestore:"address"` // see fingerprint. Older accounts get it at their next request
}

// has says whether the other is on this person's list. Two people are friends when each is on the
// other's, so an account that was deleted in the console and made again has no old friends.
func (p person) has(other string) bool { return slices.Contains(p.Friends, other) }

func friends(a, b person) bool { return a.has(b.ID) && b.has(a.ID) }

// existing turns a lookup's answer into nil when there is no such document. Firestore reports that as
// an error, with a snapshot that says so.
func existing(snap *firestore.DocumentSnapshot, err error) (*firestore.DocumentSnapshot, error) {
	if snap != nil && !snap.Exists() {
		return nil, nil
	}
	return snap, err
}

func readPerson(snap *firestore.DocumentSnapshot) (person, error) {
	var p person
	err := snap.DataTo(&p)
	p.ID = snap.Ref.ID
	return p, err
}

// person returns the account with this uid, or errInviteNeeded when nobody has joined with it.
func (s *store) person(ctx context.Context, uid string) (person, error) {
	snap, err := existing(s.people.Doc(uid).Get(ctx))
	if err != nil {
		return person{}, err
	}
	if snap == nil {
		return person{}, errInviteNeeded
	}
	return readPerson(snap)
}

// getAll reads a document of this collection for each id, in the same order. One that doesn't exist
// has a snapshot that says so.
func (s *store) getAll(ctx context.Context, from *firestore.CollectionRef, ids []string) ([]*firestore.DocumentSnapshot, error) {
	if len(ids) == 0 {
		return nil, nil
	}
	refs := make([]*firestore.DocumentRef, len(ids))
	for index, id := range ids {
		refs[index] = from.Doc(id)
	}
	return s.db.GetAll(ctx, refs)
}

// friendsOf returns this person's friends in the order of their names.
func (s *store) friendsOf(ctx context.Context, me person) ([]person, error) {
	people, err := s.peopleOf(ctx, me.Friends)
	if err != nil {
		return nil, err
	}
	return friendsAmong(me, people), nil
}

func friendsAmong(me person, people map[string]person) []person {
	found := []person{}
	for _, id := range me.Friends {
		if friend, ok := people[id]; ok && friends(me, friend) {
			found = append(found, friend)
		}
	}
	slices.SortFunc(found, byName)
	return found
}

// invited is the query for the person whose invite code this is.
func (s *store) invited(code string) firestore.Query {
	return s.people.Where("invite", "==", code).Limit(1)
}

// firstPerson reads that query's answer. It returns errInviteInvalid when nobody has the code.
func firstPerson(found *firestore.DocumentIterator) (person, error) {
	snaps, err := found.GetAll()
	if err != nil {
		return person{}, err
	}
	if len(snaps) == 0 {
		return person{}, errInviteInvalid
	}
	return readPerson(snaps[0])
}

// invitation is what an invite code leads to: the person whose link it is, and their party when it is the
// link of one.
type invitation struct {
	host  person
	party *party
}

// invitation returns what this code leads to, or errInviteInvalid.
func (s *store) invitation(ctx context.Context, code string) (found invitation, err error) {
	err = s.db.RunTransaction(ctx, func(_ context.Context, tx *firestore.Transaction) (err error) {
		found, err = s.readInvitation(tx, code)
		return err
	}, firestore.ReadOnly)
	return found, err
}

func (s *store) readInvitation(tx *firestore.Transaction, code string) (invitation, error) {
	host, err := firstPerson(tx.Documents(s.invited(code)))
	if err != errInviteInvalid {
		return invitation{host: host}, err
	}
	snaps, err := tx.Documents(s.parties.Where("invite", "==", code).Limit(1)).GetAll()
	if err != nil {
		return invitation{}, err
	}
	if len(snaps) == 0 {
		return invitation{}, errInviteInvalid
	}
	found, err := readParty(snaps[0])
	if err != nil {
		return invitation{}, err
	}
	if found.isOver() {
		return invitation{}, errInviteInvalid
	}
	snap, err := existing(tx.Get(s.people.Doc(found.Host)))
	if err != nil {
		return invitation{}, err
	}
	if snap == nil {
		return invitation{}, errInviteInvalid
	}
	host, err = readPerson(snap)
	return invitation{host, &found}, err
}

// enter puts this person in this party. Every document that the transaction reads has to be read before.
func (s *store) enter(tx *firestore.Transaction, uid string, into *party) error {
	if into.has(uid) {
		return nil
	}
	if len(into.Members) >= maxMembers {
		return errPartyFull
	}
	return tx.Update(s.parties.Doc(into.ID), []firestore.Update{{Path: "members", Value: firestore.ArrayUnion(uid)}, {Path: "joined", Value: true}})
}

// join makes an account. An invite code connects it with whoever's code that is, or takes it into a party.
func (s *store) join(ctx context.Context, who account, name, username, code string) (person, error) {
	var me person
	uid := who.uid
	err := s.db.RunTransaction(ctx, func(_ context.Context, tx *firestore.Transaction) error {
		snap, err := existing(tx.Get(s.people.Doc(uid)))
		if err != nil {
			return err
		}
		if snap != nil {
			return errAlreadyJoined
		}
		me = person{ID: uid, Name: name, Username: username, Invite: rand.Text(), Friends: []string{}, Joined: time.Now(), Address: who.address}
		var from invitation
		if code != "" {
			if from, err = s.readInvitation(tx, code); err != nil {
				return err
			}
		}
		if !goodName(name) {
			return errBadName
		}
		if username != "" {
			if err := s.claim(tx, uid, username); err != nil {
				return err
			}
		}
		if from.party != nil {
			err = s.enter(tx, uid, from.party)
		} else if code != "" {
			me.Friends = append(me.Friends, from.host.ID)
			err = s.befriend(tx, from.host.ID, uid)
		}
		if err != nil {
			return err
		}
		return tx.Create(s.people.Doc(uid), me)
	}, attempts)
	return me, err
}

// keepAddress saves this fingerprint as the one that this person joined with, unless there is one by now. It
// returns the one that counts.
func (s *store) keepAddress(ctx context.Context, uid, address string) (string, error) {
	var kept string
	err := s.db.RunTransaction(ctx, func(_ context.Context, tx *firestore.Transaction) error {
		me, err := s.readIn(tx, uid)
		if err != nil {
			return err
		}
		if kept = me.Address; kept != "" {
			return nil
		}
		kept = address
		return tx.Update(s.people.Doc(uid), []firestore.Update{{Path: "address", Value: address}})
	}, attempts)
	return kept, err
}

// befriend puts the friend on this person's list, and forgets any request between the two.
func (s *store) befriend(tx *firestore.Transaction, uid, friend string) error {
	return tx.Update(s.people.Doc(uid), []firestore.Update{
		{Path: "friends", Value: firestore.ArrayUnion(friend)},
		{Path: "requests", Value: firestore.ArrayRemove(friend)},
		{Path: "sent", Value: firestore.ArrayRemove(friend)},
		{Path: "declined", Value: firestore.ArrayRemove(friend)},
	})
}

func (s *store) connect(tx *firestore.Transaction, one, two string) error {
	if err := s.befriend(tx, one, two); err != nil {
		return err
	}
	return s.befriend(tx, two, one)
}

// accept connects this person with the one whose invite code this is, or takes them into the party that it
// is for. That makes nobody friends.
func (s *store) accept(ctx context.Context, uid, code string) (from invitation, err error) {
	err = s.db.RunTransaction(ctx, func(_ context.Context, tx *firestore.Transaction) (err error) {
		if from, err = s.readInvitation(tx, code); err != nil {
			return err
		}
		if from.party != nil {
			return s.enter(tx, uid, from.party)
		}
		if from.host.ID == uid {
			return errOwnInvite
		}
		return s.connect(tx, from.host.ID, uid)
	}, attempts)
	return from, err
}

// setTaste saves the genres that this person likes best, and that they were asked.
func (s *store) setTaste(ctx context.Context, uid string, genres []int) error {
	_, err := s.people.Doc(uid).Update(ctx, []firestore.Update{{Path: "genres", Value: genres}, {Path: "asked", Value: true}})
	return err
}

// unfriend takes each of these people off the other's list, and one of them out of each party that both
// are in. That party gets another link, because both know the old one. The other's account may be gone.
func (s *store) unfriend(ctx context.Context, uid, other string) error {
	return s.db.RunTransaction(ctx, func(_ context.Context, tx *firestore.Transaction) error {
		snap, err := existing(tx.Get(s.people.Doc(other)))
		if err != nil {
			return err
		}
		mine, err := readParties(ctx, tx.Documents(s.partiesWith(uid)))
		if err != nil {
			return err
		}
		for _, shared := range mine {
			if !shared.has(other) {
				continue
			}
			goes := uid
			if shared.Host == uid {
				goes = other
			}
			if err := tx.Update(s.parties.Doc(shared.ID), append(without(goes), firestore.Update{Path: "invite", Value: rand.Text()})); err != nil {
				return err
			}
		}
		if snap != nil {
			if err := tx.Update(snap.Ref, []firestore.Update{{Path: "friends", Value: firestore.ArrayRemove(uid)}}); err != nil {
				return err
			}
		}
		return tx.Update(s.people.Doc(uid), []firestore.Update{{Path: "friends", Value: firestore.ArrayRemove(other)}})
	}, attempts)
}

// newInvite replaces this person's invite code, which stops the old link from working.
func (s *store) newInvite(ctx context.Context, uid string) (string, error) {
	code := rand.Text()
	_, err := s.people.Doc(uid).Update(ctx, []firestore.Update{{Path: "invite", Value: code}})
	return code, err
}

// friendsWith returns the people with these ids, in the same order. Unless all of them are friends of
// this person, it returns errNotFound, which says nothing about who else there is.
func (s *store) friendsWith(ctx context.Context, me person, ids []string) ([]person, error) {
	for _, id := range ids {
		if !me.has(id) {
			return nil, errNotFound
		}
	}
	people, err := s.peopleOf(ctx, ids)
	if err != nil {
		return nil, err
	}
	found := make([]person, len(ids))
	for index, id := range ids {
		friend, ok := people[id]
		if !ok || !friends(me, friend) {
			return nil, errNotFound
		}
		found[index] = friend
	}
	return found, nil
}

// peopleOf returns the people with these ids by their id. An account that was deleted is missing.
func (s *store) peopleOf(ctx context.Context, ids []string) (map[string]person, error) {
	if err := spendReads(ctx, len(ids)); err != nil {
		return nil, err
	}
	snaps, err := s.getAll(ctx, s.people, ids)
	if err != nil {
		return nil, err
	}
	found := make(map[string]person, len(snaps))
	for _, snap := range snaps {
		if !snap.Exists() {
			continue
		}
		one, err := readPerson(snap)
		if err != nil {
			return nil, err
		}
		found[one.ID] = one
	}
	return found, nil
}

const (
	want = "want"
	seen = "seen"
	no   = "no"
	// What someone thought of a movie that they have seen
	liked    = "liked"
	neutral  = "neutral"
	disliked = "disliked"
	// The most marks one person can have. Firestore allows 40,000 index entries for a document, and each
	// mark takes two.
	maxMarks = 10_000
)

var (
	kinds    = []string{want, seen, no}
	opinions = []string{liked, neutral, disliked}
	// saved are the words that a mark is saved and sent under. An opinion stands in the place of "seen".
	saved = slices.Concat(kinds, opinions)
)

type mark struct {
	kind    string
	at      time.Time
	opinion string // only on a seen movie, and empty when they haven't said
}

// markAs turns the word that a mark is saved and sent under into the mark.
func markAs(word string, at time.Time) mark {
	if slices.Contains(opinions, word) {
		return mark{kind: seen, at: at, opinion: word}
	}
	return mark{kind: word, at: at}
}

// word is the opposite of markAs. It is empty when there is no mark.
func (m mark) word() string { return cmp.Or(m.opinion, m.kind) }

// marks are one person's marks by the movie's TMDB id. A movie has one at most.
type marks map[int]mark

// newest returns the movies with this mark, the newest mark first.
func (m marks) newest(kind string) []int {
	var ids []int
	for id, mark := range m {
		if mark.kind == kind {
			ids = append(ids, id)
		}
	}
	slices.SortFunc(ids, func(a, b int) int {
		if order := m[b].at.Compare(m[a].at); order != 0 {
			return order
		}
		return b - a
	})
	return ids
}

// recent returns the movies that were marked last, the newest mark first, and at most this many.
func (m marks) recent(most int) []int {
	ids := slices.SortedFunc(maps.Keys(m), func(a, b int) int {
		return cmp.Or(m[b].at.Compare(m[a].at), b-a)
	})
	return ids[:min(len(ids), most)]
}

// readMarks reads a document that holds a map for each word in `saved`, from the movie's id to its time.
func readMarks(snap *firestore.DocumentSnapshot) (marks, error) {
	found := marks{}
	if snap == nil || !snap.Exists() {
		return found, nil
	}
	var document map[string]map[string]time.Time
	if err := snap.DataTo(&document); err != nil {
		return nil, err
	}
	for _, word := range saved {
		for key, at := range document[word] {
			id, err := strconv.Atoi(key)
			if err != nil {
				return nil, err
			}
			found[id] = markAs(word, at)
		}
	}
	return found, nil
}

// marksOf returns the marks of each of these people, in the same order.
func (s *store) marksOf(ctx context.Context, uids ...string) ([]marks, error) {
	if err := spendReads(ctx, len(uids)); err != nil {
		return nil, err
	}
	snaps, err := s.getAll(ctx, s.marks, uids)
	if err != nil {
		return nil, err
	}
	all := make([]marks, len(snaps))
	for index, snap := range snaps {
		if all[index], err = readMarks(snap); err != nil {
			return nil, err
		}
	}
	return all, nil
}

// setMark replaces the mark on this movie, or removes it when the word is empty. It returns the word of
// the mark that was there before, or an empty string.
func (s *store) setMark(ctx context.Context, uid string, movie int, word string) (before string, err error) {
	turn := &s.turns[maphash.String(s.seed, uid)%uint64(len(s.turns))]
	turn.Lock()
	defer turn.Unlock()

	ref, key := s.marks.Doc(uid), strconv.Itoa(movie)
	change := map[string]any{}
	for _, other := range saved {
		change[other] = map[string]any{key: firestore.Delete}
	}
	err = s.db.RunTransaction(ctx, func(_ context.Context, tx *firestore.Transaction) error {
		snap, err := existing(tx.Get(ref))
		if err != nil {
			return err
		}
		have, err := readMarks(snap)
		if err != nil {
			return err
		}
		before = have[movie].word()
		if before == "" {
			if word == "" {
				return nil
			}
			if len(have) >= maxMarks {
				return errMarksFull
			}
		}
		if next := markAs(word, time.Now()); word != "" {
			// What someone thought of a movie is no news about when they saw it, so it keeps its place in the list.
			if next.kind == seen && have[movie].kind == seen {
				next.at = have[movie].at
			}
			change[word] = map[string]any{key: next.at}
		}
		return tx.Set(ref, change, firestore.MergeAll)
	}, attempts)
	return before, err
}

// movieShelf keeps movie details in Firestore.
type movieShelf struct{ *store }

func (s movieShelf) load(ctx context.Context, ids []int) (map[int]movie, error) {
	found := make(map[int]movie, len(ids))
	for some := range slices.Chunk(ids, 500) {
		names := make([]string, len(some))
		for index, id := range some {
			names[index] = strconv.Itoa(id)
		}
		snaps, err := s.getAll(ctx, s.movies, names)
		if err != nil {
			return nil, err
		}
		for _, snap := range snaps {
			if !snap.Exists() {
				continue
			}
			var m movie
			if err := snap.DataTo(&m); err != nil {
				return nil, err
			}
			found[m.ID] = m
		}
	}
	return found, nil
}

func (s movieShelf) save(ctx context.Context, movies []movie) error {
	if len(movies) == 1 {
		_, err := s.movies.Doc(strconv.Itoa(movies[0].ID)).Set(ctx, movies[0])
		return err
	}
	writer := s.db.BulkWriter(ctx)
	jobs := make([]*firestore.BulkWriterJob, 0, len(movies))
	for _, m := range movies {
		job, err := writer.Set(s.movies.Doc(strconv.Itoa(m.ID)), m)
		if err != nil {
			return err
		}
		jobs = append(jobs, job)
	}
	writer.End()
	for _, job := range jobs {
		if _, err := job.Results(); err != nil {
			return err
		}
	}
	return nil
}

// drop deletes in steps, because there can be thousands.
func (s movieShelf) drop(ctx context.Context, before time.Time) error {
	for {
		old, err := s.movies.Where("fetched", "<", before).Limit(500).Documents(ctx).GetAll()
		if err != nil || len(old) == 0 {
			return err
		}
		writer := s.db.BulkWriter(ctx)
		jobs := make([]*firestore.BulkWriterJob, 0, len(old))
		for _, snap := range old {
			// Details that have been fetched again since the query stay.
			job, err := writer.Delete(snap.Ref, firestore.LastUpdateTime(snap.UpdateTime))
			if err != nil {
				return err
			}
			jobs = append(jobs, job)
		}
		writer.End()
		dropped := 0
		for _, job := range jobs {
			if _, failed := job.Results(); failed == nil {
				dropped++
			} else {
				err = failed
			}
		}
		if dropped == 0 {
			return err
		}
	}
}
