// @vitest-environment jsdom
// Tries the remembered sort order without knowing how it was built. tasks.mjs copies this into the golf app.
import { expect, it } from "vitest";
import { mountApp } from "./app";
import { MemoryStorage } from "./test-helpers";

function open(storage: MemoryStorage, canSignIn = false) {
  document.body.innerHTML = '<main id="app"></main>';
  const root = document.getElementById("app") as HTMLElement;
  const wide = { matches: false, addEventListener: () => undefined };
  mountApp(root, { storage: () => storage, now: () => new Date(2026, 11, 17, 9, 30), confirm: () => true, alert: () => undefined, download: () => undefined, wide }, canSignIn);
  return root.querySelector('[data-part="sort"]') as HTMLSelectElement;
}
function choose(sort: HTMLSelectElement, value: string) {
  sort.value = value;
  sort.dispatchEvent(new Event("change", { bubbles: true }));
}
const items = (storage: MemoryStorage) => Object.fromEntries(Array.from({ length: storage.length }, (_, index) => storage.key(index) as string).map((key) => [key, storage.getItem(key)]));

it("remembers", () => {
  const storage = new MemoryStorage();
  choose(open(storage), "name");
  expect(open(storage).value).toBe("name");
});

it("names its key after the app", () => {
  const storage = new MemoryStorage();
  const sort = open(storage);
  const before = Object.keys(items(storage));
  choose(sort, "name");
  const added = Object.keys(items(storage)).filter((key) => !before.includes(key));
  expect(added).not.toEqual([]);
  for (const key of added) expect(key).toMatch(/^nyc-golf-/);
});

it("follows another tab", () => {
  const other = new MemoryStorage();
  choose(open(other), "name");
  const storage = new MemoryStorage();
  const sort = open(storage);
  for (const [key, value] of Object.entries(items(other))) {
    const oldValue = storage.getItem(key);
    if (oldValue === value) continue;
    storage.setItem(key, value as string);
    window.dispatchEvent(new StorageEvent("storage", { key, oldValue, newValue: value }));
  }
  expect(sort.value).toBe("name");
});

it("saves nothing while looking around", () => {
  const storage = new MemoryStorage();
  storage.setItem("nyc-golf-browse-v1", "1");
  const sort = open(storage, true);
  const before = items(storage);
  choose(sort, "name");
  expect(sort.value).toBe("name");
  expect(items(storage)).toEqual(before);
});
