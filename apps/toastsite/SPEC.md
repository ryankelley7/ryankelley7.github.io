# Spec: milestone one, personal site and project hub

## Goal

Ryan Kelley gets a live personal website at `https://ryankelley7.github.io/` that is the front door to everything he builds. It is a personal site first and a resume for recruiters second: a visitor (friend, collaborator or recruiter) should leave curious about Ryan and interested in working with him. Adding a project later means adding one file, not changing code.

Since milestone one, NYC Public Golf runs at its own path on this site, `https://ryankelley7.github.io/nyc-golf/`, deployed from `apps/nyc-golf/` in this repo, and its row in the Projects section links to it. Ryan checked the live app on his phone before asking for the link, on 2026-12-17. CineVenn runs at `https://ryankelley7.github.io/cinevenn/`, deployed from `apps/cinevenn/`, and has a row of its own. Ryan tested the matching between two users on the live app before asking for that, on 2026-12-25.

## Requirements

### Page structure

- The site is one page at `/` with these parts in order: intro, Projects (`#projects`), About (`#about`), Contact (`#contact`).
- A sticky header shows "Ryan Kelley" (links to the top) and links to Projects, About, Contact and Resume. The Resume link downloads the PDF. The light and dark switch sits at the header's right edge. Below 40rem wide, the header is two rows: the name and the switch, then the links.
- The intro's `h1` is: "I build backend systems for work and small tools for my own life."
- The Projects section is a paired layout with two labelled lists, "For myself" and "At work". They sit side by side at viewport widths of 48rem and up, and stack below that, "For myself" first.
- "For myself" lists every project from the content collection, newest start date first, with ties ordered by title.
- "At work" is one sentence and a resume link, with no list of achievements: "Software Engineer at Walmart Global Tech on the Pricing Anomaly Detection Team."
- The About section is one short paragraph about life outside work, because "At work" covers the job. The copy is: "I live in NYC. I play tennis, golf and like to cook." It has no photo and no empty photo slot.
- The Contact section links to email (`mailto:ryan.ace.kelley@gmail.com`), GitHub (`https://github.com/ryankelley7`) and LinkedIn (`https://linkedin.com/in/ryankelley7`), each with a minimalist inline SVG icon and an accessible name, plus the resume download.
- An unknown URL shows a 404 page in the same style with a link home.
- All site copy other than project entries (headline, the "At work" sentence, About text, empty-list text), plus contact links and site metadata, lives in one data file, not inside components. Project copy lives in the project files.

### Projects content model

- Each project is one markdown file in `src/content/projects/`, validated by a schema in the Astro content config. Adding a file adds the project to the page with no code change.
- Fields: `title`, `pitch` (one line), `builtBecause` (one line), `status` (`planned`, `in-progress`, `live` or `retired`), `links.site` (optional URL), `links.repo` (optional URL), `tech` (list), `started` (year and month), `image` (optional, with required `alt` when present).
- A project row shows title, pitch, the built-because line, status, start year and tech.
- A row links to `links.site` if present, otherwise `links.repo`. With neither, the row is plain text.
- The site has exactly two entries. `cinevenn.md`:
  - title: CineVenn
  - pitch: "Friends swipe through movies, and it finds the ones they all want to watch."
  - builtBecause: "I wanted a quick way for my friends and me to agree on a movie that none of us has seen."
  - status: `live`; links.site: `https://ryankelley7.github.io/cinevenn/`; tech: Go, TypeScript, Cloud Run, Firestore; started: 2026-12
- And `nyc-golf.md`:
  - title: NYC Public Golf
  - pitch: "The top 50 public golf courses within 1.5 hours of NYC, and which ones I've played."
  - builtBecause: "I want to play every public golf course near me in New York, and this is the best way I've found to keep track."
  - status: `live`; links.site: `https://ryankelley7.github.io/nyc-golf/`; tech: TypeScript, Vite; started: 2026-10

### Design

- Minimalist and calm: generous whitespace, a narrow readable column, a neutral palette, strong typography, almost no decoration. Manual check: Ryan reviews the look in light and dark mode before merging.
- The page has a light and a dark theme. It follows the device's setting until the visitor uses the switch in the header, which is the same switch, with the same behaviour, on every app here. `shared/README.md` describes that behaviour.
- One accent colour, a deep green, is used only for links, focus rings and the status marker. Everything else is neutral.
- Headline and project titles use one self-hosted open-licence serif (Newsreader or Source Serif 4), as a Latin-subset variable `woff2` of at most 50 KB. Body text uses the system sans-serif stack. Status, dates and tech use the system monospace stack.
- Colours, fonts and the switch come from the shared style in `shared/`, which every app uses. This app defines no colour of its own. Apart from the switch, and the width below which the header has two rows, moving to the shared style changes nothing a visitor can see on this page.
- The writing is plain and first person. Manual check: Ryan reads the copy before merging.

### Interactions

- A project row that has a link shows its destination host and an arrow on hover and on keyboard focus. For a page on this site, the host is followed by the path, with no `www.` and no trailing slash, so the nyc-golf row reads `ryankelley7.github.io/nyc-golf →`. A link to another site shows only its host.
- The header marks the current section and sets `aria-current` on that link. The current section is the last one whose heading has scrolled past the bottom edge of the header; at the bottom of the page it is Contact; above Projects, no link is marked.
- Clicking a header link scrolls smoothly, and the section heading lands fully visible below the sticky header.
- With `prefers-reduced-motion: reduce`, scrolling is instant and no transitions run.
- The page is fully usable with JavaScript disabled; only the current-section marker and the light and dark switch are lost, and the switch is not shown. Shipped JavaScript, including the switch, is at most 2 KB.

