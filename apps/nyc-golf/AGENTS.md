# AGENTS.md: nyc-golf

NYC Public Golf, the phone-first golf course tracker, served at `/nyc-golf/`.

## Commands

Run these from this folder. The Firebase emulators, and so verify, need Java 25.

- Install: `npm ci`
- Run it: `npm run dev`. To sign in, also run `npm run emulators` in another terminal. The invite code there is `local-code`, and sign-in links are printed in that terminal.
- Run one test: `npx vitest run src/list.test.ts -t "formats drive times"`. `-t` is a regex matched against the full "describe > test" name. A name that matches nothing runs no tests and still exits 0, so check that the summary says `1 passed`.
- Test the access rules and the real Firebase code: `npm run test:emulators`. It starts the emulators itself, so stop `npm run emulators` first. It runs the `src/**/*.emulator.test.ts` files, which `npx vitest run` leaves out.
- Typecheck: `npx tsc --noEmit -p tsconfig.json && npx tsc --noEmit -p tsconfig.node.json && npx tsc --noEmit -p tests/tsconfig.json`
- Lint: `npx eslint --config eslint.config.js .`
- Build: `npx vite build`
- Verify (every test, typecheck, lint and build): `./scripts/verify`

## Known gotchas

- `prototype/` holds the original single-page prototype. It is reference material only, excluded from lint and typecheck. Port from it; don't edit it.
- App code in `src/` is typed for the browser (`tsconfig.json`), and the config files at the top of this folder are typed for Node (`tsconfig.node.json`). Don't use Node APIs in `src/`. Put tests next to the code they test, as `src/**/*.test.ts`. The exception is `tests/`, for tests of the built app and tests in Chrome: they need both Node and the browser, so `tests/tsconfig.json` types them. Vitest would also run a test anywhere else, but typecheck would not check it.
- Verify needs Google Chrome installed, because the tests in `tests/` drive it. Set `CHROME_PATH` if it is not in the usual place. Use those tests only for what jsdom cannot check, such as layout, asset paths, dialogs and downloads.
- The Firebase web config (`apiKey`, `projectId` and the rest) is public by design and may be committed. Access control lives in `firestore.rules`. Admin SDK service-account keys are real secrets and must never be committed or read. This project needs none (no server code on the Spark plan, and the emulators run without one). If one is ever needed, ask me first and keep it outside the repo, because ignore patterns cannot catch every key filename.
- The app has a golf look of its own, which Ryan asked for on 2026-12-26: see "Look" in SPEC.md. The parts come from `shared/` at the repo root, and this app sets their colours in `src/colors.css`, where a test fails if any other file names one, and their shapes and title font in `src/styles.css`. The font, Barlow Condensed, is in `src/fonts/` with its licence. It has only weight 600 and Latin letters. Each course's logo is in `src/logos.ts`. The files in `src/logos/` are the owners' trademarks: to take one out, delete its file and its lines there, add the course to `WITHOUT_LOGO`, and its tile shows initials.
- Course facts are in `src/courses.ts`, and prices, booking and access in `src/visits.ts`. `src/drives.json` holds prepared drive estimates and tolls, and a new course needs an entry there. A course's `id` never changes, because saved records use it. When a course leaves the list, move its id, name and town to `src/past-courses.ts`, or the rounds logged on it are no longer shown.
- A new localStorage key also needs handling in the `storage` listener in `src/app.ts`, or other tabs will not see its changes. The app's own keys are:
  - `nyc-golf-record-v1`: the record, and `sync`, its link to an account. Only `src/record.ts` touches it.
  - `nyc-golf-record-v1-corrupt-` and `nyc-golf-record-v1-replaced-`, each followed by a timestamp: copies of unreadable data, and of records set aside for an account's record.
  - `nyc-golf-owner-v1`: whose record the browser holds.
  - `nyc-golf-email-v1`: the address a sign-in link was sent to, until sign-in finishes. It is read only when a link is opened, so it needs no `storage` handling.
  - `nyc-golf-browse-v1`: set while the person looks around without signing in. Only `src/browse.ts` touches it.
  - `nyc-golf-origin-v1`: no longer used, but browsers that opened the app on 2026-12-26 may still hold it. Don't reuse the name.
- Two things the app stores have other names. `shared-theme` in localStorage is the light or dark choice: the shared script saves it and listens for its changes, so this app never touches it. Firebase keeps the sign-in in its own IndexedDB databases, `firebaseLocalStorageDb` and `firebase-heartbeat-database`, whose names cannot be changed. Don't give Firebase Auth its localStorage persistence, which would add more keys with names of its own.
- Only `src/auth/` imports Firebase, and `src/main.ts` loads it with a dynamic import after the first render. Everything else uses the `Backend` interface in `src/backend.ts`, which tests replace with `src/fake-backend.ts`. `tests/friends.test.ts` does the same in Chrome.
- `src/auth/config.ts` holds the web config of the live project, `nyc-public-golf`. With an empty `apiKey`, a production build hides signing in completely. Only a production build uses the live project. `npm run dev` in any mode, `npm run preview`, and a build in any other mode, such as `npx vite build --mode emulators`, use the emulators. `__BUILT__`, set in `vite.config.ts`, is what tells a build from the dev server.
- Nothing run locally may reach the live project. The tests in Chrome open a production build, so start Chrome with `launchChrome` in `tests/chrome.ts`, which can find no address but 127.0.0.1, and call `noteOutsideRequests` on every page. Don't sign in on a production build you serve yourself, such as `_site/`. Signed out, the page asks a computer's browser for nothing outside the site. On a phone and in Safari, Firebase loads `https://apis.google.com/js/api.js` and then a hidden page from the project's `firebaseapp.com` address as soon as it starts, because Google's window could not open straight from a tap otherwise.
- While someone looks around without signing in (`lookingAround` in `src/app.ts`), nothing may change what is saved, to the byte. The store writes nothing while it is held (`hold` in `src/record.ts`), and a new control that changes a record or a copy of one needs its action in `CHANGES`.
- A person's `records` document is created only by joining (`join` in `src/group.ts`). Its `createdAt` never changes, and each linked browser keeps it, which is how a browser knows that the document was deleted and created again instead of emptied. Anything new that writes the document must leave a missing one missing.
- In the Friends section, a new form, stage or question needs a place for focus to go: see `FIRST` and `moveTo` in `src/group.ts`, and "Focus in the Friends section" in SPEC.md.
- `firestore.rules` is the access control, and checks in the page only give clear messages. A limit in the rules is repeated in the code that explains it (`MAX_RECORD`, `MAX_DELETED`, `MAX_NAME`), so change both. Merging deploys only the page. I deploy the rules myself with `npx firebase deploy --only firestore`, so never run `firebase deploy` or `firebase login`, and say in the pull request when the rules change.
- GitHub Pages serves static files only. That rules out redirect sign-in (Google sign-in must use a popup), preview deploys, custom response headers (so its 10-minute `max-age=600` cache stays), rewrites and a private repo. I accept these for now and will move hosts when one blocks a feature, so raise a blocking limit with me rather than working around it.
- Stay inside Firebase's free Spark plan: no Cloud Functions or other features that need the paid Blaze plan without asking me first. Spark allows only 5 email-link sign-in emails a day per project (Blaze allows 25,000).
- `package.json` overrides the undici version inside firebase-tools. firebase-tools 16.0.1 passes a proxy connection from its own undici 6 to Node 26's built-in fetch, which refuses it, so behind a proxy, as in a cloud session, the emulators could not be downloaded. Drop the override once firebase-tools itself uses undici 7 or later.
