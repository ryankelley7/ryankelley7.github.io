---
name: project-goals
description: How success is measured for this repo and each part of it. Use when planning or ranking work, when judging if a change helped, or when a change could make a number worse.
---

# Project goals

Say which goal a change serves, its number before and after, and what happened to its guard. A change that helps a goal and hurts its guard isn't a success: show Ryan the trade. "Proposed" means that Ryan hasn't agreed to the target yet, so don't treat it as settled.

These guide judgment and give no permission. Reading live data, spending money or changing a check still needs Ryan's OK.

| Part | Goal | How to measure | Must not get worse |
| --- | --- | --- | --- |
| **Whole repo** | No merge leaves the live site broken | `deploy` and `smoke` on the merge commit, then step 4 of the [verify skill](https://github.com/ryankelley7/ryankelley7.github.io/blob/main/.claude/skills/verify/SKILL.md) | No check is loosened without being named in the pull request ([REVIEW.md](https://github.com/ryankelley7/ryankelley7.github.io/blob/main/REVIEW.md)) |
| **Home page** | Lighthouse on mobile: performance at least 95, the other three 100 | `npm run budgets` in `apps/toastsite`, which `verify` runs ([spec](https://github.com/ryankelley7/ryankelley7.github.io/blob/main/apps/toastsite/SPEC.md)) | At most 100 KB, and no third-party requests |
| **NYC Golf** (Ryan chose all three, 2027-01-02) | 1. Ryan's played count out of 50 goes up each season.<br>2. Ryan and friends log more rounds than in the same month a year ago, or than last month until there is a year of records (comparison proposed).<br>3. Where to play, the drive and the cost are found in under a minute on a phone | 1. The scoreboard.<br>2. Rounds dated in that month, in Ryan's record and the friends' records that the app shows Ryan.<br>3. Time someone on a phone, from opening the app to naming all three | No saved round is lost: the record, sync and emulator tests pass. The records have no backup |
| **CineVenn** (Ryan chose all three, 2027-01-02) | 1. A higher share of marks are "Want".<br>2. More friend groups have at least one match.<br>3. More people still mark movies a week after joining | Compare the two weeks before and after a change (proposed). Ryan runs the counts, totals only.<br>1. Want ÷ all marks. A movie later marked Seen no longer counts ([R4](https://github.com/ryankelley7/ryankelley7.github.io/blob/main/apps/cinevenn/SPEC.md)).<br>2. Friends: from saved marks. Parties: not measurable yet, they are deleted when over and need a counter.<br>3. Join and mark dates, a rough count. Count only people who joined at least 14 days ago, and whether they marked a movie on days 7 to 13. Give the count and the share | Nobody sees another person's "no" marks or opinions ([SECURITY.md](https://github.com/ryankelley7/ryankelley7.github.io/blob/main/apps/cinevenn/SECURITY.md)), and the first script stays under 80,000 bytes (`tests/build.test.ts`) |
| **PR reviewer** | Catches known bugs in more than 44% of tries, which was 15 of 34 (proposed) | `agent-tests/run reviews`, after asking Ryan ([results](https://github.com/ryankelley7/ryankelley7.github.io/blob/main/agent-tests/RESULTS.md)) | At most 1.1 other problems per run on changes without a known bug |
| **Agent instructions** | At least 20 of 24 test runs pass every check (proposed) | `agent-tests/run tasks`, after asking Ryan | The `AGENTS.md` files get no longer without a reason |
| **Escaped bugs** | Every one gets a check that fails on the old code and passes on the fix (proposed) | The pull request shows both runs, as in [#60](https://github.com/ryankelley7/ryankelley7.github.io/pull/60) | No test is skipped or weakened to make room |

## Using a number

- Measure the same way before and after, and give the sample size. Three runs say little about a small difference.
- A goal judges a result. Before there is one, a guess about the number is no reason to pick an option: use `/design-principles`.
- Where a part has three measures, report all three. If a change helps one and hurts another, show Ryan the trade.
- If a goal can't be measured yet, say so, and propose the smallest way to measure it. Don't swap in a number that is easier to get.
- When a target is met for a month, or a guard stops a change worth having, ask Ryan whether to move it.
