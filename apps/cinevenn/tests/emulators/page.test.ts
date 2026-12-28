// The way from signing up alone to a party and a friend, on the page together with the real API.
import type { Server } from "node:http";
import type { Browser, Page } from "puppeteer-core";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { type Api, AUTH, clearEmulators, freePort, startApi } from "../acceptance/helpers";
import { type FakeTmdb, startTmdb } from "../acceptance/tmdb";
import { buildPage, card, find, go, launchChrome, press, reads, serve, shows, titles, type } from "../browser";

let tmdb: FakeTmdb;
let api: Api;
let server: Server;
let origin: string;
let browser: Browser;
let files: Map<string, Buffer>;

beforeAll(async () => {
  const port = await freePort();
  [{ server, origin }, tmdb] = await Promise.all([serve(() => files), startTmdb()]);
  const define = { "import.meta.env.VITE_API_URL": JSON.stringify(`http://127.0.0.1:${port}`), "import.meta.env.VITE_AUTH_EMULATOR_URL": JSON.stringify(AUTH) };
  [files, browser, api] = await Promise.all([buildPage({ mode: "emulators", define }), launchChrome(), startApi(tmdb.url, origin, port)]);
});
afterAll(async () => {
  await browser?.close();
  await api?.stop();
  await tmdb?.close();
  server?.close();
});
beforeEach(clearEmulators);

/** Somebody new on a phone of their own. */
async function join(email: string, name: string, address = `${origin}/cinevenn/`): Promise<Page> {
  const page = await (await browser.createBrowserContext()).newPage();
  page.setDefaultTimeout(10_000);
  await page.setViewport({ width: 390, height: 844 });
  await page.goto(address);
  await type(page, "Test account email", email);
  await press(page, "Sign in");
  await type(page, "Your name", name);
  await press(page, "Join CineVenn");
  await reads(page, "Which genres do you like?");
  return page;
}

it("R2, R24 to R30: takes someone from signing up alone to a match in a party, and to a friend", async () => {
  const olive = await join("olive@example.com", "Olive");
  await press(olive, "Comedy");
  await press(olive, "Next");
  await reads(olive, "12 movies to go");
  const liked = await olive.$eval(".asked h3", (title) => title.textContent);
  await press(olive, "Liked it");
  await reads(olive, "11 movies to go");
  await press(olive, "That's enough");
  await go(olive, "Start swiping");
  // The first card is a comedy, because Olive likes those, and it isn't the one from before.
  await reads(olive, "Comedy", "article");
  const first = await card(olive);
  expect(first).not.toBe(liked);
  await press(olive, "Seen");
  await reads(olive, "How was it?");
  expect(await card(olive)).toBe(first);
  await press(olive, "Neutral");
  await olive.waitForFunction((first) => document.querySelector("article h2")?.textContent !== first, {}, first);
  await reads(olive, "Comedy", "article");
  const wanted = await card(olive);
  await press(olive, "Want to watch");
  await go(olive, "My movies");
  await olive.locator(".chips ::-p-text(Seen)").click();
  await reads(olive, "Liked it");
  expect(await titles(olive, "Seen")).toEqual([first, liked]);
  // It is all there after a reload.
  await olive.reload();
  await olive.locator(".chips ::-p-text(Seen)").click();
  await olive.waitForFunction(() => document.querySelectorAll('.opinion[aria-pressed="true"]').length === 2);

  await go(olive, "Match");
  await press(olive, "Start a party");
  await reads(olive, "Nobody else is here yet.");
  const link = await find(olive, "textbox", "Link to this party").map((field) => (field as HTMLInputElement).value).wait();

  const ben = await join("ben@example.com", "Ben", link);
  await press(ben, "Skip");
  await reads(ben, "Olive started it.");
  // Olive sees that Ben has come without doing anything.
  await reads(olive, "Party with Ben");
  await go(ben, "Swipe together");
  await reads(ben, "Party with Olive\n0 matches");
  // What Olive wants comes first.
  await shows(ben, wanted ?? "");
  await press(ben, "Want to watch");
  for (const [page, other] of [[ben, "Olive"], [olive, "Ben"]] as const) {
    await reads(page, "It's a match!");
    await reads(page, `You and ${other} both want to watch ${wanted}.`);
  }
  await press(ben, "See all matches");
  for (const page of [ben, olive]) {
    await find(page, "region", "Matches").wait();
    expect(await titles(page, "Matches")).toEqual([wanted]);
  }

  // The party has made them no friends, but they can become that in it. Olive's username is from her name.
  await go(olive, "Friends");
  await reads(olive, "Friends can add you as @olive.");
  await reads(olive, "No friends yet.");
  await press(ben, "Add Olive");
  await reads(ben, "You asked them to be friends");
  await olive.reload();
  await go(olive, "Friends 1 request");
  await press(olive, "Accept");
  await reads(olive, "You and Ben are friends now.");

  await go(olive, "Match");
  await olive.locator('a[href^="#/party/"]').click();
  await press(olive, "End party");
  await olive.locator('dialog ::-p-aria([name="End party"][role="button"])').click();
  await reads(olive, "Who is watching with you?");
  // Ben hears of that without doing anything, and they stay friends with the same match.
  await reads(ben, "This party is over");
  await find(olive, "checkbox", "Ben").click();
  await find(olive, "region", "Matches").wait();
  expect(await titles(olive, "Matches")).toEqual([wanted]);
});
