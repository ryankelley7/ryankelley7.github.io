package main

import (
	"net/http"
	"slices"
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
	Username string       `json:"username,omitempty"` // missing until they have chosen one
	Invite   string       `json:"invite"`
	Friends  []named      `json:"friends"`
	Requests []known      `json:"requests,omitempty"`
	Asked    []known      `json:"asked,omitempty"`
	Taste    *tasteAnswer `json:"taste,omitempty"` // missing until they have been asked
}

type tasteAnswer struct {
	Genres []int `json:"genres"`
}

func (s *server) sendMe(w http.ResponseWriter, r *http.Request, status int, me person) error {
	people, err := s.store.peopleOf(r.Context(), slices.Concat(me.Friends, shown(me), me.Sent))
	if err != nil {
		return err
	}
	answer := meAnswer{named: me.named(), Username: me.Username, Invite: me.Invite, Friends: []named{}}
	for _, friend := range friendsAmong(me, people) {
		answer.Friends = append(answer.Friends, friend.named())
	}
	answer.Requests, answer.Asked = requestsAmong(me, people)
	if me.Asked {
		answer.Taste = &tasteAnswer{append([]int{}, me.Genres...)}
	}
	return reply(w, r, status, answer)
}

func (s *server) getMe(w http.ResponseWriter, r *http.Request, me person) error {
	return s.sendMe(w, r, http.StatusOK, me)
}

func (s *server) join(w http.ResponseWriter, r *http.Request, who account) error {
	var sent struct {
		Name     string `json:"name"`
		Username string `json:"username"`
		Invite   string `json:"invite"`
	}
	read(w, r, &sent)
	// Pages from before usernames existed send none, and then the person can choose one later.
	username := asUsername(sent.Username)
	if username != "" && !goodUsername(username) {
		return errBadUsername
	}
	if err := s.startsAfresh(r.Context(), who, false); err != nil {
		return err
	}
	me, err := s.store.join(r.Context(), who.uid, strings.TrimSpace(sent.Name), username, sent.Invite)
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

type invitedTo struct {
	ID     string `json:"id"`
	Joined bool   `json:"joined"`
}

func (s *server) getInvite(w http.ResponseWriter, r *http.Request, who account) error {
	from, err := s.store.invitation(r.Context(), r.PathValue("code"))
	if err != nil {
		return err
	}
	host, relation := from.host, "none"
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
	var into *invitedTo
	if from.party != nil {
		into = &invitedTo{from.party.ID, from.party.has(who.uid)}
	}
	return reply(w, r, http.StatusOK, struct {
		named
		Relation string     `json:"relation"`
		Party    *invitedTo `json:"party,omitempty"`
	}{host.named(), relation, into})
}
