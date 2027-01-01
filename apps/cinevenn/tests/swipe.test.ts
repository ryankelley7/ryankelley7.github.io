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
    for (const part of ["Movie 02", "1982", "Comedy", "What happens in movie 2."]) expect(text).toContain(part);
    expect(await page.$eval("article", (article) => article.textContent)).not.toMatch(/★|5\.2|Rated/);
    await page.waitForFunction(() => (document.querySelector("article img") as HTMLImageElement | null)?.naturalWidth === 500);
  });

  it("E31: missing and broken posters keep the placeholder, and absent metadata leaves no gaps", async () => {
    for (const [index, poster] of [null, `${app.origin}/broken.svg`].entries()) {
      Object.assign(app.api.movies[index] as object, { poster, year: null, genres: [], overview: "" });
    }
    const { page } = await swiping({ width: 320, height: 568 });
    await press(page, "Got it");
    for (const title of ["Movie 01", "Movie 02"]) {
      await shows(page, title);
      await page.waitForSelector("article img", { hidden: true });
      await page.waitForSelector("article .no-poster", { visible: true });
      expect(await page.$eval("article .facts", (facts) => facts.getBoundingClientRect().height)).toBe(0);
      expect(await page.$("article .overview")).toBeNull();
      expect(await count(page, "button", "More")).toBe(0);
      await press(page, "Skip");
    }
  });

  it("E31: a small poster covers the placeholder behind it", async () => {
    const { page } = await swiping({ width: 667, height: 331 });
    await press(page, "Got it");
    await page.waitForFunction(() => (document.querySelector("article img") as HTMLImageElement | null)?.naturalWidth === 500);
    const { poster, circles } = await page.$eval("article", (article) => {
      const lies = (selector: string) => [...article.querySelectorAll(selector)].map((one) => one.getBoundingClientRect()).map(({ left, right }) => ({ left, right }));
      return { poster: lies("img")[0], circles: lies(".no-poster circle") };
    });
    expect(circles).toHaveLength(2);
    for (const circle of circles) {
      expect(circle.left).toBeGreaterThanOrEqual(poster?.left ?? Infinity);
      expect(circle.right).toBeLessThanOrEqual(poster?.right ?? 0);
    }
  });

  it("R25, E31: More reveals a long source title even when the synopsis fits", async () => {
    const title = "The Long Journey Home ".repeat(5) + "Part One";
    app.api.because.set(2, { title, mark: "want" });
    const { page } = await swiping({ width: 320, height: 568 });
    await press(page, "Skip");
    await shows(page, "Movie 02");
    await press(page, "More");
    expect(await textOf(page, "dialog strong")).toBe(title);
    await press(page, "Close");
    await shows(page, "Movie 02");
  });

  it("E31: an unusually long title is available in details even without a synopsis", async () => {
    const title = "Beyond the Last Lighthouse ".repeat(6) + "Part Two";
    Object.assign(app.api.movies[0] as object, { title, overview: "" });
    const { page } = await swiping({ width: 320, height: 568 });
    await press(page, "More");
    expect(await textOf(page, "dialog h2")).toBe(title);
    await press(page, "Close");
    await shows(page, title);
    await press(page, "Seen");
    await reads(page, "How was it?", "article");
    await press(page, "More");
    expect(await textOf(page, "dialog h2")).toBe(title);
    await press(page, "Close");
    await reads(page, "How was it?", "article");
  });

  it("R19: Genre is between the name and the switch only while swiping", async () => {
    const { page } = await swiping({ width: 320, height: 568 });
    await page.waitForSelector("header .site-app + .genre + .theme-switch");
    await go(page, "My movies");
    await page.waitForSelector("header select", { hidden: true });
    expect(await page.$("header select")).toBeNull();
    await go(page, "Swipe");
    await shows(page, "Movie 01");
    expect(await count(page, "combobox", "Genre")).toBe(1);
  });

  it("R16: keyboard focus fits inside the compact Swipe header", async () => {
    const { page } = await swiping({ width: 320, height: 568 });
    await page.keyboard.press("Tab");
    for (const selector of ["header select", "header .theme-switch"]) {
      await page.focus(selector);
      const ring = await page.$eval(selector, (control) => {
        const box = control.getBoundingClientRect();
        const css = getComputedStyle(control);
        const width = parseFloat(css.outlineWidth);
        const outside = width + parseFloat(css.outlineOffset);
        return {
          width,
          top: box.top - outside,
          bottom: box.bottom + outside,
          hem: control.closest("header")?.getBoundingClientRect().bottom ?? 0,
        };
      });
      expect(ring.width).toBeGreaterThan(0);
      expect(ring.top).toBeGreaterThanOrEqual(0);
      expect(ring.bottom).toBeLessThanOrEqual(ring.hem);
    }
  });

  it("R6: can be brought back with Undo, which can't be used before there is something to take back", async () => {
    const { page, olive } = await swiping();
    const off = () => find(page, "button", "Undo").map((button) => button.getAttribute("aria-disabled")).wait();
    expect(await off()).toBe("true");
    await press(page, "Not interested");
    await shows(page, "Movie 02");
    expect(await off()).toBe("false");
    // Whoever can't see the card hears which one is next.
    await reads(page, "Now showing Movie 02", '[role="status"]');
    await expect.poll(() => app.api.marksOf(olive)).toEqual({ 1: "no" });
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
    await page.keyboard.press("ArrowLeft");
    await shows(page, "Movie 03");
    // The question after Seen doesn't get its answer from a key that is still down.
    for (let times = 0; times < 4; times += 1) await page.keyboard.down("ArrowUp");
    await page.keyboard.up("ArrowUp");
    await reads(page, "How was it?", "article");
    expect(await card(page)).toBe("Movie 03");
    await expect.poll(() => app.api.marksOf(olive)).toEqual({ 1: "want", 2: "no", 3: "seen" });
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
  it.each([
    [390, 844, 2],
    [390, 664, 2],
    [375, 553, 2],
    [320, 568, 2],
    [667, 331, 1],
    [1280, 800, 2],
  ])("R18: uses two lines in portrait and a shorter preview in landscape, on a screen of %i by %i", async (width, height, lines) => {
    const { page } = await swiping({ width, height });
    await press(page, "Got it");
    expect(await page.$eval("article .overview", (words) => Math.round(words.clientHeight / parseFloat(getComputedStyle(words).lineHeight)))).toBe(lines);
  });

  it.each([
    [320, 568, 16],
    [375, 553, 16],
    [390, 844, 16],
    [1280, 800, 16],
    [1280, 1400, 32],
  ])("R18: has More at the end of its second line, on a screen of %i by %i with text of %i pixels", async (width, height, text) => {
    const { page } = await swiping({ width, height });
    await press(page, "Got it");
    await page.evaluate((size) => (document.documentElement.style.fontSize = `${size}px`), text);
    await find(page, "button", "More").wait();
    const { lines, more, box } = await page.$eval("article .overview", (words) => {
      const lie = (element: Element | null | undefined) => {
        const range = document.createRange();
        if (element) range.selectNodeContents(element);
        return [...range.getClientRects()].map(({ left, right, top, bottom }) => ({ left, right, middle: (top + bottom) / 2 }));
      };
      const { top, bottom } = words.getBoundingClientRect();
      // The lines that are cut off have a place too, below the others.
      return { lines: lie(words.querySelector("span")).filter(({ middle }) => middle < bottom), more: lie(document.querySelector("article .more"))[0], box: { top, bottom } };
    });
    if (!more) throw new Error("More should be there.");
    expect(more.middle).toBeGreaterThan((box.top + box.bottom) / 2);
    expect(more.middle).toBeLessThan(box.bottom);
    const second = lines.filter(({ middle }) => Math.abs(middle - more.middle) < 4);
    expect(second.length).toBeGreaterThan(0);
    for (const line of second) expect(line.right).toBeLessThanOrEqual(more.left);
  });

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
  const asks = (page: Page) => find(page, "group", "How was it?").wait();
  const isOver = (page: Page) => find(page, "group", "This movie").wait();
  /** The buttons below the card, in their order. */
  const row = (page: Page) => page.$$eval(".actions button", (all) => all.map((button) => button.textContent));
  const QUESTION = ["Undo", "Disliked it", "Neutral", "Liked it", "Skip"];
  const USUAL = ["Undo", "Not interested", "Seen", "Want to watch", "Skip"];

  it("R26: keeps the movie there until the person says how it was, and only then shows the next one", async () => {
    const { page, olive } = await swiping();
    expect(await row(page)).toEqual(USUAL);
    await press(page, "Seen");
    await asks(page);
    // It is marked already, whatever comes next.
    await expect.poll(() => app.api.marksOf(olive)).toEqual({ 1: "seen" });
    expect([await card(page), await row(page)]).toEqual(["Movie 01", QUESTION]);
    const text = await textOf(page, "article");
    expect(text).toContain("How was it?");
    expect(text).not.toContain("What happens in movie");
    // Whoever can't see the card hears the question, and which movie it is about.
    await reads(page, "How was Movie 01?", '[role="status"]');
    await press(page, "Disliked it");
    await shows(page, "Movie 02");
    await reads(page, "Now showing Movie 02.", '[role="status"]');
    expect(await row(page)).toEqual(USUAL);
    expect(await textOf(page, "article")).not.toContain("How was it?");
    await expect.poll(() => app.api.marksOf(olive)).toEqual({ 1: "disliked" });
    // Undo takes back the answer and the mark.
    await press(page, "Undo");
    await shows(page, "Movie 01");
    expect(await row(page)).toEqual(USUAL);
    await expect.poll(() => app.api.marksOf(olive)).toEqual({});
  });

  it.each([
    ["left", -180, 0, "ArrowLeft", "Disliked it", "disliked"],
    ["up", 0, -240, "ArrowUp", "Neutral", "neutral"],
    ["right", 180, 0, "ArrowRight", "Liked it", "liked"],
  ] as const)("R18, R26: is answered by a swipe or the arrow key %s too", async (_, x, y, key, name, opinion) => {
    const { page, olive } = await swiping({ phone: true });
    const swipe = async (x: number, y: number) => {
      const from = await middle(page);
      const finger = await page.touchscreen.touchStart(from.x, from.y + 60);
      for (let step = 1; step <= 5; step += 1) await finger.move(from.x + (x * step) / 5, from.y + 60 + (y * step) / 5);
      return finger;
    };
    // Not even from under the card that goes up does the next movie show.
    const hides = () => page.$eval(".next-card", (next) => getComputedStyle(next).visibility === "hidden");
    expect(await hides()).toBe(false);
    const up = await swipe(0, -240);
    expect(await hides()).toBe(true);
    await up.end();
    await asks(page);
    expect(await hides()).toBe(true);
    // The card lies in its place again, without a stamp.
    await page.waitForFunction(() => getComputedStyle(document.querySelector("article") as Element).transform === "none" && getComputedStyle(document.querySelector(".stamp") as Element).opacity === "0");
    expect(await card(page)).toBe("Movie 01");
    const finger = await swipe(x, y);
    await expect.poll(() => stamp(page)).toEqual({ words: name, shows: 1 });
    await finger.end();
    await shows(page, "Movie 02");
    await isOver(page);
    await page.keyboard.press("ArrowUp");
    await asks(page);
    await page.keyboard.press(key);
    await shows(page, "Movie 03");
    await expect.poll(() => app.api.marksOf(olive)).toEqual({ 1: opinion, 2: opinion });
  });

  it("R26: can be skipped, which leaves the movie at seen", async () => {
    const { page, olive } = await swiping();
    await press(page, "Seen");
    await asks(page);
    await press(page, "Skip");
    await shows(page, "Movie 02");
    await isOver(page);
    await expect.poll(() => app.api.marksOf(olive)).toEqual({ 1: "seen" });
    // Undo still takes the mark back.
    await press(page, "Undo");
    await shows(page, "Movie 01");
    await expect.poll(() => app.api.marksOf(olive)).toEqual({});
  });

  it("R6, R26: goes with Undo, which leaves the movie there without its mark", async () => {
    app.api.movies[0] = { ...app.api.movies[0], overview: LONG } as (typeof app.api.movies)[0];
    const { page, olive } = await swiping();
    await press(page, "Seen");
    await asks(page);
    expect(await count(page, "button", "More")).toBe(0);
    await press(page, "Undo");
    await isOver(page);
    expect([await card(page), await row(page)]).toEqual(["Movie 01", USUAL]);
    // The description is back, with its button for the rest.
    await find(page, "button", "More").wait();
    await reads(page, "Now showing Movie 01.", '[role="status"]');
    await expect.poll(() => app.api.marksOf(olive)).toEqual({});
  });

  it("R26: is still there for someone who comes back to the page", async () => {
    const { page, olive } = await swiping();
    await press(page, "Seen");
    await asks(page);
    await go(page, "Friends");
    await go(page, "Swipe");
    await asks(page);
    await shows(page, "Movie 01");
    await press(page, "Liked it");
    await shows(page, "Movie 02");
    await expect.poll(() => app.api.marksOf(olive)).toEqual({ 1: "liked" });
  });

  it("E1, R26: goes when Seen itself can't be saved, and the movie stays", async () => {
    const { page } = await swiping();
    const release = app.api.hold("PUT /marks");
    app.api.break("PUT /marks", DOWN);
    await press(page, "Seen");
    await asks(page);
    release();
    await reads(page, "“Movie 01” could not be marked as Seen.", '[role="alert"]');
    await isOver(page);
    expect([await card(page), await row(page)]).toEqual(["Movie 01", USUAL]);
  });

  it("E1, R26: goes in the middle of a swipe that was going to answer it, which marks nothing then", async () => {
    const { page, olive } = await swiping({ phone: true });
    const release = app.api.hold("PUT /marks");
    app.api.break("PUT /marks", DOWN);
    await press(page, "Seen");
    await asks(page);
    const { x, y } = await middle(page);
    const finger = await page.touchscreen.touchStart(x, y);
    await finger.move(x + 90, y);
    await finger.move(x + 180, y);
    await expect.poll(() => stamp(page)).toEqual({ words: "Liked it", shows: 1 });
    release();
    await reads(page, "“Movie 01” could not be marked as Seen.", '[role="alert"]');
    app.api.mend();
    await finger.end();
    await page.waitForFunction(() => getComputedStyle(document.querySelector("article") as Element).transform === "none");
    expect([await card(page), await row(page)]).toEqual(["Movie 01", USUAL]);
    expect(app.api.marksOf(olive)).toEqual({});
  });

  it("R7, R26: stays while another genre is picked, whose first movie comes after the answer", async () => {
    const { page, olive } = await swiping();
    await page.waitForFunction(() => document.querySelectorAll("select option").length === 4);
    await press(page, "Seen");
    await asks(page);
    await page.select("select", "37");
    await page.waitForNetworkIdle({ idleTime: 100 });
    expect([await card(page), await row(page)]).toEqual(["Movie 01", QUESTION]);
    await press(page, "Liked it");
    await shows(page, "Movie 40");
    await expect.poll(() => app.api.marksOf(olive)).toEqual({ 1: "liked" });
  });

  it("E7, R26: comes for the last movie too, before the page says that there are no more", async () => {
    const { page, olive } = await swiping();
    await page.waitForFunction(() => document.querySelectorAll("select option").length === 4);
    await page.select("select", "37");
    await shows(page, "Movie 40");
    await press(page, "Seen");
    await asks(page);
    expect(await card(page)).toBe("Movie 40");
    await press(page, "Neutral");
    await reads(page, "You have been through every Western movie.");
    expect(await count(page, "group", "How was it?")).toBe(0);
    // Nor does whoever can't see the page hear of it any more.
    expect(await textOf(page, ".visually-hidden[role=status]")).toBe("");
    await expect.poll(() => app.api.marksOf(olive)).toEqual({ 40: "neutral" });
  });

  it.each([
    [375, 667],
    [320, 568],
    [667, 331],
    [1280, 720],
  ])("R18, R26: leaves nothing of the next movie to see, and has room for itself, on a screen of %i by %i", async (width, height) => {
    app.api.movies[0] = { ...app.api.movies[0], title: "The Long and Winding Road Back to the Lighthouse", overview: LONG } as (typeof app.api.movies)[0];
    const { page, olive } = await swiping({ width, height });
    const place = (selector: string) => page.$$eval(selector, (all) => all.map((element) => element.getBoundingClientRect().toJSON() as DOMRect));
    const [before] = await place("article");
    await press(page, "Seen");
    await asks(page);
    const [[article], [next], [title], [question], buttons] = (await Promise.all(["article", ".next-card", "article h2", "article .question", ".actions button"].map(place))) as [[DOMRect], [DOMRect], [DOMRect], [DOMRect], DOMRect[]];
    // The card lies where it was, and over all of the next one. It can get a little taller, when the buttons need fewer lines.
    expect([article.left, article.top, article.width]).toEqual([before?.left, before?.top, before?.width]);
    expect(article.height).toBeGreaterThanOrEqual(before?.height ?? Infinity);
    expect(next).toEqual(article);
    expect(await page.$eval("article", (element) => getComputedStyle(element).opacity)).toBe("1");
    expect(question.height).toBeGreaterThan(0);
    expect(title.top).toBeGreaterThanOrEqual(article.top);
    expect(title.bottom).toBeLessThanOrEqual(question.top);
    expect(question.bottom).toBeLessThanOrEqual(article.bottom);
    expect(buttons).toHaveLength(5);
    for (const button of buttons) {
      expect(Math.min(button.width, button.height)).toBeGreaterThan(43.9);
      expect(button.top >= article.bottom || button.left >= article.right).toBe(true);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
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

/** Makes time in the page go 20 times as fast. */
const fast = () => {
  const { setTimeout } = window;
  const { now } = Date;
  const start = now();
  window.setTimeout = ((run: TimerHandler, time = 0) => setTimeout(run, time / 20)) as typeof window.setTimeout;
  Date.now = () => start + (now() - start) * 20;
};

describe("a mark that can't be saved", () => {
  it("E1: is sent again on a slow connection, with those behind it, while the page says so", async () => {
    const { page, olive } = await swiping({ first: fast });
    app.api.break("PUT /marks", "silence");
    await press(page, "Want to watch");
    await shows(page, "Movie 02");
    await press(page, "Not interested");
    await shows(page, "Movie 03");
    await reads(page, "Your connection is slow.", '.troubles [role="status"]');
    expect(await page.$('[role="alert"]')).toBeNull();
    app.api.mend();
    await expect.poll(() => app.api.marksOf(olive)).toEqual({ 1: "want", 2: "no" });
    await page.waitForFunction(() => !document.querySelector(".troubles")?.childElementCount);
    await shows(page, "Movie 03");
  });

  it("E1: is reported on a slow connection as soon as a list waits for it", async () => {
    const { page } = await swiping({ first: fast });
    app.api.break("PUT /marks", "silence");
    await press(page, "Want to watch");
    await reads(page, "Your connection is slow.", '.troubles [role="status"]');
    await go(page, "My movies");
    await reads(page, "“Movie 01” could not be marked as Want to watch.", '[role="alert"]');
    expect(await page.$('.troubles [role="status"]')).toBeNull();
  });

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
    await expect.poll(() => app.api.marksOf(olive)).toEqual({ 1: "want" });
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
  const places = await page.$$eval("article, .action", (all) => all.map((element) => element.getBoundingClientRect().toJSON() as DOMRect));
  expect(places).toHaveLength(6);
  const filter = await page.$eval("header select", (el) => el.getBoundingClientRect().toJSON() as DOMRect);
  expect(filter.left).toBeGreaterThanOrEqual(0);
  expect(filter.right).toBeLessThanOrEqual(width);
  expect(filter.top).toBeGreaterThanOrEqual(0);
  expect(filter.bottom).toBeLessThanOrEqual(await page.$eval("header", (el) => el.getBoundingClientRect().bottom));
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
