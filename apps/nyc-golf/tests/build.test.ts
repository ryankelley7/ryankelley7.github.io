// Checks the built app: what the shared style puts in the page, where the page loads files from and
// how much the look adds to it.
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build, type Rolldown } from "vite";
import { beforeAll, describe, expect, it } from "vitest";
import { LANDSCAPE } from "../src/landscape";

const root = fileURLToPath(new URL("..", import.meta.url));
/** Every file of the build but those copied from public/, by name. */
const files = new Map<string, Uint8Array>();
const text = (name: string) => Buffer.from(files.get(name) ?? "").toString();
const only = (extension: string) => {
  const names = [...files.keys()].filter((name) => name.endsWith(extension));
  if (names.length !== 1) throw new Error(`Expected one ${extension} file, found ${names.length}.`);
  return names[0] as string;
};

beforeAll(async () => {
  const output = (await build({
    root,
    configFile: `${root}vite.config.ts`,
    logLevel: "warn",
    build: { write: false },
  })) as Rolldown.RolldownOutput;
  for (const file of output.output) files.set(file.fileName, Buffer.from(file.type === "chunk" ? file.code : file.source));
}, 60_000);

/** The script the page starts with. Firebase is in one of its own, loaded once the page is on screen. */
const script = () => text(/<script type="module"[^>]* src="\/nyc-golf\/([^"]+)"/.exec(text("index.html"))?.[1] ?? "");

describe("the built page", () => {
  it("has the shared header, with the app's name, and the switch", () => {
    const html = text("index.html");
    expect(html).toMatch(/<body><header class="site-header">/);
    expect(html).toContain('<a class="site-name" href="/">Ryan Kelley</a>');
    expect(html).toContain("</span>NYC Public Golf</span><button");
    expect(html).toContain('class="theme-switch"');
  });

  it("sets the theme in its head, before anything is drawn", () => {
    const head = text("index.html").split("</head>")[0] ?? "";
    expect(head).toMatch(/<script>[^<]*shared-theme/);
  });

  it("loads the font, the styles, the script and the logos from the app's own path only", () => {
    const linked = [...text("index.html").matchAll(/<(?:link|script|img)[^>]*\s(?:href|src)="([^"]+)"/g)].map(([, url]) => url);
    expect(linked).toHaveLength(4);
    const styled = [...text(only(".css")).matchAll(/url\(["']?([^"')]+)/g)].map(([, url]) => url);
    expect(styled).toHaveLength(1);
    const logos = [...script().matchAll(/["'`]([^"'`]+\.webp)["'`]/g)].map(([, url]) => url);
    expect(new Set(logos.filter((url) => !url?.startsWith("./logos/"))).size).toBe(readdirSync(`${root}src/logos`).length);
    for (const url of [...linked, ...styled, ...logos.filter((url) => !url?.startsWith("./logos/"))]) {
      expect(url).toMatch(/^\/nyc-golf\//);
    }
    expect(text(only(".css"))).not.toContain("@import");
  });

  it("keeps the regional outline and Leaflet together in a small, lazy map chunk", () => {
    const name = [...files.keys()].find((key) => /^assets\/regional-map-.*\.js$/.test(key));
    expect(name).toBeDefined();
    const map = text(name!);
    expect(map).toContain("FeatureCollection");
    expect(map).toContain("leaflet-container");
    expect(gzipSync(map).byteLength).toBeLessThanOrEqual(150_000);
    expect(text("index.html")).not.toContain(name!);
    expect(script()).not.toContain("FeatureCollection");
    expect(script()).not.toContain("leaflet-container");
  });

  it("has the app's own title font and no other, with its licence beside it", () => {
    expect(only(".woff2")).toMatch(/^assets\/barlow-condensed-/);
    expect(text("assets/barlow-condensed-OFL.txt")).toBe(readFileSync(`${root}src/fonts/barlow-condensed-OFL.txt`, "utf8"));
  });

  it("adds at most 60 KB for the shared style and the landscape, compressed", () => {
    // The font is compressed already. The page and the styles are counted whole, this app's own included.
    const font = files.get(only(".woff2"))?.byteLength ?? Infinity;
    const rest = [text("index.html"), text(only(".css")), LANDSCAPE].map((source) => gzipSync(source).byteLength);
    expect(rest.reduce((total, bytes) => total + bytes, font)).toBeLessThanOrEqual(60_000);
  });
});
