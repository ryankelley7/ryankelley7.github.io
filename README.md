# ryankelley7.github.io

Ryan Kelley's personal website and project hub: the front door to everything he builds, for friends, collaborators and recruiters.

Built with Astro for GitHub Pages at https://ryankelley7.github.io/.

## Develop

Needs Node 26 (`nvm use` reads `.nvmrc`).

```sh
npm ci          # install
npm run dev     # local server with live reload
npm run build   # static site in dist/
```

## Verify

```sh
./scripts/verify
```

Runs this project's tests, typecheck and lint, then builds the site and checks the budgets in SPEC.md: Lighthouse scores on mobile, transfer size and no third-party requests. CI runs the same script on every push to main and every pull request.

The tests and the budgets drive the Google Chrome installed on your machine. If it lives somewhere unusual, set `CHROME_PATH` to its binary.

## Edit the site

- Add a project: add one markdown file to `src/content/projects/`. Copy `nyc-golf.md` for the fields. The build fails and names the file and field if one is missing or wrong.
- Change any other words, the contact links or the page metadata: edit `src/data/site.ts`.
- Change a colour: edit `src/styles/tokens.ts`. A test checks contrast in both themes.
- Replace the resume: copy the new PDF over `public/resume.pdf`, after checking it has no phone number or street address.
- After changing the name, headline, serif or colours, redraw the link preview image with `npm run social-preview` and commit `public/social-preview.png`.

## Deploy

Every push to main runs `.github/workflows/deploy.yml`, which builds the site and publishes it to GitHub Pages. Pages has to be enabled once, with "GitHub Actions" as the source: repository Settings, then Pages, then Source. Do it before the first merge to main; otherwise the first deploy fails and has to be re-run from the Actions tab.

## Font

The serif is Newsreader, from https://github.com/productiontype/Newsreader, under the SIL Open Font License in `public/fonts/newsreader-OFL.txt`. The file here is the Latin subset with its weight range narrowed to 400 to 700, which keeps it under 50 KB.

## Working on this repo

Instructions for coding agents are in AGENTS.md. The current feature spec is SPEC.md, and the reviewer brief is REVIEW.md.
