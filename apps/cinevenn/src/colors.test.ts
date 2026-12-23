import { colorLiterals, contrast, parseColors } from "shared/colors.js";
import baseCss from "shared/base.css?raw";
import { describe, expect, it } from "vitest";
import icon from "../public/icon.svg?raw";
import colorsCss from "./colors.css?raw";

const shared = parseColors(baseCss);
const styles = import.meta.glob<string>(["./*.css", "!./colors.css"], { eager: true, query: "?raw", import: "default" });
const code = import.meta.glob<string>(["./**/*.ts", "!./**/*.test.ts"], { eager: true, query: "?raw", import: "default" });
const page = import.meta.glob<string>("../index.html", { eager: true, query: "?raw", import: "default" });

describe.each(["light", "dark"] as const)("in the %s theme", (theme) => {
  const color = (name: string) => shared[theme][name] ?? "";

  it.each([
    ["the pressed mark Want to watch", "on-accent", "accent"],
    ["the pressed mark Seen", "warning-text", "warning-bg"],
    ["the pressed mark Not interested", "error-text", "error-bg"],
    ["the card's stamps", "accent", "card"],
    ["the card's stamps", "warning-text", "card"],
    ["the card's stamps", "error-text", "card"],
    ["the pages in the bar", "muted", "card"],
    ["the page that is showing, in the bar", "accent", "card"],
    ["the credits", "muted", "bg"],
  ])("%s have a contrast of at least 4.5:1", (_, text, background) => {
    expect(contrast(color(text), color(background))).toBeGreaterThanOrEqual(4.5);
  });

  it("R19: the mark's two circles and what they share have a contrast of at least 3:1", () => {
    for (const circle of ["accent", "warning-text"]) for (const around of ["bg", "card"]) expect(contrast(color(circle), color(around))).toBeGreaterThanOrEqual(3);
  });

  it("R19: the tab's icon has the colours of the mark", () => {
    const [light, dark] = icon.split("@media (prefers-color-scheme: dark)") as [string, string];
    const fill = (name: string) => new RegExp(`\\.${name} { fill: (#\\w+) }`).exec(theme === "light" ? light : dark)?.[1];
    expect([fill("one"), fill("two"), fill("both")]).toEqual([color("accent"), color("warning-text"), color("bg")]);
  });
});

describe("colours", () => {
  it("R16: are written out nowhere but in colors.css", () => {
    expect(Object.keys(styles)).toEqual(expect.arrayContaining(["./styles.css", "./swipe.css", "./welcome.css"]));
    for (const [file, css] of Object.entries(styles)) expect(colorLiterals(css), file).toEqual([]);
    expect(Object.keys(code).length).toBeGreaterThan(25);
    for (const [file, source] of Object.entries({ ...code, ...page })) {
      expect(source.match(/#[0-9a-f]{6}\b|\b(?:rgb|hsl|oklch|color)a?\(/gi), file).toBeNull();
      for (const [, name, value] of source.matchAll(/\b(style|fill|stroke|stop-color)="([^"]*)"/g)) expect(colorLiterals(`${name}: ${value}`), file).toEqual([]);
    }
  });

  it("are all used, and every one used is defined", () => {
    const text = [...Object.values(styles), ...Object.values(code), colorsCss].join("\n");
    const names = (css: string) => [...css.matchAll(/--([\w-]+):/g)].map(([, name = ""]) => name);
    for (const name of names(colorsCss)) expect(text, name).toContain(`var(--${name})`);
    const known = new Set([...names(baseCss), ...names(text)]);
    expect([...text.matchAll(/var\(--([\w-]+)\)/g)].map(([, name = ""]) => name).filter((name) => !known.has(name))).toEqual([]);
  });
});
