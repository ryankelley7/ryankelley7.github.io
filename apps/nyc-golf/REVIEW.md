# Review brief

For any reviewer of a pull request in this repo, human or AI.

## What to look for

- Correctness first: behaviour that contradicts SPEC.md, wrong results, unhandled edge cases, broken error paths, data loss.
- Security second: secrets in code or logs, injection, missing authorization checks, unsafe handling of untrusted input.
- Report style only when it hides a bug. At most three nits per review, each labelled as a nit.

## How to report

- Every finding cites a file and line and gives the evidence. No evidence, no finding.
- Name the bug class, for example "unchecked null from a lookup", and list the other instances you found, so one fix covers them all.
- Say what is wrong and why it matters. Do not rewrite the code.
- Never repeat a finding from an earlier round, whether it was fixed, answered or declined.
- If nothing is wrong, say so in one line.

## Skip

- Generated files, lockfiles, vendored code, snapshots, and files the diff only moves or renames.
- Problems that existed before this PR, unless the PR makes them worse.

## Sensitive paths

A reviewer lists every changed file under these paths in the summary. I read those changes myself before merging, whatever the review says.

- `.github/` (CI, the review workflow, the branch ruleset)
- `scripts/verify`, and the configs it points each tool at: `tsconfig.json`, `tsconfig.node.json`, `eslint.config.js`, `vite.config.ts`
- `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `REVIEW.md` (agent and reviewer instructions)
- `.claude/`, `.codex/`, `.geminiignore`, `.gitignore`, `env.example` (secrets handling and tool permissions)
- Authentication and authorization code: `firestore.rules`, and `src/auth/`, where sign-in and invite-code code goes
- Deploy configuration: `firebase.json`, `.firebaserc`, `firestore.indexes.json`
- Data migrations: `src/record.ts`, and any other code that reads, converts or replaces saved records (import, format upgrades, the later move to Firestore)