### Accessibility

- Every interactive element is reachable by keyboard in a sensible order and has a visible focus state.
- The page has a skip link, landmarks and a correct heading order.
- Colours meet WCAG AA contrast in both light and dark themes: 4.5:1 for all text, including accent-coloured links, and 3:1 for focus rings and the status marker against their background. A test computes this from the colour tokens.
- The layout has no horizontal scroll at 320 px wide.

### SEO

- The page has a title, meta description, canonical URL, Open Graph tags and Twitter card tags.
- A static 1200×630 social preview image shows the name and headline in the site's typography.
- The build emits a sitemap, and `robots.txt` points to it.
- The favicon is the site's own SVG, not a framework default.

### Resume

- `public/resume.pdf` is a copy of the resume PDF Ryan provides from his own machine, downloaded as `Ryan_Kelley_Resume.pdf`. If the build session does not know where the file is, it asks him.
- Before committing it, confirm it contains no phone number or street address. It was last checked on 2027-01-01 and had neither.
- The PR description names `public/resume.pdf` as a sensitive path.

### Budgets and checks

- Lighthouse on mobile for the built home page, taking the median of three runs: performance at least 95; accessibility, best practices and SEO 100.
- The home page transfers at most 100 KB over the network (compressed size, as Lighthouse reports it), not counting the resume.
- The page makes no third-party requests: no analytics, trackers, external fonts or scripts.
- `scripts/verify` builds the site and enforces these budgets along with tests, typecheck and lint, so local runs and CI apply the same checks.

### Deploy

- A separate workflow builds the site and deploys it to GitHub Pages on every push to main, once `ci` has passed there. Then it opens every app on the live site. Ryan approved automatic deploys on merge on 2026-12-12. Manual check: after a merge, the deploy run in the repo's Actions tab succeeds.
- Writing that workflow is in scope and is not itself a deploy. The agent does not merge, run the workflow by hand or deploy any other way; the first deploy happens when Ryan merges the pull request.
- Ryan enables Pages with "GitHub Actions" as the source himself; the agent shows him the command or setting and does not run it.
- This app builds nothing at `/nyc-golf/` or `/cinevenn/`. Those paths belong to `apps/nyc-golf/` and `apps/cinevenn/`, which the root `scripts/build-site` places there.

## Edge cases

- A project with no links: plain-text row, no arrow, not focusable.
- A project with only a repo link: the row links to the repo.
- A missing field, an unknown status, a malformed URL or an image without `alt`: the build fails and names the file and field.
- Zero projects: "For myself" shows one line, "Nothing here yet.", not an empty list.
- A long title or pitch wraps inside the column.
- Loading `/#about` directly: the section heading is visible below the header, not hidden under it.
- JavaScript disabled: navigation, anchors and downloads all work, and the page follows the device's theme.
- `public/resume.pdf` missing: a test fails.
- The device's theme changes while the page is open: the page follows without a reload, unless the visitor's own choice is in force.
- A link to another site with a path, such as `https://zebra.example.com/app`: shows `zebra.example.com →`.
- A link to this site written with `www.`, or with a doubled trailing slash, such as `https://www.ryankelley7.github.io/tool//`: shows `ryankelley7.github.io/tool →`. The label already drops `www.`, and once the custom domain in the backlog lands, its bare and `www.` forms both serve this site.
- A link to this site's home page: shows `ryankelley7.github.io →`.
- The app at `/nyc-golf/` or `/cinevenn/` is down or mid-deploy: this site still builds, and its link is unchanged. Nothing here loads anything from an app, not even from the same origin.

## Out of scope

- Placeholder projects. nyc-golf and CineVenn are the only entries.
- Improving or deploying nyc-golf or CineVenn. That happens in `apps/nyc-golf/` and `apps/cinevenn/`; this site only links to them.
- Listing `/nyc-golf/` or `/cinevenn/` in this site's sitemap, which covers only the pages this app builds.
- Reusing code from the old `Personal-Website` repo. This is a fresh start.
- Anything taken from ummerr.com (layout, copy, tone, "living spec" framing, commit-count cards, project graph) or from Notion (logo, icons, illustrations, assets). The direction is inspired by Notion's feel only.
- A contact form, analytics, comments or a CMS.
- A work-history section. Detail stays in the resume PDF.

Backlog, each with the trigger that brings it in:

- `/projects` index page: more than six projects. Home then shows a featured few.
- Project detail pages: the first project that needs a write-up. The markdown body becomes the page.
- Writing section at `/writing`: Ryan's first drafted post.
- Photo in the About section: when Ryan sends one.
- Custom domain: when Ryan buys one.
- Resume as a web page: when keeping the PDF current gets annoying.
- Search: more than about twenty projects and posts combined.

## Definition of done

- [x] Every requirement has a test or a stated manual check.
- [x] `./scripts/verify` passes, including the Lighthouse and size budgets, and its output is shown.
- [x] The diff has been reviewed against this spec in a fresh context.
- [x] After merge, checked by Ryan: Pages is enabled, the site is live at `https://ryankelley7.github.io/` and the resume downloads from it.
- [x] After the nyc-golf link merges, checked by Ryan: the NYC Public Golf row on `https://ryankelley7.github.io/` links to the app and reads `ryankelley7.github.io/nyc-golf →` on hover.
- [ ] After the CineVenn link merges, checked by Ryan: the CineVenn row on `https://ryankelley7.github.io/` links to the app and reads `ryankelley7.github.io/cinevenn →` on hover.
- [ ] After the shared style merges, checked by Ryan: both themes and the switch look right on his phone and his computer.
