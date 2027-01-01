# Spec: CineVenn, first version

Status: agreed, and the first version is live since 2026-12-25. On 2026-12-23 Ryan agreed to this spec and its acceptance tests, as they are in commit `f46afa8`. Earlier that day Ryan chose Cloud Run for the API, and swiping, friends and matches for this version. The acceptance tests in `tests/acceptance/` belong to this spec. The app was called Flix until Ryan chose the name CineVenn that day, because an App Store app already has that name.

On 2026-12-25, after testing the matching between two users on the live app, Ryan asked for two additions: signing in by email (R21, E13 to E17), and a guide that shows how to swipe (R22, E18). Ryan agreed to them that day, as they are in commit `7bcd4cd`. The agreed acceptance tests stay as they are, and the build's own tests cover both additions.

On 2026-12-26 Ryan asked for CineVenn to have a look of its own, that of a classic movie theater, instead of the style it shared with the site and the golf app. R16 and R19 say so since then. Nothing that the app does changed.

Later on 2026-12-26 Ryan asked for the deck to show only movies that are out and can be watched at home. R7 and E19 say so since then. The ideas for a better order that Ryan asked to write down were in `TODO.md`, and most of them are R25 now.

The same day Ryan asked that a skipped movie not come first again at the next visit. R5 says so since then.

The same day Ryan also asked to close a gap: someone could make an account for a friend's email address before that friend came. R2 and E20 say since then that an address has to be verified.

On 2026-12-27 Ryan asked for CineVenn to be worth using alone, with friends as an option: signing up without an invite, a deck that follows a person's own taste, a few questions about that at the start, an opinion on movies already seen, and an easier way to add friends and find a movie with them. R1, R2, R3, R4, R7, R9, R10, R11, R12, R21, E6 and E17 say so since then, and R23 to R30 and E21 to E30 are new. This replaced two of the agreed acceptance tests for R2, which said that nobody gets in without an invite. The API's part comes first, and the page's part in a pull request after it.

Later that day, before any of it was live, Ryan settled how friends find each other and watch together: no lasting matching sessions, but friends by username, and a party that someone joins with a link when they plan to watch a movie. Ryan chose usernames with a request to accept, a party link that works for anyone who signs in and makes nobody friends, a party that ends by itself after 24 hours or sooner by hand, and "It's a match" for everyone at once.

After the first evening with real movies, Ryan wrote that many of them were random ones they had never heard of, and asked for movies that are relevant, related to the person's interests and highly rated. R25 says so since then.

After swiping with those, Ryan asked for three more changes. The questions about taste got a neutral answer, for a movie that someone neither liked nor disliked (R24). After Seen the next movie waits until the person has said how the last one was, because it was easy to take the question to be about the next one (R26). And the card shows more of the description (R18). This changed three of the agreed acceptance tests, the ones for the arrow keys and dragging (R5), for Skip and Undo (R5, R6) and for swiping on a small phone (R18), which expected the next movie right after Seen.

**Full-poster Swipe and one mixed deck.** Ryan chose the full-poster mockup and one mixed deck, and the first draft of 2026-12-29 changed R5, R18, R19, R22, R25 and R28 and added E31 to E33. On 2026-12-30 Ryan answered five questions about it: the personal places go by taste first, the top-rated places leave out genres that someone clearly dislikes, a well-known movie's rating counts for more than today's popularity, "It's a match!" may cover the poster, and a rule that only the older acceptance tests needed is gone. The header keeps "Ryan Kelley /". On 2026-12-31 Ryan approved the mobile design, including the reason below the genres and the poster without a brass frame. The pictures below show the design for the build. The sample movie and poster are fictional.

- [Solo in dark and light themes, 390×844 and 375×667](mockups/swipe.png)
- [Solo and party in the shorter 375×553 Safari view](mockups/compact.png)
- [Party before and during a match, 375×553](mockups/party.png)

## Goal

Each person finds movies they will like, by swiping through a deck that follows their taste. That works alone, from the first minute. Friends are an option on top: a group finds a movie that all of them want to watch and none of them has seen.

Anyone can sign up. It is still a free hobby project, not a business: TMDB's data is free only for that.

## Requirements

Signing in and getting in
- **R1**: Signed out, a welcome page gives a good idea of what CineVenn does before anyone signs in:
  - At the top, one sentence says what it is for, movies picked for you to swipe through, and the one that you and your friends all want to watch, with the sign-in button in view on a phone without scrolling.
  - An example shows it at work: a movie card with its three choices, two friends' picks, and the match that comes out. The movies, posters and people are made up and drawn for this page, and it is labelled as an example.
  - "How it works" explains three steps: mark movies, connect with friends, find a match.
  - It says that anyone can join, with or without friends, that friends see what you want to watch and have seen, that people in a party with you see what you want to watch, and that nobody sees what you turned down or what you thought of a movie.
  - Someone who opened an invite link also reads that a friend invited them and that signing in is the next step. It doesn't say who, because the API answers only people who are signed in.
  - The page asks the API and TMDB for nothing, so it shows at once even while the API is starting.
- **R2**: Anyone with a verified email address can join, with an invite link or without one. A person's own link connects them with that person, and a party's link takes them to that party. Nobody gets in with an email address that isn't verified, not even with an invite. A link by email verifies it. So does Google, except for some addresses that another company runs.
- **R3**: On first entry a person confirms the name friends will see, 1 to 30 characters, filled in from their Google name. Someone who signed in by email types it, because there is no name to start from. Below it they choose a username (R29), which is filled in from the name while they type that. When the one that was filled in is taken, the page tries a few others like it by itself. One that they typed themselves is never changed.
- **R21**: People sign in with a Google account or with a link sent to their email address. There are no passwords.
  - Google comes first, and the email field stands below it. Both are in view on a 375×667 screen without scrolling, on the welcome page and where the page asks to sign in again.
  - Once a link is sent, the page says which address it went to, and to look in the spam folder if it doesn't come. The field stays, to send it again or correct the address.
  - Opened in the browser that asked for it, the link signs the person in at once, and the tab that asked goes on too. Opened in another browser or on another device, the page first asks for the address the link was sent to.
  - A link signs in once.
  - The same address is the same person, with Google or a link. Everything after signing in is the same.
  - When Google's window is blocked or closes early, the page also suggests the email link, because Google refuses to sign people in inside some apps, such as chat apps.

