# Spec: link NYC Public Golf from the Projects section

## Goal

NYC Public Golf now runs at its own path on this site, `https://ryankelley7.github.io/nyc-golf/`, served by GitHub Pages from the `ryankelley7/nyc-golf` repo. Its row in the Projects section links to it and describes the app as it is now. Ryan checked the live app on his phone before asking for the link, on 2026-12-17.

## Requirements

- `src/content/projects/nyc-golf.md` gains `links.site: https://ryankelley7.github.io/nyc-golf/`, and changes to `status: live` and `tech: [TypeScript, Vite]`. Its title, pitch, built-because line and start date stay as they are.
- The row links to the app, as any project with a site link does.
- A linked row shows where it goes on hover and on keyboard focus. For a page on this site, that is the host and the path with no trailing slash, so this row reads `ryankelley7.github.io/nyc-golf →`. A link to another site still shows only its host, as before.
- This repo builds nothing at `/nyc-golf/`. That path belongs to the nyc-golf repo's own Pages site.

## Edge cases

- A link to another site with a path, such as `https://zebra.example.com/app`: shows `zebra.example.com →`.
- A link to this site written with `www.`, or with a doubled trailing slash, such as `https://www.ryankelley7.github.io/tool//`: shows `ryankelley7.github.io/tool →`. The label already drops `www.`, and once the custom domain in the backlog lands, its bare and `www.` forms both serve this site.
- A link to this site's home page: shows `ryankelley7.github.io →`.
- The app is down or mid-deploy: this site still builds, and its link is unchanged. Nothing here loads anything from the app, not even from the same origin.

## Out of scope

- Changes to the app itself. It is built and deployed from its own repo.
- Listing `/nyc-golf/` in this site's sitemap, which covers only the pages this repo builds.
- A detail page for the project. That stays in the backlog.

Backlog, each with the trigger that brings it in (carried over from milestone one):

- `/projects` index page: more than six projects. Home then shows a featured few.
- Project detail pages: the first project that needs a write-up. The markdown body becomes the page.
- Writing section at `/writing`: Ryan's first drafted post.
- Photo in the About section: when Ryan sends one.
- Custom domain: when Ryan buys one.
- Resume as a web page: when keeping the PDF current gets annoying.
- Search: more than about twenty projects and posts combined.

## Definition of done

- [ ] Every requirement has a test or a stated manual check.
- [ ] `./scripts/verify` passes, including the Lighthouse and size budgets, and its output is shown.
- [ ] The diff has been reviewed against this spec in a fresh context.
- [ ] After merge, checked by Ryan: the NYC Public Golf row on `https://ryankelley7.github.io/` links to the app and reads `ryankelley7.github.io/nyc-golf →` on hover.
