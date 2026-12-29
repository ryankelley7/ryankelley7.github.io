package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"
)

// accounts asks Firebase about the account that someone signs in with. It uses their own ID token and the
// page's public key, as Firebase's code in the page does, so the server needs no rights to anyone's account.
type accounts struct {
	base string
	key  string
	http *http.Client
}

const accountsTimeout = 4 * time.Second

func newAccounts(base, key string) *accounts {
	return &accounts{base: base, key: key, http: &http.Client{Timeout: accountsTimeout}}
}

// signInFirst are Firebase's reasons to refuse a token that signing in again can help with. The last one is
// about deleting an account, which takes a recent sign-in.
var signInFirst = []string{"USER_NOT_FOUND", "USER_DISABLED", "TOKEN_EXPIRED", "INVALID_ID_TOKEN", "CREDENTIAL_TOO_OLD_LOGIN_AGAIN"}

// isNew tells whether this person's sign-in made their account, as far as its times show, and whether it has
// no later sign-in and no way in with another address. It returns errSignIn when the account is gone or the
// sign-in was ended.
func (a *accounts) isNew(ctx context.Context, who account) (bool, error) {
	var found struct {
		Users []struct {
			Email     string `json:"email"`
			Made      int64  `json:"createdAt,string"` // both in milliseconds
			LastLogin int64  `json:"lastLoginAt,string"`
			Ways      []struct {
				Email string `json:"email"`
			} `json:"providerUserInfo"`
		} `json:"users"`
	}
	if err := a.post(ctx, "lookup", who.token, &found); err != nil {
		return false, err
	}
	if len(found.Users) != 1 || found.Users[0].Made == 0 || found.Users[0].LastLogin == 0 {
		return false, errors.New("Firebase doesn't say enough about the account")
	}
	it := found.Users[0]
	for _, way := range it.Ways {
		if !strings.EqualFold(way.Email, it.Email) {
			return false, nil
		}
	}
	// Tokens count whole seconds. Firebase makes an account and signs in to it in one go, in the same second
	// or on the way to the next.
	made := it.Made / 1000
	return who.since.Unix() <= made+1 && it.LastLogin/1000 <= made+1, nil
}

// fingerprint stands for the email address of the account with this uid. It is enough to tell whether that
// account still has the same address, so the database holds no address. Capitals make no difference.
func fingerprint(uid, email string) string {
	sum := sha256.Sum256([]byte(uid + " " + strings.ToLower(email)))
	return hex.EncodeToString(sum[:])
}

// remove deletes this person's account at Firebase, which ends every sign-in to it. It returns errSignIn
// when it can't yet, because they signed in too long ago.
func (a *accounts) remove(ctx context.Context, who account) error {
	return a.post(ctx, "delete", who.token, &struct{}{})
}

func (a *accounts) post(ctx context.Context, method, token string, into any) error {
	body, err := json.Marshal(map[string]string{"idToken": token})
	if err != nil {
		return err
	}
	address := a.base + "/accounts:" + method
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, address+"?key="+url.QueryEscape(a.key), bytes.NewReader(body))
	if err != nil {
		return err
	}
	request.Header.Set("Content-Type", "application/json")
	answer, err := a.http.Do(request)
	if err != nil {
		return err
	}
	defer answer.Body.Close()
	if answer.StatusCode == http.StatusOK {
		return json.NewDecoder(answer.Body).Decode(into)
	}
	var refused struct {
		Error struct {
			Message string `json:"message"`
		} `json:"error"`
	}
	_ = json.NewDecoder(answer.Body).Decode(&refused)
	// Some reasons have an explanation after them.
	if reason, _, _ := strings.Cut(refused.Error.Message, " "); slices.Contains(signInFirst, reason) {
		return errSignIn
	}
	return fmt.Errorf("%s answered %d: %q", address, answer.StatusCode, refused.Error.Message)
}
