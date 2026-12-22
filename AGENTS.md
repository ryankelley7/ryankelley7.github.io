# AGENTS.md

Instructions for any coding agent working in this repository. This file holds the rules for the whole repo, and each app's own AGENTS.md adds that app's project facts and known gotchas. Together they are the single source of truth: every CLAUDE.md and GEMINI.md only imports the AGENTS.md beside it.

## Layout

- `apps/<name>/` is one app, with its own code, tests, `package.json` and lockfile, `SPEC.md` and `AGENTS.md`. Read the app's AGENTS.md before working on it, and run its commands from its folder.
  - `apps/toastsite/`: my personal site and project hub, served at `/`.
  - `apps/nyc-golf/`: NYC Public Golf, served at `/nyc-golf/`.
- `shared/` is the style every app starts from: colours for a light and a dark theme, type, the header with the light and dark switch, and buttons, chips, fields, cards and notices. Use it by default, and add a colour or control to an app only when `shared/` has none that fits. `shared/README.md` says how an app takes it in. A change there changes every app.
- The root holds what every app shares: these instructions, `REVIEW.md`, `HARNESS.md`, the CI and deploy workflows, the agent permission files, and `.nvmrc`, the Node version for every app. Each app also keeps an exact copy of `.claude/settings.json`, because Claude Code reads it only from the folder it was started in. Change the root file and the copies together: verify fails if they differ.
- `scripts/build-site` builds every app and assembles the whole site in `_site/`, laid out as it is served. It is the only place that says which path serves each app.
- Every app is served from the same origin, `https://ryankelley7.github.io`, so they all share its localStorage, sessionStorage, IndexedDB and cookies. Start every key an app stores with the app's folder name, and build every asset URL from the app's base path. The one exception is `shared-theme`, the light or dark choice, which only `shared/theme.js` reads and writes.
- `templates/app/` is the starting point for a new app: follow its KICKOFF.md. It is not an app, so verify and the site build skip it.

## How work gets specified

1. Interview me about the change until the goal, edge cases and out-of-scope items are clear.
2. Write or update the SPEC.md of the app the change is for, keeping its headings. A change outside `apps/` has no SPEC.md: put its goal and edge cases in the pull request description.
3. Build in a fresh session that starts by reading that spec.
4. Review the diff against the spec for correctness gaps. Skip style.

## Definition of done

Run `./scripts/verify` from the repo root and show its output before saying work is done. If it fails, or you could not run it, say so and do not describe the work as finished.

The root `scripts/verify` runs the `scripts/verify` of each app the branch changes, and of every app when a change touches anything outside `apps/`. Then it builds the whole site with `scripts/build-site`, as a deploy would. An app's `scripts/verify` is the only place that knows its test, typecheck and lint commands. CI, hooks and docs call `./scripts/verify` and nothing stack-specific.

## Working rules

- Work on a branch and open a pull request. Never push to main, and never force push.
- Before opening a PR, run verify, then review the diff against the spec in a fresh context: a new session or a subagent that has not seen the implementation discussion.
- CI reviews each PR at most three times. After the third round, stop patching findings one at a time and rethink the approach with me.
- When a review names a bug class, fix every instance of it, not only the line it cites.
- Read the sensitive paths list in REVIEW.md. If your change touches one, say so in the PR description so I can read that part myself.
- Never read `.env`, `.env.*`, anything under `secrets/` or service-account key files, in any folder, or the Firebase CLI login at `~/.config/configstore/firebase-tools.json`. Each app documents its variable names in its own `env.example`.
- Never deploy, publish a package or create a release unless I ask for it in the current session.
