// Behaviour that needs a real browser: layout at different widths, the current-section marker,
// anchor scrolling under the sticky header, motion preferences, themes and keyboard use.
import type { Page } from 'puppeteer-core';
import { afterAll, beforeAll, describe, expect, inject, test } from 'vitest';
import { attributes, openSite, type Site } from './helpers/browser.ts';
import { rgb, tokens } from './helpers/tokens.ts';

let server: Site;
// The fixture with several projects is long enough for the Projects and About headings to reach
// the header on the short viewports used below. The real page, with one project, is not. About and
// Contact are short, so the About heading only gets there when the viewport is shorter than they are.
let tall: Site;

beforeAll(async () => {
  server = await openSite(inject('site').dist);
  tall = await openSite(inject('fixtures').many.dist);
});
afterAll(async () => {
  await server?.close();
  await tall?.close();
});

const current = (page: Page) =>
  page.$$eval('header a[aria-current]', (links) => links.map((link) => `${link.textContent}=${link.getAttribute('aria-current')}`));

/** Waits until scrolling has stopped. Polls from outside the page, so it works without JavaScript. */
async function settle(page: Page) {
  let last = -1;
  let still = 0;
  while (still < 4) {
    await new Promise((resolve) => setTimeout(resolve, 40));
    const y = await page.evaluate(() => window.scrollY);
    still = y === last ? still + 1 : 0;
    last = y;
  }
}

/** How far the section's heading sits below the header's bottom edge, in pixels. */
const gapBelowHeader = (page: Page, id: string) =>
  page.evaluate((section) => {
    const header = document.querySelector('header')!.getBoundingClientRect();
    const heading = document.querySelector(`#${section} h2`)!.getBoundingClientRect();
    return { gap: heading.top - header.bottom, headingBottom: heading.bottom, viewport: window.innerHeight };
  }, id);

describe('layout', () => {
  const columns = (page: Page) =>
    page.evaluate(() => {
      const main = document.querySelector('.pair-main')!.getBoundingClientRect();
      const side = document.querySelector('.pair-side')!.getBoundingClientRect();
      return { sideBySide: side.left >= main.right && Math.abs(side.top - main.top) < 1, stacked: side.top >= main.bottom && side.left === main.left };
    });

  test('the two lists sit side by side from 48rem (768 px)', async () => {
    for (const width of [768, 1280]) {
      const page = await server.open({ width });
      expect(await columns(page), `at ${width}px`).toEqual({ sideBySide: true, stacked: false });
      await page.close();
    }
  });

  test('below 48rem they stack, "For myself" first', async () => {
    for (const width of [767, 320]) {
      const page = await server.open({ width });
      expect(await columns(page), `at ${width}px`).toEqual({ sideBySide: false, stacked: true });
      await page.close();
    }
  });

  test.each([320, 360, 639, 640, 767, 768, 1280])('no horizontal scroll and nothing cut off at %i px', async (width) => {
    for (const site of [server, tall]) {
      for (const path of ['/', '/missing']) {
        const page = await site.open({ width, path });
        const result = await page.evaluate(() => {
          const viewport = document.documentElement.clientWidth;
          const outside = [...document.querySelectorAll('body *:not(.skip-link):not(.visually-hidden)')].filter((element) => {
            const box = element.getBoundingClientRect();
            return box.width > 0 && (box.right > viewport + 0.5 || box.left < -0.5);
          });
          return { scrollWidth: document.documentElement.scrollWidth, viewport, outside: outside.map((element) => element.className || element.tagName) };
        });
        await page.close();
        expect(result.scrollWidth).toBe(result.viewport);
        expect(result.outside).toEqual([]);
      }
    }
  });

  test('the header keeps to its declared height, so anchors can land below it', async () => {
    for (const width of [320, 639, 640, 1280]) {
      const page = await server.open({ width });
      const result = await page.evaluate(() => {
        const header = document.querySelector('header')!;
        const links = [...header.querySelectorAll('a')].map((link) => link.getBoundingClientRect());
        return {
          height: header.getBoundingClientRect().height,
          declared: parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop),
          inside: links.every((box) => box.top >= 0 && box.bottom <= header.getBoundingClientRect().bottom),
          // Targets are at least 24 px tall.
          tall: links.every((box) => box.height >= 24),
        };
      });
      await page.close();
      expect(result, `at ${width}px`).toEqual({ height: result.declared, declared: result.declared, inside: true, tall: true });
    }
  });

  test('the switch is at the right edge, and below 40rem the links have a row of their own', async () => {
    for (const [width, rows] of [[320, 2], [639, 2], [640, 1], [1280, 1]]) {
      const page = await server.open({ width });
      const result = await page.evaluate(() => {
        const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
        const [name, links, toggle, icon] = ['.site-name', '.site-links', '.theme-switch', '.theme-switch svg'].map(box);
        const nav = document.querySelector('.site-nav')!;
        const edge = nav.getBoundingClientRect().right - parseFloat(getComputedStyle(nav).paddingRight);
        const middle = (rectangle: DOMRect) => (rectangle.top + rectangle.bottom) / 2;
        return {
          rows: links.top >= name.bottom ? 2 : 1,
          besideTheName: Math.abs(middle(name) - middle(toggle)) <= 1,
          atTheEdge: Math.abs(icon.right - edge) <= 1,
          afterTheLinks: links.top >= name.bottom || links.right <= toggle.left,
        };
      });
      await page.close();
      expect(result, `at ${width}px`).toEqual({ rows, besideTheName: true, atTheEdge: true, afterTheLinks: true });
    }
  });
});

