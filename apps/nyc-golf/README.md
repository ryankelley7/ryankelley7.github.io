# NYC Public Golf

A phone-first web app for a small group of friends to track which of the top 50 public-access golf courses within a 2-hour drive of Greenpoint, Brooklyn they have played, and to see each other's records.

Built with TypeScript and Vite and served at https://ryankelley7.github.io/nyc-golf/ by the repo's deploy workflow, which publishes on every merge to main. Sign-in and sync, which come next, will use Firebase (Auth, Firestore) on the free plan. The original single-page prototype is kept in `prototype/` for reference.

## Getting started

Run these from this folder.

```sh
npm ci
npm run dev   # serves the app at http://localhost:5173/nyc-golf/
```

## Verify

```sh
./scripts/verify
```

Runs this project's tests, typecheck, lint and production build. Some tests drive the Google Chrome installed on your machine. If it lives somewhere unusual, set `CHROME_PATH` to its binary. CI runs it through the root `scripts/verify` on every pull request that changes this folder or anything outside `apps/`, and on every push to main.

## Working on this repo

Instructions for coding agents are in this folder's AGENTS.md and the root AGENTS.md. The current feature spec is SPEC.md, and the reviewer brief is the root REVIEW.md.
