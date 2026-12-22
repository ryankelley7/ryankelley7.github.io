// @vitest-environment jsdom
// Course text is rendered as text. The real courses hold no HTML, so this swaps in one that does.
import { expect, it, vi } from "vitest";
import { mountApp } from "./app";
import { MemoryStorage } from "./test-helpers";

const { attack } = vi.hoisted(() => ({ attack: `"><img src=x onerror='alert(1)'>&amp;` }));

vi.mock("./courses", () => ({
  COURSES: [
    {
      rank: 1, id: attack, name: attack, town: attack, region: attack, access: attack, holes: 18, drive: 10,
      miles: 5, yards: null, slope: null, lists: attack, url: `https://example.com/${attack}`, note: attack,
    },
  ],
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
    wide: { matches: wide, addEventListener: () => undefined },
  });
  const name = root.querySelector<HTMLElement>("button.name");
  expect(name?.textContent).toBe(attack);
  name?.click();
  expect(root.querySelector("img")).toBeNull();
  // The town and the access type: a line each on a card, one line in the table.
  expect([...root.querySelectorAll(".town")].map((line) => line.textContent).join(" · ")).toBe(`${attack} · ${attack}`);
  expect(root.querySelector(".stats")?.textContent).toContain(`${attack}, 10m`);
  expect(root.querySelector('[data-part="region"]')?.textContent).toContain(`${attack} 0/1`);
  expect(root.querySelector("button.toggle")?.getAttribute("aria-label")).toBe(`Mark played: ${attack}`);
  const details = [...root.querySelectorAll(".info dd")].map((value) => value.textContent);
  expect(details).toEqual([attack, "–", "10m · 5 mi from Greenpoint (no traffic)", `${attack} · 18 holes`, attack, `example.com/${attack}`]);
  expect(root.querySelector(".site-link")?.getAttribute("href")).toBe(`https://example.com/${attack}`);
});