describe('current section marker', () => {
  test.each([
    [1280, 380],
    [360, 460],
  ])('follows the reader down the page at %i×%i', async (width, height) => {
    const page = await tall.open({ width, height });
    // Above Projects, no link is marked.
    expect(await current(page)).toEqual([]);

    const scrollHeadingTo = async (id: string, offset: number) => {
      await page.evaluate(
        (section, delta) => {
          const header = document.querySelector('header')!.getBoundingClientRect();
          const heading = document.querySelector(`#${section} h2`)!.getBoundingClientRect();
          window.scrollBy(0, heading.top - header.bottom + delta);
        },
        id,
        offset,
      );
      await settle(page);
    };

    // Just before the Projects heading reaches the header's bottom edge: still nothing.
    await scrollHeadingTo('projects', -8);
    expect(await current(page)).toEqual([]);
    // Once it has reached it: Projects.
    await scrollHeadingTo('projects', 0);
    expect(await current(page)).toEqual(['Projects=location']);
    // Projects stays current until the About heading arrives.
    await scrollHeadingTo('about', -8);
    expect(await current(page)).toEqual(['Projects=location']);
    await scrollHeadingTo('about', 4);
    expect(await current(page)).toEqual(['About=location']);
    // At the bottom of the page it is Contact, though its heading never reaches the header.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await settle(page);
    expect((await gapBelowHeader(page, 'contact')).gap).toBeGreaterThan(8);
    expect(await current(page)).toEqual(['Contact=location']);
    // And back at the top, nothing again.
    await page.evaluate(() => window.scrollTo(0, 0));
    await settle(page);
    expect(await current(page)).toEqual([]);
    await page.close();
  });

  test('only one link is ever marked', async () => {
    const page = await tall.open({ height: 500 });
    for (let y = 0; y <= 3000; y += 150) {
      await page.evaluate((top) => window.scrollTo(0, top), y);
      await settle(page);
      expect((await current(page)).length).toBeLessThanOrEqual(1);
    }
    await page.close();
  });

  test('a page too short to scroll marks nothing', async () => {
    const page = await server.open({ width: 1280, height: 3000 });
    expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight)).toBe(true);
    expect(await current(page)).toEqual([]);
    await page.close();
  });
});

describe('header links', () => {
  test.each([
    [1280, 380],
    [360, 460],
    [320, 460],
  ])('clicking a link lands the heading fully visible below the header and marks it, at %i×%i', async (width, height) => {
    const page = await tall.open({ width, height });
    for (const [id, label] of [['about', 'About'], ['projects', 'Projects']]) {
      await page.click(`header a[href="#${id}"]`);
      await settle(page);
      const { gap, headingBottom, viewport } = await gapBelowHeader(page, id);
      // The heading's top edge sits on the header's bottom edge, give or take a pixel.
      expect(Math.abs(gap), `${id} gap at ${width}px`).toBeLessThanOrEqual(1);
      expect(headingBottom).toBeLessThanOrEqual(viewport);
      expect(await current(page)).toEqual([`${label}=location`]);
    }
    await page.click('header a[href="#contact"]');
    await settle(page);
    const contact = await gapBelowHeader(page, 'contact');
    expect(contact.gap).toBeGreaterThanOrEqual(-1);
    expect(contact.headingBottom).toBeLessThanOrEqual(contact.viewport);
    expect(await current(page)).toEqual(['Contact=location']);
    // The name links back to the top.
    await page.click('header a[href="#top"]');
    await settle(page);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    expect(await current(page)).toEqual([]);
    await page.close();
  });

  test('on the real, shorter page a clicked heading is still fully visible below the header', async () => {
    for (const [width, height] of [[1280, 800], [360, 640]]) {
      const page = await server.open({ width, height });
      for (const id of ['projects', 'about', 'contact']) {
        await page.click(`header a[href="#${id}"]`);
        await settle(page);
        const { gap, headingBottom, viewport } = await gapBelowHeader(page, id);
        expect(gap, `${id} at ${width}px`).toBeGreaterThanOrEqual(-1);
        expect(headingBottom).toBeLessThanOrEqual(viewport);
      }
      await page.close();
    }
  });

  test('loading /#about directly shows the heading below the header, not under it', async () => {
    for (const site of [server, tall]) {
      for (const [width, height] of [[1280, 600], [360, 640]]) {
        const page = await site.open({ path: '/#about', width, height });
        await settle(page);
        const { gap, headingBottom, viewport } = await gapBelowHeader(page, 'about');
        expect(gap).toBeGreaterThanOrEqual(-1);
        expect(headingBottom).toBeLessThanOrEqual(viewport);
        expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
        await page.close();
      }
    }
    const page = await tall.open({ path: '/#about', height: 380 });
    await settle(page);
    expect(await current(page)).toEqual(['About=location']);
    await page.close();
  });

  test('scrolling is smooth by default', async () => {
    const page = await tall.open({ reducedMotion: false, height: 380 });
    expect(await page.$eval('html', (html) => getComputedStyle(html).scrollBehavior)).toBe('smooth');
    await page.click('header a[href="#about"]');
    // A smooth scroll is still on its way one frame later; an instant one would have arrived.
    const early = await page.evaluate(() => new Promise<number>((resolve) => requestAnimationFrame(() => resolve(window.scrollY))));
    await settle(page);
    const final = await page.evaluate(() => window.scrollY);
    expect(final).toBeGreaterThan(100);
    expect(early).toBeLessThan(final);
    expect(Math.abs((await gapBelowHeader(page, 'about')).gap)).toBeLessThanOrEqual(1);
    await page.close();
  });
});

