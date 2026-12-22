// The built app, loaded in Chrome at the path it is served from. These tests cover what jsdom
// cannot: layout, media queries, the accessibility tree, and the browser's own dialogs, downloads
// and storage, which src/main.ts connects to the app.
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer, { type Browser, type Dialog, type Page, type SerializedAXNode } from "puppeteer-core";
import { build, preview, type PreviewServer } from "vite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
let folder: string | undefined;
let downloads: string;
let server: PreviewServer | undefined;
let browser: Browser | undefined;
let url: string;

// Uses the Google Chrome installed on this machine, or the binary CHROME_PATH names.
async function launchChrome(): Promise<Browser> {
  const executablePath = process.env.CHROME_PATH;
  try {
    return await puppeteer.launch({
      ...(executablePath ? { executablePath } : { channel: "chrome" }),
      // GitHub's Linux runners do not allow Chrome's sandbox. The only page loaded is this app's.
      args: process.env.CI ? ["--no-sandbox"] : [],
    });
  } catch (error) {
    throw new Error(
      "Could not start Google Chrome, which these tests need. Install Chrome, or set CHROME_PATH to a Chrome or Chromium binary.",
      { cause: error },
    );
  }
}

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "nyc-golf-"));
  downloads = join(folder, "downloads");
  const outDir = join(folder, "dist");
  const config = { root, configFile: join(root, "vite.config.ts"), logLevel: "warn", build: { outDir, emptyOutDir: true } } as const;
  await build(config);
  server = await preview({ ...config, preview: { host: "127.0.0.1", port: 0 } });
  const address = server.httpServer.address();
  if (address === null || typeof address === "string") throw new Error("The preview server has no port.");
  url = `http://127.0.0.1:${address.port}/nyc-golf/`;
  browser = await launchChrome();
}, 60_000);

afterAll(async () => {
  await browser?.close();
  await server?.close();
  if (folder) await rm(folder, { recursive: true, force: true });
});

/** Opens the app in a browser profile of its own, so tests do not share saved records. */
async function open(width: number, options: { saved?: Record<string, string>; timezone?: string } = {}): Promise<Page> {
  if (!browser) throw new Error("Chrome is not running.");
  const context = await browser.createBrowserContext({ downloadBehavior: { policy: "allow", downloadPath: downloads } });
  const page = await context.newPage();
  await page.setViewport({ width, height: 800 });
  if (options.timezone) await page.emulateTimezone(options.timezone);
  await page.goto(url);
  await page.evaluate(
    (items) => Object.entries(items).forEach(([key, value]) => localStorage.setItem(key, value)),
    options.saved ?? {},
  );
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("button.name");
  return page;
}

async function logRound(page: Page): Promise<void> {
  await page.click("button.name");
  await page.type("#round-score", "88");
  await page.click(".round-form button[type=submit]");
  await page.waitForSelector(".rounds li");
}

const CONTROLS = "button, select, textarea, a[href], input:not([type=file])";
// A saved record the app cannot read brings up the backup warning and its two buttons.
const UNREADABLE = { "nyc-golf-record-v1": "{broken" };

// Every control on the page with one course open and one round logged, by data-action or else id.
const EVERYWHERE = {
  toggle: 50, open: 50, status: 3, region: 7, search: 1, export: 1, import: 1,
  "delete-round": 1, "round-date": 1, "round-score": 1, "round-notes": 1, submit: 1, website: 1,
  "download-copy": 1, "delete-copy": 1,
};
const controlsAt = (width: number) => ({ ...EVERYWHERE, ...(width < 640 ? { sort: 1, reverse: 1 } : { sort: 6 }) });

describe("assets", () => {
  it("all load from under /nyc-golf/", async () => {
    const page = await open(393);
    const loaded = await page.evaluate(() => performance.getEntriesByType("resource").map((entry) => entry.name));
    const assets = loaded.filter((name) => !name.endsWith("/favicon.ico"));
    expect(assets.length).toBeGreaterThanOrEqual(2);
    expect(assets.filter((name) => !name.startsWith(`${url}assets/`))).toEqual([]);
    await page.browserContext().close();
  });
});

