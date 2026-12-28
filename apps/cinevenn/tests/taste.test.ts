// The questions about someone's taste. Which movies the API asks about is tested in api/taste_test.go.
import type { Page } from "puppeteer-core";
import { describe, expect, it } from "vitest";
import { card, count, find, go, press, reads, shows, textOf, useBrowser } from "./browser";
import { DOWN, NO_MOVIE_DATA } from "./fake-api";

const app = useBrowser();
const GENRES = "Which genres do you like?";
const MOVIES = "Did you like these?";

/** Someone who has joined and was never asked. */
function newcomer() {
  const nora = app.api.join("Nora");
  nora.taste = null;
  return nora;
}
/** The title of the movie that is asked about. */
const asked = (page: Page) => page.$eval(".asked h3", (title) => title.textContent);
const asks = (page: Page, title: string) => page.waitForFunction((wanted) => document.querySelector(".asked h3")?.textContent === wanted, {}, title);
const pressed = (page: Page, name: string) => find(page, "button", name).map((button) => button.getAttribute("aria-pressed")).wait();
const focused = (page: Page) => page.evaluate(() => document.activeElement?.textContent);
const starters = () => app.api.requests.filter((request) => request.startsWith("GET /starters"));

describe("someone who was never asked", () => {
  it("R24: picks genres, says which movies they liked, and goes on to a deck made with that", async () => {
    const nora = newcomer();
    const page = await app.open({ as: nora });
    await reads(page, GENRES);
    expect(await page.evaluate(() => location.hash)).toBe("#/taste");
    expect(await count(page, "navigation", "CineVenn")).toBe(1);
    await press(page, "Comedy");
    await press(page, "Drama");
    await press(page, "Drama");
    expect([await pressed(page, "Comedy"), await pressed(page, "Drama")]).toEqual(["true", "false"]);
    await press(page, "Next");

    // The comedies come first.
    await asks(page, "Movie 02");
    await reads(page, "12 movies to go");
    await press(page, "Liked it");
    await asks(page, "Movie 04");
    await press(page, "Disliked it");
    await asks(page, "Movie 06");
    await press(page, "Haven't seen it");
    await asks(page, "Movie 08");
    await reads(page, "9 movies to go");
    await press(page, "That's enough");
    await reads(page, "Your movies are picked for you");
    expect(nora.taste).toEqual({ genres: [35] });
    await expect.poll(() => app.api.marksOf(nora)).toEqual({ 2: "liked", 4: "disliked" });

    const before = app.api.requests.length;
    await go(page, "Start swiping");
    await shows(page, "Movie 01");
    // The deck was asked for after everything was saved.
    expect(app.api.requests.slice(0, before + 1).findLastIndex((request) => request.startsWith("PUT"))).toBeLessThan(app.api.requests.findLastIndex((request) => request.startsWith("GET /deck")));
    await press(page, "Skip");
    await shows(page, "Movie 03");

    // Nobody is asked twice.
    const again = await app.openTab(page);
    await shows(again, "Movie 03");
    await again.close();
    await go(page, "My movies");
    await go(page, "Change your taste");
    await reads(page, GENRES);
    expect(await pressed(page, "Comedy")).toBe("true");
  });

  it("R24: can skip it all, and isn't asked again", async () => {
    const nora = newcomer();
    const page = await app.open({ as: nora });
    await press(page, "Skip");
    await shows(page, "Movie 01");
    expect(nora.taste).toEqual({ genres: [] });
    expect(app.api.marksOf(nora)).toEqual({});
    const again = await app.openTab(page);
    await shows(again, "Movie 01");
  });

  it("R24: can go anywhere else instead, and is asked again only at the plain address", async () => {
    const nora = newcomer();
    const page = await app.open({ as: nora });
    await reads(page, GENRES);
    await go(page, "Swipe");
    await shows(page, "Movie 01");
    expect(nora.taste).toBeNull();
    const direct = await app.openTab(page, "#/friends");
    await reads(direct, "Invite a friend");
    const plain = await app.openTab(page);
    await reads(plain, GENRES);
  });

  it("R24: keeps the genres they picked when they go on in another way", async () => {
    for (const leave of [(page: Page) => go(page, "Friends"), (page: Page) => press(page, "Skip")]) {
      const nora = newcomer();
      const page = await app.open({ as: nora });
      await press(page, "Western");
      expect(nora.taste).toBeNull();
      await leave(page);
      await expect.poll(() => nora.taste).toEqual({ genres: [37] });
      app.api.people.splice(0);
    }
  });

  it("R24: doesn't lose what they answered on another device when they skip it here", async () => {
    const nora = newcomer();
    const page = await app.open({ as: nora });
    await reads(page, GENRES);
    nora.taste = { genres: [18] };
    await press(page, "Skip");
    await shows(page, "Movie 01");
    expect(nora.taste).toEqual({ genres: [18] });
    expect(app.api.requests.filter((request) => request.startsWith("PUT"))).toEqual([]);
  });

  it("R24: gets to the deck also when skipping can't be saved", async () => {
    const page = await app.open({ as: newcomer() });
    await reads(page, GENRES);
    app.api.break("PUT /me");
    await press(page, "Skip");
    await shows(page, "Movie 01");
    expect(await count(page, "alert", "")).toBe(0);
  });
});

