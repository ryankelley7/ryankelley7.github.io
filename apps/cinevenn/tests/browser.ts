// The built page in Chrome, with stand-ins for the API and for Google's sign-in. These tests cover what
// the page shows and does. tests/acceptance/ covers it together with the real API.
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer, { type Browser, type Page } from "puppeteer-core";
import { build, type InlineConfig, type Rolldown } from "vite";
import { afterAll, afterEach, beforeAll, beforeEach, expect } from "vitest";
import { FakeApi, type Person } from "./fake-api";

const root = fileURLToPath(new URL("..", import.meta.url));
const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".txt": "text/plain" };

/** Builds the page in memory, with other files in the place of some of its own. Returns every file by its name. */
export async function buildPage(config: InlineConfig, replaced: Record<string, string> = {}): Promise<Map<string, Buffer>> {
  const { output } = (await build({
    root,
    configFile: join(root, "vite.config.ts"),
    logLevel: "warn",
    build: { write: false },
    plugins: [{ name: "stand-ins", enforce: "pre", resolveId: (source) => replaced[source] && join(root, replaced[source]) }],
    ...config,
  })) as Rolldown.RolldownOutput;
  return new Map(output.map((file) => [file.fileName, Buffer.from(file.type === "chunk" ? file.code : file.source)]));
}

