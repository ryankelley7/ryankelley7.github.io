import { colorLiterals, contrast, parseColors } from "shared/colors.js";
import baseCss from "shared/base.css?raw";
import { describe, expect, it } from "vitest";
import icon from "../public/icon.svg?raw";
import colorsCss from "./colors.css?raw";

const [shared, own] = [parseColors(baseCss), parseColors(colorsCss)];
const styles = import.meta.glob<string>(["./*.css", "!./colors.css"], { eager: true, query: "?raw", import: "default" });
const code = import.meta.glob<string>(["./**/*.ts", "!./**/*.test.ts"], { eager: true, query: "?raw", import: "default" });
const page = import.meta.glob<string>("../index.html", { eager: true, query: "?raw", import: "default" });

describe.each(["light", "dark"] as const)("in the %s theme", (theme) => {
  const color = (name: string) => own[theme][name] ?? shared[theme][name] ?? "";

  it.each([
    ["words on the page", "text", "bg"],
    ["words on a card", "text", "card"],
    ["words on a ticket", "text", "ticket"],
    ["secondary words on the page", "muted", "bg"],
    ["secondary words on a card", "muted", "card"],
    ["secondary words on a ticket", "muted", "ticket"],
    ["links on the page", "accent", "bg"],
    ["links on a card", "accent", "card"],
    ["links on a ticket", "accent", "ticket"],
    ["the chosen filter", "bg", "text"],
    ["the header", "velvet-text", "velvet"],
    ["the header's link", "velvet-muted", "velvet"],
    ["the name on the welcome page", "gold", "velvet"],
    ["the letters on a sign", "board-text", "board"],
    ["the pressed mark Want to watch", "on-accent", "accent"],
    ["the pressed mark Seen", "seen", "seen-bg"],
    ["the pressed mark Not interested", "no", "no-bg"],
    ["the card's stamps", "accent", "card"],
    ["the card's stamps", "seen", "card"],
    ["the card's stamps", "no", "card"],
    ["the pages in the bar", "muted", "card"],
    ["the page that is showing, in the bar", "accent", "card"],
    ["the credits", "muted", "bg"],
  ])("%s have a contrast of at least 4.5:1", (_, text, background) => {
    expect(contrast(color(text), color(background))).toBeGreaterThanOrEqual(4.5);
  });

  it("the edges of controls have a contrast of at least 3:1", () => {
    for (const around of ["bg", "card"]) expect(contrast(color("edge"), color(around))).toBeGreaterThanOrEqual(3);
  });

  it("R19: the mark's two circles and the velvet that they share have a contrast of at least 3:1", () => {
    for (const circle of ["gold", "velvet-text"]) for (const around of ["velvet", "velvet-fold"]) expect(contrast(color(circle), color(around))).toBeGreaterThanOrEqual(3);
  });

  it("R19: the tab's icon has the colours of the mark", () => {
    const fill = (name: string) => new RegExp(`\\.${name} { fill: (#\\w+) }`).exec(icon)?.[1];
    expect([fill("one"), fill("two"), fill("both")]).toEqual([color("gold"), color("velvet-text"), color("velvet")]);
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
