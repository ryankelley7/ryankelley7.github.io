# Spec: CineVenn, first version

Status: agreed, and the first version is live since 2026-12-25. On 2026-12-23 Ryan agreed to this spec and its acceptance tests, as they are in commit `f46afa8`. Earlier that day Ryan chose Cloud Run for the API, and swiping, friends and matches for this version. The acceptance tests in `tests/acceptance/` belong to this spec. The app was called Flix until Ryan chose the name CineVenn that day, because an App Store app already has that name.

On 2026-12-25, after testing the matching between two users on the live app, Ryan asked for two additions: signing in by email (R21, E13 to E17), and a guide that shows how to swipe (R22, E18). Ryan agreed to them that day, as they are in commit `7bcd4cd`. The agreed acceptance tests stay as they are, and the build's own tests cover both additions.

On 2026-12-26 Ryan asked for CineVenn to have a look of its own, that of a classic movie theater, instead of the style it shared with the site and the golf app. R16 and R19 say so since then. Nothing that the app does changed.

Later on 2026-12-26 Ryan asked for the deck to show only movies that are out and can be watched at home. R7 and E19 say so since then. The ideas for a better order that Ryan asked to write down were in `TODO.md`, and most of them are R25 now.

The same day Ryan asked that a skipped movie not come first again at the next visit. R5 says so since then.

The same day Ryan also asked to close a gap: someone could make an account for a friend's email address before that friend came. R2 and E20 say since then that an address has to be verified.

On 2026-12-27 Ryan asked for CineVenn to be worth using alone, with friends as an option: signing up without an invite, a deck that follows a person's own taste, a few questions about that at the start, an opinion on movies already seen, and matching sessions with friends. R1, R2, R4, R7, R9, R11, R12, R21, E6 and E17 say so since then, and R23 to R28 and E21 to E27 are new. This replaced two of the agreed acceptance tests for R2, which said that nobody gets in without an invite. The API's part comes first, and the page's part in a pull request after it.

## Goal

Each person finds movies they will like, by swiping through a deck that follows their taste. That works alone, from the first minute. Friends are an option on top: a group finds a movie that all of them want to watch and none of them has seen.

Anyone can sign up. It is still a free hobby project, not a business: TMDB's data is free only for that.

## Requirements

Signing in and getting in
- **R1**: Signed out, a welcome page gives a good idea of what CineVenn does before anyone signs in:
  - At the top, one sentence says what it is for, movies picked for you to swipe through, and the one that you and your friends all want to watch, with the sign-in button in view on a phone without scrolling.
  - An example shows it at work: a movie card with its three choices, two friends' picks, and the match that comes out. The movies, posters and people are made up and drawn for this page, and it is labelled as an example.
  - "How it works" explains three steps: mark movies, connect with friends, find a match.
  - It says that anyone can join, with or without friends, and that friends see what you want to watch and have seen but never what you turned down or what you thought of a movie.
  - Someone who opened an invite link also reads that a friend invited them and that signing in is the next step. It doesn't say who, because the API answers only people who are signed in.
  - The page asks the API and TMDB for nothing, so it shows at once even while the API is starting.
- **R2**: Anyone with a verified email address can join, with an invite link or without one. A link only connects them with whoever sent it. Nobody gets in with an email address that isn't verified, not even with an invite. A link by email verifies it. So does Google, except for some addresses that another company runs.
- **R3**: On first entry a person confirms the name friends will see, 1 to 30 characters, filled in from their Google name. Someone who signed in by email types it, because there is no name to start from.
- **R21**: People sign in with a Google account or with a link sent to their email address. There are no passwords.
  - Google comes first, and the email field stands below it. Both are in view on a 375×667 screen without scrolling, on the welcome page and where the page asks to sign in again.
  - Once a link is sent, the page says which address it went to, and to look in the spam folder if it doesn't come. The field stays, to send it again or correct the address.
  - Opened in the browser that asked for it, the link signs the person in at once, and the tab that asked goes on too. Opened in another browser or on another device, the page first asks for the address the link was sent to.
  - A link signs in once.
  - The same address is the same person, with Google or a link. Everything after signing in is the same.
  - When Google's window is blocked or closes early, the page also suggests the email link, because Google refuses to sign people in inside some apps, such as chat apps.

