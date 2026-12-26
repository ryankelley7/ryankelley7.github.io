# The shared style

The look every app on this site starts from: colours in a light and a dark theme, type, the header with the light and dark switch, and buttons, chips, fields, cards and notices. An app takes these in instead of keeping its own copy, so a change here changes every app. An app that needs none of it can leave it out.

An app may have a look of its own on top of these parts, when Ryan asks for one: see "A look of its own" below. The home page has the look defined here. NYC Public Golf and CineVenn each have their own.

It is plain CSS and JavaScript with no build step and no dependencies. `apps/toastsite/scripts/verify` tests, typechecks and lints it, and a change here makes the root `scripts/verify` check every app.

| File | What it holds |
| --- | --- |
| `base.css` | The colours, fonts, base text styles, page column, header and switch |
| `controls.css` | Buttons, chips, fields, cards and notices. It needs `base.css` |
| `theme.js` | The script behind the switch |
| `html.js` | `headerHtml()`, the header's markup, and `inlineScript()`, which shortens `theme.js` for putting in a page |
| `vite.js` | `sharedStyle()`, a Vite plugin that puts the script, the header and the font's preload into `index.html`, and the font's licence beside the font |
| `colors.js` | `parseColors()`, for code that cannot use CSS variables, and `contrast()` and `colorLiterals()`, for tests |
| `fonts/` | Newsreader, the title font, with its licence |

## Take it into an app

Add it as a dependency from the app's folder, then import from `shared/`:

```sh
npm install ../../shared
```

npm links the folder instead of copying it, so changes here show up straight away. Each app's build still puts its own copy of the font and the styles under the app's own path. After pulling a change that adds this dependency to an app, run `npm ci` in that app once.

**Vite.** In `vite.config.ts`, with the app's name as the header should show it:

```ts
import { sharedStyle } from 'shared/vite.js';

export default defineConfig({ base: '/my-app/', plugins: [sharedStyle({ app: 'My App' })] });
```

Then in the app's entry script, before its own styles:

```ts
import 'shared/base.css';
import 'shared/controls.css';
```

TypeScript needs `"allowJs": true` to read the types in these files' comments. `apps/nyc-golf/` is an example.

**Astro.** Import the stylesheets in the layout, put `inlineScript()` of `shared/theme.js?raw` in the head with `is:inline`, and `headerHtml({ app: 'My App' })` at the top of the body with `set:html`. Two settings in `astro.config.mjs` go with it: `server.fs.allow`, or the dev server refuses files outside the app, and `build.cssTarget`, or older phones get colours they cannot read. Serve the font's licence too, as a page that returns `shared/fonts/newsreader-OFL.txt?raw`. `apps/toastsite/` is an example.

**Anything else.** Copy the files into the app's build, not into its source, with the font's licence. Link the stylesheets, put the text of `theme.js` in an inline `<script>` in the `<head>`, and write the output of `headerHtml()` at the top of the `<body>`.

## Colours

Use the variables, never the values. Each one has a light and a dark value, defined once in `base.css`:

| Variable | Use |
| --- | --- |
| `--bg`, `--card` | The page, and cards and controls on it |
| `--text`, `--muted` | Words, and secondary words |
| `--rule` | Thin dividers and card borders. It is too faint to be the edge of a control |
| `--edge` | The edges of controls |
| `--accent`, `--on-accent` | Links, focus rings and main buttons, and the text on them |
| `--error-bg`, `--error-text`, `--warning-bg`, `--warning-text` | Notices |

Text has a contrast of at least 4.5:1 on what is behind it in both themes, and control edges and focus rings at least 3:1. `apps/toastsite/tests/shared.test.ts` computes this from the values.

Add a colour to an app only when none here fits. Define it once in the app's own stylesheet, as `--name: light-dark(#light, #dark)`. Test its contrast with `contrast()`, and that nothing else writes a colour out with `colorLiterals()`. If a second app needs it, move it here.

## A look of its own

An app with its own look still imports `base.css` and `controls.css`, so it keeps the header, the switch and the controls, how they behave and their sizes. In its own stylesheet, imported after these two, it:

- gives the variables above its own values, still as `--name: light-dark(#light, #dark)`. Every rule here follows them. Its tests check the contrasts listed above for its own values, because the tests here only know the ones in `base.css`.
- restyles a control by its class where a colour isn't enough.
- declares its own title font, if it has one, and sets `--font-serif` to it. The font's file and licence go in the app's folder, and `vite.config.ts` names them, which also leaves Newsreader out of the build:

```ts
sharedStyle({ app: 'My App', font: { file: 'my-font', licence: new URL('./src/fonts/my-font-OFL.txt', import.meta.url) } })
```

`file` is how the name of the font's `woff2` file starts. That file is preloaded, so name the one the top of the page uses.

## Type and layout

- `h1` and anything with the class `serif` use the title font, `--font-serif`. Everything else uses the device's own font, `--font-sans`.
- `.column` centres content at the width `--column`, with `--gutter` at the sides. The header follows the same width, so an app that needs a wider page sets `--column` on `:root`.
- `.visually-hidden` hides words that only a screen reader needs.

## Header

`headerHtml({ app })` gives "Ryan Kelley", linking to the home page, then the app's name, and the switch at the right edge. A long app name is cut short with an ellipsis before the switch moves. The header is `--header-h` high and scrolls away with the page. The home page passes `links` to its sections in place of `app`, and makes the header stay in view with its own styles.

## Light and dark switch

- A page follows the device's theme until the visitor presses the switch, which changes to the other theme at once.
- The choice is saved in localStorage as `shared-theme` and applies to every app, including tabs that are already open. Only `theme.js` reads or writes that key, so an app has nothing to do.
- A press that brings the page back to the device's own theme removes the saved choice, and the page follows the device again.
- `theme.js` keeps the theme that is showing in `data-theme` on `<html>`. It has to run in the head, or the page flashes the other theme as it loads.
- Without JavaScript, the page follows the device and the switch is not shown. Without storage, the switch works until the page is reloaded.
- Pages print in the light colours.

## Controls

```html
<button type="button" class="button">Export</button>
<button type="submit" class="button button-main">Save</button>
<button type="button" class="chip" aria-pressed="true">Played</button>
<label for="search">Search</label> <input type="search" class="field" id="search">
<div class="card">…</div>
<p class="notice notice-error" role="alert">Your changes were not saved.</p>
<p class="notice notice-warning">This browser held saved data the app could not read.</p>
```

- `button-main` is for the one main action of a form or card.
- A chip is a filter. `aria-pressed` says whether it is chosen, and sets its look.
- `field` is for an `input` or a `select`. Give each one a label.
- Every control is at least 44×44 CSS pixels.
- On a device that forces its own colours, as Windows contrast themes do, those colours win.

## Font

Newsreader is from https://github.com/productiontype/Newsreader, under the SIL Open Font License in `fonts/newsreader-OFL.txt`, which has to go with every copy of it. The file here is the Latin subset with its weight range narrowed to 400 to 700, which keeps it under 50 KB.
