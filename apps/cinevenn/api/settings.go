package main

import (
	"errors"
	"fmt"
	"net/url"
	"strings"
)

// settings are the variables that set the server up. SPEC.md names them, and env.example explains them.
type settings struct {
	port      string
	project   string
	tmdbToken string
	tmdbURL   string
	authURL   string
	authKey   string
	origins   []string
}

const (
	liveSite = "https://ryankelley7.github.io"
	// The apiKey in src/live.ts, which is public by design. It only says which Firebase project is meant.
	liveKey = "AIzaSyAeYimItITYOLWP80LOJ7nm480bU2TXcDw"
	authAPI = "identitytoolkit.googleapis.com/v1"
)

// readSettings reads the variables through get, and refuses a set that would run an unsafe server.
func readSettings(get func(string) string) (settings, error) {
	s := settings{
		port:      get("PORT"),
		project:   get("FIREBASE_PROJECT_ID"),
		tmdbToken: strings.TrimSpace(get("TMDB_TOKEN")),
		tmdbURL:   strings.TrimSuffix(get("TMDB_BASE_URL"), "/"),
		authURL:   "https://" + authAPI,
		authKey:   liveKey,
	}
	for _, needed := range [][2]string{{"FIREBASE_PROJECT_ID", s.project}, {"TMDB_TOKEN", s.tmdbToken}} {
		if needed[1] == "" {
			return s, fmt.Errorf("%s is not set", needed[0])
		}
	}
	// With the Auth emulator, tokens are not signed, so anyone could write their own.
	authEmulator := get("FIREBASE_AUTH_EMULATOR_HOST")
	emulators := authEmulator != "" || get("FIRESTORE_EMULATOR_HOST") != ""
	if emulators && !strings.HasPrefix(s.project, "demo-") {
		return s, errors.New("the emulators work only with a project whose name starts with demo-")
	}
	if authEmulator != "" {
		s.authURL, s.authKey = "http://"+authEmulator+"/"+authAPI, "demo"
	}
	if s.port == "" {
		s.port = "8080"
	}
	if s.tmdbURL == "" {
		s.tmdbURL = "https://api.themoviedb.org/3"
	}
	for origin := range strings.SplitSeq(get("ALLOWED_ORIGINS"), ",") {
		if origin = strings.TrimSpace(origin); origin == "" {
			continue
		}
		address, err := url.Parse(origin)
		if err != nil || address.Host == "" || origin != address.Scheme+"://"+address.Host {
			return s, fmt.Errorf("ALLOWED_ORIGINS holds %q, which is not an address like %s", origin, liveSite)
		}
		if !emulators && address.Scheme != "https" {
			return s, fmt.Errorf("ALLOWED_ORIGINS holds %q, which only a server on the emulators may allow", origin)
		}
		s.origins = append(s.origins, origin)
	}
	if len(s.origins) == 0 {
		s.origins = []string{liveSite}
	}
	return s, nil
}