describe("the movies", () => {
  /** Someone who is asked about movies, without a genre. */
  async function rating() {
    const nora = newcomer();
    const page = await app.open({ as: nora, width: 375, height: 667 });
    await press(page, "Next");
    await reads(page, MOVIES);
    return { nora, page };
  }

  it("R24: can be gone back to, and then shows what was said and takes another answer", async () => {
    const { nora, page } = await rating();
    expect(await find(page, "button", "Back").map((button) => button.getAttribute("aria-disabled")).wait()).toBe("true");
    await press(page, "Liked it");
    await asks(page, "Movie 02");
    await press(page, "Back");
    await asks(page, "Movie 01");
    expect([await pressed(page, "Liked it"), await pressed(page, "Disliked it"), await pressed(page, "Haven't seen it")]).toEqual(["true", "false", "false"]);
    await press(page, "Haven't seen it");
    await expect.poll(() => app.api.marksOf(nora)).toEqual({});
    await asks(page, "Movie 02");
  });

  it("R24, R26: can be neither liked nor disliked, which is an answer like the others", async () => {
    const { nora, page } = await rating();
    await press(page, "Neutral");
    await asks(page, "Movie 02");
    await press(page, "Back");
    await asks(page, "Movie 01");
    expect([await pressed(page, "Neutral"), await pressed(page, "Haven't seen it")]).toEqual(["true", "false"]);
    await expect.poll(() => app.api.marksOf(nora)).toEqual({ 1: "neutral" });
    await press(page, "That's enough");
    // It says nothing that their movies could be picked by.
    await reads(page, "All set");
    // It counts as seen from now on, and My movies has the same answer.
    await go(page, "My movies");
    await page.locator(".chips ::-p-text(Seen)").click();
    await reads(page, "Movie 01");
    expect(await pressed(page, "Neutral")).toBe("true");
  });

  it("R24: come to an end, and there are others to go on with", async () => {
    const { nora, page } = await rating();
    for (let left = 12; left > 0; left -= 1) {
      await reads(page, left > 1 ? `${left} movies to go` : "The last one");
      await press(page, "Haven't seen it");
    }
    await reads(page, "All set");
    // Whoever can't see the page is told.
    expect(await focused(page)).toBe("All set");
    await press(page, "Rate more movies");
    await asks(page, "Movie 13");
    expect(await focused(page)).toBe(MOVIES);
    expect(starters().at(-1)).toContain("skip=1%2C2%2C3");
    expect(app.api.marksOf(nora)).toEqual({});
  });

  it("R24: are others when the questions are opened again, and an answer that marks nothing picks no movies", async () => {
    const { page } = await rating();
    await press(page, "Haven't seen it");
    await press(page, "That's enough");
    await reads(page, "All set");
    await go(page, "My movies");
    await go(page, "Change your taste");
    await press(page, "Next");
    await asks(page, "Movie 02");
  });

  it("R18, R24: fit a small phone with their answers, without scrolling", async () => {
    const { page } = await rating();
    const [answers, bar, poster] = (await Promise.all([".answers", ".bar", ".asked .poster-card"].map((part) => page.$eval(part, (element) => element.getBoundingClientRect().toJSON() as DOMRect)))) as [DOMRect, DOMRect, DOMRect];
    expect(answers.bottom).toBeLessThan(bar.top);
    expect(poster.height).toBeGreaterThan(130);
    expect(await page.evaluate(() => scrollY)).toBe(0);
  });

  it("R16: can be answered with the keyboard, which stays on the answers", async () => {
    const { nora, page } = await rating();
    await find(page, "button", "Liked it").map((button) => (button as HTMLElement).focus()).wait();
    await page.keyboard.press("Enter");
    await asks(page, "Movie 02");
    await page.keyboard.press("Enter");
    await asks(page, "Movie 03");
    await expect.poll(() => app.api.marksOf(nora)).toEqual({ 1: "liked", 2: "liked" });
  });

  it("E1: say which answer could not be saved, and save it on request", async () => {
    const { nora, page } = await rating();
    app.api.break("PUT /marks", DOWN);
    await press(page, "Liked it");
    await reads(page, "What you thought of “Movie 01” could not be saved.", '[role="alert"]');
    // The questions go on.
    expect(await asked(page)).toBe("Movie 02");
    app.api.mend();
    await press(page, "Try again");
    await expect.poll(() => app.api.marksOf(nora)).toEqual({ 1: "liked" });
  });

  it("E22: that can't be fetched are asked for again, and the deck is there meanwhile", async () => {
    const nora = newcomer();
    const page = await app.open({ as: nora });
    await press(page, "Drama");
    app.api.break("GET /starters", NO_MOVIE_DATA);
    await press(page, "Next");
    await reads(page, "Movie data is unavailable right now");
    // The genres are saved all the same.
    await expect.poll(() => nora.taste).toEqual({ genres: [18] });
    await find(page, "link", "Start swiping").wait();
    app.api.mend();
    await press(page, "Try again");
    await asks(page, "Movie 01");
  });
});

