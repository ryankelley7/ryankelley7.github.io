# CineVenn threat model

Read this before you change or review who can sign in, who sees whose lists, what a request costs, or how the API is deployed. SPEC.md says what the app does. This page says what must never happen and what prevents it. The repo is public, so never write an open weakness, or what an attack would take, into this page, a pull request or a commit message. Tell Ryan instead. It describes the app once anyone can join (R2 in SPEC.md) and the page has parties (R27).

## What is worth protecting

- What people turned down (`no`) and what they thought of a movie. Only they may see those lists.
- What people want to watch and have seen, their names, and who their friends are.
- Their accounts. The API uses only the Firebase id. Firebase keeps the email address, and no answer of the API holds one.
- The bill, the TMDB token, and the app being up at all.

## Who could do harm

- **A stranger with an account.** Joining takes only a verified email address, and nobody has to use the page to call the API.
- **A friend, or somebody in the same party.** They may see some things and be curious about the rest.
- **Someone who was removed as a friend.**
- **Someone who knows a person's email address** and wants their account.
- **Code on another page of `ryankelley7.github.io`.** All apps there share one origin, so each has to be as careful with text from people as CineVenn.

## What must never happen

| Never | What prevents it |
| --- | --- |
| Someone acts as another person | `whoIs` in `api/server.go` checks the ID token on every route and refuses an address that isn't verified. An account made with a password for someone else's address opens nothing, and someone new joins only with an account that the same sign-in made (`startsAfresh`, E20) |
| A stranger reads someone's lists | `friendsWith` in `api/store.go` needs each to be on the other's list. A party's routes need membership (`partyIn`). Both answer as if the other didn't exist |
| A browser reads the database | `firestore.rules` refuses everything. The API is the only part of the app that reads or writes it |
| An answer holds someone else's `no`, opinion or genres | `getFriend` sends only `want` and `seen`. Movies are left out without a reason, and that others can work something out from that is fine (R11). Opinions and genres shape only the order of a party's deck (R28) |
| A link can be guessed | Every link has a random code from `rand.Text()`. A party's link ends with the party |
| A name or title runs as code | Text goes into the page only through `el` in `src/dom.ts` |
| The TMDB token leaves the server | It comes from Secret Manager and goes only into a header, never into an address, an answer or a log |
| Test tools open the live app | `readSettings` refuses the emulators, whose tokens anyone can write, unless the project's name starts with `demo-` |

## What one account can use up

`api/pace.go` gives each account an allowance. Every request counts against it, and so do the documents it reads and its questions to TMDB. A new route that reads documents or asks TMDB has to count them the same way (`spendReads`, `spentReads` and `spend`).
