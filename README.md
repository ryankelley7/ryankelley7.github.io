# ryankelley7.github.io

Ryan Kelley's personal site and the apps it links to, all served from https://ryankelley7.github.io/. Each app has its own folder under `apps/`:

- `apps/toastsite/`: the personal site and project hub, served at `/`.
- `apps/nyc-golf/`: NYC Public Golf, served at `/nyc-golf/`.
- `apps/cinevenn/`: CineVenn, which finds a movie that a group of friends all want to watch, served at `/cinevenn/`. Its API, in Go, runs on Google Cloud Run.

The parts they share, such as the header, the light and dark themes and the controls, are in `shared/`. The home page uses its look as it is, and an app can set its own on top. `shared/README.md` describes both.

## Verify

```sh
./scripts/verify
```

Runs the checks of each app the current branch changes, or of every app when a change is outside `apps/`, then builds the whole site as a deploy would. CI runs the same script on every pull request, and on every push to main, where it checks every app. The checks need Google Chrome as well as Node, those of `apps/nyc-golf/` and `apps/cinevenn/` also Java 25, and those of `apps/cinevenn/` also Go.

## Deploy

Every push to main runs `ci`. When it passes, `.github/workflows/deploy.yml` builds every app with `scripts/build-site`, publishes the assembled `_site/` to GitHub Pages, and opens each app on the live site. `scripts/build-site` is the only place that says which path serves each app. Run it to see locally exactly what a deploy would serve. A merge that changes the API of `apps/cinevenn/` also deploys that, through Google Cloud Build, which does not wait for `ci`. It doesn't deploy any app's `firestore.rules`: Ryan does that by hand. Each app's README says how.

Pages has to be enabled once, with "GitHub Actions" as the source: repository Settings, then Pages, then Source.

## Working on this repo

Instructions for coding agents are in AGENTS.md, plus the AGENTS.md in each app's folder. Each app's feature spec is its SPEC.md, and the reviewer brief is REVIEW.md. See [the project workflow](templates/README.md) for planning a new app, changing an existing one and handing work between Codex and Claude Code. Start a new site app with [the kickoff guide](templates/app/KICKOFF.md).
