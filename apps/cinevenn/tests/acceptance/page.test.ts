// What SPEC.md asks of the page, checked in Chrome against the real API. The names start with the
// cases they check.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import puppeteer, { type Browser, type ElementHandle, type Page } from "puppeteer-core";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { type Api, APP, AUTH, clearEmulators, freePort, ids, joinAs, OWNER, type Person, startApi } from "./helpers";
import { COLON, type FakeTmdb, HTML_TITLE, OBSCURE, startTmdb, TWIN_2005, WATCH_LINK } from "./tmdb";

const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
let tmdb: FakeTmdb;
let api: Api;
let apiPort: number;
let site: Server;
let origin: string;
let browser: Browser;
const current = () => api;

function build(folder: string, mode: string) {
  const env: NodeJS.ProcessEnv = { ...process.env, VITE_API_URL: `http://127.0.0.1:${apiPort}`, VITE_AUTH_EMULATOR_URL: AUTH };
  // Vitest sets NODE_ENV to "test", which Vite would take over.
  delete env.NODE_ENV;
  execFileSync("npm", ["run", "build", "--", "--mode", mode, "--outDir", folder, "--emptyOutDir"], { cwd: APP, env, stdio: "pipe" });
}

beforeAll(async () => {
  tmdb = await startTmdb();
  apiPort = await freePort();
  const folder = mkdtempSync(join(tmpdir(), "cinevenn-page-"));
  build(folder, "emulators");
  site = createServer((request, response) => {
    const path = new URL(request.url ?? "/", "http://site").pathname;
    const file = join(folder, path.replace(/^\/cinevenn\//, "") || "index.html");
    if (!path.startsWith("/cinevenn/") || !existsSync(file) || statSync(file).isDirectory()) return void response.writeHead(404).end();
    response.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
  });
  await new Promise<void>((resolve) => site.listen(0, "127.0.0.1", resolve));
  const address = site.address();
  if (address === null || typeof address === "string") throw new Error("The test site has no port.");
  origin = `http://127.0.0.1:${address.port}`;
  const executablePath = process.env.CHROME_PATH;
  // Chrome finds no address but this computer's, so no test can reach a live service.
  const args = ["--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1"];
  if (process.env.CI || process.getuid?.() === 0) args.push("--no-sandbox");
  browser = await puppeteer.launch({ ...(executablePath ? { executablePath } : { channel: "chrome" }), args });
});
afterAll(async () => {
  await browser?.close();
  site?.close();
  await tmdb?.close();
});
beforeEach(async () => {
  tmdb.down = false;
  await clearEmulators();
  api = await startApi(tmdb.url, origin, apiPort);
});
afterEach(async () => {
  for (const context of browser.browserContexts()) if (context !== browser.defaultBrowserContext()) await context.close();
  await api.stop();
});

/** A window of its own, as on another person's phone. */
async function open(hash = "", width = 390): Promise<Page> {
  const page = await (await browser.createBrowserContext()).newPage();
  page.setDefaultTimeout(10_000);
  await page.setViewport({ width, height: 844 });
  await page.goto(`${origin}/cinevenn/${hash}`);
  return page;
}

const find = (page: Page, role: string, name: string) => page.locator(`::-p-aria([name="${name}"][role="${role}"])`);
const press = (page: Page, name: string) => find(page, "button", name).click();
const go = (page: Page, name: string) => find(page, "link", name).click();
/** Waits for this text to show. Letter case does not count, because a stylesheet can change it. */
const reads = (page: Page, text: string, selector = "body") =>
  page.waitForFunction((wanted, where) => [...document.querySelectorAll<HTMLElement>(where)].some((element) => element.innerText.toLowerCase().includes(wanted)), {}, text.toLowerCase(), selector);
const shows = (page: Page, title: string) =>
  page.waitForFunction((wanted) => [...document.querySelectorAll("article")].some((card) => [...card.querySelectorAll("h1,h2,h3")].some((heading) => heading.textContent?.trim() === wanted)), {}, title);

async function signIn(page: Page, email: string) {
  await find(page, "textbox", "Test account email").fill(email);
  await press(page, "Sign in");
}
async function openAs(person: Person, email: string, hash = "", width?: number) {
  const page = await open(hash, width);
  await signIn(page, email);
  await find(page, "link", "Swipe").wait();
  expect(person.id).toBeTruthy();
  return page;
}
const joinOwner = () => joinAs(current, OWNER, "Olive");
const marked = async (person: Person) => {
  const { want, seen, no } = await person.marks();
  return { want: ids(want), seen: ids(seen), no: ids(no) };
};

it("R1: shows someone signed out what CineVenn does, without asking for any data", async () => {
  const page = await (await browser.createBrowserContext()).newPage();
  const asked: string[] = [];
  page.on("request", (request) => asked.push(request.url()));
  await page.setViewport({ width: 390, height: 844 });
  await page.goto(`${origin}/cinevenn/`);
  const button = await find(page, "button", "Sign in").setTimeout(10_000).waitHandle();
  const box = await button.boundingBox();
  expect(box && box.y + box.height).toBeLessThanOrEqual(844);
  await find(page, "region", "Example").setTimeout(10_000).wait();
  await find(page, "region", "How it works").setTimeout(10_000).wait();
  for (const step of ["Mark movies", "Connect with friends", "Find a match"]) await find(page, "heading", step).setTimeout(10_000).wait();
  await reads(page, "invit");
  expect(await page.$$("article")).toEqual([]);
  expect(asked.filter((url) => !url.startsWith(`${origin}/`) && !url.startsWith("data:"))).toEqual([]);
  await page.setViewport({ width: 320, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

it("R1: tells someone who opened an invite link that a friend invited them", async () => {
  const page = await open("#/invite/some-code-some-code");
  await find(page, "button", "Sign in").wait();
  await reads(page, "friend invited you");
});

it("R2: lets someone without an invite join and swipe", async () => {
  const page = await open();
  await signIn(page, "stranger@example.com");
  await find(page, "textbox", "Your name").fill("Stranger");
  expect(await page.$$("article")).toEqual([]);
  await press(page, "Join CineVenn");
  await go(page, "Swipe");
  await shows(page, "Movie 01");
});

it("R3, R5, R9, R10, R13, E5: takes two people from an invite link to a match", async () => {
  const olive = await open();
  await signIn(olive, OWNER);
  const name = find(olive, "textbox", "Your name");
  expect(await name.map((input) => (input as HTMLInputElement).value).wait()).toBe("owner");
  await name.fill("Olive");
  await press(olive, "Join CineVenn");
  await go(olive, "Swipe");
  await shows(olive, "Movie 01");
  await press(olive, "Not interested");
  await shows(olive, "Movie 02");
  await press(olive, "Want to watch");
  await shows(olive, "Movie 03");
  await go(olive, "Friends");
  const link = await find(olive, "textbox", "Your invite link").map((input) => (input as HTMLInputElement).value).wait();
  expect(link).toMatch(new RegExp(`^${origin}/cinevenn/#/invite/[\\w-]+$`));

  // Ben opens the link signed out, and is asked about Olive after signing in.
  const ben = await open(new URL(link).hash);
  await signIn(ben, "ben@example.com");
  await reads(ben, "Olive");
  await find(ben, "textbox", "Your name").fill("Ben");
  await press(ben, "Join CineVenn");
  await go(ben, "Swipe");
  await shows(ben, "Movie 02");
  await press(ben, "Want to watch");
  await shows(ben, "Movie 01");
  await go(ben, "Match");
  await find(ben, "checkbox", "Olive").click();
  await reads(ben, "Movie 02", 'section, [role="region"]');
  await find(ben, "region", "Matches").wait();
  await find(ben, "region", "Almost").wait();
});

it("R5: marks with the arrow keys and by dragging the card", async () => {
  const owner = await joinOwner();
  const page = await openAs(owner, OWNER, "#/swipe");
  for (const [key, next] of [["ArrowRight", "Movie 02"], ["ArrowLeft", "Movie 03"], ["ArrowUp", "Movie 04"]] as const) {
    await page.keyboard.press(key);
    await shows(page, next);
  }
  for (const [x, y, next] of [[250, 0, "Movie 05"], [-250, 0, "Movie 06"], [0, -300, "Movie 07"]] as const) {
    const box = await (await page.waitForSelector("article"))?.boundingBox();
    if (!box) throw new Error("There is no card to drag.");
    const from = { x: box.x + box.width / 2, y: box.y + Math.min(box.height / 2, 320) };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + x, from.y + y, { steps: 10 });
    await page.mouse.up();
    await shows(page, next);
  }
  await expect.poll(() => marked(owner)).toEqual({ want: [4, 1], no: [5, 2], seen: [6, 3] });
});

it("R18: fits a small phone, and takes swipes by touch without scrolling", async () => {
  const owner = await joinOwner();
  const page = await (await browser.createBrowserContext()).newPage();
  page.setDefaultTimeout(10_000);
  await page.setViewport({ width: 375, height: 667, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await page.goto(`${origin}/cinevenn/#/swipe`);
  const size = (role: string, name: string) => find(page, role, name).map((element) => parseFloat(getComputedStyle(element).fontSize)).wait();
  expect(await size("textbox", "Test account email")).toBeGreaterThanOrEqual(16);
  await signIn(page, OWNER);
  await shows(page, "Movie 01");

  // The card and every button are on the screen, above the bar at its bottom.
  const bar = await (await page.waitForSelector("nav"))?.boundingBox();
  if (!bar) throw new Error("There is no navigation bar.");
  expect(bar.y).toBeGreaterThan(667 / 2);
  expect(bar.y + bar.height).toBeGreaterThan(667 - 2);
  expect(bar.y + bar.height).toBeLessThanOrEqual(667 + 1);
  const card = await page.waitForSelector("article");
  const parts: [string, ElementHandle | null][] = [["card", card]];
  for (const name of ["Want to watch", "Not interested", "Seen", "Skip", "Undo"]) {
    parts.push([name, await page.waitForSelector(`::-p-aria([name="${name}"][role="button"])`)]);
  }
  for (const [name, part] of parts) {
    const box = await part?.boundingBox();
    if (!box) throw new Error(`${name} is not showing.`);
    expect(box.y, name).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height, name).toBeLessThanOrEqual(bar.y + 1);
    if (name !== "card") expect(Math.min(box.width, box.height), name).toBeGreaterThanOrEqual(44);
  }

  for (const [x, y, next] of [[180, 0, "Movie 02"], [-180, 0, "Movie 03"], [0, -240, "Movie 04"]] as const) {
    const box = await (await page.waitForSelector("article"))?.boundingBox();
    if (!box) throw new Error("There is no card to swipe.");
    const from = { x: box.x + box.width / 2, y: box.y + box.height * 0.7 };
    const finger = await page.touchscreen.touchStart(from.x, from.y);
    for (let step = 1; step <= 10; step += 1) await finger.move(from.x + (x * step) / 10, from.y + (y * step) / 10);
    await finger.end();
    await shows(page, next);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  }
  await expect.poll(() => marked(owner)).toEqual({ want: [1], no: [2], seen: [3] });
});

it("R5, R6: skips without marking, and takes back one step", async () => {
  const owner = await joinOwner();
  const page = await openAs(owner, OWNER, "#/swipe");
  await shows(page, "Movie 01");
  await press(page, "Skip");
  await shows(page, "Movie 02");
  await press(page, "Undo");
  await shows(page, "Movie 01");
  await press(page, "Seen");
  await shows(page, "Movie 02");
  await expect.poll(() => marked(owner)).toEqual({ want: [], seen: [1], no: [] });
  await press(page, "Undo");
  await shows(page, "Movie 01");
  await expect.poll(() => marked(owner)).toEqual({ want: [], seen: [], no: [] });
});

it("E1: puts the movie back when its mark could not be saved", async () => {
  const owner = await joinOwner();
  const page = await openAs(owner, OWNER, "#/swipe");
  await shows(page, "Movie 01");
  await page.setRequestInterception(true);
  let failing = true;
  page.on("request", (request) => void (failing && request.method() === "PUT" ? request.abort() : request.continue()));
  await press(page, "Want to watch");
  await page.waitForSelector('[role="alert"]', { visible: true });
  await shows(page, "Movie 01");
  expect(await marked(owner)).toEqual({ want: [], seen: [], no: [] });
  failing = false;
  await press(page, "Want to watch");
  await shows(page, "Movie 02");
  await expect.poll(() => marked(owner)).toEqual({ want: [1], seen: [], no: [] });
});

it("E2: says that movie data is unavailable while TMDB is down", async () => {
  const owner = await joinOwner();
  await owner.mark("want", 1);
  tmdb.down = true;
  await api.stop();
  api = await startApi(tmdb.url, origin, apiPort);
  const page = await openAs(owner, OWNER, "#/swipe");
  await page.waitForSelector('[role="alert"]', { visible: true });
  await go(page, "My movies");
  await reads(page, "Movie 01");
});

/** Waits until the list item of this match says this. */
const matchSays = (page: Page, title: string, words: string) =>
  page.waitForFunction((wanted, text) => [...document.querySelectorAll<HTMLElement>("li")].some((item) => item.innerText.includes(wanted) && item.innerText.includes(text)), {}, title, words);

it("R20: shows where to watch each match", async () => {
  const owner = await joinOwner();
  const ben = await joinAs(current, "ben@example.com", "Ben", owner);
  for (const person of [owner, ben]) await person.mark("want", 1, 2);
  const page = await openAs(owner, OWNER, "#/match");
  await find(page, "checkbox", "Ben").click();
  for (const name of ["First Stream", "Second Stream", "Free Stream", "Rent Shop", "Buy Shop"]) await matchSays(page, "Movie 01", name);
  await matchSays(page, "Movie 02", "isn't on a streaming service");
  await reads(page, "JustWatch");
  expect(await page.$$eval("li a", (links) => links.map((link) => link.href))).toContain(WATCH_LINK);
});

it("E12: keeps the matches when where to watch can't be loaded", async () => {
  const owner = await joinOwner();
  const ben = await joinAs(current, "ben@example.com", "Ben", owner);
  for (const person of [owner, ben]) await person.mark("want", 1, 2);
  tmdb.down = true;
  const page = await openAs(owner, OWNER, "#/match");
  await find(page, "checkbox", "Ben").click();
  for (const title of ["Movie 01", "Movie 02"]) await matchSays(page, title, "unavailable");
  expect(await page.$$('[role="alert"]')).toEqual([]);
});

it("E11: shows titles and names as plain text", async () => {
  const owner = await joinOwner();
  await joinAs(current, "ben@example.com", "<b>Ben</b>", owner);
  await owner.mark("want", OBSCURE);
  const page = await openAs(owner, OWNER, "#/movies");
  await reads(page, HTML_TITLE);
  await go(page, "Friends");
  await reads(page, "<b>Ben</b>");
  expect(await page.title()).not.toBe("1");
});

/** Picks a file with these lines on the page of the import, and notes what the page sends to the API from then on. */
async function pickHistory(page: Page, ...lines: string[]): Promise<string[]> {
  const sent: string[] = [];
  page.on("request", (request) => void (request.url().includes("/api/import") && sent.push(request.postData() ?? "")));
  const file = join(mkdtempSync(join(tmpdir(), "cinevenn-history-")), "NetflixViewingHistory.csv");
  writeFileSync(file, `${lines.join("\n")}\n`);
  const field = await page.waitForSelector('input[type="file"]');
  await (field as ElementHandle<HTMLInputElement>).uploadFile(file);
  return sent;
}

it("R31 to R35: takes a Netflix history to the movies in it, and back", async () => {
  const owner = await joinOwner();
  await owner.mark("no", 6);
  await owner.mark("want", 8, 10);
  const [year = "", month = "", day = ""] = new Date().toISOString().slice(2, 10).split("-");
  const page = await openAs(owner, OWNER, "#/movies");
  await go(page, "Import from Netflix");
  const sent = await pickHistory(
    page,
    "Title,Date",
    '"Some Show: Season 1: A Secret Episode","3/2/24"',
    '"Other Show: Limited Series: A Secret Ending","3/3/24"',
    `"Movie 08","${Number(month)}/${Number(day)}/${year}"`,
    '"Movie 02","3/4/24"',
    '"Movie 04","12/31/23"',
    '"Movie 06","12/30/23"',
    '"Movie 10","12/29/23"',
    '"Night Train: Homecoming","1/5/22"',
    '"Twin Lakes","1/6/22"',
    '"Nobody Knows This One","1/7/22"',
    '"Movie 02","1/1/22"',
  );
  const checked = (role: string, name: string) => find(page, role, name).map((box) => (box as HTMLInputElement).checked).wait();
  await find(page, "region", "Found").wait();
  for (const name of ["Movie 02 (1982)", "Movie 04 (1984)", "Night Train: Homecoming (2017)"]) expect([name, await checked("checkbox", name)]).toEqual([name, true]);
  await find(page, "radiogroup", "Twin Lakes").wait();
  expect(await checked("radio", "None of these")).toBe(true);
  await reads(page, "Nobody Knows This One", 'section, [role="region"]');
  // It was watched after it was put on the Want list. The other two keep their marks, so they aren't offered.
  await find(page, "region", "On your Want list").wait();
  expect(await checked("checkbox", "Movie 08 (1988)")).toBe(true);
  const text = await page.$eval("main", (main) => main.innerText);
  for (const title of ["Movie 06", "Movie 10"]) expect(text).not.toContain(title);
  await find(page, "checkbox", "Movie 04 (1984)").click();
  await find(page, "radio", "Twin Lakes (2005)").click();
  // The episodes never leave the page, and nothing is saved yet.
  expect(sent.join()).toContain("Movie 02");
  expect(sent.join()).not.toContain("Secret");
  expect(await marked(owner)).toEqual({ want: [10, 8], seen: [], no: [6] });

  await press(page, "Mark as seen");
  await expect.poll(() => marked(owner)).toEqual({ want: [10], seen: [8, 2, TWIN_2005, COLON], no: [6] });
  // The one that most people know comes first.
  await find(page, "group", "How was it?").wait();
  await reads(page, "Night Train: Homecoming");
  await press(page, "Liked it");
  // It keeps its place, or friends could tell that it was rated.
  await expect.poll(async () => (await owner.marks()).seen.at(-1)).toMatchObject({ id: COLON, opinion: "liked" });
  await press(page, "Take it back");
  await expect.poll(() => marked(owner)).toEqual({ want: [10, 8], seen: [], no: [6] });
});

it("E31: says when a file isn't a Netflix history, and sends nothing of it", async () => {
  const page = await openAs(await joinOwner(), OWNER, "#/import");
  const sent = await pickHistory(page, "Name,Phone", "Ben,555-0100");
  await page.waitForSelector('[role="alert"]', { visible: true });
  expect(sent).toEqual([]);
});

it("R16, R17: fits a narrow phone on every page, and credits TMDB", async () => {
  const owner = await joinOwner();
  await joinAs(current, "ben@example.com", "B".repeat(30), owner);
  await owner.mark("want", 1, OBSCURE);
  const page = await openAs(owner, OWNER, "", 320);
  await reads(page, "This product uses the TMDB API but is not endorsed or certified by TMDB.");
  for (const [link, text] of [["Swipe", "Movie 02"], ["My movies", "Movie 01"], ["Friends", "B".repeat(30)], ["Match", "B".repeat(30)]] as const) {
    await go(page, link);
    await reads(page, text);
    expect([link, await page.evaluate(() => document.documentElement.scrollWidth)]).toEqual([link, 320]);
  }
});

it("leaves the test sign-in out of a production build", () => {
  const folder = mkdtempSync(join(tmpdir(), "cinevenn-production-"));
  build(folder, "production");
  const files = readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((name) => /\.(js|html)$/.test(name));
  expect(files.length).toBeGreaterThan(1);
  for (const name of files) expect(readFileSync(join(folder, name), "utf8")).not.toContain("Test account email");
});
