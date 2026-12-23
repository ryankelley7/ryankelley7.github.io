# Spec: Flix, first version

Status: draft. Ryan chose Cloud Run for the API on 2026-12-23. The size of this version is still a recommendation waiting for an answer, and Ryan has not agreed to the spec as a whole.

## Goal

Friends find a movie that all of them want to watch and none of them has seen. Each person marks movies by swiping or searching, connects with friends, picks who is watching, and gets the list.

It is a movie list for a small invited group, not a public service.

## Requirements

Signing in and getting in
- **R1**: Signed out, the page says what Flix does and offers one action, signing in with Google. Nothing else is shown and no list is loaded.
- **R2**: Only invited people get in. A new person needs a friend's invite link. The one exception is the owner, whose verified email address is set on the server. Someone who signs in without either sees that they need an invite link, and no account is created.
- **R3**: On first entry a person confirms the name friends will see, 1 to 30 characters, filled in from their Google name.

Marking movies
- **R4**: Each movie has at most one mark per person: `want` (want to watch), `seen` or `no` (not interested). A new mark replaces the old one, and a mark can be removed.
- **R5**: The Swipe page shows one movie at a time with its poster, title, year, genres and description. Swiping right marks it `want`, left `no` and up `seen`. Buttons and arrow keys do the same. Skip shows the next movie without marking this one, and it does not come back during that visit.
- **R6**: Undo takes back the last mark or skip and brings that movie back, with the mark it had before. It goes one step back.
- **R7**: The deck never shows a movie the person has marked. Movies that a friend wants come first, then popular ones. A genre filter narrows both.
- **R8**: The My movies page lists the person's movies under Want, Seen and Not interested, newest mark first. Search finds any movie by title, and each result can be marked, changed or cleared there.

Friends
- **R9**: Each person has one invite link, which they can copy or replace. Replacing it stops the old link from working and keeps existing friends.
- **R10**: Opening a link shows whose it is and asks before connecting, because both people will then see each other's lists. Accepting connects both at once.
- **R11**: A friend's page shows their Want and Seen lists and the movies both have seen. "Not interested" is private: only its owner ever sees it.
- **R12**: Either person can remove the other after a confirmation. Both lose access to each other's lists at once.

Finding a movie
- **R13**: On the Match page a person picks one or more friends. Matches are the movies that they and every picked friend have marked `want`. A mark is exclusive, so nobody in the group has seen a match.
- **R14**: Below the matches, Almost lists the movies that at least one of the group wants, nobody has marked `seen`, and somebody has not marked. It names who wants each one. A movie that someone marked `no` is left out without saying so or why.
- **R15**: Matches are ordered by TMDB rating, highest first, then by title. Almost is ordered by how many want it, then the same way.

Look
- **R16**: The app uses `shared/` for its header, theme switch, colours and controls, and works in both themes at 320 pixels wide and up. Controls are at least 44×44 pixels, and everything works with a keyboard and without gestures. With reduced motion set, cards change without flying off.
- **R17**: The page credits TMDB with its logo and the sentence "This product uses the TMDB API but is not endorsed or certified by TMDB."

## Decisions for the build

- Two parts in this folder: the page (Vite and TypeScript, as in `apps/nyc-golf`, served by GitHub Pages at `/flix/`) and the API (Go, in `api/`, on Cloud Run). The API uses the standard library's HTTP router. Its only direct dependencies are the Firebase Admin and Firestore clients.
- The page uses Firebase only to sign in. Every list goes through the API, which checks the person's ID token on every request. `firestore.rules` denies all access from browsers.
- Flix has its own Firebase project, because Cloud Run moves a project to the paid Blaze plan and the golf app must stay on Spark. The service runs with at most one instance, to limit cost.
- The API accepts pages only from `https://ryankelley7.github.io` and, outside production, localhost.
- The TMDB token exists only on the server, as the variable `TMDB_TOKEN`. The API is the only thing that calls TMDB. Posters load from TMDB's image address.
- Movie details are kept for at most 30 days and then fetched again. TMDB's terms allow 6 months at most. Marks store only the movie's TMDB id, the mark and its time.
- One document per person holds all their marks, up to 10,000, so a match reads one document per person instead of thousands. Changes to it run in a transaction.
- TMDB reserves machine learning use, so the deck's order is the plain rule in R7.
- Until the live addresses are in the page's config, a production build shows "Flix isn't open yet" and offers no sign-in.
- Browser storage keys start with `flix-`.

## Edge cases

- **E1**: A mark that can't be saved: the page says so, puts the movie back as it was and offers to try again. It never shows a mark that was not saved.
- **E2**: TMDB is down or refuses: Swipe and search say movie data is unavailable right now. Lists and matches still work from saved details, and a movie without saved details shows as "Title unavailable" and can still be cleared.
- **E3**: The API is starting or unreachable: the page shows that it is loading, and after 10 seconds an error with a retry button.
- **E4**: An invite link that was replaced or never existed says it no longer works. One's own link says so. A link from someone already connected opens that friend's page.
- **E5**: The invite link survives signing in: someone who opens it signed out comes back to the same question.
- **E6**: No friends yet: Match explains that it needs a friend and shows the invite link. No matches: it says so and shows Almost, or suggests swiping if that is empty too.
- **E7**: The deck runs out for a genre: the page says so and offers all genres.
- **E8**: Asking the API for the lists of someone who is not a friend, or naming one in a match, is refused with the same answer as for a person who does not exist.
- **E9**: The sign-in expires while the page is open: the page asks to sign in again and keeps its place.
- **E10**: Two tabs or devices mark different movies at the same time: both marks are kept. For the same movie the later one wins.
- **E11**: Titles, names and descriptions containing HTML show as plain text.

## Out of scope

- Importing history from Netflix, HBO Max or Apple. Netflix comes first when this is added: it offers a download for a profile. Its titles have to be matched to movies.
- Live watch parties, chat, and voting.
- "You may like" suggestions beyond the order in R7.
- TV shows, ratings, reviews, and where a movie is streaming.
- Notifications, and a native app.
- Deleting an account from the page. Ryan does it in the Firebase console on request.
- Linking Flix from the home page, which is a separate change once the live app is checked.

## Definition of done

The acceptance tests are written once the open choices are settled. This table then names them case by case.

Ryan does these by hand before the merge, because they need accounts, a card or a secret:

1. Create the Firebase project for Flix, turn on Google sign-in and Firestore, authorize `ryankelley7.github.io`, and set a budget alert. An alert warns but does not stop charges.
2. Create a TMDB account and API token.
3. Deploy the API to Cloud Run with the token and the owner's email address, and publish `firestore.rules`.
4. Send the build session the public web config and the API's address. Never the TMDB token.

- [ ] Every requirement and edge case has a test or a stated manual check.
- [ ] The built page and its assets load under `/flix/`.
- [ ] `bash scripts/check.sh` passes at the repo root and its output is shown.
- [ ] The diff has been reviewed against this spec in a fresh context.
- [ ] On a phone, in both themes, two people sign in, connect, swipe and see a match on the live site.
