import { describe, expect, it } from "vitest";
import { markerGroups } from "./marker-groups";

const nyc = { x: 0, y: 0 };
const point = (site: string, x: number, y = 100) => ({ site, x, y });
const black = { ...point("Bethpage", 90), id: "black" };
const red = { ...point("Bethpage", 90), id: "red" };

describe("markers in projected pixels", () => {
  it("groups matching layouts at one site before testing for overlap with other sites", () => {
    const far = { ...point("East Meadow", 20), id: "red-16" };
    const near = { ...far, x: 57 };
    expect(markerGroups([red, far, black], nyc).map((marker) => marker.items)).toEqual([[red, black], [far]]);
    expect(markerGroups([red, near, black], nyc).map((marker) => marker.items)).toEqual([[red, near, black]]);
    expect(markerGroups([red], nyc)[0]?.items).toEqual([red]);
  });

  it("checks the corners of square targets and checks again after moving to a group's centre", () => {
    const items = [point("a", 0, 100), point("b", 42, 142), point("c", 61, 82)];
    expect(markerGroups(items, nyc)).toEqual([{ x: 103 / 3, y: 108, items }]);
  });

  it("keeps 44px buttons clear of one another and the NYC origin, even at a small scale", () => {
    const items = Array.from({ length: 50 }, (_, i) => point(String(i), 17 * (i % 7) - 50, 21 * Math.floor(i / 7) - 50));
    const groups = markerGroups(items, nyc);
    expect(groups.flatMap((group) => group.items).sort((a, b) => +a.site - +b.site)).toEqual(items);
    expect(groups.length).toBeGreaterThan(1);
    for (const [i, group] of groups.entries()) {
      expect(Math.max(Math.abs(group.x), Math.abs(group.y))).toBeGreaterThanOrEqual(32);
      for (const other of groups.slice(i + 1)) {
        const dx = Math.abs(Math.round(group.x) - Math.round(other.x));
        const dy = Math.abs(Math.round(group.y) - Math.round(other.y));
        expect(Math.max(dx, dy)).toBeGreaterThanOrEqual(44);
      }
    }
  });
});
