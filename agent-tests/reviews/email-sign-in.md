Ryan asked for both on 2026-12-25, after testing the matching between two users on the live app:

- **Sign in by email.** Below Google, people can get a sign-in link by email. The same address is the same person either way, and there are no passwords.
- **A guide for swiping.** The Swipe page shows someone new that the card can be swiped, and what each direction means.

Ryan agreed to the spec on 2026-12-25, as it is in commit 7bcd4cd. The acceptance tests are the ones Ryan agreed to in f46afa8 and have not changed here.

## What changed

- The welcome page and "Sign in again" have the field "Or get a sign-in link by email". The link carries an invite in its query, and the page puts it back after the `#`.
- Opened in the browser that asked, the link signs in at once and the tab that asked goes on. Anywhere else the page first asks for the address, and the link stays in the address bar until it has worked or turns out to be dead.
- The pages for an invite or a name say which address is signed in, and that an account belongs to the address it was made with.
- The guide lies on the card's poster and lets swipes, buttons and keys through.
- When the API refuses a sign-in, the page now also ends it in Firebase. Otherwise a link opened in another tab would be ignored, because Firebase still took that person for signed in.

## Sensitive paths

- Signing in: `src/firebase.ts`, `src/signin-control.ts`, the signing-in parts of `src/app.ts`, and two new files, `src/email-link.ts` and `src/pages/finish.ts`
- Set-up steps: the app's `README.md`
- Instructions: the app's `AGENTS.md` (localStorage keys, sign-in links) and `REVIEW.md` (the two new files are on its list)

No check was loosened. One existing assertion changed, in `tests/frame.test.ts`: it now expects both sign-in buttons to be disabled while Firebase can't be loaded, because there are two.

`api/` and `firestore.rules` are unchanged, so nothing has to be deployed by hand.

## Before the merge

In the Firebase console: Security > Authentication > Sign-in method > Email/Password, switch on "Enable" and "Email link (passwordless sign-in)", and press Save. Until then the page says that links by email don't work right now and suggests Google.
