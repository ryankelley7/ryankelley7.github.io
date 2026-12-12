# Kickoff

Run once at the start of a project created from the template. Tell your agent: "Follow KICKOFF.md." Agent: do the steps in order and stop wherever a step says to wait.

1. **Interview.** Ask me what I'm building, who uses it, where it runs, and the constraints: platforms, data, budget, deadlines, things to avoid. A few questions at a time.
2. **Stack.** Propose two or three stack options with tradeoffs and one recommendation. Wait for my choice.
3. **Project facts.** Write the chosen stack and its install, single-test, typecheck and lint commands into "Project facts" in AGENTS.md. Fill in README.md.
4. **Verify.** Create the smallest hello-world project with one passing test. Replace the placeholder block in `scripts/verify` with the test, typecheck and lint commands. Run `./scripts/verify` and show me it passing, then break the test and show me it failing.
5. **CI.** Replace the "Stack setup" comment in `.github/workflows/ci.yml` with the steps that install this stack's toolchain and dependencies. Change nothing else in that file.
6. **Ignore and deny rules.** Add stack-specific entries to `.gitignore`. If this stack keeps secrets anywhere besides `.env*` and `secrets/`, add those paths to `.claude/settings.json`, `.codex/config.toml` and `.geminiignore`. Fill in the placeholders under "Sensitive paths" in REVIEW.md.
7. **First spec.** Interview me about the first feature and fill in SPEC.md.
8. **GitHub settings.** Show me these commands and wait. I run them myself; do not run them for me.

   ```sh
   gh secret set ANTHROPIC_API_KEY     # paste the key when prompted
   gh repo edit --enable-secret-scanning --enable-secret-scanning-push-protection
   gh api -X PUT "repos/{owner}/{repo}/actions/permissions/fork-pr-contributor-approval" -f approval_policy=all_external_contributors
   gh api -X POST "repos/{owner}/{repo}/rulesets" --input .github/ruleset.json
   ```

   The last three need a public repo (or GitHub Pro for the ruleset). The ruleset makes `verify` and `review` required on main, blocks force pushes and deletion, and requires a PR with no approvals.
9. **Finish.** Delete KICKOFF.md, commit everything on a branch, push it, and open the first pull request. The template keeps its own copy of this file.
