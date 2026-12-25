import type { Page } from "puppeteer-core";
import { describe, expect, it } from "vitest";
import { count, find, go, lacks, press, reads, shows, textOf, titles, useBrowser } from "./browser";
import { DOWN, NO_MOVIE_DATA } from "./fake-api";

const app = useBrowser();
const pick = (page: Page, name: string) => find(page, "checkbox", name).click();
const section = (page: Page, name: string) => textOf(page, `section[aria-label="${name}"]`);
const rows = (page: Page, name: string) => page.$$eval(`section[aria-label="${name}"] li`, (all) => all.map((row) => (row as HTMLElement).innerText.replaceAll("\n", " ")));

/** Three people. Olive and Ben both want 5, 9 and 7. */
function three() {
  const olive = app.api.join("Olive");
  const ben = app.api.join("Ben", olive);
  const cleo = app.api.join("Cleo", olive);
  app.api.mark(olive, "want", 5, 9, 7, 11, 12);
  app.api.mark(ben, "want", 5, 9, 7, 13, 14);
  app.api.mark(ben, "no", 12);
  app.api.mark(cleo, "want", 9, 13);
  app.api.mark(cleo, "seen", 5);
  return { olive, ben, cleo };
}

describe("the matches", () => {
  it("R13, R14, R15: change with who is picked, best first, and say who wants what is almost one", async () => {
    const page = await app.open({ as: three().olive, hash: "#/match" });
    await reads(page, "Pick at least one friend");
    await pick(page, "Ben");
    await find(page, "region", "Matches").wait();
    expect(await titles(page, "Matches")).toEqual(["Movie 09", "Movie 07", "Movie 05"]);
    // Movie 12 is one that Ben turned down. It is missing, and nothing says so.
    expect(await titles(page, "Almost")).toEqual(["Movie 14", "Movie 13", "Movie 11"]);
    expect((await rows(page, "Almost")).map((row) => row.split("Wanted by ")[1])).toEqual(["Ben", "Ben", "you"]);
    await pick(page, "Cleo");
    await page.waitForFunction(() => document.querySelectorAll('ul[aria-label="Matches"] li').length === 1);
    expect(await titles(page, "Matches")).toEqual(["Movie 09"]);
    expect(await titles(page, "Almost")).toEqual(["Movie 13", "Movie 07", "Movie 14", "Movie 11"]);
    expect((await rows(page, "Almost"))[1]).toContain("Wanted by you and Ben");
    await pick(page, "Ben");
    await pick(page, "Cleo");
    await reads(page, "Pick at least one friend");
    expect(await count(page, "region", "Matches")).toBe(0);
  });

  it("R13: have a mark that was still on its way when the page opened", async () => {
    const olive = app.api.join("Olive");
    app.api.mark(app.api.join("Ben", olive), "want", 1);
    const page = await app.open({ as: olive });
    await shows(page, "Movie 01");
    const release = app.api.hold("PUT /marks");
    await press(page, "Want to watch");
    await go(page, "Match");
    await pick(page, "Ben");
    await reads(page, "Loading");
    release();
    await find(page, "region", "Matches").wait();
    expect(await titles(page, "Matches")).toEqual(["Movie 01"]);
  });

  it("E1: have a mark that could not be saved as soon as it is", async () => {
    const olive = app.api.join("Olive");
    app.api.mark(app.api.join("Ben", olive), "want", 1);
    const page = await app.open({ as: olive });
    await shows(page, "Movie 01");
    app.api.break("PUT /marks", DOWN);
    await press(page, "Want to watch");
    await reads(page, "could not be marked", '[role="alert"]');
    await go(page, "Match");
    await pick(page, "Ben");
    await reads(page, "There is no movie yet that all of you want to watch.");
    // What is there stays while it fails again.
    app.api.break("GET /matches", DOWN);
    await press(page, "Try again");
    await reads(page, "could not be marked", '[role="alert"]');
    expect(await titles(page, "Almost")).toEqual(["Movie 01"]);
    app.api.mend();
    await press(page, "Try again");
    await lacks(page, "There is no movie yet");
    await find(page, "region", "Matches").wait();
    expect(await titles(page, "Matches")).toEqual(["Movie 01"]);
  });

  it("keep the friends that were picked while the person looks at another page", async () => {
    const page = await app.open({ as: three().olive, hash: "#/match" });
    await pick(page, "Ben");
    await find(page, "region", "Matches").wait();
    await go(page, "Swipe");
    await shows(page, "Movie 13");
    await go(page, "Match");
    await find(page, "region", "Matches").wait();
    expect(await find(page, "checkbox", "Ben").map((box) => (box as HTMLInputElement).checked).wait()).toBe(true);
    // Once for each visit, because nobody has joined or gone.
    await page.waitForNetworkIdle({ idleTime: 100 });
    expect(app.api.requests.filter((request) => request.startsWith("GET /matches"))).toHaveLength(2);
  });

  it("show only the last choice when an earlier answer comes late", async () => {
    const page = await app.open({ as: three().olive, hash: "#/match" });
    const release = app.api.hold("GET /matches");
    await pick(page, "Ben");
    await reads(page, "Loading");
    await pick(page, "Cleo");
    await pick(page, "Ben");
    release();
    await find(page, "region", "Matches").wait();
    expect(await titles(page, "Matches")).toEqual(["Movie 09"]);
  });

  it("E3: say when they can't be loaded, and try again on request", async () => {
    const page = await app.open({ as: three().olive, hash: "#/match" });
    app.api.break("GET /matches", { status: 500, error: "internal" });
    await pick(page, "Ben");
    await page.waitForSelector('[role="alert"]');
    app.api.mend();
    await press(page, "Try again");
    await find(page, "region", "Matches").wait();
  });

  it("E8: leave out a friend who has removed the person meanwhile", async () => {
    const { olive, ben } = three();
    const page = await app.open({ as: olive, hash: "#/match" });
    await pick(page, "Cleo");
    await find(page, "region", "Matches").wait();
    olive.friends.delete("ben");
    ben.friends.clear();
    await pick(page, "Ben");
    await page.waitForFunction(() => document.querySelectorAll('input[type="checkbox"]').length === 1);
    await find(page, "region", "Matches").wait();
    expect(await find(page, "checkbox", "Cleo").map((box) => (box as HTMLInputElement).checked).wait()).toBe(true);
    expect(await titles(page, "Matches")).toEqual(["Movie 09"]);
  });
});

