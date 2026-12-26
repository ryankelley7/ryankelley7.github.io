// The built home page, loaded in Chrome: structure, copy, links, SEO tags and static files.
import { readdir, readFile, stat } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import type { Page } from 'puppeteer-core';
import { afterAll, beforeAll, describe, expect, inject, test } from 'vitest';
import { colorLiterals } from 'shared/colors.js';
import { site } from '../src/data/site.ts';
import { fingerprint, readStamp, socialPreviewHtml } from '../scripts/lib/social-preview.ts';
import { attributes, openSite, texts, type Site } from './helpers/browser.ts';
import { root } from './helpers/build.ts';
import { sharedFile, tokens } from './helpers/tokens.ts';

const dist = inject('site').dist;
let server: Site;
let page: Page;
let html: string;

beforeAll(async () => {
  server = await openSite(dist);
  page = await server.open();
  html = await readFile(join(dist, 'index.html'), 'utf8');
});
afterAll(() => server?.close());

async function filesUnder(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true });
  return entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));
}

describe('page structure', () => {
  test('has the intro, Projects, About and Contact in that order', async () => {
    const order = await page.$$eval('main h1, main section[id]', (elements) =>
      elements.map((element) => (element.tagName === 'H1' ? 'intro' : element.id)),
    );
    expect(order).toEqual(['intro', 'projects', 'about', 'contact']);
  });

  test('the h1 is the headline', async () => {
    expect(await texts(page, 'h1')).toEqual([
      'I build backend systems for work and small tools for my own life.',
    ]);
  });

  test('the header is sticky and links to the top, the sections and the resume', async () => {
    expect(await page.$eval('header', (header) => getComputedStyle(header).position)).toBe('sticky');
    expect(await texts(page, 'header a')).toEqual(['Ryan Kelley', 'Projects', 'About', 'Contact', 'Resume']);
    expect(await attributes(page, 'header a', 'href')).toEqual([
      '#top',
      '#projects',
      '#about',
      '#contact',
      '/resume.pdf',
    ]);
  });

  test('every resume link downloads the PDF as Ryan_Kelley_Resume.pdf', async () => {
    const downloads = await attributes(page, 'a[href="/resume.pdf"]', 'download');
    // Header, "At work" and Contact.
    expect(downloads).toEqual(Array(3).fill('Ryan_Kelley_Resume.pdf'));
    expect(await page.$$eval('header a[download], .pair-side a[download], #contact a[download]', (a) => a.length)).toBe(3);
  });

  test('Projects has two labelled lists, "For myself" first', async () => {
    expect(await texts(page, '#projects h3')).toEqual(['For myself', 'At work']);
  });

  // The page shows only the year, but the month decides the order.
  test('"For myself" shows CineVenn and the nyc-golf project, newest first, and nothing else', async () => {
    expect(await texts(page, '.project-title')).toEqual(['CineVenn', 'NYC Public Golf']);
    const [cinevenn, golf] = await texts(page, '.project');
    expect(cinevenn).toContain('Friends swipe through movies, and it finds the ones they all want to watch.');
    expect(cinevenn).toContain('I wanted a quick way for my friends and me to agree on a movie that none of us has seen.');
    expect(golf).toContain("The top 50 public golf courses within two hours of Grand Central, and which ones I've played.");
    expect(golf).toContain("I want to play every public golf course near me in New York, and this is the best way I've found to keep track.");
    expect(await texts(page, '.project dd')).toEqual([
      ...['live', '2026', 'Go, TypeScript, Cloud Run, Firestore'],
      ...['live', '2026', 'TypeScript, Vite'],
    ]);
    const started = async (name: string) => /^started: "(.*)"$/m.exec(await readFile(join(root, `src/content/projects/${name}.md`), 'utf8'))?.[1];
    expect([await started('cinevenn'), await started('nyc-golf')]).toEqual(['2026-12', '2026-10']);
    // They link to the apps, and a page on this site shows its path as well as the host.
    expect(await attributes(page, '.project a', 'href')).toEqual(['https://ryankelley7.github.io/cinevenn/', 'https://ryankelley7.github.io/nyc-golf/']);
    expect(await texts(page, '.project-destination')).toEqual(['ryankelley7.github.io/cinevenn →', 'ryankelley7.github.io/nyc-golf →']);
  });

  test('nothing is built at /nyc-golf/ or /cinevenn/, which their own folders fill', async () => {
    const top = (file: string) => relative(dist, file).split(sep)[0];
    expect((await filesUnder(dist)).filter((file) => /^(nyc-golf|cinevenn)(\.html)?$/.test(top(file)))).toEqual([]);
  });

  test('"At work" is one sentence and a resume link, with no list', async () => {
    expect(await texts(page, '.pair-side p')).toEqual([
      'Software Engineer at Walmart Global Tech on the Pricing Anomaly Detection Team.',
      'Resume (PDF)',
    ]);
    expect(await page.$$eval('.pair-side ul, .pair-side ol, .pair-side li', (lists) => lists.length)).toBe(0);
  });

  test('About is one paragraph, with no photo', async () => {
    expect(await texts(page, '#about p')).toEqual(['I live in NYC. I play tennis, golf and like to cook.']);
    expect(await page.$$eval('#about img, #about picture, #about figure, #about svg', (e) => e.length)).toBe(0);
    // Nothing in About besides the heading and the paragraph, so no empty photo slot either.
    expect(await page.$eval('#about', (about) => about.querySelectorAll('*').length)).toBe(3);
  });

  test('Contact links to email, GitHub, LinkedIn and the resume, each with an icon and a name', async () => {
    const links = await page.$$eval('#contact a', (anchors) =>
      anchors.map((a) => ({
        name: (a.textContent ?? '').trim(),
        href: a.getAttribute('href'),
        icons: a.querySelectorAll('svg[aria-hidden="true"]').length,
      })),
    );
    expect(links).toEqual([
      { name: 'Email', href: 'mailto:ryan.ace.kelley@gmail.com', icons: 1 },
      { name: 'GitHub', href: 'https://github.com/ryankelley7', icons: 1 },
      { name: 'LinkedIn', href: 'https://linkedin.com/in/ryankelley7', icons: 1 },
      { name: 'Resume (PDF)', href: '/resume.pdf', icons: 1 },
    ]);
  });
});

