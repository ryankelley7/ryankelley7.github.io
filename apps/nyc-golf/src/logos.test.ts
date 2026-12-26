// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { COURSES, type Course } from "./courses";
import { LOGO_URLS, WITHOUT_LOGO, initials, logoOf, logoTile } from "./logos";

// Each file as a data: URL, which says how large the file is.
const INLINED = import.meta.glob<string>("./logos/*", { eager: true, query: "?inline", import: "default" });
const sizes = Object.entries(INLINED).map(([file, url]) => {
  const base64 = url.slice(url.indexOf(",") + 1);
  return { file, bytes: (base64.length * 3) / 4 - (base64.match(/=*$/)?.[0].length ?? 0) };
});

const course = (name: string) => {
  const found = COURSES.find((candidate) => candidate.name === name);
  if (!found) throw new Error(`No course is named ${name}`);
  return found;
};

describe("logo files", () => {
  it("cover the top 50 except those listed as having none", () => {
    const top = COURSES.filter((candidate) => candidate.rank !== null);
    expect(top.filter((candidate) => logoOf(candidate) === null).map((candidate) => candidate.id).sort()).toEqual(
      [...WITHOUT_LOGO].sort(),
    );
  });

  it("are all used", () => {
    const used = new Set(COURSES.map((candidate) => logoOf(candidate)?.url));
    expect(Object.entries(LOGO_URLS).filter(([, url]) => !used.has(url))).toEqual([]);
    expect(Object.keys(INLINED).sort()).toEqual(Object.keys(LOGO_URLS).sort());
  });

  it("are at most 18 KB each and 540 KB together", () => {
    expect(sizes.filter(({ bytes }) => bytes === 0 || bytes > 18_000)).toEqual([]);
    expect(sizes.reduce((total, { bytes }) => total + bytes, 0)).toBeLessThanOrEqual(540_000);
  });

  it("made for a dark background are those the spec names, less any taken out since", () => {
    const made = [
      "Bally's Golf Links at Ferry Point",
      "Bel-Aire",
      "Casperkill",
      "Centennial",
      "Charleston Springs – North",
      "Charleston Springs – South",
      "Harbor Links",
      "Hominy Hill",
      "Howell Park",
      "Pine Brook",
      "Ridgefield",
      "Royce Brook",
      "Shark River",
      "SkyView",
      "The Links at Union Vale",
      "The View at Morgan Hill",
    ].filter((name) => !WITHOUT_LOGO.includes(course(name).id));
    expect(COURSES.filter((candidate) => logoOf(candidate)?.tile === "dark").map((candidate) => candidate.name).sort()).toEqual(made);
  });

  it("of an organisation are shared by the courses it runs", () => {
    const share = (...names: string[]) => new Set(names.map((name) => logoOf(course(name))?.url)).size;
    expect(share("Ballyowen", "Crystal Springs", "Crystal Springs – Wild Turkey")).toBe(1);
    expect(share("Neshanic Valley", "Spooky Brook", "Quail Brook")).toBe(1);
    expect(share("Francis A. Byrne", "Hendricks Field")).toBe(1);
    expect(share("Cherry Creek – The Links", "Cherry Creek – The Woods")).toBe(2);
  });
});

describe("initials", () => {
  it.each([
    ["Bethpage Red", "BR"],
    ["Eisenhower Park – Red", "EP"],
    ["The Links at Union Vale", "LU"],
    ["Bally's Golf Links at Ferry Point", "BL"],
    ["Yale Golf Course", "Ya"],
    ["SkyView", "Sk"],
    ["Cherry Creek – The Links", "CC"],
    ["The Architects Golf Club", "Ar"],
  ])("of %s are %s", (name, expected) => {
    expect(initials(name)).toBe(expected);
  });

  it("exist for every course", () => {
    expect(COURSES.filter(({ name }) => initials(name).length !== 2)).toEqual([]);
  });
});

describe("a tile", () => {
  it("holds the logo on the background it was made for", () => {
    for (const candidate of COURSES) {
      const logo = logoOf(candidate);
      if (!logo) continue;
      const tile = logoTile(document, candidate);
      expect(tile.className).toBe(`tile tile-${logo.tile}`);
      expect(tile.querySelector("img")?.getAttribute("src")).toBe(logo.url);
    }
  });

  it("holds initials when the course has no logo, or its file fails to load", () => {
    expect(logoTile(document, course("Bethpage Red")).outerHTML).toBe(
      '<span aria-hidden="true" class="tile tile-initials">BR</span>',
    );
    const shown = COURSES.find((candidate) => logoOf(candidate) !== null) as Course;
    const tile = logoTile(document, shown);
    tile.querySelector("img")?.dispatchEvent(new Event("error"));
    expect(tile.className).toBe("tile tile-initials");
    expect(tile.textContent).toBe(initials(shown.name));
    expect(tile.querySelector("img")).toBeNull();
  });
});
