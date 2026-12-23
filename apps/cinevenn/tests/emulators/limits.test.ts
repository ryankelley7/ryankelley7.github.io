// What needs Firestore and Google's sign-in as Firebase really does them, beyond what the acceptance
// tests check.
import type { Server } from "node:http";
import type { Browser, Page } from "puppeteer-core";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { type Api, AUTH, clearEmulators, FIRESTORE, freePort, joinAs, OWNER, PROJECT, startApi } from "../acceptance/helpers";
import { type FakeTmdb, startTmdb } from "../acceptance/tmdb";
import { buildPage, find, launchChrome, press, reads, serve, shows, type } from "../browser";

const LIMIT = 10_000;
let tmdb: FakeTmdb;
let api: Api;
let server: Server;
let origin: string;
let browser: Browser;
let files: Map<string, Buffer>;
const current = () => api;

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
  await page.goto(`${origin}/cinevenn/`);
  await type(page, "Test account email", OWNER);
  await press(page, "Sign in");
  await shows(page, "Movie 01");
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
