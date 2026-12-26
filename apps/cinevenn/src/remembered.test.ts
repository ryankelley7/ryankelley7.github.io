import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { skipsOf } from "./remembered";

const kept = new Map<string, string>();
beforeEach(() => {
  kept.clear();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  });
});
afterEach(() => vi.unstubAllGlobals());

it("R5: remembers the skips of each person apart, and what another tab adds", () => {
  const [olive, tab, ben] = [skipsOf("olive"), skipsOf("olive"), skipsOf("ben")];
  olive.add(1);
  tab.add(2);
  olive.add(3);
  olive.add(1);
  expect(tab.all()).toEqual([2, 3, 1]);
  expect(ben.all()).toEqual([]);
  tab.remove(3);
  expect(olive.all()).toEqual([2, 1]);
  olive.remove(2);
  olive.remove(1);
  expect(kept.size).toBe(0);
});

it("R5: forgets the oldest of more than 1,000 skips", () => {
  const skips = skipsOf("olive");
  for (let id = 1; id <= 1_001; id += 1) skips.add(id);
  expect(skips.all()).toHaveLength(1_000);
  expect(skips.all()).not.toContain(1);
  expect(skips.all().at(-1)).toBe(1_001);
});

it("R5: leaves out what isn't a movie's id, which the API would refuse", () => {
  kept.set("cinevenn-skipped-olive", "7,,x,-1,2.5,8");
  expect(skipsOf("olive").all()).toEqual([7, 8]);
});

it("R5: goes on without remembering in a browser that keeps nothing", () => {
  vi.stubGlobal("localStorage", undefined);
  const skips = skipsOf("olive");
  skips.add(1);
  expect(skips.all()).toEqual([]);
});
