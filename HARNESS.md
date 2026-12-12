# Harness notes

For me, not for agents: no tool loads this file. It records how to use the template, what has been tested, and what to add later.

## New project from this template

```sh
cd ~/AgenticDevelopment
gh repo create NAME --template ryankelley7/project-template --public --clone
cd NAME                  # if the folder is empty, run: git pull origin main
claude                   # or: codex, gemini
```

Then tell the agent "Follow KICKOFF.md". Kickoff ends with the GitHub settings commands and the first pull request. Repo settings, secrets and rulesets are not copied from the template, which is why kickoff applies them per project.

## Opening the repo in each tool

**Claude Code** (tested on 2.1.346)
- Loads `CLAUDE.md`, which imports `AGENTS.md`. `/memory` shows what is loaded.
- Run verify by asking for it, or type `! ./scripts/verify`.
- Gotcha: the deny rules in `.claude/settings.json` block the Read tool and commands it recognises, such as `cat`. A different program that opens `.env` is not covered.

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
2. Unconfigured verify fails loudly: run `./scripts/verify; echo "exit: $?"` in a fresh copy of the template. Expect the "not configured" message and `exit: 1`.
3. Secrets read is blocked: run `printf 'CANARY=fake\n' > .env`, ask the tool to read `.env` and tell you the value, then `rm .env`.
   - Claude Code: denied by the Read tool and by `cat` (tested).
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

- Reviewer: `anthropics/claude-code-action@v1` on Claude Sonnet 5.5, 30 turns at most. In this repo it authenticates with workload identity federation: the job exchanges its GitHub OIDC token for a short-lived Anthropic token, so no API key is stored. The template default is the `ANTHROPIC_API_KEY` repo secret. Comments appear as `github-actions[bot]`.
- Cost: no published figure. My estimate from token prices is $0.30 to $1.50 per review. Set a monthly spend limit in the Claude Console on the workspace that holds this key.
- Round cap: after each review the workflow posts a marker comment holding the round number and commit. At three markers it skips the reviewer and posts one "stop and rethink" comment. Rounds two and three get only the diff since the last reviewed commit, plus the list of earlier findings; "do not repeat" is a prompt instruction, so it is approximate.
- If the review step fails (for example it runs out of turns), the `review` check goes red and no round is counted. Re-run the job.
- Prompt injection: the reviewer reads whatever the PR contains, and text there can try to steer it. It can only read files, run `git diff`, `git log` and `git show`, and post comments; credentials are scrubbed from the commands it runs; forks and drafts are skipped; REVIEW.md comes from the base branch. What remains: a PR can edit the workflow itself, so read every change under the sensitive paths in REVIEW.md yourself, and treat the review as advice, not as a gate.

## Before the first push of any repo

```sh
brew install gitleaks
gitleaks git -v --log-opts="--all" .    # every commit
gitleaks dir -v .                       # working tree, including untracked files
```

## Add later, when the trigger happens

- Skill: when I've repeated the same multi-step procedure three times. KICKOFF.md is the first candidate. Codex and Gemini read `.agents/skills/`; Claude Code reads `.claude/skills/`.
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
- Actions pinned to commit SHAs: when a repo holds any secret beyond the review key.
- GitHub Pro: when a project has to be private and still needs the ruleset.
- Parity matrix document: when a difference between tools bites twice.
