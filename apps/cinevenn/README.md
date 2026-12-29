# CineVenn

A deck of movies to swipe through that follows the taste of whoever swipes, for one person or for a group of friends. CineVenn shows what a group of them all want to watch and nobody has seen. Anyone with an email address can join, and friends are optional.

It has two parts:

- **The page**, in TypeScript and Vite, served at https://ryankelley7.github.io/cinevenn/ by the repo's deploy workflow, which publishes every merge to main once `ci` has passed there.
- **The API**, in Go in `api/`, on Google Cloud Run. It checks who is asking with Firebase Authentication, keeps people and their marks in Firestore, and gets movies from [TMDB](https://www.themoviedb.org). A merge to main that changes it deploys it.

The live addresses are in `src/live.ts`. Without them, the site says that CineVenn isn't open yet.

## Getting started

Besides Node, this needs Go (from https://go.dev/dl) and Java 25 (for example from https://adoptium.net). Run these from this folder:

```sh
npm ci
npm run emulators   # the API with made-up movies, inside the Firebase emulators
npm run dev         # in a second terminal: the page at http://localhost:5173/cinevenn/
```

Sign in with any made-up address, such as `olive@example.com`. Everything in the emulators is made up and is gone when they stop. They answer only on the same computer, so a phone on the same Wi-Fi can't sign in.

To sign in with a link by email, type any made-up address and press "Email me a link". Nothing is sent: the first terminal prints the link. Open it in the same browser, or in another one to be asked for the address.

For real movies, copy `env.example` to `.env` and put your TMDB token there.

## Verify

```sh
./scripts/verify
```

Runs the tests, typecheck, lint and format checks of the page and the API, then the production build. Many tests drive the Google Chrome installed on your machine. If it lives somewhere unusual, set `CHROME_PATH` to its binary. Verify starts its own emulators, so stop `npm run emulators` first. CI runs it through the root `scripts/verify` on every pull request that changes this folder or anything outside `apps/`, and on every push to main.

## Setting it up

Ryan does this once. CineVenn has a Firebase project of its own, `cinevenn-ffe1e`, because Cloud Run needs the paid Blaze plan and the golf app must stay on the free one. Blaze needs a card, but it keeps the free allowances, and swiping, lists and matches of a group of friends use only a small part of them. Parties use the most: while one goes on, the page of each person in it asks every 5 seconds what is new. Four people swiping together for two hours can use up the 50,000 reads that Firestore gives away each day, and what is above that costs a few cents. Anyone can join, so the limits of steps 1 and 8 matter: they are what stands between a flood of visitors and the bill. The API itself slows down an account that asks for too much at once or reads too much from the database, but not someone who makes many accounts.

1. In the [Firebase console](https://console.firebase.google.com), create a project and upgrade it to the Blaze plan. Set the budget alert it offers. An alert warns but does not stop charges.
2. Under Security > Authentication > Sign-in method, turn on Google. Turn on Email/Password too, and in it "Email link (passwordless sign-in)", then press Save: people can then sign in with a link by email. Under Settings, add `ryankelley7.github.io` to the authorized domains.
3. Under Firestore, create the default database in production mode, in the location `us-east1`, with daily backups that are kept for 7 days. Then publish the access rules, as below.
4. In the project settings, register a web app. Its config goes in `src/live.ts` and is public by design.
5. At [TMDB](https://www.themoviedb.org/settings/api), ask for API access and copy the "API Read Access Token". It is a secret: it goes nowhere but the next step.
6. In the [Google Cloud console](https://console.cloud.google.com), choose the same project and create a secret named `tmdb-token` in Secret Manager, with the token as its value. If it asks for a type, choose Other.
7. Deploy the API for the first time, as below. The address it prints goes in `src/live.ts` too.
8. Limit what Cloud Run can cost: in the Google Cloud console, under Billing and then Budgets & caps, create a budget of the type "Spend cap enforcement" for this project and the service Cloud Run, for example $5 a month. When the API reaches it, Google pauses the API until the next month. Google notices with some delay, so the bill can end a little higher. Firestore can't be capped that way: it has only the alert.
9. Let every merge that changes the API deploy it, as below.

## Deploying the API

A merge to main that changes `api/` deploys the API too, a few minutes after the page. A trigger in Google Cloud Build sees the merge and runs `cloudbuild.yaml`, which runs `scripts/deploy-api`. That waits until the site is published from the merged commit or a later one, which happens only after `ci` has passed on main. Then it deploys the API from the published commit and checks that the live API answers. A merge that changes only that script starts no build, so run the trigger by hand after one. Its builds are in the Google Cloud console under Cloud Build and then History, in the region `us-east1`. When one fails before or during the deploy, the version before keeps running. When only the check at the end fails, the new version is live, and the end of the log shows what it answered. When `ci` fails on main, the build gives up after 30 minutes: once the site is published again, run the trigger `cinevenn-api` again under Cloud Build and then Triggers, unless a later merge deployed the API already.

The page goes live first and the API some minutes later, or not at all if its build fails, and people keep a page open for days. So a new page has to work with the API before it, and a new API with the page before it. When a page needs something new from the API, merge the API's part first, in a pull request of its own, and wait until its build has succeeded.

Wait for that too before merging another change to the API. Two builds at the same time don't know of each other, and the one that ends last is live. Each deploys the newest published commit, so an older version can win only if the site was published again between the two. If that happened, run the trigger again.

### By hand

To deploy without a merge, open Cloud Shell in the [Google Cloud console](https://console.cloud.google.com) (the `>_` button at the top), with the project of CineVenn chosen, and run:

```sh
cd "$(mktemp -d)" && git clone --depth 1 --branch main https://github.com/ryankelley7/ryankelley7.github.io .
gcloud run deploy cinevenn-api --source apps/cinevenn/api --region us-east1
```

This deploys what is on main. For a pull request that isn't merged yet, write the name of its branch in place of `main`. The next merge that changes `api/` replaces it.

The second line keeps the settings of the version before. One of them, `OWNER_EMAIL`, does nothing any more: it named the one person who could join without an invite, back when everyone else needed one.

### The first time

Before there is a service, run the first line as above, then the lines below in place of the second. They give the API an account of its own, which may use the database and the token and nothing else.

```sh
PROJECT=$(gcloud config get project)
API=cinevenn-api@$PROJECT.iam.gserviceaccount.com
BUILD=$(gcloud projects describe "$PROJECT" --format "value(projectNumber)")-compute@developer.gserviceaccount.com
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com iam.googleapis.com
gcloud iam service-accounts create cinevenn-api
gcloud projects add-iam-policy-binding "$PROJECT" --member "serviceAccount:$BUILD" --role roles/run.builder --condition None
gcloud projects add-iam-policy-binding "$PROJECT" --member "serviceAccount:$API" --role roles/datastore.user --condition None
gcloud secrets add-iam-policy-binding tmdb-token --member "serviceAccount:$API" --role roles/secretmanager.secretAccessor
gcloud run deploy cinevenn-api --source apps/cinevenn/api --region us-east1 --max-instances 1 \
  --allow-unauthenticated --service-account "$API" \
  --set-env-vars "FIREBASE_PROJECT_ID=$PROJECT" --set-secrets TMDB_TOKEN=tmdb-token:latest
```

A new account can take a minute to be known everywhere. When a line says that one doesn't exist, wait a moment, then run that line and the ones after it again. If the last line asks whether to create a repository in Artifact Registry, answer Y: the built server is kept there.

A deploy ends with the API's address, the "Service URL". To see that the API works, open that address in a browser with `/api/me` at its end. It answers `{"error":"sign-in"}`.

"Unauthenticated" is about Google Cloud's own accounts, which friends don't have. The API itself asks for a sign-in on every request.

### Deploying on every merge

Ryan sets this up once, after the first deploy:

1. In the Google Cloud console, open [Cloud Build > Repositories](https://console.cloud.google.com/cloud-build/repositories) with the project of CineVenn chosen. Choose the tab "2nd gen" and press Create host connection. Choose GitHub, the region `us-east1` and the name `GitHub`, then press Connect.
2. Approve it on GitHub. When you install the app, choose "Only select repositories" and only `ryankelley7.github.io`. Google keeps the token for this in Secret Manager.
3. In Cloud Shell, run the lines below. They give the deploys an account of their own, with the roles that Google asks for: to [deploy from source](https://docs.cloud.google.com/run/docs/deploying-source-code), to write logs, and to act as the accounts that build and run the API. Then they link the repository, create the trigger and run it once, which deploys what is on main.
4. Open [Cloud Build > History](https://console.cloud.google.com/cloud-build/builds), choose the region `us-east1` and wait until the build of `cinevenn-api` has succeeded. The last of the lines only starts it, so an error shows only there.

```sh
PROJECT=$(gcloud config get project)
API=cinevenn-api@$PROJECT.iam.gserviceaccount.com
BUILD=$(gcloud projects describe "$PROJECT" --format "value(projectNumber)")-compute@developer.gserviceaccount.com
DEPLOY=cinevenn-deploy@$PROJECT.iam.gserviceaccount.com
gcloud iam service-accounts create cinevenn-deploy
gcloud projects add-iam-policy-binding "$PROJECT" --member "serviceAccount:$DEPLOY" --role roles/run.sourceDeveloper --condition None
gcloud projects add-iam-policy-binding "$PROJECT" --member "serviceAccount:$DEPLOY" --role roles/serviceusage.serviceUsageConsumer --condition None
gcloud projects add-iam-policy-binding "$PROJECT" --member "serviceAccount:$DEPLOY" --role roles/logging.logWriter --condition None
gcloud iam service-accounts add-iam-policy-binding "$API" --member "serviceAccount:$DEPLOY" --role roles/iam.serviceAccountUser
gcloud iam service-accounts add-iam-policy-binding "$BUILD" --member "serviceAccount:$DEPLOY" --role roles/iam.serviceAccountUser
gcloud builds repositories create site --connection GitHub --region us-east1 \
  --remote-uri https://github.com/ryankelley7/ryankelley7.github.io.git
gcloud builds triggers create github --name cinevenn-api --region us-east1 \
  --repository "projects/$PROJECT/locations/us-east1/connections/GitHub/repositories/site" --branch-pattern '^main$' \
  --included-files 'apps/cinevenn/api/**,apps/cinevenn/cloudbuild.yaml' \
  --build-config apps/cinevenn/cloudbuild.yaml \
  --service-account "projects/$PROJECT/serviceAccounts/$DEPLOY"
gcloud builds triggers run cinevenn-api --region us-east1 --branch main
```

New accounts and roles can take a few minutes to be known everywhere. When a line says that an account doesn't exist, or the first build fails because a permission is missing, wait a little, then run that line and the ones after it again. If the build still fails, Google's page on [build errors](https://docs.cloud.google.com/build/docs/troubleshooting) says which role each message is about.

To stop it, open Cloud Build and then Triggers, choose the region `us-east1`, and disable `cinevenn-api`. Deploying by hand still works then.

## Publishing the access rules

`firestore.rules` keeps every browser out of the database. Only the API reads and writes it. Whenever that file changes, open Firestore and its Rules tab in the Firebase console, replace everything there with the file's contents, and press Publish.

## Looking after the people

All of this happens in the Firebase console:

- To keep someone out, find them under Authentication and choose "Disable account". They can't sign in again, and what they have open stops working within the hour. Their friends still see them until you delete the account.
- To delete someone's account, copy their User UID under Authentication and delete them there. Then delete the documents with that id in both `people` and `marks` under Firestore. Their friends no longer see them from then on, they are gone from their parties, and their username is free. They can join again as someone new, so disable the account instead if they shouldn't.
- An account belongs to the email address it was made with. Google and a link by email lead to the same one, and nobody gets in before one of the two has verified the address. Someone who signs in with another address is new to CineVenn. So don't change an address under Authentication: the API removes an account that has another address by now. Its log then names the User UID, and what the person saved stays under that id in `people` and `marks` until you delete it.
- Whoever still has someone's invite link can become their friend. That person can press Replace link on the Friends page, or you can change the text field `invite` in their `people` document. A party has a link of its own, which lets anyone into it who signs in, and stops working when the party ends.
- If CineVenn is no longer used, delete the `movies` collection under Firestore. TMDB allows its details to be kept for six months at most, and the API throws old ones away only while it runs.

## Working on this app

Instructions for coding agents are in this folder's AGENTS.md and the root AGENTS.md. The feature spec is SPEC.md, ideas for later are in TODO.md, and the reviewer brief is the root REVIEW.md.
