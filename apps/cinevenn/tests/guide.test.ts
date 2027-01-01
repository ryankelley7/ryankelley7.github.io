// The guide that shows someone new how to swipe.
import type { Page } from "puppeteer-core";
import { describe, expect, it } from "vitest";
import { count, find, go, press, reads, shows, textOf, useBrowser } from "./browser";
import { DOWN, LONG, NO_MOVIE_DATA } from "./fake-api";

const app = useBrowser();
const GUIDE = "How to swipe";
const KEY = "cinevenn-guide";

async function swiping(options: Parameters<typeof app.open>[0] = {}) {
  const olive = app.api.join("Olive");
  const page = await app.open({ as: olive, width: 375, height: 667, phone: true, ...options });
  return { olive, page };
}
const guide = (page: Page) => find(page, "note", GUIDE).wait();
const guides = (page: Page) => count(page, "note", GUIDE);
/** Leaves the Swipe page and comes back to it. */
async function comeBack(page: Page) {
  await go(page, "My movies");
  await reads(page, "Not interested");
  await go(page, "Swipe");
  await page.waitForSelector("article");
}
const known = (page: Page) => page.evaluate((key) => localStorage.getItem(key) !== null, KEY);
/** Moves a finger over the middle of the guide. */
async function swipe(page: Page, x: number, y: number) {
  const from = await page.$eval(".guide", (guide) => {
    const { left, top, width, height } = guide.getBoundingClientRect();
    return { x: left + width / 2, y: top + height / 2 };
  });
  const finger = await page.touchscreen.touchStart(from.x, from.y);
  for (let step = 1; step <= 5; step += 1) await finger.move(from.x + (x * step) / 5, from.y + (y * step) / 5);
  return finger;
}

