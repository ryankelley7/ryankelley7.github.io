---
name: verify
description: Open the real site and its apps, use what you changed, and look at it. Use before a commit that changes what someone sees or can do, before saying work is done, and after every merge.
---

# Verify a change by using it

The tests can't tell whether a page looks right or is pleasant to use, so use it yourself. Do step 1 before a commit. Do step 2 once, before you say the work is done, because it takes a few minutes. Do step 4 after every merge.

## 1. Use what you changed

In a cloud session, run `bash scripts/cloud-setup.sh` first: it installs the Node and Java that the apps need.

**The golf app**, from `apps/nyc-golf`:

1. Run `npm ci` if `node_modules` is missing.
2. Start `npm run emulators` in the background with its output in a file. Wait for a line that starts with "The emulators are ready".
3. Start `npm run dev` in the background and open http://localhost:5173/nyc-golf/.
4. To sign in, type any made-up address and press "Email me a link". The emulators print the link: open it in the same browser. The invite code is `local-code`.

**CineVenn**, from `apps/cinevenn`. It uses the same ports as the golf app, so stop that one first:

1. Run `npm ci` if `node_modules` is missing.
2. Start `npm run emulators` in the background with its output in a file. Wait for a line that starts with "The API is ready". Its movies are made up, unless `.env` sets a `TMDB_TOKEN`.
3. Start `npm run dev` in the background and open http://localhost:5173/cinevenn/.
4. To sign in, type any made-up address. For what happens between people, such as a friend request or a party, give each of them a browser context of their own.

**The whole site as it is deployed**, from the repo root:

1. Run `./scripts/build-site`, then `python3 -m http.server 4173 --bind 127.0.0.1 --directory _site` in the background.
2. Open http://127.0.0.1:4173/. Never sign in to an app here, because this build uses the live Firebase projects.

Do what a person would do with your change, and reload to see that it was kept. Look at screenshots 390 and 1280 pixels wide, in the light and the dark theme, and read the browser's console. In a cloud session `require('playwright')` works in any `.cjs` file. Start its Chromium with `--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost`, so nothing you do can reach the live project.

Stop what you started when you are done.

## 2. Run every check

Run `bash scripts/check.sh` in a cloud session, or `./scripts/verify` on a computer. If something fails, fix the cause. Never change a check to make it pass: if you think a check is wrong, say which one and why, and leave it.

## 3. Say what you saw

Say what you did in the app and what happened, attach the screenshots, and paste the last lines of the checks with the exit code. Name anything you couldn't check.

## 4. After a merge, test what is live

Do this for every pull request you worked on or merged, as soon as it is in. If your session may be gone by then, say so when you ask for the merge, and say what to test.

1. **Wait until it is live.** `gh api repos/ryankelley7/ryankelley7.github.io/commits/MERGE_COMMIT/check-runs` shows it. The site is live once `deploy` and `smoke` have succeeded, which come after `verify` and `build`. When a newer merge overtakes yours, `verify` is cancelled or `deploy` or `smoke` is skipped, and the newer one publishes yours too: follow its checks. CineVenn's API is live once `cinevenn-api (cinevenn-ffe1e)` has succeeded, and `neutral` means that the merge didn't change it. If any of these fails, tell me at once. No merge publishes `firestore.rules`: if they changed, ask me whether I have published them.
2. **Use the live site** at https://ryankelley7.github.io as far as that goes signed out, without the `--host-resolver-rules` from step 1. Look at what changed, and read the browser's console. Never sign in there, make an account or change what is saved, because real people use it.
3. **Do the rest on your own machine**, as in step 1, with the merge commit checked out. If you have done that already on exactly the same files, you don't have to do it again.
4. **Tell me the result:** what you did, what happened, and what you couldn't test. Ask me to test only that, say why you can't, and give me the steps. If something is broken, tell me at once, then fix it in a new pull request.

A merge that changes nothing people can see or do, such as one of docs or tests, needs only 1.