On your own
- **R23**: Everything but matching works without a friend: joining, the questions about taste, swiping, searching and the lists. No page asks for an invite link or a friend before it can be used, and what someone marks is theirs, with or without a session or a friend.
- **R24**: Someone who has just joined is asked about their taste, in two short steps on a page of its own:
  - First the genres they like best, any number of them. Then up to 12 well-known movies of different genres, one at a time, about two thirds from the genres they picked: "Liked it", "Disliked it" or "Haven't seen it". It says how many are left.
  - Each step can be skipped, and the whole thing too. It never stands in the way: the bar with the four pages shows, and the deck works without any answer.
  - It opens by itself until it was answered or skipped once, but only at the app's plain address or right after joining. Someone who joined before it existed gets it the same way.
  - Liked and disliked movies are marked as such (R26). "Haven't seen it" marks nothing, so the movie can still come up in the deck.
  - It can be opened again from My movies, to change the genres and to go through other movies.

Marking movies
- **R4**: Each movie has at most one mark per person: `want` (want to watch), `seen` or `no` (not interested). A new mark replaces the old one, and a mark can be removed. `seen` can carry an opinion (R26). Wanting to watch a movie and having liked it are different marks, and no movie has both.
- **R5**: The Swipe page shows one movie at a time with its poster, title, year, genres and description. Swiping right marks it `want`, left `no` and up `seen`. Buttons and arrow keys do the same. Skip shows the next movie without marking this one, and it does not come back during that visit. At later visits in the same browser it comes after all other movies.
- **R6**: Undo takes back the last mark or skip and brings that movie back, with the mark it had before. It goes one step back.
- **R7**: The deck never shows a movie the person has marked. Movies that a friend wants come first, then those picked by the person's own taste (R25). A genre filter narrows both. What the person skipped at an earlier visit comes after both, also when a friend wants it (R5).
  - The deck shows only movies that are out and can be watched at home in the United States: streamed with a subscription, free or with ads, or rented. A movie that is only for sale is left out, because TMDB lists pre-orders of movies that are still in theaters the same way.
  - What a friend wants is checked for that during its first year. An older movie, or one without a release date, always shows, even when no service has it.
  - Among what friends want, the movies that the most friends want come first, then the newest marks.
  - Search still finds every movie, so someone can mark what they saw in a theater. My movies, a friend's lists and the matches show every marked movie, out at home or not.
- **R25**: The deck follows the person's taste, and every new mark changes it:
  - Someone who has picked no genre and marked fewer than 5 movies gets the popular ones, in the order of TMDB's popularity score, which is the same for everyone.
  - After that the movies are ordered by two things. How much the person likes their genres: the genres they picked, and their newest 100 marks, where a liked movie counts twice as much as one they want to watch, one seen without an opinion counts a little, a neutral one not at all, one they turned down counts against its genres, and a disliked one twice as much. And whether TMDB recommends them to people who liked a movie that this person liked or wants to watch.
  - Every fourth card is the next popular movie, whatever its genres, so that the deck never narrows down to one kind.
  - A card that comes from one of the person's own movies says so: "Because you liked Heat", or "Because you want to watch Heat".
  - It is plain counting, done anew for each request. Nothing is trained and nobody else's marks count, except for the movies that friends want (R7).
- **R8**: The My movies page lists the person's movies under Want, Seen and Not interested, newest mark first. Search finds any movie by title, and each result can be marked, changed or cleared there.
- **R26**: Someone can say what they thought of a movie they have seen: "Liked it", "Neutral" or "Disliked it".
  - The Swipe page asks right after Seen, by button, swipe or key. The movie is marked and the next card is there at once, so the question never holds anyone up. It goes with an answer, or with the next mark, skip or Undo.
  - Without an answer the movie is just `seen`. My movies shows the answer for each movie under Seen, where it can be given, changed and taken back. The movie keeps its place in the list then.
  - Undo right after an answer takes back the whole mark.
  - An opinion is private, like `no`: friends see that a movie was seen, never what the person thought of it.
- **R22**: The Swipe page shows someone new how to swipe. A guide on top of the card's poster names the three ways with arrows, right for "Want to watch", left for "Not interested" and up for "Seen", and a drawn hand makes the movement.
  - It never stands in the way. While it shows, the card can be swiped, the buttons and keys work, and the movie's title stays readable.
  - It goes with the first mark or skip. It comes back at the next visit to the page until the person has swiped a card or used an arrow key once, or pressed "Got it". Each browser remembers that for itself.
  - On a computer it says to drag the card or use the arrow keys.
  - With reduced motion set, the hand stands still.

