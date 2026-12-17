# NYC Public Golf

A phone-first web app for a small group of friends to track which of the top 50 public-access golf courses within a 2-hour drive of Greenpoint, Brooklyn they have played, and to see each other's records.

Built with TypeScript and Vite, with Firebase (Auth, Firestore, Hosting) on the free plan. The original single-page prototype is kept in `prototype/` for reference.

## Getting started

```sh
npm ci
npm run dev
```

## Verify

```sh
./scripts/verify
```

Runs this project's tests, typecheck, lint and production build. CI runs the same script on every push to main and every pull request.

## Working on this repo

Instructions for coding agents are in AGENTS.md. The current feature spec is SPEC.md, and the reviewer brief is REVIEW.md.