On your own
- **R23**: Everything but matching works without a friend: joining, the questions about taste, swiping, searching and the lists. No page asks for an invite link or a friend before it can be used, and what someone marks is theirs, with or without a party or a friend.
- **R24**: Someone who has just joined is asked about their taste, in two short steps on a page of its own:
  - First the genres they like best, any number of them. Then up to 12 well-known movies of different genres, one at a time, about two thirds from the genres they picked: "Disliked it", "Neutral", "Liked it" or "Haven't seen it". It says how many are left.
  - Each step can be skipped, and the whole thing too. It never stands in the way: the bar with the four pages shows, and the deck works without any answer.
  - It opens by itself until it was answered or skipped once, but only at the app's plain address or right after joining. Someone who joined before it existed gets it the same way.
  - The first three are opinions on a movie they have seen (R26). "Haven't seen it" marks nothing, so the movie can still come up in the deck.
  - It can be opened again from My movies, to change the genres and to go through other movies.

Marking movies
- **R4**: Each movie has at most one mark per person: `want` (want to watch), `seen` or `no` (not interested). A new mark replaces the old one, and a mark can be removed. `seen` can carry an opinion (R26). Wanting to watch a movie and having liked it are different marks, and no movie has both.
- **R5**: The Swipe page shows one movie at a time with its poster, title, year, genres and description. Swiping right marks it `want`, left `no` and up `seen`. Buttons and arrow keys do the same. Skip shows the next movie without marking this one, and it does not come back during that visit. At later visits in the same browser it comes after all other movies.
  - On Swipe, alone or in a party, show the entire poster in its original proportions. No crop, fade, words or controls hide the artwork at rest, with the one exception in E31. In portrait center the title below the poster, then the year and genres, the reason when there is one (R25), and the synopsis, in that order. Make the poster as large as the remaining space allows. For a 2:3 poster and a short title, once the guide is dismissed, that is at least 40% of the screen's height alone and 30% in a party on the first two phone sizes of R18, and 30% and 20% on the third. In landscape the words may go beside it.
  - Omit stars and the TMDB score everywhere on Swipe, including accessible text, More, the Seen question and match news. Keep ratings in the API, on other pages that show them and in the ordering of matches (R15).
- **R6**: Undo takes back the last mark or skip and brings that movie back, with the mark it had before. It goes one step back.
- **R7**: The deck never shows a movie the person has marked. Movies that a friend wants come first, then those picked by the person's own taste (R25). A genre filter narrows both. What the person skipped at an earlier visit comes after both, also when a friend wants it (R5).
  - The deck shows only movies that are out and can be watched at home in the United States: streamed with a subscription, free or with ads, or rented. A movie that is only for sale is left out, because TMDB lists pre-orders of movies that are still in theaters the same way.
  - What a friend wants is checked for that during its first year. An older movie, or one without a release date, always shows, even when no service has it.
  - Among what friends want, the movies that the most friends want come first, then the newest marks.
  - Search still finds every movie, so someone can mark what they saw in a theater. My movies, a friend's lists and the matches show every marked movie, out at home or not.
- **R25**: The deck follows the person's taste, and each new mark counts on the next request:
  - One deck, no mode picker. Apply R7 and R28 first. Within each API answer, count only the recommendations after friends' or party members' picks. Repeat this order until full. Well known means that at least 1,000 people have rated a movie at TMDB, and good means a rating of 6.5 or more.

    | Place | Pick | Which remaining movies compete |
    | --- | --- | --- |
    | 1, 4, 7, 10 | Blockbuster | At least 10,000 TMDB votes |
    | 2, 5, 9 | Personal | At least 1,000 votes. The person's taste comes first, then the score |
    | 3, 8 | Top rated | Highest adjusted rating with at least 1,000 votes, then score. No clearly disliked genres |
    | 6 | Discovery | Under 1,000 votes. No clearly disliked genres |

  - Choose the highest score for each place unless specified otherwise. For the personal places compare the whole part of 10 × taste (0.6 is step 6, see below), so that a tiny difference in taste doesn't beat a much better movie. Clearly disliked means that the preference below, from genres and similar movies together and in a party after R28, is under −0.5. At places 3, 6 and 8 such a movie doesn't count as suitable. E32 then fills the place, and at each of its steps such a movie comes only when no other fits. A movie may qualify for several places but fills only one. Break exact ties by lower TMDB id. No release year bonus, penalty or cutoff beyond R7.
  - Prefer movies rated at least 6.5. In one blockbuster place at most per ten, a title rated 6.0 to below 6.5 can compete on score. Prefer English originals. Up to two of each ten may instead be exceptional international films (another original language and adjusted rating at least 7.5). They compete on equal terms. See E32 for thin results.
  - Score out of 100 = 35 × taste + 30 × recognition + 25 × quality + 10 × current popularity. Each input runs from 0 to 1. Keep full precision until sorting. Retain these two sources of personal preference.
    - How much the person likes their genres: the genres they picked, and their newest 100 marks that say something. A liked movie counts twice as much as one they want to watch, a neutral one pulls its genres towards the middle, one they turned down counts against its genres, and a disliked one twice as much. The newest 50 movies that they saw without giving an opinion only fill gaps. They can raise a genre a little, but never lower one the person likes, or raise one that their other marks count against. A movie with several genres counts half by their average, and half by the ones the person likes most and least.
    - Whether TMDB recommends them to people who liked a movie that this person liked or wants to watch. Only well-known and good movies come from there.
  - Use the following genre and similar-movie calculation. For each genre count a favorite as three likes. Use +2 for liked, +1 for want, 0 for neutral, −1 for no and −2 for disliked. Divide by the number counted plus three. Recalculate with +0.5 for each seen without opinion only where it can raise a nonnegative result. Use half the genre mean plus half the sum of the strongest positive and strongest negative (missing sides count zero). Add 1 for each liked source that recommends this movie and 0.5 for each wanted source. For a party combine the raw preferences under R28 first. Taste is `clamp(0.5 + preference / 4, 0, 1)`. Before combining preferences, use zero for each person with no chosen genre and fewer than five marks. That gives a new solo user a taste score of 0.5. In a party the others' `no` marks count neither towards the five nor towards their taste (R28).
  - Recognition is `min(1, log10(1 + votes) / 5)`. Adjusted rating is `(votes × rating + 500 × 6.5) / (votes + 500)`. Quality is `clamp((adjusted rating - 5) / 4, 0, 1)`, because most ratings lie between 6 and 8.5. So for a movie with many votes and one genre, 1.4 points of rating count as much as having picked that genre. With equal votes and taste, a well-known movie rated 8.2 at popularity 10 beats one rated 6.6 at popularity 200. With fewer votes a rating says less, and popularity can decide. Current popularity is `p / (p + 100)` for TMDB popularity p.
  - A card that comes from one of the person's own movies says so: "Because you liked Heat", or "Because you want to watch Heat". Center this line directly below the genres and above the synopsis. Use the overlapping circles and accent color with the source title in bold. Leave no empty row when there is no reason or when R28 hides it.
  - It is plain counting, done anew for each request. Nothing is trained. Only R7 and R28 use other people's marks.
