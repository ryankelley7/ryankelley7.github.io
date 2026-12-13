// Draws public/social-preview.png, the 1200×630 image link previews show.
// Run it again with `npm run social-preview` after changing the name, headline, font or colours.
// A test fails until you do.
import { writeFile } from 'node:fs/promises';
import { site } from '../src/data/site.ts';
import { launchChrome } from './lib/browser.ts';
import { fingerprint, socialPreviewHtml, stampPng } from './lib/social-preview.ts';

const html = await socialPreviewHtml();
const { width, height } = site.socialImage;
const output = new URL(`../public${site.socialImage.path}`, import.meta.url);

const browser = await launchChrome();
try {
  const page = await browser.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: 1 });
  await page.setContent(html, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const png = stampPng(await page.screenshot({ type: 'png' }), fingerprint(html));
  await writeFile(output, png);
  console.log(`Wrote public${site.socialImage.path} (${png.length} bytes)`);
} finally {
  await browser.close();
}
