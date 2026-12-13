// Draws public/social-preview.png, the 1200×630 image link previews show.
// Run it again with `npm run social-preview` after changing the name, headline, font or colours.
import { readFile, writeFile } from 'node:fs/promises';
import { site } from '../src/data/site.ts';
import { tokens } from '../src/styles/tokens.ts';
import { launchChrome } from './lib/browser.ts';

const root = new URL('../', import.meta.url);
const font = await readFile(new URL('public/fonts/newsreader-latin-wght-400-700.woff2', root));
const { bg, text, muted, accent } = tokens.light;
const { width, height } = site.socialImage;

const escapeHtml = (value: string) =>
  value.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

const html = `<!doctype html>
<meta charset="utf-8">
<style>
  @font-face {
    font-family: Newsreader;
    src: url(data:font/woff2;base64,${font.toString('base64')}) format('woff2');
    font-weight: 400 700;
  }
  html, body { margin: 0; }
  body {
    box-sizing: border-box;
    width: ${width}px;
    height: ${height}px;
    padding: 76px 88px 72px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    background: ${bg};
    color: ${text};
    font-family: system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .name { display: flex; align-items: center; gap: 18px; font-size: 32px; font-weight: 600; }
  .marker { width: 16px; height: 16px; border-radius: 50%; background: ${accent}; }
  h1 {
    margin: 0;
    max-width: 960px;
    font-family: Newsreader, Georgia, serif;
    font-size: 84px;
    font-weight: 500;
    line-height: 1.08;
    letter-spacing: -0.015em;
    text-wrap: balance;
  }
  .address {
    color: ${muted};
    font-family: ui-monospace, 'SF Mono', SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 24px;
  }
</style>
<div class="name"><span class="marker"></span>${escapeHtml(site.name)}</div>
<h1>${escapeHtml(site.headline)}</h1>
<div class="address">${escapeHtml(new URL(site.url).host)}</div>`;

const browser = await launchChrome();
try {
  const page = await browser.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: 1 });
  await page.setContent(html, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  const png = await page.screenshot({ type: 'png', optimizeForSpeed: false });
  await writeFile(new URL(`public${site.socialImage.path}`, root), png);
  console.log(`Wrote public${site.socialImage.path} (${png.length} bytes)`);
} finally {
  await browser.close();
}
