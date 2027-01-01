// What needs Firestore and Google's sign-in as Firebase really does them, beyond what the acceptance
// tests check.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { Browser, Page } from "puppeteer-core";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { type Api, AUTH, clearEmulators, FIRESTORE, freePort, ids, joinAs, type Movie, OWNER, PROJECT, startApi } from "../acceptance/helpers";
import { ACTION, COMEDY, type FakeTmdb, MOVIE_COUNT, startTmdb } from "../acceptance/tmdb";
import { buildPage, find, launchChrome, press, reads, serve, shows, type } from "../browser";

const LIMIT = 10_000;
let tmdb: FakeTmdb;
let api: Api;
let server: Server;
let origin: string;
let browser: Browser;
let files: Map<string, Buffer>;
const current = () => api;
/** The numbers from `first` to `last`. */
const from = (first: number, last: number) => Array.from({ length: last - first + 1 }, (_, index) => first + index);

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

/** Puts marks straight into the database, because ten thousand requests would take too long. */
async function fill(id: string, count: number) {
  const time = { timestampValue: "2026-01-01T00:00:00Z" };
  const marks = Object.fromEntries(Array.from({ length: count }, (_, index) => [String(1_000 + index), time]));
  const response = await fetch(`${FIRESTORE}/v1/projects/${PROJECT}/databases/(default)/documents/marks/${id}`, {
    method: "PATCH",
    headers: { authorization: "Bearer owner", "content-type": "application/json" },
    body: JSON.stringify({ fields: { no: { mapValue: { fields: marks } } } }),
  });
  if (!response.ok) throw new Error(await response.text());
}

it("R4: keeps up to 10,000 marks per person, and says so when there is no room for another", async () => {
  const olive = await joinAs(current, OWNER, "Olive");
  await fill(olive.id, LIMIT - 1);
  await olive.mark("want", 1);
  expect(await olive.request("PUT", "/marks/2", { mark: "want" })).toMatchObject({ status: 409, body: { error: "marks-full" } });
  // A mark that is there already can still change, and one that goes makes room.
  await olive.mark("seen", 1);
  await olive.ok("DELETE", "/marks/1000");
  await olive.mark("want", 2);
  const ben = await joinAs(current, "ben@example.com", "Ben", olive);
  await ben.mark("want", 2);
  expect((await olive.matches(ben)).matches.map(({ id }) => id)).toEqual([2]);
});

it("counts what a request reads, so that a long list slows down only whoever asked for it", async () => {
  const olive = await joinAs(current, OWNER, "Olive");
  const ben = await joinAs(current, "ben@example.com", "Ben", olive);
  await fill(olive.id, LIMIT);
  const lists = await olive.request("GET", "/marks");
  expect(lists.status).toBe(200);
  expect((lists.body as unknown as { no: unknown[] }).no).toHaveLength(LIMIT);
  // Nothing is known about most of these movies, so they are looked for again, which takes more than is left.
  await olive.ok("GET", "/marks");
  expect(await olive.request("GET", "/marks")).toMatchObject({ status: 429, body: { error: "slow-down" } });
  await ben.ok("GET", "/marks");
});

it("R4, R6: answers with the mark that a new one replaces, which Undo brings back", async () => {
  const olive = await joinAs(current, OWNER, "Olive");
  const replaced = async (mark: string) => (await olive.ok<{ before: string | null }>("PUT", "/marks/1", { mark })).before;
  expect(await replaced("want")).toBeNull();
  expect(await replaced("seen")).toBe("want");
  expect(await replaced("seen")).toBe("seen");
  await olive.ok("DELETE", "/marks/1");
  expect(await replaced("no")).toBeNull();
});

it("R9, E4: connects nobody through a link that was replaced", async () => {
  const olive = await joinAs(current, OWNER, "Olive");
  const ben = await joinAs(current, "ben@example.com", "Ben", olive);
  const cleo = await joinAs(current, "cleo@example.com", "Cleo", ben);
  await olive.ok("POST", "/me/invite");
  expect(await cleo.request("POST", `/invites/${olive.me.invite}/accept`)).toMatchObject({ status: 404, body: { error: "invite-invalid" } });
  expect((await cleo.ok<{ friends: { id: string }[] }>("GET", "/me")).friends.map(({ id }) => id)).toEqual([ben.id]);
});

