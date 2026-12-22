# AGENTS.md: nyc-golf

NYC Public Golf, the phone-first golf course tracker. The root AGENTS.md holds the rules for the whole repo, and this file adds this app's facts and gotchas. Run the commands below from this folder.

## Project facts

- Stack: TypeScript + Vite front end (phone-first web app), hosted on GitHub Pages at `https://ryankelley7.github.io/nyc-golf/`, with a Firebase backend (Auth, Firestore) on the free Spark plan. Tests with Vitest, lint with ESLint + typescript-eslint. Node version in the repo root's `.nvmrc`. The Firebase emulators need Java 25.
- Install: `npm ci`
- Run it: `npm run dev`. To sign in, also run `npm run emulators` in another terminal. The invite code there is `local-code`, and sign-in links are printed in that terminal.
- Run one test: `npx vitest run src/list.test.ts -t "formats drive times"`. `-t` is a regex matched against the full "describe > test" name. A name that matches nothing runs no tests and still exits 0, so check that the summary says `1 passed`.
- Test the access rules and the real Firebase code: `npm run test:emulators`. It starts the emulators itself, so stop `npm run emulators` first. It runs the `src/**/*.emulator.test.ts` files, which `npx vitest run` leaves out.
- Typecheck: `npx tsc --noEmit -p tsconfig.json && npx tsc --noEmit -p tsconfig.node.json && npx tsc --noEmit -p tests/tsconfig.json`
- Lint: `npx eslint --config eslint.config.js .`
- Build: `npx vite build`
- Verify (all of the above): `./scripts/verify`

## Known gotchas

- `prototype/` holds the original single-page prototype (plain JS, localStorage). It is reference material only, excluded from lint and typecheck. Port from it; don't edit it.
- Claude Code creates agent worktrees, full copies of the whole repo, in `.claude/worktrees/` at the repo root, outside this folder. ESLint, Vitest and Vite here also skip this folder's own `.claude/worktrees/`, a leftover from when nyc-golf was its own repo. A tool that scans from the repo root must skip `.claude/worktrees/`, or it will scan every app again inside each worktree.
- App code in `src/` is typed for the browser (`tsconfig.json`), and the config files at the top of this folder are typed for Node (`tsconfig.node.json`). Don't use Node APIs in `src/`. Put tests next to the code they test, as `src/**/*.test.ts`. The exception is `tests/`, for tests of the built app and tests in Chrome: they need both Node and the browser, so `tests/tsconfig.json` types them. Vitest would also run a test anywhere else, but typecheck would not check it.
- Verify needs Google Chrome installed, because the tests in `tests/` drive it. Set `CHROME_PATH` if it is not in the usual place. Use those tests only for what jsdom cannot check, such as layout, asset paths, dialogs and downloads.
- The Firebase web config (`apiKey`, `projectId` and the rest) is public by design and may be committed. Access control lives in `firestore.rules`. Admin SDK service-account keys are real secrets and must never be committed or read. This project needs none (no server code on the Spark plan, and the emulators run without one). If one is ever needed, ask me first and keep it outside the repo, because ignore patterns cannot catch every key filename.
- The look comes from `shared/` at the repo root. The colours this app adds are in `src/colors.css`, and a test fails if any other file names one. Each course's logo is in `src/logos.ts`. The files in `src/logos/` are the owners' trademarks: to take one out, delete its file and its lines there, add the course to `WITHOUT_LOGO`, and its tile shows initials.
- The app is served under `/nyc-golf/` (Vite's `base`, which must match this app's line in the root `scripts/build-site`), on the `ryankelley7.github.io` origin it shares with Ryan's personal site. Build asset paths from that base, not from `/`. localStorage is shared across the origin, so every key the app stores starts with `nyc-golf-`. A new key also needs handling in the `storage` listener in `src/app.ts`, or other tabs will not see its changes. The app's own keys are:
  - `nyc-golf-record-v1`: the record, and `sync`, its link to an account. Only `src/record.ts` touches it.
  - `nyc-golf-record-v1-corrupt-` and `nyc-golf-record-v1-replaced-`, each followed by a timestamp: copies of unreadable data, and of records set aside for an account's record.
  - `nyc-golf-owner-v1`: whose record the browser holds.
  - `nyc-golf-email-v1`: the address a sign-in link was sent to, until sign-in finishes. It is read only when a link is opened, so it needs no `storage` handling.
- Two things the app stores have other names. `shared-theme` in localStorage is the light or dark choice: the shared script saves it and listens for its changes, so this app never touches it. Firebase keeps the sign-in in its own IndexedDB databases, `firebaseLocalStorageDb` and `firebase-heartbeat-database`, whose names cannot be changed. Don't give Firebase Auth its localStorage persistence, which would add more keys with names of its own.
- Only `src/auth/` imports Firebase, and `src/main.ts` loads it with a dynamic import after the first render. Everything else uses the `Backend` interface in `src/backend.ts`, which tests replace with `src/fake-backend.ts`. `tests/friends.test.ts` does the same in Chrome.
- `src/auth/config.ts` holds the live web config. While it is empty, a production build hides signing in completely. Filling it in shows the Friends section's three signed-out controls, so add them to `EVERYWHERE` and to the names in `tests/page.test.ts` then. Only a production build uses the live project. `npm run dev` in any mode, and a build in any other mode, such as `npx vite build --mode emulators`, use the emulators. `__BUILT__`, set in `vite.config.ts`, is what tells a build from the dev server.
- A person's `records` document is created only by joining (`join` in `src/group.ts`). Its `createdAt` never changes, and each linked browser keeps it, which is how a browser knows that the document was deleted and created again instead of emptied. Anything new that writes the document must leave a missing one missing.
- In the Friends section, a new form, stage or question needs a place for focus to go: see `FIRST` and `moveTo` in `src/group.ts`, and "Focus in the Friends section" in SPEC.md.
- `firestore.rules` is the access control, and checks in the page only give clear messages. A limit in the rules is repeated in the code that explains it (`MAX_RECORD`, `MAX_DELETED`, `MAX_NAME`), so change both. Merging deploys only the page. Ryan deploys the rules himself with `npx firebase deploy --only firestore`, so never run `firebase deploy` or `firebase login`, and say in the pull request when the rules change.
- GitHub Pages serves static files only. That rules out redirect sign-in (Google sign-in must use a popup), preview deploys, custom response headers (so its 10-minute `max-age=600` cache stays), rewrites and a private repo. Ryan accepts these for now and will move hosts when one blocks a feature, so raise a blocking limit with him rather than working around it.
- Stay inside Firebase's free Spark plan: no Cloud Functions or other features that need the paid Blaze plan without asking me first. Spark allows only 5 email-link sign-in emails a day per project (Blaze allows 25,000).
