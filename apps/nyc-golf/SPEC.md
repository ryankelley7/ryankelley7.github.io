# Spec: Port the prototype to TypeScript, phone-first, with small fixes

## Goal

Rebuild the prototype in `prototype/` on the project stack (TypeScript, Vite, Vitest) so it is tested and works well on a phone, and fix its known rough edges. Records stay in the browser for now. This gives sign-in and sync, the next spec, a clean, typed base to build on.

The app goes online at its own path on Ryan's site, `https://ryankelley7.github.io/nyc-golf/`, so he can check it on his phone before his personal site links to it.

## Requirements

Course data
- The 50 courses in `prototype/courses.js` are copied into a typed module, `src/courses.ts`, with the same fields and values, except for website links found since to be wrong, which are corrected in `src/courses.ts` only. `prototype/` stays unchanged. A `Course` type describes them: `yards` and `slope` may be null, and `note` is optional.
- A test checks that course ids are unique, ranks run 1–50 with no gaps, and every course has a name, town, region and drive time.

Record storage
- A person's record is saved in localStorage under the name `nyc-golf-record-v1`, as `{ "version": 1, "courses": { [courseId]: { "played": boolean, "rounds": [{ "date": "YYYY-MM-DD", "score": number | null, "notes": string }] } } }`.
- All reads and writes go through one store module, `src/record.ts`. Rendering code does not touch localStorage directly.
- One validator decides what a well-formed record is, and loading, import and the round form all use it:
  - A round is valid when its date is a real calendar date written `YYYY-MM-DD`, on or after 1900-01-01 (future dates are allowed), its score is null or a whole number from 18 to 200, and its notes are a string. Missing notes become an empty string, notes are trimmed, and a missing score becomes null.
  - A course entry is valid when it is an object whose `played`, if present, is a boolean and whose `rounds`, if present, is an array of valid rounds. Missing `played` means false; missing `rounds` means none.
  - Unknown extra fields are ignored and not kept.
- A course with at least one round is always played. Logging a round sets `played` to true, and loading or importing sets it for every entry that has rounds. Deleting rounds never clears it.
- Entries for course ids that are not in the course list are kept in storage and in exports, but the list, stats and region counts ignore them. A course that is removed from the data file and later restored gets its record back.
- When another tab changes the saved record, this tab reloads it and re-renders, keeping its filters, sort and open course. The exception is a tab holding changes it could not save: it keeps them and does not reload, so they stay on the page until it is closed, as its notice says.

