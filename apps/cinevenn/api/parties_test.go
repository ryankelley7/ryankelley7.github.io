package main

import (
	"testing"
	"time"
)

func TestWhoShowsInAParty(t *testing.T) {
	people := map[string]person{}
	for _, id := range []string{"olive", "ben", "cleo"} {
		people[id] = person{ID: id, Name: id, Username: id + "_1"}
	}
	started := time.Date(2026, 12, 27, 19, 30, 0, 987, time.UTC)
	in := party{ID: "P", Host: "olive", Members: []string{"olive", "deleted", "cleo", "ben"}, Invite: "CODE", Started: started}
	for me, want := range map[string]struct {
		others []string
		invite string
	}{
		"olive": {[]string{"ben", "cleo"}, "CODE"},
		"ben":   {[]string{"cleo", "olive"}, ""},
	} {
		answer := answerFor(people[me], in, people)
		names := []string{}
		for _, other := range answer.Others {
			names = append(names, other.Name)
			if other.Username != other.Name+"_1" {
				t.Errorf("%s reads %q as the username of %s", me, other.Username, other.Name)
			}
		}
		same(t, me+" sees", names, want.others)
		if answer.Invite != want.invite || answer.Host.Name != "olive" || !answer.Ends.Equal(time.Date(2026, 12, 28, 19, 30, 0, 0, time.UTC)) {
			t.Errorf("%s: got %+v", me, answer)
		}
	}
	delete(people, "olive")
	if answer := answerFor(people["ben"], in, people); answer != nil {
		t.Errorf("a party whose host is gone still shows: %+v", answer)
	}
}

func TestAPartyIsOverAfterADay(t *testing.T) {
	for ago, over := range map[time.Duration]bool{0: false, partyTime - time.Minute: false, partyTime: true, 2 * partyTime: true} {
		if (party{Started: time.Now().Add(-ago)}).isOver() != over {
			t.Errorf("%v after its start, a party is over: %v", ago, !over)
		}
	}
}

func TestPartyIDs(t *testing.T) {
	for id, good := range map[string]bool{"Abc123xyz": true, "": false, "a/b": false, "..": false, "__a__": false, "é": false} {
		if isPartyID(id) != good {
			t.Errorf("isPartyID(%q) is %v", id, !good)
		}
	}
}
