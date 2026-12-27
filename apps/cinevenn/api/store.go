package main

import (
	"cmp"
	"context"
	"crypto/rand"
	"hash/maphash"
	"maps"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"

	"cloud.google.com/go/firestore"
)

// store keeps the people, their marks, their matching sessions and the saved movie details in Firestore:
//
//   - people/{uid}: a person's name, invite code, friends and favourite genres. Friends are on both
//     people's lists.
//   - marks/{uid}: all marks of one person, so that comparing people takes one read for each of them.
//   - sessions/{id}: who is in a matching session, and its invite code. Nobody's marks or friends are in
//     it, so it can go without a trace.
//   - movies/{id}: a movie's saved details.
//
// The uid is the person's Firebase account. firestore.rules keeps browsers out of all of it.
type store struct {
	db       *firestore.Client
	people   *firestore.CollectionRef
	marks    *firestore.CollectionRef
	sessions *firestore.CollectionRef
	movies   *firestore.CollectionRef

	// Marks that one person makes at the same time take turns here, so that their transactions don't
	// have to start over. The transactions keep the marks right without it.
	seed  maphash.Seed
	turns [64]sync.Mutex
}

func newStore(db *firestore.Client) *store {
	return &store{
		db: db, people: db.Collection("people"), marks: db.Collection("marks"), sessions: db.Collection("sessions"), movies: db.Collection("movies"),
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
	Genres  []int     `firestore:"genres"` // the ones they like best
	Asked   bool      `firestore:"asked"`  // they have answered or skipped the questions about their taste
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
	slices.SortFunc(found, byName)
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

// invitation is what an invite code leads to: the person whose link it is, and their matching session
// when it is the link of one.
type invitation struct {
	host    person
	session *session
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
	snaps, err := tx.Documents(s.sessions.Where("invite", "==", code).Limit(1)).GetAll()
	if err != nil {
		return invitation{}, err
	}
	if len(snaps) == 0 {
		return invitation{}, errInviteInvalid
	}
	found, err := readSession(snaps[0])
	if err != nil {
		return invitation{}, err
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

// enter puts this person in the session that they were invited to, if it is one. Every document that the
// transaction reads has to be read before this.
func (s *store) enter(tx *firestore.Transaction, uid string, to invitation) error {
	if to.session == nil {
		return nil
	}
	if !to.session.has(uid) && len(to.session.Members) >= maxMembers {
		return errSessionFull
	}
	return tx.Update(s.sessions.Doc(to.session.ID), []firestore.Update{
		{Path: "members", Value: firestore.ArrayUnion(uid)}, {Path: "joined", Value: firestore.ArrayUnion(uid)},
	})
}

// join makes an account, and connects it with whoever's invite code this is, if there is one.
func (s *store) join(ctx context.Context, uid, name, code string) (person, error) {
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
		var from invitation
		if code != "" {
			if from, err = s.readInvitation(tx, code); err != nil {
				return err
			}
			me.Friends = append(me.Friends, from.host.ID)
		}
		if !goodName(name) {
			return errBadName
		}
		for _, host := range me.Friends {
			if err := s.befriend(tx, host, uid); err != nil {
				return err
			}
		}
		if err := s.enter(tx, uid, from); err != nil {
			return err
		}
		return tx.Create(s.people.Doc(uid), me)
	}, attempts)
	return me, err
}

func (s *store) befriend(tx *firestore.Transaction, uid, friend string) error {
	return tx.Update(s.people.Doc(uid), []firestore.Update{{Path: "friends", Value: firestore.ArrayUnion(friend)}})
}

// accept connects this person with the one whose invite code this is, and puts them in the session that
// it is for.
func (s *store) accept(ctx context.Context, uid, code string) (from invitation, err error) {
	err = s.db.RunTransaction(ctx, func(_ context.Context, tx *firestore.Transaction) (err error) {
		if from, err = s.readInvitation(tx, code); err != nil {
			return err
		}
		if from.host.ID == uid {
			return errOwnInvite
		}
		if err := s.enter(tx, uid, from); err != nil {
			return err
		}
		if err := s.befriend(tx, from.host.ID, uid); err != nil {
			return err
		}
		return s.befriend(tx, uid, from.host.ID)
	}, attempts)
	return from, err
}

// setTaste saves the genres that this person likes best, and that they were asked.
func (s *store) setTaste(ctx context.Context, uid string, genres []int) error {
	_, err := s.people.Doc(uid).Update(ctx, []firestore.Update{{Path: "genres", Value: genres}, {Path: "asked", Value: true}})
	return err
}

// unfriend takes each of these people off the other's list, and one of them out of each session that both
// are in. The other's account may be gone.
func (s *store) unfriend(ctx context.Context, uid, other string) error {
	return s.db.RunTransaction(ctx, func(_ context.Context, tx *firestore.Transaction) error {
		snap, err := existing(tx.Get(s.people.Doc(other)))
		if err != nil {
			return err
		}
		mine, err := readSessions(tx.Documents(s.sessionsWith(uid)))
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
			if err := tx.Update(s.sessions.Doc(shared.ID), without(goes)); err != nil {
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
	return s.friendsBy(me, ids, func(refs []*firestore.DocumentRef) ([]*firestore.DocumentSnapshot, error) {
		return s.db.GetAll(ctx, refs)
	})
}

// friendsBy is the same with a way of its own to read the people, for a transaction.
func (s *store) friendsBy(me person, ids []string, getAll func([]*firestore.DocumentRef) ([]*firestore.DocumentSnapshot, error)) ([]person, error) {
	refs := make([]*firestore.DocumentRef, len(ids))
	for index, id := range ids {
		if !me.has(id) {
			return nil, errNotFound
		}
		refs[index] = s.people.Doc(id)
	}
	if len(refs) == 0 {
		return nil, nil
	}
	snaps, err := getAll(refs)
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

// session is a matching session: a group of people that stays until it is ended.
type session struct {
	ID      string    `firestore:"-"`
	Host    string    `firestore:"host"`    // who started it
	Members []string  `firestore:"members"` // everyone in it, the host too, and those who were asked and haven't joined
	Joined  []string  `firestore:"joined"`  // those of them who have joined, the host too
	Invite  string    `firestore:"invite"`
	Started time.Time `firestore:"started"`
}

func (s session) has(uid string) bool       { return slices.Contains(s.Members, uid) }
func (s session) hasJoined(uid string) bool { return slices.Contains(s.Joined, uid) }

const (
	// The most people in one session, and the most sessions that one person has started and not ended.
	maxMembers  = 10
	maxSessions = 10
)

func readSession(snap *firestore.DocumentSnapshot) (session, error) {
	var found session
	err := snap.DataTo(&found)
	found.ID = snap.Ref.ID
	return found, err
}

// readSessions reads a query's answer, the newest session first.
func readSessions(found *firestore.DocumentIterator) ([]session, error) {
	snaps, err := found.GetAll()
	if err != nil {
		return nil, err
	}
	all := make([]session, len(snaps))
	for index, snap := range snaps {
		if all[index], err = readSession(snap); err != nil {
			return nil, err
		}
	}
	slices.SortFunc(all, func(a, b session) int {
		if order := b.Started.Compare(a.Started); order != 0 {
			return order
		}
		return strings.Compare(a.ID, b.ID)
	})
	return all, nil
}

// sessionsWith is the query for the sessions that this person is in.
func (s *store) sessionsWith(uid string) firestore.Query {
	return s.sessions.Where("members", "array-contains", uid)
}

func (s *store) sessionsOf(ctx context.Context, uid string) ([]session, error) {
	return readSessions(s.sessionsWith(uid).Documents(ctx))
}

// isSessionID says whether Firestore can have made this id. It takes others for a path, or for a mistake.
func isSessionID(id string) bool {
	return id != "" && !strings.ContainsFunc(id, func(r rune) bool { return r > unicode.MaxASCII || !unicode.IsLetter(r) && !unicode.IsDigit(r) })
}

// session returns this session, or errNotFound for someone who isn't in it.
func (s *store) session(ctx context.Context, uid, id string) (session, error) {
	if !isSessionID(id) {
		return session{}, errNotFound
	}
	snap, err := existing(s.sessions.Doc(id).Get(ctx))
	if err != nil {
		return session{}, err
	}
	if snap == nil {
		return session{}, errNotFound
	}
	found, err := readSession(snap)
	if err == nil && !found.has(uid) {
		err = errNotFound
	}
	return found, err
}

// startSession makes a session with these people, unless this person has started one with exactly them
// already. Then it returns that one.
func (s *store) startSession(ctx context.Context, uid string, others []string) (started session, isNew bool, err error) {
	if len(others)+1 > maxMembers {
		return session{}, false, errSessionFull
	}
	err = s.db.RunTransaction(ctx, func(_ context.Context, tx *firestore.Transaction) error {
		// Read here, so that nobody gets into a session with someone who removes them at the same moment.
		snap, err := existing(tx.Get(s.people.Doc(uid)))
		if err != nil {
			return err
		}
		if snap == nil {
			return errInviteNeeded
		}
		me, err := readPerson(snap)
		if err != nil {
			return err
		}
		if _, err := s.friendsBy(me, others, tx.GetAll); err != nil {
			return err
		}
		mine, err := readSessions(tx.Documents(s.sessionsWith(uid)))
		if err != nil {
			return err
		}
		mine = slices.DeleteFunc(mine, func(other session) bool { return other.Host != uid })
		for _, other := range mine {
			if len(other.Members) == len(others)+1 && !slices.ContainsFunc(others, func(id string) bool { return !other.has(id) }) {
				started, isNew = other, false
				return nil
			}
		}
		if len(mine) >= maxSessions {
			return errTooManySessions
		}
		started, isNew = session{Host: uid, Members: append([]string{uid}, others...), Joined: []string{uid}, Invite: rand.Text(), Started: time.Now()}, true
		ref := s.sessions.NewDoc()
		started.ID = ref.ID
		return tx.Create(ref, started)
	}, attempts)
	return started, isNew, err
}

// joinSession notes that someone who was asked has joined.
func (s *store) joinSession(ctx context.Context, uid, id string) error {
	return s.changeSession(ctx, uid, id, func(tx *firestore.Transaction, _ session) error {
		return tx.Update(s.sessions.Doc(id), []firestore.Update{{Path: "joined", Value: firestore.ArrayUnion(uid)}})
	})
}

// leaveSession ends the session when this person started it, and otherwise takes them out of it.
func (s *store) leaveSession(ctx context.Context, uid, id string) error {
	return s.changeSession(ctx, uid, id, func(tx *firestore.Transaction, found session) error {
		if found.Host == uid {
			return tx.Delete(s.sessions.Doc(id))
		}
		return tx.Update(s.sessions.Doc(id), without(uid))
	})
}

func without(uid string) []firestore.Update {
	return []firestore.Update{{Path: "members", Value: firestore.ArrayRemove(uid)}, {Path: "joined", Value: firestore.ArrayRemove(uid)}}
}

// changeSession changes a session that this person is in, and returns errNotFound for any other.
func (s *store) changeSession(ctx context.Context, uid, id string, change func(*firestore.Transaction, session) error) error {
	if !isSessionID(id) {
		return errNotFound
	}
	return s.db.RunTransaction(ctx, func(_ context.Context, tx *firestore.Transaction) error {
		snap, err := existing(tx.Get(s.sessions.Doc(id)))
		if err != nil {
			return err
		}
		if snap == nil {
			return errNotFound
		}
		found, err := readSession(snap)
		if err != nil {
			return err
		}
		if !found.has(uid) {
			return errNotFound
		}
		return change(tx, found)
	}, attempts)
}

// peopleOf returns the people with these ids by their id. An account that was deleted is missing.
func (s *store) peopleOf(ctx context.Context, ids []string) (map[string]person, error) {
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
