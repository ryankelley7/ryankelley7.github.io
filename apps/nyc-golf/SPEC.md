# Spec: NYC Public Golf, with sign-in, sync, friends' records and trip costs

## Goal

Friends in a small invited group sign in, keep one record across their devices, and see each other's records: who has played each course, a leaderboard, and any one friend's list. Until now each record has lived only in its owner's browser, so the README's promise that friends can see each other's records was not yet true.

Nobody loses anything they have logged. The app still works in full without signing in, and a record already saved in a browser moves into its owner's account when they join. Someone who only wants to see the site can choose to look around, and then nothing can be changed or saved.

The app also answers three questions for a weekend morning: where can I play, how long is the drive, and what does the whole trip cost. It lists the 50 best ranked courses near New York City that anyone can book, and no others. Ryan asked for that on 2026-12-26: "this should really be a curated list of the top 50 max publicly playable courses in the nyc area", after removing "anything over 1.5 hours". That replaced the longer list of 205 courses, the choice of Saturday or Sunday and the ZIP code starting points, which were live for less than a day.

This spec keeps every requirement of the first milestone (the TypeScript, phone-first port of the prototype, live since December 2026) and changes only what sign-in and sync affect.

The regional map helps a golfer finish this same ranked 50. On 2026-12-27 Ryan approved a minimalist overview around NYC, with the scoreboard and List first, a direct View map shortcut and Grand Central estimates at launch. ZIP estimates are a later project.

## Requirements

Course data
- `src/courses.ts` lists 50 courses of 18 holes or more, ranked 1 to 50. `yards`, `slope` and `note` may be missing. `prototype/` stays unchanged.
- They were picked in this order from the 205 courses that the research audit of 2026-12-25 found open to the public:
  1. Leave out every course more than 90 minutes from Grand Central on a Saturday morning, by the app's own estimate. 146 were left.
  2. Rank those by published lists: Golfweek's state lists first (2026), then Golf Digest, then GolfPass Golfers' Choice 2026, then the 2025 and 2024 lists for courses on no newer one, each by place in its state. Courses with equal places keep the order the app began with, and one added later goes after them.
  3. Leave out Knoll West, which is on Golfweek's list, because members request times first and public weekend play is not confirmed.
  4. Stop at 50. The last nine places rest on the 2025 and 2024 lists, because the newer ones give only 41. Dunwoodie and Blue Hill, 23rd and 24th in New York in 2024, come next and just miss.
- `src/past-courses.ts` keeps the name and town of the 155 courses that were in the list before, by id. Between them, the two files know every id the app and the prototype ever used, because saved records are keyed by id. An id never changes and is never used for another course.
- `src/visits.ts` holds what a visit costs and how to book it, by course id, with the date it was checked. A course with no published weekend price has no price there, never 0. What could not be found is left out.
- `src/drives.json` holds the drive to each course: Saturday minutes, Sunday minutes, round-trip miles and round-trip tolls in cents.
- A test checks that ids are unique, ranks run 1 to 50 with no gaps, every course is on a published list and within 90 minutes on both days, every course has a name, town, region and link, no course is both in the list and among those that left it, every price is above 0 and has a source, and the drives cover exactly the courses in the list with sensible numbers.

Drives and costs
- Every drive starts from Grand Central, and the app calls it NYC everywhere, as Ryan asked. There is no other starting point and no choice of day.
- Every time is an estimate and is called one. It is the fastest route without traffic, scaled by distance to how long Uber and Lyft trips that left Midtown between 8 and 10 AM really took on weekends in April to June and August to October 2026, without holidays. Half of those trips fell within 10 to 20% of the typical time.
- A drive is shown as a range, for example "45–55 min". It covers the Saturday and the Sunday estimate, rounded outwards to 5 minutes, and is at least 10 minutes wide. Its upper end is never over 90 minutes. In a narrow table "min" may go onto a second line. Sorting and the closest course use the Saturday estimate, the slower of the two.
- The golf cost is the green fee and booking fee for an adult on a weekend morning, for someone who lives in New York City and has no county or town card. It is on foot where the course allows that and has a price for it, and otherwise with a share of a cart.
- The all-in cost adds round-trip tolls with a New York E-ZPass, the congestion charge when the trip ends in or crosses its zone, and fuel at 28 miles a gallon and $3.58 a gallon. Tolls and fuel are for one person in the list. A course's details also split them between two and four. The golf cost is never split. Food, parking, tips and range balls are not included.
- The list shows the all-in cost with the golf cost under it. A price that is not the course's own current one says "older price" or "unofficial price". A course with no price says "Price not published".

Record storage
- A person's record is saved in localStorage under the name `nyc-golf-record-v1`, as `{ "version": 1, "courses": { [courseId]: { "played": boolean, "rounds": [{ "id": string, "date": "YYYY-MM-DD", "score": number | null, "notes": string }] } } }`. Once the browser is linked to an account, the same value also holds `sync` (see Sync). Exports never include `sync`.
- All reads and writes go through one store module, `src/record.ts`. Rendering code does not touch localStorage directly.
- One validator decides what a well-formed record is, and loading, import and the round form all use it:
  - A round is valid when its date is a real calendar date written `YYYY-MM-DD`, on or after 1900-01-01 (future dates are allowed), its score is null or a whole number from 18 to 200, and its notes are a string. Missing notes become an empty string, notes are trimmed, and a missing score becomes null.
  - A course entry is valid when it is an object whose `played`, if present, is a boolean and whose `rounds`, if present, is an array of valid rounds. Missing `played` means false; missing `rounds` means none.
  - Unknown extra fields are ignored and not kept.
  - Every round has an `id`, so sync can tell two rounds apart. A round whose id is missing, is not a string of 1 to 64 characters, or repeats an earlier id in the same record gets a new random one instead of being rejected. Records and exports from before ids therefore still load, and the version stays 1. New ids are saved straight away.
