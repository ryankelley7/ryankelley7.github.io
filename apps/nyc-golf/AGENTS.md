# AGENTS.md

Instructions for any coding agent working in this repository. This file is the single source of truth. CLAUDE.md and GEMINI.md only import it.

## Project facts

- Stack: TypeScript + Vite front end (phone-first web app), hosted on GitHub Pages at `https://ryankelley7.github.io/nyc-golf/`, with a Firebase backend (Auth, Firestore) on the free Spark plan. Tests with Vitest, lint with ESLint + typescript-eslint. Node version in `.nvmrc`.
- Install: `npm ci`
- Run one test: `npx vitest run src/list.test.ts -t "formats drive times"`. `-t` is a regex matched against the full "describe > test" name. A name that matches nothing runs no tests and still exits 0, so check that the summary says `1 passed`.
- Typecheck: `npx tsc --noEmit -p tsconfig.json && npx tsc --noEmit -p tsconfig.node.json`
- Lint: `npx eslint --config eslint.config.js .`
- Build: `npx vite build`
- Verify (all of the above): `./scripts/verify`

## Known gotchas

- `prototype/` holds the original single-page prototype (plain JS, localStorage). It is reference material only, excluded from lint and typecheck. Port from it; don't edit it.
- `.claude/worktrees/` holds agent worktrees, which are full copies of this repo. ESLint, Vitest and Vite are configured to skip it. Any new tool that scans the project must skip it too, or verify breaks whenever a worktree exists.
- App code in `src/` is typed for the browser (`tsconfig.json`), and root config files are typed for Node (`tsconfig.node.json`). Don't use Node APIs in `src/`. Put tests next to the code they test, as `src/**/*.test.ts`: Vitest would also run a test elsewhere, but typecheck would not check it.
- The Firebase web config (`apiKey`, `projectId` and the rest) is public by design and may be committed. Access control lives in `firestore.rules`. Admin SDK service-account keys are real secrets and must never be committed or read. This project needs none (no server code on the Spark plan, and the emulators run without one). If one is ever needed, ask me first and keep it outside the repo, because ignore patterns cannot catch every key filename.
- The app is served under `/nyc-golf/` (Vite's `base`), on the `ryankelley7.github.io` origin it shares with Ryan's personal site. Build asset paths from that base, not from `/`. localStorage is shared across the origin, so every key the app stores starts with `nyc-golf-`. A new key also needs handling in the `storage` listener in `src/app.ts`, or other tabs will not see its changes.
- GitHub Pages serves static files only. That rules out redirect sign-in (Google sign-in must use a popup), preview deploys, custom response headers (so its 10-minute `max-age=600` cache stays), rewrites and a private repo. Ryan accepts these for now and will move hosts when one blocks a feature, so raise a blocking limit with him rather than working around it.
- Stay inside Firebase's free Spark plan: no Cloud Functions or other features that need the paid Blaze plan without asking me first. Spark allows only 5 email-link sign-in emails a day per project (Blaze allows 25,000).

## How work gets specified

1. Interview me about the change until the goal, edge cases and out-of-scope items are clear.
2. Write or update SPEC.md, keeping its headings.
3. Build in a fresh session that starts by reading SPEC.md.
4. Review the diff against SPEC.md for correctness gaps. Skip style.

## Definition of done

Run `./scripts/verify` and show its output before saying work is done. If it fails, or you could not run it, say so and do not describe the work as finished.

`scripts/verify` is the only place that knows this project's test, typecheck and lint commands. CI, hooks and docs call `./scripts/verify` and nothing stack-specific.

## Working rules

- Work on a branch and open a pull request. Never push to main, and never force push.
- Before opening a PR, run verify, then review the diff against SPEC.md in a fresh context: a new session or a subagent that has not seen the implementation discussion.
- CI reviews each PR at most three times. After the third round, stop patching findings one at a time and rethink the approach with me.
- When a review names a bug class, fix every instance of it, not only the line it cites.
- Read the sensitive paths list in REVIEW.md. If your change touches one, say so in the PR description so I can read that part myself.
- Never read `.env`, `.env.*`, anything under `secrets/`, service-account key files, or the Firebase CLI login at `~/.config/configstore/firebase-tools.json`. Variable names are documented in `env.example`.
- Never deploy, publish a package or create a release unless I ask for it in the current session.
