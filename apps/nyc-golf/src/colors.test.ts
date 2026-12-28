import { colorLiterals, contrast, parseColors } from "shared/colors.js";
import baseCss from "shared/base.css?raw";
import controlsCss from "shared/controls.css?raw";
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

  // What shared/README.md promises for the shared colours, which this app gives values of its own.
  it.each([
    ["text", ["bg", "card", "stripe"]],
    ["muted", ["bg", "card", "stripe", "band"]],
    ["accent", ["bg", "card", "stripe"]],
    ["on-accent", ["accent"]],
    ["text", ["map-land", "map-water"]],
    ["muted", ["map-land", "map-water"]],
    ["map-ocean", ["map-land", "map-water"]],
    ["board", ["tile-light", "plate", "pin"]],
    ["error-text", ["error-bg", "bg", "card"]],
    ["warning-text", ["warning-bg"]],
  ])("%s has a contrast of at least 4.5:1 on %s", (text, behind) => {
    for (const surface of behind) expect(contrast(color(text), color(surface)), surface).toBeGreaterThanOrEqual(4.5);
  });

  it.each(["edge", "accent", "text"])("%s, as a control's edge or a focus ring, has a contrast of at least 3:1 everywhere", (line) => {
    for (const surface of ["bg", "card", "stripe", "error-bg", "warning-bg"]) {
      expect(contrast(color(line), color(surface)), surface).toBeGreaterThanOrEqual(3);
    }
  });

  it.each([
    ["the title and intro at the top of the sky", "text", "sky-top"],
    ["the title and intro at the bottom of the sky", "text", "sky-bottom"],
    ["initials on a logo tile", "accent", "tile-initials"],
    ["words on the scoreboard, the header and the table's head", "board-text", "board"],
    ["secondary words there, and initials before the course is played", "board-muted", "board"],
    ["a number on its plate, and initials once the course is played", "plate-text", "plate"],
    ["the chosen filter", "on-pin", "pin"],
  ])("%s have a contrast of at least 4.5:1", (_, text, background) => {
    expect(contrast(color(text), color(background))).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    ["the ring around a played logo, and a focus ring, on the scoreboard", "pin", "board"],
    ["a number's plate, on the scoreboard", "plate", "board"],
    ["a slope bar, on a card", "accent", "card"],
    ["a slope bar, in every other row of the table", "accent", "stripe"],
    ["the filled part of a slope bar, on the rest of it", "accent", "rule"],
  ])("%s has a contrast of at least 3:1", (_, mark, background) => {
    expect(contrast(color(mark), color(background))).toBeGreaterThanOrEqual(3);
  });

  it.each(["map-land", "map-water"])("map signs, controls, selection and focus stand out on %s", (background) => {
    for (const edge of ["muted", "map-selection", "accent", theme === "light" ? "board" : "tile-light"]) {
      expect(contrast(color(edge), color(background)), edge).toBeGreaterThanOrEqual(3);
    }
  });

  it.each([...Object.entries(REGION_COLORS), ["All regions", "--region-all"]])("%s's flag has a contrast of at least 3:1 on its chip, chosen or not", (_, name) => {
    for (const chip of ["card", "pin"]) expect(contrast(color(name.slice(2)), color(chip)), chip).toBeGreaterThanOrEqual(3);
  });
});

describe("the app's own colours", () => {
  it("keep the logo tiles the same in both themes", () => {
    for (const tile of ["tile-light", "tile-dark"]) expect(own.light[tile]).toBe(own.dark[tile]);
  });

  it("give every shared colour but those of the notices a value of its own, and define none twice", () => {
    const kept = Object.keys(shared.light).filter((name) => own.light[name] === undefined);
    expect(kept).toEqual(["error-bg", "error-text", "warning-bg", "warning-text"]);
    const names = [...colorsCss.matchAll(/^\s*--([\w-]+):/gm)].map(([, name]) => name);
    expect(new Set(names).size).toBe(names.length);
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
    const text = [...Object.values(sources), controlsCss].join("\n");
    const defined = [...colorsCss.matchAll(/^\s*--([\w-]+):/gm)].map(([, name = ""]) => name);
    const known = new Set([...defined, ...[...baseCss.matchAll(/--([\w-]+):/g)].map(([, name = ""]) => name)]);
    for (const name of defined) expect(text.split(new RegExp(`--${name}(?![\\w-])`)).length, name).toBeGreaterThan(2);
    const used = [...text.matchAll(/var\(--([\w-]+)\)/g)].map(([, name = ""]) => name);
    expect(used.filter((name) => !known.has(name))).toEqual([]);
  });
});
