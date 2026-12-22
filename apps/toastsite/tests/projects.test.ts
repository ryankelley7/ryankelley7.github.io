// The projects content model, checked on throwaway builds with different project files.
import type { Page } from 'puppeteer-core';
import { afterAll, beforeAll, describe, expect, inject, test } from 'vitest';
import { site } from '../src/data/site.ts';
import { attributes, openSite, texts, type Site } from './helpers/browser.ts';

const fixtures = inject('fixtures');

describe('links to pages on this site', () => {
  let server: Site;
  let page: Page;

  beforeAll(async () => {
    expect(fixtures['own-site'].ok, fixtures['own-site'].output).toBe(true);
    server = await openSite(fixtures['own-site'].dist);
    page = await server.open();
  });
  afterAll(() => server?.close());

  test('show the path as well as the host, with no www. or trailing slash', async () => {
    const host = new URL(site.url).host;
    // Rows are App, Home and Www: the same start date, so ordered by title.
    expect(await texts(page, '.project-destination')).toEqual([`${host}/app →`, `${host} →`, `${host}/tool →`]);
  });
});

describe('several projects', () => {
  let server: Site;
  let page: Page;

  beforeAll(async () => {
    expect(fixtures.many.ok, fixtures.many.output).toBe(true);
    server = await openSite(fixtures.many.dist);
    page = await server.open();
  });
  afterAll(() => server?.close());

  // Rows by title, in the order the page must show them.
  const order = ['Newest', 'Apple', 'Zebra', 'Middle', 'Oldest'];
  const row = (title: string) => `.project:nth-child(${order.indexOf(title) + 1})`;

  test('every file becomes a row, newest start first, ties ordered by title', async () => {
    const titles = await texts(page, '.project-title');
    expect(titles.map((title) => title.split(' ')[0])).toEqual(order);
  });

  test('a row shows title, pitch, the built-because line, status, start year and tech', async () => {
    const zebra = await page.$eval(row('Zebra'), (element) => ({
      title: element.querySelector('.project-title')?.textContent?.trim(),
      pitch: element.querySelector('.project-pitch')?.textContent,
      because: element.querySelector('.project-because')?.textContent,
      meta: [...element.querySelectorAll('dd')].map((dd) => dd.textContent?.trim()),
    }));
    expect(zebra).toEqual({
      title: 'Zebra',
      pitch: 'A one-line pitch.',
      because: 'I wanted it to exist.',
      meta: ['live', '2026', 'TypeScript'],
    });
  });

  test('a date written without quotes is read the same way', async () => {
    expect(await texts(page, `${row('Middle')} dd`)).toEqual(['live', '2024', 'Go']);
  });

  test('each status has its label and a marker in the accent colour', async () => {
    expect(await texts(page, '.project-status')).toEqual(['in progress', 'planned', 'live', 'live', 'retired']);
    const accent = await page.evaluate(() => {
      const probe = document.createElement('span');
      probe.style.color = 'var(--accent)';
      document.body.append(probe);
      const colour = getComputedStyle(probe).color;
      probe.remove();
      return colour;
    });
    const borders = await page.$$eval('.status-marker', (markers) => markers.map((marker) => getComputedStyle(marker).borderTopColor));
    expect(borders).toEqual(Array(5).fill(accent));
  });

  test('a row links to the site when there is one', async () => {
    expect(await attributes(page, `${row('Zebra')} a`, 'href')).toEqual(['https://zebra.example.com/app']);
  });

  test('a row with only a repo link links to the repo', async () => {
    expect(await attributes(page, `${row('Apple')} a`, 'href')).toEqual(['https://www.github.com/example/apple']);
  });

  test('a row with no links is plain text with no arrow, and cannot take focus', async () => {
    const plain = await page.$eval(row('Newest'), (element) => ({
      links: element.querySelectorAll('a').length,
      focusable: element.querySelectorAll('a, button, [tabindex]').length,
      destination: element.querySelectorAll('.project-destination').length,
      text: element.textContent ?? '',
    }));
    expect(plain).toMatchObject({ links: 0, focusable: 0, destination: 0 });
    expect(plain.text).not.toContain('→');
  });

  test('a linked row shows its destination host and an arrow only on hover', async () => {
    const destination = `${row('Zebra')} .project-destination`;
    const opacity = () => page.$eval(destination, (element) => getComputedStyle(element).opacity);
    // A link to another site shows only its host, even when the link has a path.
    expect(await texts(page, destination)).toEqual(['zebra.example.com →']);
    await page.mouse.move(0, 0);
    expect(await opacity()).toBe('0');
    // Anywhere on the row counts, not only the title.
    await page.hover(`${row('Zebra')} .project-pitch`);
    expect(await opacity()).toBe('1');
    await page.mouse.move(0, 0);
    expect(await opacity()).toBe('0');
    expect(await texts(page, `${row('Apple')} .project-destination`)).toEqual(['github.com →']);
  });

  test('a linked row shows its destination on keyboard focus, with a visible focus ring', async () => {
    const opacity = () => page.$eval(`${row('Apple')} .project-destination`, (element) => getComputedStyle(element).opacity);
    expect(await opacity()).toBe('0');
    // Tab from the switch, the last thing in the header: the plain "Newest" row is skipped and "Apple" comes first.
    await page.focus('.theme-switch');
    await page.keyboard.press('Tab');
    const focused = await page.evaluate(() => ({
      text: document.activeElement?.textContent,
      outline: getComputedStyle(document.activeElement!).outlineStyle,
      width: getComputedStyle(document.activeElement!).outlineWidth,
    }));
    expect(focused).toEqual({ text: 'Apple', outline: 'solid', width: '2px' });
    expect(await opacity()).toBe('1');
  });

  test('clicking anywhere on a linked row follows its link', async () => {
    const target = await page.$eval(`${row('Zebra')} .project-pitch`, (pitch) => {
      pitch.scrollIntoView({ block: 'center' });
      const box = pitch.getBoundingClientRect();
      return document.elementFromPoint(box.left + 5, box.top + 5)?.closest('a')?.getAttribute('href');
    });
    expect(target).toBe('https://zebra.example.com/app');
  });

  test('a long title and pitch wrap inside the column at 320 px', async () => {
    const narrow = await server.open({ width: 320 });
    const widths = await narrow.evaluate(() => ({
      page: document.documentElement.scrollWidth,
      viewport: document.documentElement.clientWidth,
      overflowing: [...document.querySelectorAll('.project *')].filter((element) => element.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5).length,
    }));
    await narrow.close();
    expect(widths.page).toBe(widths.viewport);
    expect(widths.overflowing).toBe(0);
  });

  test('a project may carry an image, as long as it has alt text', () => {
    // The Zebra fixture has one, and the build passed. Rows do not show images in milestone one.
    expect(fixtures.many.ok).toBe(true);
  });

  test('a project with no tech has no empty tech entry', async () => {
    expect(await texts(page, `${row('Oldest')} dd`)).toEqual(['retired', '2019']);
  });
});

describe('zero projects', () => {
  test('"For myself" shows one line instead of an empty list', async () => {
    expect(fixtures.empty.ok, fixtures.empty.output).toBe(true);
    const server = await openSite(fixtures.empty.dist);
    try {
      const page = await server.open();
      expect(await texts(page, '.pair-main > *')).toEqual(['For myself', 'Nothing here yet.']);
      expect(await page.$$eval('.pair-main ul, .pair-main li', (lists) => lists.length)).toBe(0);
    } finally {
      await server.close();
    }
  });
});

describe('a project file that breaks the schema fails the build and names the file and field', () => {
  test.each([
    ['missing-field', 'pitch'],
    ['unknown-status', 'status'],
    ['malformed-url', 'links.site'],
    ['script-url', 'links.repo'],
    ['image-without-alt', 'image.alt'],
    ['two-line-pitch', 'pitch'],
    ['bad-date', 'started'],
  ] as const)('%s: %s', (name, field) => {
    const build = fixtures[name];
    expect(build.ok, build.output).toBe(false);
    expect(build.output).toContain('src/content/projects/broken-entry.md');
    expect(build.output).toMatch(new RegExp(`\\b${field.replace('.', '\\.')}: `));
  });
});
