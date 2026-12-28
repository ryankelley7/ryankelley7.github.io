import { describe, expect, it } from "vitest";
import { COURSES } from "./courses";
import { LOCATIONS } from "./locations";

describe("regional locations", () => {
  it("has one point in the NYC region for every ranked id and no past courses", () => {
    expect(Object.keys(LOCATIONS).sort()).toEqual(COURSES.map(({ id }) => id).sort());
    for (const { id } of COURSES) {
      const point = LOCATIONS[id];
      expect(point?.site.trim(), id).toBeTruthy();
      expect(point?.lat, id).toBeGreaterThan(40);
      expect(point?.lat, id).toBeLessThan(42);
      expect(point?.lng, id).toBeGreaterThan(-75.5);
      expect(point?.lng, id).toBeLessThan(-72.5);
    }
  });

  it("groups layouts at the same facility, without merging neighbors in the same town", () => {
    const sites = new Map<string, string[]>();
    const points = new Map<string, string>();
    for (const { id } of COURSES) {
      const position = LOCATIONS[id];
      if (!position) throw new Error(id);
      const { site, lat, lng } = position;
      const key = `${lat},${lng}`;
      if (points.has(site)) expect(points.get(site)).toBe(key);
      points.set(site, key);
      sites.set(site, [...(sites.get(site) ?? []), id]);
    }
    expect(new Set(points.values()).size).toBe(47);
    expect(Object.fromEntries([...sites].filter(([, ids]) => ids.length > 1))).toEqual({
      Bethpage: ["bethpage-black", "bethpage-red"],
      "Crystal Springs": ["crystal-springs", "crystal-springs-wild-turkey"],
      "Mercer Oaks": ["mercer-oaks-west", "mercer-oaks-east"],
    });
  });
});
