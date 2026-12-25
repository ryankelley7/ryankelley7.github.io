# Start a new app on the personal site

From the repo root ask your agent to “Follow templates/app/KICKOFF.md for a
new app called NAME.” Use the [project workflow](../project-workflow/SKILL.md)
for handoffs. For a change to an existing app, start with its AGENTS.md and
SPEC.md instead. Never scaffold over an existing app.
For a read-only request, propose the spec in chat and skip file creation.

## Plan with me

1. Find out who uses the app, the first useful thing they should be able to
   do, devices, constraints, data, budget, deadlines and exclusions. Check
   that public source and static hosting at `https://ryankelley7.github.io/NAME/`
   fit. Flag private data, server requirements and costs before proceeding.
2. Agree on a folder name of lowercase words or digits separated by hyphens.
   Compare two or three viable stacks with tradeoffs, favoring one already
   used here. Recommend one and wait for my choice unless I've already made it.
3. For an approved new app on a working branch with permission to write, run `./scripts/new-app NAME`.
   It sets up the app files, agent pointers and matching Claude settings.
   If the name is ignored by Git or the name or route is taken, ask for a different name. When resuming,
   inspect the existing scaffold and branch instead of running the command again.
4. Read the new app's AGENTS.md. Replace the placeholders in its README.md and
   AGENTS.md with the purpose, stack, URL and intended commands. Agree on the
   first feature and write SPEC.md **before** implementation. Include an
   acceptance case for the main interaction and a failure or empty state.
   Finish with a handoff naming the branch, spec, decisions and checks still
   needed. The starter verify deliberately fails until the build phase. In a
   cloud session the Stop hook sends you back for that, at most three times:
   say that the build comes next, and don't start it or touch verify to pass.

## Build from the agreed spec in a fresh session

1. Read the root and app instructions and the app's SPEC.md. Configure
   `/NAME/` as the base path. Start with the smallest page that exercises the
   first interaction. Use `shared/README.md` for the header, theme switch,
   title and controls unless I've requested a different design. Check it in
   both themes and show me the page. Prefix browser storage keys with
   `NAME-`. Only the shared theme script owns `shared-theme`.
2. Replace the placeholder in the app's executable `scripts/verify` with
   its tests, typecheck and lint. Prove that a test fails for the intended
   reason, then implement the agreed behavior and show it passing. Restore
   any deliberate test breakage. Check the documented commands.
3. Make `npm run build` produce `dist/`. Register `app NAME /NAME/` once in
   the root `scripts/build-site` and list the app in the root README.
   For npm, commit the lockfile. If using another toolchain, show the
   install and build changes needed in both root scripts and the CI and
   deploy workflows. Deny rules protect the root's `scripts/verify` and
   `ci.yml`, so I make those parts myself. Check the stack's entries in the
   root .gitignore.
4. Add an app section to the sensitive paths in REVIEW.md for access
   controls, deployment settings and migrations. Document variable names
   with fake values in env.example. If the stack introduces new secret file
   patterns, update .gitignore, root and app copies of .claude/settings.json,
   .codex/config.toml, .geminiignore and the root AGENTS.md together.
   Deny rules stop you from editing the root's settings, so show me that part.
   Never create a CLAUDE.md or CLAUDE.local.md here.
5. Run root `./scripts/verify` and show the output. It also builds the
   whole site. Check `_site/NAME/index.html` and the built page's assets
   under `/NAME/`. A collision in the assembled site needs a new name or
   route agreed with me. Never overwrite another page to get a pass.

## Review and delivery

Have a fresh reviewer compare the full diff with the spec and REVIEW.md.
Report evidence per acceptance case, unresolved gaps and sensitive paths.
Follow the repo's PR process within the permissions for this task. Merging to
main deploys the site. The root AGENTS.md says when you may merge and when to
wait for me. Leave any other deployment to me.

Once I've checked the deployed app, link it from the hub in a separate PR.
Add the project file under `apps/toastsite/src/content/projects/` and update
that app's SPEC.md and tests, which list every project.