describe("R22: the guide", () => {
  it("names the three ways on the first card, with no heading, alert or other control of its own", async () => {
    const { page } = await swiping();
    await guide(page);
    const text = await textOf(page, ".guide");
    for (const way of ["↑", "Seen", "←", "Not interested", "Want to watch", "→", "Swipe the card, or use the buttons."]) expect(text).toContain(way);
    expect(text).not.toContain("arrow keys");
    expect(await page.$$eval(".guide :is(h1, h2, h3, h4, a, button, input, [role])", (all) => all.map((element) => element.textContent))).toEqual(["Got it"]);
    expect(await page.$("article .guide .hand")).not.toBeNull();
  });

  it("speaks of dragging and the arrow keys on a computer", async () => {
    const { page } = await swiping({ phone: false, width: 1280, height: 800 });
    await guide(page);
    expect(await textOf(page, ".guide")).toContain("Drag the card, or use the arrow keys.");
    expect(await textOf(page, ".guide")).not.toContain("Swipe the card");
  });

  it.each([["right", 150, 0, "want"], ["left", -150, 0, "no"], ["up", 0, -150, "seen"]] as const)("lets a swipe %s through, and isn't needed after that", async (_, x, y, mark) => {
    const { page, olive } = await swiping();
    await guide(page);
    const finger = await swipe(page, x, y);
    // The stamp isn't covered while the card moves.
    await page.waitForFunction(() => getComputedStyle(document.querySelector(".guide") as Element).opacity === "0");
    await finger.end();
    if (mark === "seen") await reads(page, "How was it?", "article");
    else await shows(page, "Movie 02");
    expect(await guides(page)).toBe(0);
    await expect.poll(() => app.api.marksOf(olive)).toEqual({ 1: mark });
    await comeBack(page);
    expect(await guides(page)).toBe(0);
    await page.reload();
    await page.waitForSelector("article");
    expect(await guides(page)).toBe(0);
  });

  it("stays when a swipe is let go too early", async () => {
    const { page } = await swiping();
    await guide(page);
    await (await swipe(page, 40, 0)).end();
    await page.waitForFunction(() => getComputedStyle(document.querySelector(".guide") as Element).opacity === "1");
    expect(await known(page)).toBe(false);
  });

  it.each(["Want to watch", "Not interested", "Seen", "Skip"])("goes with the button %s, and comes back at the next visit", async (name) => {
    const { page } = await swiping();
    await guide(page);
    await press(page, name);
    if (name === "Seen") await reads(page, "How was it?", "article");
    else await shows(page, "Movie 02");
    expect(await guides(page)).toBe(0);
    await press(page, "Undo");
    await shows(page, "Movie 01");
    expect(await guides(page)).toBe(0);
    await comeBack(page);
    await guide(page);
  });

  it("isn't on a card that asks how the movie was, because it names the marks", async () => {
    const { page } = await swiping();
    await guide(page);
    await press(page, "Seen");
    await comeBack(page);
    await reads(page, "How was it?", "article");
    expect(await guides(page)).toBe(0);
  });

  it("isn't needed after an arrow key", async () => {
    const { page } = await swiping({ phone: false });
    await guide(page);
    await page.keyboard.press("ArrowRight");
    await shows(page, "Movie 02");
    expect(await guides(page)).toBe(0);
    await comeBack(page);
    expect(await guides(page)).toBe(0);
  });

  it("goes for good with Got it, which marks nothing and gives the focus to the page", async () => {
    const { page, olive } = await swiping();
    await press(page, "Got it");
    await page.waitForFunction(() => !document.querySelector(".guide"));
    expect(await textOf(page, "article h2")).toBe("Movie 01");
    expect(await page.evaluate(() => document.activeElement?.textContent)).toBe("Swipe");
    expect(app.api.marksOf(olive)).toEqual({});
    await comeBack(page);
    expect(await guides(page)).toBe(0);
    const other = await app.openTab(page);
    await other.waitForSelector("article");
    expect(await guides(other)).toBe(0);
  });

  it("stays on the card when another genre is picked", async () => {
    const { page } = await swiping();
    await page.waitForFunction(() => document.querySelectorAll("select option").length === 4);
    await page.select("select", "35");
    await shows(page, "Movie 02");
    await guide(page);
  });

  it("moves its hand, which stands still with reduced motion", async () => {
    for (const [value, moving] of [["no-preference", 1], ["reduce", 0]] as const) {
      const { page } = await swiping({ prepare: (page) => page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value }]) });
      await guide(page);
      expect(await page.$eval(".hand", (hand) => hand.getAnimations().length)).toBe(moving);
      app.api.people.length = 0;
    }
  });

  it.each([
    [320, 568, 16],
    [375, 553, 16],
    [390, 844, 16],
    [568, 320, 16],
    [667, 331, 16],
    [1280, 800, 16],
    // Larger text wraps the line below the hand.
    [360, 640, 18],
    [375, 553, 20],
    [375, 667, 20],
    [390, 844, 20],
    [390, 844, 24],
  ])("moves its hand each way, and keeps it off the words and the poster, on a screen of %i by %i with text of %i pixels", async (width, height, text) => {
    const prepare = async (page: Page) => {
      await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "no-preference" }]);
      // The default size that someone picks in the browser, which media queries follow too
      await (await page.createCDPSession()).send("Page.setFontSizes", { fontSizes: { standard: text } });
    };
    const { page } = await swiping({ width, height, phone: width < 1000, prepare });
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe(`${text}px`);
    await guide(page);
    const { covered, moved } = await page.$eval(".guide", (guide) => {
      const [move] = guide.querySelector(".hand")?.getAnimations() ?? [];
      if (!move) throw new Error("The hand should move.");
      move.pause();
      const at = (part: number) => {
        move.currentTime = part * Number(move.effect?.getTiming().duration);
        return guide.querySelector(".hand")?.getBoundingClientRect() ?? new DOMRect();
      };
      const middle = (part: number) => {
        const { left, top, width, height } = at(part);
        return { x: left + width / 2, y: top + height / 2 };
      };
      const [rest, right, left, low, high] = [middle(0), middle(0.19), middle(0.51), middle(0.7), middle(0.83)];
      // The words that are seen: "Right" and the like are only read out.
      const words = [...guide.querySelectorAll(".guide-way, .guide-foot p")].map((line) => {
        const range = document.createRange();
        range.selectNode([...line.childNodes].find((node) => node.nodeType === Node.TEXT_NODE) ?? line);
        return { name: line.textContent, ...(range.getBoundingClientRect().toJSON() as DOMRect) };
      });
      const others = [".guide .button", "article .poster-card"].map((name) => {
        const other = document.querySelector(name);
        if (!other) throw new Error(`${name} should be there.`);
        return { name, ...(other.getBoundingClientRect().toJSON() as DOMRect) };
      });
      const covered = [0, 0.19, 0.51, 0.7, 0.83].flatMap((part) => {
        at(part);
        const hand = guide.querySelector(".hand path")?.getBoundingClientRect() ?? new DOMRect();
        return [...words, ...others].filter((one) => one.width > 0 && hand.left < one.right && hand.right > one.left && hand.top < one.bottom && hand.bottom > one.top).map(({ name }) => `${name} at ${part}`);
      });
      return { covered, moved: { right: right.x - rest.x, left: rest.x - left.x, up: low.y - high.y } };
    });
    expect(covered).toEqual([]);
    // Far enough to notice
    for (const [way, distance] of Object.entries(moved)) expect(distance, way).toBeGreaterThan(9);
  });

  it("goes on when this browser keeps nothing", async () => {
    const { page } = await swiping({
      first: () => {
        Storage.prototype.setItem = () => {
          throw new Error("full");
        };
      },
    });
    await press(page, "Got it");
    await page.waitForFunction(() => !document.querySelector(".guide"));
    await press(page, "Want to watch");
    await shows(page, "Movie 02");
  });

  /** What of the guide shows, and whether it overlaps another part or leaves its place above the title. */
  const layout = (page: Page) =>
    page.evaluate(() => {
      const box = (selector: string) => (document.querySelector(selector) as Element).getBoundingClientRect();
      const [card, title, all] = [box("article"), box("article h2"), box(".guide")];
      const beside = title.left >= all.right;
      const parts = [".guide-seen", ".guide-no", ".guide-want", ".guide-foot p:not([hidden])", ".guide .button", ".guide .hand"].map((name) => ({ name, ...(box(name).toJSON() as DOMRect) })).filter(({ width }) => width > 0);
      const outside = parts.filter(({ left, right, top, bottom }) => left < card.left || right > card.right || top < card.top || (!beside && bottom > title.top)).map(({ name }) => name);
      const overlaps = parts.flatMap((one, at) => parts.slice(at + 1).filter((two) => one.left < two.right - 1 && two.left < one.right - 1 && one.top < two.bottom - 1 && two.top < one.bottom - 1).map((two) => `${one.name} ${two.name}`));
      return { outside, overlaps, hand: parts.find(({ name }) => name === ".guide .hand")?.height ?? 0 };
    });

  /** Every device has another font. Some are wider than the one on this machine. */
  const wider = (page: Page) => page.addStyleTag({ content: "main { letter-spacing: 0.05em }" });

  it.each([
    ["a small phone", 320, 568, true],
    ["a phone", 375, 667, true],
    ["a phone on its side", 667, 331, true],
    ["a computer", 1280, 720, false],
  ])("leaves the title readable, and its parts have room, on %s", async (_, width, height, phone) => {
    // A long title on two lines, above a long description.
    Object.assign(app.api.movies[0] as object, { title: "The Long and Winding Road Back to the Lighthouse", overview: LONG });
    // The hand is measured where it rests.
    const { page } = await swiping({ width, height, phone, prepare: (page) => page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]) });
    await guide(page);
    for (const font of ["own", "wider"]) {
      if (font === "wider") await wider(page);
      const { outside, overlaps, hand } = await layout(page);
      expect(await page.$eval("article", (card) => {
        const art = card.querySelector(".poster-card")!.getBoundingClientRect();
        const guide = card.querySelector(".guide")!.getBoundingClientRect();
        return art.top >= guide.bottom && art.height > 0;
      }), font).toBe(true);
      expect({ outside, overlaps }, font).toEqual({ outside: [], overlaps: [] });
      expect(hand, font).toBeGreaterThanOrEqual(24);
    }
  });

  it.each([
    [390, 844],
    [375, 667],
    [320, 568],
    [360, 560],
    [600, 480],
    [667, 331],
  ])("fits below a mark that could not be saved, or waits until that has gone, on %i by %i", async (width, height) => {
    Object.assign(app.api.movies[0] as object, { title: "The Long and Winding Road Back to the Lighthouse", overview: LONG });
    const { page } = await swiping({ width, height });
    app.api.break("PUT /marks", DOWN);
    await press(page, "Seen");
    await page.waitForSelector('[role="alert"]');
    await comeBack(page);
    // How much room there is depends on the font too. A guide that waits has no size.
    if (height === 844) expect(await guides(page)).toBe(1);
    if (height < 600) expect(await guides(page)).toBe(0);
    for (const font of ["own", "wider"]) {
      if (font === "wider") await wider(page);
      const { outside, overlaps } = await layout(page);
      expect({ outside, overlaps }, font).toEqual({ outside: [], overlaps: [] });
    }
    await press(page, "Dismiss");
    await guide(page);
  });
});

it("E18: the guide waits for a card, and shows with the first one", async () => {
  const olive = app.api.join("Olive");
  const release = app.api.hold("GET /deck");
  const page = await app.open({ prepare: (page) => page.evaluate((email) => localStorage.setItem("cinevenn-test-person", email), olive.email) });
  await reads(page, "Loading…", ".stage");
  expect(await guides(page)).toBe(0);
  // Keys without a card show nothing about the person.
  await page.keyboard.press("ArrowRight");
  expect(await known(page)).toBe(false);
  release();
  await shows(page, "Movie 01");
  await guide(page);

  app.api.break("GET /deck", NO_MOVIE_DATA);
  const other = await app.openTab(page);
  await other.waitForSelector('[role="alert"]');
  expect(await guides(other)).toBe(0);
});