- A course with at least one round is always played. Logging a round sets `played` to true, and loading or importing sets it for every entry that has rounds. Deleting rounds never clears it.
- Entries for course ids that are not in the course list are kept in storage, in exports and in the account. The stats out of 50 and the region counts ignore them. Those of courses that were in the list before are shown under it (see Course list), and a course that comes back gets its record back.
- When another tab changes the saved record, this tab reloads it and re-renders, keeping its filters, sort, open course and any friend's list it is showing. The exception is a tab holding changes it could not save: it keeps them and does not reload, so they stay on the page until it is closed, as its notice says. Its next change, and every sync, tries to save them again first, and adds them to what the other tab has saved. The one thing it never adds them to is a record that belongs to someone else: another person's, or the account's record when "Don't add it" replaced the one this tab was showing. They stay on the page then, and the notice says that the browser now holds someone else's record, that the changes are only on this page, and to export them. Whether a record nobody owned was added is read from the link, where "Add to my account" saves it as `added`. It is never guessed from what the records hold, so without it nothing is merged. A change made before this tab has heard what another tab saved is treated the same way.

Look
- The app looks like golf, and not like the home page or CineVenn. Ryan asked for that on 2026-12-26: "I actually do not want them to share the same styling. NYC Golf should be golf center styling". That replaced the one look for the whole site, chosen on 2026-12-22. Manual check: Ryan looks at both themes, on a phone and on a computer.
  - What has been played is on a scoreboard: deep green, with the numbers on white plates, standing on the mown grass at the foot of the landscape. When a notice, or the line naming a friend, comes between them, the board stands below that instead. The header and the head of the table are the same green.
  - The courses are scorecards: ruled boxes with their labels in a tinted band on a phone, and on a computer a table ruled both ways with every other row a shade darker, like mown strips. A course's rank on a phone, and a friend's place on the leaderboard, is a white number on a green sign.
  - Yellow is the colour of a pin flag, and marks the ring around a played logo and the chosen filter. Each region has a small flag in its own colour.
  - Titles, course names, numbers and buttons are in Barlow Condensed, a narrow typeface like that of road and park signs, and page and section titles are in capitals. Everything else is in the device's own font.
- The header, the light and dark switch and the controls still come from `shared/`, and behave as `shared/README.md` describes. The app gives the shared colours values of its own, apart from those of notices, and adds those of the scoreboard, its plates, the flags, the landscape and the logo tiles. They are defined once, for both themes, and nothing else in the app names a colour except its browser tab icon, which cannot read the page's colours.
- In both themes, text has a contrast of at least 4.5:1 against what is behind it, including the title and intro on the sky, the words on the scoreboard and the initials on a logo tile. The ring around a played logo, the slope bars, control edges and the regions' flags have at least 3:1. A test computes this from the colours. Logos keep their owners' colours and are exempt, because the course's name is always written beside its logo in the list.
- The top of the page is a drawn landscape, a green with a flag and the New York skyline, with the title and intro in its sky. It is a day scene in the light theme and a night scene in the dark one. It is decoration, so screen readers skip it, and no text overlaps anything drawn.
- Every course shows its logo on a tile, a rounded rectangle four units wide and three high, with the whole logo inside it and never stretched. Ryan chose the real logos on 2026-12-22.
  - A logo made for a light background sits on white. One made for a dark background sits on green: Bally's, Hominy Hill, Harbor Links, Centennial, SkyView, Ridgefield and Royce Brook. These two tile colours are the same in both themes, so every logo stays readable in both.
  - 25 of the courses have a logo of their own. 15 show the logo of whoever runs them: Crystal Springs Resort for Ballyowen, Crystal Springs, Wild Turkey and Black Bear; Somerset County Park Commission for Neshanic Valley, Spooky Brook and Quail Brook; Essex County for Francis A. Byrne and Hendricks Field; Monmouth County Park System for Hominy Hill; Golf Westchester for Hudson Hills; Mercer County Park Commission for Mountain View and both Mercer Oaks courses; and the university for Rutgers.
  - The other 10 show initials in the accent colour on a faint tint of it. A tile whose logo fails to load does the same. Initials are the first letters of the first two words of the course's name, leaving out "The", "at", "of", "Golf", "Club" and "Course". When one word is left, they are its first two letters. Letters keep the case they have in the name.
  - Except on the wall before its course is played, a logo is shown as its owner made it, apart from its size and the empty space around it. The two exceptions are Bally's and Rutgers, where only the name or letter at the start is kept, because the small text after it cannot be read at this size.
  - The files are kept in this app's folder and served from its own path, never from a course's site. Each is at most 18 KB and all of them together at most 540 KB. A logo is never drawn larger than 84×60 CSS pixels, half the size the files were fitted to. A logo loads only when it is about to scroll into view, and the page does not move when it arrives.
  - Which file and tile each course has is recorded in a module of its own, apart from the course's facts.
  - A test checks that every course either has a logo file or is one of the ten that show initials (Bethpage Red, Eisenhower Park – Red, Putnam County, Tamarack – West, Bowling Green, Farmstead, Hickory Hill, Fox Hollow, Berkshire Valley and Preakness Valley – West), that no logo file is unused, and that the sizes are within those limits. A region with no colour fails the typecheck.
  - Logos are decoration to a screen reader, which reads the course's name instead.