describe("controls", () => {
  // Phones upright, the last card layout, the first table layout, a phone on its side, a computer.
  it.each([320, 393, 639, 640, 844, 1280])("are all at least 44×44 px and reachable with Tab at %i px wide", async (width) => {
    const page = await open(width, { saved: UNREADABLE });
    await logRound(page);
    const controls = await page.$$eval(CONTROLS, (elements) =>
      elements
        .filter((element) => element.checkVisibility())
        .map((element) => {
          const box = element.getBoundingClientRect();
          const { action } = (element as HTMLElement).dataset;
          const kind = action ?? (element.id || (element instanceof HTMLAnchorElement ? "website" : element.getAttribute("type")) || "");
          return { kind, width: box.width, height: box.height, tab: (element as HTMLElement).tabIndex };
        }),
    );
    const counts: Record<string, number> = {};
    for (const { kind } of controls) counts[kind] = (counts[kind] ?? 0) + 1;
    expect(counts).toEqual(controlsAt(width));
    // Layout can round a 44 px box to a hair under it.
    expect(controls.filter((control) => control.width < 43.9 || control.height < 43.9)).toEqual([]);
    expect(controls.filter((control) => control.tab < 0)).toEqual([]);
    await page.browserContext().close();
  });

  it("work from the keyboard", async () => {
    const page = await open(393);
    await page.focus("button.name");
    await page.keyboard.press("Enter");
    await page.waitForSelector(".details");
    await page.focus("button.box");
    await page.keyboard.press("Space");
    await page.waitForSelector("button.box.on");
    await page.focus("#round-score");
    await page.keyboard.type("90");
    await page.keyboard.press("Enter");
    await page.waitForSelector(".rounds li");
    const picker = page.waitForFileChooser();
    await page.focus("[data-action=import]");
    await page.keyboard.press("Enter");
    await picker;
    await page.browserContext().close();
  });

  it.each([393, 1280])("have a name at %i px wide, as a screen reader hears it", async (width) => {
    const page = await open(width, { saved: UNREADABLE });
    await logRound(page);
    const tree = await page.accessibility.snapshot();
    // Chrome's date field holds a picker button of its own, which is not one of the app's controls.
    const all = (node: SerializedAXNode): SerializedAXNode[] =>
      node.role === "Date" ? [node] : [node, ...(node.children ?? []).flatMap(all)];
    const nodes = tree ? all(tree) : [];
    const roles = ["button", "link", "combobox", "searchbox", "textbox", "Date"];
    const controls = nodes.filter((node) => roles.includes(node.role));
    expect(controls).toHaveLength(Object.values(controlsAt(width)).reduce((sum, count) => sum + count, 0));
    expect(controls.filter((node) => !node.name?.trim())).toEqual([]);
    // Lower case, because Chrome applies the labels' CSS capitals to the names.
    const named = (role: string) => controls.filter((node) => node.role === role).map((node) => node.name?.toLowerCase());
    expect(named("searchbox")).toEqual(["search"]);
    expect(named("Date")).toEqual(["date"]);
    expect(named("textbox")).toEqual(["score", "notes"]);
    expect(named("combobox")).toEqual(width < 640 ? ["sort by"] : []);
    // Chrome falls back to a field's placeholder, which disappears on typing, so each needs a label.
    const unlabelled = await page.$$eval("input:not([type=file]), select", (fields) =>
      fields.filter((field) => !field.labels?.length && !field.hasAttribute("aria-label")).map((field) => field.id),
    );
    expect(unlabelled).toEqual([]);
    await page.browserContext().close();
  });
});

describe("layout", () => {
  it("shows cards below 640 px and the table from 640 px, following the width", async () => {
    const page = await open(639);
    const layout = () =>
      page.evaluate(() => ({
        cards: document.querySelectorAll("li.card").length,
        rows: document.querySelectorAll("tr.course").length,
        sortBar: document.querySelector("#sort")?.checkVisibility(),
        sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      }));
    expect(await layout()).toEqual({ cards: 50, rows: 0, sortBar: true, sideways: false });
    await page.setViewport({ width: 640, height: 800 });
    await page.waitForSelector("tr.course");
    expect(await layout()).toEqual({ cards: 0, rows: 50, sortBar: false, sideways: false });
    await page.browserContext().close();
  });
});

describe("the browser's own parts", () => {
  it("keeps the record over a reload, under keys that all start with nyc-golf-record-v1", async () => {
    const page = await open(1280, { saved: UNREADABLE });
    // Sorting, filtering and searching save nothing.
    await page.click("[data-sort=drive]");
    await page.click("[data-sort=rank]");
    await page.click("[data-action=region]:nth-child(2)");
    await page.type("#search", "black");
    await logRound(page);
    await page.reload({ waitUntil: "load" });
    expect(await page.$eval("tr.course", (row) => row.textContent)).toContain("1 rd · best 88");
    const keys = await page.evaluate(() => Object.keys(localStorage).sort());
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe("nyc-golf-record-v1");
    expect(keys[1]).toMatch(/^nyc-golf-record-v1-corrupt-\d{4}-\d{2}-\d{2}T/);
    await page.browserContext().close();
  });

  it("asks before deleting a round, and says why a course with rounds stays played", async () => {
    const page = await open(393);
    const dialogs: string[] = [];
    let accept = false;
    page.on("dialog", (dialog: Dialog) => {
      dialogs.push(`${dialog.type()}: ${dialog.message()}`);
      void (accept ? dialog.accept() : dialog.dismiss());
    });
    await logRound(page);
    await page.click("button.box");
    expect(dialogs).toEqual([expect.stringMatching(/^alert: Bethpage Black has rounds logged/)]);
    await page.click(".del");
    expect(dialogs[1]).toMatch(/^confirm: Delete the round on /);
    expect(await page.$$(".rounds li")).toHaveLength(1);
    accept = true;
    await page.click(".del");
    expect(await page.$$(".rounds li")).toHaveLength(0);
    await page.browserContext().close();
  });

  it("dates a round and an export with today's local date, not the UTC date", async () => {
    // One of these is on another date than UTC at any hour of the day.
    const timezone = new Date().getUTCHours() < 10 ? "Pacific/Pago_Pago" : "Pacific/Kiritimati";
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, dateStyle: "short" }).format(new Date());
    expect(today).not.toBe(new Date().toISOString().slice(0, 10));
    const page = await open(393, { timezone });
    await logRound(page);
    expect(await page.$eval("#round-date", (field) => (field as HTMLInputElement).value)).toBe(today);
    await page.click("[data-action=export]");
    const file = `nyc-golf-record-${today}.json`;
    await vi.waitFor(async () => expect(await readdir(downloads)).toContain(file), { timeout: 4000, interval: 50 });
    expect(JSON.parse(await readFile(join(downloads, file), "utf8"))).toEqual({
      version: 1,
      courses: { "bethpage-black": { played: true, rounds: [{ date: today, score: 88, notes: "" }] } },
    });
    await page.browserContext().close();
  });
});
