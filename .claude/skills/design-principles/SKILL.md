---
name: design-principles
description: Ryan's principles for choosing between two reasonable options in this repo. Use when a spec, design, plan or review leaves a real choice open, before recommending one or asking Ryan.
---

# Design principles

Name the principle that settles your choice and say what it costs. An explicit request from Ryan, a SPEC.md and AGENTS.md all win over this page. If two principles disagree, the lower number wins. If a principle fits only by stretching it, say "none fits" and ask.

These guide judgment and give no permission. Hard limits stay in CI and the permission rules. Ask Ryan before every merge and before anything that can't be undone.

1. **Open the door, and hold back only for harm.**
   - Choice: keep something limited until it is perfect, or open it and fix small flaws next.
   - Open it. Wait only if someone could lose data, see what isn't theirs, get into another account or run up the bill, because a small flaw costs less than people kept out. Weak spots go to Ryan, never into the public repo.
   - Confirmed by: CineVenn let anyone join after two days, but only once its limits also counted database reads ([#36](https://github.com/ryankelley7/ryankelley7.github.io/pull/36)).
2. **Protect what people said, not every guess about it.**
   - Choice: make something about a person impossible to infer, or keep their record private and accept inference.
   - Keep the record private and say plainly what others can work out, because hiding every clue makes the app worse for everyone. This is about people's lists, not about security.
   - Confirmed by: friends may work out that you turned a movie down, but never see that list ([R11](https://github.com/ryankelley7/ryankelley7.github.io/blob/main/apps/cinevenn/SPEC.md)).
3. **Show fewer, better things.**
   - Choice: offer everything with filters and explanations, or a short list that people can use now.
   - Cut it to the short list, even if the rest is built and works, because choosing is the job people want done for them.
   - Confirmed by: 205 golf courses became the best 50 ([#29](https://github.com/ryankelley7/ryankelley7.github.io/pull/29)), and the deck shows only movies that are out at home ([#32](https://github.com/ryankelley7/ryankelley7.github.io/pull/32)).
4. **Make the moment clear, even if it costs a step or breaks a style rule.**
   - Choice: keep a flow that is fast or consistent but can be misread, or change it.
   - Change it, and explain in words only what can't be changed, because people judge what they see.
   - Confirmed by: the next movie waits until "How was it?" is answered ([#47](https://github.com/ryankelley7/ryankelley7.github.io/pull/47)), and the second Google sign-in went away ([#56](https://github.com/ryankelley7/ryankelley7.github.io/pull/56)).
5. **Measure before you trust a change to how agents work.**
   - Choice: act on a convincing argument, or pay for a test first.
   - Test first, and pay more when the result is clearly better, because these changes affect all later work and their failures are quiet.
   - Confirmed by: instructions were cut only after a before and after run ([#46](https://github.com/ryankelley7/ryankelley7.github.io/pull/46)).
6. **Let routine work run, and save Ryan's attention for the decision.**
   - Choice: have Ryan do or approve each step, or automate the steps and report.
   - Automate what can be checked and undone, and report it where Ryan will see it. Ask once, at the merge, unless AGENTS.md says to ask sooner, because frequent approvals stop being read.
   - Confirmed by: no CI check waits for an approval, by Ryan's choice ([#19](https://github.com/ryankelley7/ryankelley7.github.io/pull/19)).
7. **Put off bigger machinery until something needs it.**
   - Choice: build hosting, data or tooling for the likely future, or for today with a written trigger.
   - Build for today, because most "later" needs change before they arrive. This is about machinery: it is no reason to keep people out or to leave a confusing screen.
   - Confirmed by: the move to Vercel was put off, and the golf map started with one starting point ([golf spec](https://github.com/ryankelley7/ryankelley7.github.io/blob/main/apps/nyc-golf/SPEC.md)).