it("E22: genres that can't be fetched leave a way to the deck", async () => {
  app.api.break("GET /genres", NO_MOVIE_DATA);
  const page = await app.open({ as: newcomer() });
  await reads(page, "Movie data is unavailable right now");
  await find(page, "link", "Start swiping").wait();
  app.api.mend();
  await press(page, "Try again");
  await find(page, "button", "Western").wait();
  expect(await textOf(page)).toContain(GENRES);
});

it("R24: saves every change of the genres at once when somebody comes back for that, without going on", async () => {
  const olive = app.api.join("Olive");
  const page = await app.open({ as: olive, hash: "#/movies" });
  await go(page, "Change your taste");
  await find(page, "button", "Western").wait();
  const release = app.api.holdNext("PUT /me");
  for (const genre of ["Western", "Comedy", "Drama", "Western"]) await press(page, genre);
  release();
  await go(page, "Back to My movies");
  await expect.poll(() => olive.taste).toEqual({ genres: [35, 18] });
  // The taps while the first one was on its way took one more request together.
  expect(app.api.requests.filter((request) => request.startsWith("PUT /me"))).toHaveLength(2);
});

it("R24: shows the genres that were picked on another device since", async () => {
  const olive = app.api.join("Olive");
  const page = await app.open({ as: olive, hash: "#/movies" });
  await find(page, "link", "Change your taste").wait();
  olive.taste = { genres: [37] };
  await go(page, "Change your taste");
  await page.waitForFunction(() => document.querySelector('.chip[aria-pressed="true"]')?.textContent === "Western");
  await press(page, "Comedy");
  await expect.poll(() => olive.taste).toEqual({ genres: [37, 35] });
});

it("E1: says when a change of the genres can't be saved, and saves the last ones on request", async () => {
  const olive = app.api.join("Olive");
  const page = await app.open({ as: olive, hash: "#/taste" });
  await find(page, "button", "Western").wait();
  app.api.break("PUT /me");
  await press(page, "Western");
  await press(page, "Comedy");
  await reads(page, "The genres you like could not be saved.", '[role="alert"]');
  app.api.mend();
  await press(page, "Try again");
  await expect.poll(() => olive.taste).toEqual({ genres: [37, 35] });
  expect([await pressed(page, "Western"), await pressed(page, "Comedy")]).toEqual(["true", "true"]);
});

it("R24: makes another deck once somebody changes their taste later", async () => {
  const olive = app.api.join("Olive");
  const page = await app.open({ as: olive });
  await shows(page, "Movie 01");
  await go(page, "My movies");
  await go(page, "Change your taste");
  await press(page, "Western");
  await press(page, "Next");
  await reads(page, MOVIES);
  await press(page, "That's enough");
  await go(page, "Back to My movies");
  await reads(page, "Movies you want to watch are listed here");
  expect(olive.taste).toEqual({ genres: [37] });
  const decks = () => app.api.requests.filter((request) => request.startsWith("GET /deck")).length;
  const before = decks();
  await go(page, "Swipe");
  await page.waitForSelector("article");
  expect(decks()).toBe(before + 1);
  expect(await card(page)).toBe("Movie 01");
});
