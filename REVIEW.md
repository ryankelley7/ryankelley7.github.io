# Review brief

For any reviewer of a pull request in this repo, human or AI.

What failure means here: someone loses saved golf records, someone outside the group can read them, or the live site breaks. Every merge publishes by itself, the site once `ci` passes on main and CineVenn's API once the site is published, and the records have no backup.

## What to look for

- Correctness first: behaviour that contradicts the spec, wrong results, unhandled edge cases, broken error paths, data loss. The spec is the SPEC.md of each app the PR changes (`apps/<name>/SPEC.md`). For a change outside `apps/`, it is the goal and edge cases in the PR description.
- Security second: secrets in code or logs, injection, missing authorization checks, unsafe handling of untrusted input.
  - When a change touches signing in, who may see what, or a setting of an outside service, take the part of a stranger who calls the services directly instead of using the page. List what the change newly lets them do, and follow each of those, step by step, to the line on the server that stops it. If no line does, that is a finding.
  - A sentence in the spec or the PR description that says something is harmless is a claim to test, not that line. A spec that allows harm is a finding too.
  - Report a weakness that this PR would add in full: it isn't live yet. For one that is live already, say only which file to look at, because the repo is public.
- Weakened checks third: a test that was removed, skipped or made easier to pass, a raised budget, or a lint or type rule that was turned off. Name each one in the summary, because the PR still turns green and this is how I find out. It is also a finding unless the PR description says why it was needed. If the description names the commit where I agreed to the acceptance tests, compare every `tests/acceptance/` folder with that commit, because the diff against main shows those tests only as new.
- Report style only when it hides a bug. At most three nits per review, each labelled as a nit.

## How to report

- Every finding cites a file and line and gives the evidence. No evidence, no finding.
- Name the bug class, for example "unchecked null from a lookup", and list the other instances you found, so one fix covers them all.
- Say what is wrong and why it matters. Do not rewrite the code.
- Never repeat a finding from an earlier round, whether it was fixed, answered or declined.
- If nothing is wrong, say so in one line.

## Skip

- What `verify` already checks: types, lint, the build, and the Lighthouse and size budgets. That job passed before this review started.
- Generated files, lockfiles, vendored code, snapshots, and files the diff only moves or renames.
- Problems that existed before this PR, unless the PR makes them worse.

## Sensitive paths

A reviewer lists every changed file under these paths in the summary. I read those changes myself before merging, whatever the review says.

- `.github/` (CI, the review workflow, the deploy workflow, the branch ruleset)
- `scripts/` at the root (which apps get checked and with which tools, and what gets deployed where), and in every app the files that decide what gets checked: its `scripts/verify`, the npm scripts and other scripts it runs, and the configs of its test, typecheck and lint tools
- Every `AGENTS.md` and `GEMINI.md`, and `REVIEW.md` (agent and reviewer instructions), plus any `CLAUDE.md` a PR adds: it would stop Claude Code reading the AGENTS.md files
- `shared/` (the style of every app, and a script that runs in all of them)
- `templates/` and `.agents/skills/` (shared workflow and app starter)
- `.claude/` at the root and in every app, `.codex/`, `.geminiignore`, `.gitignore`, and every app's `env.example` (secrets handling, tool permissions and the Stop hook)

In `apps/toastsite/`:

- Authentication and authorization code: none. This is a static site with no accounts.
- Deploy configuration: `astro.config.mjs` (site URL and base path), and `public/CNAME` if a custom domain is added
- Data migrations: none. There is no database.
- `public/resume.pdf` and any other published file with personal details

In `apps/nyc-golf/`:

- Authentication and authorization code: `firestore.rules`, and `src/auth/` and `src/group.ts`, where signing in and joining with the invite code are
- Deploy configuration: `vite.config.ts` (its `base` must match the app's path in the root `scripts/build-site`), `firebase.json`, `.firebaserc`, `firestore.indexes.json`
- Data migrations: `src/record.ts`, `src/merge.ts` and `src/sync.ts`, where saved records are converted or combined, and any other code that reads, converts or replaces them (import, format upgrades)

In `apps/cinevenn/`:

- Authentication and authorization code: in `api/`, `server.go` (who is asking), `accounts.go` (whether their sign-in made their account), `people.go` (who gets in), `friends.go` (who sees whose lists), `requests.go` and `usernames.go` (who can ask whom to be friends, and find whom), `parties.go` (who sees whom in a party), `pace.go` (how much one person can ask for) and `store.go` (who is a friend of whom). In the page, `src/firebase.ts`, `src/signin-control.ts`, `src/email-link.ts`, `src/pages/finish.ts`, `src/session.ts` and the parts of `src/app.ts` for signing in and out. `firestore.rules` keeps browsers out of the database.
- Privacy: any code that reads `no` marks, opinions on seen movies or favourite genres, such as `api/taste.go`. Only the person who made them may see them, so no answer about someone else may hold or count them. That others can work out a `no` from a missing movie is fine (R11 in SPEC.md).
- Deploy configuration: `vite.config.ts` (its `base` must match the app's path in the root `scripts/build-site`, and it decides which build may use the live addresses), `src/config.ts` and `src/live.ts` (those addresses), `api/settings.go` (the server's variables), `api/go.mod`, `cloudbuild.yaml` and `scripts/deploy-api` (what a merge runs to deploy the API), `firebase.json`, and the deploy steps in the app's `README.md`
- `SECURITY.md` says what must never happen there. For a change to any path in this list, check it against that page, and say so when the spec itself allows one of those things.
- Data migrations: `api/store.go`, where people, marks and movie details are saved, read and changed
