package main

import (
	"net/http"
	"strings"
	"unicode"
	"unicode/utf8"
)

// named is how a person is shown to others.
type named struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

func (p person) named() named { return named{p.ID, p.Name} }

type meAnswer struct {
	named
	Invite  string  `json:"invite"`
	Friends []named `json:"friends"`
}

func (s *server) sendMe(w http.ResponseWriter, r *http.Request, status int, me person) error {
	found, err := s.store.friendsOf(r.Context(), me)
	if err != nil {
		return err
	}
	answer := meAnswer{named: me.named(), Invite: me.Invite, Friends: make([]named, len(found))}
	for index, friend := range found {
		answer.Friends[index] = friend.named()
	}
	return reply(w, r, status, answer)
}

func (s *server) getMe(w http.ResponseWriter, r *http.Request, me person) error {
	return s.sendMe(w, r, http.StatusOK, me)
}

func (s *server) join(w http.ResponseWriter, r *http.Request, who account) error {
	var sent struct {
		Name   string `json:"name"`
		Invite string `json:"invite"`
	}
	read(w, r, &sent)
	me, err := s.store.join(r.Context(), who.uid, strings.TrimSpace(sent.Name), sent.Invite, who.owner)
	if err != nil {
		return err
	}
	return s.sendMe(w, r, http.StatusCreated, me)
}

// goodName takes 1 to 30 characters, of which at least one shows. Spaces around them are gone already.
func goodName(name string) bool {
	if name == "" || utf8.RuneCountInString(name) > 30 || strings.ContainsFunc(name, unicode.IsControl) {
		return false
	}
	return strings.ContainsFunc(name, func(r rune) bool { return unicode.IsGraphic(r) && !unicode.IsSpace(r) })
}

func (s *server) getInvite(w http.ResponseWriter, r *http.Request, who account) error {
	host, err := s.store.host(r.Context(), r.PathValue("code"))
	if err != nil {
		return err
	}
	relation := "none"
	if host.ID == who.uid {
		relation = "self"
	} else if host.has(who.uid) {
		me, err := s.store.person(r.Context(), who.uid)
		if err == nil && friends(host, me) {
			relation = "friend"
		} else if err != nil && err != errInviteNeeded {
			return err
		}
	}
	return reply(w, r, http.StatusOK, struct {
		named
		Relation string `json:"relation"`
	}{host.named(), relation})
}