- **R8**: The My movies page lists the person's movies under Want, Seen and Not interested, newest mark first. Search finds any movie by title, and each result can be marked, changed or cleared there.
- **R26**: Someone can say what they thought of a movie they have seen: "Liked it", "Neutral" or "Disliked it".
  - The Swipe page asks right after Seen, by button, swipe or key. The movie is marked at once, but its card stays, with the question in the place of its description. The next movie shows only after the answer or a Skip, so nobody can take the question to be about that one.
  - The three buttons below the card are the answers then, and a swipe or an arrow key in their direction gives the same one: left "Disliked it", up "Neutral", right "Liked it". Skip goes on without an answer, and the movie is just `seen`. Undo takes the mark back, and the card stays.
  - The question stays for someone who goes to another page and comes back.
  - Without an answer the movie is just `seen`. My movies shows the answer for each movie under Seen, where it can be given, changed and taken back. The movie keeps its place in the list then.
  - Undo right after an answer takes back the whole mark.
  - An opinion is private, like `no`: friends see that a movie was seen, never what the person thought of it.
- **R22**: The Swipe page shows someone new how to swipe. A guide clear of the artwork names the three ways with arrows, right for "Want to watch", left for "Not interested" and up for "Seen", and a drawn hand makes the movement.
  - It never stands in the way. While it shows, the card can be swiped, the buttons and keys work, and the movie's title stays readable.
  - It goes with the first mark or skip. It comes back at the next visit to the page until the person has swiped a card or used an arrow key once, or pressed "Got it". Each browser remembers that for itself.
  - On a computer it says to drag the card or use the arrow keys.
  - With reduced motion set, the hand stands still.

Friends
- **R9**: Friends are there with or without a party. The Friends page lists them, also for someone who never sent a link or opened one. The usual way to add one is by username (R29). Each person also has one invite link, for a friend who isn't on CineVenn yet, which they can copy or replace. Replacing it stops the old link from working and keeps existing friends.
- **R29**: Friends find each other by username:
  - Each person chooses a username of 3 to 20 letters, digits and underscores, which nobody else has. Capitals make no difference. It can be changed at any time on the Friends page, and the old one is free for others then. Someone who joined before usernames existed chooses theirs there.
  - On the Friends page a person types a friend's username and sends a request. The friend sees it on the Friends page, with a number on that page's link in the bar, and accepts it or turns it down. Accepting connects both at once. Until then neither sees anything of the other but their name and username.
  - When two people ask each other, the second request connects them.
  - Someone who asked sees that the other hasn't accepted yet, and can take the request back. They aren't told when it is turned down, and asking once more doesn't show it to the other again.
  - One person can have 50 requests waiting for an answer.
- **R10**: Opening a person's link shows whose it is and asks before connecting, because both people will then see each other's lists. Accepting connects both at once, and settles any request between them.
- **R11**: A friend's page shows their Want and Seen lists and the movies both have seen. The list "Not interested" shows only to its owner, and so does an opinion (R26). That others can work out from a missing movie that someone turned it down is fine (R14, R28). The page can start a party.
- **R12**: Either person can remove the other after a confirmation. Both lose access to each other's lists at once, and they are no longer in a party together: the one who started it stays, and in one that somebody else started, the person who removed the other leaves it. Such a party gets a new link, because both know the old one.

Finding a movie
- **R13**: On the Match page a person picks one or more friends. Matches are the movies that they and every picked friend have marked `want`. A mark is exclusive, so nobody in the group has seen a match.
- **R14**: Below the matches, Almost lists the movies that at least one of the group wants, nobody has marked `seen`, and somebody has not marked. It names who wants each one. A movie that someone marked `no` is left out without saying so or why.
- **R15**: Matches are ordered by TMDB rating, highest first, then by title. Almost is ordered by how many want it, then the same way.
- **R27**: Someone who plans to watch a movie with others starts a party, and sends them its link:
  - It starts with one tap on the Match page or on a friend's page, and shows its link at once, to copy or to send through the phone's share menu. Only whoever started it can share the link.
  - Anyone who opens the link can join, once they have signed in. Someone new joins CineVenn with it too. It says whose party it is and asks before joining. Joining makes nobody friends, but the party's page offers to send a request (R29) to each person who isn't one yet.
  - Its page shows who is in it, the matches (R13), Almost (R14), and the way to its deck. So it starts from what everyone has marked already: a movie that they all want is there right away.
  - Everyone in it sees the matches, and Almost names who wants each movie. So they can see much of what the others want to watch, also of people who aren't their friends. The page says so before anyone starts or joins one, and next to the link.
  - It ends by itself 24 hours after it was started. Whoever started it can end it sooner, after a confirmation, and the others can leave it. Either way every friendship, mark and opinion stays as it was.
  - It holds up to 10 people, and one person can have 10 going that they started. Starting one while nobody has joined the last one opens that again, for another 24 hours.
