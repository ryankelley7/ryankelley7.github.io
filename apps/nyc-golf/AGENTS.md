# AGENTS.md: nyc-golf

NYC Public Golf, the phone-first golf course tracker, served at `/nyc-golf/`.

## Commands

Run these from this folder. The Firebase emulators, and so verify, need Java 25.

- Install: `npm ci`
- Run it: `npm run dev`. To sign in, also run `npm run emulators` in another terminal. The invite code there is `local-code`, and sign-in links are printed in that terminal.
- Run one test: `npx vitest run src/list.test.ts -t "formats drive times"`. `-t` is a regex matched against the full "describe > test" name. A name that matches nothing runs no tests and still exits 0, so check that the summary says `1 passed`.
- Test the access rules and the real Firebase code: `npm run test:emulators`. It starts the emulators itself, so stop `npm run emulators` first. It runs the `src/**/*.emulator.test.ts` files, which `npx vitest run` leaves out.
- Everything else, such as typecheck and lint: `./scripts/verify` lists and runs it all

## Known gotchas

- `prototype/` is reference material: port from it, don't edit it. Put tests next to the code they test, as `src/**/*.test.ts`. Only tests of the built app or in Chrome go in `tests/`. Vitest would also run a test anywhere else, but typecheck would not check it.
- Verify needs Google Chrome installed, because the tests in `tests/` drive it. Set `CHROME_PATH` if it is not in the usual place. Use those tests only for what jsdom cannot check, such as layout, asset paths, dialogs and downloads.
- The Firebase web config is public by design and may be committed. Service-account keys are real secrets and must never be committed or read. This project needs none: ask me first if one is ever needed, and keep it outside the repo, because ignore patterns cannot catch every key filename.
- The app has a golf look of its own, as "Look" in SPEC.md says. The files in `src/logos/` are the owners' trademarks: to take one out, delete its file and its lines in `src/logos.ts`, and add the course to `WITHOUT_LOGO`.
- A course's `id` never changes, because saved records use it. A course that leaves the list moves to `src/past-courses.ts`. A new one needs an entry in `src/drives.json`.
- A new localStorage key also needs handling in the `storage` listener in `src/app.ts`, or other tabs will not see its changes. Don't reuse the name `nyc-golf-origin-v1`, which some browsers still hold.
- Don't give Firebase Auth its localStorage persistence, which would add keys with names of its own.
- Only `src/auth/` imports Firebase, and `src/main.ts` loads it after the first render. Everything else uses the `Backend` interface in `src/backend.ts`.
- Nothing run locally may reach the live project, which only a production build uses. Start Chrome in tests with `launchChrome` in `tests/chrome.ts`, and call `noteOutsideRequests` on every page. Don't sign in on a production build you serve yourself, such as `_site/`.
- While someone looks around without signing in (`lookingAround` in `src/app.ts`), nothing may change what is saved, to the byte. The store writes nothing while it is held (`hold` in `src/record.ts`), and a new control that changes a record or a copy of one needs its action in `CHANGES`.
- A person's `records` document is created only by joining (`join` in `src/group.ts`), and its `createdAt` never changes: that is how a browser knows that it was deleted and created again. Anything new that writes the document must leave a missing one missing.
- `firestore.rules` is the access control, and checks in the page only give clear messages. A limit in the rules is repeated in the code that explains it (`MAX_RECORD`, `MAX_DELETED`, `MAX_NAME`), so change both. Merging deploys only the page. I deploy the rules myself with `npx firebase deploy --only firestore`, so never run `firebase deploy` or `firebase login`, and say in the pull request when the rules change.
- GitHub Pages serves static files only, so Google sign-in must use a popup, and there are no redirects, custom headers or preview deploys. Raise a blocking limit with me rather than working around it.
- Stay inside Firebase's free Spark plan: no Cloud Functions or other features that need the paid Blaze plan without asking me first. Spark allows only 5 email-link sign-in emails a day per project (Blaze allows 25,000).
- `package.json` overrides the undici version inside firebase-tools, because without it the emulators can't be downloaded behind a proxy, as in a cloud session. Drop it once firebase-tools itself uses undici 7 or later.
