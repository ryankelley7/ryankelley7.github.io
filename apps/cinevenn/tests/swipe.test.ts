import type { Page } from "puppeteer-core";
import { describe, expect, it } from "vitest";
import { card, count, find, go, press, reads, shows, textOf, useBrowser } from "./browser";
import { DOWN, LONG, NO_MOVIE_DATA } from "./fake-api";

const app = useBrowser();
const MARKS = ["Not interested", "Seen", "Want to watch"];

/** Someone on the Swipe page, on a small phone unless said otherwise. */
async function swiping(options: Parameters<typeof app.open>[0] = {}) {
  const olive = app.api.join("Olive");
  const page = await app.open({ as: olive, width: 375, height: 667, ...options });
  await page.waitForSelector("article");
  return { olive, page };
}
const middle = (page: Page) =>
  page.$eval("article", (element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return { x: x + width / 2, y: y + height / 3, width };
  });
/** A place in the first line of the description. */
const words = (page: Page) =>
  page.$eval("article .overview", (element) => {
    const { x, y } = element.getBoundingClientRect();
    return { x: x + 30, y: y + 10 };
  });
const changes = () => app.api.requests.filter((request) => !request.startsWith("GET"));
/** Where the card is, compared with where it lies. */
const moved = (page: Page) => page.$eval("article", (element) => getComputedStyle(element).transform);
const stamp = (page: Page) => page.$eval(".stamp", (element) => ({ words: element.textContent, shows: Number(getComputedStyle(element).opacity) }));

describe("the card", () => {
  it("R5: shows the movie's poster, title, year, genres and description", async () => {
    const { page } = await swiping();
    await press(page, "Skip");
    await shows(page, "Movie 02");
    const text = await textOf(page, "article");
    for (const part of ["Movie 02", "1982", "Comedy", "★ 5.2", "What happens in movie 2."]) expect(text).toContain(part);
    await page.waitForFunction(() => (document.querySelector("article img") as HTMLImageElement | null)?.naturalWidth === 500);
  });

  it("R6: can be brought back with Undo, which can't be used before there is something to take back", async () => {
    const { page, olive } = await swiping();
    const off = () => find(page, "button", "Undo").map((button) => button.getAttribute("aria-disabled")).wait();
    expect(await off()).toBe("true");
    await press(page, "Seen");
    await shows(page, "Movie 02");
    expect(await off()).toBe("false");
    // Whoever can't see the card hears which one is next.
    await reads(page, "Now showing Movie 02", '[role="status"]');
    await expect.poll(() => app.api.marksOf(olive)).toEqual({ 1: "seen" });
    await press(page, "Undo");
    await shows(page, "Movie 01");
    expect(await off()).toBe("true");
    await expect.poll(() => app.api.marksOf(olive)).toEqual({});
  });

  it("R5: is marked once by an arrow key that is held down", async () => {
    const { page, olive } = await swiping();
    for (let times = 0; times < 4; times += 1) await page.keyboard.down("ArrowRight");
    await page.keyboard.up("ArrowRight");
    await shows(page, "Movie 02");
    await page.keyboard.press("ArrowUp");
    await shows(page, "Movie 03");
    await expect.poll(() => app.api.marksOf(olive)).toEqual({ 1: "want", 2: "seen" });
  });

  it("R7: deals what a friend wants first, and only one genre once it is picked", async () => {
    const olive = app.api.join("Olive");
    app.api.mark(app.api.join("Ben", olive), "want", 9, 12);
    const page = await app.open({ as: olive });
    await shows(page, "Movie 09");
    await page.select("select", "35");
    await shows(page, "Movie 12");
    await press(page, "Want to watch");
    await shows(page, "Movie 02");
    await page.select("select", "");
    await shows(page, "Movie 09");
  });

  it("E7: says when a genre has run out, and offers all of them", async () => {
    const { page } = await swiping();
    await page.waitForFunction(() => document.querySelectorAll("select option").length === 4);
    await page.select("select", "37");
    await shows(page, "Movie 40");
    await press(page, "Skip");
    await reads(page, "You have been through every Western movie.");
    for (const name of [...MARKS, "Skip"]) expect(await find(page, "button", name).map((button) => button.getAttribute("aria-disabled")).wait()).toBe("true");
    // It says the same to someone who comes back to it.
    await go(page, "Friends");
    await go(page, "Swipe");
    await reads(page, "You have been through every Western movie.");
    await press(page, "Show all genres");
    await shows(page, "Movie 01");
    expect(await page.$eval("select", (select) => select.value)).toBe("");
  });

  it("R5: doesn't come first at the next visit after a skip, and comes back once there are no others", async () => {
    const { page, olive } = await swiping();
    await press(page, "Skip");
    await shows(page, "Movie 02");
    await press(page, "Skip");
    await shows(page, "Movie 03");
    await page.reload();
    await shows(page, "Movie 03");
    expect(app.api.marksOf(olive)).toEqual({});
    // The only one of its genre, at this visit and at the next one.
    await page.waitForFunction(() => document.querySelectorAll("select option").length === 4);
    await page.select("select", "37");
    await shows(page, "Movie 40");
    await press(page, "Skip");
    await reads(page, "You have been through every Western movie.");
    await page.reload();
    await shows(page, "Movie 03");
    await page.waitForFunction(() => document.querySelectorAll("select option").length === 4);
    await page.select("select", "37");
    await shows(page, "Movie 40");
  });

  it("R7: comes back for nobody who has marked every movie, and the page leads on to the search", async () => {
    const olive = app.api.join("Olive");
    app.api.mark(olive, "seen", ...app.api.movies.map(({ id }) => id));
    const page = await app.open({ as: olive });
    await reads(page, "You have been through every movie.");
    await go(page, "Find a movie");
    await find(page, "searchbox", "Find a movie by its title").wait();
  });

  it("E2: says that movie data is unavailable, and tries again on request", async () => {
    app.api.break("GET /deck", NO_MOVIE_DATA);
    app.api.break("GET /genres", NO_MOVIE_DATA);
    const page = await app.open({ as: app.api.join("Olive") });
    await reads(page, "Movie data is unavailable right now", '[role="alert"]');
    app.api.mend();
    await press(page, "Try again");
    await shows(page, "Movie 01");
    await page.waitForFunction(() => document.querySelectorAll("select option").length === 4);
  });
});

