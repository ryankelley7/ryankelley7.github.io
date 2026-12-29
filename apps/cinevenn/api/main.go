// The API of CineVenn. SPEC.md describes what it answers, and README.md how to run and deploy it.
package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	firebase "firebase.google.com/go/v4"
)

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}

func run() error {
	settings, err := readSettings(os.Getenv)
	if err != nil {
		return err
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	app, err := firebase.NewApp(ctx, &firebase.Config{ProjectID: settings.project})
	if err != nil {
		return err
	}
	tokens, err := app.Auth(ctx)
	if err != nil {
		return err
	}
	db, err := app.Firestore(ctx)
	if err != nil {
		return err
	}
	defer db.Close()

	store := newStore(db)
	library := newLibrary(newTMDB(settings.tmdbURL, settings.tmdbToken), movieShelf{store}, time.Now)
	go library.keepTidy(ctx)
	api := &server{settings: settings, auth: tokens, accounts: newAccounts(settings.authURL, settings.authKey), store: store, library: library, pace: newPace(time.Now)}
	web := &http.Server{
		Addr:              ":" + settings.port,
		Handler:           api.handler(),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       2 * time.Minute,
	}
	stopped := make(chan struct{})
	go func() {
		defer close(stopped)
		<-ctx.Done()
		// Cloud Run gives a server ten seconds to finish what it is answering.
		limit, cancel := context.WithTimeout(context.Background(), 8*time.Second)
		defer cancel()
		_ = web.Shutdown(limit)
	}()
	log.Printf("listening on port %s for pages from %v", settings.port, settings.origins)
	if err := web.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	<-stopped
	return nil
}