Friends
- **R9**: Friends are there with or without a matching session. The Friends page lists them, also for someone who never sent a link or opened one. Each person has one invite link, which they can copy or replace. Replacing it stops the old link from working and keeps existing friends.
- **R10**: Opening a link shows whose it is and asks before connecting, because both people will then see each other's lists. Accepting connects both at once.
- **R11**: A friend's page shows their Want and Seen lists and the movies both have seen. "Not interested" is private: only its owner ever sees it. So is an opinion (R26). The page can start a matching session with that friend.
- **R12**: Either person can remove the other after a confirmation. Both lose access to each other's lists at once, and they are no longer in a matching session together: the one who started it stays, and in one that somebody else started, the person who removed the other leaves it.

Finding a movie
- **R13**: On the Match page a person picks one or more friends. Matches are the movies that they and every picked friend have marked `want`. A mark is exclusive, so nobody in the group has seen a match.
- **R14**: Below the matches, Almost lists the movies that at least one of the group wants, nobody has marked `seen`, and somebody has not marked. It names who wants each one. A movie that someone marked `no` is left out without saying so or why.
- **R15**: Matches are ordered by TMDB rating, highest first, then by title. Almost is ordered by how many want it, then the same way.
- **R27**: A matching session is a group that stays until it is ended, on every device of everyone in it:
  - Someone starts one from the Match page with friends they pick, or from a friend's page. No link is needed. Starting one with the same people again opens the one that is there.
  - The friends find it on their Match page. Each of them joins it or turns it down there.
  - It also has an invite link, which only whoever started it can share, for someone who isn't a friend yet. Opening it says whose session it is and asks before joining. Whoever joins that way becomes friends with the person who started it, and a new person can join CineVenn with it too.
  - Its page shows who is in it and who hasn't joined yet, the matches (R13) and Almost (R14), and a deck for the group.
  - Everyone who has joined sees the group's matches, also those of people who aren't their friends. Someone who was asked and hasn't joined shows only to their own friends, and everybody else reads how many are missing. Nobody gets anyone's lists through it.
  - Whoever started it can end it, after a confirmation. The others can leave it. Either way every friendship, mark and opinion stays as it was.
  - It holds up to 10 people, and one person can have started up to 10 that haven't ended.
- **R28**: The deck of a matching session starts with what the others in it want, then deals movies that everyone in it is likely to enjoy. Each person's taste is worked out as in R25, and a movie counts as much as it does for the one who likes it least. The average counts a little as well, but never for a movie that somebody is unlikely to enjoy. A movie that anyone in it has seen or turned down is left out without saying so or why. Someone who was asked and hasn't joined counts only with what they want. What the others turned down counts in no other way, and the cards give no reason. Marks made there are ordinary marks.

Look
- **R16**: The app uses `shared/` for its header, theme switch and controls, gives them colours and a title font of its own, and works in both themes at 320 pixels wide and up. Controls are at least 44×44 pixels, and everything works with a keyboard and without gestures. With reduced motion set, cards change without flying off.
- **R17**: The page credits TMDB with its logo and the sentence "This product uses the TMDB API but is not endorsed or certified by TMDB."
- **R18**: CineVenn is made for a phone first, in Safari on an iPhone and Chrome on Android, and also works on a computer:
  - The four pages are in a bar at the bottom of the screen, within reach of a thumb and clear of the phone's own home bar.
  - On a 375×667 screen the whole movie card and all its buttons fit without scrolling. A long description is cut short and opens with a tap.
  - The card follows the finger and shows which mark it is about to get. Letting go too early puts it back. Swiping it never scrolls the page, reloads it or goes back in the browser. Lists scroll as usual.
  - Fields have text of at least 16 pixels, because an iPhone zooms in on smaller ones.
  - The invite link can be sent through the phone's own share menu, where it has one. Copying always works.
  - Google's window opens straight from the tap on the sign-in button, because phones block one that opens later.
- **R19**: CineVenn looks like a classic movie theater: red velvet, brass, warm bulbs and lit signs with narrow black capitals. The light theme is the lobby, the dark one the auditorium.
  - The header is a velvet curtain. The welcome page opens with a marquee that has the name and the sentence of R1, and the title of every other page but Swipe is a sign with bulbs around it.
  - The movie on the Swipe page has a brass frame, and on a computer it stands between two curtains. Each match is a ticket.
  - Its mark is two overlapping circles, as in a Venn diagram, drawn for this app in gold and cream on velvet. It is the page's icon and stands by the name on the welcome page. The example there shows the match where the circles overlap.
  - It is the style of such theaters in general. No theater company's name, logo or artwork is used.
- **R20**: Each match shows where to watch it in the United States: the services that stream it, then those that rent or sell it, with a link to TMDB's page about that. When there are none, it says that the movie isn't on a streaming service in the US right now. The Match page credits JustWatch, where TMDB gets this from.