- **R28**: Use the same mix and weights in a party. The page takes only the first eight cards of each answer there, because the others go on marking, so places 9 and 10 don't come up. The deck of a party starts with what the others in it want, then deals movies that everyone in it is likely to enjoy. Each person's taste is worked out as in R25, and a movie counts as much as it does for the one who likes it least. Add one quarter of the average only when the least preference is nonnegative. A movie that anyone in it has seen or turned down is left out without saying so or why. What the others turned down counts in no other way, and the cards give no reason as soon as somebody else is in it, also those that were dealt before. Marks made there are ordinary marks, saved to each person's own lists.
- **R30**: When everyone in a party wants the same movie, all of them read "It's a match!" at once:
  - Whoever swipes the party's deck or looks at its page sees it, with the movie, also when somebody else's swipe made the match. For that the page asks the API every 5 seconds, less often once nothing has happened for a while and the person hasn't done anything with the deck either, and not at all while it is out of sight.
  - It never ends the swiping: one tap goes on with the deck, another opens the matches. Someone who doesn't tap anything can go on swiping as well.
  - Each match is announced once. When somebody joins, the others also read what all of them want by then, because that person can have made the match before the page knew of them. Whoever joins finds those matches on the party's page.

Look
- **R16**: The app uses `shared/` for its header, theme switch and controls, gives them colours and a title font of its own, and works in both themes at 320 pixels wide and up. Controls are at least 44×44 pixels, and everything works with a keyboard and without gestures. With reduced motion set, cards change without flying off.
- **R17**: The page credits TMDB with its logo and the sentence "This product uses the TMDB API but is not endorsed or certified by TMDB."
- **R18**: CineVenn is made for a phone first, in Safari on an iPhone and Chrome on Android, and also works on a computer:
  - The four pages are in a bar at the bottom of the screen, within reach of a thumb and clear of the phone's own home bar.
  - At 375×667 and 390×844 in portrait the header, full card, five actions and bottom bar fit together without scrolling, also in a party. Give a long synopsis two lines in ordinary portrait view. Tap it or "More" to open the full text. Close returns to the same card without marking it. The same fits at 375×553, about what Safari leaves of a small iPhone's screen, with a smaller poster. See E31 for tighter spaces.
  - The card follows the finger and shows which mark it is about to get. Letting go too early puts it back. Swiping it never scrolls the page, reloads it or goes back in the browser. Lists scroll as usual.
  - Fields have text of at least 16 pixels, because an iPhone zooms in on smaller ones.
  - The invite link can be sent through the phone's own share menu, where it has one. Copying always works.
  - Google's window opens straight from the tap on the sign-in button, because phones block one that opens later.
- **R19**: CineVenn looks like a classic movie theater: red velvet, brass, warm bulbs and lit signs with narrow black capitals. The light theme is the lobby, the dark one the auditorium.
  - The header is a velvet curtain. The welcome page opens with a marquee that has the name and the sentence of R1, and the title of every other page but Swipe is a sign with bulbs around it.
  - The header is the same on every page, with "Ryan Kelley /" and the name. On Swipe Genre (initially "All genres") stands in it too, between the name and the theme switch. When all of that doesn't fit, the app's name is cut short first, as in the shared header. Use narrow capitals for the title and quieter type for the metadata. Beneath the synopsis put Undo, Not interested, Seen, Want to watch and Skip in that order with icons and labels. Give the middle three round controls with a muted cross, teal eye and accent bookmark. Keep Undo and Skip quieter. On phones in both themes, neither the poster nor the card has a frame. A soft shadow is fine. On a computer the poster keeps its brass frame and stands between two curtains. Each match is a ticket.
  - Its mark is two overlapping circles, as in a Venn diagram, drawn for this app in gold and cream on velvet. It is the page's icon and stands by the name on the welcome page. The example there shows the match where the circles overlap.
  - It is the style of such theaters in general. No theater company's name, logo or artwork is used.
- **R20**: Each match shows where to watch it in the United States: the services that stream it, then those that rent or sell it, with a link to TMDB's page about that. When there are none, it says that the movie isn't on a streaming service in the US right now. The Match page credits JustWatch, where TMDB gets this from.

## Decisions for the build

