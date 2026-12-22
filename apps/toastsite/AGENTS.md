# AGENTS.md: toastsite

My personal site and project hub. The root AGENTS.md holds the rules for the whole repo, and this file adds this app's facts and gotchas. Run the commands below from this folder.

## Project facts

- Stack: Astro 7 with static output, TypeScript 6, Node 26 (pinned in the repo root's `.nvmrc`), npm. Tests use Vitest. The target host is GitHub Pages at `https://ryankelley7.github.io/`, where this app is served at `/` (see the root `scripts/build-site`).
- Install: `npm ci`
- Run one test: `npx vitest run tests/index.test.ts`
- Typecheck: `npm run typecheck`
- Lint: `npm run lint`
- Verify (all of the above, then a build and the Lighthouse and size budgets): `./scripts/verify`

## Known gotchas

- Astro 7 needs Node 22.23 or newer and this repo pins 26. If `node -v` shows something older, run `nvm use` before any npm command.
- Keep TypeScript on 6.x. `@astrojs/check` and `typescript-eslint` do not accept TypeScript 7 yet.
- Tests go in `tests/`. Any `.ts` file under `src/pages/` becomes a route.
- Verify needs Google Chrome installed: the tests and the Lighthouse budgets drive it. Set `CHROME_PATH` if it is not in the usual place.
- This app's tests, typecheck and lint also cover `shared/`, where the colours, font, header and light and dark switch live. `shared/README.md` describes them.
- The tests build the site, and copies of it under `.test-builds/`, before they run. Test the built pages, not component internals.
