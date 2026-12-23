# AGENTS.md: cinevenn

CineVenn, the movie matching app for friends, to be served at `/cinevenn/`. The page is Vite and TypeScript, and the API is Go, in `api/`. Nothing is built yet: read SPEC.md first.

## Commands

Intended commands, run from this folder. Confirm them during the build.

- Install: `npm ci`
- Run locally: `npm run dev`
- Build: `npm run build`
- Run one test: `npx vitest run src/FILE.test.ts -t "NAME"` for the page, `go -C api test ./... -run NAME` for the API
- Run the acceptance tests: `npm run test:acceptance`, which starts the emulators itself. SPEC.md says what they rely on. Never change them.
- Typecheck: `npx tsc --noEmit` for the page, `go -C api vet ./...` for the API
- Lint: `npx eslint .` for the page, `gofmt -l api` for the API, which must print nothing
- Verify (all tests, typecheck and lint): `./scripts/verify`

## Known gotchas

- `tests/acceptance/` needs Go, Google Chrome, and Java 25 for the Firestore emulator.
- The TMDB token is a real secret. It exists only on the server as `TMDB_TOKEN`: never in the page, a test, a log or the repo.
- Cloud sessions can't reach `api.themoviedb.org`, and tests must not use the live service anyway. Test against a fake TMDB server.
- CineVenn has its own Firebase project. Never connect it to the golf app's project, `nyc-public-golf`.
