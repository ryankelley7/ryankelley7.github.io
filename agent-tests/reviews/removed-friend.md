Two small things in CineVenn, found while testing the live site.

**A removed friend keeps their name.** A friend's page can open before the app has learned that the two are connected. When that person then stopped being a friend, the page said "This is not one of your friends.", although it had just shown their name. It should say "Cleo is no longer one of your friends.", and now it does.

This is also why `verify` failed on main after #24: the test "R12: takes away somebody else's page once the page learns that they are no friend any more" timed out whenever the answer about who is left came late. The flaw is older than #24.

**A sign-in link that isn't the newest.** Firebase accepts only the newest link sent to an address, so whoever asks twice and opens the first email is refused. Ryan confirmed that only the newest should work. The message now gives that as a reason too, and E13 in the spec says so. The wording is as short as before, because both ways to sign in have to fit on a small phone.

## Checked

- A new test holds that answer back. It fails without the fix, with the same timeout, and passes with it. One line was added to the E13 test for the new words.
- `bash scripts/check.sh` passes, exit code 0.
- The message was looked at on a small phone in both themes.

No sensitive path from REVIEW.md's list is touched except `src/pages/finish.ts`, where only the words changed, no check is loosened, and nothing has to be done before the merge.


