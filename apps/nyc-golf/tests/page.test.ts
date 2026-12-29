// The built app, loaded in Chrome at the path it is served from. These tests cover what jsdom
// cannot: layout, media queries, the accessibility tree, and the browser's own dialogs, downloads
// and storage, which src/main.ts connects to the app.
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Browser, Dialog, Page, SerializedAXNode } from "puppeteer-core";
import { build, preview, type PreviewServer } from "vite";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { COURSES } from "../src/courses";
import { launchChrome, noteOutsideRequests, takeOutsideRequests } from "./chrome";

const root = fileURLToPath(new URL("..", import.meta.url));
let folder: string | undefined;
let downloads: string;
let server: PreviewServer | undefined;
let browser: Browser | undefined;
let url: string;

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

// Nothing here signs in, so no test may ask another computer for anything.
afterEach(() => {
  expect(takeOutsideRequests()).toEqual([]);
});

/** Opens the app in a browser profile of its own, so tests do not share saved records. */
async function open(
  width: number,
  options: { saved?: Record<string, string>; timezone?: string; userAgent?: string } = {},
): Promise<Page> {
  if (!browser) throw new Error("Chrome is not running.");
  const context = await browser.createBrowserContext({ downloadBehavior: { policy: "allow", downloadPath: downloads } });
  const page = await context.newPage();
  await page.setViewport({ width, height: 800 });
  noteOutsideRequests(page);
  if (options.timezone) await page.emulateTimezone(options.timezone);
  if (options.userAgent) await page.setUserAgent({ userAgent: options.userAgent });
  await page.goto(url);
  await page.evaluate(
    (items) => Object.entries(items).forEach(([key, value]) => localStorage.setItem(key, value)),
    options.saved ?? {},
  );
  await page.reload({ waitUntil: "load" });
  // Firebase loads after the page is drawn, and the sign-in controls work once it is ready.
  await page.waitForSelector("[data-action=google]:enabled");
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

// A round on a course that is no longer in the list.
const LEFT = {
  version: 1,
  courses: { "yale-golf-course": { played: true, rounds: [{ id: "r1", date: "2026-10-01", score: 101, notes: "W".repeat(60) }] } },
};

// Every control on the page with one course open and one round logged, by data-action or else id. The
// links in its details (price, booking and website) count together.
// The header's two come from the shared style.
const EVERYWHERE = {
  "site-name": 1, "theme-switch": 1,
  "map-shortcut": 1, list: 1, map: 1,
  "max-drive": 1, "max-cost": 1,
  toggle: 50, open: 50, status: 3, region: 6, search: 1, export: 1, import: 1,
  "delete-round": 1, "round-date": 1, "round-score": 1, "round-notes": 1, website: 3,
  "download-copy": 1, "delete-copy": 1,
  google: 1, "group-email": 1, "look-around": 1,
  // "Add round" and "Email me a link".
  submit: 2,
};
const controlsAt = (width: number) => ({ ...EVERYWHERE, ...(width < 768 ? { sort: 1, reverse: 1 } : { sort: 7 }) });

describe("assets", () => {
  it("all load from under /nyc-golf/", async () => {
    const page = await open(393);
    const loaded = await page.evaluate(() => performance.getEntriesByType("resource").map((entry) => entry.name));
    // The tab's icon is a file of its own, at the top of the app's path.
    const assets = loaded.filter((name) => name !== `${url}icon.svg`);
    // The script, the styles, the font and the first logos.
    expect(assets.length).toBeGreaterThanOrEqual(4);
    expect(assets.filter((name) => !name.startsWith(`${url}assets/`))).toEqual([]);
    await page.browserContext().close();
  });
});

describe("the live Firebase project", () => {
  // Every other test here loads the page signed out on a computer, and checks that it asks for nothing.
  it("is not reached by a phone either, which only asks for the script that opens Google's window from a tap", async () => {
    const userAgent =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
    const page = await open(393, { userAgent });
    const asked = takeOutsideRequests();
    expect(asked.length).toBeGreaterThan(0);
    for (const { url: address } of asked) expect(address).toMatch(/^https:\/\/apis\.google\.com\/js\/api\.js\?/);
    // Chrome could not find it, so nothing left this computer. open() loads the page twice, and the
    // first time may be cut short before it gets that far.
    await vi.waitFor(() => expect(asked.at(-1)?.error).toBe("net::ERR_NAME_NOT_RESOLVED"), 5000);
    await page.browserContext().close();
  });
});

describe("controls", () => {
  // Phones upright, the last card layout, the first table layout, a phone on its side, a computer.
  it.each([320, 393, 767, 768, 844, 1280])("are all at least 44×44 px and reachable with Tab at %i px wide", async (width) => {
    const page = await open(width, { saved: UNREADABLE });
    await logRound(page);
    const controls = await page.$$eval(CONTROLS, (elements) =>
      elements
        .filter((element) => element.checkVisibility())
        .map((element) => {
          const box = element.getBoundingClientRect();
          const { action } = (element as HTMLElement).dataset;
          const inHeader = element.closest(".site-header") && element.classList[0];
          const kind = action ?? inHeader ?? (element.id || (element instanceof HTMLAnchorElement ? "website" : element.getAttribute("type")) || "");
          // The name in the header is a line of text whose tap area is a taller box over it.
          const over = parseFloat(getComputedStyle(element, "::after").height) || 0;
          return { kind, width: box.width, height: Math.max(box.height, over), tab: (element as HTMLElement).tabIndex };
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
    await page.focus("button.toggle");
    await page.keyboard.press("Space");
    await page.waitForSelector("button.toggle[aria-label^=Played]");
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
    const named = (role: string) => controls.filter((node) => node.role === role).map((node) => node.name);
    expect(named("searchbox")).toEqual(["Search"]);
    expect(named("Date")).toEqual(["Date"]);
    expect(named("textbox")).toEqual(["Or get a sign-in link by email", "Score", "Notes"]);
    expect(named("button")).toEqual(expect.arrayContaining(["Continue with Google", "Email me a link", "Skip signing in, just poke around"]));
    expect(named("combobox")).toEqual(["Drive", "All-in cost", ...(width < 768 ? ["Sort by"] : [])]);
    // Chrome falls back to a field's placeholder, which disappears on typing, so each needs a label.
    const unlabelled = await page.$$eval("input:not([type=file]), select", (fields) =>
      fields.filter((field) => !field.labels?.length && !field.hasAttribute("aria-label")).map((field) => field.id),
    );
    expect(unlabelled).toEqual([]);
    await page.browserContext().close();
  });
});

describe("layout", () => {
  it("shows cards below 768 px and the table from 768 px, following the width", async () => {
    const page = await open(767);
    const layout = () =>
      page.evaluate(() => ({
        cards: document.querySelectorAll("li.card").length,
        rows: document.querySelectorAll("tr.course").length,
        sortBar: document.querySelector("#sort")?.checkVisibility(),
        sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      }));
    expect(await layout()).toEqual({ cards: 50, rows: 0, sortBar: true, sideways: false });
    await page.setViewport({ width: 768, height: 800 });
    await page.waitForSelector("tr.course");
    expect(await layout()).toEqual({ cards: 0, rows: 50, sortBar: false, sideways: false });
    await page.browserContext().close();
  });
});

describe("the look", () => {
  const scrollsSideways = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

  it.each([320, 640, 768, 844, 960, 1280])("fits the window at %i px wide, also when the browser's text is set larger", async (width) => {
    const page = await open(width, { saved: { "nyc-golf-record-v1": JSON.stringify(LEFT) } });
    await logRound(page);
    expect(await page.$$(".past .rounds li")).toHaveLength(1);
    expect(await scrollsSideways(page)).toBe(false);
    // The table has a scrolling box of its own, which it only needs once the text is larger.
    expect(await page.$$eval(".table-wrap", (boxes) => boxes.filter((box) => box.scrollWidth > box.clientWidth).length)).toBe(0);
    for (const size of ["20px", "24px"]) {
      await page.evaluate((fontSize) => (document.documentElement.style.fontSize = fontSize), size);
      expect(await scrollsSideways(page), size).toBe(false);
    }
    await page.browserContext().close();
  });

  it.each([320, 360, 393])("keeps every course's name clear of its rank at %i px wide, also when the text is larger", async (width) => {
    const page = await open(width);
    for (const size of ["16px", "20px", "24px"]) {
      const covered = await page.evaluate((fontSize) => {
        document.documentElement.style.fontSize = fontSize;
        return [...document.querySelectorAll("li.card")].flatMap((card) => {
          const [name, rank] = [card.querySelector(".name") as Element, card.querySelector(".rank") as Element];
          const words = document.createRange();
          words.selectNodeContents(name);
          return words.getBoundingClientRect().right > rank.getBoundingClientRect().left ? [name.textContent] : [];
        });
      }, size);
      expect(covered, size).toEqual([]);
    }
    await page.browserContext().close();
  });

  it("keeps the played button's size when it is pressed", async () => {
    const page = await open(393);
    const width = () => page.$eval("button.toggle", (button) => button.getBoundingClientRect().width);
    const before = await width();
    await page.click("button.toggle");
    await page.waitForSelector("button.toggle[aria-label^=Played]");
    expect(await width()).toBe(before);
    await page.browserContext().close();
  });

  it("keeps an open course and a half-typed round when the theme is switched", async () => {
    const page = await open(393);
    await page.click("button.name");
    await page.type("#round-notes", "half typed");
    await page.click("#round-notes");
    await page.click(".theme-switch");
    expect(await page.$eval("#round-notes", (field) => (field as HTMLInputElement).value)).toBe("half typed");
    await page.browserContext().close();
  });

  it.each([320, 639, 640, 768, 1280])("draws every tile 4:3 and every logo whole and no larger than 84×60 px at %i px wide", async (width) => {
    const page = await open(width);
    // Every logo is loaded, not only those near the window.
    await page.$$eval("img", (images) =>
      Promise.all(images.map((image) => {
        image.loading = "eager";
        return image.decode();
      })),
    );
    const result = await page.evaluate(() => {
      const box = (element: Element) => element.getBoundingClientRect();
      const tiles = [...document.querySelectorAll(".tile")].map(box);
      const listed = [...document.querySelectorAll("[data-part=list] .tile")].map((tile) => Math.round(box(tile).width));
      const wall = [...document.querySelectorAll("[data-part=wall] li")].map((tile) => Math.round(box(tile).top));
      const images = [...document.querySelectorAll("img")];
      return {
        tiles: tiles.length,
        misshapen: tiles.filter((tile) => Math.abs(tile.width / tile.height - 4 / 3) > 0.02).length,
        listedWidths: new Set(listed).size,
        inFirstRow: wall.filter((top) => top === wall[0]).length,
        tooLarge: images.filter((image) => box(image).width > 84.1 || box(image).height > 60.1).length,
        stretched: images.filter((image) => getComputedStyle(image).objectFit !== "contain").length,
      };
    });
    expect(result).toEqual({ tiles: 100, misshapen: 0, listedWidths: 1, inFirstRow: width < 640 ? 5 : 10, tooLarge: 0, stretched: 0 });
    await page.browserContext().close();
  });

  it.each([320, 393, 640, 1280])("keeps the title and intro clear of the landscape at %i px wide", async (width) => {
    const page = await open(width);
    const gap = await page.evaluate(() => {
      const bounds = (selector: string) => (document.querySelector(selector) as Element).getBoundingClientRect();
      return bounds(".landscape").top - bounds(".intro").bottom;
    });
    expect(gap).toBeGreaterThanOrEqual(0);
    await page.browserContext().close();
  });
});

describe("the browser's own parts", () => {
  it("keeps the record over a reload, under keys that start with nyc-golf-record-v1, and the theme under shared-theme", async () => {
    const page = await open(1280, { saved: UNREADABLE });
    // Sorting, filtering and searching save nothing.
    await page.click("[data-sort=drive]");
    await page.click("[data-sort=rank]");
    await page.click("[data-action=region]:nth-child(2)");
    await page.type("#search", "black");
    await logRound(page);
    const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
    const before = await theme();
    await page.click(".theme-switch");
    expect(await theme()).not.toBe(before);
    await page.reload({ waitUntil: "load" });
    expect(await theme()).not.toBe(before);
    expect(await page.$eval("tr.course", (row) => row.textContent)).toContain("1 rd · best 88");
    const keys = await page.evaluate(() => Object.keys(localStorage).sort());
    expect(keys).toHaveLength(3);
    expect(keys[0]).toBe("nyc-golf-record-v1");
    expect(keys[1]).toMatch(/^nyc-golf-record-v1-corrupt-\d{4}-\d{2}-\d{2}T/);
    expect(keys[2]).toBe("shared-theme");
    // Firebase keeps nothing under names of its own here. Its two IndexedDB databases are named in SPEC.md.
    expect(await page.evaluate(() => Object.keys(sessionStorage))).toEqual([]);
    await page.browserContext().close();
  });

  it("leaves the record as it is to the byte while looking around, and never shows a control for changing it", async () => {
    // As the first version of the app saved it, and spaced in a way no version does, so any rewriting shows.
    const record = '{ "version": 1, "courses": { "bethpage-black": { "played": true, "rounds": [{ "date": "2026-10-01", "score": 88, "notes": "" }] } } }';
    const page = await open(393);
    await page.evaluate((text) => {
      localStorage.setItem("nyc-golf-record-v1", text);
      localStorage.setItem("nyc-golf-browse-v1", "1");
    }, record);
    // Looks at the page each time it is drawn, from the first time on.
    await page.evaluateOnNewDocument(() => {
      const seen = { frames: 0, controls: 0 };
      Object.assign(window, { seen });
      const look = () => {
        seen.frames += 1;
        seen.controls += document.querySelectorAll("[data-action=toggle], [data-action=google], .round-form, .del").length;
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    const stored = () => page.evaluate(() => localStorage.getItem("nyc-golf-record-v1"));
    for (let visit = 0; visit < 2; visit++) {
      await page.reload({ waitUntil: "networkidle0" });
      await page.click("button.name");
      expect(await page.$eval(".rounds li", (row) => row.textContent)).toContain("88");
      const { frames, controls } = await page.evaluate(() => (window as unknown as { seen: { frames: number; controls: number } }).seen);
      expect(frames).toBeGreaterThan(5);
      expect(controls).toBe(0);
      expect(await stored()).toBe(record);
    }
    await page.click("[data-action=sign-in]");
    await page.waitForSelector("button.toggle");
    expect(await stored()).toBe(record);
    expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(["nyc-golf-record-v1"]);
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
    await page.click("button.toggle");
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
      courses: { "bethpage-black": { played: true, rounds: [{ id: expect.stringMatching(/^[0-9a-f]{32}$/), date: today, score: 88, notes: "" }] } },
    });
    await page.browserContext().close();
  });
});

describe("regional map", () => {
  const markers = (page: Page) => page.$$eval(".map-marker", (buttons) =>
    buttons.flatMap((el) => (el.getAttribute("data-ids") ?? "").split(" ")).sort(),
  );
  const count = (page: Page) => page.$eval("[data-part=count]", (el) => el.textContent);
  const previewText = (page: Page) => page.$eval(".map-preview", (el) => el.textContent);
  const all = COURSES.map((course) => course.id).sort();

  it.each([320, 390, 768, 1280])("fits all 50 just once, with reachable controls at %i px", async (width) => {
    const page = await open(width);
    const mapAssets = () => page.evaluate(() =>
      performance.getEntriesByType("resource").map(({ name }) => name).filter((name) => name.includes("/assets/regional-map-")),
    );
    expect(await mapAssets()).toEqual([]);
    const shortcut = "[data-action=map-shortcut]";
    expect(await page.$eval(shortcut, (el) => el.getBoundingClientRect().bottom)).toBeLessThan(800);
    await page.click(shortcut);
    await page.waitForSelector(".map-marker");
    expect(await mapAssets()).toHaveLength(1);
    expect((await mapAssets())[0]).toMatch(new RegExp("^" + url + "assets/"));
    expect(await page.evaluate(() => document.activeElement?.id)).toBe("courses-heading");
    expect(await page.$eval(".map-canvas", (el) => el.getBoundingClientRect().top)).toBeLessThan(400);
    expect(await markers(page)).toEqual(all);
    expect(await page.$(".map-group")).not.toBeNull();
    expect(await page.$eval(".map-origin", (el) => el.getAttribute("aria-label"))).toBe("NYC, starting point");
    expect(await previewText(page)).toContain("Weekend drive from NYC");
    expect(await previewText(page)).not.toMatch(/Grand Central|Saturday|Sunday|ZIP/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    const problems = await page.$$eval(".course-map button, .course-map a", (controls) => controls.flatMap((el) => {
      if (!el.checkVisibility()) return [];
      const box = el.getBoundingClientRect();
      const label = el.getAttribute("aria-label") || el.textContent;
      if (!label?.trim() || box.width < 43.9 || box.height < 43.9 || (el as HTMLElement).tabIndex < 0) return [el.outerHTML];
      return [];
    }));
    expect(problems).toEqual([]);
    const before = await page.$$eval(".map-marker", (els) => els.map((el) => el.getAttribute("data-ids")));
    await page.focus(".map-group");
    await page.keyboard.press("Enter");
    expect(await page.$$eval(".map-marker", (els) => els.map((el) => el.getAttribute("data-ids")))).not.toEqual(before);
    expect(await count(page)).toBe("50 of 50 courses");
    await page.click(".map-fit");
    expect(await markers(page)).toEqual(all);
    await page.browserContext().close();
  });

  // Phones on their side, from the smallest to the widest that still has its preview below the map.
  it.each([[568, 320], [667, 375], [844, 390], [956, 440]])("leaves room to swipe back to the filters on a %i × %i touchscreen, even with no results", async (width, height) => {
    const page = await open(width);
    await page.setViewport({ width, height, hasTouch: true });
    await page.waitForSelector("[data-action=google]:enabled");
    await page.type("#search", "missing course");
    await page.tap("[data-action=map-shortcut]");
    await page.waitForSelector(".map-fit");
    await page.$eval(".map-canvas", (el) => el.scrollIntoView({ block: "start" }));
    const top = await page.evaluate(() => window.scrollY);
    const edges = await page.$eval(".map-canvas", (el) => {
      const box = el.getBoundingClientRect();
      return [box.left, innerWidth - box.right];
    });
    expect(Math.min(...edges)).toBeGreaterThanOrEqual(44);
    await page.touchscreen.touchStart(28, 60);
    for (let y = 80; y <= 260; y += 20) await page.touchscreen.touchMove(28, y);
    await page.touchscreen.touchEnd();
    await page.waitForFunction((start) => window.scrollY < start - 80, { timeout: 1500 }, top);
    expect(await count(page)).toBe("0 of 50 courses");
    await page.browserContext().close();
  });

  it("follows a finger that started on a sign while the page re-renders, then shows the new record", async () => {
    const page = await open(390);
    await page.setViewport({ width: 390, height: 800, hasTouch: true });
    await page.type("#search", "Bethpage Black");
    await page.tap("[data-action=map-shortcut]");
    await page.waitForSelector(".map-marker");
    const at = (selector: string) => page.evaluate((found) => {
      const { x, y, width, height } = document.querySelector(found)!.getBoundingClientRect();
      return { x: x + width / 2, y: y + height / 2 };
    }, selector);
    const sign = await at(".map-marker");
    await page.touchscreen.touchStart(sign.x, sign.y);
    await page.touchscreen.touchMove(sign.x - 10, sign.y);
    // What another tab or a sync does: the saved record changes, and the page is brought up to date.
    await page.evaluate(() => {
      const newValue = JSON.stringify({ version: 1, courses: { "bethpage-black": { played: true } } });
      localStorage.setItem("nyc-golf-record-v1", newValue);
      window.dispatchEvent(new StorageEvent("storage", { key: "nyc-golf-record-v1", newValue }));
    });
    expect(await page.$eval("#played-heading", (el) => el.textContent)).toContain("1 of 50 played");
    for (const moved of [20, 40, 60]) await page.touchscreen.touchMove(sign.x - moved, sign.y);
    expect((await at(".map-marker")).x).toBeCloseTo(sign.x - 60, 0);
    await page.touchscreen.touchEnd();
    await page.waitForSelector(".map-played", { timeout: 1500 });
    expect((await at(".map-played")).x).toBeCloseTo(sign.x - 60, 0);
    // The next swipe above the map scrolls the page and leaves the map where it is.
    const [top, before] = [await page.evaluate(() => window.scrollY), await at(".map-marker")];
    const above = await at("#courses-heading");
    await page.touchscreen.touchStart(above.x, above.y);
    for (const moved of [20, 60, 100, 140]) await page.touchscreen.touchMove(above.x, above.y + moved);
    await page.touchscreen.touchEnd();
    await page.waitForFunction((start) => window.scrollY < start - 80, { timeout: 1500 }, top);
    expect((await at(".map-marker")).x).toBe(before.x);
    await page.browserContext().close();
  });

  it("keeps the signs on the land when one of two fingers is lifted", async () => {
    const page = await open(390);
    await page.setViewport({ width: 390, height: 800, hasTouch: true });
    await page.tap("[data-action=map-shortcut]");
    await page.waitForSelector(".map-marker");
    const { x, y } = await page.evaluate(() => document.querySelector(".map-canvas")!.getBoundingClientRect().toJSON() as DOMRect);
    const dot = () => page.evaluate(() => document.querySelector(".map-origin")!.getBoundingClientRect().x);
    const start = await dot();
    const pan = await page.touchscreen.touchStart(x + 200, y + 380);
    for (const moved of [10, 30, 50]) await pan.move(x + 200 - moved, y + 380);
    await pan.end();
    const first = await page.touchscreen.touchStart(x + 100, y + 380);
    const second = await page.touchscreen.touchStart(x + 200, y + 380);
    for (const moved of [5, 10, 15]) {
      await first.move(x + 100 - moved, y + 380);
      await second.move(x + 200 - moved, y + 380);
    }
    await second.end();
    const held = await dot();
    expect(held).toBeLessThan(start - 40);
    // The last finger's lift redraws the signs where they belong, so they must have been there already.
    await first.end();
    expect(await dot()).toBeCloseTo(held, 0);
    await page.browserContext().close();
  });

  it("marks a shared site as played only when every matching layout has been", async () => {
    const saved = (...ids: string[]) => ({
      "nyc-golf-record-v1": JSON.stringify({ version: 1, courses: Object.fromEntries(ids.map((id) => [id, { played: true }])) }),
    });
    for (const [ids, played] of [[["bethpage-black"], false], [["bethpage-black", "bethpage-red"], true]] as const) {
      const page = await open(390, { saved: saved(...ids) });
      await page.type("#search", "Bethpage");
      await page.click("[data-action=map]");
      await page.waitForSelector(".map-site");
      const sign = await page.evaluate(() => ({
        played: document.querySelector(".map-site")!.classList.contains("map-played"),
        fill: getComputedStyle(document.querySelector(".map-site span")!).backgroundColor,
        pin: getComputedStyle(document.querySelector("[data-action=map]")!).backgroundColor,
      }));
      expect(sign.played).toBe(played);
      expect(sign.fill === sign.pin).toBe(played);
      await page.browserContext().close();
    }
  });

  it("announces ranks and status and keeps a keyboard pan across List without filtering", async () => {
    const page = await open(390);
    await page.click("[data-action=map-shortcut]");
    await page.waitForSelector(".map-marker");
    const tree = await page.accessibility.snapshot();
    const buttons = (node: SerializedAXNode): string[] =>
      node.role === "button" ? [node.name ?? ""] : (node.children ?? []).flatMap(buttons);
    const names = buttons(tree!);
    expect(names).toContain("#7 The Architects Golf Club, Still to play");
    expect(names).toContain("Fit results");
    expect(names.some((name) => name.includes("Zoom in.") && name.includes("#6 Bethpage Red, Still to play"))).toBe(true);
    // Showing the map redraws it once more a moment later, so find and measure the dot in one task.
    const x = () => page.evaluate(() => document.querySelector(".map-origin")!.getBoundingClientRect().x);
    const before = await x();
    await page.focus(".map-canvas");
    await page.keyboard.press("ArrowRight");
    const moved = await x();
    expect(moved).toBeCloseTo(before - 80, 0);
    await page.click("[data-part=list-tab]");
    expect(await page.$$("button.name")).toHaveLength(50);
    expect(await page.$$(".map-marker")).toHaveLength(0);
    await page.click("[data-action=map]");
    expect(await x()).toBe(moved);
    await page.click(".map-fit");
    expect(await x()).toBe(before);
    await page.browserContext().close();
  });

  it("synchronizes drive and price filters, including the zero-result recovery", async () => {
    const page = await open(390);
    await page.select("#max-drive", "60");
    await page.select("#max-cost", "150");
    const ids = await page.$$eval("button.name", (els) => els.map((el) => el.getAttribute("data-id")).sort());
    expect(ids).toHaveLength(10);
    await page.click("[data-action=map]");
    await page.waitForSelector(".map-marker");
    expect(await markers(page)).toEqual(ids);
    expect(await count(page)).toBe("10 of 50 courses · 3 more with no all-in cost");
    await page.click("[data-action=clear-drive]");
    await page.click("[data-action=map-filters]");
    await page.select("#max-cost", "75");
    expect(await count(page)).toBe("0 of 50 courses · 17 more with no all-in cost");
    expect(await markers(page)).toEqual([]);
    await page.click("[data-action=clear-budget]");
    expect(await markers(page)).toEqual(all);
    for (const [minutes, expected] of [[45, 6], [60, 16], [75, 32]] as const) {
      await page.select("#max-drive", String(minutes));
      expect(await markers(page)).toHaveLength(expected);
    }
    await page.click("[data-part=list-tab]");
    expect(await page.$$("button.name")).toHaveLength(32);
    await page.browserContext().close();
  });

  it("keeps a shared site's layout, editor and draft across details, theme and breakpoint changes", async () => {
    const page = await open(390);
    await page.type("#search", "Bethpage");
    await page.click("[data-action=map]");
    await page.waitForSelector(".map-site");
    await page.focus(".map-site");
    await page.keyboard.press("Enter");
    expect(await page.$$("[data-action=map-course]")).toHaveLength(2);
    await page.click('[data-action=map-course][data-id="bethpage-red"]');
    const text = await previewText(page);
    for (const word of ["#6", "Bethpage Red", "$53", "$84", "45–55 min", "NYC drive", "NYC resident on foot"]) expect(text).toContain(word);
    expect(text).not.toMatch(/Grand Central|Saturday|Sunday|ZIP/);
    await page.click("[data-action=map-details]");
    expect(await page.$eval(".name[aria-expanded=true]", (el) => el.textContent)).toContain("Bethpage Red");
    await page.type("#round-notes", "Back nine");
    await page.click("[data-action=back-to-map]");
    expect(await page.evaluate(() => document.activeElement?.getAttribute("data-action"))).toBe("map-details");
    await page.click(".theme-switch");
    await page.setViewport({ width: 768, height: 800 });
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    await page.click("[data-action=map-details]");
    await page.waitForSelector("table #round-notes");
    expect(await page.$$(".round-form")).toHaveLength(1);
    expect(await page.$eval("#round-notes", (el) => (el as HTMLInputElement).value)).toBe("Back nine");
    expect(await page.$eval("#search", (el) => (el as HTMLInputElement).value)).toBe("Bethpage");
    expect(await page.evaluate(() => localStorage.getItem("nyc-golf-record-v1"))).toBeNull();
    await page.browserContext().close();
  });

  it("lets a guest narrow a shared site to the unplayed layout without touching saved bytes", async () => {
    const record = JSON.stringify({ version: 1, courses: { "bethpage-black": { played: true } } });
    const page = await open(320);
    await page.evaluate((value) => {
      localStorage.setItem("nyc-golf-record-v1", value);
      localStorage.setItem("nyc-golf-browse-v1", "1");
    }, record);
    await page.reload();
    await page.type("#search", "Bethpage");
    await page.click("[data-action=map]");
    await page.waitForSelector(".map-site");
    await page.click("[data-action=status][data-value=todo]");
    expect(await markers(page)).toEqual(["bethpage-red"]);
    await page.click(".map-marker");
    expect(await previewText(page)).toContain("Still to play");
    await page.click("[data-action=map-close]");
    expect(await page.evaluate(() => document.activeElement?.matches(".map-marker"))).toBe(true);
    await page.click("[data-action=status][data-value=played]");
    expect(await markers(page)).toEqual(["bethpage-black"]);
    await page.click(".map-played");
    await page.click("[data-action=map-details]");
    expect(await page.$$(".round-form, [data-action=toggle], .del")).toEqual([]);
    expect(await page.evaluate(() => localStorage.getItem("nyc-golf-record-v1"))).toBe(record);
    await page.browserContext().close();
  });

  it("keeps List and the search usable when the lazy map request fails", async () => {
    const page = await open(390);
    await page.setRequestInterception(true);
    let offline = true;
    page.on("request", (request) => {
      if (offline && request.url().includes("/assets/regional-map-")) void request.abort();
      else void request.continue();
    });
    await page.type("#search", "Bethpage");
    await page.click("[data-action=map]");
    await page.waitForSelector("[data-action=map-retry]", { visible: true });
    await page.click("[data-part=map-error] [data-action=list]");
    expect(await count(page)).toBe("2 of 50 courses");
    expect(await page.$$("button.name")).toHaveLength(2);
    offline = false;
    await page.click("[data-action=map]");
    await page.click("[data-action=map-retry]");
    await page.waitForSelector(".map-site", { timeout: 2000 });
    expect(await markers(page)).toEqual(["bethpage-black", "bethpage-red"]);
    await page.browserContext().close();
  });
});