describe('reduced motion', () => {
  test('scrolling is instant and no transitions or animations run', async () => {
    const page = await tall.open({ reducedMotion: true, height: 480 });
    expect(await page.$eval('html', (html) => getComputedStyle(html).scrollBehavior)).toBe('auto');
    const moving = await page.$$eval('*', (elements) =>
      elements.filter((element) => {
        const style = getComputedStyle(element);
        const durations = `${style.transitionDuration},${style.animationDuration}`.split(',');
        return durations.some((duration) => parseFloat(duration) > 0);
      }).length,
    );
    expect(moving).toBe(0);
    await page.click('header a[href="#about"]');
    const immediately = await page.evaluate(() => window.scrollY);
    await settle(page);
    expect(immediately).toBeGreaterThan(100);
    expect(await page.evaluate(() => window.scrollY)).toBe(immediately);
    await page.close();
  });

  test('without that preference the only transition is the destination fade', async () => {
    const page = await tall.open({ reducedMotion: false });
    const moving = await page.$$eval('*', (elements) =>
      elements.filter((element) => parseFloat(getComputedStyle(element).transitionDuration) > 0).map((element) => element.className),
    );
    expect(new Set(moving)).toEqual(new Set(['project-destination']));
    await page.close();
  });
});

describe('with JavaScript disabled', () => {
  test('on a phone each header link can be pressed at its top edge, clear of the name\'s tap area', async () => {
    const page = await tall.open({ javascript: false, width: 360, height: 640 });
    const covered = await page.$$eval('.site-links a', (links) =>
      links
        .filter((link) => {
          const box = link.getBoundingClientRect();
          return document.elementFromPoint((box.left + box.right) / 2, box.top + 1) !== link;
        })
        .map((link) => link.textContent),
    );
    expect(covered).toEqual([]);
    await page.close();
  });

  test('navigation, anchors and downloads all work; only the marker and the switch are lost', async () => {
    const page = await tall.open({ javascript: false, height: 380 });
    expect(await attributes(page, 'header a', 'href')).toEqual(['#top', '#projects', '#about', '#contact', '/resume.pdf']);
    await page.click('header a[href="#about"]');
    await settle(page);
    expect(page.url()).toBe(tall.url + '/#about');
    expect(Math.abs((await gapBelowHeader(page, 'about')).gap)).toBeLessThanOrEqual(1);
    expect(await current(page)).toEqual([]);
    expect(await page.$eval('.theme-switch', (button) => getComputedStyle(button).visibility)).toBe('hidden');
    expect(await attributes(page, 'a[download]', 'download')).toEqual(Array(3).fill('Ryan_Kelley_Resume.pdf'));
    // Everything is in the HTML itself: all sections and every project are visible.
    const visible = await page.$$eval('main section, .project', (elements) => elements.every((element) => element.getBoundingClientRect().height > 0));
    expect(visible).toBe(true);
    await page.close();
    const resume = await fetch(tall.url + '/resume.pdf');
    expect(resume.status).toBe(200);
    expect(resume.headers.get('content-type')).toBe('application/pdf');
  });
});