describe("with nothing to show", () => {
  it("E6: explains that it needs a friend, and has the invite link", async () => {
    const olive = app.api.join("Olive");
    const page = await app.open({ as: olive, hash: "#/match" });
    await reads(page, "you need a friend on CineVenn");
    expect(await find(page, "textbox", "Your invite link").map((field) => (field as HTMLInputElement).value).wait()).toContain(olive.invite);
    // A friend who joins meanwhile is there the next time.
    app.api.join("Ben", olive);
    await go(page, "Swipe");
    await go(page, "Match");
    await find(page, "checkbox", "Ben").wait();
    await lacks(page, "you need a friend");
  });

  it("E6: says that there is no match, and shows what is almost one", async () => {
    const olive = app.api.join("Olive");
    app.api.mark(app.api.join("Ben", olive), "want", 6);
    const page = await app.open({ as: olive, hash: "#/match" });
    await pick(page, "Ben");
    await reads(page, "There is no movie yet that all of you want to watch.");
    expect(await titles(page, "Almost")).toEqual(["Movie 06"]);
  });

  it("E6: suggests swiping when nothing comes close either", async () => {
    const olive = app.api.join("Olive");
    app.api.join("Ben", olive);
    const page = await app.open({ as: olive, hash: "#/match" });
    await pick(page, "Ben");
    await reads(page, "There is no match yet. Mark more movies on Swipe");
    await page.locator('section[aria-label="Matches"] a').click();
    await shows(page, "Movie 01");
  });
});

describe("where to watch a match", () => {
  const LINK = "https://www.themoviedb.org/movie/9/watch?locale=US";

  it("R20: comes after the matches, with TMDB's page and JustWatch's credit", async () => {
    const { olive } = three();
    app.api.places.set(9, { stream: ["Kino Plus", "Streamly"], rent: ["Corner Video"], link: LINK });
    const release = app.api.hold("GET /movies");
    const page = await app.open({ as: olive, hash: "#/match" });
    await pick(page, "Ben");
    await find(page, "region", "Matches").wait();
    expect(await titles(page, "Matches")).toHaveLength(3);
    expect(await section(page, "Matches")).toContain("Looking up where to watch it");
    release();
    await reads(page, "Stream: Kino Plus, Streamly");
    const [first, second] = await rows(page, "Matches");
    expect(first).toContain("Rent or buy: Corner Video");
    expect(second).toContain("This movie isn't on a streaming service in the US right now.");
    expect(await page.$$eval('section[aria-label="Matches"] a', (all) => all.map(({ href, rel }) => [href, rel]))).toEqual([[LINK, "noopener"]]);
    expect(await textOf(page)).toContain("comes from JustWatch");
  });

  it("E12: is unavailable on its own, without an alert", async () => {
    const { olive } = three();
    app.api.break("GET /movies/7", NO_MOVIE_DATA);
    const page = await app.open({ as: olive, hash: "#/match" });
    await pick(page, "Ben");
    await reads(page, "Where to watch it is unavailable right now.");
    await page.waitForFunction(() => !document.body.innerText.includes("Looking up"));
    expect((await rows(page, "Matches")).map((row) => row.includes("unavailable"))).toEqual([false, true, false]);
    expect(await page.$('[role="alert"]')).toBeNull();
  });

  it("is asked for a few movies at a time, and once per movie", async () => {
    const olive = app.api.join("Olive");
    const ben = app.api.join("Ben", olive);
    const wanted = app.api.movies.slice(0, 12).map(({ id }) => id);
    for (const person of [olive, ben]) app.api.mark(person, "want", ...wanted);
    const page = await app.open({ as: olive, hash: "#/match" });
    const asked = () => app.api.requests.filter((request) => request.startsWith("GET /movies"));
    const release = app.api.hold("GET /movies");
    await pick(page, "Ben");
    await page.waitForFunction(() => document.querySelectorAll('ul[aria-label="Matches"] li').length === 12);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(asked()).toHaveLength(4);
    release();
    await page.waitForFunction(() => !document.body.innerText.includes("Looking up"));
    expect(new Set(asked()).size).toBe(12);
    await pick(page, "Ben");
    await pick(page, "Ben");
    await page.waitForFunction(() => document.querySelectorAll('ul[aria-label="Matches"] li').length === 12 && !document.body.innerText.includes("Looking up"));
    expect(asked()).toHaveLength(12);
  });

  it("E3: doesn't hold the page up when the API stops answering", async () => {
    app.api.break("GET /movies", DOWN);
    const page = await app.open({ as: three().olive, hash: "#/match" });
    await pick(page, "Ben");
    await reads(page, "Looking up where to watch it");
    await pick(page, "Cleo");
    await page.waitForFunction(() => document.querySelectorAll('ul[aria-label="Matches"] li').length === 1);
  });
});
