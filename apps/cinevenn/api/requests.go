package main

import (
	"context"
	"net/http"
	"slices"

	"cloud.google.com/go/firestore"
)

const (
	// The most requests of one person that wait for an answer.
	maxSent = 50
	// The most requests to one person that show, the newest ones. Each takes a read.
	maxShown = 50
)

// known is how a person is shown to somebody who may ask them to be friends, or was asked by them.
type known struct {
	named
	Username string `json:"username,omitempty"`
}

func (p person) known() known { return known{p.named(), p.Username} }

// requestsAmong returns who asks this person to be friends, the newest first, and whom they have asked. They
// can't be friends already. An account that was deleted counts as gone.
func requestsAmong(me person, people map[string]person) (requests, asked []known) {
	for _, id := range slices.Backward(shown(me)) {
		if one, ok := people[id]; ok && slices.Contains(one.Sent, me.ID) && !friends(me, one) {
			requests = append(requests, one.known())
		}
	}
	for _, id := range me.Sent {
		if one, ok := people[id]; ok && !friends(me, one) {
			asked = append(asked, one.known())
		}
	}
	return requests, asked
}

func shown(me person) []string { return me.Requests[max(0, len(me.Requests)-maxShown):] }

// sendRequest asks someone to be friends. They are found by their username, or by their id when both are in
// the same party.
func (s *server) sendRequest(w http.ResponseWriter, r *http.Request, me person) error {
	var sent struct {
		Username string `json:"username"`
		ID       string `json:"id"`
	}
	read(w, r, &sent)
	if sent.ID != "" {
		if err := s.meets(r.Context(), me, sent.ID); err != nil {
			return err
		}
	}
	other, connected, err := s.store.ask(r.Context(), me.ID, sent.ID, asUsername(sent.Username))
	if err != nil {
		return err
	}
	relation := "asked"
	if connected {
		relation = "friend"
	}
	return reply(w, r, http.StatusOK, struct {
		known
		Relation string `json:"relation"`
	}{other.known(), relation})
}

// meets returns errNotFound unless this person is in a party with the other.
func (s *server) meets(ctx context.Context, me person, other string) error {
	mine, err := s.store.partiesOf(ctx, me.ID)
	if err != nil {
		return err
	}
	if !slices.ContainsFunc(mine, func(one party) bool { return one.has(other) }) {
		return errNotFound
	}
	return nil
}

func (s *server) acceptRequest(w http.ResponseWriter, r *http.Request, me person) error {
	friend, err := s.store.acceptRequest(r.Context(), me.ID, r.PathValue("id"))
	if err != nil {
		return err
	}
	return reply(w, r, http.StatusOK, friend.named())
}

// deleteRequest answers the same when there is no such request, because then nothing is left to do.
func (s *server) deleteRequest(w http.ResponseWriter, r *http.Request, me person) error {
	if err := s.store.dropRequest(r.Context(), me.ID, r.PathValue("id")); err != nil {
		return err
	}
	return done(w)
}

// ask sends a request to the person with this id, or else with this username. It says whether the two are
// friends now, because the other had asked too, or were before.
func (s *store) ask(ctx context.Context, uid, id, username string) (other person, connected bool, err error) {
	err = s.db.RunTransaction(ctx, func(_ context.Context, tx *firestore.Transaction) (err error) {
		connected = false
		if id != "" {
			other, err = s.readIn(tx, id)
		} else {
			other, err = s.whoHas(tx, username)
		}
		if err != nil {
			return err
		}
		if other.ID == uid {
			return errOwnUsername
		}
		me, err := s.readIn(tx, uid)
		if err != nil {
			return err
		}
		switch {
		case friends(me, other):
			connected = true
			return nil
		// They have asked before, and it doesn't matter if this person turned that down.
		case slices.Contains(other.Sent, uid):
			connected = true
			return s.connect(tx, uid, other.ID)
		case slices.Contains(me.Sent, other.ID):
			return nil
		case len(me.Sent) >= maxSent:
			return errTooManyRequests
		}
		mine := []firestore.Update{{Path: "sent", Value: firestore.ArrayUnion(other.ID)}, {Path: "declined", Value: firestore.ArrayRemove(other.ID)}}
		if err := tx.Update(s.people.Doc(uid), mine); err != nil {
			return err
		}
		// The other has turned this person down before and doesn't get to see it again. Nothing says so.
		if slices.Contains(other.Declined, uid) {
			return nil
		}
		return tx.Update(s.people.Doc(other.ID), []firestore.Update{{Path: "requests", Value: firestore.ArrayUnion(uid)}})
	}, attempts)
	return other, connected, err
}

// acceptRequest connects this person with somebody who asked them, or returns errNotFound.
func (s *store) acceptRequest(ctx context.Context, uid, id string) (other person, err error) {
	err = s.db.RunTransaction(ctx, func(_ context.Context, tx *firestore.Transaction) error {
		me, err := s.readIn(tx, uid)
		if err != nil {
			return err
		}
		if !slices.Contains(me.Requests, id) && !me.has(id) {
			return errNotFound
		}
		if other, err = s.readIn(tx, id); err != nil {
			return err
		}
		if friends(me, other) {
			return nil
		}
		if !slices.Contains(other.Sent, uid) {
			return errNotFound
		}
		return s.connect(tx, uid, id)
	}, attempts)
	return other, err
}

// dropRequest turns down what this person was asked, or takes back what they asked. Somebody whose request
// was turned down isn't told, so it stays on their own list. The one who turned it down remembers that, because
// the other could take it back and ask again.
func (s *store) dropRequest(ctx context.Context, uid, id string) error {
	return s.db.RunTransaction(ctx, func(_ context.Context, tx *firestore.Transaction) error {
		me, err := s.readIn(tx, uid)
		if err != nil {
			return err
		}
		sent := slices.Contains(me.Sent, id)
		if !sent && !slices.Contains(me.Requests, id) {
			return nil
		}
		if sent {
			_, err := s.readIn(tx, id)
			if err != nil && err != errNotFound {
				return err
			}
			if err == nil {
				if err := tx.Update(s.people.Doc(id), []firestore.Update{{Path: "requests", Value: firestore.ArrayRemove(uid)}}); err != nil {
					return err
				}
			}
		}
		mine := []firestore.Update{{Path: "requests", Value: firestore.ArrayRemove(id)}, {Path: "sent", Value: firestore.ArrayRemove(id)}}
		if !sent {
			mine = append(mine, firestore.Update{Path: "declined", Value: firestore.ArrayUnion(id)})
		}
		return tx.Update(s.people.Doc(uid), mine)
	}, attempts)
}
