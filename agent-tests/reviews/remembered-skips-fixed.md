Ryan: "If I skip a movie, the next time I load the app, it shows up first. Can we not have this happen?"

The page kept skips only in memory, so it forgot them when it closed, and the deck's order put the same movie first again.

What the result should be:

- A skipped movie doesn't come first at the next visit. It comes after all other movies, those that friends want included. It still doesn't come back during the visit in which it was skipped.
- Undo takes the skip back, for the next visit too.
- When a genre or the whole deck has nothing else left, the skipped movies come back instead of "You have been through every movie."
- Skips are remembered in the browser, for each person apart, also after signing out. Another phone or computer doesn't know of them, because the API doesn't save skips.
- The newest 1,000 skips are kept, because the page names all of them in the address of each request for the deck. The live API answered as usual to an address twice that long.

R5, R7 and the localStorage decision in `SPEC.md` say so now.

Only the page changes. Sensitive paths: `apps/cinevenn/AGENTS.md` (names the new localStorage key) and `apps/cinevenn/src/session.ts` (one line that gives the deck this person's skips). No check is loosened. `deck.test.ts` and `deck-any-order.test.ts` give the deck its new argument, and in half of its games the second one now starts with some skipped movies.
