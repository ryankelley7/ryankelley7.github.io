package main

import (
	"strconv"
	"testing"
)

func TestUsernames(t *testing.T) {
	for typed, want := range map[string]string{" @Ben_99 ": "ben_99", "BEN": "ben", "@@ben": "@ben", "": ""} {
		if got := asUsername(typed); got != want {
			t.Errorf("asUsername(%q) is %q", typed, got)
		}
	}
	for name, good := range map[string]bool{
		"ben": true, "ben_99": true, "__ben__": true, "abcdefghijklmnopqrst": true, "123": true, "be": false, "abcdefghijklmnopqrstu": false,
		"": false, "ben kay": false, "ben-kay": false, "Ben": false, "bén": false, "a/b": false, "...": false, "@ben": false,
	} {
		if goodUsername(name) != good {
			t.Errorf("goodUsername(%q) is %v", name, !good)
		}
	}
}

func TestWhichRequestsShow(t *testing.T) {
	names := func(all []known) []string {
		found := []string{}
		for _, one := range all {
			found = append(found, one.Name)
		}
		return found
	}
	me := person{ID: "me", Friends: []string{"friend"}, Requests: []string{"first", "undone", "deleted", "friend", "second"}, Sent: []string{"ben", "deleted", "friend"}}
	people := map[string]person{}
	for _, one := range []person{
		{ID: "first", Sent: []string{"me"}}, {ID: "second", Sent: []string{"other", "me"}}, {ID: "undone"},
		{ID: "friend", Friends: []string{"me"}, Sent: []string{"me"}}, {ID: "ben"},
	} {
		one.Name = one.ID
		people[one.ID] = one
	}
	requests, asked := requestsAmong(me, people)
	same(t, "who asks", names(requests), []string{"second", "first"})
	same(t, "whom they asked", names(asked), []string{"ben"})

	// Only the newest show, however many there are.
	for index := range maxShown + 5 {
		id := strconv.Itoa(index)
		me.Requests = append(me.Requests, id)
		people[id] = person{ID: id, Name: id, Sent: []string{"me"}}
	}
	requests, _ = requestsAmong(me, people)
	if len(requests) != maxShown || requests[0].Name != strconv.Itoa(maxShown+4) || requests[maxShown-1].Name != "5" {
		t.Errorf("got %d requests, from %v to %v", len(requests), requests[0], requests[len(requests)-1])
	}
}