## Decisions for the build

- Two parts in this folder: the page (Vite and TypeScript, as in `apps/nyc-golf`, served by GitHub Pages at `/cinevenn/`) and the API (Go, in `api/`, on Cloud Run). The API uses the standard library's HTTP router. Its only direct dependencies are the Firebase Admin and Firestore clients.
- The page uses Firebase only to sign in. Every list goes through the API, which checks the person's ID token on every request. `firestore.rules` denies all access from browsers.
- Email sign-in is Firebase's own, as in `apps/nyc-golf`, so only the page changes. The API reads the verified address from the ID token and doesn't care how the person signed in. Nothing has to be deployed by hand.
- A sign-in link leads back to the address the page is open at. It carries the invite code as a query parameter, because the link may be opened in another browser. The page then puts the invite back after the `#` and removes what the link added. The link never holds the email address: typing it is what protects someone who opens a link that another person asked for.
- The page keeps three more things in the browser's localStorage: the address a link was sent to, as `cinevenn-email`, until someone is signed in, that the guide is no longer needed, as `cinevenn-guide`, and the movies someone skipped, as `cinevenn-skipped-` and the person's id. It keeps the newest 1,000 skips, because each request for the deck names them all, and it keeps them after signing out. The API saves no skips, so another browser doesn't know of them.
- Firebase offers email links only with password sign-in switched on. The page never uses passwords, but someone could make a password account through Firebase itself, even for another person's address. The API refuses it, because its address isn't verified. Once the address's real owner signs in, they get that same Firebase account, and Firebase's guide says it then removes the password and ends the sign-ins from before. ID tokens from before stay valid for up to an hour, but they still say that the address isn't verified. Whoever made the account could also have linked a Google account of another address to it. Firebase's guide doesn't name that case, so the page unlinks it as soon as a link by email has signed the owner in. Until that is done, for about a second, that Google account could still sign in to it.
- If Firebase refuses Google for an address that signs in by email, or doesn't take the address for verified after signing in with Google, the page says to use a link.
- CineVenn has its own Firebase project, because Cloud Run moves a project to the paid Blaze plan and the golf app must stay on Spark. The service runs with at most one instance, to limit cost.
- Anyone can sign up, so the API limits how much one person can ask for: 300 requests at once and 5 a second after that, which is far more than swiping takes. A deck, a search or a list of well-known movies counts as 5, because each can ask TMDB for many things and everyone waits in the same line there. The count is kept in the server's memory, because there is only one server. It keeps one account from running up the bill. Many accounts at once are only stopped by the spending cap that README.md sets up for Cloud Run, and Firestore has no cap.
- The API accepts pages only from `https://ryankelley7.github.io` and, outside production, localhost.
- The TMDB token exists only on the server, as the variable `TMDB_TOKEN`. The API is the only thing that calls TMDB. Posters load from TMDB's image address.
- Movie details are kept for at most 30 days and then fetched again. TMDB's terms allow 6 months at most. Marks store only the movie's TMDB id, the mark and its time.
- One document per person holds all their marks, up to 10,000, so a match reads one document per person instead of thousands. Changes to it run in a transaction.
- An opinion is saved as a kind of mark of its own, beside `seen` and in its place, because a second entry for each movie would take the document over Firestore's limit for its index. For whoever asks the API, all four mean that the movie was seen.
- A matching session is one document with the people in it and its invite code. It holds no marks, so ending it only deletes that document.
- The answers about taste are on the person's own document. They are the genres, and that the person was asked.
- TMDB filters the popular movies itself: `/discover/movie` with the region `US`, the ways to watch `flatrate|free|ads|rent` and a release date up to today. Looking at its website with the same filters on 2026-12-26, the 20 most popular movies had none that was only in theaters. With `buy` added, they had one that had come to theaters the day before.
- Where a movie can be watched changes often, so it is kept for at most a day. The page asks for it after the matches are on the screen, so a slow answer never holds them up.
- TMDB reserves machine learning use, so the deck's order is the plain rules in R7, R25 and R28. No model is trained, and nothing goes to an AI service.
- Well-known movies are those with the most votes at TMDB: `/discover/movie` sorted by `vote_count.desc`, for each genre. Movies like one that someone liked come from `/movie/{id}/recommendations`, for the newest 6 that a person liked or wants to watch. Those can be ones that nobody can watch at home, so TMDB is asked about each before it is dealt, also for old ones. The answers are kept for a day.
- Many apps match movies by swiping, among them FLIX, ReelMatch, MatchWatch and MovieMates. Write all code, text and drawings for this app. Don't copy theirs, take their screenshots as a model, or add their named features, such as FLIX's "taste print". Our page about taste is called "Your taste". The name "Flix" appears nowhere on the page.
- Until the live addresses are in the page's config, a production build shows "CineVenn isn't open yet" and offers no sign-in.
- Browser storage keys start with `cinevenn-`.

