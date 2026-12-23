# AGENTS.md: toastsite

My personal site and project hub, served at `/`.

## Commands

Run these from this folder.

- Install: `npm ci`
- Run one test: `npx vitest run tests/index.test.ts`
- Typecheck: `npm run typecheck`
- Lint: `npm run lint`
- Verify (every test, typecheck and lint, then a build and the Lighthouse and size budgets): `./scripts/verify`

## Known gotchas

- Keep TypeScript on 6.x. `@astrojs/check` and `typescript-eslint` do not accept TypeScript 7 yet.
- Tests go in `tests/`. Any `.ts` file under `src/pages/` becomes a route.
- Verify needs Google Chrome installed: the tests and the Lighthouse budgets drive it. Set `CHROME_PATH` if it is not in the usual place.
- This app's tests, typecheck and lint also cover `shared/`, where the colours, font, header and light and dark switch live. `shared/README.md` describes them.
- The tests build the site, and copies of it under `.test-builds/`, before they run. Test the built pages, not component internals.