describe('accessibility', () => {
  test('the first focusable element is a skip link to the main landmark', async () => {
    const first = await page.$eval('body a', (a) => ({ href: a.getAttribute('href'), text: a.textContent }));
    expect(first).toEqual({ href: '#main', text: 'Skip to content' });
    expect(await page.$$eval('main#main', (mains) => mains.length)).toBe(1);
  });

  test('has one header, one labelled nav and one main', async () => {
    expect(await page.$$eval('body > header', (e) => e.length)).toBe(1);
    expect(await page.$$eval('main', (e) => e.length)).toBe(1);
    expect(await attributes(page, 'nav', 'aria-label')).toEqual(['Site']);
    // Each section is named by its heading.
    const named = await page.$$eval('section[id]', (sections) =>
      sections.map((section) => document.getElementById(section.getAttribute('aria-labelledby') ?? '')?.textContent),
    );
    expect(named).toEqual(['Projects', 'About', 'Contact']);
  });

  test('headings go h1, h2, h3, h4 without skipping a level', async () => {
    const levels = await page.$$eval('h1, h2, h3, h4, h5, h6', (headings) =>
      headings.map((heading) => Number(heading.tagName[1])),
    );
    expect(levels).toEqual([1, 2, 3, 4, 4, 3, 2, 2]);
  });

  test('the page declares its language', async () => {
    expect(await page.$eval('html', (element) => element.lang)).toBe('en');
  });
});