describe("a swipe", () => {
  it("R18: shows which mark the card is about to get, and puts it back when it is let go too early", async () => {
    const { page } = await swiping();
    const { x, y, width } = await middle(page);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + width * 0.2, y, { steps: 4 });
    expect(await moved(page)).not.toBe("none");
    expect(await stamp(page)).toMatchObject({ words: "Want to watch" });
    expect((await stamp(page)).shows).toBeGreaterThan(0.3);
    await page.mouse.move(x - width * 0.2, y, { steps: 4 });
    expect((await stamp(page)).words).toBe("Not interested");
    await page.mouse.move(x, y - width * 0.2, { steps: 4 });
    expect((await stamp(page)).words).toBe("Seen");
    await page.mouse.up();
    await page.waitForFunction(() => getComputedStyle(document.querySelector("article") as Element).transform === "none" && getComputedStyle(document.querySelector(".stamp") as Element).opacity === "0");
    expect(await card(page)).toBe("Movie 01");
    expect(changes()).toEqual([]);
  });

  it("R18: marks nothing when the finger goes down, or a second one is there", async () => {
    const { page } = await swiping({ phone: true });
    const { x, y } = await middle(page);
    const finger = await page.touchscreen.touchStart(x, y);
    await finger.move(x, y + 60);
    await finger.move(x, y + 200);
    await finger.end();
    const [one, two] = [await page.touchscreen.touchStart(x, y), await page.touchscreen.touchStart(x + 40, y + 40)];
    await two.move(x + 200, y + 40);
    await two.end();
    await one.end();
    await page.waitForFunction(() => getComputedStyle(document.querySelector("article") as Element).transform === "none");
    expect(await card(page)).toBe("Movie 01");
    expect(changes()).toEqual([]);
  });

  it("R18: marks nothing when the phone takes the finger over, such as for a call", async () => {
    const { page } = await swiping({ phone: true });
    const { x, y, width } = await middle(page);
    const chrome = await page.createCDPSession();
    const touch = (type: "touchStart" | "touchMove" | "touchCancel", ...at: number[]) => chrome.send("Input.dispatchTouchEvent", { type, touchPoints: at.map((x) => ({ x, y })) });
    await touch("touchStart", x);
    await touch("touchMove", x + width * 0.2);
    await touch("touchMove", x + width * 0.6);
    await expect.poll(() => stamp(page)).toEqual({ words: "Want to watch", shows: 1 });
    await touch("touchCancel");
    await page.waitForFunction(() => getComputedStyle(document.querySelector("article") as Element).transform === "none");
    expect(await card(page)).toBe("Movie 01");
    expect(changes()).toEqual([]);
  });

  it("R18: keeps an iPhone from going back a page when it starts at the edge of the screen", async () => {
    const { page } = await swiping({ phone: true });
    const { y } = await middle(page);
    // Chrome doesn't go back this way, so this checks what Safari looks at.
    await page.evaluate(() => addEventListener("touchstart", (event) => document.body.setAttribute("data-kept", String(event.defaultPrevented))));
    const kept = async (x: number) => {
      const finger = await page.touchscreen.touchStart(x, y);
      await finger.end();
      return page.$eval("body", (body) => body.dataset.kept);
    };
    expect(await kept(20)).toBe("true");
    expect(await kept(355)).toBe("true");
    // Anywhere else a tap has to stay a tap.
    expect(await kept(180)).toBe("false");
  });

  it("R16: lets the card fly off, but not with reduced motion set", async () => {
    for (const [value, copies] of [["no-preference", 1], ["reduce", 0]] as const) {
      const { page } = await swiping({
        first: () => {
          // Every copy of a card that is put over the page to move away, and every movement of anything.
          const seen = { copies: 0, movements: 0 };
          Object.assign(window, { seen });
          const { animate } = Element.prototype;
          Element.prototype.animate = function (...options) {
            seen.movements += 1;
            return animate.apply(this, options);
          };
          new MutationObserver((changes) => {
            for (const { addedNodes } of changes) for (const node of addedNodes) if (node instanceof Element && node.matches(".leaving")) seen.copies += 1;
          }).observe(document, { childList: true, subtree: true });
        },
      });
      await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value }]);
      await press(page, "Want to watch");
      await shows(page, "Movie 02");
      expect(await page.evaluate(() => (window as unknown as { seen: object }).seen)).toEqual({ copies, movements: copies });
      const running = () => page.evaluate(() => [...document.querySelectorAll("article, article *")].map((element) => getComputedStyle(element).transitionDuration).filter((time) => time !== "0s").length);
      expect((await running()) > 0).toBe(copies > 0);
      if (copies) await page.waitForFunction(() => !document.querySelector(".leaving"));
      app.api.people.length = 0;
    }
  });
});

