package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"regexp"
	"strings"
	"testing"
	"time"
)

// firebaseSays answers every request about an account with this, and tells what was asked.
func firebaseSays(t *testing.T, status int, body string) (*accounts, *string) {
	t.Helper()
	asked := new(string)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		sent, _ := io.ReadAll(r.Body)
		*asked = r.Method + " " + r.URL.String() + " " + string(sent)
		w.WriteHeader(status)
		_, _ = io.WriteString(w, body)
	}))
	t.Cleanup(server.Close)
	return newAccounts(server.URL+"/v1", "a key"), asked
}

func TestFingerprintOfAnAddress(t *testing.T) {
	kept := fingerprint("ben", "ben@example.com")
	if fingerprint("ben", "Ben@Example.com") != kept {
		t.Error("Capitals make a difference")
	}
	for _, other := range []string{fingerprint("ben", "ben@example.org"), fingerprint("cleo", "ben@example.com")} {
		if other == kept {
			t.Error("Another account or address has the same one")
		}
	}
}

func TestWhetherAnAccountIsNew(t *testing.T) {
	const made = 1_798_459_200_900 // almost at the end of a second
	who := func(later int64) account {
		return account{uid: "ben", token: "a token", since: time.Unix(made/1000+later, 0)}
	}
	own := `{"providerId":"password","email":"ben@example.com"},{"providerId":"google.com","email":"Ben@example.com"}`
	for name, test := range map[string]struct {
		since     int64 // in seconds
		lastLogin int64 // in milliseconds
		ways      string
		want      bool
	}{
		"in the same second":       {0, 0, own, true},
		"on the way to the next":   {1, 1099, own, true},
		"a later sign-in":          {2, 1100, own, false},
		"another sign-in since":    {0, 1100, own, false},
		"another address":          {0, 0, own + `,{"providerId":"google.com","email":"someone@example.com"}`, false},
		"a way without an address": {0, 0, own + `,{"providerId":"other"}`, false},
	} {
		firebase, asked := firebaseSays(t, 200, fmt.Sprintf(`{"users":[{"email":"ben@example.com","createdAt":"%d","lastLoginAt":"%d","providerUserInfo":[%s]}]}`, int64(made), made+test.lastLogin, test.ways))
		if got, err := firebase.isNew(context.Background(), who(test.since)); err != nil || got != test.want {
			t.Errorf("%s: %v, %v", name, got, err)
		}
		if want := `POST /v1/accounts:lookup?key=a+key {"idToken":"a token"}`; *asked != want {
			t.Errorf("asked %s, want %s", *asked, want)
		}
	}
	// Without a clear answer nobody goes on.
	for _, body := range []string{
		`{}`, `{"users":[]}`, `{"users":[{}]}`, `{"users":[{"createdAt":"1798459200900"}]}`, `{"users":[{"lastLoginAt":"1798459200900"}]}`,
		`{"users":[{"createdAt":"yesterday","lastLoginAt":"1798459200900"}]}`, `<html>`,
	} {
		firebase, _ := firebaseSays(t, 200, body)
		if got, err := firebase.isNew(context.Background(), account{}); got || err == nil {
			t.Errorf("%s: %v, %v", body, got, err)
		}
	}
}

func TestRemovingAnAccount(t *testing.T) {
	firebase, asked := firebaseSays(t, 200, `{"kind":"identitytoolkit#DeleteAccountResponse"}`)
	if err := firebase.remove(context.Background(), account{token: "a token"}); err != nil {
		t.Error(err)
	}
	if want := `POST /v1/accounts:delete?key=a+key {"idToken":"a token"}`; *asked != want {
		t.Errorf("asked %s, want %s", *asked, want)
	}
}

func TestWhatFirebaseRefuses(t *testing.T) {
	for reason, signIn := range map[string]bool{
		"CREDENTIAL_TOO_OLD_LOGIN_AGAIN": true, "USER_NOT_FOUND": true, "TOKEN_EXPIRED : more about it": true,
		"QUOTA_EXCEEDED : more about it": false, "API key not valid. Please pass a valid API key.": false, "": false,
	} {
		firebase, _ := firebaseSays(t, 400, fmt.Sprintf(`{"error":{"code":400,"message":%q}}`, reason))
		_, err := firebase.isNew(context.Background(), account{token: "a token"})
		if err == nil || errors.Is(err, errSignIn) != signIn {
			t.Errorf("%q: %v", reason, err)
		}
		if strings.Contains(fmt.Sprint(err), "a token") {
			t.Errorf("%q: the error tells the token: %v", reason, err)
		}
		if removed := firebase.remove(context.Background(), account{token: "a token"}); fmt.Sprint(removed) != strings.Replace(fmt.Sprint(err), "lookup", "delete", 1) {
			t.Errorf("%q: removing gives %v", reason, removed)
		}
	}
}

func TestKeyIsThePages(t *testing.T) {
	live, err := os.ReadFile("../src/live.ts")
	if err != nil {
		t.Fatal(err)
	}
	if found := regexp.MustCompile(`apiKey: "(.*)"`).FindSubmatch(live); found == nil || string(found[1]) != liveKey {
		t.Errorf("src/live.ts has another key: %s", found)
	}
}
