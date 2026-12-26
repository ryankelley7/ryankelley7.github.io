// The production build, which is what GitHub Pages serves: before the live addresses are in, and after.
import { readFileSync } from "node:fs";
import type { Server } from "node:http";
import { fileURLToPath } from "node:url";
import type { Browser, Page } from "puppeteer-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildPage, count, find, launchChrome, reads, serve } from "./browser";

const root = fileURLToPath(new URL("..", import.meta.url));
let closed: Map<string, Buffer>;
let live: Map<string, Buffer>;
let files: Map<string, Buffer>;
let server: Server;
let origin: string;
let browser: Browser;

beforeAll(async () => {
  [closed, live, browser] = await Promise.all([buildPage({}, { "./live": "tests/no-addresses.ts" }), buildPage({}, { "./live": "tests/made-up-addresses.ts" }), launchChrome()]);
  ({ server, origin } = await serve(() => files));
}, 60_000);
afterAll(async () => {
  await browser?.close();
  server?.closeAllConnections();
  server?.close();
});

/** Opens one of the builds, and notes everything it asks for. */
async function open(build: Map<string, Buffer>, hash = "", size?: { width: number; height: number }): Promise<{ page: Page; asked: string[] }> {
  files = build;
  const page = await (await browser.createBrowserContext()).newPage();
  page.setDefaultTimeout(5_000);
  const asked: string[] = [];
  page.on("request", (request) => asked.push(request.url()));
  if (size) await page.setViewport(size);
  await page.goto(`${origin}/cinevenn/${hash}`, { waitUntil: "networkidle0" });
  return { page, asked };
}
const text = (build: Map<string, Buffer>, ending: string) => [...build].filter(([name]) => name.endsWith(ending)).map(([, content]) => content.toString()).join("\n");

describe("without the live addresses", () => {
  it("says that CineVenn isn't open yet, and offers no sign-in", async () => {
    const { page, asked } = await open(closed);
    await reads(page, "CineVenn isn't open yet.");
    // It still says what CineVenn is.
    await find(page, "region", "How it works").wait();
    expect(await page.$$eval("main button, main input, main form", (all) => all.length)).toBe(0);
    expect(asked.filter((url) => !url.startsWith(`${origin}/cinevenn/`))).toEqual([]);
    // Firebase isn't even loaded.
    expect(asked.filter((url) => /firebase/.test(url))).toEqual([]);
  });
});

describe("with the live addresses", () => {
  it("offers Google's window, and asks another computer for nothing before it is pressed", async () => {
    const { page, asked } = await open(live);
    await find(page, "button", "Continue with Google").wait();
    expect(await count(page, "textbox", "Test account email")).toBe(0);
    expect(asked.some((url) => /firebase/.test(url))).toBe(true);
    expect(asked.filter((url) => !url.startsWith(`${origin}/cinevenn/`))).toEqual([]);
  });

  it.each(["", "#/invite/some-code", "?invite=some-code&apiKey=key&mode=signIn"])("R21: has both ways to sign in on a small phone without scrolling, at /cinevenn/%s", async (hash) => {
    const { page } = await open(live, hash, { width: 375, height: 667 });
    const place = (role: string, name: string) => find(page, role, name).map((element) => element.getBoundingClientRect().toJSON() as DOMRect).wait();
    const google = await place("button", "Continue with Google");
    const field = await place("textbox", "Or get a sign-in link by email");
    const send = await place("button", "Email me a link");
    expect(google.bottom).toBeLessThanOrEqual(field.top);
    expect(send.bottom).toBeLessThanOrEqual(667);
  });
});

describe("the files", () => {
  it("load from the app's own path only", () => {
    const html = text(live, ".html");
    const linked = [...html.matchAll(/<(?:link|script|img)[^>]*\s(?:href|src)="([^"]+)"/g)].map(([, url]) => url);
    const styled = [...text(live, ".css").matchAll(/url\(["']?([^"')]+)/g)].map(([, url]) => url);
    expect(linked).toEqual(expect.arrayContaining(["/cinevenn/icon.svg", "/cinevenn/tmdb.svg"]));
    expect(styled).toHaveLength(1);
    for (const url of [...linked, ...styled]) expect(url).toMatch(/^\/cinevenn\//);
    expect(text(live, ".css")).not.toContain("@import");
  });

  it("have the shared header, and set the theme before anything is drawn", () => {
    const html = text(live, ".html");
    expect(html).toMatch(/<body><header class="site-header">/);
    expect(html).toContain("</span>CineVenn</span><button");
    expect(html.split("</head>")[0]).toMatch(/<script>[^<]*shared-theme/);
  });

  it("carry the font's licence beside the font", () => {
    expect(live.get("assets/bebas-neue-OFL.txt")?.toString()).toBe(readFileSync(`${root}src/fonts/bebas-neue-OFL.txt`, "utf8"));
    expect([...live.keys()].filter((name) => /\.woff2$/.test(name))).toEqual([expect.stringMatching(/bebas-neue/)]);
  });

  it("never call TMDB, and never use the app's first name", () => {
    const everything = [...live.values()].map(String).join("\n");
    expect(everything).not.toContain("api.themoviedb.org");
    expect(everything).not.toMatch(/\bflix\b/i);
  });

  it("start without Firebase, which is by far the largest part", () => {
    const first = /<script type="module"[^>]* src="\/cinevenn\/([^"]+)"/.exec(text(live, ".html"))?.[1] ?? "";
    expect(live.get(first)?.byteLength).toBeLessThan(80_000);
    expect([...live.keys()].filter((name) => /firebase/.test(name))).toHaveLength(1);
  });
});