## Contract

The acceptance tests use the real API and page from the outside, so these names are fixed. Everything else is up to the build.

Running the tests
- `npm run test:acceptance` runs `vitest run --config tests/acceptance/vitest.config.ts` inside `firebase emulators:exec --project demo-cinevenn --only auth,firestore`, with Auth on 127.0.0.1:9099 and Firestore on 127.0.0.1:8080. The app's `scripts/verify` runs it. It needs `vitest`, `puppeteer-core`, `firebase-tools` and Google Chrome.
- `go build .` in `api/` makes the server. These variables set it up: `PORT`, `TMDB_TOKEN`, `TMDB_BASE_URL` (default `https://api.themoviedb.org/3`), `FIREBASE_PROJECT_ID`, `ALLOWED_ORIGINS` (separated by commas), and the emulators' own `FIRESTORE_EMULATOR_HOST` and `FIREBASE_AUTH_EMULATOR_HOST`.
- `npm run build` runs `vite build`. In the mode `emulators` the page takes the API's address from `VITE_API_URL` and the Auth emulator's from `VITE_AUTH_EMULATOR_URL`. There, and in `npm run dev`, a form with the field "Test account email" and the button "Sign in" stands in for Google's window, which needs Google. It signs in to the emulator as a Google account with that address, named after the part before the @. A production build does not contain this form.
- Signing in by email works in the mode `emulators` as on the live site, except that the Auth emulator sends nothing. It prints each link, and lists them at `/emulator/v1/projects/demo-cinevenn/oobCodes`.
- The API uses only these parts of TMDB: `/discover/movie`, `/search/movie`, `/movie/{id}`, `/movie/{id}/recommendations`, `/movie/{id}/watch/providers` and `/genre/movie/list`, with the token as a Bearer header.

The API answers in JSON. Every request carries the ID token as `Authorization: Bearer TOKEN`. An error is `{ "error": CODE }`.

A `Movie` is `{ id, title, year, poster, genres, overview, rating }`: `year` is a number or null, `poster` a full address or null, and `genres` a list of names.

A `Session` is `{ id, host: { id, name }, others: [{ id, name, joined }], missing, joined, invite? }`. `others` are the people in it that this person may see, without themselves, by name. `missing` counts those who haven't joined and aren't their friends. `joined` says whether they have joined it themselves. `invite` is the code in its link, only for whoever started it.

