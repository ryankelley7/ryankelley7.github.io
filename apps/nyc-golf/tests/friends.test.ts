// The Friends section in Chrome, at every width and with larger text, with a made-up group in place
// of Firebase. The dev server is enough for that. page.test.ts checks the rest of the page as built.
import { fileURLToPath } from "node:url";
import type { Browser, Page } from "puppeteer-core";
import { createServer, type ViteDevServer } from "vite";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { launchChrome, noteOutsideRequests, takeOutsideRequests } from "./chrome";

const root = fileURLToPath(new URL("..", import.meta.url));
let server: ViteDevServer | undefined;
let browser: Browser | undefined;
let url: string;

beforeAll(async () => {
  server = await createServer({
    root,
    configFile: `${root}vite.config.ts`,
    logLevel: "warn",
    server: { host: "127.0.0.1", port: 0, hmr: false, watch: null },
    plugins: [
      {
        name: "fake-firebase",
        enforce: "pre",
        resolveId: (source) => (source === "./auth/firebase" ? `${root}tests/fake-firebase.ts` : null),
      },
    ],
  });
  await server.listen();
  const address = server.httpServer?.address();
  if (!address || typeof address === "string") throw new Error("The dev server has no port.");
  url = `http://127.0.0.1:${address.port}/nyc-golf/`;
  browser = await launchChrome();
}, 60_000);

afterAll(async () => {
  await browser?.close();
  await server?.close();
});

afterEach(() => {
  expect(takeOutsideRequests()).toEqual([]);
});

/** Opens the page for this person in a profile of its own, and waits until `ready` is on screen. */
async function open(width: number, as: string, ready: string, saved: Record<string, string> = {}): Promise<Page> {
  if (!browser) throw new Error("Chrome is not running.");
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({ width, height: 800 });
  noteOutsideRequests(page);
  await page.goto(url);
  await page.evaluate((items) => Object.entries(items).forEach(([key, value]) => localStorage.setItem(key, value)), saved);
  await page.goto(`${url}?as=${as}`);
  await page.waitForSelector(ready);
  return page;
}

/** The section's controls, and those of the line naming a friend, by data-action or else id or type. */
const controlsOf = (page: Page) =>
  page.$$eval("[data-part=friends] :is(button, input), [data-part=viewing] button", (elements) =>
    elements
      .filter((element) => element.checkVisibility())
      .map((element) => {
        const { width, height } = element.getBoundingClientRect();
        return { kind: element.dataset.action ?? (element.id || element.type), width, height };
      }),
  );

/**
 * The text sizes at which the page is wider than the window. The page uses each device's own font, and
 * some are much wider than others, so the letters are spaced out to stand in for the widest.
 */
async function sizesThatScrollSideways(page: Page): Promise<string[]> {
  const sizes: string[] = [];
  // Buttons and fields do not take their letter spacing from the page. The serif font comes with the site.
  const inDeviceFont = "*:not(.serif, .serif *, h1, h1 *, h2, h2 *, h3, h3 *)";
  await page.addStyleTag({ content: `${inDeviceFont} { letter-spacing: 0.1em !important; }` });
  for (const size of ["16px", "20px", "24px"]) {
    const wider = await page.evaluate((fontSize) => {
      const { documentElement } = document;
      documentElement.style.fontSize = fontSize;
      return documentElement.scrollWidth > documentElement.clientWidth;
    }, size);
    if (wider) sizes.push(size);
  }
  return sizes;
}

/** Tapping a friend goes to the top of what has changed: the line naming them, then their wall. */
async function expectAtTheLine(page: Page): Promise<void> {
  const [line, wall] = await page.$$eval("[data-part=viewing], #played-heading", (elements) =>
    elements.map((element) => element.getBoundingClientRect()).map(({ top, bottom }) => ({ top, bottom })),
  );
  expect(Math.abs(line?.top ?? Infinity)).toBeLessThan(1);
  expect(wall?.top).toBeGreaterThan(line?.bottom ?? Infinity);
  expect(wall?.bottom).toBeLessThan(800);
}

