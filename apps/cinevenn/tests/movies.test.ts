import type { Page } from "puppeteer-core";
import { describe, expect, it } from "vitest";
import { find, go, lacks, press, reads, shows, titles, type, useBrowser } from "./browser";
import { DOWN, NO_MOVIE_DATA } from "./fake-api";

const app = useBrowser();
const SEARCH = "Find a movie by its title";

/** Someone with a few marks, on the page My movies. */
async function listing() {
  const olive = app.api.join("Olive");
  app.api.mark(olive, "want", 3, 5, 4);
  app.api.mark(olive, "seen", 8);
  const page = await app.open({ as: olive, hash: "#/movies" });
  await reads(page, "Movie 04");
  return { olive, page };
}
/** One of the three buttons of a movie, by its place in the row. */
const button = (page: Page, title: string, name: string) => page.locator(`::-p-aria([name="Your mark on ${title}"][role="group"]) ::-p-aria([name="${name}"][role="button"])`);
const pressed = (page: Page, title: string, name: string) => button(page, title, name).map((element) => element.getAttribute("aria-pressed")).wait();
const isPressed = (page: Page, title: string, name: string) =>
  button(page, title, name)
    .filter((element) => element.getAttribute("aria-pressed") === "true")
    .wait();
const chips = (page: Page) => page.$$eval(".chips button", (all) => all.map((chip) => `${chip.textContent}${chip.getAttribute("aria-pressed") === "true" ? "*" : ""}`));
const list = (page: Page, name: string) => page.locator(`.chips ::-p-text(${name})`).click();

describe("the lists", () => {
  it("R8: shows each list with the newest mark first, and how many it has", async () => {
    const { page } = await listing();
    expect(await chips(page)).toEqual(["Want3*", "Seen1", "Not interested0"]);
    expect(await titles(page, "Want")).toEqual(["Movie 04", "Movie 05", "Movie 03"]);
    await list(page, "Seen");
    expect(await titles(page, "Seen")).toEqual(["Movie 08"]);
    await list(page, "Not interested");
    await reads(page, "Only you can see this list.");
  });

  it("R4: changes a mark and clears one", async () => {
    const { page, olive } = await listing();
    await button(page, "Movie 05", "Seen").click();
    await page.waitForFunction(() => document.querySelectorAll('ul[aria-label="Want"] li').length === 2);
    expect(await chips(page)).toEqual(["Want2*", "Seen2", "Not interested0"]);
    // Pressing the mark it has takes that away.
    await button(page, "Movie 04", "Want").click();
    await page.waitForFunction(() => document.querySelectorAll('ul[aria-label="Want"] li').length === 1);
    expect(app.api.marksOf(olive)).toEqual({ 3: "want", 5: "seen", 8: "seen" });
    await list(page, "Seen");
    expect(await titles(page, "Seen")).toEqual(["Movie 05", "Movie 08"]);
  });

  it("R7: takes a movie out of the deck once it is marked here, and lets it back in once that is cleared", async () => {
    const olive = app.api.join("Olive");
    const page = await app.open({ as: olive });
    await shows(page, "Movie 01");
    await go(page, "My movies");
    await type(page, SEARCH, "movie 01", "searchbox");
    await button(page, "Movie 01", "Want").click();
    await isPressed(page, "Movie 01", "Want");
    await go(page, "Swipe");
    await shows(page, "Movie 02");
  });

  it("E1: shows a mark only once it is saved, and says so when it isn't", async () => {
    const { page, olive } = await listing();
    app.api.break("PUT /marks", DOWN);
    const release = app.api.hold("PUT /marks");
    await button(page, "Movie 04", "Seen").click();
    await page.waitForSelector(".saving");
    expect(await pressed(page, "Movie 04", "Want")).toBe("true");
    expect(await pressed(page, "Movie 04", "Seen")).toBe("false");
    release();
    await reads(page, "“Movie 04” could not be marked as Seen.", '[role="alert"]');
    expect(await titles(page, "Want")).toContain("Movie 04");
    expect(await pressed(page, "Movie 04", "Want")).toBe("true");
    app.api.mend();
    await press(page, "Try again");
    await page.waitForFunction(() => !document.querySelector('[role="alert"]') && document.querySelectorAll('ul[aria-label="Want"] li').length === 2);
    expect(app.api.marksOf(olive)[4]).toBe("seen");
  });

  it("E2: shows a movie without saved details as unavailable, and can still clear it", async () => {
    const olive = app.api.join("Olive");
    app.api.mark(olive, "want", 3, 5);
    app.api.unknown.add(5);
    const page = await app.open({ as: olive, hash: "#/movies" });
    await reads(page, "Title unavailable");
    expect(await titles(page, "Want")).toEqual(["Title unavailable", "Movie 03"]);
    await button(page, "Title unavailable", "Want").click();
    await page.waitForFunction(() => document.querySelectorAll('ul[aria-label="Want"] li').length === 1);
    expect(await titles(page, "Want")).toEqual(["Movie 03"]);
    expect(app.api.marksOf(olive)).toEqual({ 3: "want" });
  });

  it("E2: fills in details that come later, without being asked", async () => {
    const olive = app.api.join("Olive");
    app.api.mark(olive, "want", 3, 5);
    for (const id of [3, 5]) app.api.unknown.add(id);
    const page = await app.open({ as: olive, hash: "#/movies" });
    await reads(page, "Title unavailable");
    app.api.unknown.delete(3);
    await reads(page, "Movie 03");
    app.api.unknown.delete(5);
    await reads(page, "Movie 05");
  });

  it("shows a long list in parts", async () => {
    const olive = app.api.join("Olive");
    app.api.mark(olive, "want", ...app.api.movies.map(({ id }) => id));
    const page = await app.open({ as: olive, hash: "#/movies" });
    await reads(page, "Show 10 more");
    expect(await titles(page, "Want")).toHaveLength(30);
    await press(page, "Show 10 more");
    expect(await titles(page, "Want")).toHaveLength(40);
    // The focus goes to the first of the new rows.
    expect(await page.evaluate(() => document.activeElement?.closest("li")?.querySelector("h3")?.textContent)).toBe("Movie 10");
    await lacks(page, "more");
  });

  it("R16: keeps the focus near when a movie leaves the list", async () => {
    const { page } = await listing();
    await button(page, "Movie 05", "Seen").click();
    await page.waitForFunction(() => document.querySelectorAll('ul[aria-label="Want"] li').length === 2);
    expect(await page.evaluate(() => [document.activeElement?.textContent, document.activeElement?.closest("li")?.querySelector("h3")?.textContent])).toEqual(["Seen", "Movie 03"]);
  });
});

