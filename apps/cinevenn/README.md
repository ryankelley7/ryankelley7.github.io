# CineVenn

Friends mark movies they want to watch or have seen, and CineVenn shows what a group of them all want to watch and nobody has seen. Planned address: `https://ryankelley7.github.io/cinevenn/`.

Not built yet. SPEC.md describes the first version: a page in Vite and TypeScript on GitHub Pages, and an API in Go on Cloud Run. The build adds how to run it locally.

## Verify

```sh
./scripts/verify
```

It fails on purpose until the build phase of `templates/app/KICKOFF.md` replaces its placeholder with this app's checks.

## Working on this app

Instructions for coding agents are in this folder's AGENTS.md and the root AGENTS.md. The feature spec is SPEC.md, and the reviewer brief is the root REVIEW.md.
