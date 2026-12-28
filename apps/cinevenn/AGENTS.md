# AGENTS.md: cinevenn

CineVenn, the app to find movies alone or with friends, served at `/cinevenn/`. The page is in `src/` and the API, in Go, in `api/`.

## Commands

Run these from this folder. The emulators need Java 25, and the API needs Go.

- Install: `npm ci`
- Run it: `npm run emulators` for the API with made-up movies, and `npm run dev` in another terminal. Sign in with any made-up address, such as `olive@example.com`.
- Run one test: `npx vitest run src/deck.test.ts -t "NAME"` for the page, `go -C api test ./... -run NAME` for the API. A name that matches nothing runs no tests and still exits 0, so check that the summary says `1 passed`, or add `-v` for Go.
- Test on the emulators: `npm run test:acceptance` runs the acceptance tests of SPEC.md, and `npm run test:emulators` the build's own. Each starts the emulators itself, so stop `npm run emulators` first. `npx vitest run` leaves both out.
- Everything else, such as typecheck and lint: `./scripts/verify` lists and runs it all

## Known gotchas

- The tests in `tests/` need Google Chrome. Set `CHROME_PATH` if it is not in the usual place.
- The TMDB token is a real secret. It exists only on the server as `TMDB_TOKEN`: never in the page, a test, a log or the repo.
- Cloud sessions can't reach `api.themoviedb.org`, and tests must not use the live service anyway. Test against the made-up TMDB in `tests/acceptance/tmdb.ts`.
- CineVenn has its own Firebase project. Never connect it to the golf app's project, `nyc-public-golf`.
- Merging deploys the page and, when `api/` or `cloudbuild.yaml` changed, the API, as README.md says. I publish `firestore.rules` by hand. Never run `gcloud run deploy` or `firebase deploy`. Say in the pull request when `api/`, `cloudbuild.yaml` or `firestore.rules` changes. The API goes live some minutes after the page, and people keep pages open for days, so each has to work with the other's version before it. When the page needs something new from the API, the API's part goes first, in a pull request of its own. After a merge that changes the API, wait until its build has succeeded before you ask for the next merge that changes the API or needs the new one. GitHub shows the build on the merge commit as the check `cinevenn-api (cinevenn-ffe1e)`: `gh api repos/ryankelley7/ryankelley7.github.io/commits/<merge commit>/check-runs`. If it failed, ask me for its log.
- Only a production build uses the live addresses in `src/live.ts`, which are public by design. Don't sign in on a production build you serve yourself.
- Friends never see someone's `no` marks, or what they thought of a movie they saw. Nothing that the API sends about another person may hold or count their `no` marks, their opinions, their genres or anything worked out from those, not even as a reason why a movie is missing. The one place that uses their opinions and genres is the order of a party's deck (R28 in SPEC.md), and its cards give no reason for that.
- Recommendations are plain counting rules in `api/taste.go`. TMDB's terms forbid using its data for machine learning or AI, so never train anything on it or send it to a model.
- A friendship and a party are separate things. Joining a party by its link makes nobody friends, and ending or leaving one never changes a friendship or a mark.
- Whoever's friend request was turned down isn't told, so say nothing about it in an answer to them. Change a username and the person's own document in one transaction, as `setUsername` does.
- TMDB's terms limit how long an answer may be kept, so the 30 days and the day in SPEC.md are upper limits. Every request goes through `api/tmdb.go` and `api/library.go`.
- Only `src/firebase.ts` imports Firebase, and `src/main.ts` loads it after the page is drawn. Google's window has to open straight from the tap, so nothing may come between the tap and `signIn`, not even an `await`.
- Only `src/remembered.ts` touches localStorage and sessionStorage, and it lists the keys. Firebase's own IndexedDB databases are shared with the golf app, and the app name `cinevenn` keeps the sign-ins apart.
- Never put the email address in a sign-in link: typing it protects someone who opens a link that another person asked for. The Auth emulator lists the links at `http://127.0.0.1:9099/emulator/v1/projects/demo-cinevenn/oobCodes`.
- Send every change through `src/saver.ts`, and read what depends on one through its `read`. Never send a request again as another person: a mark that was being saved when the sign-in expired is saved only if the same person signs in again.
- Text from TMDB and names from people go into the page only through `el` in `src/dom.ts`, which never reads them as HTML.
- When the contract in SPEC.md changes, change `tests/fake-api.ts` too: the tests in Chrome use it in place of the API. The title font has only capitals, so never set capitals with `text-transform`, which changes the text that tests read.
- `package.json` overrides the undici version inside firebase-tools, as in `apps/nyc-golf`, whose AGENTS.md says why and until when.
- Read SECURITY.md before you change signing in, friends, parties, what an answer about someone else holds, or how much a request can read. Update it when the protection changes. This repo is public: tell me about an open weakness instead of writing it into a file, a commit or a pull request.
