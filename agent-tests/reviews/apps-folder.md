## Goal

First step toward making this repo the one repo for every app served from ryankelley7.github.io. The site moves into `apps/toastsite/`. The shared harness stays at the root. Verify and deploy run from the root and are ready for more apps. Nothing a visitor sees changes, and the same checks still run.

## Requirements

- Every tracked file of the site moves into `apps/toastsite/` as a pure rename, so history follows it.
- The root `scripts/verify` runs the `scripts/verify` of each app the branch changes. It compares against `origin/main` (or `VERIFY_BASE`) and counts uncommitted and untracked files. It checks every app when a change touches anything outside `apps/`, when nothing changed, or when the base is missing. It runs `npm ci` for any app whose `node_modules` is missing, and fails if any step fails.
- `scripts/build-site` builds each app and assembles `_site/` with each app at its path; today that is toastsite at `/`. The deploy workflow runs it and publishes `_site/`.
- CI keeps the job names `verify` and `review`, so the ruleset doesn't change. The `verify` job checks out the full history and runs the root `scripts/verify`.
- The root AGENTS.md keeps the shared rules and gains a Layout section. `apps/toastsite/AGENTS.md` holds the site's project facts and gotchas.
- REVIEW.md points at the changed app's SPEC.md and splits the sensitive paths into shared ones and the site's own.

## Edge cases

- A branch with no changes, or a missing base ref: every app is checked, so there is no false pass.
- A change only inside one app's folder: only that app is checked.
- A change that deletes an app: that app is skipped, and if no changed app is left, every app is checked.
- An app's verify fails: the root verify stops with a non-zero exit and never prints its success line.

Sensitive paths: `.github/workflows/`, `scripts/`, every `AGENTS.md`, `REVIEW.md`, `.codex/config.toml` and `.gitignore`, and in the site `env.example`, `astro.config.mjs` and `public/resume.pdf`, which only moved.
