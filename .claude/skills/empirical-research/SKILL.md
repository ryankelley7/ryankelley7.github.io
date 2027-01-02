---
name: empirical-research
description: Check a new idea, tool, prompt or request against the principles and goals of this repo with a small timed test. Use when Ryan shares something to consider, or when a choice depends on a claim nobody has tested here.
---

# Empirical research

End with one of three verdicts: **adopt**, **reject** or **not enough evidence**. Research changes nothing by itself: no merge, deploy, purchase, live data or outside message. Hard limits stay in CI and the permission rules. Ask Ryan before anything that can't be undone.

## 1. Frame it (5 minutes)

- Write the idea as a choice between two options. One of them is what we do today.
- Look for an earlier answer in the specs, the pull requests and `agent-tests/RESULTS.md`. If Ryan has decided it, say so and stop, unless something has changed.
- Name the principle from `/design-principles` and the goal from `/project-goals` that it touches. If it breaks a principle, say that first. If it serves no goal, reject it without a test.

## 2. Write this down before testing

```
Question:
Today's number, and how it was measured:
Adopt if:
Reject if:
Must not get worse:
Time limit:                (60 minutes unless Ryan says otherwise)
Usage limit:               (start nothing new above 85% of a limit, and ask Ryan before `agent-tests/run`)
```

"Adopt if" and "Reject if" are results that could really happen. If no result would change our mind, don't test. Changing these lines after seeing a result starts a new test.

## 3. Run the cheapest test that can tell

- Try one run first, to see that the test works.
- Compare with what we do today. For a prompt or a skill, add a third version: the same idea in one or two sentences.
- Test in the real set-up, on cases the idea wasn't tuned on. A shortened replay once found a known bug in 2 of 2 runs, and the real workflow in 1 of 4 ([RESULTS.md](https://github.com/ryankelley7/ryankelley7.github.io/blob/main/agent-tests/RESULTS.md)).
- Work in a copy, with made-up data.
- Stop at the limit, even without an answer.

## 4. Report

- **Verdict**, in the first line, and the numbers with their sample size.
- **What was written down before**, and any miss or surprise.
- **Evidence**: what we tested, what others only claim, and what is our guess.
- **Adopt**: the smallest change to make, and how to undo it. Building it is a separate task that Ryan starts.
- **Reject**: the reason, and what would reopen it.
- **Not enough evidence**: the next test, what it costs, and what we do until then. That is what we do today.
