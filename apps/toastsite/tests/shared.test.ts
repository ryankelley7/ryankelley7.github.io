// The shared style in shared/, which this app's verify owns: the contrast of its colours, and the
// header, the controls and the light and dark switch on a page made of nothing but those files.
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from 'puppeteer-core';
import { headerHtml, inlineScript } from 'shared/html.js';
import { colorLiterals, contrast, parseColors } from 'shared/colors.js';
import { sharedStyle } from 'shared/vite.js';
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { openSite, type PageOptions, type Site } from './helpers/browser.ts';
import { root } from './helpers/build.ts';
import { rgb, sharedDirectory, sharedFile, tokens } from './helpers/tokens.ts';

const directory = join(root, '.test-builds', 'shared-style');
const LONG_NAME = 'An app whose name is far too long for the header of a small phone';

const body = `
  <main class="column">
    <h1>Title</h1>
    <p><a id="link" href="#">A link</a></p>
    <button type="button" class="button">Go</button>
    <button type="button" class="button button-main">Save</button>
    <button type="button" class="chip" aria-pressed="true">On</button>
    <button type="button" class="chip" aria-pressed="false">A</button>
    <input class="field" placeholder="Search">
    <select class="field"><option>One</option></select>
    <div class="card">Card</div>
    <p class="notice notice-error">Error</p>
    <p class="notice notice-warning">Warning</p>
    <div style="height: 3000px"></div>
  </main>`;

let site: Site;
const pages: Page[] = [];