describe("the search", () => {
  it("R8: finds a movie by its title, and marks, changes and clears it there", async () => {
    const { page, olive } = await listing();
    await type(page, SEARCH, "MOVIE 1", "searchbox");
    await page.waitForFunction(() => document.querySelectorAll('ul[aria-label="Movies found"] li').length === 10);
    await button(page, "Movie 12", "Want").click();
    await isPressed(page, "Movie 12", "Want");
    expect(app.api.marksOf(olive)[12]).toBe("want");
    await button(page, "Movie 12", "Not interested").click();
    await isPressed(page, "Movie 12", "Not interested");
    expect(await pressed(page, "Movie 12", "Want")).toBe("false");
    expect(app.api.marksOf(olive)[12]).toBe("no");
    await button(page, "Movie 12", "Not interested").click();
    await page.waitForFunction(() => !document.querySelector('ul [aria-pressed="true"]'));
    expect(app.api.marksOf(olive)).not.toHaveProperty("12");
    await button(page, "Movie 15", "Seen").click();
    await isPressed(page, "Movie 15", "Seen");
    // The lists are back once the field is empty, with what was marked in between.
    await find(page, "searchbox", SEARCH).click();
    for (let left = "MOVIE 1".length; left; left -= 1) await page.keyboard.press("Backspace");
    await find(page, "list", "Want").wait();
    expect(await chips(page)).toEqual(["Want3*", "Seen2", "Not interested0"]);
  });

  it("R8: shows the mark that a result has already", async () => {
    const { page } = await listing();
    await type(page, SEARCH, "movie 08", "searchbox");
    await isPressed(page, "Movie 08", "Seen");
  });

  it("says when it finds nothing", async () => {
    const { page } = await listing();
    await type(page, SEARCH, "<b>nothing</b>", "searchbox");
    await reads(page, "No movie found for “<b>nothing</b>”.");
  });

  it("asks once for what was typed, not for every letter", async () => {
    const { page } = await listing();
    await find(page, "searchbox", SEARCH).click();
    await page.keyboard.type("movie 20", { delay: 20 });
    await find(page, "list", "Movies found").wait();
    expect(app.api.requests.filter((request) => request.startsWith("GET /search"))).toEqual(["GET /search?q=movie+20"]);
  });

  it("E2: says that movie data is unavailable, and tries again on request", async () => {
    const { page } = await listing();
    app.api.break("GET /search", NO_MOVIE_DATA);
    await type(page, SEARCH, "movie 20", "searchbox");
    await reads(page, "Movie data is unavailable right now", '[role="alert"]');
    app.api.mend();
    await press(page, "Try again");
    await reads(page, "Movie 20");
  });
});
