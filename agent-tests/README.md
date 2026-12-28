# Agent tests

For me, and for an agent I ask to run them. They measure two things with real Claude sessions:

- **tasks**: do the agent instructions (every `AGENTS.md` and `GEMINI.md`, `HARNESS.md`, `.claude/rules/` and the skills) make a session do what I want? Eight small changes, each with a trap that the code alone doesn't show. Every task runs with the instructions and without any.
- **reviews**: does the pull request reviewer find real bugs, and does it raise false alarms? It runs again on eight old changes whose bugs were found later, and on five in which nothing was found.

## When to run

- tasks: before a pull request that shortens or rewrites an `AGENTS.md`, and when I switch to a new model.
- reviews: before a pull request that changes `REVIEW.md`, or the prompt or the model of the reviewer in `ci.yml`.

They are not part of `verify` or `ci`: they take a while, count against my Claude usage, and never give quite the same answer twice.

## How to run

It needs Claude Code, signed in, a full clone, Go, and `npm ci` done in `apps/nyc-golf` and `apps/cinevenn`.

```sh
agent-tests/run tasks                             # with the instructions of HEAD, and with none
agent-tests/run tasks --with HEAD,main            # a change of the instructions against main
agent-tests/run reviews --with HEAD,main          # a change of REVIEW.md or ci.yml against main
agent-tests/run reviews --model claude-opus-5-6   # another model as the reviewer
agent-tests/run --help
```

`--with` takes instructions from commits, so commit a change before you test it. The sessions, results and `report.md` go to `~/.cache/agent-tests/`. They share my usage limits with all my other Claude work, so no new session starts once 85% of a limit is used (`--up-to` changes that). The same command goes on later where it stopped.

## Reading the result

- Three runs of a task say little about a small difference. Look for checks that pass in nearly all runs of one column and in few of the other. When both columns are the same, the task doesn't tell them apart.
- A failed check can be the check's fault. Read the run's `result.json` before you change an instruction because of it.
- "Other problems" of the reviews are not all false alarms: some are true. Somebody has to read them.
- A second Claude decides which known bugs a review reported and answers the checks that need reading, so spot-check its quotes.

## What keeps it honest

- Every session starts in a copy of the repo without history and without these tests, in a folder whose name says nothing. For a review the copy ends at the commit under review. A run that looked at the real repo doesn't count.
- A session gets no login but Claude's, and a stand-in for `gh`, so it can't push, deploy or open a real pull request.
- The copy has no permission rules, like the threads of a Claude Code Project, and its main is one commit behind.
- The reviewer's prompt, tools and limits come from the `ci.yml` of the commit you name, not from a copy.
- The bug `unverified-address` was used to improve `REVIEW.md` on 2026-12-28, so it can't show whether `REVIEW.md` works on new bugs. The others can, until someone tunes for them.

## Adding a case

- A bug that got past the reviewer: add its change to `CASES` in `reviews.mjs`, with the commits before and after the change and what was wrong, and the pull request's text to `reviews/`, without what was only learned later. Only bugs that are fixed on the live app: this repo is public.
- A rule that an agent broke: add a task to `TASKS` in `tasks.mjs` that leads into the same mistake without naming the rule, and write its checks before the first run.

[RESULTS.md](RESULTS.md) has what came out so far.
