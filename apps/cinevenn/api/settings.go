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
	owner     string
	tmdbToken string
	tmdbURL   string
	origins   []string
}

const liveSite = "https://ryankelley7.github.io"

// readSettings reads the variables through get, and refuses a set that would run an unsafe server.
func readSettings(get func(string) string) (settings, error) {
	s := settings{
		port:      get("PORT"),
		project:   get("FIREBASE_PROJECT_ID"),
		owner:     strings.TrimSpace(get("OWNER_EMAIL")),
		tmdbToken: strings.TrimSpace(get("TMDB_TOKEN")),
		tmdbURL:   strings.TrimSuffix(get("TMDB_BASE_URL"), "/"),
	}
	for _, needed := range [][2]string{{"FIREBASE_PROJECT_ID", s.project}, {"OWNER_EMAIL", s.owner}, {"TMDB_TOKEN", s.tmdbToken}} {
		if needed[1] == "" {
			return s, fmt.Errorf("%s is not set", needed[0])
		}
	}
	// With the Auth emulator, tokens are not signed, so anyone could write their own.
	emulators := get("FIREBASE_AUTH_EMULATOR_HOST") != "" || get("FIRESTORE_EMULATOR_HOST") != ""
	if emulators && !strings.HasPrefix(s.project, "demo-") {
		return s, errors.New("the emulators work only with a project whose name starts with demo-")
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
