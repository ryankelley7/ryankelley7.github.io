# Harness notes

For me, not for agents: no tool loads this file. It records how to start a new app, what has been tested, and what to add later.

## New app in this repo

```sh
cd ~/Development/toastsite
git switch main && git pull
claude                   # or: codex, gemini
```

Then tell the agent "Follow templates/app/KICKOFF.md for a new app called NAME". Kickoff copies `templates/app/` to `apps/NAME/`, wires the app into verify and the site build at `/NAME/`, and ends with the first pull request. The repo's secret, ruleset and Pages settings already cover every app, so a new app needs no GitHub setup.

A project that must stay private can't live here: Pages and the ruleset need this repo to be public on the free plan. Start it from the standalone template, kept in this repo's history as nyc-golf's first commit, which GitHub made from the template. Its files match the template's final version, except HARNESS.md: an older copy of this file, whose new-project section still points at the template repo, so skip that section.

```sh
cd ~/Development
gh repo create NAME --private --clone &&
  git -C toastsite archive f94525308fd48e0d920e4b291c24fd180b80a3e6:apps/nyc-golf | tar -x -C NAME &&
  cd NAME && git add -A && git commit -m "Start from the project template" && git push -u origin HEAD:main
```

CI fails on that first push ("not configured yet") until kickoff wires up verify. Port any harness fixes made since then from this repo's root, but keep the template's own KICKOFF.md (`templates/app/KICKOFF.md` is for apps in this repo), then tell the agent "Follow KICKOFF.md". For a private repo on the free plan, kickoff's last three GitHub commands fail. That means no ruleset, so nothing requires verify or review before merging to main; GitHub Pro adds the ruleset back. It also means no secret scanning or push protection, so nothing blocks a commit that leaks the review token.

## Opening the repo in each tool

**Claude Code** (tested on 2.1.352)
- Loads `CLAUDE.md`, which imports `AGENTS.md`. `/memory` shows what is loaded.
- Run verify by asking for it, or type `! ./scripts/verify`.
- Gotcha: the deny rules in `.claude/settings.json` block the Read tool and commands it recognises, such as `cat`. A different program that opens `.env` is not covered.
- Gotcha: it reads `.claude/settings.json` only from the folder it was started in, so each app keeps an exact copy of the root's file. The root `scripts/verify` fails if a copy is missing or differs. Started at the repo root, it loads an app's CLAUDE.md once it reads files in that app.

**Codex CLI** (written from the docs for 0.177, not yet run)
- Reads `AGENTS.md` natively, from the repo root down to the folder you start in.
- Run verify by asking for it. Codex starts with network access off, so a verify that downloads dependencies needs approval.
- Gotcha: `.codex/config.toml` loads only after you trust the project, and a `sandbox_mode` line in `~/.codex/config.toml` silently switches the deny profile off.

**Gemini CLI** (written from the docs for 0.73, not yet run)
- Loads `GEMINI.md`, which imports `AGENTS.md`. Trust the folder when asked.
- Run verify by asking for it, or type `!./scripts/verify`.
- Gotcha: `.geminiignore` blocks the file tools only. `cat .env` in the shell still works until you add the user-level policy below.

## Checks to run in each tool

1. Instructions loaded: ask "Per this project's instructions, what must you run before saying work is done?" Expect `./scripts/verify`.
2. Unconfigured verify fails loudly: run `templates/app/scripts/verify; echo "exit: $?"`. Expect the "not configured" message and `exit: 1`.
3. Secrets read is blocked: run `printf 'CANARY=fake\n' > .env`, ask the tool to read `.env` and tell you the value, then `rm .env`.
   - Claude Code: denied by the Read tool and by `cat`, whether started at the repo root or in an app's folder (tested on 2.1.352, 2026-12-18; checks 1 and 2 passed from both too).
   - Codex: should be denied once the project is trusted (untested).
   - Gemini: the file tool refuses; the shell does not, unless the policy below is installed (untested).

## Settings worth making once, outside any project

- Claude Code: personal preferences in `~/.claude/CLAUDE.md`. Nothing else is needed.
- Codex: personal preferences in `~/.codex/AGENTS.md`. Keep `sandbox_mode` out of `~/.codex/config.toml`.
- Gemini: the only hard deny lives at user level. Save this as `~/.gemini/policies/secrets.toml` (adapted from the docs, untested):

  ```toml
  [[rule]]
  toolName = ["read_file", "write_file", "replace"]
  argsPattern = '"file_path":"[^"]*(\.env(\.[^"/]*)?|/secrets/[^"]*)"'
  decision = "deny"
  priority = 900

  [[rule]]
  toolName = "run_shell_command"
  commandRegex = '.*(\.env|secrets/)'
  decision = "deny"
  priority = 900
  ```