Look
- The app uses the shared style in `shared/`: its colours, fonts, header, buttons, chips, fields and cards, and its light and dark themes with the switch. `shared/README.md` describes how they behave. Manual check: Ryan compares both themes, on a phone and on a computer, with the [mock-up](https://claude.ai/artifact/YRy5XG63dwCMMe9yT6HmHK).
- The app adds only colours the shared style has no use for: one for each region, those of the landscape, and those of the logo tiles. They are defined once, for both themes, and nothing else in the app names a colour except its browser tab icon, which cannot read the page's colours.
- In both themes, text has a contrast of at least 4.5:1 against what is behind it, including the title and intro on the sky and the initials on a logo tile. The ring around a played logo and the slope bars have at least 3:1. A test computes this from the colours. Logos keep their owners' colours and are exempt, because the course's name is always written beside its logo in the list.
- The top of the page is a drawn landscape, a green with a flag and the New York skyline, with the title and intro in its sky. It is a day scene in the light theme and a night scene in the dark one. It is decoration, so screen readers skip it, and no text overlaps anything drawn.
- Every course shows its logo on a tile, a rounded rectangle four units wide and three high, with the whole logo inside it and never stretched. Ryan chose the real logos on 2026-12-22.
  - A logo made for a light background sits on white. One made for a dark background sits on green: Bally's, Union Vale, Morgan Hill, Hominy Hill, Harbor Links, Centennial, SkyView, Casperkill, Ridgefield and Royce Brook. These two tile colours are the same in both themes, so every logo stays readable in both.
  - 35 courses have a logo of their own. 13 show the logo of whoever runs them: Crystal Springs Resort for Ballyowen, Crystal Springs and Wild Turkey; Somerset County Park Commission for Neshanic Valley, Spooky Brook and Quail Brook; Essex County for Francis A. Byrne and Hendricks Field; Monmouth County Park System for Hominy Hill; Golf Westchester for Hudson Hills; Mercer County Park Commission for Mountain View; and the university for Yale and Rutgers.
  - Bethpage Red and Eisenhower Park – Red have no usable logo, so their tiles show initials in the accent colour on a faint tint of it. Any other tile whose logo fails to load does the same. Initials are the first letters of the first two words of the course's name, leaving out "The", "at", "of", "Golf", "Club" and "Course". When one word is left, they are its first two letters. Letters keep the case they have in the name.
  - Except on the wall before its course is played, a logo is shown as its owner made it, apart from its size and the empty space around it. The two exceptions are Bally's and Rutgers, where only the name or letter at the start is kept, because the small text after it cannot be read at this size.
  - The files are kept in this app's folder and served from its own path, never from a course's site. Each is at most 18 KB and all of them together at most 540 KB. A logo is never drawn larger than 84×60 CSS pixels, half the size the files were fitted to. A logo loads only when it is about to scroll into view, and the page does not move when it arrives.
  - Which file and tile each course has is recorded in a module of its own, because `src/courses.ts` has to match the prototype.
  - A test checks that every course either has a logo file or is one of the two that show initials, that no logo file is unused, and that the sizes are within those limits. A region with no colour fails the typecheck.
  - Logos are decoration to a screen reader, which reads the course's name instead.
- Below the landscape, a logo wall shows all 50 tiles in rank order, whatever the filters are, ten to a row, or five below 640px. A course that has been played has its logo in full colour with a ring around the tile. The others are grey and faded, all on one plain tile, near-white in the light theme and mid-grey in the dark one. A logo made for a dark background is inverted there, so that it shows dark on that tile. Initials are never faded: before the course is played they are in the muted text colour on an unfilled tile. The wall's heading is the number of courses played, for example "7 of 50 played", with the percentage next to it. The tiles are not buttons, and screen readers get the heading instead of 50 logos.
- In the list, a logo is always in full colour on its own tile, played or not.
- The logos are trademarks of the courses and the organisations that run them. The page says so below the data-source note: "Course logos belong to their owners. This site isn't affiliated with any course."
- Each slope number has a small bar under it, empty at 113 or below, the slope of a course of standard difficulty, and full at 155, the highest slope there is. A course with no slope has no bar.
- The app has its own icon in the browser tab, a flag on a green.
- The look loads nothing from another site. Apart from the logos, the shared style and landscape add at most 60 KB to the page, compressed, of which the title font is 41 KB.
- The light or dark choice is saved in localStorage under the shared style's key, `shared-theme`. It is the one key the app uses without owning it, and only the shared switch reads or writes it.

Page text
- The prototype's intro, storage and booking notice, and data-source note are kept. The help text reads "Tap Mark played once you've played a course. Tap a course name for details and to log rounds." The detail view keeps the "(no traffic)" qualifier on the drive time.

Course list (same features as the prototype)
- Stats cover all 50 courses and ignore the filters: courses played out of 50 with a percentage, as the logo wall's heading; top 10 and top 25 played counts; rounds logged; and the closest unplayed course by drive time, with its town and drive time. Ties for closest go to the better rank, and the stat reads "All done" when no course is left.
- Status filter: all, still to play, played.
- Region filter: an "All regions" chip first, then one chip per region, ordered by each region's best-ranked course. Each region chip shows its region's colour and played/total for that region across all courses.
- Search covers course name and town. It is case-insensitive, ignores leading and trailing spaces, treats a hyphen and an en dash as the same character, and treats a straight apostrophe (') and a curly one (’) as the same character.
- The status filter, region filter and search combine: a course is listed only if it matches all three.
- Sorting is by rank, name, drive time, yards, slope or "your record".
  - The list starts sorted by rank, ascending. A newly chosen sort starts ascending, and choosing the active sort again reverses it.
  - Courses with no value for the sort key go last in both directions. Ties are broken by rank, ascending, in both directions.
  - "Your record" orders by number of rounds, with played-but-no-rounds between unplayed and one round, so ascending puts unplayed courses first.
  - The active sort and its direction are always visible.
- A count line shows "N of 50 courses", where N is the number of courses listed, including an open course kept in the list (see below).
- Each course's record summary matches the prototype: the number of rounds and the best score when it has rounds, "Played" when it is played with no rounds, and nothing otherwise.
- Course details:
  - Tapping a course name opens its details directly below it, and tapping it again closes them. Only one course is open at a time.
  - The details show rankings sources, back-tee yards and slope, drive time and miles from Greenpoint, access type and holes, note (if any) and website link.
  - Below those come the logged rounds, newest date first, with same-date rounds most recently logged first. Each round shows its score (or a dash), its date exactly as stored and its notes. With no rounds, the details say "No rounds logged yet."
- An open course stays in the list until it is closed, even if logging a round or toggling played means it no longer matches the filters. Changing the status filter, region filter or search closes it if it no longer matches.
- One tap on a course's toggle marks it played or unplayed. The toggle is a button that reads "Mark played", or "✓ Played" once the course is played.
- Logging a round takes a date (defaults to today's local date), an optional score and optional notes. Logging marks the course played, resets the form to its defaults (date back to today, score and notes empty) and keeps the details open.
- Deleting a round asks for confirmation first.
- Export downloads the whole record as JSON, including entries for courses not in the list. The file is named `nyc-golf-record-YYYY-MM-DD.json` with today's local date.

Phone-first layout
- Below 640px wide, the course list shows as stacked cards. Each card shows the logo, name, town, access type, rank, drive, yards and slope, record summary and the played toggle.
- Below 640px, sorting is a `<select>` with the six sort options. Next to it, a button reverses the direction. The button shows the current direction (for example "↑ Ascending"), and its accessible label says the same.
- At 640px and wider, the list is a table with sortable column headers, and the active header shows ↑ or ↓. Each row has the logo beside the name, the town and access type under it, and the played toggle at the end.
- At every width, every interactive control is at least 44×44 CSS pixels, because a phone turned sideways is 640px or wider and gets the table. That covers the played toggle, course names, sortable column headers, chips, buttons, the sort select and direction button, the search box, the round form's fields, the delete-round control and the website link.

Fixes over the prototype
- Import validates the whole file with the record validator before using it.
  - It accepts a version-1 record or the prototype's unversioned export (`{ [courseId]: { played, rounds } }`), converting the latter to version 1.
  - Before replacing the current record, it asks for confirmation. The prompt gives the counts after conversion: how many listed courses will be marked played, how many rounds those courses hold, and how many entries are for courses not in the list (these are kept but not shown).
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

Hosting
- The app is served by GitHub Pages at `https://ryankelley7.github.io/nyc-golf/`, from `apps/nyc-golf/` in the `ryankelley7.github.io` repo. Vite builds it with the base path `/nyc-golf/`, so every asset loads from under that path. Ryan chose GitHub Pages over Firebase Hosting on 2026-12-17, because Firebase Hosting cannot serve a path on his site. Firebase is still the backend for sign-in and sync in later specs.
- The repo's deploy workflow, `.github/workflows/deploy.yml`, builds every app with `scripts/build-site`, which places this one at `/nyc-golf/`, and deploys the whole site to GitHub Pages on every push to main, one deploy at a time. Ryan approved deploys on merge on 2026-12-17. Manual check: after a merge, the deploy run in the repo's Actions tab succeeds.
- Writing that workflow is in scope and is not itself a deploy. The agent does not merge, run the workflow by hand or deploy any other way; the first deploy happens when Ryan merges the pull request. Ryan enables Pages with "GitHub Actions" as the source himself; the agent shows him the command or setting and does not run it.
- The app shares the `ryankelley7.github.io` origin, and so its localStorage, with the personal site and any other project served there. Every key the app stores starts with `nyc-golf-record-v1`, apart from the shared style's `shared-theme` (see Look), and it ignores storage changes to other keys.
- GitHub Pages serves static files only. Compared with Firebase Hosting, that brings the limits below. Ryan accepted them on 2026-12-17 and will move the app to another host when one of them blocks a feature.
  - No redirect sign-in. Google sign-in by redirect fails in browsers that block third-party storage, such as Safari, unless the app runs on its Firebase auth domain, which needs Firebase Hosting. Sign-in uses a popup instead. `ryankelley7.github.io` must be one of Firebase Auth's authorized domains, and Google's sign-in screen names the project's `firebaseapp.com` domain, not Ryan's site. Email-link sign-in is unaffected.
  - No preview deploys. A pull request cannot be tried at its own URL before merge. It is checked locally with `npm run dev` (`npm run dev -- --host` opens it to a phone on the same Wi-Fi), and the live site changes only when main does.
  - No custom response headers, rewrites or redirects. A Content-Security-Policy would have to be a `<meta>` tag, and the app stays one page with no routes. GitHub sends `cache-control: max-age=600`, so after a deploy a phone can show the previous version for up to 10 minutes.
  - A public repository. Pages needs the repo to stay public on GitHub's free plan. The Firebase web config is public by design, so this exposes no secret.
  - Two deploy paths. The workflow deploys only the built site. Firestore rules and indexes, when later specs add them, are deployed separately with the Firebase CLI.
  - A shared origin. Every page on `ryankelley7.github.io`, including the personal site, can read this app's localStorage and, once sign-in exists, Firebase's saved sign-in. Only Ryan's own code runs there.

## Edge cases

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
- All 50 played: the closest-unplayed stat reads "All done".
- Another page on `ryankelley7.github.io` writes its own localStorage key: this app does not reload or re-render. When the key is `shared-theme`, the colours change and nothing else does: the open course, the filters and anything typed in the round form stay.
- The theme is switched while a round is half typed: the same holds.
- Every course is played: every logo on the wall is in colour and its heading reads "50 of 50 played".
- A long course name wraps beside its logo, and the logo keeps its size.
- A logo file is missing or cannot be read: its tile shows the course's initials, and nothing else changes.
- Opening `https://ryankelley7.github.io/nyc-golf` without the trailing slash: GitHub Pages redirects to the slash form and the app loads. Manual check, again whenever the host changes: open that address.

## Out of scope

- Sign-in, Firestore, syncing between devices and any view of friends' records. These belong to the next spec. Decisions already made for it: Google and email-link sign-in, an invite code to join the group, and friends' views covering who played each course, a leaderboard and viewing one friend's list. That interview must weigh the Spark plan's limit of 5 email-link sign-in emails a day per project, and work within the GitHub Pages limits under Hosting, popup sign-in in particular.
- Firebase project setup. Firebase Hosting is not used.
- Linking the app from the personal site (`apps/toastsite/`). That is a separate pull request, after Ryan has checked the deployed app.
- Reading the prototype's saved localStorage data. The new app runs on a different origin, so moving data means export and import.
- Editing a logged round in place (delete and re-add instead).
- Changing the course list, rankings or drive times, or editing courses in the app.
- Offline support or installing as an app (PWA).
- Asking each course for permission to show its logo. If an owner objects, its logo is taken out and the tile shows initials.
- Photos and maps of the courses.

## Definition of done

- [x] Every requirement has a test or a stated manual check.
- [x] `./scripts/verify` passes and its output is shown.
- [x] The diff has been reviewed against this spec in a fresh context.
- [x] After merge, checked by Ryan: Pages is enabled and the app works at `https://ryankelley7.github.io/nyc-golf/` on his phone.
- [ ] After the shared style merges, checked by Ryan: both themes and the switch look right on his phone and his computer.
