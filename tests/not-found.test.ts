// An unknown URL gets the 404 page, in the same style, with a link home.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Page } from 'puppeteer-core';
import { afterAll, beforeAll, expect, inject, test } from 'vitest';
import { attributes, openSite, texts, type Site } from './helpers/browser.ts';

let server: Site;
let page: Page;

beforeAll(async () => {
  server = await openSite(inject('site').dist);
  page = await server.open({ path: '/no/such/page' });
});
afterAll(() => server?.close());

test('an unknown URL answers 404 with the not-found page', async () => {
  const response = await fetch(server.url + '/no/such/page');
  expect(response.status).toBe(404);
  expect(await texts(page, 'h1')).toEqual(['This page does not exist.']);
  expect(await page.title()).toBe('Page not found | Ryan Kelley');
});

test('it links home', async () => {
  expect(await attributes(page, 'main a', 'href')).toEqual(['/']);
  expect(await texts(page, 'main a')).toEqual(['Go to the home page']);
});

test('it has the same header, whose links lead back to the home page', async () => {
  expect(await texts(page, 'header a')).toEqual(['Ryan Kelley', 'Projects', 'About', 'Contact', 'Resume']);
  expect(await attributes(page, 'header a', 'href')).toEqual(['/', '/#projects', '/#about', '/#contact', '/resume.pdf']);
});

test('it uses the same styles as the home page, even from a nested URL', async () => {
  const home = await server.open();
  const style = (target: Page) =>
    target.evaluate(() => ({
      background: getComputedStyle(document.body).backgroundColor,
      heading: getComputedStyle(document.querySelector('h1')!).fontFamily,
      header: getComputedStyle(document.querySelector('header')!).position,
      serifLoaded: document.fonts.check('500 32px Newsreader'),
    }));
  expect(await style(page)).toEqual(await style(home));
  expect((await style(page)).serifLoaded).toBe(true);
  await home.close();
});

test('it is kept out of search results and the sitemap', async () => {
  expect(await attributes(page, 'meta[name="robots"]', 'content')).toEqual(['noindex']);
  expect(await page.$$eval('link[rel="canonical"], meta[property="og:url"]', (tags) => tags.length)).toBe(0);
  const sitemap = await readFile(join(inject('site').dist, 'sitemap-0.xml'), 'utf8');
  expect(sitemap).not.toContain('404');
});