const OWN_RECORD = { "nyc-golf-record-v1": JSON.stringify({ version: 1, courses: { ballyowen: { played: true, rounds: [] } } }) };
const JOINED = ["friend", "friend", "refresh", "rename", "sign-out"];

describe.each([320, 393, 639, 640, 767, 768, 844, 1280])("at %i px wide", (width) => {
  it.each([
    ["signed out", "", "[data-action=google]:enabled", undefined, ["google", "group-email", "submit", "look-around"]],
    ["looking around", "", "[data-action=sign-in]", { ...OWN_RECORD, "nyc-golf-browse-v1": "1" }, ["sign-in"]],
    ["joining", "new", "#group-code", undefined, ["group-code", "group-name", "sign-out", "submit"]],
    ["asked about a record", "al", "[data-action=add]", OWN_RECORD, ["add", "use-account", ...JOINED]],
  ])("is easy to tap and fits the window when %s, also with larger text", async (_, as, ready, saved, expected) => {
    const page = await open(width, as, ready, saved);
    const controls = await controlsOf(page);
    expect(controls.map(({ kind }) => kind).sort()).toEqual([...expected].sort());
    // Layout can round a 44 px box to a hair under it.
    expect(controls.filter((control) => control.width < 43.9 || control.height < 43.9)).toEqual([]);
    expect(await sizesThatScrollSideways(page)).toEqual([]);
    await page.browserContext().close();
  });

  it("shows a friend's record with nothing to change, and keeps the line naming them in view", async () => {
    const page = await open(width, "al", "[data-action=friend]");
    const left = (selector: string) => page.$eval(selector, (element) => element.getBoundingClientRect().left);
    expect(await left("[data-group=board] li")).toBe(await left("[data-part=friends]"));
    // A friend's three numbers stay on one line.
    const tops = await page.$$eval("[data-group=board] .card-meta", (rows) => rows.map((row) => new Set([...row.children].map((cell) => cell.getBoundingClientRect().top)).size));
    expect(new Set(tops)).toEqual(new Set([1]));
    await page.click("[data-uid=wide]");
    await page.waitForSelector("[data-action=back]");
    await expectAtTheLine(page);
    await page.click("[data-action=open]");
    await page.waitForSelector(".details .rounds li");
    expect(await page.$$("[data-action=toggle], .round-form, .del")).toEqual([]);
    const controls = await controlsOf(page);
    expect(controls.filter((control) => control.width < 43.9 || control.height < 43.9)).toEqual([]);
    const shown = await page.evaluate(() => {
      document.querySelector("[data-part=list]")?.scrollIntoView();
      const line = (document.querySelector("[data-part=viewing]") as Element).getBoundingClientRect();
      const back = (document.querySelector("[data-action=back]") as Element).getBoundingClientRect();
      // What takes a tap on the button is the button, not the list scrolling below it.
      const tapped = document.elementFromPoint(back.x + back.width / 2, back.y + back.height / 2);
      return {
        top: line.top,
        tapped: tapped?.closest("[data-action]")?.getAttribute("data-action"),
        ringed: document.querySelectorAll("[data-part=wall] li.played").length,
      };
    });
    expect(shown).toEqual({ top: 0, tapped: "back", ringed: 50 });
    expect(await sizesThatScrollSideways(page)).toEqual([]);
    await page.browserContext().close();
  });
});