describe('SEO', () => {
  const meta = (selector: string) => page.$eval(selector, (element) => element.getAttribute('content') ?? element.getAttribute('href'));

  test('has a title, description and canonical URL', async () => {
    expect(await page.title()).toBe(site.title);
    expect(await meta('meta[name="description"]')).toBe(site.description);
    expect(await meta('link[rel="canonical"]')).toBe('https://ryankelley7.github.io/');
  });

  test('has Open Graph and Twitter card tags', async () => {
    expect(await meta('meta[property="og:title"]')).toBe(site.title);
    expect(await meta('meta[property="og:description"]')).toBe(site.description);
    expect(await meta('meta[property="og:type"]')).toBe('website');
    expect(await meta('meta[property="og:url"]')).toBe('https://ryankelley7.github.io/');
    expect(await meta('meta[property="og:image"]')).toBe('https://ryankelley7.github.io/social-preview.png');
    expect(await meta('meta[name="twitter:card"]')).toBe('summary_large_image');
    expect(await meta('meta[name="twitter:title"]')).toBe(site.title);
    expect(await meta('meta[name="twitter:description"]')).toBe(site.description);
    expect(await meta('meta[name="twitter:image"]')).toBe('https://ryankelley7.github.io/social-preview.png');
  });

  test('the social preview image is a 1200×630 PNG', async () => {
    const png = await readFile(join(dist, 'social-preview.png'));
    expect(png.subarray(1, 4).toString('latin1')).toBe('PNG');
    // Width and height sit at bytes 16 and 20 of the IHDR chunk.
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
  });

  test('the social preview image was drawn from the current name, headline, font and colours', async () => {
    // The image is a committed file. It carries a fingerprint of the page it was drawn from;
    // if this fails, run `npm run social-preview` and commit the new image.
    const html = await socialPreviewHtml();
    expect(html).toContain(`>${site.name}<`);
    expect(html).toContain(`>${site.headline}<`);
    expect(html).toContain('font-family: Newsreader');
    const png = await readFile(join(dist, 'social-preview.png'));
    expect(readStamp(png)).toBe(fingerprint(html));
  });

  test('the build emits a sitemap that lists the home page, and robots.txt points to it', async () => {
    const robots = await readFile(join(dist, 'robots.txt'), 'utf8');
    expect(robots).toMatch(/^Sitemap: https:\/\/ryankelley7\.github\.io\/sitemap-index\.xml$/m);
    expect(robots).not.toMatch(/^Disallow: \S/m);
    const index = await readFile(join(dist, 'sitemap-index.xml'), 'utf8');
    expect(index).toContain('<loc>https://ryankelley7.github.io/sitemap-0.xml</loc>');
    const sitemap = await readFile(join(dist, 'sitemap-0.xml'), 'utf8');
    expect(sitemap.match(/<loc>[^<]*<\/loc>/g)).toEqual(['<loc>https://ryankelley7.github.io/</loc>']);
  });

  test("the favicon is the site's own SVG", async () => {
    expect(await attributes(page, 'link[rel="icon"]', 'href')).toEqual(['/favicon.svg']);
    const favicon = await readFile(join(dist, 'favicon.svg'), 'utf8');
    expect(favicon).toMatch(/^<svg /);
    expect(favicon).toContain('>R</text>');
    // Neutral token colours only: the accent is kept for links, focus rings and the status marker.
    const colours = favicon.match(/#[0-9a-f]{3,8}\b/gi) ?? [];
    expect(new Set(colours)).toEqual(new Set([tokens.light.text, tokens.light.bg, tokens.dark.text, tokens.dark.bg]));
    const served = await fetch(server.url + '/favicon.svg');
    expect(served.headers.get('content-type')).toBe('image/svg+xml');
  });
});

describe('design rules that can be checked by machine', () => {
  test('headline and project titles use the serif, body the system sans, metadata the system mono', async () => {
    const family = (selector: string) => page.$eval(selector, (element) => getComputedStyle(element).fontFamily);
    expect(await family('h1')).toMatch(/^"?Newsreader"?,/);
    expect(await family('.project-title')).toMatch(/^"?Newsreader"?,/);
    expect(await family('body')).toMatch(/^system-ui,/);
    expect(await family('#about p')).toMatch(/^system-ui,/);
    expect(await family('.project dd')).toMatch(/^ui-monospace,/);
    // The serif really loaded, from this site.
    expect(await page.evaluate(() => document.fonts.check('500 32px Newsreader'))).toBe(true);
  });

  test('the only font file is one woff2 of at most 50 KB', async () => {
    const fonts = (await filesUnder(dist)).filter((file) => /\.(woff2?|ttf|otf|eot)$/.test(file));
    expect(fonts).toHaveLength(1);
    expect(fonts[0]).toMatch(/\.woff2$/);
    expect((await stat(fonts[0])).size).toBeLessThanOrEqual(50_000);
  });

  test('the font is variable and holds only the Latin subset', async () => {
    const result = await page.evaluate(() => {
      const canvas = document.createElement('canvas').getContext('2d')!;
      const width = (font: string, text: string) => {
        canvas.font = font;
        return canvas.measureText(text).width;
      };
      const sample = 'I build backend systems';
      return {
        // A variable font gets wider with each weight. A static one would give one or two widths.
        weights: [400, 500, 600, 700].map((weight) => width(`${weight} 64px Newsreader`, sample)),
        // A glyph the font holds measures differently from the fallback; a missing one measures the same.
        latin: width('64px Newsreader, monospace', 'é') !== width('64px monospace', 'é'),
        cyrillic: width('64px Newsreader, monospace', 'Ж') === width('64px monospace', 'Ж'),
        greek: width('64px Newsreader, monospace', 'λ') === width('64px monospace', 'λ'),
        vietnamese: width('64px Newsreader, monospace', 'ở') === width('64px monospace', 'ở'),
      };
    });
    const { weights } = result;
    expect(weights[0]).toBeLessThan(weights[1]);
    expect(weights[1]).toBeLessThan(weights[2]);
    expect(weights[2]).toBeLessThan(weights[3]);
    expect(result).toMatchObject({ latin: true, cyrillic: true, greek: true, vietnamese: true });
  });

  test("the font's licence is served with it", async () => {
    expect(await readFile(join(dist, 'fonts/newsreader-OFL.txt'), 'utf8')).toBe(sharedFile('fonts/newsreader-OFL.txt'));
  });

  test('the stylesheet takes every colour from the tokens', async () => {
    const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((match) => match[1]).join('\n');
    // The build shortens a colour such as #ffffff to #fff.
    const short = (hex: string) => hex.replace(/^#(.)\1(.)\2(.)\3$/, '#$1$2$3');
    const allowed = new Set<string>([...Object.values(tokens.light), ...Object.values(tokens.dark)].flatMap((hex) => [hex, short(hex)]));
    expect(colorLiterals(css).filter((literal) => !allowed.has(literal))).toEqual([]);
    expect(await filesUnder(dist).then((files) => files.filter((file) => file.endsWith('.css')))).toEqual([]);
  });

  test('the accent colour is used only for links, focus rings and the status marker', async () => {
    const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((match) => match[1]).join('\n');
    const selectors = [...css.matchAll(/([^{}]+)\{[^{}]*var\(--accent\)[^{}]*\}/g)].map((match) => match[1].trim());
    expect(selectors.sort()).toEqual([
      '.project[data-status=in-progress] .status-marker,.project[data-status=live] .status-marker',
      '.status-marker',
      ':focus-visible',
      'a',
    ]);
  });

  test('the light and dark switch is the only control that is not a link, and sits last in the header', async () => {
    expect(await page.$$eval('button, input, select', (controls) => controls.map((control) => control.className))).toEqual(['theme-switch']);
    expect(await page.$eval('header nav', (nav) => nav.lastElementChild?.className)).toBe('theme-switch');
  });

  test('the theme is set by a plain script in the head, so it is there from the first paint', async () => {
    const head = html.slice(0, html.indexOf('</head>'));
    const script = /<script>([\s\S]*?)<\/script>/.exec(head)?.[1] ?? '';
    expect(script).toContain('shared-theme');
  });
});

describe('budgets that need no browser timing', () => {
  test('shipped JavaScript is at most 2 KB', async () => {
    const inline = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((match) => match[1]);
    const files = (await filesUnder(dist)).filter((file) => /\.m?js$/.test(file));
    const sizes = await Promise.all(files.map(async (file) => (await stat(file)).size));
    const total = inline.reduce((sum, script) => sum + Buffer.byteLength(script), 0) + sizes.reduce((sum, size) => sum + size, 0);
    expect(total).toBeGreaterThan(0);
    expect(total).toBeLessThanOrEqual(2000);
  });

  test('loading the page makes no third-party requests', async () => {
    const fresh = await server.open({ path: '/404-warm-up' });
    const requested: string[] = [];
    fresh.on('request', (request) => requested.push(request.url()));
    await fresh.goto(server.url + '/', { waitUntil: 'networkidle0' });
    await fresh.close();
    expect(requested.length).toBeGreaterThan(1);
    expect(requested.filter((url) => !url.startsWith(server.url + '/'))).toEqual([]);
  });

  test('nothing on the page loads from the apps at /nyc-golf/ and /cinevenn/, which may be down or mid-deploy', async () => {
    const fresh = await server.open({ path: '/404-warm-up' });
    const requested: string[] = [];
    fresh.on('request', (request) => requested.push(new URL(request.url()).pathname));
    await fresh.goto(server.url + '/', { waitUntil: 'networkidle0' });
    // Every resource reference, including ones a browser might load later. Plain links are fine.
    const references = await fresh.$$eval('[src], [srcset], [data], link[href]', (elements) =>
      elements.flatMap((element) => ['src', 'srcset', 'data', 'href'].map((name) => element.getAttribute(name) ?? '')),
    );
    await fresh.close();
    expect(requested.filter((path) => /^\/(nyc-golf|cinevenn)/.test(path))).toEqual([]);
    expect(references.filter((reference) => /\/(nyc-golf|cinevenn)/.test(reference))).toEqual([]);
  });

  test('nothing in the built page loads from another origin', () => {
    // Links a visitor clicks and the absolute URLs in meta tags are fine; loaded resources are not.
    const loaded = [...html.matchAll(/<(?:script|img|iframe|source|video|audio|embed|object)\b[^>]*\b(?:src|data)="([^"]+)"/g), ...html.matchAll(/<link\b(?![^>]*rel="canonical")[^>]*\bhref="([^"]+)"/g), ...html.matchAll(/url\(([^)]+)\)/g)].map((match) => match[1]);
    expect(loaded.length).toBeGreaterThan(0);
    expect(loaded.filter((url) => !/^\/(?!\/)/.test(url.replace(/^["']/, '')))).toEqual([]);
  });
});

describe('copy lives in the data file', () => {
  test('no component, layout or page contains site copy', async () => {
    const sources = (await filesUnder(join(root, 'src'))).filter((file) => file.endsWith('.astro'));
    expect(sources.length).toBeGreaterThan(4);
    const strings: string[] = [];
    const collect = (value: unknown) => {
      if (typeof value === 'string') strings.push(value);
      else if (value && typeof value === 'object') Object.values(value).forEach(collect);
    };
    collect(site);
    // Short values such as ids ("about") are also ordinary words in code, so check the real copy:
    // anything with a space in it, plus addresses.
    const copy = strings.filter((value) => /\s|:\/\/|@/.test(value));
    expect(copy).toContain(site.headline);
    expect(copy).toContain(site.projects.atWork.sentence);
    expect(copy).toContain(site.projects.forMyself.empty);
    expect(copy).toContain(site.about.paragraphs[0]);
    for (const file of sources) {
      const source = await readFile(file, 'utf8');
      for (const value of copy) expect(source, `${file} contains "${value}"`).not.toContain(value);
      // No visible text is typed straight into markup either: every text node is an expression.
      const markup = source.replace(/^---[\s\S]*?---/, '').replace(/<script[\s\S]*?<\/script>/g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
      const typed = [...markup.matchAll(/>([^<>{}]*[A-Za-z][^<>{}]*)</g)].map((match) => match[1].trim());
      expect(typed, `${file} has text typed into its markup`).toEqual([]);
    }
  });
});
