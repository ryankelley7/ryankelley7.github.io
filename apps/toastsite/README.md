# toastsite

Ryan Kelley's personal website and project hub: the front door to everything he builds, for friends, collaborators and recruiters.

Built with Astro for GitHub Pages at https://ryankelley7.github.io/.

## Develop

Needs Node 26 (`nvm use` finds the repo root's `.nvmrc`). Run these from this folder.

```sh
npm ci          # install
npm run dev     # local server with live reload
npm run build   # static site in dist/
```

## Verify

```sh
./scripts/verify
```

Runs the tests, typecheck and lint of this project and of `shared/`, then builds the site and checks the budgets in SPEC.md: Lighthouse scores on mobile, transfer size and no third-party requests. CI runs it through the root `scripts/verify` on every pull request that changes this folder or anything outside `apps/`, and on every push to main.

The tests and the budgets drive the Google Chrome installed on your machine. If it lives somewhere unusual, set `CHROME_PATH` to its binary.

## Edit the site

- Add a project: add one markdown file to `src/content/projects/`. Copy `nyc-golf.md` for the fields. The build fails and names the file and field if one is missing or wrong.
- Change any other words, the contact links or the page metadata: edit `src/data/site.ts`.
- Change a colour, the font or the header: edit `shared/` at the repo root, which changes every app. `shared/README.md` describes it, and a test here checks contrast in both themes.
- Replace the resume: copy the new PDF over `public/resume.pdf`, after checking it has no phone number or street address.
- After changing the name, headline, serif or colours, redraw the link preview image with `npm run social-preview` and commit `public/social-preview.png`.

## Deploy

Once `ci` has passed on a push to main, the root deploy workflow runs. It builds this app with the root `scripts/build-site`, places it at `/`, and publishes the whole site to GitHub Pages.

## Working on this repo

Instructions for coding agents are in this folder's AGENTS.md and the root AGENTS.md. The current feature spec is SPEC.md, and the reviewer brief is the root REVIEW.md.