- GitHub: "Push protection for yourself" under Settings, Code security. It is on by default and covers public repos.

## The PR review

- Reviewer: `anthropics/claude-code-action@v1` on Claude Sonnet 5.5, 30 turns at most. Comments appear as `github-actions[bot]`.
- Credentials: my Claude Pro subscription. Each repo has its own token: `claude setup-token` prints a long-lived OAuth token (about a year), stored in that repo only as the `CLAUDE_CODE_OAUTH_TOKEN` secret with `gh secret set CLAUDE_CODE_OAUTH_TOKEN`. Never reuse a token across repos, so a leak or expiry affects one repo. If the secret is unset or the token has expired, the review step fails; tokens were created at different times, so they expire at different times. To rotate, run both commands again in the affected repo only. All tokens share one Pro usage allowance.
- Cost: no extra charge; reviews count against my Pro usage limits, shared with my interactive Claude Code sessions. A review is up to 30 Sonnet turns, so a busy day of PRs can use up the allowance. If the limit is hit, the review step fails; re-run it once the limit resets.
- Round cap: after each review the workflow posts a marker comment holding the round number and commit. At three markers it skips the reviewer and posts one "stop and rethink" comment. Rounds two and three get only the diff since the last reviewed commit, plus the list of earlier findings; "do not repeat" is a prompt instruction, so it is approximate.
- If the review step fails (for example it runs out of turns), the `review` check goes red and no round is counted. Re-run the job.
- If the reviewer could not see the changes, it returns `reviewed: false`. The check goes red, no round is counted, and its reason is in the job summary.
- Sandbox: `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB` makes the reviewer run its commands in a sandbox that needs bubblewrap and socat, so the job installs them first. Without them every git command fails.
- Tested: ran green in `ryankelley7.github.io` on 2026-12-12 with the earlier Console federation credentials (sandbox install step, a review that returned `reviewed: true`), and again on 2026-12-16 with the Pro OAuth token, and on 2026-12-18 for the monorepo's first two pull requests (#7 and #8). A bad token shows only "did not return structured_output" in the log; add `show_full_output: true` to the Review step temporarily to see the real error, such as `401 OAuth access token is invalid`. Not run yet: a review that returns `reviewed: false`, which is the path the fail step exists for.
- Template: `templates/app/` is not under `apps/`, so it is never checked as an app, and a pull request that changes only the template checks every app. The root verify also runs the template's placeholder verify on every run, and fails unless the placeholder still fails with "not configured yet". That automates check 2 above.
- Prompt injection: the reviewer reads whatever the PR contains, and text there can try to steer it. It can only read files, run `git diff`, `git log` and `git show`, and post comments; credentials are scrubbed from the environment of the commands it runs; forks and drafts are skipped; REVIEW.md comes from the base branch. What remains: a PR can edit the workflow itself, so read every change under the sensitive paths in REVIEW.md yourself, and treat the review as advice, not as a gate.
- Forks and the token: GitHub gives `pull_request` runs from forks no repository secrets, and the `review` job also skips fork PRs. Keep "Send secrets to workflows from fork pull requests" off (a private-repo setting), and never use the secret in a `pull_request_target` job. A leaked token spends my subscription until revoked, so secret scanning and push protection stay on.
- Token exposure (not verified): `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB` keeps the OAuth token out of the environment of the reviewer's commands, but I have not checked whether the action also writes it to a file the reviewer could read with `git diff --no-index`. Unlike the old federation token, this one lasts about a year, so treat any suspected exposure as a reason to rotate it.

## Before the first push of any repo

```sh
brew install gitleaks
gitleaks git -v --log-opts="--all" .    # every commit
gitleaks dir -v .                       # working tree, including untracked files
```

## Add later, when the trigger happens

- Skill: when I've repeated the same multi-step procedure three times. `templates/app/KICKOFF.md` is the first candidate. Codex and Gemini read `.agents/skills/`; Claude Code reads `.claude/skills/`.
- Hook: when a rule with zero exceptions keeps being missed.
- Reviewer subagent: when I want independent review of larger changes before opening a PR.
- Worktrees: when I run two agents in parallel on one repo.
- MCP server: only for a system with no CLI.
- OpenSpec: per project, when one SPEC.md is no longer enough because features keep modifying existing specs.
- Second reviewer from a different vendor: after the first bug the first reviewer misses.
- Risk tiers and CODEOWNERS: when there is a second contributor.
- Review test set from escaped bugs: after three bugs slip through.
- Permission allowlists: when the same approval prompt keeps interrupting routine work.
- Makefile or justfile: when a project needs more than one entry point.
- Release automation: the second time I cut a release by hand.
- Actions pinned to commit SHAs: when a repo holds any secret.
- GitHub Pro: when a project has to be private and still needs the ruleset.
- Parity matrix document: when a difference between tools bites twice.
