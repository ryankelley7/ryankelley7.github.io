# AGENTS.md

Rules for the whole repo. Each app under `apps/` has its own AGENTS.md with its commands and gotchas: read it before working on that app, and run the app's commands from its folder.

## Shared by every app

- `shared/` is the style every app starts from: colours for a light and a dark theme, type, the header with the light and dark switch, and buttons, chips, fields, cards and notices. Use it by default, and add a colour or control to an app only when `shared/` has none that fits. An app has a look of its own only when I ask for one: NYC Public Golf looks like golf and CineVenn like a classic movie theater, and the home page keeps the shared look. Such an app keeps the shared parts and sets their colours and title font itself. `shared/README.md` says how. A change in `shared/` changes every app.
- Every app uses the Node version in the root `.nvmrc`. If `node -v` shows something older, run `nvm use` before any npm command, or `bash scripts/cloud-setup.sh` in a cloud session, which doesn't come with that version.
- Each app's `.claude/settings.json` repeats the `permissions` of the root's, because Claude Code reads the file only from the folder it was started in. Its own rules stop you from editing the root's file, so show me the change instead, for the root and for every app: verify fails if they differ. The Stop hook is only in the root's file, because it acts only in cloud sessions, which start at the root.
- A tool that scans from the repo root must skip `.claude/worktrees/`, where Claude Code keeps full copies of the repo.
- `scripts/build-site` is the only place that says which path serves each app. The app's own base path must match it.
- Every app is served from the same origin, `https://ryankelley7.github.io`, so they all share its localStorage, sessionStorage, IndexedDB and cookies. Start every key an app stores with the app's folder name, and build every asset URL from the app's base path. The one exception is `shared-theme`, the light or dark choice, which only `shared/theme.js` reads and writes.
- `templates/app/` is the starting point for a new app: follow its KICKOFF.md. It is not an app, so the site build skips it. Verify checks that its placeholder `scripts/verify` still fails, and tests the starter with `scripts/test-templates`.

## How work gets specified

Use `templates/project-workflow/SKILL.md` for the handoff between planning, building and review. Both tools use the same file, so the next session can pick up the work from the spec and branch.

Steps 1 to 3 are for a change in what people see or can do, or in how this repo works. A small fix with one clear outcome, such as a typo or a bug that breaks the spec, skips them: build it, say in the pull request description what the result should be, and do step 4 against that. Ask me first only if you aren't sure what the result should be.

1. Interview me about the change until the goal, edge cases and out-of-scope items are clear.
2. Write or update the SPEC.md of the app the change is for, keeping its headings. Fold the change into the existing text, and ask me before removing any of it. A change outside `apps/` has no SPEC.md: put its goal and edge cases in the pull request description.
3. Build in a fresh session that starts by reading that spec.
4. Review the diff against the spec for correctness gaps. Skip style.

## Definition of done

Run `./scripts/verify` from the repo root and show its output before saying work is done. In a cloud session run `bash scripts/check.sh` instead: it installs the Node and Java that verify needs and a cloud machine lacks, then runs verify. If it fails, or you could not run it, say so and do not describe the work as finished.

Acceptance tests for a task I hand over go in `apps/NAME/tests/acceptance/`, where verify runs them. A project thread writes them, because a deny rule blocks that folder everywhere else. They fail until the task is built, so they can't be merged first: they go on one branch with the spec, as a draft pull request for me to review. Once I agree, name that commit in the pull request description, and build on that branch or on one that starts from it. From then on the tests say what done means, so never change them to get a pass: if one is wrong, say which and why. If I ask for something that contradicts one, change only that test, in a commit of its own, and name the old and the new rule in the pull request description.

An app's test, typecheck and lint commands are named only inside that app: in its `scripts/verify`, its npm scripts and its AGENTS.md. CI, hooks, the root scripts and the root docs call `./scripts/verify` or `scripts/check.sh` instead, so they stay right when an app changes its commands.

## Working rules

- Work on a branch and open a pull request. Never push to main, and never force push.
- Start new work from the latest main: run `git fetch origin main`, then branch from `origin/main`. To go on with a branch that isn't merged yet, such as one with an agreed spec, merge `origin/main` into it instead. The copy on my computer can be days old, and so can this file, so read it again if it changed.
- Before opening a PR, run verify, then review the diff against the spec in a fresh context: a new session or a subagent that has not seen the implementation discussion.
- CI reviews each PR at most three times. After the third round, stop patching findings one at a time and rethink the approach with me. A commit after that round can't be merged from the same PR. On a PR that isn't a draft every push uses a round, so keep it a draft until the work is finished.
- When a review names a bug class, fix every instance of it, not only the line it cites.
- Read the sensitive paths list in REVIEW.md. If your change touches one, say so in the PR description so I can read that part myself.
- Never read `.env`, `.env.*`, `*.pem` or `*.key` files, anything under `secrets/` or service-account key files, in any folder, or the Firebase CLI login at `~/.config/configstore/firebase-tools.json`. Each app documents its variable names in its own `env.example`.
- Never deploy, publish a package or create a release unless I ask for it in the current session.
- Never merge without my OK, because a merge goes live by itself: the site once `ci` passes on main, and CineVenn's API once the site is published. Ask for it once `verify` and `review` have passed on the last commit and every finding is fixed or answered. Mark the PR ready first and wait for that review: a draft isn't reviewed, and can't be merged.
- When you ask, name the sensitive paths the PR touches, the files that no review round read, every check it loosens, and what I have to do before the merge, such as a manual check in the spec or deploying changed `firestore.rules`.
- After a merge, test what it changed yourself as soon as it is live, and tell me the result. The work isn't done before that. Step 4 of `.claude/skills/verify/SKILL.md` says how. Only ask me to test what you can't test, and say why you can't.
- Never throw away uncommitted changes or delete live data, because neither can be undone. To get changes out of the way use `git stash`, and to unstage a file use `git reset FILE`.
- Ask me before you delete anything on GitHub or change its settings, unless I asked for exactly that in the current session.
- In Claude Code, `.claude/settings.json` blocks the usual commands for what is forbidden here. If a rule blocks you, tell me what you wanted to do instead of finding another way. The commands on its `ask` list, such as `gh pr merge`, ask me by themselves: write what I need to know first, then run the command, and I answer there. These rules load only in a session that was started at the root of this repo or in an app's folder. In any other session (a project thread, one started in the folder above, one with several repos), for any other command that merges, deletes on GitHub or changes its branch rules, or if you aren't sure, nothing stops you: ask me in a message and wait for my answer.
- In a cloud session, commit and push before you ask me something. I may answer hours later, and by then the machine can be gone with everything you hadn't pushed.