- On the scoreboard, a logo wall shows the top 50 tiles in rank order, whatever the filters are, ten to a row, or five below 640px. A course that has been played has its logo in full colour with a ring around the tile. The others are grey and faded, all on one plain grey-green tile. A logo made for a dark background is inverted there, so that it shows dark on that tile. Initials are never faded: before the course is played they are in the board's muted text colour on an unfilled tile, and once it is played they are on a white plate. The wall's heading is the number of courses played, for example "7 of 50 played", with the percentage next to it. The tiles are not buttons, and screen readers get the heading instead of 50 logos.
- In the list, a logo is always in full colour on its own tile, played or not.
- The logos are trademarks of the courses and the organisations that run them. The page says so below the data-source note: "Course logos belong to their owners. This site isn't affiliated with any course."
- Each slope number has a small bar under it, empty at 113 or below, the slope of a course of standard difficulty, and full at 155, the highest slope there is. A course with no slope has no bar.
- The app has its own icon in the browser tab, a yellow flag on a green.
- The look loads nothing from another site. Apart from the logos, the styles, the title font and the landscape add at most 60 KB to the page, compressed, of which the font is 19 KB.
- The light or dark choice is saved in localStorage under the shared style's key, `shared-theme`. It is the one key the app uses without owning it, and only the shared switch reads or writes it.

Page text
- The prototype's intro, storage and booking notice, and data-source note are kept. When the person is signed in and has joined, the storage notice says instead that the record is saved in their account and in this browser, and that the group can see it. The help text reads "Tap Mark played once you've played a course. Tap a course name for details and to log rounds." The intro says that these are the top 50 public golf courses within 1.5 hours of NYC, ranked from published lists, with the drive and the full cost. The data-source note says where the ranking, the drives and the prices come from, and that drives are estimates.

