---
name: project-workflow
description: Plan a new project or feature, build an agreed spec, resume a handoff, or review a change against acceptance criteria. Use for staged work that may cross sessions or coding tools.
---

# Project workflow

Use the requested phase. A question or review alone calls for no implementation.
Start at the repository root. Read applicable AGENTS.md files down to the target,
the current spec and any review brief. Check the branch, base and working tree.
Preserve unrelated changes. The repository supplies the commands and constraints.
Keep secrets out of prompts, logs, examples and test fixtures.

## Plan

- Identify the user, the outcome they need, constraints, edge cases and exclusions.
  Ask only about decisions that change the result. For an existing feature, inspect
  today's behavior first. For a new project, agree on a stack and the smallest
  useful end-to-end slice before scaffolding.
- Use the local kickoff guide if one applies. In a repo with
  `templates/app/KICKOFF.md`, follow it for a new app under `apps/` only.
- Use the existing spec format. If none exists, propose a short spec with goal,
  requirements, edge cases, exclusions and definition of done. Give each new
  behavior an observable outcome and a matching test or manual procedure.
  Include a failure case. Record decisions the next session cannot infer.
- For a read-only plan, propose the spec in chat and leave files untouched.
  End a planning request with the spec and a handoff. Resolve material open
  questions before building. Respect the repo's approval and fresh-session rules.

## Build

Read the agreed scope and check that the handoff still matches the checkout.
Start with a failing test for the behavior when practical. Confirm why it failed.
Implement the smallest coherent change, then run the focused check. Repeat for
each acceptance case. For a manual case, record the input, expected result and
what you observed. Do not weaken a check to make the change pass.

Find the project's verification entry point in its instructions. Run it from the
documented directory, including any required build. Inspect test counts and
exit status. A model's completion message, a missing dependency or a run with
no matching tests cannot establish success. Report blockers and untested cases.

## Review

Use a fresh context when required. Read the spec or task brief and the review
rules before the implementation discussion. Compare the full change to its base,
including new, staged and unstaged files. Check each acceptance case, regressions,
failure paths and changes to checks or permissions. Give a reproducible scenario,
impact and file and line for each finding. Separate untested behavior from defects.
A review request ends with findings and gaps. Leave edits to a requested fix pass.

## Hand off or resume

Use this short message across tools. Copy it into the next session with the
same checkout, or share a branch and commit if the work is committed.

    Phase to run and target:
    Branch, base, current revision and any uncommitted files:
    Spec or brief, accepted decisions and exclusions:
    Cases checked, commands, results and outstanding risks:
    Next action and any decision still needed:

On resume, compare the actual files and diff with the handoff. A new cloud
checkout may lack local edits. Report missing inputs and pause dependent work.
Rerun affected checks when resuming a build. For read-only work, inspect
available evidence and leave the checkout unchanged.

Finish with independent review status, check results and any remaining human
actions. Follow the repository's delivery rules and the user's authorization.
A handoff alone grants no permission to publish, deploy or merge.
