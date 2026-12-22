import { colorLiterals, contrast, parseColors } from "shared/colors.js";
import baseCss from "shared/base.css?raw";
import { describe, expect, it } from "vitest";
import colorsCss from "./colors.css?raw";
import { REGION_COLORS } from "./regions";

const shared = parseColors(baseCss);
const own = parseColors(colorsCss);

describe.each(["light", "dark"] as const)("in the %s theme", (theme) => {
  const color = (name: string) => {
    const value = own[theme][name] ?? shared[theme][name];
    if (!value) throw new Error(`No colour is named ${name}`);
    return value;
  };

  it.each([
    ["the title and intro at the top of the sky", "text", "sky-top"],
    ["the title and intro at the bottom of the sky", "text", "sky-bottom"],
    ["initials on a logo tile", "accent", "tile-initials"],
    ["initials on the wall before the course is played", "muted", "bg"],
  ])("%s have a contrast of at least 4.5:1", (_, text, background) => {
    expect(contrast(color(text), color(background))).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    ["the ring around a played logo, on the page", "accent", "bg"],
    ["a slope bar, on a card", "accent", "card"],
    ["a slope bar, in the table", "accent", "bg"],
    ["the filled part of a slope bar, on the rest of it", "accent", "rule"],
  ])("%s has a contrast of at least 3:1", (_, mark, background) => {
    expect(contrast(color(mark), color(background))).toBeGreaterThanOrEqual(3);
  });

  it.each(Object.entries(REGION_COLORS))("%s's dot has a contrast of at least 3:1 on its chip", (_, name) => {
    expect(contrast(color(name.slice(2)), color("card"))).toBeGreaterThanOrEqual(3);
  });
});

describe("the app's own colours", () => {
  it("keep the logo tiles the same in both themes", () => {
    for (const tile of ["tile-light", "tile-dark"]) expect(own.light[tile]).toBe(own.dark[tile]);
  });

  it("do not redefine a shared one", () => {
    expect(Object.keys(own.light).filter((name) => name in shared.light)).toEqual([]);
  });

  it("are named nowhere but in colors.css", () => {
    const styles = import.meta.glob<string>(["./*.css", "!./colors.css"], { eager: true, query: "?raw", import: "default" });
    expect(Object.keys(styles)).toContain("./styles.css");
    for (const [file, css] of Object.entries(styles)) expect(colorLiterals(css), file).toEqual([]);

    // Page code names colours in style, fill and stroke attributes, always as variables.
    const code = import.meta.glob<string>(["./*.ts", "!./*.test.ts"], { eager: true, query: "?raw", import: "default" });
    const attributes = Object.values(code).flatMap((source) => [...source.matchAll(/\b(style|fill|stroke)="([^"]*)"/g)]);
    expect(attributes.length).toBeGreaterThan(10);
    for (const [, name, value] of attributes) expect(colorLiterals(`${name}: ${value}`)).toEqual([]);
    for (const [file, source] of Object.entries(code)) expect(source.match(/#[0-9a-f]{6}\b|\b(?:rgb|hsl)a?\(/gi), file).toBeNull();
  });

  it("are all used, and every one used is defined", () => {
    const sources = import.meta.glob<string>(["./*.{ts,css}", "!./*.test.ts"], { eager: true, query: "?raw", import: "default" });
    const text = Object.values(sources).join("\n");
    const defined = [...colorsCss.matchAll(/^\s*--([\w-]+):/gm)].map(([, name = ""]) => name);
    const known = new Set([...defined, ...[...baseCss.matchAll(/--([\w-]+):/g)].map(([, name = ""]) => name)]);
    for (const name of defined) expect(text.split(new RegExp(`--${name}(?![\\w-])`)).length, name).toBeGreaterThan(2);
    const used = [...text.matchAll(/var\(--([\w-]+)\)/g)].map(([, name = ""]) => name);
    expect(used.filter((name) => !known.has(name))).toEqual([]);
  });
});