| Request | Answer |
| --- | --- |
| Any, without a valid token | 401 `sign-in` |
| Any, with an email address that isn't verified | 403 `invite-needed` |
| Any but the joining ones, without an account | 403 `invite-needed`. The code is from when joining took an invite, and pages that are still open know it. It means that joining comes first |
| Any, from someone who asks too much | 429 `slow-down` |
| `GET /api/me` | `{ id, name, invite, friends: [{ id, name }], taste? }`, where `invite` is the code in the invite link, and `taste` is `{ genres: [ID] }` once the person has answered or skipped the questions |
| `POST /api/me` with `{ name, invite? }` | Joins, and connects with the person whose code it is. The code of a matching session's link also joins that. 201 with the same as `GET /api/me`. 400 `bad-name`, 404 `invite-invalid`, 409 `already-joined` or `session-full` |
| `PUT /api/me/taste` with `{ genres: [ID] }` | 200 `{ genres }`. An empty list is an answer too. 400 `bad-genres` without a list, or for a genre that TMDB doesn't have |
| `GET /api/starters?genres=ID,ID&skip=ID,ID` | `{ movies }`, up to 12 well-known unmarked movies of different genres, two thirds of them from these genres, and none of those to skip. Both parameters are optional |
| `GET /api/invites/CODE` | `{ id, name, relation, session? }`, where `relation` is `none`, `self` or `friend`. `session` is `{ id, joined }` when the code is that of a matching session. Works before joining. 404 `invite-invalid` |
| `POST /api/invites/CODE/accept` | 200 `{ id, name, session? }` of the new friend, and the id of the session that the code is for. 404 `invite-invalid`, 409 `own-invite` or `session-full` |
| `POST /api/me/invite` | Replaces the code: 200 `{ invite }` |
| `GET /api/friends/ID` | `{ id, name, want, seen, bothSeen }`, each a list of movies. 404 `not-found` |
| `DELETE /api/friends/ID` | 204 |
| `GET /api/genres` | `{ genres: [{ id, name }] }` |
| `GET /api/deck?genre=ID&skip=ID,ID&session=ID` | `{ movies }`, up to 20 unmarked movies, for the group when a session is named. All parameters are optional. A movie that comes from one of the person's own has `because` as well, `{ title, mark }` of that one, where `mark` is `liked` or `want`. 404 `not-found` for a session that has ended or that the person hasn't joined |
| `GET /api/search?q=TEXT` | `{ movies }`, each with `mark` as well, which is `want`, `seen`, `no` or null, and with `opinion` if there is one |
| `GET /api/marks` | `{ want, seen, no }`, newest mark first. A seen movie has `opinion` as well if there is one, which is `liked`, `neutral` or `disliked` |
| `PUT /api/marks/ID` with `{ mark }` | `mark` is `want`, `seen` or `no`, or an opinion, which means seen as well. 200 `{ before }`, the mark that this one replaced or null. 400 `bad-mark`, 404 `not-found` for a movie TMDB does not have |
| `DELETE /api/marks/ID` | 204, also when there was no mark |
| `GET /api/matches?with=ID,ID` | `{ matches: [Movie], almost: [{ movie, wantedBy: [{ id, name }] }] }`. 400 `no-friends`, 404 `not-found` |
| `GET /api/sessions` | `{ sessions: [Session] }`, the newest first |
| `POST /api/sessions` with `{ with: [ID] }` | 201 with the `Session`, or 200 with the one that this person has started with the same people already. The list can be empty, for one that people join by its link. 400 `bad-request` without a list, 404 `not-found`, 409 `session-full` or `too-many-sessions` |
| `GET /api/sessions/ID` | The `Session`, and `matches` and `almost` as well once the person has joined it. 404 `not-found` |
| `POST /api/sessions/ID/join` | 200 with the `Session`. 404 `not-found` |
| `DELETE /api/sessions/ID` | 204. Ends it for everyone when this person started it, and otherwise takes them out of it |
| `GET /api/movies/ID/where` | `{ stream, rent, link }` for the US. `stream` lists the names of services with a subscription, free or with ads, and `rent` those that rent or sell it, each name once, in the order of TMDB's `display_priority`. `link` is TMDB's page, or null when there is nothing. 404 `not-found` |
| A deck, search, genre list, list of well-known movies or place to watch that needs TMDB while it is down | 503 `movie-data` |

The page has these addresses under `/cinevenn/`: `#/swipe`, `#/movies`, `#/friends`, `#/match`, `#/match/ID` for a matching session, `#/taste` and `#/invite/CODE`. The tests find controls by role and name:

- Welcome page: regions named "Example" and "How it works". The second has the headings "Mark movies", "Connect with friends" and "Find a match". For an invite link it contains the words "friend invited you". It has no `article`, which is for real movies.
- Navigation links: "Swipe", "My movies", "Friends", "Match", in a `nav` element.
- Joining: the field "Your name" and the button "Join CineVenn".
- Signing in by email: the field "Or get a sign-in link by email" and the button "Email me a link". For a link opened in another browser: the field "Email address" and the button "Finish signing in".
- An invite, for someone who has joined: the button "Connect".
- Swipe: the movie is an `article` with its title as a heading. Buttons: "Want to watch", "Not interested", "Seen", "Skip", "Undo". Right arrow, left arrow and up arrow do the first three.
- The guide on the Swipe page: a `note` named "How to swipe", with the button "Got it" and no heading or other control of its own.
- After Seen, on the Swipe page: a `group` named "How was it?" with the buttons "Liked it", "Neutral" and "Disliked it".
- Taste: buttons named after the genres, and for each movie "Liked it", "Disliked it" and "Haven't seen it".
- Friends: the read-only field "Your invite link".
- Match: a checkbox per friend, with the friend's name, the button "Start a matching session", and regions named "Matches" and "Almost". The page of a session has these two regions too, the read-only field "Link to this session", and "End session" or "Leave session".
- Each match is a list item in the region "Matches", which holds its title and where to watch it. With nowhere to watch, it contains the words "isn't on a streaming service".
- An error is shown in an element with the role `alert`.

## Edge cases

