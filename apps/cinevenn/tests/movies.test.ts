import type { Page } from "puppeteer-core";
import { describe, expect, it } from "vitest";
import { count, find, go, hurry, lacks, press, reads, shows, titles, type, useBrowser } from "./browser";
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
async function emptySearch(page: Page) {
  await find(page, "searchbox", SEARCH).click();
  while (await page.$eval("input[type=search]", (field) => (field as HTMLInputElement).value)) await page.keyboard.press("Backspace");
}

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

  // The movie has the mark "want", which its buttons show until the next one is saved.
  it.each([
    { presses: ["Seen", "Not interested"], sent: ["PUT /marks/4 seen", "PUT /marks/4 no"], mark: "no", then: ["Want2*", "Seen1", "Not interested1"] },
    { presses: ["Seen", "Want"], sent: ["PUT /marks/4 seen", "PUT /marks/4 want"], mark: "want", then: ["Want3*", "Seen1", "Not interested0"] },
    { presses: ["Seen", "Seen"], sent: ["PUT /marks/4 seen"], mark: "seen", then: ["Want2*", "Seen2", "Not interested0"] },
    { presses: ["Want", "Want"], sent: ["DELETE /marks/4"], mark: undefined, then: ["Want2*", "Seen1", "Not interested0"] },
  ])("R4: takes $presses in a hurry as $mark", async ({ presses, sent, mark, then }) => {
    const { page, olive } = await listing();
    const release = [app.api.hold("PUT /marks"), app.api.hold("DELETE /marks")];
    for (const name of presses) await button(page, "Movie 04", name).click();
    expect(await chips(page)).toEqual(["Want3*", "Seen1", "Not interested0"]);
    for (const go of release) go();
    await expect.poll(() => app.api.requests.filter((request) => !request.startsWith("GET"))).toEqual(sent);
    await page.waitForNetworkIdle({ idleTime: 100 });
    await expect.poll(() => chips(page)).toEqual(then);
    expect(app.api.marksOf(olive)[4]).toBe(mark);
  });

  it("E1: forgets that a mark couldn't be saved once the next one is", async () => {
    const { page, olive } = await listing();
    const release = app.api.hold("PUT /marks");
    app.api.break("PUT /marks", { status: 409, error: "marks-full" });
    await button(page, "Movie 04", "Seen").click();
    // The second button is pressed while the first one is on its way. Only the first one fails.
    const second = app.api.hold("PUT /marks/4");
    await button(page, "Movie 04", "Not interested").click();
    release();
    await reads(page, "could not be marked as Seen", '[role="alert"]');
    app.api.mend();
    second();
    await page.waitForFunction(() => !document.querySelector('[role="alert"]'));
    expect(app.api.marksOf(olive)).toEqual({ 3: "want", 4: "no", 5: "want", 8: "seen" });
  });

  it("R7: takes a movie out of the deck once it is marked here, and lets it back in once that is cleared", async () => {
    const olive = app.api.join("Olive");
    const page = await app.open({ as: olive });
    await page.waitForFunction(() => document.querySelectorAll("select option").length === 4);
    // Movie 40 is the only Western.
    await page.select("select", "37");
    await shows(page, "Movie 40");
    await go(page, "My movies");
    await type(page, SEARCH, "movie 40", "searchbox");
    await button(page, "Movie 40", "Want").click();
    await isPressed(page, "Movie 40", "Want");
    await go(page, "Swipe");
    await reads(page, "You have been through every Western movie.");
    await go(page, "My movies");
    await button(page, "Movie 40", "Want").click();
    await reads(page, "Movies you want to watch are listed here.");
    await go(page, "Swipe");
    await shows(page, "Movie 40");
  });

  it("have the marks that were still on their way when the page opened", async () => {
    const page = await app.open({ as: app.api.join("Olive") });
    await shows(page, "Movie 01");
    const release = app.api.hold("PUT /marks");
    await press(page, "Want to watch");
    await shows(page, "Movie 02");
    await go(page, "My movies");
    await reads(page, "Loading…");
    release();
    await reads(page, "Movie 01");
    expect(await titles(page, "Want")).toEqual(["Movie 01"]);
  });

  it("have a movie that was marked in the search while they were loading", async () => {
    const olive = app.api.join("Olive");
    app.api.mark(olive, "want", 3);
    const page = await app.open({ as: olive });
    await shows(page, "Movie 01");
    const release = app.api.hold("GET /marks");
    await go(page, "My movies");
    await type(page, SEARCH, "movie 12", "searchbox");
    await button(page, "Movie 12", "Want").click();
    await isPressed(page, "Movie 12", "Want");
    release();
    await emptySearch(page);
    await find(page, "list", "Want").wait();
    expect(await titles(page, "Want")).toEqual(["Movie 12", "Movie 03"]);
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

  it("E1: shows a mark once it is saved, also when that was tried from somewhere else", async () => {
    const { page, olive } = await listing();
    // This one fails here, and is tried again after the person has come back.
    app.api.break("PUT /marks", DOWN);
    await button(page, "Movie 04", "Seen").click();
    await reads(page, "could not be marked as Seen", '[role="alert"]');
    await go(page, "Swipe");
    await shows(page, "Movie 01");
    await go(page, "My movies");
    await reads(page, "Movie 04");
    app.api.mend();
    await press(page, "Try again");
    await page.waitForFunction(() => document.querySelectorAll('ul[aria-label="Want"] li').length === 2);
    expect(await chips(page)).toEqual(["Want2*", "Seen2", "Not interested0"]);
    // This one fails on Swipe, and is tried again while a search shows it.
    await go(page, "Swipe");
    app.api.break("PUT /marks", DOWN);
    await press(page, "Not interested");
    await reads(page, "could not be marked as Not interested", '[role="alert"]');
    await go(page, "My movies");
    await type(page, SEARCH, "movie 01", "searchbox");
    await reads(page, "Movie 01", 'ul[aria-label="Movies found"]');
    app.api.mend();
    await press(page, "Try again");
    await isPressed(page, "Movie 01", "Not interested");
    await emptySearch(page);
    await expect.poll(() => chips(page)).toEqual(["Want2*", "Seen2", "Not interested1"]);
    expect(app.api.marksOf(olive)).toEqual({ 1: "no", 3: "want", 4: "seen", 5: "want", 8: "seen" });
  });

  it("E1: say that they may be out of date when a mark was saved from somewhere else and they can't be read again", async () => {
    const { page } = await listing();
    await go(page, "Swipe");
    app.api.break("PUT /marks", DOWN);
    await press(page, "Not interested");
    await reads(page, "could not be marked as Not interested", '[role="alert"]');
    await go(page, "My movies");
    await reads(page, "Movie 04");
    app.api.mend();
    app.api.break("GET /marks", { status: 500, error: "server" });
    await press(page, "Try again");
    await reads(page, "This list may be out of date. Something went wrong at CineVenn.", '[role="alert"]');
    // The list can be long, so the page says that above it.
    expect(await page.$('[role="alert"] ~ ul[aria-label="Want"]')).not.toBeNull();
    expect(await chips(page)).toEqual(["Want3*", "Seen1", "Not interested0"]);
    // Every list may be.
    await list(page, "Seen");
    await reads(page, "Movie 08");
    await reads(page, "This list may be out of date.", '[role="alert"]');
    app.api.mend();
    await press(page, "Try again");
    await expect.poll(() => chips(page)).toEqual(["Want3", "Seen1*", "Not interested1"]);
    expect(await page.$('[role="alert"]')).toBeNull();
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

  it("E2: doesn't go on asking for details that don't come", async () => {
    const olive = app.api.join("Olive");
    app.api.mark(olive, "want", 3);
    app.api.unknown.add(3);
    const page = await app.open({ as: olive, hash: "#/movies", first: hurry });
    await reads(page, "Title unavailable");
    // Long enough for ten more requests.
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(app.api.requests.filter((request) => request === "GET /marks")).toHaveLength(2);
  });

  it("E2: has the title again as soon as the search finds one of these movies", async () => {
    const olive = app.api.join("Olive");
    app.api.mark(olive, "want", 3);
    app.api.unknown.add(3);
    const page = await app.open({ as: olive, hash: "#/movies" });
    await reads(page, "Title unavailable");
    await type(page, SEARCH, "movie 03", "searchbox");
    await reads(page, "1 movie found.");
    expect(await titles(page, "Movies found")).toEqual(["Movie 03"]);
    await emptySearch(page);
    await find(page, "list", "Want").wait();
    expect(await titles(page, "Want")).toEqual(["Movie 03"]);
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
    // It starts from the top again after another list.
    await list(page, "Seen");
    await list(page, "Want");
    await reads(page, "Show 10 more");
  });

  it("R16: keeps the focus near when a movie leaves the list", async () => {
    const { page } = await listing();
    await button(page, "Movie 05", "Seen").click();
    await page.waitForFunction(() => document.querySelectorAll('ul[aria-label="Want"] li').length === 2);
    expect(await page.evaluate(() => [document.activeElement?.textContent, document.activeElement?.closest("li")?.querySelector("h3")?.textContent])).toEqual(["Seen", "Movie 03"]);
  });
});

describe("what someone thought of a movie", () => {
  const opinion = (page: Page, title: string, name: string) => page.locator(`::-p-aria([name="What you thought of ${title}"][role="group"]) ::-p-aria([name="${name}"][role="button"])`);
  const has = (page: Page, title: string, name: string, state = "true") =>
    opinion(page, title, name)
      .filter((element, wanted) => element.getAttribute("aria-pressed") === wanted, state)
      .wait();

  it("R26: shows for each movie they have seen, and can be given, changed and taken back", async () => {
    const { page, olive } = await listing();
    app.api.mark(olive, "seen", 9);
    app.api.mark(olive, "liked", 8);
    // Nobody is asked about a movie that they only want to watch.
    expect(await count(page, "group", "What you thought of Movie 04")).toBe(0);
    await go(page, "Friends");
    await go(page, "My movies");
    await expect.poll(() => chips(page)).toContain("Seen2");
    await list(page, "Seen");
    await has(page, "Movie 08", "Liked it");
    await has(page, "Movie 09", "Liked it", "false");
    await opinion(page, "Movie 08", "Disliked it").click();
    await has(page, "Movie 08", "Disliked it");
    await has(page, "Movie 08", "Liked it", "false");
    expect(app.api.marksOf(olive)[8]).toBe("disliked");
    // It leaves the movie where it is in the list, as in the API.
    expect(await titles(page, "Seen")).toEqual(["Movie 09", "Movie 08"]);
    await opinion(page, "Movie 08", "Disliked it").click();
    await has(page, "Movie 08", "Disliked it", "false");
    expect(app.api.marksOf(olive)[8]).toBe("seen");
    expect(await chips(page)).toEqual(["Want3", "Seen2*", "Not interested0"]);
  });

  it("R26: goes when the movie gets another mark", async () => {
    const { page, olive } = await listing();
    await list(page, "Seen");
    await opinion(page, "Movie 08", "Neutral").click();
    await has(page, "Movie 08", "Neutral");
    await button(page, "Movie 08", "Want").click();
    await page.waitForFunction(() => document.querySelectorAll('ul[aria-label="Seen"] li').length === 0);
    await list(page, "Want");
    expect(await count(page, "group", "What you thought of Movie 08")).toBe(0);
    expect(app.api.marksOf(olive)[8]).toBe("want");
  });

  it("R26: can be given in the search", async () => {
    const { page, olive } = await listing();
    await type(page, SEARCH, "movie 12", "searchbox");
    await button(page, "Movie 12", "Seen").click();
    await opinion(page, "Movie 12", "Liked it").click();
    await has(page, "Movie 12", "Liked it");
    expect(app.api.marksOf(olive)[12]).toBe("liked");
  });

  it("E23: is as before when it can't be saved, and the page says so", async () => {
    const { page, olive } = await listing();
    await list(page, "Seen");
    app.api.break("PUT /marks", DOWN);
    await opinion(page, "Movie 08", "Liked it").click();
    await reads(page, "What you thought of “Movie 08” could not be saved.", '[role="alert"]');
    await has(page, "Movie 08", "Liked it", "false");
    await isPressed(page, "Movie 08", "Seen");
    app.api.mend();
    await press(page, "Try again");
    await has(page, "Movie 08", "Liked it");
    expect(app.api.marksOf(olive)[8]).toBe("liked");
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
    await emptySearch(page);
    await find(page, "list", "Want").wait();
    expect(await chips(page)).toEqual(["Want3*", "Seen2", "Not interested0"]);
  });

  it("R8: shows the mark that a result has already, also one from another device", async () => {
    const { page, olive } = await listing();
    await type(page, SEARCH, "movie 08", "searchbox");
    await isPressed(page, "Movie 08", "Seen");
    app.api.mark(olive, "no", 4);
    await type(page, SEARCH, "movie 04", "searchbox");
    await isPressed(page, "Movie 04", "Not interested");
    expect(await pressed(page, "Movie 04", "Want")).toBe("false");
  });

  it("R8: shows in parts what it finds for a few letters, and says how to find the rest", async () => {
    const { page } = await listing();
    const HINT = "Is your movie not here? Type more of its title.";
    await type(page, SEARCH, "movie", "searchbox");
    await reads(page, HINT);
    expect(await titles(page, "Movies found")).toHaveLength(30);
    await press(page, "Show 10 more");
    expect(await titles(page, "Movies found")).toHaveLength(40);
    expect(await page.evaluate(() => document.activeElement?.closest("li")?.querySelector("h3")?.textContent)).toBe("Movie 31");
    // A mark leaves all of them there.
    await button(page, "Movie 35", "Seen").click();
    await isPressed(page, "Movie 35", "Seen");
    expect(await titles(page, "Movies found")).toHaveLength(40);
    await type(page, SEARCH, "movie 2", "searchbox");
    await page.waitForFunction(() => document.querySelectorAll('ul[aria-label="Movies found"] li').length === 10);
    await lacks(page, HINT);
    await type(page, SEARCH, "movi", "searchbox");
    await reads(page, HINT);
    expect(await titles(page, "Movies found")).toHaveLength(30);
    expect(await count(page, "button", "Show 10 more")).toBe(1);
  });

  it("R16: keeps the focus in what it found when the lists come later", async () => {
    const olive = app.api.join("Olive");
    app.api.mark(olive, "want", 3);
    const page = await app.open({ as: olive });
    const release = app.api.hold("GET /marks");
    await go(page, "My movies");
    await type(page, SEARCH, "movie 1", "searchbox");
    await button(page, "Movie 12", "Seen").map((element) => (element as HTMLElement).focus()).wait();
    const lists = page.waitForResponse((response) => response.url().endsWith("/marks"));
    release();
    await (await lists).text();
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(await page.evaluate(() => [document.activeElement?.textContent, document.activeElement?.closest("li")?.querySelector("h3")?.textContent])).toEqual(["Seen", "Movie 12"]);
  });

  it("says when it finds nothing", async () => {
    const { page } = await listing();
    await type(page, SEARCH, "<b>nothing</b>", "searchbox");
    await reads(page, "No movie found for “<b>nothing</b>”.");
  });

  it.each(["answer", "error"])("shows only what was typed last when an earlier %s comes late", async (what) => {
    const { page } = await listing();
    const release = app.api.hold("GET /search");
    await type(page, SEARCH, "movie 08", "searchbox");
    await expect.poll(() => app.api.requests.at(-1)).toBe("GET /search?q=movie+08");
    // From here on the answers come at once.
    app.api.hold("GET /search")();
    await type(page, SEARCH, "movie 20", "searchbox");
    await reads(page, "Movie 20");
    if (what === "error") app.api.break("GET /search", NO_MOVIE_DATA);
    const late = page.waitForResponse((response) => response.url().endsWith("q=movie+08"));
    release();
    await (await late).text();
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(await titles(page, "Movies found")).toEqual(["Movie 20"]);
    expect(await page.$('[role="alert"]')).toBeNull();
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