beforeAll(async () => {
  await rm(directory, { recursive: true, force: true });
  await mkdir(directory, { recursive: true });
  await cp(sharedDirectory, directory, { recursive: true });
  // The page notes the theme it has before any of its content is parsed.
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <script>${inlineScript(sharedFile('theme.js'))}</script>
    <link rel="stylesheet" href="/base.css"><link rel="stylesheet" href="/controls.css"></head>
    <body><script>window.first = document.documentElement.dataset.theme + ' ' + getComputedStyle(document.body).backgroundColor</script>
    ${headerHtml({ app: LONG_NAME })}${body}</body></html>`;
  await writeFile(join(directory, 'index.html'), html);
  await writeFile(join(directory, 'second.html'), html);
  await writeFile(join(directory, '404.html'), 'Not found');
  site = await openSite(directory);
});
afterEach(async () => {
  // Every page shares one browser profile, so the saved choice goes before the next test.
  for (const page of pages.splice(0)) {
    if (page.isClosed()) continue;
    await page.evaluate(() => {
      try {
        localStorage.clear();
      } catch {
        // A test took storage away.
      }
    });
    await page.close();
  }
});
afterAll(() => site?.close());

async function open(options?: PageOptions): Promise<Page> {
  const page = await site.open(options);
  pages.push(page);
  return page;
}

const theme = (page: Page) =>
  page.evaluate(() => ({ theme: document.documentElement.dataset.theme, bg: getComputedStyle(document.body).backgroundColor }));
const saved = (page: Page) => page.evaluate(() => localStorage.getItem('shared-theme'));
const setDevice = (page: Page, value: 'light' | 'dark') => page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value }]);
const light = { theme: 'light', bg: rgb(tokens.light.bg) };
const dark = { theme: 'dark', bg: rgb(tokens.dark.bg) };
/** Waits for the browser to have told the page of a change made outside it. */
const becomes = (page: Page, name: 'light' | 'dark') =>
  page.waitForFunction((expected) => document.documentElement.dataset.theme === expected, { timeout: 5000, polling: 20 }, name);

test('the contrast formula matches known values', () => {
  expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
  expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
});

test('colours are read from CSS with a value for each theme', () => {
  expect(parseColors('--a: light-dark(#111111, #222222); --b:#333333; --c: 4rem;')).toEqual({
    light: { a: '#111111', b: '#333333' },
    dark: { a: '#222222', b: '#333333' },
  });
});

test('colours written out in a stylesheet are found, and variables, other words and the device\'s colours are not', () => {
  const css = `.red { color: crimson; border: 1px solid #ABC } a:hover { background: rgb(1 2 3); fill:white }
    /* green: gold; */ .tan { color: var(--red-dot); white-space: nowrap; outline: 2px solid CanvasText; background: none }`;
  expect(colorLiterals(css)).toEqual(['crimson', '#ABC', 'rgb(', 'white']);
});

describe.each(['light', 'dark'] as const)('%s theme', (name) => {
  const colors = tokens[name];
  const surfaces = ['bg', 'card', 'error-bg', 'warning-bg'];

  test.each([
    ['text', ['bg', 'card']],
    ['muted', ['bg', 'card']],
    ['accent', ['bg', 'card']],
    ['on-accent', ['accent']],
    // The chosen chip is drawn the other way round.
    ['bg', ['text']],
    // Error text also stands on its own, under a form.
    ['error-text', ['error-bg', 'bg', 'card']],
    ['warning-text', ['warning-bg']],
  ])('%s text has at least 4.5:1 contrast on %s', (text, behind) => {
    for (const surface of behind) expect(contrast(colors[text], colors[surface]), surface).toBeGreaterThanOrEqual(4.5);
  });

  test.each(['edge', 'accent', 'text'])('%s, as a control edge or a focus ring, has at least 3:1 contrast everywhere', (line) => {
    for (const surface of surfaces) expect(contrast(colors[line], colors[surface]), surface).toBeGreaterThanOrEqual(3);
  });

  test('the accent is a green', () => {
    const [r, g, b] = [1, 3, 5].map((start) => parseInt(colors.accent.slice(start, start + 2), 16));
    expect(g).toBeGreaterThan(r);
    expect(g).toBeGreaterThan(b);
  });
});

test('each colour is defined once, and the rules use only those', () => {
  const css = sharedFile('base.css') + sharedFile('controls.css');
  const names = [...css.matchAll(/^\s*--([\w-]+):\s*light-dark\(/gm)].map((match) => match[1]);
  expect(new Set(names).size).toBe(names.length);
  expect(names.sort()).toEqual(Object.keys(tokens.light).sort());
  expect(colorLiterals(css.replace(/^\s*--[\w-]+:.*$/gm, ''))).toEqual([]);
});

describe('the light and dark switch', () => {
  test('the page follows the device until a press, which changes to the other theme and is saved', async () => {
    const page = await open({ scheme: 'light' });
    expect(await theme(page)).toEqual(light);
    await setDevice(page, 'dark');
    await becomes(page, 'dark');
    expect(await theme(page)).toEqual(dark);
    await setDevice(page, 'light');
    await becomes(page, 'light');
    expect(await theme(page)).toEqual(light);
    expect(await saved(page)).toBeNull();

    await page.click('.theme-switch');
    expect(await theme(page)).toEqual(dark);
    expect(await saved(page)).toBe('dark');
    // A saved choice stays in force when the device changes.
    const heard = page.evaluate(() => new Promise((done) => matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => setTimeout(done))));
    await setDevice(page, 'dark');
    await heard;
    await setDevice(page, 'light');
    expect(await theme(page)).toEqual(dark);
  });

  test('a press back to the device\'s own theme removes the choice, and the page follows the device again', async () => {
    const page = await open({ scheme: 'dark' });
    await page.click('.theme-switch');
    expect(await saved(page)).toBe('light');
    await page.click('.theme-switch');
    expect(await saved(page)).toBeNull();
    expect(await theme(page)).toEqual(dark);
    await setDevice(page, 'light');
    await becomes(page, 'light');
    expect(await theme(page)).toEqual(light);
  });

  test('the right theme is there before the page has any content', async () => {
    const page = await open({ scheme: 'light' });
    await page.click('.theme-switch');
    await page.reload();
    expect(await page.evaluate(() => (window as unknown as { first: string }).first)).toBe(`dark ${dark.bg}`);
    expect(await theme(page)).toEqual(dark);
  });

  test('a choice reaches tabs that are already open, and clearing storage sends them back to the device', async () => {
    const first = await open({ scheme: 'light' });
    const second = await open({ scheme: 'light', path: '/second.html' });
    await first.bringToFront();
    await first.click('.theme-switch');
    await becomes(second, 'dark');
    expect(await theme(second)).toEqual(dark);
    await second.evaluate(() => localStorage.clear());
    await becomes(first, 'light');
    expect(await theme(first)).toEqual(light);
  });

  test('a page the Back button brings back shows a choice made since', async () => {
    const page = await open({ scheme: 'light' });
    await page.goto(site.url + '/second.html');
    await page.click('.theme-switch');
    await page.goBack();
    await becomes(page, 'dark');
    expect(await theme(page)).toEqual(dark);
  });

  test('a page restored from memory reads the choice again', async () => {
    const page = await open({ scheme: 'light' });
    // Writing in the page itself sends it no storage event, as a page kept in memory hears none.
    await page.evaluate(() => localStorage.setItem('shared-theme', 'dark'));
    expect(await theme(page)).toEqual(light);
    await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    expect(await theme(page)).toEqual(dark);
  });

  test.each(['', 'auto', 'DARK', '"dark"', 'null'])('a saved value of %j is ignored', async (value) => {
    const page = await open({ scheme: 'light' });
    await page.evaluate((text) => localStorage.setItem('shared-theme', text), value);
    await page.reload();
    expect(await theme(page)).toEqual(light);
  });

  test.each([
    ['unavailable', () => Object.defineProperty(window, 'localStorage', { get: () => { throw new DOMException('No', 'SecurityError'); } })],
    ['full', () => { Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); }; }],
  ])('with storage %s it still works on the open page, with no error, and the choice is lost on reload', async (_, breakStorage) => {
    const page = await open({ scheme: 'light' });
    const errors: unknown[] = [];
    page.on('pageerror', (error) => errors.push(error));
    await page.evaluateOnNewDocument(breakStorage);
    await page.reload();
    await page.click('.theme-switch');
    expect(await theme(page)).toEqual(dark);
    await page.click('.theme-switch');
    expect(await theme(page)).toEqual(light);
    await page.click('.theme-switch');
    await page.reload();
    expect(await theme(page)).toEqual(light);
    expect(errors).toEqual([]);
  });

  test('without JavaScript the page follows the device and the switch is not shown', async () => {
    for (const [scheme, expected] of [['light', light], ['dark', dark]] as const) {
      const page = await open({ scheme, javascript: false });
      expect((await theme(page)).bg).toBe(expected.bg);
      expect(await page.$eval('.theme-switch', (button) => getComputedStyle(button).visibility)).toBe('hidden');
    }
  });

  test('it is a button of at least 44×44 pixels whose name and icon say what a press will do', async () => {
    const page = await open({ scheme: 'light', width: 320 });
    const button = async () => {
      const handle = (await page.$('.theme-switch'))!;
      const box = (await handle.boundingBox())!;
      const node = await page.accessibility.snapshot({ root: handle });
      const icons = await handle.$$eval('svg', (all) => all.filter((icon) => icon.getBoundingClientRect().width > 0).length);
      return { role: node?.role, name: node?.name, bigEnough: box.width >= 44 && box.height >= 44, icons };
    };
    expect(await button()).toEqual({ role: 'button', name: 'Switch to dark mode', bigEnough: true, icons: 1 });
    await page.focus('.theme-switch');
    await page.keyboard.press('Enter');
    expect(await button()).toEqual({ role: 'button', name: 'Switch to light mode', bigEnough: true, icons: 1 });
  });

  test('a dark page prints in the light colours, because paper is white', async () => {
    const page = await open({ scheme: 'dark' });
    await page.emulateMediaType('print');
    expect((await theme(page)).bg).toBe(light.bg);
  });
});

describe('the header of an app', () => {
  test('links the name to the home page, then shows the app and the switch', async () => {
    const page = await open();
    expect(await page.$eval('.site-name', (link) => [link.textContent, link.getAttribute('href')])).toEqual(['Ryan Kelley', '/']);
    expect(await page.$eval('.site-app', (name) => name.textContent)).toBe(`/${LONG_NAME}`);
    expect(await page.$$eval('.site-nav > *', (parts) => parts.map((part) => part.className))).toEqual(['site-name', 'site-app site-here', 'theme-switch']);
  });

  test('text from an app is escaped', () => {
    expect(headerHtml({ app: 'Fish & <b>"Chips"</b>' })).toContain('Fish &amp; &lt;b&gt;&quot;Chips&quot;&lt;/b&gt;');
  });

  test('scrolls away with the page', async () => {
    const page = await open();
    await page.evaluate(() => window.scrollTo(0, 500));
    expect(await page.$eval('.site-header', (header) => header.getBoundingClientRect().bottom)).toBeLessThan(0);
  });

  test('at 320 px a long name is cut short with an ellipsis, and nothing scrolls sideways or moves the switch', async () => {
    const page = await open({ width: 320 });
    const result = await page.evaluate(() => {
      const name = document.querySelector('.site-app')!;
      const toggle = document.querySelector('.theme-switch')!.getBoundingClientRect();
      return {
        cut: name.scrollWidth > name.clientWidth && getComputedStyle(name).textOverflow,
        clear: name.getBoundingClientRect().right <= toggle.left,
        oneRow: document.querySelector('.site-header')!.getBoundingClientRect().height,
        inside: toggle.right <= 320,
        scrolls: document.documentElement.scrollWidth > 320,
      };
    });
    expect(result).toEqual({ cut: 'ellipsis', clear: true, oneRow: 56, inside: true, scrolls: false });
  });

  test('the name can be tapped over 44×44 pixels', async () => {
    const page = await open({ width: 320 });
    const hits = await page.evaluate(() => {
      const name = document.querySelector('.site-name')!;
      const box = name.getBoundingClientRect();
      const middle = (box.top + box.bottom) / 2;
      return [-21.5, 0, 21.5].map((offset) => document.elementFromPoint(box.left + 1, middle + offset) === name && box.width >= 44);
    });
    expect(hits).toEqual([true, true, true]);
  });
});

test('every shared control is at least 44×44 pixels', async () => {
  const page = await open({ width: 320 });
  const small = await page.$$eval('main button, main input, main select', (controls) =>
    controls.map((control) => control.getBoundingClientRect()).filter((box) => box.width < 44 || box.height < 44).length,
  );
  expect(small).toBe(0);
});

test('the Vite plugin puts the script in the head as a plain script, preloads the font and adds the header', () => {
  const plugin = sharedStyle({ app: 'Example' });
  plugin.configResolved({ base: '/example/' });
  const page = '<html><head></head><body class="x"><main></main></body></html>';
  const { html, tags } = plugin.transformIndexHtml(page, { bundle: { 'assets/newsreader-a1b2.woff2': {}, 'assets/index.js': {} } });
  expect(html).toContain(`<body class="x">${headerHtml({ app: 'Example' })}<main>`);
  expect(tags.map(({ tag, injectTo }) => [tag, injectTo])).toEqual([['script', 'head'], ['link', 'head']]);
  expect(tags[0]).not.toHaveProperty('attrs');
  expect(tags[1]).toHaveProperty('attrs.href', '/example/assets/newsreader-a1b2.woff2');
  // The dev server has no bundle, and its page still has the script and the header.
  expect(plugin.transformIndexHtml(page, {}).tags).toHaveLength(1);
});

describe("an app's own title font", () => {
  const font = { file: 'own-font', licence: new URL('fonts/newsreader-OFL.txt', sharedDirectory) };
  const baseCss = fileURLToPath(new URL('base.css', sharedDirectory));
  const css = sharedFile('base.css');

  test('is preloaded in place of Newsreader', () => {
    const plugin = sharedStyle({ app: 'Example', font });
    plugin.configResolved({ base: '/example/' });
    const bundle = { 'assets/newsreader-a1b2.woff2': {}, 'assets/own-font-a1b2.woff': {}, 'assets/own-font-a1b2.woff2': {} };
    const { tags } = plugin.transformIndexHtml('<body></body>', { bundle });
    expect(tags).toHaveLength(2);
    expect(tags[1]).toHaveProperty('attrs.href', '/example/assets/own-font-a1b2.woff2');
  });

  test('takes Newsreader, and nothing else, out of base.css', () => {
    const { code = '' } = sharedStyle({ app: 'Example', font }).transform(css, baseCss) ?? {};
    expect(code).not.toContain('@font-face');
    expect(code).not.toContain('.woff2');
    expect(parseColors(code)).toEqual(parseColors(css));
    expect(css.length - code.length).toBe(/@font-face\s*\{[^}]*\}/.exec(css)?.[0].length);
  });

  test('leaves other stylesheets alone, and base.css too when the app names no font', () => {
    expect(sharedStyle({ app: 'Example', font }).transform(css, '/app/src/base.css')).toBeUndefined();
    expect(sharedStyle({ app: 'Example' }).transform(css, baseCss)).toBeUndefined();
  });

  test('has its licence put in the build under its own name', () => {
    const files: { fileName: string; source: string }[] = [];
    const emitFile = (file: { type: 'asset'; fileName: string; source: string }) => files.push(file);
    const licence = new URL('README.md', sharedDirectory);
    sharedStyle({ app: 'Example', font: { file: 'own-font', licence } }).generateBundle.call({ emitFile });
    expect(files).toEqual([{ type: 'asset', fileName: 'assets/README.md', source: sharedFile('README.md') }]);
  });
});
