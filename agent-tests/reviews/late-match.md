
CineVenn is worth using alone now, and friends are an option. This is the page's part of it. The API's part came first, in #36.

## What changes

- **Swiping alone:** whoever signs in chooses a name and a username, and swipes. No invite is needed (R2, R3).
- **Questions about taste** (R24): favourite genres and up to 12 well-known movies, once for someone new. They can be skipped, and changed later in My movies.
- **Already seen** (R26): the Seen button marks the movie and moves on at once, then asks 👍 Liked it, 😐 Neutral or 👎 Disliked it. The answer can be changed in My movies.
- **Picks that say why** (R25): a card can say "Because you liked Heat".
- **Friends by username** (R29): type a username and send a request. The other sees a number on Friends, and accepts it or turns it down. The invite link stays, for somebody who isn't on CineVenn yet.
- **Parties** (R27, R28, R30): one tap on Match or on a friend's page starts one and shows its link. Whoever opens it joins, and all swipe a deck that is picked for everyone in it. When everyone wants the same movie, all of them read "It's a match!" within about five seconds, and can go on swiping. A party ends after 24 hours, or sooner by hand.

Whoever starts or joins a party reads first that everyone in it can see which movies they want to watch, also people who aren't their friends.

## Spec

R2 to R12, R22 and R24 to R30 with their edge cases. `SPEC.md` came with #36. Here it changes in four small places: what is announced when somebody joins a party (R30), the address `#/taste/ID`, the names of two more controls, and what the page keeps in sessionStorage.

## Checks

`bash scripts/check.sh` on 87f4c80, in a clean copy, ends with exit code 0:

```
verify: all checks passed for cinevenn and the site build
```

For CineVenn that is the Go tests, 519 tests of the page, 44 on the emulators and 38 acceptance tests.

I used the pages on screens of 320, 390, 667 (sideways) and 1280 pixels, in both themes, with made-up movies. Real posters and real people in a party are still to be seen on the live site.


The first run of `verify` here failed on three tests, and 87f4c80 fixes what they showed. With the wider font of GitHub's computer, "It's a match!" covered the title of the next movie on small phones, so its buttons now stay in one row. One test about two parties with the same name went on too early, and now waits for the second one. The checks above ran with that wider font.

**Tests that changed:** no acceptance test, and no check was loosened. The page's own tests that said "You need an invite link" now expect the page that asks for a name, and those where somebody new went straight to the deck now go through the questions about taste. `tests/fake-api.ts` follows the API of #36.

The page's own script is 79.9 KB, just under the limit of 80,000 bytes in `tests/build.test.ts`. The next larger feature has to load a part of the page later, or that limit has to be talked about.

## Before the merge

- **Sensitive paths:** `apps/cinevenn/AGENTS.md` (one line on what the page keeps in the browser), `src/session.ts` (friends, requests and parties of whoever is signed in) and the part of `src/app.ts` that lets somebody in after signing in, which asks for no invite any more. Signing in itself is unchanged.
- **The API doesn't change**, so nothing but the page is published.
- Nothing has to be done by hand.


