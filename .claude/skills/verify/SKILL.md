---
name: verify
description: Open the real site and golf app, use what you changed, and look at it. Use before a commit that changes what someone sees or can do, and before saying work is done.
---

# Verify a change by using it

The tests can't tell whether a page looks right or is pleasant to use, so use it yourself. Do step 1 before a commit. Do step 2 once, before you say the work is done, because it takes a few minutes.

## 1. Use what you changed

In a cloud session, run `bash scripts/cloud-setup.sh` first: it installs the Node and Java that the apps need.

**The golf app**, from `apps/nyc-golf`:

1. Run `npm ci` if `node_modules` is missing.
2. Start `npm run emulators` in the background with its output in a file. Wait for a line that starts with "The emulators are ready".
3. Start `npm run dev` in the background and open http://localhost:5173/nyc-golf/.
4. To sign in, type any made-up address and press "Email me a link". The emulators print the link: open it in the same browser. The invite code is `local-code`.

**The whole site as it is deployed**, from the repo root:

1. Run `./scripts/build-site`, then `python3 -m http.server 4173 --bind 127.0.0.1 --directory _site` in the background.
2. Open http://127.0.0.1:4173/. Never sign in to the golf app here, because this build uses the live Firebase project.

Do what a person would do with your change, and reload to see that it was kept. Look at screenshots 390 and 1280 pixels wide, in the light and the dark theme, and read the browser's console. In a cloud session `require('playwright')` works in any `.cjs` file. Start its Chromium with `--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost`, so nothing you do can reach the live project.

Stop what you started when you are done.

## 2. Run every check

Run `bash scripts/check.sh` in a cloud session, or `./scripts/verify` on a computer. If something fails, fix the cause. Never change a check to make it pass: if you think a check is wrong, say which one and why, and leave it.

## 3. Say what you saw

Say what you did in the app and what happened, attach the screenshots, and paste the last lines of the checks with the exit code. Name anything you couldn't check.
