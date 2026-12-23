# Spec: _feature name_

## Goal

_Who needs to do what, and why? Describe the smallest useful outcome._

## Requirements

- **R1** — _Given a starting state, when the user acts, what should they see?_

_Record decisions needed to build this feature, including data ownership,
persistence and device constraints where relevant. Keep existing requirements
when adding a feature._

## Edge cases

- **E1** — _Describe an empty, invalid or failed state, how the user recovers
  and what happens to existing data._

## Out of scope

- _What might someone reasonably expect that this release leaves out?_

## Definition of done

_Give each new requirement and edge case a named test or a repeatable manual
check with an expected result. Replace the examples below._

| Case | Evidence required |
| --- | --- |
| R1 | _Test name or steps and expected outcome_ |
| E1 | _Failure test or recovery steps and expected outcome_ |

- [ ] Every requirement has a test or a stated manual check.
- [ ] The built page and assets load under the app's base path.
- [ ] `./scripts/verify` passes at the repo root and its output is shown.
- [ ] The diff has been reviewed against this spec in a fresh context.