describe("a description", () => {
  it("R18: is cut short when it is long, and opens with a tap", async () => {
    const { page, olive } = await swiping();
    const shown = await page.$eval("article .overview", (words) => ({ height: words.clientHeight, all: words.scrollHeight }));
    expect(shown.all).toBeGreaterThan(shown.height);
    await press(page, "More");
    await reads(page, LONG, "dialog");
    // The keys belong to the window now, not to the card below it.
    await page.keyboard.press("ArrowRight");
    await press(page, "Close");
    await page.waitForFunction(() => !document.querySelector("dialog"));
    expect(await page.evaluate(() => document.activeElement?.textContent)).toBe("More");
    // A tap on the words does the same.
    const { x, y } = await words(page);
    await page.mouse.click(x, y);
    await reads(page, LONG, "dialog");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector("dialog"));
    expect(app.api.marksOf(olive)).toEqual({});
    await press(page, "Skip");
    await shows(page, "Movie 02");
    expect(await count(page, "button", "More")).toBe(0);
  });

  it("R18: doesn't open at the end of a swipe that began on it", async () => {
    const { page } = await swiping();
    const { x, y } = await words(page);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 50, y, { steps: 3 });
    await page.mouse.up();
    await page.waitForFunction(() => getComputedStyle(document.querySelector("article") as Element).transform === "none");
    expect(await page.$("dialog")).toBeNull();
    // The next tap works again.
    await page.mouse.click(x, y);
    await reads(page, LONG, "dialog");
  });
});

