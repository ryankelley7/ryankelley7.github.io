# NYC Public Golf

A phone-first web app for a small group of friends to track which of the top 50 public golf courses within 1.5 hours of NYC they have played, to see what a weekend trip to each would take and cost, and to see each other's records.

Built with TypeScript and Vite and served at https://ryankelley7.github.io/nyc-golf/ by the repo's deploy workflow, which publishes every merge to main once `ci` has passed there. Signing in, syncing between devices and friends' records use Firebase (Auth, Firestore) on the free plan. Signing in is optional: the app works in full without it, and anyone can also look around without saving anything. The original single-page prototype is kept in `prototype/` for reference.

The live Firebase project is `nyc-public-golf`, and its web config is in `src/auth/config.ts`. With an empty `apiKey` there, the site hides signing in and works as it does signed out.

Choose **View map** under the intro to see the ranked courses around NYC. List and Map share the same results. The regional overview uses approximate course locations and local geography. See [map data and credits](MAP.md).

## Getting started

Run these from this folder.

```sh
npm ci
npm run dev   # serves the app at http://localhost:5173/nyc-golf/
```

`npm run dev` never uses the live Firebase project, and neither do the tests or `npm run preview`, which builds the app for the emulators and serves that build. Only a production build uses it, so don't sign in on one you serve yourself. To sign in while developing, install Java 25 (for example from https://adoptium.net) and run the Firebase emulators in a second terminal:

```sh
npm run emulators
```

The invite code there is `local-code`. No emails are sent: type any address, press "Email me a link", then open the link that appears in the emulators' terminal. Everything in the emulators is made up and is gone when they stop. They answer only on the same computer, so a phone on the same Wi-Fi can open the app but cannot sign in.

## Verify

```sh
./scripts/verify
```

Runs this project's tests, typecheck, lint and production build. Some tests drive the Google Chrome installed on your machine. If it lives somewhere unusual, set `CHROME_PATH` to its binary. Verify also tests the access rules in `firestore.rules` on the emulators, so it needs Java 25 and stops with a message when that is missing. It starts its own emulators, so stop `npm run emulators` first. CI runs it through the root `scripts/verify` on every pull request that changes this folder or anything outside `apps/`, and on every push to main.

## Setting up Firebase

Ryan does this once for each Firebase project, before the site uses it. The web config of `nyc-public-golf` is already in the code:

1. In the [Firebase console](https://console.firebase.google.com), create a project on the Spark (free) plan. Friends see its `firebaseapp.com` name and support email when they sign in with Google.
2. Register a web app in it, and put the config it shows in `src/auth/config.ts`. The config is public by design.
3. Under Authentication, turn on Google, and Email/Password with "Email link" switched on. Keep one account per email address. Add `ryankelley7.github.io` to the authorized domains, and any new address when the site moves.
4. Under Firestore, create the database in a US East location. Add the document `config/invite` with one text field, `code`, holding a random code of at least 12 characters.
5. Deploy the access rules, as below, before merging the pull request that adds the config.

## Deploying the access rules

`firestore.rules` decides who can read and write what. Merging to main deploys only the page, so Ryan deploys the rules by hand whenever that file changes. There are two ways.

In the [Firebase console](https://console.firebase.google.com), open the project, then Firestore and its Rules tab. Replace everything there with the contents of `apps/nyc-golf/firestore.rules`, and press Publish.

Or from this folder:

```sh
npx firebase login
npx firebase use --add                  # once, to choose the project
npx firebase deploy --only firestore
```

## Looking after the group

All of this happens in the Firebase console, under Firestore:

- To change the invite code, edit `config/invite`. People who have already joined are not affected.
- To remove someone, delete their documents in both `members` and `records`, then change the code. Their document id is their user id under Authentication.

## Working on this repo

Instructions for coding agents are in this folder's AGENTS.md and the root AGENTS.md. The current feature spec is SPEC.md, and the reviewer brief is the root REVIEW.md.
