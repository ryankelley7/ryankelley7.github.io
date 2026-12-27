package main

import (
	"context"
	"net/http"
	"strings"

	"cloud.google.com/go/firestore"
)

// Friends find each other by username. Which ones are taken is in a collection of its own, because one
// document for each is what keeps two people from getting the same one at the same moment.

// owner is the document of a username. It counts only while that person's own document says the same.
type owner struct {
	UID string `firestore:"uid"`
}

// username returns that document. Firestore keeps ids such as "__ben__" for itself, so there is an @ in front.
func (s *store) username(name string) *firestore.DocumentRef { return s.usernames.Doc("@" + name) }

// asUsername reads what somebody typed: capitals make no difference, and an @ in front is no part of it.
func asUsername(typed string) string {
	return strings.TrimPrefix(strings.ToLower(strings.TrimSpace(typed)), "@")
}

// goodUsername takes 3 to 20 letters from a to z, digits and underscores.
func goodUsername(name string) bool {
	return len(name) >= 3 && len(name) <= 20 && !strings.ContainsFunc(name, func(r rune) bool {
		return (r < 'a' || r > 'z') && (r < '0' || r > '9') && r != '_'
	})
}

func (s *server) putUsername(w http.ResponseWriter, r *http.Request, me person) error {
	var sent struct {
		Username string `json:"username"`
	}
	read(w, r, &sent)
	username := asUsername(sent.Username)
	if !goodUsername(username) {
		return errBadUsername
	}
	if err := s.store.setUsername(r.Context(), me.ID, username); err != nil {
		return err
	}
	return reply(w, r, http.StatusOK, map[string]string{"username": username})
}

// whoHas returns the person with this username, or errNotFound.
func (s *store) whoHas(tx *firestore.Transaction, username string) (person, error) {
	if !goodUsername(username) {
		return person{}, errNotFound
	}
	snap, err := existing(tx.Get(s.username(username)))
	if err != nil {
		return person{}, err
	}
	if snap == nil {
		return person{}, errNotFound
	}
	var entry owner
	if err := snap.DataTo(&entry); err != nil {
		return person{}, err
	}
	found, err := s.readIn(tx, entry.UID)
	if err == nil && found.Username != username {
		err = errNotFound
	}
	return found, err
}

// readIn reads this person in a transaction, or returns errNotFound.
func (s *store) readIn(tx *firestore.Transaction, uid string) (person, error) {
	snap, err := existing(tx.Get(s.people.Doc(uid)))
	if err != nil {
		return person{}, err
	}
	if snap == nil {
		return person{}, errNotFound
	}
	return readPerson(snap)
}

// claim makes this username this person's, unless somebody else has it. It reads, so it has to come before
// everything that the transaction writes. The person's own document is for the caller to write.
func (s *store) claim(tx *firestore.Transaction, uid, username string) error {
	has, err := s.whoHas(tx, username)
	if err == nil && has.ID != uid {
		return errUsernameTaken
	}
	if err != nil && err != errNotFound {
		return err
	}
	return tx.Set(s.username(username), owner{uid})
}

// setUsername gives this person this username in place of the one they had.
func (s *store) setUsername(ctx context.Context, uid, username string) error {
	return s.db.RunTransaction(ctx, func(_ context.Context, tx *firestore.Transaction) error {
		me, err := s.readIn(tx, uid)
		if err != nil {
			return err
		}
		if err := s.claim(tx, uid, username); err != nil {
			return err
		}
		if me.Username != "" && me.Username != username {
			if err := tx.Delete(s.username(me.Username)); err != nil {
				return err
			}
		}
		return tx.Update(s.people.Doc(uid), []firestore.Update{{Path: "username", Value: username}})
	}, attempts)
}
