// @vitest-environment jsdom
// Course text is rendered as text. The real courses hold no HTML, so this swaps in one that does.
import { expect, it, vi } from "vitest";
import { mountApp } from "./app";
import { MemoryStorage } from "./test-helpers";

const { attack } = vi.hoisted(() => ({ attack: `"><img src=x onerror='alert(1)'>&amp;` }));

vi.mock("./courses", () => ({
  COURSES: [
    {
      rank: 1, id: attack, name: attack, town: attack, region: attack, access: attack, holes: 18, yards: null, slope: null, lists: attack, url: `https://example.com/${attack}`, note: attack,
    },
  ],
}));
vi.mock("./grand-central.json", () => ({ default: { [attack]: [10, 9, 5, 600] } }));
vi.mock("./visits", () => ({
  CHECKED: "today",
  VISITS: {
    [attack]: {
      price: { walk: 50, ride: null, from: "course", dated: attack, source: `https://example.com/${attack}` },
      basis: attack, book: `https://example.com/${attack}`, window: attack, limits: attack, residents: attack,
      singles: attack, season: attack, checkIn: attack, stay: attack, who: attack,
    },
  },
}));

it.each([
  ["cards", false],
  ["the table", true],
])("escapes every course field in %s", (_, wide) => {
  document.body.innerHTML = '<main id="app"></main>';
  const root = document.getElementById("app") as HTMLElement;
  mountApp(root, {
    storage: () => new MemoryStorage(),
    now: () => new Date(),
    confirm: () => true,
    alert: () => undefined,
    download: () => undefined,
    loadDrives: () => Promise.reject(new Error("No file.")),
    wide: { matches: wide, addEventListener: () => undefined },
  });
  const name = root.querySelector<HTMLElement>("button.name");
  expect(name?.textContent).toBe(attack);
  name?.click();
  expect(root.querySelector("img")).toBeNull();
  // The town and the access type: a line each on a card, one line in the table.
  expect([...root.querySelectorAll(".town")].map((line) => line.textContent).join(" · ")).toBe(`${attack} · ${attack} · golf $50`);
  expect(root.querySelector(".stats")?.textContent).toContain(`${attack}, 10m`);
  expect(root.querySelector('[data-part="region"]')?.textContent).toContain(`${attack} 0/1`);
  expect(root.querySelector("button.toggle")?.getAttribute("aria-label")).toBe(`Mark played: ${attack}`);
  const details = [...root.querySelectorAll(".info dd")].map((value) => value.textContent);
  const link = `example.com/${attack}`;
  expect(details).toEqual([
    attack,
    "–",
    `${attack} · 18 holes`,
    "About 10m on Saturday, 9m on Sunday from Grand Central · 5 mi round trip",
    `$50 walking${attack}`,
    "$6 tolls, $0.64 gas, round trip",
    "$57 on your own · $53 each for two sharing the drive · $52 each for four",
    `The course, ${attack}. Checked today.${link}`,
    ...Array<string>(8).fill(attack),
    link,
    attack,
    link,
  ]);
  const links = [...root.querySelectorAll(".site-link")].map((site) => site.getAttribute("href"));
  expect(links).toEqual(Array(3).fill(`https://example.com/${attack}`));
});
