// Serves a built site and opens pages on it in Chrome.
import type { Browser, Page } from 'puppeteer-core';
import { launchChrome } from '../../scripts/lib/browser.ts';
import { serveStatic, type StaticServer } from '../../scripts/lib/static-server.ts';

export type PageOptions = {
  path?: string;
  width?: number;
  height?: number;
  javascript?: boolean;
  scheme?: 'light' | 'dark';
  reducedMotion?: boolean;
};

export type Site = {
  url: string;
  open: (options?: PageOptions) => Promise<Page>;
  close: () => Promise<void>;
};

export async function openSite(directory: string): Promise<Site> {
  const server: StaticServer = await serveStatic(directory);
  const browser: Browser = await launchChrome();
  return {
    url: server.url,
    async open({
      path = '/',
      width = 1280,
      height = 800,
      javascript = true,
      scheme = 'light',
      reducedMotion = true,
    } = {}) {
      const page = await browser.newPage();
      await page.setViewport({ width, height });
      await page.setJavaScriptEnabled(javascript);
      await page.emulateMediaFeatures([
        { name: 'prefers-color-scheme', value: scheme },
        { name: 'prefers-reduced-motion', value: reducedMotion ? 'reduce' : 'no-preference' },
      ]);
      await page.goto(server.url + path, { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      return page;
    },
    async close() {
      await browser.close();
      await server.close();
    },
  };
}

/** Text of every element matching the selector, with whitespace collapsed. */
export function texts(page: Page, selector: string): Promise<string[]> {
  return page.$$eval(selector, (elements) =>
    elements.map((element) => (element.textContent ?? '').replace(/\s+/g, ' ').trim()),
  );
}

/** The value of one attribute on every element matching the selector. */
export function attributes(page: Page, selector: string, name: string): Promise<(string | null)[]> {
  return page.$$eval(selector, (elements, attribute) => elements.map((element) => element.getAttribute(attribute)), name);
}
