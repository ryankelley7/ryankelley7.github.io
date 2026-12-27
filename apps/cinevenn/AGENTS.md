# AGENTS.md: cinevenn

CineVenn, the app to find movies alone or with friends, served at `/cinevenn/`. The page is Vite and TypeScript, in `src/`, and the API is Go, in `api/`.

## Commands

Run these from this folder. The emulators need Java 25, and the API needs Go.

- Install: `npm ci`
- Run it: `npm run emulators` for the API with made-up movies, and `npm run dev` in another terminal. Sign in with any made-up address, such as `olive@example.com`.
- Run one test: `npx vitest run src/deck.test.ts -t "NAME"` for the page, `go -C api test ./... -run NAME` for the API. A name that matches nothing runs no tests and still exits 0, so check that the summary says `1 passed`, or add `-v` for Go.
- Test on the emulators: `npm run test:acceptance` runs the acceptance tests of SPEC.md, and `npm run test:emulators` the build's own. Each starts the emulators itself, so stop `npm run emulators` first. `npx vitest run` leaves both out.
- Typecheck: `npx tsc --noEmit -p tsconfig.json && npx tsc --noEmit -p tsconfig.node.json && npx tsc --noEmit -p tests/tsconfig.json` for the page, `go -C api vet ./...` for the API
- Lint: `npx eslint .` for the page, `gofmt -l api` for the API, which must print nothing
- Build: `npm run build`
- Verify (all tests, typecheck, lint, format and build): `./scripts/verify`

## Known gotchas

- The tests in `tests/` need Google Chrome. Set `CHROME_PATH` if it is not in the usual place. Never change `tests/acceptance/`, apart from the one exception in the root AGENTS.md.
- The TMDB token is a real secret. It exists only on the server as `TMDB_TOKEN`: never in the page, a test, a log or the repo.
- Cloud sessions can't reach `api.themoviedb.org`, and tests must not use the live service anyway. Test against the made-up TMDB in `tests/acceptance/tmdb.ts`.
- CineVenn has its own Firebase project. Never connect it to the golf app's project, `nyc-public-golf`.
- Merging deploys the page and, when `api/` or `cloudbuild.yaml` changed, the API, as README.md says. I publish `firestore.rules` by hand. Never run `gcloud run deploy` or `firebase deploy`. Say in the pull request when `api/`, `cloudbuild.yaml` or `firestore.rules` changes. The page and the API go live minutes apart, in either order, and people keep pages open for days, so each has to work with the other's version before it. When the page needs something new from the API, the API's part goes first, in a pull request of its own. After a merge that changes the API, wait until its build has succeeded before you ask for the next merge that changes the API or needs the new one. GitHub shows the build on the merge commit as the check `cinevenn-api (cinevenn-ffe1e)`: `gh api repos/ryankelley7/ryankelley7.github.io/commits/<merge commit>/check-runs`. If it failed, ask me for its log.
- Only a production build may use the live addresses, which are in `src/live.ts` and public by design. While one is empty, it offers no sign-in. `__EMULATORS__`, set in `vite.config.ts`, is what tells it from every other copy, and the build drops what is behind it, such as the form that stands in for Google's window. Don't sign in on a production build you serve yourself.
- Friends never see someone's `no` marks, or what they thought of a movie they saw. Nothing that the API sends about another person may hold or count their `no` marks, their opinions, their genres or anything worked out from those, not even as a reason why a movie is missing. The one place that uses their opinions and genres is the order of a party's deck (R28 in SPEC.md), and its cards give no reason for that.
- Recommendations are plain counting rules in `api/taste.go`. TMDB's terms forbid using its data for machine learning or AI, so never train anything on it or send it to a model.
- A friendship and a party are separate things. Joining a party by its link makes nobody friends, and ending or leaving one never changes a friendship or a mark.
- A username is taken by its document in `usernames`, and counts only while the person's own document says the same. Change both in one transaction, as `setUsername` and `join` do. Whoever's request was turned down isn't told, so say nothing about it in an answer to them.
- Everything saved is read and written in `api/store.go`, whose comment says what is where. The marks of one person are one document, so change them in a transaction, as `setMark` does.
- Every request to TMDB goes through `api/tmdb.go`, and `api/library.go` decides how long an answer is used. TMDB's terms limit that, so the 30 days and the day in SPEC.md are upper limits.
- Only `src/firebase.ts` imports Firebase, and `src/main.ts` loads it after the page is drawn. Google's window has to open straight from the tap, so nothing may come between the tap and `signIn`, not even an `await`.
- The app's localStorage keys are `cinevenn-signed-in`, `cinevenn-email` (the address a sign-in link was sent to, until someone is signed in), `cinevenn-guide` (the person knows how to swipe) and `cinevenn-skipped-` with the person's id (the movies they skipped). In sessionStorage it keeps `cinevenn-party-` with the person's id (the party whose deck they swipe in this tab) and `cinevenn-matches-` with it (the matches they have heard of). Only `src/remembered.ts` touches them. Firebase keeps the sign-in in its own IndexedDB databases, `firebaseLocalStorageDb` and `firebase-heartbeat-database`, whose names cannot be changed. The golf app uses the same two, and the app name `cinevenn` keeps them apart.
- A sign-in link by email leads back to the page with an invite in the query, because the part after the `#` may not survive Firebase. `src/email-link.ts` puts it back. Never put the email address in the link: typing it protects someone who opens a link that another person asked for. The Auth emulator prints the links and lists them at `http://127.0.0.1:9099/emulator/v1/projects/demo-cinevenn/oobCodes`.
- Marks, friends and the invite link are changed in the background, one change after the other, and the person can go on to another page meanwhile. Send every change through `src/saver.ts`, and read whatever depends on them through its `read`, which waits for those still on their way. What fails goes to `session.troubles`, which shows on top of every page.
- Never send a request again as another person. A mark that was being saved when the sign-in expired is saved only if the same person signs in again.
- Text from TMDB and names from people go into the page only through `el` in `src/dom.ts`, which never reads them as HTML.
- The look is a classic movie theater's, as R19 of SPEC.md says. It starts from `shared/`: `src/colors.css` gives the shared colour variables values of their own and adds the app's, and a test fails if another file names a colour. The title font, Bebas Neue, has only capitals, so never set capitals with `text-transform`: that changes the text which the tests read.
- The tests in `tests/*.test.ts` drive the built page in Chrome with `tests/fake-api.ts` and `tests/fake-firebase.ts` in place of the API and Firebase. When the contract in SPEC.md changes, change the fake API too. A test there fails if the page asks another computer for anything or reports an error.
- `package.json` overrides the undici version inside firebase-tools, as in `apps/nyc-golf`, whose AGENTS.md says why and until when.
- Read SECURITY.md before you change signing in, friends, parties, what an answer about someone else holds, or how much a request can read. Update it when the protection changes. This repo is public: tell me about an open weakness instead of writing it into a file, a commit or a pull request.