describe("the question after Seen", () => {
  const strip = ".verdict";
  const asks = (page: Page) => page.waitForFunction(() => document.querySelector<HTMLElement>(".verdict")?.hidden === false);
  const isOver = (page: Page) => page.waitForFunction(() => document.querySelector<HTMLElement>(".verdict")?.hidden);

  it("R26: comes while the next card is there already, and saves the answer", async () => {
    const { page, olive } = await swiping();
    expect(await count(page, "group", "How was it?")).toBe(0);
    await press(page, "Seen");
    await shows(page, "Movie 02");
    await reads(page, "Movie 01 How was it?", strip);
    // Whoever can't see it hears about the next card and the question.
    await reads(page, "Now showing Movie 02. How was Movie 01?", '[role="status"]');
    await expect.poll(() => app.api.marksOf(olive)).toEqual({ 1: "seen" });
    await press(page, "Disliked it");
    await isOver(page);
    // Whoever can't see that the question is gone hears it, and the keys go on.
    await reads(page, "Movie 01: Disliked it", '[role="status"]');
    await expect.poll(() => app.api.marksOf(olive)).toEqual({ 1: "disliked" });
    expect(await card(page)).toBe("Movie 02");
    await page.keyboard.press("ArrowUp");
    await reads(page, "Movie 02 How was it?", strip);
    await press(page, "Neutral");
    await expect.poll(() => app.api.marksOf(olive)).toEqual({ 1: "disliked", 2: "neutral" });
    await press(page, "Undo");
    await shows(page, "Movie 02");
    await expect.poll(() => app.api.marksOf(olive)).toEqual({ 1: "disliked" });
  });

  it("R26: never stands in the way, and goes with the next mark or skip", async () => {
    const { page, olive } = await swiping();
    await press(page, "Seen");
    await asks(page);
    await page.keyboard.press("ArrowRight");
    await shows(page, "Movie 03");
    await isOver(page);
    await press(page, "Seen");
    await asks(page);
    await press(page, "Skip");
    await isOver(page);
    await expect.poll(() => app.api.marksOf(olive)).toEqual({ 1: "seen", 2: "want", 3: "seen" });
  });

  it("R26: can be closed, which leaves the movie at seen and the genres free", async () => {
    const { page, olive } = await swiping();
    await press(page, "Seen");
    await asks(page);
    await find(page, "button", "Close the question").map((button) => (button as HTMLElement).focus()).wait();
    await page.keyboard.press("Enter");
    await isOver(page);
    expect(await page.evaluate(() => document.activeElement?.textContent)).toBe("Swipe");
    expect(app.api.marksOf(olive)).toEqual({ 1: "seen" });
    // Undo still takes the mark back.
    await press(page, "Undo");
    await shows(page, "Movie 01");
    await isOver(page);
    await expect.poll(() => app.api.marksOf(olive)).toEqual({});
  });

  it.each([
    [320, 568],
    [667, 331],
    [1280, 720],
  ])("E7, R26: covers no word when that was the last movie, on a screen of %i by %i", async (width, height) => {
    const { page } = await swiping({ width, height });
    await page.select("select", "37");
    await shows(page, "Movie 40");
    await press(page, "Seen");
    await reads(page, "You have been through every Western movie.");
    await asks(page);
    await page.waitForFunction(() => !document.querySelector(".leaving"));
    const [question, ...others] = await page.$$eval(".verdict, .stage p, .stage button, select", (all) => all.map((element) => element.getBoundingClientRect().toJSON() as DOMRect).sort((one, two) => two.height - one.height));
    expect(others).toHaveLength(3);
    for (const other of others) expect(other.top >= (question as DOMRect).bottom || other.bottom <= (question as DOMRect).top || other.left >= (question as DOMRect).right).toBe(true);
  });

  it.each([
    [375, 667],
    [320, 568],
    [667, 331],
    [1280, 720],
  ])("R18, R26: leaves the next card's title and every button of the card free on a screen of %i by %i", async (width, height) => {
    const { page, olive } = await swiping({ width, height });
    await press(page, "Seen");
    await asks(page);
    const place = (selector: string) => page.$$eval(selector, (all) => all.map((element) => element.getBoundingClientRect().toJSON() as DOMRect));
    const [[question], buttons, others] = (await Promise.all([strip, ".verdict button", "article h2, .action"].map(place))) as [[DOMRect], DOMRect[], DOMRect[]];
    expect(others).toHaveLength(6);
    for (const other of others) expect(other.top >= question.bottom || other.bottom <= question.top || other.left >= question.right).toBe(true);
    for (const button of buttons) {
      expect(button.height).toBeGreaterThan(43.9);
      expect(button.left).toBeGreaterThanOrEqual(question.left);
      expect(button.right).toBeLessThanOrEqual(question.right);
    }
    expect(question.left).toBeGreaterThanOrEqual(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    // It stays where it is while a button has the focus, so that a tap arrives.
    await find(page, "button", "Neutral").map((button) => (button as HTMLElement).focus()).wait();
    expect((await place(strip))[0]).toEqual(question);
    await press(page, "Neutral");
    await expect.poll(() => app.api.marksOf(olive)).toEqual({ 1: "neutral" });
  });
});

it("R25: a card says which of the person's own movies it comes from", async () => {
  app.api.because.set(1, { title: "Movie 30", mark: "liked" });
  app.api.because.set(2, { title: "Movie 31", mark: "want" });
  const { page } = await swiping();
  await reads(page, "Because you liked Movie 30", "article");
  await press(page, "Skip");
  await reads(page, "Because you want to watch Movie 31", "article");
  await press(page, "Skip");
  await shows(page, "Movie 03");
  expect(await textOf(page, "article")).not.toContain("Because");
});

describe("a mark that can't be saved", () => {
  it("E1: is reported on the next page too, and saved on request", async () => {
    const { page, olive } = await swiping();
    const release = app.api.hold("PUT /marks");
    app.api.break("PUT /marks", DOWN);
    await press(page, "Want to watch");
    await shows(page, "Movie 02");
    await go(page, "Match");
    release();
    await reads(page, "“Movie 01” could not be marked as Want to watch.", '[role="alert"]');
    app.api.mend();
    await press(page, "Try again");
    await page.waitForFunction(() => !document.querySelector('[role="alert"]'));
    expect(app.api.marksOf(olive)).toEqual({ 1: "want" });
    await go(page, "Swipe");
    await shows(page, "Movie 02");
  });

  it("E1: leaves the card and all its buttons in view on a small phone", async () => {
    const { page } = await swiping();
    app.api.break("PUT /marks", DOWN);
    await press(page, "Seen");
    await page.waitForSelector('[role="alert"]');
    await shows(page, "Movie 01");
    const place = (selector: string) => page.$eval(selector, (element) => element.getBoundingClientRect().toJSON() as DOMRect);
    const [alert, article, title, buttons, bar] = await Promise.all(["[role=alert]", "article", "article h2", ".actions", ".bar"].map(place)) as [DOMRect, DOMRect, DOMRect, DOMRect, DOMRect];
    expect(alert.bottom).toBeLessThanOrEqual(article.top);
    expect(title.top).toBeGreaterThan(article.top);
    expect(article.bottom).toBeLessThanOrEqual(buttons.top);
    expect(buttons.bottom).toBeLessThanOrEqual(bar.top);
    expect(bar.bottom).toBe(667);
    await press(page, "Dismiss");
    await page.waitForFunction(() => !document.querySelector('[role="alert"]'));
  });
});

it.each([
  ["a small phone", 320, 568],
  ["a phone on its side", 667, 331],
  ["a large phone on its side", 932, 380],
  ["a small laptop", 1280, 720],
])("R18: fits %s without scrolling", async (_, width, height) => {
  const { page } = await swiping({ width, height });
  const places = await page.$$eval("select, article, .action", (all) => all.map((element) => element.getBoundingClientRect().toJSON() as DOMRect));
  expect(places).toHaveLength(7);
  const bar = await page.$eval(".bar", (bar) => bar.getBoundingClientRect().toJSON() as DOMRect);
  const [top, bottom] = bar.top > height / 2 ? [0, bar.top] : [bar.bottom, height];
  for (const place of places) {
    expect(place.top).toBeGreaterThanOrEqual(top);
    expect(place.bottom).toBeLessThanOrEqual(bottom);
    expect(place.left).toBeGreaterThanOrEqual(0);
    expect(place.right).toBeLessThanOrEqual(width);
  }
});

it("R18: keeps the page as wide as the screen while a card moves away", async () => {
  const { page } = await swiping({ phone: true });
  const { x, y, width } = await middle(page);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + width * 0.45, y, { steps: 4 });
  expect(await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth])).toEqual([375, 375]);
  expect(await page.$eval(".bar", (bar) => bar.getBoundingClientRect().bottom)).toBe(667);
});
