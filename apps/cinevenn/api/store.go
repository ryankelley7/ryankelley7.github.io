package main

import (
	"context"
	"crypto/rand"
	"hash/maphash"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"cloud.google.com/go/firestore"
)

// store keeps the people, their marks and the saved movie details in Firestore:
//
//   - people/{uid}: a person's name, invite code and friends. Friends are on both people's lists.
//   - marks/{uid}: all marks of one person, so that comparing people takes one read for each of them.
//   - movies/{id}: a movie's saved details.
//
// The uid is the person's Firebase account. firestore.rules keeps browsers out of all of it.
type store struct {
	db     *firestore.Client
	people *firestore.CollectionRef
	marks  *firestore.CollectionRef
	movies *firestore.CollectionRef

	// Marks that one person makes at the same time take turns here, so that their transactions don't
	// have to start over. The transactions keep the marks right without it.
	seed  maphash.Seed
	turns [64]sync.Mutex
}

func newStore(db *firestore.Client) *store {
	return &store{
		db: db, people: db.Collection("people"), marks: db.Collection("marks"), movies: db.Collection("movies"),
		seed: maphash.MakeSeed(),
	}
}

// attempts is how often a transaction starts over when another one got in its way.
var attempts = firestore.MaxAttempts(10)

type person struct {
	ID      string    `firestore:"-"`
	Name    string    `firestore:"name"`
	Invite  string    `firestore:"invite"`
	Friends []string  `firestore:"friends"`
	Joined  time.Time `firestore:"joined"`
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
	snaps, err := s.getAll(ctx, s.people, me.Friends)
	if err != nil {
		return nil, err
	}
	found := make([]person, 0, len(snaps))
	for _, snap := range snaps {
		if !snap.Exists() {
			continue
		}
		friend, err := readPerson(snap)
		if err != nil {
			return nil, err
		}
		if friends(me, friend) {
			found = append(found, friend)
		}
	}
	slices.SortFunc(found, func(a, b person) int {
		if order := strings.Compare(strings.ToLower(a.Name), strings.ToLower(b.Name)); order != 0 {
			return order
		}
		return strings.Compare(a.ID, b.ID)
	})
	return found, nil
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

// host returns the person whose invite code this is.
func (s *store) host(ctx context.Context, code string) (person, error) {
	return firstPerson(s.invited(code).Documents(ctx))
}

// join makes an account. Without an invite code only the owner gets one. The order of the refusals
// lets the page find out whether someone may join, by sending no name.
func (s *store) join(ctx context.Context, uid, name, code string, owner bool) (person, error) {
	var me person
	err := s.db.RunTransaction(ctx, func(_ context.Context, tx *firestore.Transaction) error {
		snap, err := existing(tx.Get(s.people.Doc(uid)))
		if err != nil {
			return err
		}
		if snap != nil {
			return errAlreadyJoined
		}
		me = person{ID: uid, Name: name, Invite: rand.Text(), Friends: []string{}, Joined: time.Now()}
		if code != "" {
			host, err := firstPerson(tx.Documents(s.invited(code)))
			if err != nil {
				return err
			}
			me.Friends = append(me.Friends, host.ID)
		} else if !owner {
			return errInviteNeeded
		}
		if !goodName(name) {
			return errBadName
		}
		for _, host := range me.Friends {
			if err := s.befriend(tx, host, uid); err != nil {
				return err
			}
		}
		return tx.Create(s.people.Doc(uid), me)
	}, attempts)
	return me, err
}

func (s *store) befriend(tx *firestore.Transaction, uid, friend string) error {
	return tx.Update(s.people.Doc(uid), []firestore.Update{{Path: "friends", Value: firestore.ArrayUnion(friend)}})
}

// accept connects this person with the one whose invite code this is, and returns the new friend.
func (s *store) accept(ctx context.Context, uid, code string) (person, error) {
	var host person
	err := s.db.RunTransaction(ctx, func(_ context.Context, tx *firestore.Transaction) (err error) {
		if host, err = firstPerson(tx.Documents(s.invited(code))); err != nil {
			return err
		}
		if host.ID == uid {
			return errOwnInvite
		}
		if err := s.befriend(tx, host.ID, uid); err != nil {
			return err
		}
		return s.befriend(tx, uid, host.ID)
	}, attempts)
	return host, err
}

// unfriend takes each of these people off the other's list. The other's account may be gone.
func (s *store) unfriend(ctx context.Context, uid, other string) error {
	return s.db.RunTransaction(ctx, func(_ context.Context, tx *firestore.Transaction) error {
		snap, err := existing(tx.Get(s.people.Doc(other)))
		if err != nil {
			return err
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
	snaps, err := s.getAll(ctx, s.people, ids)
	if err != nil {
		return nil, err
	}
	found := make([]person, len(snaps))
	for index, snap := range snaps {
		if !snap.Exists() {
			return nil, errNotFound
		}
		if found[index], err = readPerson(snap); err != nil {
			return nil, err
		}
		if !friends(me, found[index]) {
			return nil, errNotFound
		}
	}
	return found, nil
}

const (
	want = "want"
	seen = "seen"
	no   = "no"
	// The most marks one person can have. Firestore allows 40,000 index entries for a document, and each
	// mark takes two.
	maxMarks = 10_000
)

var kinds = []string{want, seen, no}

type mark struct {
	kind string
	at   time.Time
}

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

// readMarks reads a document that holds a map for each kind of mark, from the movie's id to its time.
func readMarks(snap *firestore.DocumentSnapshot) (marks, error) {
	found := marks{}
	if snap == nil || !snap.Exists() {
		return found, nil
	}
	var saved map[string]map[string]time.Time
	if err := snap.DataTo(&saved); err != nil {
		return nil, err
	}
	for _, kind := range kinds {
		for key, at := range saved[kind] {
			id, err := strconv.Atoi(key)
			if err != nil {
				return nil, err
			}
			found[id] = mark{kind, at}
		}
	}
	return found, nil
}

// marksOf returns the marks of each of these people, in the same order.
func (s *store) marksOf(ctx context.Context, uids ...string) ([]marks, error) {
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

// setMark replaces the mark on this movie, or removes it when kind is empty. It returns the kind of
// the mark that was there before, or an empty string.
func (s *store) setMark(ctx context.Context, uid string, movie int, kind string) (before string, err error) {
	turn := &s.turns[maphash.String(s.seed, uid)%uint64(len(s.turns))]
	turn.Lock()
	defer turn.Unlock()

	ref, key := s.marks.Doc(uid), strconv.Itoa(movie)
	change := map[string]any{}
	for _, other := range kinds {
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
		before = have[movie].kind
		if before == "" {
			if kind == "" {
				return nil
			}
			if len(have) >= maxMarks {
				return errMarksFull
			}
		}
		if kind != "" {
			change[kind] = map[string]any{key: time.Now()}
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