it("R8: finds more movies than TMDB puts on one page", async () => {
  const olive = await joinAs(current, OWNER, "Olive");
  await olive.mark("want", 45);
  const { movies } = await olive.ok<{ movies: (Movie & { mark: string | null })[] }>("GET", "/search?q=movie");
  expect(ids(movies)).toEqual(from(1, MOVIE_COUNT));
  expect(movies.filter(({ mark }) => mark).map(({ id, mark }) => [id, mark])).toEqual([[45, "want"]]);
});

it("E2: deals what there is when TMDB fails to send a part of its list, and doesn't take that for the end", async () => {
  let broken = true;
  // Movies whose ratings lie far apart, so that the order of the deck is plain.
  tmdb.catalog = from(1, MOVIE_COUNT).map((id) => ({
    id, title: `Movie ${id}`, release_date: "2010-01-01", genre: id % 2 ? COMEDY : ACTION, overview: "A story.", poster_path: null, vote_average: 4 + id / 10, popularity: 1000 - id,
  }));
  const front = createServer(async ({ url = "", headers: { authorization = "" } }, response) => {
    if (broken && url.includes("page=2")) return void response.writeHead(500).end();
    const answer = await fetch(new URL(url, tmdb.url), { headers: { authorization } });
    response.writeHead(answer.status).end(await answer.text());
  });
  await new Promise<void>((resolve) => front.listen(0, "127.0.0.1", resolve));
  // One that has just started remembers no list.
  const fresh = await startApi(`http://127.0.0.1:${(front.address() as AddressInfo).port}/3`, origin);
  try {
    const olive = await joinAs(() => fresh, OWNER, "Olive");
    await olive.mark("seen", ...from(1, 20));
    // These movies are rated better the higher their number is, and the best rated one comes first.
    expect(ids(await olive.deck())).toEqual(from(41, MOVIE_COUNT).reverse());
    const rest = `?skip=${from(41, MOVIE_COUNT).join(",")}`;
    expect(await olive.request("GET", `/deck${rest}`)).toMatchObject({ status: 503, body: { error: "movie-data" } });
    broken = false;
    expect(ids(await olive.deck(rest))).toEqual(from(21, 40).reverse());
  } finally {
    tmdb.catalog = undefined;
    await fresh.stop();
    front.closeAllConnections();
    front.close();
  }
});

it("E9: notices a sign-in that Google no longer accepts, and goes on once the person has signed in again", async () => {
  const olive = await joinAs(current, OWNER, "Olive");
  const page: Page = await (await browser.createBrowserContext()).newPage();
  page.setDefaultTimeout(10_000);
  // The page's own clock, to let the token run out after its hour.
  await page.evaluateOnNewDocument(() => {
    const { now } = Date;
    let later = 0;
    Date.now = () => now.call(Date) + later;
    Object.assign(window, { wait: (hours: number) => (later = hours * 3_600_000) });
  });
  await page.goto(`${origin}/cinevenn/#/swipe`);
  await type(page, "Test account email", OWNER);
  await press(page, "Sign in");
  await shows(page, "Movie 01");
  // The other apps on the same address have a storage of their own only by the names of the keys.
  const keys = await page.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage)]);
  expect(keys).toContain("cinevenn-signed-in");
  expect(keys.filter((key) => !key.startsWith("cinevenn-") && key !== "shared-theme")).toEqual([]);
  // Every sign-in of this account ends now, as when its password changes.
  const ended = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:update`, {
    method: "POST",
    headers: { authorization: "Bearer owner", "content-type": "application/json" },
    body: JSON.stringify({ localId: olive.id, disableUser: true }),
  });
  expect(ended.status).toBe(200);
  await page.evaluate(() => (window as unknown as { wait: (hours: number) => void }).wait(2));
  await press(page, "Want to watch");
  await reads(page, "Sign in again");

  await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:update`, {
    method: "POST",
    headers: { authorization: "Bearer owner", "content-type": "application/json" },
    body: JSON.stringify({ localId: olive.id, disableUser: false }),
  });
  await page.evaluate(() => (window as unknown as { wait: (hours: number) => void }).wait(0));
  await type(page, "Test account email", OWNER);
  await press(page, "Sign in");
  await shows(page, "Movie 02");
  await find(page, "link", "Swipe").wait();
  await expect.poll(async () => (await olive.marks()).want.map(({ id }) => id)).toEqual([1]);
});