/** Serves a built page under /cinevenn/, and gives everything else to `others`. */
export async function serve(files: () => Map<string, Buffer>, others?: (...request: Parameters<FakeApi["handle"]>) => boolean): Promise<{ server: Server; origin: string }> {
  const server = createServer((request, response) => {
    if (others?.(request, response)) return;
    const path = new URL(request.url ?? "/", "http://site.test").pathname;
    const name = path.replace("/cinevenn/", "") || "index.html";
    let file = path.startsWith("/cinevenn/") ? files().get(name) : undefined;
    // A build in memory leaves out what it copies from public/.
    if (/^\/cinevenn\/\w+\.svg$/.test(path)) file = readFileSync(join(root, "public", name));
    if (!file) return void response.writeHead(404).end();
    response.writeHead(200, { "content-type": TYPES[extname(name)] ?? "application/octet-stream" }).end(file);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("The test site has no port.");
  return { server, origin: `http://127.0.0.1:${address.port}` };
}

/** Starts the Google Chrome installed on this machine, or the binary CHROME_PATH names. It finds no address but this computer's. */
export async function launchChrome(): Promise<Browser> {
  const executablePath = process.env.CHROME_PATH;
  const args = ["--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1"];
  // Neither GitHub's Linux runners nor root may use Chrome's sandbox. The only page loaded is this app's.
  if (process.env.CI || process.getuid?.() === 0) args.push("--no-sandbox");
  try {
    return await puppeteer.launch({ ...(executablePath ? { executablePath } : { channel: "chrome" }), args });
  } catch (error) {
    throw new Error("Could not start Google Chrome, which these tests need. Install Chrome, or set CHROME_PATH to a Chrome or Chromium binary.", { cause: error });
  }
}

export interface Opening {
  /** Who is signed in already. */
  as?: Person;
  /** The part of the address from the # on. */
  hash?: string;
  width?: number;
  height?: number;
  /** A phone's screen, which is touched. */
  phone?: boolean;
  /** Runs in the page before any of its own code. */
  first?: () => void;
  /** Sets the page up before it loads. */
  prepare?: (page: Page) => Promise<unknown>;
}

/** Sets a test file up: one Chrome and one built page for all of its tests, and an empty API for each. */
export function useBrowser() {
  let files = new Map<string, Buffer>();
  let server: Server;
  let browser: Browser;
  let origin: string;
  let api: FakeApi;
  /** What went wrong in a page without anyone noticing. */
  const errors: string[] = [];

  beforeAll(async () => {
    ({ server, origin } = await serve(
      () => files,
      (request, response) => {
        const path = request.url ?? "/";
        if (path.startsWith("/api/")) void api.handle(request, response);
        else if (path.startsWith("/t/p/")) response.writeHead(200, { "content-type": "image/svg+xml" }).end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 3" width="500" height="750"><rect width="2" height="3" fill="teal"/></svg>');
        else if (path === "/empty") response.writeHead(200, { "content-type": "text/html" }).end("<!DOCTYPE html>");
        else return false;
        return true;
      },
    ));
    const mode = { mode: "emulators", define: { "import.meta.env.VITE_API_URL": JSON.stringify(origin) } };
    [files, browser] = await Promise.all([buildPage(mode, { "./firebase": "tests/fake-firebase.ts" }), launchChrome()]);
  }, 60_000);
  beforeEach(() => {
    api = new FakeApi(origin);
  });
  afterEach(async () => {
    for (const context of browser.browserContexts()) if (context !== browser.defaultBrowserContext()) await context.close();
    expect(errors.splice(0)).toEqual([]);
  });
  afterAll(async () => {
    await browser?.close();
    server?.closeAllConnections();
    server?.close();
  });

  /** Opens the page in a browser of its own, as on another person's phone. */
  async function open({ as, hash = "", width = 390, height = 844, phone = false, first, prepare }: Opening = {}): Promise<Page> {
    const context = await browser.createBrowserContext();
    const page = await context.newPage();
    page.setDefaultTimeout(5_000);
    page.on("pageerror", (error) => errors.push(String(error)));
    page.on("request", (request) => {
      if (!request.url().startsWith(origin) && !request.url().startsWith("data:")) errors.push(`The page asked for ${request.url()}`);
    });
    await page.setViewport({ width, height, isMobile: phone, hasTouch: phone });
    // Because of its cache, Chrome doesn't ask the same twice until the first answer is there. Other browsers do.
    await page.setCacheEnabled(false);
    await page.goto(`${origin}/empty`);
    if (as) await page.evaluate((email) => localStorage.setItem("cinevenn-test-person", email), as.email);
    if (first) await page.evaluateOnNewDocument(first);
    await prepare?.(page);
    await page.goto(`${origin}/cinevenn/${hash}`);
    // The bar comes with the first page's data. A test that breaks the API can't wait for that.
    if (as && !api.isBroken) await page.waitForSelector(".bar");
    return page;
  }

  return {
    open,
    /** Another tab of the same browser. */
    async openTab(beside: Page, hash = ""): Promise<Page> {
      const page = await beside.browserContext().newPage();
      page.setDefaultTimeout(5_000);
      await page.goto(`${origin}/cinevenn/${hash}`);
      return page;
    },
    get api() {
      return api;
    },
    get origin() {
      return origin;
    },
  };
}

/** For `first`: makes ten seconds pass in half a second. src/api.test.ts checks the ten. */
export const hurry = () => {
  const { setTimeout } = window;
  window.setTimeout = ((run: TimerHandler, time = 0, ...rest: unknown[]) => setTimeout(run, time / 20, ...rest)) as typeof window.setTimeout;
};

// --- What a person does and sees ---

const named = (role: string, name: string) => `::-p-aria([name="${name}"][role="${role}"])`;
export const find = (page: Page, role: string, name: string) => page.locator(named(role, name));
export const press = (page: Page, name: string) => find(page, "button", name).click();
export const go = (page: Page, name: string) => find(page, "link", name).click();
export const type = (page: Page, name: string, text: string, role = "textbox") => find(page, role, name).fill(text);
/** How many of these there are right now. */
export const count = async (page: Page, role: string, name: string) => (await page.$$(named(role, name))).length;

/** The text that shows in an element, or in the whole page. */
export const textOf = (page: Page, selector = "main") => page.$eval(selector, (element) => (element as HTMLElement).innerText);
/** Waits until this text shows. */
export const reads = (page: Page, text: string, selector = "body") =>
  page.waitForFunction((wanted, where) => [...document.querySelectorAll<HTMLElement>(where)].some((element) => element.innerText.replaceAll("\u00a0", " ").includes(wanted)), {}, text, selector);
/** Waits until this text is gone. */
export const lacks = (page: Page, text: string, selector = "body") =>
  page.waitForFunction((wanted, where) => ![...document.querySelectorAll<HTMLElement>(where)].some((element) => element.innerText.includes(wanted)), {}, text, selector);
/** The titles in a list, from the top. */
export const titles = (page: Page, list: string) => page.$$eval(`ul[aria-label="${list}"] h3`, (all) => all.map((title) => title.textContent));
/** The title of the movie on the Swipe page. */
export const card = (page: Page) => page.$eval("article h2", (title) => title.textContent);
/** Waits until this movie is the one on the Swipe page. */
export const shows = (page: Page, title: string) => page.waitForFunction((wanted) => document.querySelector("article h2")?.textContent === wanted, {}, title);