describe('themes', () => {
  const colours = (page: Page) =>
    page.evaluate(() => ({
      bg: getComputedStyle(document.body).backgroundColor,
      text: getComputedStyle(document.body).color,
      link: getComputedStyle(document.querySelector('#contact a')!).color,
      header: getComputedStyle(document.querySelector('header')!).backgroundColor,
    }));

  test('without JavaScript the page still follows the device', async () => {
    for (const scheme of ['light', 'dark'] as const) {
      const page = await server.open({ scheme, javascript: false });
      expect(await colours(page)).toMatchObject({ bg: rgb(tokens[scheme].bg), text: rgb(tokens[scheme].text) });
      await page.close();
    }
  });

  test('the switch changes the whole page, and the choice carries to the next page', async () => {
    const page = await server.open({ scheme: 'light' });
    await page.click('.theme-switch');
    expect(await colours(page)).toMatchObject({ bg: rgb(tokens.dark.bg), text: rgb(tokens.dark.text), link: rgb(tokens.dark.accent), header: rgb(tokens.dark.bg) });
    await page.goto(server.url + '/missing');
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(rgb(tokens.dark.bg));
    await page.click('.theme-switch');
    await page.close();
  });

  test('the page follows the system theme, and a change while it is open needs no reload', async () => {
    const page = await server.open({ scheme: 'light' });
    await page.evaluate(() => ((window as unknown as { marker: string }).marker = 'same document'));
    expect(await colours(page)).toMatchObject({ bg: rgb(tokens.light.bg), text: rgb(tokens.light.text), link: rgb(tokens.light.accent), header: rgb(tokens.light.bg) });
    // The page hears of the change as it draws its next frame.
    const shown = (name: string) => page.waitForFunction((expected) => document.documentElement.dataset.theme === expected, { polling: 20 }, name);
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
    await shown('dark');
    expect(await colours(page)).toMatchObject({ bg: rgb(tokens.dark.bg), text: rgb(tokens.dark.text), link: rgb(tokens.dark.accent), header: rgb(tokens.dark.bg) });
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
    await shown('light');
    expect(await colours(page)).toMatchObject({ bg: rgb(tokens.light.bg) });
    expect(await page.evaluate(() => (window as unknown as { marker: string }).marker)).toBe('same document');
    await page.close();
  });
});

describe('keyboard', () => {
  test('Tab reaches every interactive element in reading order, each with a visible focus ring', async () => {
    const page = await tall.open();
    const expected = await page.$$eval('a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])', (elements) => elements.map((element) => (element.textContent ?? '').trim()));
    const accent = tokens.light.accent;
    const visited: string[] = [];
    for (let index = 0; index < expected.length; index++) {
      await page.keyboard.press('Tab');
      const focused = await page.evaluate(() => {
        const element = document.activeElement as HTMLElement;
        const style = getComputedStyle(element);
        const box = element.getBoundingClientRect();
        return {
          text: (element.textContent ?? '').trim(),
          ring: `${style.outlineStyle} ${style.outlineWidth} ${style.outlineColor}`,
          onScreen: box.width > 0 && box.top >= 0 && box.bottom <= window.innerHeight && box.left >= 0,
        };
      });
      visited.push(focused.text);
      expect(focused.ring, focused.text).toBe(`solid 2px ${rgb(accent)}`);
      expect(focused.onScreen, `${focused.text} is on screen when focused`).toBe(true);
    }
    expect(visited).toEqual(expected);
    expect(visited.slice(0, 7)).toEqual(['Skip to content', 'Ryan Kelley', 'Projects', 'About', 'Contact', 'Resume', 'Switch to dark modeSwitch to light mode']);
    expect(visited.slice(-4)).toEqual(['Email', 'GitHub', 'LinkedIn', 'Resume (PDF)']);
    await page.close();
  });

  test('the skip link appears on focus and moves focus to the content', async () => {
    const page = await server.open();
    const top = () => page.$eval('.skip-link', (link) => link.getBoundingClientRect().bottom);
    expect(await top()).toBeLessThan(0);
    await page.keyboard.press('Tab');
    expect(await top()).toBeGreaterThan(0);
    await page.keyboard.press('Enter');
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('main');
    await page.close();
  });

  test('a focused element below the fold is not hidden under the sticky header', async () => {
    const page = await tall.open({ height: 500 });
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await settle(page);
    // Shift+Tab back up the page from the last link.
    await page.focus('#contact li:last-child a');
    for (let index = 0; index < 8; index++) {
      await page.keyboard.down('Shift');
      await page.keyboard.press('Tab');
      await page.keyboard.up('Shift');
      const hidden = await page.evaluate(() => {
        const element = document.activeElement!;
        if (element.closest('header')) return false;
        return element.getBoundingClientRect().top < document.querySelector('header')!.getBoundingClientRect().bottom;
      });
      expect(hidden).toBe(false);
    }
    await page.close();
  });
});
