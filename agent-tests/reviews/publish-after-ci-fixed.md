`deploy.yml` started on every push to main without waiting for `verify`, so #24 went live while main was failing. And the CI reviewer could read part of a pull request and still pass without that standing out.

**Publishing.** The deploy starts when `ci` has passed on main, builds the commit that `ci` checked, and then opens every app on the live site. If `ci` fails on main, nothing is published.

**Reviews.** The reviewer returns the files it did not read, and its comment starts with them. It still passes: Ryan reads those files.

**Acceptance tests.** `AGENTS.md` says what to do when Ryan asks for something that an agreed acceptance test contradicts: change only that test, in a commit of its own, and name the old and the new rule.

Edge cases: running `ci` again on an older commit of main publishes nothing, because only the newest commit is published. A run that publishes nothing never takes the place of a deploy that waits. A review whose list of unread files is missing says so in its first line. a run of `ci` for a pull request, also from a fork whose branch is called main, publishes nothing. An app's page that doesn't answer makes the last job fail, after the site is live.

Sensitive paths: `.github/workflows/ci.yml`, `.github/workflows/deploy.yml`, `AGENTS.md`, `REVIEW.md` and the deploy notes in the apps' README.md and AGENTS.md. No check is loosened.
