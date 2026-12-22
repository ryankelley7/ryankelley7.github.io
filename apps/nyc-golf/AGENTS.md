# AGENTS.md: nyc-golf

NYC Public Golf, the phone-first golf course tracker. The root AGENTS.md holds the rules for the whole repo, and this file adds this app's facts and gotchas. Run the commands below from this folder.

## Project facts

- Stack: TypeScript + Vite front end (phone-first web app), hosted on GitHub Pages at `https://ryankelley7.github.io/nyc-golf/`, with a Firebase backend (Auth, Firestore) on the free Spark plan. Tests with Vitest, lint with ESLint + typescript-eslint. Node version in the repo root's `.nvmrc`.
- Install: `npm ci`
- Run one test: `npx vitest run src/list.test.ts -t "formats drive times"`. `-t` is a regex matched against the full "describe > test" name. A name that matches nothing runs no tests and still exits 0, so check that the summary says `1 passed`.
- Typecheck: `npx tsc --noEmit -p tsconfig.json && npx tsc --noEmit -p tsconfig.node.json && npx tsc --noEmit -p tests/tsconfig.json`
- Lint: `npx eslint --config eslint.config.js .`
- Build: `npx vite build`
- Verify (all of the above): `./scripts/verify`

## Known gotchas

- `prototype/` holds the original single-page prototype (plain JS, localStorage). It is reference material only, excluded from lint and typecheck. Port from it; don't edit it.
- Claude Code creates agent worktrees, full copies of the whole repo, in `.claude/worktrees/` at the repo root, outside this folder. ESLint, Vitest and Vite here also skip this folder's own `.claude/worktrees/`, a leftover from when nyc-golf was its own repo. A tool that scans from the repo root must skip `.claude/worktrees/`, or it will scan every app again inside each worktree.
- App code in `src/` is typed for the browser (`tsconfig.json`), and the config files at the top of this folder are typed for Node (`tsconfig.node.json`). Don't use Node APIs in `src/`. Put tests next to the code they test, as `src/**/*.test.ts`. The exception is `tests/`, for tests of the built app, most of them in Chrome: they need both Node and the browser, so `tests/tsconfig.json` types them. Vitest would also run a test anywhere else, but typecheck would not check it.
- Verify needs Google Chrome installed, because the tests in `tests/` drive it. Set `CHROME_PATH` if it is not in the usual place. Use those tests only for what jsdom cannot check, such as layout, asset paths, dialogs and downloads.
- The Firebase web config (`apiKey`, `projectId` and the rest) is public by design and may be committed. Access control lives in `firestore.rules`. Admin SDK service-account keys are real secrets and must never be committed or read. This project needs none (no server code on the Spark plan, and the emulators run without one). If one is ever needed, ask me first and keep it outside the repo, because ignore patterns cannot catch every key filename.
- The look comes from `shared/` at the repo root. The colours this app adds are in `src/colors.css`, and a test fails if any other file names one. Each course's logo is in `src/logos.ts`. The files in `src/logos/` are the owners' trademarks: to take one out, delete its file and its lines there, add the course to `WITHOUT_LOGO`, and its tile shows initials.
- The app is served under `/nyc-golf/` (Vite's `base`, which must match this app's line in the root `scripts/build-site`), on the `ryankelley7.github.io` origin it shares with Ryan's personal site. Build asset paths from that base, not from `/`. localStorage is shared across the origin, so every key the app stores starts with `nyc-golf-`. A new key also needs handling in the `storage` listener in `src/app.ts`, or other tabs will not see its changes. The one exception is `shared-theme`, the light or dark choice: the shared script saves it and listens for its changes, so this app never touches it.
- GitHub Pages serves static files only. That rules out redirect sign-in (Google sign-in must use a popup), preview deploys, custom response headers (so its 10-minute `max-age=600` cache stays), rewrites and a private repo. Ryan accepts these for now and will move hosts when one blocks a feature, so raise a blocking limit with him rather than working around it.
- Stay inside Firebase's free Spark plan: no Cloud Functions or other features that need the paid Blaze plan without asking me first. Spark allows only 5 email-link sign-in emails a day per project (Blaze allows 25,000).