- Two parts in this folder: the page (Vite and TypeScript, as in `apps/nyc-golf`, served by GitHub Pages at `/cinevenn/`) and the API (Go, in `api/`, on Cloud Run). The API uses the standard library's HTTP router. Its only direct dependencies are the Firebase Admin and Firestore clients.
- The page uses Firebase only to sign in. Every list goes through the API, which checks the person's ID token on every request. `firestore.rules` denies all access from browsers.
- Email sign-in is Firebase's own, as in `apps/nyc-golf`, so only the page changes. The API reads the verified address from the ID token and doesn't care how the person signed in. Nothing has to be deployed by hand.
- A sign-in link leads back to the address the page is open at. It carries the invite code as a query parameter, because the link may be opened in another browser. The page then puts the invite back after the `#` and removes what the link added. The link never holds the email address: typing it is what protects someone who opens a link that another person asked for.
- The page keeps three more things in the browser's localStorage: the address a link was sent to, as `cinevenn-email`, until someone is signed in, that the guide is no longer needed, as `cinevenn-guide`, and the movies someone skipped, as `cinevenn-skipped-` and the person's id. It keeps the newest 1,000 skips, because each request for the deck names them all, and it keeps them after signing out. The API saves no skips, so another browser doesn't know of them. For as long as a tab is open, its sessionStorage has the party that the person swipes for there, as `cinevenn-party-` and the person's id, and the matches they have heard of, as `cinevenn-matches-` and that id, so that both survive a reload.
- Firebase offers email links only with password sign-in switched on. The page never uses passwords, but someone could make a password account through Firebase itself, even for another person's address. The API refuses it, because its address isn't verified. Once the address's real owner signs in, they get that same Firebase account, and Firebase's guide says it then removes the password and ends the sign-ins from before. ID tokens from before stay valid for up to an hour, but they still say that the address isn't verified. Whoever made the account could also have linked a Google account of another address to it. Firebase's guide doesn't name that case, so the page unlinks it as soon as a link by email has signed the owner in. Someone new joins only with an account that the same sign-in made, and that shows no later sign-in and no other address. The API asks Firebase about that with the person's own ID token and the page's public key, so it needs no rights to anyone's account. After a link by email the page knows from Firebase whether the account is new, and says so when it isn't. Any other account of someone new holds nothing of CineVenn's yet, so the API removes it and answers 401, and signing in again makes a new one. Right after Google's window the page does that by itself, once, with what the window gave it. A link works only once, so after one the page has to ask. Someone who signs in, doesn't join and later signs in anew goes through that too. When Google doesn't verify an address, the page removes the account that Google has just made, so that the link by email makes its own.
- An account belongs to the address it was made with (E17). The person's document has a fingerprint of that address, a SHA-256 of their Firebase id and the address, and the API compares it with the ID token on each request that needs an account. When they differ, it removes the Firebase account and answers 401, as for someone new. The person's own documents stay as they are.
- If Firebase refuses Google for an address that signs in by email, or doesn't take the address for verified after signing in with Google, the page says to use a link.
- CineVenn has its own Firebase project, because Cloud Run moves a project to the paid Blaze plan and the golf app must stay on Spark. The service runs with at most one instance, to limit cost.
- Anyone can sign up, so the API limits how much one person can ask for: 600 requests at once and 5 a second after that, which is more than swiping takes. A deck, a search or a list of well-known movies counts as 5, because each can ask TMDB for many things and everyone waits in the same line there. Each question to TMDB counts as 2 more, unless the answer is still kept or old details are fetched again. What a request reads from the database counts as well, 20 documents as one request. A long list can take more than the person has left. It still comes, and their next requests wait until the count is made up for. The count is kept in the server's memory, because there is only one server. It keeps one account from running up the bill or filling the line to TMDB. README.md also sets up a spending cap for Cloud Run.
- The API accepts pages only from `https://ryankelley7.github.io` and, outside production, localhost.
- The TMDB token exists only on the server, as the variable `TMDB_TOKEN`. The API is the only thing that calls TMDB. Posters load from TMDB's image address.
- Movie details are kept for at most 30 days and then fetched again. TMDB's terms allow 6 months at most. Marks store only the movie's TMDB id, the mark and its time.
- One document per person holds all their marks, up to 10,000, so a match reads one document per person instead of thousands. Changes to it run in a transaction.
- An opinion is saved as a kind of mark of its own, beside `seen` and in its place, because a second entry for each movie would take the document over Firestore's limit for its index. For whoever asks the API, all four mean that the movie was seen.
- A party is one document with the people in it and its invite code. It holds no marks, so ending it only deletes that document. One that is over counts as gone, and is deleted the next time somebody in it asks for their parties.
- A username is a document of its own that says whose it is, because that is what makes sure in Firestore that no two people get the same one. The person's own document has it too. An entry that the person's own document doesn't confirm counts as free, so an account that was deleted by hand holds no username.
- Requests are on the documents of both people, like friends. The one who turned a request down remembers whose it was, so that nobody can make it show again by taking it back and asking once more. That is forgotten when the two become friends, or when the one who turned it down asks the other.
- The page asks for a party's news instead of keeping a connection open, because Cloud Run charges for as long as one is open. That answer has only ids, so it reads two documents for each person in it, their name and their marks, and nothing about movies.
- The answers about taste are on the person's own document. They are the genres, and that the person was asked.
- TMDB filters the popular movies itself: `/discover/movie` with the region `US`, the ways to watch `flatrate|free|ads|rent` and a release date up to today. Looking at its website with the same filters on 2026-12-26, the 20 most popular movies had none that was only in theaters. With `buy` added, they had one that had come to theaters the day before.
- TMDB's popularity score follows what is new and looked at this week, so it says little about how many people know a movie. The number of people who rated it says more, so the previous deck asked for the popular movies in three steps: those with `vote_count.gte=1000` and `vote_average.gte=6.5`, those with `vote_count.gte=1000` and `vote_average.lte=6.5`, and those with `vote_count.lte=999`. On its website on 2026-12-27, 8 of the 20 most popular movies were outside the first step, such as "Ghost Soldier" and "Recep Ivedik 8". Around place 2,000 of the first step were still movies such as "The Maltese Falcon" and "A League of Their Own".
- For R25 draw candidates by lifetime votes, rating and current popularity, as well as genre and related picks. Include older titles outside the most popular results. Use the same release, US home and genre filters for all discovery queries. Deduplicate by TMDB id and keep the time, quota and cache limits. Scores and new inputs stay on the server. The page and API can change independently.
- The numbers in R25 were compared with [25,389 movies since 2000](https://huggingface.co/datasets/NdeyeAidaNdour/tmdb-movies-2000-2026) that somebody collected from TMDB in November 2026. By a sample of 2,100 of them, about 350 have at least 10,000 votes, such as "Edge of Tomorrow" and "Me Before You". Most of those are rated between 6.4 and 8 and have a popularity between 7 and 28. Only 14 of all had one above 166.
- The page puts Genre into the shared header by itself and takes it out again after Swipe, so `shared/` stays as it is. The page's first script is at its limit of 80,000 bytes (`tests/build.test.ts`). The build makes room for this change and doesn't raise the limit.
- Where a movie can be watched changes often, so it is kept for at most a day. The page asks for it after the matches are on the screen, so a slow answer never holds them up.
- TMDB reserves machine learning use, so the deck's order is the plain rules in R7, R25 and R28. No model is trained, and nothing goes to an AI service.
- Well-known movies are those with the most votes at TMDB: `/discover/movie` sorted by `vote_count.desc`, for each genre. Movies like one that someone liked come from `/movie/{id}/recommendations`, for the newest 3 that a person liked and the newest 3 that they want to watch, or more of one kind when there are fewer of the other. In a party they are shared out among the people in it, and for the others there the movies they want come first, because those show in the party and what they liked does not. Those can be ones that nobody can watch at home, so TMDB is asked about each before it is dealt, also for old ones. The answers are kept for a day.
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

A `Named` is `{ id, name }`, and with `username` as well where the table says so and the person has one.

A `Party` is `{ id, host, others, ends, invite? }`. `host` and each of the `others`, everyone in it but the person who asks, by name, are a `Named` with the username. `ends` is when it ends, as an ISO time. `invite` is the code in its link, only for whoever started it.

| Request | Answer |
| --- | --- |
| Any, without a valid token | 401 `sign-in` |
| Any, with an email address that isn't verified | 403 `invite-needed` |
| `POST /api/me`, and any that needs an account, from someone new whose Firebase account their sign-in didn't make | 401 `sign-in`. The API removes that account, and signing in again makes a new one (E20). When the sign-in is too long ago for that, it takes one more |
| Any that needs an account, when the Firebase account has another address than its person joined with | The same (E17) |
| Any but the joining ones, without an account | 403 `invite-needed`. The code is from when joining took an invite, and pages that are still open know it. It means that joining comes first |
| Any, from someone who asks too much | 429 `slow-down` |
| `GET /api/me?account=old` | The page adds `account=old`, which is optional, when Firebase knew the account before the link that signed the person in. It matters only for someone new. `{ id, name, username?, invite, friends: [Named], requests?: [Named], asked?: [Named], taste? }`. `invite` is the code in the invite link. `requests` are the newest 50 people who ask to be friends, and `asked` those whom this person has asked, both with their usernames and missing when there are none. `taste` is `{ genres: [ID] }` once the person has answered or skipped the questions |
| `POST /api/me` with `{ name, username?, invite? }` | Joins. A person's invite code connects them, and a party's code takes them into that. 201 with the same as `GET /api/me`. 400 `bad-name` or `bad-username`, 404 `invite-invalid`, 409 `already-joined`, `username-taken` or `party-full` |
| `PUT /api/me/username` with `{ username }` | 200 `{ username }`, in lower case and without an @ in front. 400 `bad-username`, 409 `username-taken` |
| `PUT /api/me/taste` with `{ genres: [ID] }` | 200 `{ genres }`. An empty list is an answer too. 400 `bad-genres` without a list, or for a genre that TMDB doesn't have |
| `GET /api/starters?genres=ID,ID&skip=ID,ID` | `{ movies }`, up to 12 well-known unmarked movies of different genres, two thirds of them from these genres, and none of those to skip. Both parameters are optional |
| `GET /api/invites/CODE` | `{ id, name, relation, party? }`, where `relation` is `none`, `self` or `friend`. `party` is `{ id, joined }` when the code is that of a party. Works before joining. 404 `invite-invalid` |
| `POST /api/invites/CODE/accept` | 200 `{ id, name, party? }` of the new friend, or of whoever started the party that the person is in now, and that party's id. 404 `invite-invalid`, 409 `own-invite` for a person's own code, or `party-full` |
| `POST /api/me/invite` | Replaces the code: 200 `{ invite }` |
| `GET /api/friends/ID` | `{ id, name, want, seen, bothSeen }`, each a list of movies. 404 `not-found` |
| `DELETE /api/friends/ID` | 204 |
| `POST /api/requests` with `{ username }` or `{ id }` | Asks someone to be friends. 200 with their `Named` and username, and `relation`, which is `asked`, or `friend` when they are one now because they had asked too, or were before. An id works only for someone in a party with this person. 404 `not-found`, 409 `own-username` or `too-many-requests` |
| `POST /api/requests/ID/accept` | 200 `{ id, name }` of the new friend. 404 `not-found` |
| `DELETE /api/requests/ID` | 204. Turns down the request of this person, or takes back the one that was sent to them |
| `GET /api/genres` | `{ genres: [{ id, name }] }` |
| `GET /api/deck?genre=ID&skip=ID,ID&party=ID` | `{ movies }`, up to 20 unmarked movies, for the party when one is named. All parameters are optional. A movie that comes from one of the person's own has `because` as well, `{ title, mark }` of that one, where `mark` is `liked` or `want`. 404 `not-found` for a party that is over or that the person isn't in |
| `GET /api/search?q=TEXT` | `{ movies }`, each with `mark` as well, which is `want`, `seen`, `no` or null, and with `opinion` if there is one |
| `GET /api/marks` | `{ want, seen, no }`, newest mark first. A seen movie has `opinion` as well if there is one, which is `liked`, `neutral` or `disliked` |
| `PUT /api/marks/ID` with `{ mark }` | `mark` is `want`, `seen` or `no`, or an opinion, which means seen as well. 200 `{ before }`, the mark that this one replaced or null. 400 `bad-mark`, 404 `not-found` for a movie TMDB does not have |
| `DELETE /api/marks/ID` | 204, also when there was no mark |
| `GET /api/matches?with=ID,ID` | `{ matches: [Movie], almost: [{ movie, wantedBy: [{ id, name }] }] }`. 400 `no-friends`, 404 `not-found` |
| `GET /api/parties` | `{ parties: [Party] }`, the newest first |
| `POST /api/parties` | 201 with the new `Party`, or 200 with the one that this person has started and nobody has joined. 409 `too-many-parties` |
| `GET /api/parties/ID` | The `Party`, with `matches` and `almost` as well. 404 `not-found` |
| `GET /api/parties/ID/news` | `{ others: [Named], matches: [ID] }`, the others with their usernames. 404 `not-found` |
| `DELETE /api/parties/ID` | 204. Ends it for everyone when this person started it, and otherwise takes them out of it |
| `GET /api/movies/ID/where` | `{ stream, rent, link }` for the US. `stream` lists the names of services with a subscription, free or with ads, and `rent` those that rent or sell it, each name once, in the order of TMDB's `display_priority`. `link` is TMDB's page, or null when there is nothing. 404 `not-found` |
| A deck, search, genre list, list of well-known movies or place to watch that needs TMDB while it is down | 503 `movie-data` |

The page has these addresses under `/cinevenn/`: `#/swipe`, `#/movies`, `#/friends`, `#/match`, `#/party/ID`, `#/taste`, `#/taste/ID` for someone new who goes on to that party, and `#/invite/CODE`. A party's link is an invite link with the party's code, so that it survives signing in the same way. The tests find controls by role and name:

- Welcome page: regions named "Example" and "How it works". The second has the headings "Mark movies", "Connect with friends" and "Find a match". For an invite link it contains the words "friend invited you". It has no `article`, which is for real movies.
- Navigation links: "Swipe", "My movies", "Friends", "Match", in a `nav` element.
- Joining: the fields "Your name" and "Your username", and the button "Join CineVenn".
- Signing in by email: the field "Or get a sign-in link by email" and the button "Email me a link". For a link opened in another browser: the field "Email address" and the button "Finish signing in".
- An invite, for someone who has joined: the button "Connect", or "Join the party" for the link of a party.
- Swipe: the movie is an `article` with its title as a heading. Buttons: "Want to watch", "Not interested", "Seen", "Skip", "Undo". Right arrow, left arrow and up arrow do the first three.
- Swipe has a combobox named "Genre" in the header. For truncated text "More" opens a dialog with "Close".
- The guide on the Swipe page: a `note` named "How to swipe", with the button "Got it" and no heading or other control of its own.
- After Seen, on the Swipe page: the movie's `article` says "How was it?", and the `group` of the buttons below it, usually named "This movie", has that name too. "Disliked it", "Neutral" and "Liked it" are there in the place of "Not interested", "Seen" and "Want to watch". Left arrow, up arrow and right arrow press them.
- Taste: buttons named after the genres, and for each movie "Disliked it", "Neutral", "Liked it" and "Haven't seen it".
- Friends: the field "Your friend's username" with the button "Send request", the buttons "Accept" and "No thanks" for each request, and the read-only field "Your invite link". The link in the bar is named "Friends", with the number of requests after it when there are any.
- Match: a checkbox per friend, with the friend's name, the button "Start a party", and regions named "Matches" and "Almost". The page of a party has these two regions too, the link "Swipe together", or "Start swiping" while nobody else is in it, the read-only field "Link to this party", and "End party" or "Leave party".
- The deck of a party, on the Swipe page: a link to the party with the names of the others and the number of matches, and the button "Just me", which goes back to the person's own deck.
- A new match in a party: a `dialog` named "It's a match!" with the buttons "Keep swiping" and "See all matches".
- Each match is a list item in the region "Matches", which holds its title and where to watch it. With nowhere to watch, it contains the words "isn't on a streaming service".
- An error is shown in an element with the role `alert`.

## Edge cases

- **E1**: A mark that can't be saved: the page says so, puts the movie back as it was and offers to try again. It never shows a mark that was not saved. On a slow connection a mark that gets no answer within 10 seconds is sent again for up to a minute before that, while the page says that the connection is slow and asks to keep it open. The marks made meanwhile wait behind it. As soon as something else that the person does waits for the marks, such as a list, a friend request or signing out, the page gives up after the try that is under way. A connection whose first try fails at once is reported at once.
- **E2**: TMDB is down or refuses: Swipe and search say movie data is unavailable right now. Lists and matches still work from saved details, and a movie without saved details shows as "Title unavailable" and can still be cleared.
- **E3**: The API is starting or unreachable: the page shows that it is loading, and after 10 seconds an error with a retry button.
- **E4**: An invite link that was replaced or never existed says it no longer works. One's own link says so. A link from someone already connected opens that friend's page.
- **E5**: The invite link survives signing in: someone who opens it signed out comes back to the same question. With a sign-in link this holds in whichever browser the link is opened.
- **E6**: No friends yet: Match explains that matching takes somebody else, leads to the Friends page, shows the invite link, and offers to start a party. Every other page works as usual. No matches: it says so and shows Almost, or suggests swiping if that is empty too.
- **E7**: The deck runs out for a genre: the page says so and offers all genres.
- **E8**: Asking the API for the lists of someone who is not a friend, or naming one in a match, is refused with the same answer as for a person who does not exist.
- **E9**: The sign-in expires while the page is open or before the next visit: the page says so, asks to sign in again and keeps its place. With a sign-in link it goes on once the link is opened in the same browser.
- **E10**: Two tabs or devices mark different movies at the same time: both marks are kept. For the same movie the later one wins.
- **E11**: Titles, names and descriptions containing HTML show as plain text.
- **E12**: Where to watch can't be loaded: the matches stay on the screen, and each one says that this is unavailable right now. No `alert` is shown for it.
- **E13**: A sign-in link that has expired, was used already, is incomplete or isn't the newest one sent to that address: the page says so and offers to send a new one. An invite that came with it is kept.
- **E14**: The address typed for a link isn't the one it was sent to: the page says so, and the link still works with the right address.
- **E15**: Someone who is signed in opens a sign-in link, such as an old one from their inbox: they stay signed in as they are and CineVenn opens, with the question about the invite if the link has one.
- **E16**: The email can't be sent, because the address isn't one, there is no connection, or Firebase's limit is reached: the page says which, keeps what was typed, and for the limit suggests Google.
- **E17**: Someone signs in with another address than the one they joined with: the page that asks for a name says which address is signed in and that an account belongs to the address it was made with, and offers to sign out. The same goes for a Firebase account that has another address than its person joined with: whoever signs in to it goes on as in E20, as someone new.
- **E18**: There is no card yet, because the deck is loading, empty or unavailable: the guide waits until there is one.
- **E19**: TMDB can't say right now whether a new movie that a friend wants can be watched at home: the deck leaves it out until TMDB can.
- **E20**: Someone else made a Firebase account for an address before its owner signs in for the first time: its password gets that person in nowhere, before or after. The owner joins as if the account had never been there, and nothing that the other person put into it shows, such as a name. After Google that takes nothing more from them. After a link by email the page asks for a second sign-in and says why. The same goes for someone who signed in themselves before and didn't join.
- **E21**: Someone new opens an invite link that no longer works, or the link of a party that is full: the page says so, and they can still join without it.
- **E22**: TMDB is down during the questions about taste: the page says so and offers to try again, and the person can go on to the deck. What they answered is kept.
- **E23**: An opinion can't be saved: the page says so and offers to try again, and the movie stays seen. When Seen itself could not be saved either, the movie goes back to the deck as in E1.
- **E24**: A party ends, or the person is taken out of it, while they look at it or swipe for it: the page says so, and the deck goes on with their own movies.
- **E25**: Someone opens a party's link and is in it already, or started it: its page opens. A link to a party that is over says that it no longer works.
- **E26**: A party has nobody but the person in it yet: its page says so and shows its link, and there are no matches. As soon as somebody joins, the page shows it by itself.
- **E27**: TMDB can't say which movies are like one that somebody liked, or fails for a part of it: the deck goes on with the rest. Only when nothing at all comes is it unavailable (E2).
- **E28**: Someone types a username that nobody has, their own, or that of a friend: the page says which. A username that is too short, too long or has other characters is refused with the rule. One that is taken is refused, also when two people choose it at the same moment.
- **E29**: Someone accepts a request that was taken back in the meantime: the page says that it is gone.
- **E30**: A party's news can't be fetched: the deck goes on, and the page asks again later without a word. The matches are on the party's page all the same.
- **E31**: Keep the placeholder for missing or broken art, omit absent text and offer More only for truncated text. For long titles, short screens, the guide or party strip, reduce poster size proportionally and shorten the preview as needed. Keep the full description reachable. Let long titles wrap or reveal them in details. "It's a match!" (R30) may lie over the poster until it is closed, because it comes by itself and would otherwise shrink the poster in the middle of a swipe. Keep the card in the same position and at the same size. The title and actions stay free. "Keep swiping" dismisses the ticket without marking or advancing the movie. Nothing else covers the artwork, and nothing blocks the actions.
- **E32**: If a place has no suitable movie, use the highest scoring remaining movie rated at least 6.5 within the language limit. If none fit, relax language first, then rating. Unknown language waits for that fallback. A missing or zero rating comes last of all (E33). Never relax R7, R28 or a skip, or repeat an id to fill an answer.
- **E33**: Missing votes or popularity count as zero. A missing or zero rating gets the neutral prior of 6.5 for scoring only, and its movie waits until no rated one is left. If a source fails, use the rest (E27).

## Out of scope

- Importing history from Netflix, HBO Max, Apple or Letterboxd. Netflix comes first when this is added: it offers a download for a profile. Its titles have to be matched to movies.
- Playing a movie together, chat, and voting. A party is for finding the movie.
- Learning from skips, from movies that were only looked at, or from what people outside someone's friends mark.
- Blocking a person, and looking people up in any way but by their exact username.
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
| R25, R28, E27 | Build tests of the order for made-up tastes: a liked genre, a disliked one, a movie like a liked one, a movie with several genres, the ten places in R25, tastes that are nearly the same in the personal places, recognition and adjusted ratings, movies seen without an opinion, somebody who turns down nearly everything, somebody new, a group whose tastes differ. After the API is deployed, look at the deck on the live site before and after a few marks |
| R27, R12, E24, E25 | Build tests on the emulators: starting, joining by link, who sees whom, ending by itself after 24 hours, leaving, ending by hand, removing a friend. Friends and marks are the same after it |
| R29, E28, E29 | Build tests on the emulators: usernames chosen, changed, taken and chosen by two at once, and requests sent, accepted, turned down, taken back and sent both ways |
| R30, E30 | Build tests with two people on the page: both read of the match, whoever made it |
| R3, R23, R24, R26, R27, R29, R30, E21 to E30, on the page | Build tests of what the page shows and does, and a look at each page in both themes on a phone and a computer |
| The limit for one person | Build test with a clock it can set |
| R5, R18, R19, E31 | Acceptance tests for full posters, frameless phone cards, ratings and More. Compare the three linked mockups with the page at 390×844, 375×667 and 375×553. Check both themes, the accent and source title, and that only the computer view keeps its brass frame. Check 320px width, landscape, desktop, safe areas, missing art, long titles, the guide, Seen and match news by hand. |
| R5, R25, R28, R30, E31 | Acceptance tests for both reasons between genres and synopsis, no private reason in a shared party, and a match ticket that leaves the card in place and the actions available on a short phone. |
| R25, R28, E32, E33 | Acceptance tests with made-up movies for the mix, score, language, age, fallback and party order. Build tests for boundaries, missing fields, ties, partial responses, duplicate sources and old titles outside today's popular results. |
| R18 | Acceptance tests for the bar, the fit, touch swipes and field size. Build tests for a swipe let go too early, the long description and the share menu. By hand on a real iPhone or Android phone, on the live site: signing in, swiping and sharing |
| E1, E2, E5, E8, E10, E11 | Acceptance tests |
| E2, a movie without saved details | Build test |
| E3, E6, E7, E9 | Build tests of what the page shows |
| E4 | Acceptance test for the API's answers, build test for what the page shows |
| Movie details older than 30 days are fetched again | Build test with a clock it can set |
| Production build without the live config | Build test: "CineVenn isn't open yet" and no sign-in |
| R21, E5, E13 to E15 | Build tests on the Auth emulator: a link signs in once, in the browser that asked and in another one, keeps the invite, and gives the same account as Google |
| R3, R21, E9, E13 to E17 | Build tests of what the page shows and says |
| E17, an account with another address | Build tests on the Auth emulator: whoever signs in to it starts as someone new |
| R2, E20 | Build tests on the Auth emulator: an account with a password opens nothing, before and after the address's owner joins, an account from before is gone after the first request with it, and a Google account linked to it leads elsewhere from then on. After Google the page goes on without asking. A link by email drops a Google account of another address from the account. The emulator doesn't end sign-ins from before as Firebase's guide describes, so no test covers that |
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
