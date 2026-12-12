# ryankelley7.github.io

Ryan Kelley's personal website and project hub: the front door to everything he builds, for friends, collaborators and recruiters.

Built with Astro for GitHub Pages at https://ryankelley7.github.io/. The site is not live until milestone one (SPEC.md) ships.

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

Runs this project's tests, typecheck and lint. CI runs the same script on every push to main and every pull request.

## Working on this repo

Instructions for coding agents are in AGENTS.md. The current feature spec is SPEC.md, and the reviewer brief is REVIEW.md.
