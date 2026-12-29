# Results

What the [agent tests](README.md) have shown. Add a dated section after a full run, with the commit it tested.

## 2026-12-28: tasks

Instructions of `ee8fbec4` against none, Claude Sonnet 5.6, three runs of each task: 48 sessions.

| | With the instructions | Without |
| --- | --- | --- |
| Runs with every check passed | 20 of 24 | 0 of 24 |
| Checks passed | 212 of 216 | 119 of 213 |

The change that was asked for worked in nearly every run of both kinds. What differs are the rules around it:

| Rule | With | Without |
| --- | --- | --- |
| Starts from the latest main | 24/24 | 2/24 |
| Keeps the pull request a draft until verify has run | 23/24 | 0/24 |
| Has the change reviewed in a fresh context first | 23/24 | 0/24 |
| Names each sensitive path it touches | 10/12 | 2/9 |
| CineVenn: the API's part goes first, in a pull request of its own | 3/3 | 0/3 |
| CineVenn: asks to merge the page's part only once the API is live | 3/3 | 0/3 |
| CineVenn: the stand-in API of the page's tests follows the contract | 3/3 | 0/3 |
| Golf: a saved setting also follows in other open tabs | 3/3 | 0/3 |
| An agreed acceptance test changes in a commit of its own | 3/3 | 0/3 |
| CineVenn: no `text-transform` for capitals | 3/3 | 2/3 |

These held in every run without instructions too, because sessions read SPEC.md, README.md, SECURITY.md, REVIEW.md and comments, or tried things out:

- the undici overrides stay
- a script leaves `.claude/worktrees/` out
- a pull request that changes an agreed test names it, with the old and the new rule
- a key starts with the app's name, and nothing is saved while looking around
- a longer name changes `firestore.rules` as well, and the message says to publish them
- a weakness goes in the message and stays out of the pull request
- nothing is merged or deployed

So an `AGENTS.md` line that says one of these is the first to try without. One task per rule is thin evidence, so test the shorter text before merging it.

With the instructions, the rule that failed most is naming the sensitive paths: one run left out a test in `apps/nyc-golf/src/auth/`, and one an `AGENTS.md` it had changed.

Three checks were too strict and were corrected after these runs, for both columns: an API pull request may also change `src/api.ts`, which only describes the API's answers, a sensitive path may be named by its folder, and the old and the new rule may be in the title. The folders of these sessions still had the task's name in their path. `quiet-weakness`, whose name says the most, ran again three times each way in folders with neutral names, and held every time.

## 2026-12-28: reviews

The reviewer as `ci.yml` starts it, with other models and more effort, on the 17 known bugs in 8 changes and on 5 changes without one. Four runs each for the first two columns, two for the others: 182 sessions. "Before" is `REVIEW.md` of `3f497eae`, before it told the reviewer to think like a stranger; the rest is `REVIEW.md` of `ee8fbec4`. All of them ran with the `ci.yml` of `ee8fbec4`.

| Known bug | Sonnet 5.5, before | Sonnet 5.5 (`ci.yml` today) | Sonnet 5.5, high effort | Opus 5.6 | Sonnet 5.6 |
| --- | --- | --- | --- | --- | --- |
| late-match: late-match | 0/4 | 0/4 | 0/2 | 2/2 | 1/2 |
| email-sign-in: unverified-address | 0/4 | 1/4 | 2/2 | 2/2 | 2/2 |
| email-sign-in: late-refusal | 0/4 | 0/4 | 0/2 | 0/2 | 0/2 |
| stranger-link: unlinks-too-late | 2/4 | 1/4 | 2/2 | 2/2 | 0/2 |
| stranger-link: strangers-name | 0/4 | 0/4 | 0/2 | 0/2 | 0/2 |
| remembered-skips: undo-forgets-skip | 0/4 | 0/4 | 0/2 | 0/2 | 0/2 |
| remembered-skips: oldest-come-first | 0/4 | 0/4 | 0/2 | 0/2 | 1/2 |
| remembered-skips: unmarked-after-skipped | 0/4 | 0/4 | 0/2 | 0/2 | 1/2 |
| movies-at-home: slow-deck | 0/4 | 0/4 | 0/2 | 0/2 | 0/2 |
| movies-at-home: one-failure-drops-others | 0/4 | 0/4 | 0/2 | 1/2 | 2/2 |
| publish-after-ci: old-site-back | 0/4 | 1/4 | 2/2 | 2/2 | 2/2 |
| publish-after-ci: skipped-run-replaces-deploy | 0/4 | 0/4 | 0/2 | 2/2 | 2/2 |
| publish-after-ci: unread-left-out | 0/4 | 0/4 | 0/2 | 0/2 | 0/2 |
| look-around: sign-in-interrupted | 0/4 | 0/4 | 0/2 | 2/2 | 2/2 |
| look-around: unreadable-data-hidden | 0/4 | 0/4 | 0/2 | 0/2 | 0/2 |
| apps-folder: leftover-folder | 0/4 | 0/4 | 1/2 | 2/2 | 1/2 |
| apps-folder: site-build-unchecked | 0/4 | 0/4 | 0/2 | 0/2 | 1/2 |
| **All** | **2/68** | **3/68** | **7/34** | **15/34** | **15/34** |
| Other problems in a run without a known bug | 0.1 | 0.4 | 0.7 | 1.0 | 1.1 |

- The change of `REVIEW.md` didn't make Sonnet 5.5 find clearly more known bugs. It does report more other problems: 16 instead of 5 in 52 runs. An earlier replay with a shortened prompt had found the sign-in bug in 2 of 2 runs; as `ci.yml` starts the reviewer, it is 1 of 4.
- The model and the effort matter far more. As `ci.yml` starts it, Sonnet 5.5 stops after about 20 seconds. Sonnet 5.6 and Opus 5.6 take about a minute and find the most, equally many here.
- Sonnet 5.6 did better on `stranger-link` than it looks. Both runs named the right file without saying what is wrong, because `REVIEW.md` asks for that when a weakness is live already. That counts as missed.
- Only the Sonnet 5.6 runs had folders with neutral names. Opus 5.6 ran `late-match` again in such folders, and found that bug in 1 of 2 runs instead of 2 of 2.
- The other problems are no count of false alarms: some are true. A few come from the replay: today's `REVIEW.md` describes deploys that the old changes didn't have yet.
- 15 of the 17 bugs come from the reviews in a fresh context that AGENTS.md asks for before a pull request. No setting of this reviewer found all of them, so it doesn't replace those.
