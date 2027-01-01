// What SPEC.md asks of the page, checked in Chrome against the real API. The names start with the
// cases they check.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import puppeteer, { type Browser, type ElementHandle, type Page } from "puppeteer-core";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { type Api, APP, AUTH, clearEmulators, freePort, ids, joinAs, OWNER, type Person, startApi } from "./helpers";
import { type FakeTmdb, HTML_TITLE, OBSCURE, startTmdb, WATCH_LINK } from "./tmdb";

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
  tmdb.catalog = undefined;
  tmdb.recommendations = undefined;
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
    // After Seen the next movie comes once the person has said how it was (R26).
    if (key === "ArrowUp") await press(page, "Neutral");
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
    if (y) await press(page, "Neutral");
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
    if (y) await press(page, "Neutral");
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
  await press(page, "Neutral");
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

const synopsis = "A pilot follows a signal from the last colony. ".repeat(12) + "She finds the missing crew.";

async function preview(width: number, height: number, party: boolean, source?: "liked" | "want") {
  tmdb.catalog = [{
    id: source ? 1 : 71, title: "Solstice", genre: 28, release_date: "1985-01-01", overview: synopsis, poster_path: "/solstice.jpg",
    original_language: "en", vote_count: 30000, vote_average: 8.7, popularity: 100,
  }];
  const owner = await joinOwner();
  await owner.ok("PUT", "/me/taste", { genres: source ? [28] : [] });
  if (source) {
    // Movie 1 also has US providers when TMDB is asked about it directly.
    const movie = tmdb.catalog[0]!;
    tmdb.catalog.push({ ...movie, id: 72, title: "Night Flight", poster_path: null });
    tmdb.recommendations = { 72: [1] };
    await owner.ok("PUT", "/marks/72", { mark: source });
  }
  let ben: Person | undefined;
  let hash = "#/swipe";
  if (party) {
    const group = await owner.ok<{ id: string; invite: string }>("POST", "/parties");
    ben = await joinAs(current, "ben@example.com", "Ben");
    await ben.ok("POST", `/invites/${group.invite}/accept`);
    hash = "#/party/" + group.id;
  }
  const page = await open(hash, width);
  await page.setViewport({ width, height });
  await page.setRequestInterception(true);
  page.on("request", (request) => {
    if (new URL(request.url()).hostname !== "image.tmdb.org") return void request.continue();
    // A solid 2:3 poster. The four corners and centre must remain visible.
    void request.respond({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600"><rect width="400" height="600" fill="#17cb87"/></svg>' });
  });
  await signIn(page, OWNER);
  if (party) await go(page, "Swipe together");
  await shows(page, "Solstice");
  await press(page, "Got it");
  await page.waitForSelector("article img");
  await page.evaluate(async () => {
    await document.fonts.ready;
    await document.querySelector<HTMLImageElement>("article img")!.decode();
  });
  return { page, owner, ben };
}

// The last size is about what Safari leaves of a small iPhone's screen. `share` is the least of the height that the poster takes.
for (const [width, height, party, share] of [
  [375, 667, false, 0.4], [375, 667, true, 0.3], [390, 844, false, 0.4], [390, 844, true, 0.3], [375, 553, false, 0.3], [375, 553, true, 0.2],
] as const) {
  it(`R5, R18, R19: full poster above text with all actions on screen at ${width}×${height}, ${party ? "party" : "solo"}`, async () => {
    const { page } = await preview(width, height, party);
    // Check painted pixels, including overlays that don't take pointer events.
    const shot = await page.screenshot({ encoding: "base64" });
    const layout = await page.evaluate(async (data) => {
      const screenshot = new Image();
      screenshot.src = "data:image/png;base64," + data;
      await screenshot.decode();
      const canvas = document.createElement("canvas");
      canvas.width = screenshot.width;
      canvas.height = screenshot.height;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(screenshot, 0, 0);
      const green = (x: number, y: number) => {
        const pixel = ctx.getImageData(x, y, 1, 1).data;
        return [23, 203, 135].every((channel, i) => Math.abs(pixel[i]! - channel) <= 5);
      };
      const card = document.querySelector("article")!;
      const img = card.querySelector("img")!;
      const box = img.getBoundingClientRect();
      const css = getComputedStyle(img);
      // The old brass frame surrounded the article. Check the poster wrappers too.
      const framed = (node: Element) => {
        const style = getComputedStyle(node);
        return [style.borderTopWidth, style.borderBottomWidth, style.borderLeftWidth, style.borderRightWidth]
          .every((side) => parseFloat(side) > 0);
      };
      let frame = false;
      for (let node: Element | null = img; node && card.contains(node); node = node.parentElement) {
        if (framed(node)) frame = true;
      }
      const ratio = img.naturalWidth / img.naturalHeight;
      const w = Math.min(box.width, box.height * ratio);
      const h = w / ratio;
      const left = box.x + (box.width - w) / 2;
      const top = box.y + (box.height - h) / 2;
      const heading = card.querySelector("h1,h2,h3")!.getBoundingClientRect();
      const nav = document.querySelector("nav")!.getBoundingClientRect();
      return {
        fits: css.objectFit === "contain" || Math.abs(box.width - box.height * ratio) < 1,
        visible: [0.05, 0.5, 0.95].every((x) => [0.05, 0.5, 0.95].every((y) =>
          green(left + w * x, top + h * y))),
        above: top >= 0 && top + h <= heading.top + 1 && left >= 0 && left + w <= innerWidth + 1,
        frame, height: h, bottom: nav.bottom, bar: nav.top, scroll: window.scrollY, text: card.innerText, allText: card.textContent,
      };
    }, shot);
    expect(layout).toMatchObject({ fits: true, visible: true, above: true, scroll: 0 });
    expect(layout.frame).toBe(false);
    expect(layout.height).toBeGreaterThanOrEqual(height * share);
    expect(layout.bottom).toBeLessThanOrEqual(height + 1);
    expect(layout.text).toMatch(/1985.*Action/s);
    expect(layout.text).toContain("A pilot follows");
    expect(layout.allText).not.toMatch(/★|8\.7/);
    const genre = await find(page, "combobox", "Genre").map((el) => el.closest("header") !== null).wait();
    expect(genre).toBe(true);
    expect(await page.$eval("header", (el) => el.innerText)).toContain("Ryan Kelley");
    let last = 0;
    for (const name of ["Undo", "Not interested", "Seen", "Want to watch", "Skip"]) {
      const box = await find(page, "button", name).map((el) => el.getBoundingClientRect().toJSON()).wait();
      expect(box.left).toBeGreaterThanOrEqual(last - 0.5);
      expect(box.top).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(width);
      expect(box.bottom).toBeLessThanOrEqual(layout.bar + 1);
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
      last = box.right;
    }
  });
}

it("R5, R18, R26: More and Seen keep the same unrated card, while My movies keeps its rating", async () => {
  const { page, owner } = await preview(375, 667, false);
  await press(page, "More");
  await reads(page, "She finds the missing crew.", "dialog");
  expect(await page.$eval("dialog", (el) => el.textContent)).not.toMatch(/★|8\.7/);
  await press(page, "Close");
  await shows(page, "Solstice");
  expect(await marked(owner)).toEqual({ want: [], seen: [], no: [] });
  await press(page, "Seen");
  await reads(page, "How was it?", "article");
  expect(await page.$eval("article", (el) => el.textContent)).not.toMatch(/★|8\.7/);
  await press(page, "Neutral");
  await expect.poll(() => marked(owner)).toEqual({ want: [], seen: [71], no: [] });
  await go(page, "My movies");
  await press(page, "Seen 1");
  await reads(page, "8.7", "li");
});

for (const [source, reason, height] of [
  ["liked", "Because you liked Night Flight", 553],
  ["want", "Because you want to watch Night Flight", 667],
] as const) {
  it(`R5, R25: shows the ${source} reason below the genres and above the synopsis`, async () => {
    const { page } = await preview(375, height, false, source);
    await reads(page, reason, "article");
    const order = await page.$eval("article", (card) => {
      // Measure the words themselves so a bold title can have its own element.
      function rect(words: string) {
        const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const start = node.textContent?.indexOf(words) ?? -1;
          if (start < 0) continue;
          const range = document.createRange();
          range.setStart(node, start);
          range.setEnd(node, start + words.length);
          const box = range.getBoundingClientRect();
          if (box.width && box.height) return box;
        }
        throw new Error("Missing card text: " + words);
      }
      const genre = rect("Action");
      const reason = rect("Because");
      const title = rect("Night Flight");
      const overview = rect("A pilot follows");
      return {
        below: genre.bottom <= Math.min(reason.top, title.top) + 1,
        above: Math.max(reason.bottom, title.bottom) <= overview.top + 1,
        // The text sits just right of center because the circles lead the line.
        centered: Math.abs((reason.left + title.right - innerWidth) / 2) <= 16,
        onScreen: overview.bottom <= innerHeight && window.scrollY === 0,
      };
    });
    expect(order).toEqual({ below: true, above: true, centered: true, onScreen: true });
  });
}

it("R28, R30, E31: a party hides the reason and a match leaves the card in place on a short phone", async () => {
  const { page, ben, owner } = await preview(375, 553, true, "want");
  if (!ben) throw new Error("The second person did not join the party.");
  await reads(page, "Party with Ben");
  await reads(page, "0 matches");
  expect(await page.$eval("article", (card) => card.innerText)).not.toMatch(/Because you|Night Flight/);
  const poster = () => page.$eval("article img", (el) => el.getBoundingClientRect().toJSON());
  const before = await poster();
  await ben.mark("want", 72);
  await find(page, "dialog", "It's a match!").setTimeout(20_000).wait();
  await reads(page, "Night Flight", "dialog");
  expect(await poster()).toEqual(before);
  const ticket = await page.$eval("dialog[open]", (el) => el.getBoundingClientRect().toJSON());
  const title = await page.$eval("article :is(h1,h2,h3)", (el) => el.getBoundingClientRect().top);
  expect(ticket.bottom).toBeLessThanOrEqual(title + 1);
  for (const name of ["Undo", "Not interested", "Seen", "Want to watch", "Skip"]) {
    const action = await find(page, "button", name).map((el) => {
      const box = el.getBoundingClientRect();
      const center = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      return {
        top: box.top,
        onScreen: box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth,
        uncovered: el.contains(center),
      };
    }).wait();
    expect(action.top, name).toBeGreaterThanOrEqual(ticket.bottom);
    expect(action.onScreen, name).toBe(true);
    expect(action.uncovered, name).toBe(true);
  }
  await press(page, "Keep swiping");
  await page.waitForSelector("dialog[open]", { hidden: true });
  await shows(page, "Solstice");
  expect(await poster()).toEqual(before);
  expect(await marked(owner)).toEqual({ want: [72], seen: [], no: [] });
});
