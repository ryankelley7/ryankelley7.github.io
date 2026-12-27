# CineVenn threat model

Read this before you change or review who can sign in, who sees whose lists, what a request costs, or how the API is deployed. SPEC.md says what the app does. This page says what must never happen, what prevents it, and which risks are left. It describes the app once anyone can join (R2 in SPEC.md) and the page has parties (R27).

## What is worth protecting

- What people turned down (`no`) and what they thought of a movie. Only they may know.
- What people want to watch and have seen, their names, and who their friends are.
- Their accounts. The API uses only the Firebase id. Firebase keeps the email address, and no answer of the API holds one.
- The bill, the TMDB token, and the app being up at all.

## Who could do harm

- **A stranger with an account.** Joining takes any verified email address, so one person can have many accounts and call the API without the page.
- **A friend, or somebody in the same party.** They may see some things and be curious about the rest.
- **Someone who was removed as a friend**, and still has an old link.
- **Someone who knows a person's email address** and tries to get their account before them.
- **Code on another page of `ryankelley7.github.io`.** All apps there share one origin, so a script injected into one can read the sign-in that another keeps in the browser.

## What must never happen

| Never | What prevents it |
| --- | --- |
| Someone acts as another person | `whoIs` in `api/server.go` checks the ID token on every route and refuses an address that isn't verified. An account made with a password for someone else's address opens nothing (E20), apart from the second named under the risks below |
| A stranger reads someone's lists | `friendsWith` in `api/store.go` needs each to be on the other's list. A party's routes need membership (`partyIn`). Both answer as if the other didn't exist |
| A browser reads the database | `firestore.rules` refuses everything. Besides the API's service account, only whoever runs the Google Cloud project or can merge to main gets in |
| An answer holds someone else's `no`, opinion or genres | `getFriend` sends only `want` and `seen`. Movies are left out without a reason, though gap 3 shows what that still tells. Opinions and genres shape only the order of a party's deck (R28) |
| A link can be guessed | Every link has a random code from `rand.Text()`. A party's link ends with the party |
| A name or title runs as code | Text goes into the page only through `el` in `src/dom.ts` |
| The TMDB token leaves the server | It comes from Secret Manager and goes only into a header, never into an address, an answer or a log |
| Test tools open the live app | `readSettings` refuses the emulators, whose tokens anyone can write, unless the project's name starts with `demo-` |

## Open gaps

1. **A few accounts can run up the Firestore bill.** The limit in `api/pace.go` counts requests, not what they read. Ten accounts with 10,000 different `want` marks each, in one party, make every opening of its page read about 80,000 saved movies, and that counts as 1. At $0.03 for 100,000 reads this is about 2.4 cents each time. The cap on Cloud Run doesn't count that money, and Firestore can't be capped. To close it, count what a request reads against the person's allowance, and limit how many movies and people one answer looks up.
2. **A few accounts can take movie data away from everyone.** All requests to TMDB wait in one line of 40 a second. `GET /api/movies/ID/where` can ask TMDB each time but counts as 1, so about eight accounts that ask for ever new movies keep the line full. To close it, count it as the deck and search are counted, and leave room in the line for others.
3. **Others can work out a `no`.** Mark a movie `want` and pick one friend on the Match page. If it is in neither Matches nor Almost, and not in that friend's Seen list, they turned it down. The deck of a party of two tells the same by what is missing, and to somebody who isn't a friend it tells "seen or turned down". R14 and R28 ask for this, and R11 says only the owner ever sees a `no`. One side has to give way.

## Risks that are left, if Ryan agrees

- Whoever has someone's link can become their friend, also after being removed. The page says so when someone is removed, and Replace link ends it.
- Everyone in a party sees much of what the others want, and they may be strangers to each other. The page says so before anyone joins.
- Someone can make a Firebase account for another person's address and link their own Google account to it. When the owner first signs in with a link by email, the page unlinks it, but for about a second that Google account could get in, and longer if the page is closed right then. It has to be prepared before the owner's first visit.
- Whoever knows a username can see the name that goes with it and send a request. There is no blocking.
- A flood of requests can use up the spending cap of Cloud Run. Then CineVenn is down until the next month or until the cap is raised.
- A disabled account keeps working for up to an hour, until its token ends.
- The apps share an origin, so CineVenn is only as safe as the weakest page there. A domain of its own would end that.

## What only Ryan can check

- The spending cap for Cloud Run and the budget alert exist (README.md, steps 1 and 8), and the API runs with `--max-instances 1`, which `pace` relies on.
- `firestore.rules` is published as it is in this folder, and the daily backups are on.
