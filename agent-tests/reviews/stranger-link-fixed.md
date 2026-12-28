Someone could claim a friend's email address in CineVenn before that friend first signed in. Now nobody gets in until Google or a link by email has verified the address.

Firebase offers email links only with password sign-in switched on. The page has no passwords, but anyone can ask Firebase itself for an account with a password for any address that has none yet. The API checked that an address is verified only for the owner.

- **The API** refuses every request from an account whose address isn't verified, with the `invite-needed` it already has. An agreed acceptance test expects that code.
- **The page** doesn't take such an account for signed in. If Google doesn't verify someone's address, it asks for a link by email.
- After a link by email, the page unlinks Google accounts of other addresses, because whoever made the account could have linked their own. It suggests only the name on the person's own Google account.

R2, the notes on signing in, the API's answers and the Definition of done in SPEC.md say this now, and E20 is new.

Sensitive paths: `api/server.go` and `src/firebase.ts`, and one sentence in the app's `README.md`. No check is loosened, and `tests/acceptance/` is unchanged. The API changes, and either part works with the other's version before it.

Known limit: between the sign-in by link and the unlinking, for about a second, a Google account that someone linked before could still sign in.
