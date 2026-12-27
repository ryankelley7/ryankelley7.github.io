package main

import (
	"testing"
)

func TestWhoShowsInASession(t *testing.T) {
	people := map[string]person{}
	for id, friends := range map[string][]string{"olive": {"ben", "cleo", "dan"}, "ben": {"olive"}, "cleo": {"olive"}, "dan": {"olive", "cleo"}} {
		people[id] = person{ID: id, Name: id, Friends: friends}
	}
	in := session{ID: "S", Host: "olive", Members: []string{"olive", "ben", "cleo", "dan", "deleted"}, Joined: []string{"olive", "cleo"}, Invite: "CODE"}
	for me, want := range map[string]struct {
		others  []string
		missing int
		invite  string
	}{
		"olive": {[]string{"ben", "cleo", "dan"}, 0, "CODE"},
		// Dan is on Cleo's list, but Cleo isn't on Dan's.
		"cleo": {[]string{"olive"}, 2, ""},
		"ben":  {[]string{"cleo", "olive"}, 1, ""},
	} {
		answer := answerFor(people[me], in, people)
		names := []string{}
		for _, other := range answer.Others {
			names = append(names, other.Name)
			if joined := other.Name == "olive" || other.Name == "cleo"; other.Joined != joined {
				t.Errorf("%s reads that %s joined: %v", me, other.Name, other.Joined)
			}
		}
		same(t, me+" sees", names, want.others)
		if answer.Missing != want.missing || answer.Invite != want.invite || answer.Host.Name != "olive" || answer.Joined != (me != "ben") {
			t.Errorf("%s: got %+v", me, answer)
		}
	}
	delete(people, "olive")
	if answer := answerFor(people["ben"], in, people); answer != nil {
		t.Errorf("a session whose host is gone still shows: %+v", answer)
	}
}

func TestSessionIDs(t *testing.T) {
	for id, good := range map[string]bool{"Abc123xyz": true, "": false, "a/b": false, "..": false, "__a__": false, "é": false} {
		if isSessionID(id) != good {
			t.Errorf("isSessionID(%q) is %v", id, !good)
		}
	}
}