Course list (same features as the prototype)
- Courses that have left the list and are played in the record shown stand under it, by name, in a section headed "Played, no longer in the top 50". Each shows its name, town, record summary and rounds, and nothing there can be changed. The section is left out when there are none, and it also shows for a friend's record. The filters and search do not affect it.
- Stats ignore the filters and cover the 50 courses: courses played out of 50 with a percentage, as the logo wall's heading; top 10 and top 25 played counts; and the closest unplayed course by drive time, with its town and drive time. Ties for closest go to the better rank, and the stat reads "All done" when no course is left. Rounds logged also counts the rounds on courses that have left the list, and says under it how many of those have been played, when any have.
- Status filter: all, still to play, played.
- Region filter: an "All regions" chip first, then one chip per region, ordered by each region's best-ranked course. Each region chip shows its region's colour and played/total for that region.
- Search covers course name and town. It is case-insensitive, ignores leading and trailing spaces, treats a hyphen and an en dash as the same character, and treats a straight apostrophe (') and a curly one (’) as the same character.
- Two more filters set the longest drive (45, 60 or 75 minutes, compared with the upper end of a course's range) and the highest all-in cost ($75, $100, $150 or $200). A course with no all-in cost does not match a limit on it.
- The filters and search combine: a course is listed only if it matches all of them.
- Sorting is by rank, name, drive time, all-in cost, yards, slope or "your record".
  - The list starts sorted by rank, ascending. A newly chosen sort starts ascending, and choosing the active sort again reverses it.
  - Courses with no value for the sort key go last in both directions. Ties are broken by rank, ascending, in both directions.
  - "Your record" orders by number of rounds, with played-but-no-rounds between unplayed and one round, so ascending puts unplayed courses first.
  - The active sort and its direction are always visible.
- A count line shows "N of 50 courses", where N is the number of courses listed, including an open course kept in the list (see below). With a cost limit it adds how many courses that match everything else have no all-in cost.
- Each course's record summary matches the prototype: the number of rounds and the best score when it has rounds, "Played" when it is played with no rounds, and nothing otherwise.
- Course details:
  - Tapping a course name opens its details directly below it, and tapping it again closes them. Only one course is open at a time.
  - The details show rankings sources, back-tee yards and slope, the drive as a range and the round-trip miles, the golf cost on foot and with a cart, what the price covers, tolls and fuel, the all-in cost alone and shared by two and by four, where the price came from and when it was checked, access type and holes, who can play, how to book and how far ahead, resident rates, limits, singles, season, check-in and packages where known, a line naming what could not be found, note (if any) and website link.
  - Below those come the logged rounds, newest date first, with same-date rounds most recently logged first. Each round shows its score (or a dash), its date exactly as stored and its notes. With no rounds, the details say "No rounds logged yet."
- An open course stays in the list until it is closed, even if logging a round or toggling played means it no longer matches the filters. Changing a filter or the search closes it if it no longer matches.
- One tap on a course's toggle marks it played or unplayed. The toggle is a button that reads "Mark played", or "✓ Played" once the course is played.
- Logging a round takes a date (defaults to today's local date), an optional score and optional notes. Logging marks the course played, resets the form to its defaults (date back to today, score and notes empty) and keeps the details open.
- Deleting a round asks for confirmation first. The question gives the round's date, and its score when it has one, so two rounds on one date can be told apart.
- A tap acts on what the page shows. If a sync or another tab has already deleted that round, or changed that played mark, the page is only brought up to date, and no other round or mark is touched. What a sync reads from another tab is shown at once, before the account answers.
- Export downloads the whole record as JSON, including entries for courses not in the list. The file is named `nyc-golf-record-YYYY-MM-DD.json` with today's local date.

Regional map
- List is the initial view. View map under the intro jumps straight to The courses, without changing sign-in, browsing or filters. List and Map beside that heading switch between two views of the same results. Keep search and Still to play easy to reach, fold secondary controls in map mode and show the active filters and sort. A count always counts courses.
- Use the same list, including the open-course exception, sort, search, region, status, drive and rounded solo budget. A cap excludes unknown totals and reports how many. Offer Clear budget in one tap. In the list, clearing filters moves focus to the course count, never to a menu, because an iPhone would open it. Distinguish an empty search from finishing all 50, and offer a way back to all courses. Filtering never changes the scoreboard.
- Show a quiet regional outline with water, a few labels and a distinct NYC origin. The map pans, supports pinch and keyboard zoom, has zoom buttons and Fit results. Fit the matches on first use and on a changed search or filter. Panning alone never filters. Retain the view across List, details, theme changes and ordinary record updates.
- Each ranked ID has a reviewed approximate regional position and a facility, separately from scores, travel and prices. Use a white rank sign for an unplayed course and yellow with a check for played. A stacked sign is yellow with a check once every matching layout there is played. An accessible name gives rank, course and status. Nearby signs group into circles with a course count. Tap to zoom, then choose by name if signs still overlap. A stacked sign at one facility opens a chooser directly. Only matching layouts appear. Bethpage, Crystal Springs and Mercer Oaks each have two distinct records.
- A tap opens a compact scorecard below the map on phones or beside it with room. Show rank, name, town, access, played status and record summary, NYC weekend drive estimate, golf fee and solo trip estimate, retaining missing, older and unofficial price warnings. View details uses the existing details and editor. A clear way back returns to the selected layout. Previewing another course is separate from opening it.
- Keep the map read-only. Use the displayed record, including a friend's, and refresh marks after record changes. Preserve the friend banner and restrictions. Map actions alone never write a record. Keep one editor and preserve half-typed values through map switches, theme and resize for the same player and open course. Restore focus and position on return. Respect existing record changes, including leaving a draft behind when switching to a friend or looking around.
- Load the map library and geography only on demand from the app's base path. Aim for at most 150 KB compressed for those resources. Keep the style budget, both golf themes, visible credits, 44 px controls and accessible names. Support keyboard use and reduced motion. No external tile calls, GPS prompt, new persistence or private data in URLs.

Phone-first layout
- Below 768px wide, the course list shows as stacked cards. Each card shows the logo, name, town, access type, rank, drive, all-in cost, yards and slope, record summary and the played toggle.
- Below 768px, sorting is a `<select>` with the seven sort options. Next to it, a button reverses the direction. The button shows the current direction (for example "↑ Ascending"), and its accessible label says the same.
- At 768px and wider, the list is a table with sortable column headers, and the active header shows ↑ or ↓. Each row has the logo beside the name, the town and access type under it, and the played toggle at the end.
- At every width, every interactive control is at least 44×44 CSS pixels, because a phone turned sideways can be 768px or wider and gets the table. That covers the played toggle, course names, sortable column headers, chips, buttons, the sort select and direction button, the search box, the drive and cost filters, the round form's fields, the delete-round control and the website link.

Fixes over the prototype
- Import validates the whole file with the record validator before using it.
  - It accepts a version-1 record or the prototype's unversioned export (`{ [courseId]: { played, rounds } }`), converting the latter to version 1.
  - Before replacing the current record, it asks for confirmation. The prompt gives the counts after conversion: how many listed courses will be marked played, how many rounds those courses hold, and how many entries are for courses not in the top 50 (these are kept).
  - An invalid file shows an error saying what was wrong and leaves the current record unchanged. Cancelling the confirmation also leaves it unchanged, with no error.
- Saved data that is not valid JSON, or that fails the record validator, does not crash the app.
  - The app copies the unreadable data to `nyc-golf-record-v1-corrupt-` followed by an ISO timestamp, so an earlier copy is never overwritten. It then saves an empty record in its place and starts with that.
  - If the copy cannot be written, the app does not save over the unreadable data for the rest of the session, and it says that changes will not be saved.
  - While any such copy exists, every page load shows a warning with buttons to download each copy as a file or to delete it after a confirmation. The warning goes away once every copy is deleted.
- A course that has rounds cannot be unmarked as played. Tapping its toggle shows a message (an alert is fine) saying its rounds must be deleted first. This stops the prototype's inconsistent state where a course showed rounds but counted as unplayed.
- The round form is checked in code with the round validator, not only by the browser. A missing or invalid date, or a score that is not a whole number from 18 to 200, is rejected with a message, and the round is not saved.
- Every control works from the keyboard and has an accessible name, so the app also works with a screen reader:
  - Course names that open details are real buttons that report whether the details are open.
  - Sortable column headers contain buttons, and the active column reports its sort direction. Filter chips report which one is selected.
  - Import is a focusable button that opens the file picker.
  - The played toggle's label starts with the words on it, then names the course: "Mark played: Rock Spring", or "Played: Rock Spring" once it is played. Each delete-round control's label names the round's date.
- All course and record text is HTML-escaped when rendered, including notes and imported data.

Signing in
- Signing in is optional. Signed out, the app does everything it did before, and nothing leaves the browser, unless the person has chosen to look around (see Looking around).
- A Friends section sits between the stats and the course list. Signed out, it says what signing in gives, and offers "Continue with Google", an email field that sends a sign-in link, and "Skip signing in, just poke around". There are no passwords.
- Google sign-in uses a popup. The Firebase code loads after the first render, and the sign-in controls stay disabled until it is ready, because a phone browser blocks a popup that does not open directly from a tap. For the same reason, on phones and in Safari, Firebase fetches Google's sign-in script and a hidden page from the project's `firebaseapp.com` address when it loads. That sends nothing from the record.
- Email sign-in sends a link to the address typed. The app keeps that address in localStorage as `nyc-golf-email-v1` until sign-in finishes, so opening the link in the same browser signs the person in with no more typing. Opened in another browser, the app asks for the address again. The link's parameters are removed from the page address once used.
- The same email address gives the same account through Google or a link. If Firebase refuses Google because the address already signs in by link, the app says to use an email link instead.
- The person stays signed in on that browser until they sign out.
- Nothing in sign-in or sync depends on the host. Email links return to whatever address the app is open at, the site's address is not written into the sign-in code, and a new address needs only an entry in Firebase's authorized domains. The same build works on GitHub Pages and on Vercel.
- The project stays on Firebase's free Spark plan, which sends at most 5 sign-in emails a day for the whole project. Google is therefore the first, larger option. When the limit is reached, the app says that no more sign-in emails can be sent today and suggests Google.

Looking around
- "Skip signing in, just poke around" folds the Friends section down to its heading, one short line and a "Sign in" button. The line says that nothing is saved while looking around, and that signing in keeps a record and shows friends' records. Focus and the page move to "The courses" heading.
- Looking around is look-only. Searching, filtering, sorting, opening courses and following links work as usual. A course cannot be marked played, a round cannot be logged or deleted, and nothing can be imported. The list is drawn as a friend's is, with plain text in place of the played buttons, and without the line that names a friend. A tap on a control that is out of date changes nothing either.
- Nothing is written to the record, not even the ids and copies that loading a record can save. A record this browser already holds is never changed, moved or deleted. It is shown, and Export is there whenever it holds anything. Copies of records can be downloaded but not deleted. Changes that could not be saved earlier stay on the page. A half-typed round goes, as it does when a friend's list is opened.
- The storage notice says that nothing is saved while looking around, and that a record already here stays as it is.
- "Sign in" ends looking around: the full choices come back, focus moves to the first of them that can be used, and the signed-out app is as it was, with the record it holds.
- The choice is remembered in localStorage as `nyc-golf-browse-v1`, and applies from the first draw of the next visit. It is forgotten when the person signs in or presses "Sign in". Other tabs follow it both ways, except one where someone is signed in or signing in, which includes a Google window that is still open and a link being sent. Without storage it lasts until the page is closed.
- Opening a sign-in link, and an error while signing in, also end it, so they always show the full section. The one exception is a Google window left open or closed after choosing to look around: the person has given up on it, so its closing is not reported. If they finish signing in there after all, they are signed in.
- When a production build has no Firebase project, there is no Friends section, so there is no such button and a remembered choice is ignored.

Joining the group
- There is one group and one invite code. After signing in for the first time, a person enters the code and a name of 1 to 30 characters, prefilled from their Google account when there is one. Capital letters and surrounding spaces do not matter, in what is typed or in the stored code: the access rule lowercases and trims both before comparing them.
- The join form says, before anything is uploaded, that the group will see the person's name, played courses, and rounds with dates, scores and notes.
- Joining happens once per account. Signing in on another device goes straight to the group.
- A joined person can change their name in the Friends section. This never creates their record: if it is missing, the app goes back to the step that asks for the name, as when joining stopped halfway.
- Someone signed in without having joined sees no one's records, and their own stays only in their browser.

Moving an existing record into an account
- When a joined person signs in on a browser holding a record that is not linked to any account, the app shows how many played courses and rounds it holds and offers two buttons. Nothing syncs until one is chosen, and the question is asked again on the next visit if it was left unanswered.
  - "Add to my account" combines the two. A course is played if either says so. Rounds with the same course, date, score and notes are paired one to one and kept once, under the account's id, and every other round from both sides is kept.
  - "Don't add it" sets the browser's record aside as a copy, then replaces it with the account's record. It is for signing in on someone else's phone.
- The browser is linked without asking only when its record is empty, or has the same played marks and rounds as the account's.
- A record set aside is saved in localStorage under `nyc-golf-record-v1-replaced-` followed by an ISO timestamp. It is listed with buttons to download or delete it, like the copies of unreadable data. If the copy cannot be saved, nothing is replaced and the app says so.

Sync
- The browser's saved record stays what the page reads and writes, so every action works at once and offline. Sync copies changes to and from the account in the background.
- Sync runs when the page loads, within about 2 seconds of a change, when the page becomes visible again, when the connection returns, and from a "Try again" button after a failure. Closing the page before a sync loses nothing: it runs on the next visit.
- `sync` in the saved record holds the account's id, the person's name, when their record was created (its `createdAt`) and the courses as they were after the last sync. Until the account confirms a sync, it also lists the rounds and played marks that were sent, and after an import, a mark that says the account is still to be replaced. When the record had no owner until the person chose "Add to my account", it also holds `added`. A link saved without it still works. It is written in the same localStorage write as the record, so the two cannot disagree.
- `nyc-golf-owner-v1` separately holds the id and name of the person the browser's record belongs to. It is written when the browser is linked, so the app still knows whose record it is if `sync` is lost.
- Sync runs only when that owner is the person signed in and no question about the record is waiting for an answer. When a sync finishes, the app checks this again and re-reads the saved record before writing, so it never writes one person's result over another's record, or over a round another tab has just saved.
- Each sync compares the browser's record with that last-synced copy to find what changed here, then applies only those changes to the account's current record in one transaction:
  - Rounds added here are added, and rounds deleted here are removed, matched by id. Rounds added or deleted on another device stay added or deleted.
  - A course's played mark is taken from this browser only if it changed here since the last sync. A course with rounds is always played, and a mark that only follows from its rounds is not sent as a change of its own. A course stays played when its last round is deleted, as before.
  - The account keeps the ids of its last 1,000 deleted rounds, and a sync never adds a round with one of those ids. So running the same sync again after losing the reply to one that worked changes nothing more, even if another device has deleted the round in between.
  - Changes made while a sync is running are kept and go in the next one.
- The Friends section shows the state in words: synced, syncing, or not synced with the reason, and that changes are safe in this browser meanwhile.
- Importing a file while linked makes the account's record exactly what the file holds, at the next sync, whatever other devices have changed. The import confirmation says so. Rounds in the file are no longer counted as deleted, and rounds it replaces are.
- Signing out tries a last sync and keeps the record in the browser. If changes could not be synced, it asks first, and says they will sync the next time the same person signs in on this browser.
- When a different joined person signs in on a linked browser, the records are never combined. The app names whose record the browser holds and offers to switch to the new person's or to sign out again. Switching sets the old record aside as a copy, as above, if it has changes that were not synced.
- When a page's unsaved changes were made to a record the browser no longer holds, the Friends section says so and offers "Switch to my record". That keeps the page's record, with those changes, as a copy, and then shows the account's. The record the browser holds is not changed by them. If the copy cannot be saved, nothing is switched and the app says so.

Friends' records (joined people only)
- The leaderboard lists everyone in the group, including the person themselves, marked "you". Each row shows the name, courses played out of the top 50, top 25 played and rounds logged on any course. It is ordered by courses played, then top 25 played, then rounds, then name. People equal on all three numbers share a position.
- A course's details list the friends who have played it, by name, with the same summary the list uses ("2 rds · best 84", or "Played"). In the list, a course that friends have played shows how many.
- Tapping a friend in the leaderboard shows their record in the course list, the stats and the logo wall with its heading, under a line naming them with a "Back to my record" button. The page goes to that line, which then stays in view while the list scrolls. Filters, search and sort work as usual. Nothing in it can be changed: the played marks are plain text instead of buttons ("✓ Played" or "Not played"), and the round form, delete controls and import are hidden.
- Courses that are not in the list are treated as they are in the person's own record: the stats out of 50 ignore them, and those that were in the list before are shown under it.
- Friends' records are loaded when the page loads, when it becomes visible again at least a minute after the last load, and from a Refresh button. They are not saved in the browser.
- The new screens reuse the app's existing buttons, chips, cards and notices and add no new colors, so a restyle of the app covers them.
- Friends' names, notes and records are untrusted input. Each record goes through the record validator, and all text is HTML-escaped.

Focus in the Friends section
- When the person's own tap changes what the section shows, focus moves to what comes next, so a phone shows it and a screen reader reads it:
  - after signing in, the invite code field, or the section's heading for someone who has joined
  - after joining, the question about this browser's record with its buttons in view, or the heading when there is nothing to ask
  - on "Change name", the name field, and on "Cancel" or after saving, the "Change name" button
  - on "Send a new link", the email field
  - on "Try again" or after signing out, the first control of the next step, the question if there is one, or the heading
- Opening a sign-in link counts as the person's own tap. Any other page load, a sync in the background and another tab never move focus. Nor does anything here once the person has moved on to another part of the page: another part has focus, or their last tap or key press was there. Safari on an iPhone does not move focus to a button that is tapped, so focus alone does not tell.
- If the control that has focus goes away for any other reason, focus stays in the section.

Backend
- Firebase Authentication and Cloud Firestore on the Spark plan, called straight from the page, with no server code. It was already the project's stack, and it fits a static site: access rules run on Firebase's side. Supabase, the closest alternative, pauses a free project after a week without use, which a golf app would hit every winter.
- The free limits that matter are 50,000 document reads and 20,000 writes a day. A visit by one person in a group of ten reads about a dozen documents.
- The app uses Firestore's Lite client, which has no live updates. With sign-in it adds about 73 KB compressed, against about 182 KB for the full client.
- Three collections:
  - `config/invite` holds `{ code }`. Only Ryan can read or change it, in the Firebase console.
  - `members/{uid}` holds `{ code, joinedAt }`. A person creates their own by giving the right code, and only they can read it. Nobody can change or delete it from the app.
  - `records/{uid}` holds `{ name, record, deleted, createdAt, updatedAt }`. `createdAt` is set when the document is created and never changes, so a browser can tell that the document it synced with was deleted and created again. `deleted` is the list of deleted round ids, and after an import also a mark that the import arrived, and `record` is the same JSON the export writes, as text without line breaks. Members can read every record and write only their own. Keeping it as text means one format and one validator everywhere, and course ids that Firestore does not allow as field names, such as `__proto__`, survive.
- `firestore.rules` enforces all of that, plus a verified email address, the name length, a record of at most 250,000 characters, no extra fields, server-set times, and a `createdAt` that stays the same. Everything else is denied. Checks in the page are only for clear messages.
- Changing the code does not affect people who have already joined. To remove someone, Ryan deletes their `members` and `records` documents in the console and changes the code.
- The Firebase web config is committed in `src/auth/`, because it is public by design. The Firebase app is named `nyc-golf`. Firebase keeps the sign-in in two IndexedDB databases of its own, `firebaseLocalStorageDb` and `firebase-heartbeat-database`, whose names cannot be changed. With the shared style's `shared-theme`, they are the exceptions to the repo's rule that stored names start with the app's folder name. With an empty `apiKey`, a production build has no Friends section, loads no Firebase code, and works as it did before sign-in was added.

Checks
- `scripts/verify` also tests `firestore.rules` against the Firestore emulator, including every denial above. The emulator needs Java 25 on the machine that runs it, so CI installs it, and verify stops with a message saying so when it is missing.
- `npm run dev` uses the local emulators, never the live project, whatever mode it is started in. Only a production build uses the live project, `nyc-public-golf`. Its web config is in the code, so the Chrome that tests a production build can reach no address but this computer's own, and those tests fail if the page, opened signed out on a computer, asks for one.

Firebase setup (Ryan, before merge)
- The agent gives the steps and does not do them: create the project on the Spark plan, register the web app and share its config, turn on Google and email-link sign-in with one account per email address (the console offers email links only with email and password sign-in switched on, which the app does not use), add `ryankelley7.github.io` as an authorized domain (and the Vercel address when the site moves), create the Firestore database in a US East location, add `config/invite` with a random code of at least 12 characters (the rules cannot slow down guessing), and deploy the rules with `npx firebase deploy --only firestore`.
- Google's sign-in screen shows the project's `firebaseapp.com` name and the support email chosen in the console, so both should be ones Ryan is happy for friends to see.
- The rules must be deployed before the pull request is merged. Merging deploys only the page.

Hosting
- The app is served by GitHub Pages at `https://ryankelley7.github.io/nyc-golf/`, from `apps/nyc-golf/` in the `ryankelley7.github.io` repo. Vite builds it with the base path `/nyc-golf/`, so every asset loads from under that path. Ryan chose GitHub Pages over Firebase Hosting on 2026-12-17, because Firebase Hosting cannot serve a path on his site. Firebase is still the backend for sign-in and sync.
- The repo's deploy workflow, `.github/workflows/deploy.yml`, builds every app with `scripts/build-site`, which places this one at `/nyc-golf/`, and deploys the whole site to GitHub Pages on every push to main, once `ci` has passed there, one deploy at a time. Ryan approved deploys on merge on 2026-12-17. Manual check: after a merge, the deploy run in the repo's Actions tab succeeds.
- Writing that workflow is in scope and is not itself a deploy. The agent does not merge, run the workflow by hand or deploy any other way; the first deploy happens when Ryan merges the pull request. Ryan enables Pages with "GitHub Actions" as the source himself; the agent shows him the command or setting and does not run it.
- The app shares the `ryankelley7.github.io` origin, and so its localStorage, with the personal site and any other project served there. Every localStorage key the app stores starts with `nyc-golf-`, apart from the shared style's `shared-theme` (see Look), and it ignores storage changes to keys that are not its own.
- Ryan said on 2026-12-22 that the site will probably move to Vercel. On 2026-12-23 Ryan put the move off until further notice. A friend is already invited, so friends use this address. A browser keeps a separate record for each address, and signing in is what carries a record across: sign in at the old address, then at the new one. The old address therefore has to keep serving the app until everyone with a record there has signed in.
- GitHub Pages serves static files only. Compared with Firebase Hosting, that brings the limits below. Ryan accepted them on 2026-12-17 and will move the app to another host when one of them blocks a feature.
  - No redirect sign-in. Google sign-in by redirect fails in browsers that block third-party storage, such as Safari, unless the app runs on its Firebase auth domain, which needs Firebase Hosting. Sign-in uses a popup instead. `ryankelley7.github.io` must be one of Firebase Auth's authorized domains, and Google's sign-in screen names the project's `firebaseapp.com` domain, not Ryan's site. Email-link sign-in is unaffected.
  - No preview deploys. A pull request cannot be tried at its own URL before merge. It is checked locally with `npm run dev` (`npm run dev -- --host` opens it to a phone on the same Wi-Fi), and the live site changes only when main does.
  - No custom response headers, rewrites or redirects. A Content-Security-Policy would have to be a `<meta>` tag, and the app stays one page with no routes. GitHub sends `cache-control: max-age=600`, so after a deploy a phone can show the previous version for up to 10 minutes.
  - A public repository. Pages needs the repo to stay public on GitHub's free plan. The Firebase web config is public by design, so this exposes no secret.
  - Two deploy paths. The workflow deploys only the built site. Firestore rules are deployed separately with the Firebase CLI, by Ryan.
  - A shared origin. Every page on `ryankelley7.github.io`, including the personal site, can read this app's localStorage and Firebase's saved sign-in. Only Ryan's own code runs there.

## Edge cases

- With the current 50 and no open details, the 45, 60 and 75 minute limits give 6, 16 and 32. At 60 minutes and $150, 10 match and 3 lack prices. With only $75 selected no course matches and 17 lack prices. Clearing the cap restores all 50.
- Search for Bethpage, choose Red, see #6, $53 golf and $84 solo, open details and return without losing search or zoom. When Black alone has been played, Still to play shows only Red at that site.
- If a position is missing, keep that result in List and explain the gap. If the map fails to load, offer Retry and List. Empty results and a single site must still have usable controls.
- Imported file is not JSON, is JSON but not an object, has an unknown `version`, is version 1 without a `courses` object, or contains an entry or round that fails the validator. It is rejected with a message naming the problem, and the course id where there is one. The current record is unchanged.
- Imported file with no entries, or only entries for courses not in the list: accepted after confirmation (showing 0 played and 0 rounds), so an empty backup can be restored.
- Prototype export entry with `played: false` and at least one round: imported as played.
- Imported round with a null or missing score: kept with `score: null`.
- Round date in the future: allowed (the person may log a booked round).
- Search with no matches: the list is empty and the count reads "0 of 50 courses". A trailing space added by a phone keyboard still matches.
- Sorting by yards or slope where a course has null: that course goes last, whichever way the sort runs.
- Logging a round while "Still to play" is selected: the course stays open, listed and counted until it is closed or the filters or search change.
- Searching "Bally’s" with a curly apostrophe, as iPhones type it: finds Bally's Golf Links at Ferry Point.
- localStorage unavailable or full (for example private mode or quota exceeded): the app still renders. Saving shows a visible error that changes were not saved, and the in-memory record keeps working for the session.
- All 50 are played: the closest-unplayed stat reads "All done".
- A browser still holds the ZIP code that an earlier version saved as `nyc-golf-origin-v1`: it is ignored and left alone.
- A record holds played courses that have left the list: they stay in the record, are shown under the list, and do not count towards the 50.
- A record holds a course id the app has never had: it stays in the record and is not shown.
- Another page on `ryankelley7.github.io` writes its own localStorage key: this app does not reload or re-render. When the key is `shared-theme`, the colours change and nothing else does: the open course, the filters and anything typed in the round form stay.
- The theme is switched while a round is half typed: the same holds.
- Every course is played: every logo on the wall is in colour and its heading reads "50 of 50 played".
- A long course name wraps beside its logo, and the logo keeps its size.
- A logo file is missing or cannot be read: its tile shows the course's initials, and nothing else changes.
- Opening `https://ryankelley7.github.io/nyc-golf` without the trailing slash: GitHub Pages redirects to the slash form and the app loads. Manual check, again whenever the host changes: open that address.
- Google popup blocked, or closed before finishing: the app says so and stays signed out, and the buttons work again. In an in-app browser where Google refuses to sign people in, the message suggests opening the page in Safari or Chrome, or using an email link.
- Email link expired, already used, or opened with a different address: the app says which and offers to send a new one.
- Email link opened by a mail app in its own browser: the person is signed in there, not in the browser holding their record. The app shows the account's record, and the unlinked record is still offered when they sign in where it is saved.
- The question about an existing record is left unanswered: the browser's record keeps working and saving there, nothing syncs, and friends' records can still be seen.
- Wrong invite code, or no code set up yet: "That code didn't work", and nothing is uploaded.
- Joining stops halfway (code accepted, record not yet saved): the next visit asks only for the name and carries on.
- Firebase cannot be loaded or reached (offline, blocked by an extension, or over a free limit): the person's own record works as before. Friends' records already on the page stay, with a note that they could not be refreshed.
- The browser's record is missing or unreadable while linked, for example after clearing site data: the last-synced copy is not used, so nothing is taken as deleted, and the account's record is restored. Unreadable data is still copied aside first, as above.
- The account has no record while the browser is linked, or has one with a different `createdAt`, for example after Ryan removed someone who then joined again, or deleted only their record: this is not read as everything deleted, in any of their linked browsers. `sync` is dropped and the browser's record is offered as in "Moving an existing record".
- `sync` itself is malformed, or was dropped by an older version of the page still in the phone's cache: for the owner, the record goes through "Moving an existing record", so nothing logged is lost, but a round deleted on another device can come back. For anyone else, it is a different person's record, as under Sync.
- The same round deleted on one device and untouched on another: deleted. The same course marked played on one and not played on the other while both were offline: the later sync wins.
- The account's own record fails the validator: it is not overwritten, sync stops, and the app says so. Changes stay in the browser.
- A friend's record fails the validator: that friend's row says the record cannot be shown, and everyone else's still works.
- A record over 250,000 characters: it is not synced, and the app says why. The browser still saves it.
- The person was removed from the group: friends' records disappear, their own record stays in the browser, and the join form shows again.
- Two friends with the same name: both are listed.
- The app is opened at an address that is not an authorized domain: signing in fails with a message saying it does not work at this address, and the browser's record works as before.
- Looking around in a browser that already holds a record: the record is shown and can be exported, and what is stored stays the same to the byte, also after a reload and after "Sign in". A record that cannot be read is left alone too, with a notice that says it exists and stays as it is, and is copied aside as usual once looking around ends.
- No friends have joined yet: the leaderboard shows only the person, and says how to invite others.

## Out of scope

- Moving the site to Vercel, its preview deploys, and serving Firebase's sign-in pages from the site's own address so that Google's screen names it. Those come with the move.
- More than one group, roles, or managing the code and members inside the app. Ryan uses the Firebase console.
- Leaving the group or deleting an account from the app. Ryan does it in the console when asked.
- Hiding notes, single rounds or a whole record from the group.
- Live updates while the page is open, notifications, comments and reactions.
- Passwords, phone sign-in, Apple sign-in, and redirect sign-in.
- Firebase features that need the paid Blaze plan, including Cloud Functions. Firebase Hosting is not used.
- Linking the app from the personal site (`apps/toastsite/`). That is a separate pull request, after Ryan has checked the deployed app.
- Reading the prototype's saved localStorage data. The new app runs on a different origin, so moving data means export and import.
- Editing a logged round in place (delete and re-add instead).
- Editing courses in the app.
- Live traffic, starting points other than Grand Central, a choice of day, and the drive home.
- Choosing where the person lives for resident rates. The details say what residents pay.
- Checking tee times, and updating prices by itself. Most courses set new prices in March, so late March is the time to check them again.
- Offline support or installing as an app (PWA).
- Asking each course for permission to show its logo. If an owner objects, its logo is taken out and the tile shows initials.
- Photos and maps of the courses. The regional overview above is the only exception. Hole layouts, navigation and unverified directions stay out of scope.

## Definition of done

- [ ] Every requirement has a test or a stated manual check.
- [ ] `./scripts/verify` passes and its output is shown.
- [ ] The diff has been reviewed against this spec in a fresh context.
- [ ] Before merge, done by Ryan: the Firebase setup above, with the rules deployed.
- [ ] After merge, checked by Ryan on a phone at `https://ryankelley7.github.io/nyc-golf/`, because real sign-in works only on the live address: the record already there is offered and kept, Google and an email link both sign in to the same account, and a friend with the invite code sees Ryan's record and Ryan sees theirs.
- [x] First milestone, after merge, checked by Ryan: Pages is enabled and the app works at `https://ryankelley7.github.io/nyc-golf/` on his phone.
- [ ] After the list is cut to 50, checked by Ryan: on a phone, the drive ranges look right for three familiar courses, and the saved record is unchanged.
- [x] After the shared style merges, checked by Ryan: both themes and the switch look right on his phone and his computer. Ryan said on 2026-12-22 that it "looks good!".
- [ ] After the golf look merges, checked by Ryan: both themes look right on a phone and a computer.
- [ ] Manual regional map check at 320, 390, 768 and 1280 px in both themes. Check the shortcut, marker selection, shared sites, touch targets, keyboard and screen reader labels, focus return, a draft round, read-only views, failure recovery, and no new outside requests.
