# AGENTS.md

Instructions for any coding agent working in this repository. This file is the single source of truth. CLAUDE.md and GEMINI.md only import it.

## Project facts

- Stack: Astro 7 with static output, TypeScript 6, Node 26 (pinned in `.nvmrc`), npm. Tests use Vitest. The target host is GitHub Pages at `https://ryankelley7.github.io/`.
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
- The tests build the site, and copies of it under `.test-builds/`, before they run. Test the built pages, not component internals.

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
- Never read `.env`, `.env.*` or anything under `secrets/`. Variable names are documented in `env.example`.
- Never deploy, publish a package or create a release unless I ask for it in the current session.
