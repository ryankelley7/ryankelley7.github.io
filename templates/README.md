# One workflow for Codex and Claude Code

Use [project-workflow](project-workflow/SKILL.md) to plan, build and review.
Both tools read the same file through the skill directories at the repo root.
Start there. In Codex CLI use `$project-workflow`. In Claude Code use
`/project-workflow`. With any other agent, ask it to read
`templates/project-workflow/SKILL.md` and give it the same request.

## Try it

1. **Plan a new app** — “Plan a new app called `reading-list` for saving books
   on this phone. Follow `templates/app/KICKOFF.md`. Stop after the spec and
   give me the handoff.” For an existing app, try “Plan a change to
   `apps/reading-list` so I can mark a book finished. Keep existing books.”
2. **Build in a fresh session** — “Build the agreed change in
   `apps/reading-list/SPEC.md`. Follow the handoff below. Show which checks
   exercise each new behavior and run the root verification.”
3. **Review in a fresh session** — “Review the branch against `origin/main`,
   `apps/reading-list/SPEC.md` and `REVIEW.md`. Include local changes.
   Report findings and untested cases. Leave the checkout unchanged.”

Prefix each request with the skill name for your tool. Paste the previous
handoff when resuming a build. For independent review supply the branch, base
and spec without the implementation conversation. Switch tools on the same
checkout, or share the committed revision before switching machines.

## Reuse in another repository

The [skill folder](project-workflow/) is self-contained. From this repo, point
the installer at the root of another Git checkout on a working branch. It
installs one Markdown file and one relative link. It leaves existing skills
alone and needs no model key, website settings or GitHub integration.

```sh
./templates/install-workflow ../my-other-project
```

Keep the other repo's own instructions, tests and deployment policy. Document
its verification command in its AGENTS.md. If the checkout cannot preserve
symbolic links, point both agents at the same Markdown file directly.
The [app starter](app/KICKOFF.md) belongs to this site. It assumes the site's
shared styles, static hosting and origin-wide storage rules.