it.each([320, 1280])("goes to the courses to look around, and back to the choices, at %i px wide", async (width) => {
  const page = await open(width, "", "[data-action=google]:enabled", OWN_RECORD);
  const focused = () =>
    page.evaluate(() => {
      const element = document.activeElement as HTMLElement;
      return { is: element.id || element.dataset.action, top: Math.round(element.getBoundingClientRect().top) };
    });
  await page.click("[data-action=look-around]");
  // Its scroll margin, 1rem, is all that is above it.
  expect(await focused()).toEqual({ is: "courses-heading", top: 16 });
  await page.click("button.name");
  await page.waitForSelector(".details");
  expect(await page.$$("[data-action=toggle], .round-form, .del")).toEqual([]);
  expect(await sizesThatScrollSideways(page)).toEqual([]);
  await page.click("[data-action=sign-in]");
  const google = await focused();
  expect(google.is).toBe("google");
  expect(google.top).toBeGreaterThanOrEqual(0);
  expect(google.top).toBeLessThan(800 - 44);
  await page.browserContext().close();
});

it.each([0, 1, 3])("goes to the line naming a friend with %i records set aside listed above it", async (count) => {
  const aside = Array.from({ length: count }, (_, i) => [`nyc-golf-record-v1-replaced-2026-12-0${i + 1}T10:00:00.000Z`, "{}"]);
  const page = await open(393, "al", "[data-action=friend]", Object.fromEntries(aside));
  expect(await page.$$("[data-action=download-copy]")).toHaveLength(count);
  await page.click("[data-uid=sam]");
  await page.waitForSelector("[data-action=back]");
  await expectAtTheLine(page);
  // From further down, where the line is held at the top of the window, another friend's is found too.
  await page.click("[data-uid=wide]");
  await page.waitForFunction(() => document.querySelector("[data-part=viewing]")?.textContent?.includes("WWW"));
  await expectAtTheLine(page);
  await page.browserContext().close();
});

it("uses the viewed friend's marks and restores the owner's map without changing either record", async () => {
  const page = await open(390, "al", "[data-action=friend]");
  await page.click("[data-uid=sam]");
  await page.waitForSelector("[data-action=back]");
  await page.type("#search", "Bethpage Black");
  await page.click("[data-action=map]");
  await page.waitForSelector(".map-played");
  await page.click(".map-played");
  const previewText = () => page.$eval(".map-preview", (el) => el.textContent);
  expect(await previewText()).toContain("Sam");
  expect(await previewText()).toContain("Played");
  expect(await page.$$(".round-form, [data-action=toggle], .del")).toEqual([]);
  await page.click("[data-action=back]");
  await page.waitForSelector(".map-marker:not(.map-played)");
  expect(await previewText()).toContain("Still to play");
  expect(await previewText()).not.toContain("Sam");
  await page.browserContext().close();
});

it.each([[320, 568], [568, 320], [768, 400]])("returns focus below the friend's banner at %i × %i", async (width, height) => {
  const page = await open(width, "al", "[data-action=friend]");
  await page.setViewport({ width, height });
  async function expectVisibleFocus(selector: string): Promise<void> {
    // A resize redraw can replace the marker between Puppeteer calls. Read the
    // current marker, focus and bounds together in the same browser task.
    const target = await page.evaluate((selector) => {
      const el = document.querySelector(selector)!;
      const { top, bottom } = el.getBoundingClientRect();
      const banner = document.querySelector("[data-part=viewing]")!.getBoundingClientRect();
      return { focused: el === document.activeElement, top, bottom, bannerBottom: banner.bottom };
    }, selector);
    expect(target.focused).toBe(true);
    expect(target.top).toBeGreaterThanOrEqual(target.bannerBottom);
    expect(target.bottom).toBeLessThanOrEqual(height);
  }

  await page.click("[data-uid=sam]");
  await page.waitForSelector("[data-action=back]");
  await page.focus("#search");
  await page.keyboard.sendCharacter("Bethpage Black");
  await page.click("[data-action=map]");
  await page.waitForSelector(".map-played");
  await page.click(".map-played");
  await expectVisibleFocus(".map-preview h3");
  await page.click("[data-action=map-details]");
  await page.click("[data-action=back-to-map]");
  await expectVisibleFocus("[data-action=map-details]");
  await page.focus("[data-action=map-close]");
  await page.keyboard.press("Enter");
  await expectVisibleFocus(".map-marker");
  await page.browserContext().close();
});