- **E1**: A mark that can't be saved: the page says so, puts the movie back as it was and offers to try again. It never shows a mark that was not saved.
- **E2**: TMDB is down or refuses: Swipe and search say movie data is unavailable right now. Lists and matches still work from saved details, and a movie without saved details shows as "Title unavailable" and can still be cleared.
- **E3**: The API is starting or unreachable: the page shows that it is loading, and after 10 seconds an error with a retry button.
- **E4**: An invite link that was replaced or never existed says it no longer works. One's own link says so. A link from someone already connected opens that friend's page.
- **E5**: The invite link survives signing in: someone who opens it signed out comes back to the same question. With a sign-in link this holds in whichever browser the link is opened.
- **E6**: No friends yet: Match explains that matching takes somebody else, shows the invite link, and offers to start a matching session, whose link someone can open. Every other page works as usual. No matches: it says so and shows Almost, or suggests swiping if that is empty too.
- **E7**: The deck runs out for a genre: the page says so and offers all genres.
- **E8**: Asking the API for the lists of someone who is not a friend, or naming one in a match, is refused with the same answer as for a person who does not exist.
- **E9**: The sign-in expires while the page is open: the page asks to sign in again and keeps its place. With a sign-in link it goes on once the link is opened in the same browser.
- **E10**: Two tabs or devices mark different movies at the same time: both marks are kept. For the same movie the later one wins.
- **E11**: Titles, names and descriptions containing HTML show as plain text.
- **E12**: Where to watch can't be loaded: the matches stay on the screen, and each one says that this is unavailable right now. No `alert` is shown for it.
- **E13**: A sign-in link that has expired, was used already, is incomplete or isn't the newest one sent to that address: the page says so and offers to send a new one. An invite that came with it is kept.
- **E14**: The address typed for a link isn't the one it was sent to: the page says so, and the link still works with the right address.
- **E15**: Someone who is signed in opens a sign-in link, such as an old one from their inbox: they stay signed in as they are and CineVenn opens, with the question about the invite if the link has one.
- **E16**: The email can't be sent, because the address isn't one, there is no connection, or Firebase's limit is reached: the page says which, keeps what was typed, and for the limit suggests Google.
- **E17**: Someone signs in with another address than the one they joined with: the page that asks for a name says which address is signed in and that an account belongs to the address it was made with, and offers to sign out.
- **E18**: There is no card yet, because the deck is loading, empty or unavailable: the guide waits until there is one.
- **E19**: TMDB can't say right now whether a new movie that a friend wants can be watched at home: the deck leaves it out until TMDB can.
- **E20**: Someone else made a Firebase account for an address before its owner signs in for the first time: its password gets that person in nowhere, before or after. The owner joins as if the account had never been there, and nothing that the other person put into it shows, such as a name.
- **E21**: Someone new opens an invite link that no longer works: the page says so, and they can still join without it.
- **E22**: TMDB is down during the questions about taste: the page says so and offers to try again, and the person can go on to the deck. What they answered is kept.
- **E23**: An opinion can't be saved: the page says so and offers to try again, and the movie stays seen. When Seen itself could not be saved either, the movie goes back to the deck as in E1.
- **E24**: A session ends, or the person is taken out of it, while they look at it or swipe for it: the page says so, and the deck goes on with their own movies.
- **E25**: Someone opens a session's link and is in it already: its page opens. A link to a session that has ended says that it no longer works.
- **E26**: A session has nobody but the person in it yet: its page says so and shows its link, and there are no matches.
- **E27**: TMDB can't say which movies are like one that somebody liked, or fails for a part of it: the deck goes on with the rest. Only when nothing at all comes is it unavailable (E2).

## Out of scope

- Importing history from Netflix, HBO Max, Apple or Letterboxd. Netflix comes first when this is added: it offers a download for a profile. Its titles have to be matched to movies.
- Live watch parties, chat, and voting. A matching session is a group that lasts, not a live room.
- Learning from skips, from movies that were only looked at, or from what people outside someone's friends mark.
- Seeing the group's new matches without opening the session's page again.
- TV shows, ratings, reviews and trailers.
- Filtering by the streaming services someone has, and countries other than the US.
- Notifications, a native app, and installing CineVenn on the home screen.
- Passwords, and signing in with Apple or a phone number.
- Sending the sign-in email from an address of our own or in our own words, which takes a domain and a mail service. Firebase sends it, from the project's `firebaseapp.com` address.
- Deleting an account from the page. Ryan does it in the Firebase console on request.
- Linking CineVenn from the home page, which is a separate change once the live app is checked.

## Definition of done

The acceptance tests in `tests/acceptance/` start their names with the cases they check. Nobody changes them during the build. The build adds its own tests for what they leave open:

| Case | Evidence required |
| --- | --- |
| R1 | Acceptance tests, and look at the page in both themes on a phone and a computer: someone new can say what CineVenn does |
| R2, R3, R5, R9, R10, R13, R16, R17 | Acceptance tests in `api.test.ts` and `page.test.ts` |
| R4, R7, R8, R11, R12, R14, R15 | Acceptance tests in `api.test.ts`. The build tests that the page shows and changes these |
| R7, E19, only movies out at home | Build tests: what TMDB is asked for, and which of a friend's movies show. After the API is deployed, look at the first 20 cards on the live site |
| R5, reduced motion | Build test: no card animation when reduced motion is set |
| R5, skips at earlier visits | Build tests: skip, reload, and see the next movie first and the skipped one last |
| R8 | Build test: search, then mark, change and clear a result |
| R9, R12 | Build test: copy and replace the link, and remove a friend after the confirmation |
| R16 | Build tests: control sizes, the keyboard alone, the contrast of the app's colours in both themes, and no colour outside the app's colour file. Look at every page in both themes |
| R17 | Look: the TMDB logo is there |
| R19 | Look at every page in both themes on a phone and a computer. The mark is on the welcome page and in the browser tab, and is clear in both themes |
| R20, E12 | Acceptance tests. Build test: an answer older than a day is fetched again |
| R4, R11, R26, opinions | Build tests on the emulators: each is kept, replaced and taken back, counts as seen everywhere, and never shows to a friend |
| R24, the well-known movies | Build tests: which ones come for no genre and for one, that a marked one is left out, and what is saved |
| R25, R28, E27 | Build tests of the order for made-up tastes: a liked genre, a disliked one, a movie like a liked one, every fourth card, somebody new, a group whose tastes differ. After the API is deployed, look at the deck on the live site before and after a few marks |
| R27, R12, E24, E25 | Build tests on the emulators: starting, joining by hand and by link, who sees whom, leaving, ending, removing a friend. Friends and marks are the same after it |
| R23, R24, R26, R27, E21 to E26, on the page | Build tests of what the page shows and does, and a look at each page in both themes on a phone and a computer |
| The limit for one person | Build test with a clock it can set |
| R18 | Acceptance tests for the bar, the fit, touch swipes and field size. Build tests for a swipe let go too early, the long description and the share menu. By hand on a real iPhone or Android phone, on the live site: signing in, swiping and sharing |
| E1, E2, E5, E8, E10, E11 | Acceptance tests |
| E2, a movie without saved details | Build test |
| E3, E6, E7, E9 | Build tests of what the page shows |
| E4 | Acceptance test for the API's answers, build test for what the page shows |
| Movie details older than 30 days are fetched again | Build test with a clock it can set |
| Production build without the live config | Build test: "CineVenn isn't open yet" and no sign-in |
| R21, E5, E13 to E15 | Build tests on the Auth emulator: a link signs in once, in the browser that asked and in another one, keeps the invite, and gives the same account as Google |
| R3, R21, E9, E13 to E17 | Build tests of what the page shows and says |
| R2, E20 | Build tests on the Auth emulator: an account with a password opens nothing, before and after the address's owner joins, and a Google account linked to it leads elsewhere once they have signed in. The emulator doesn't end sign-ins from before as Firebase's guide describes, so no test covers that |
| R21 | Look at both ways to sign in on a phone and a computer, in both themes. By hand on the live site with a phone, after the merge: get the email, open the link and sign in, once normally and once from an invite that is open inside a chat app |
| R22, E18 | Build tests: the guide shows on the first visit, lets swipes, buttons and keys through, goes and comes back as described, and stands still with reduced motion. Look at it on a phone and a computer, in both themes |

Ryan does these by hand before the merge, because they need accounts, a card or a secret:

1. Create the Firebase project for CineVenn, turn on Google sign-in and Firestore, authorize `ryankelley7.github.io`, and set a budget alert. An alert warns but does not stop charges.
2. Create a TMDB account and API token.
3. Deploy the API to Cloud Run with the token, and publish `firestore.rules`.
4. Send the build session the public web config and the API's address. Never the TMDB token.
5. For signing in by email: in Firebase, under Authentication and Sign-in method, turn on Email/Password and in it "Email link (passwordless sign-in)".

- [ ] Every requirement and edge case has a test or a stated manual check.
- [ ] The built page and its assets load under `/cinevenn/`.
- [ ] `bash scripts/check.sh` passes at the repo root and its output is shown.
- [ ] The diff has been reviewed against this spec in a fresh context.
- [ ] On a phone, in both themes, two people sign in, connect, swipe and see a match on the live site.
- [ ] On the live site, an email link and Google lead to the same account.
