import { describe, expect, it } from "vitest";
import prototypeSource from "../prototype/courses.js?raw";
import { COURSES } from "./courses";
import { PAST_COURSES } from "./past-courses";
import { DRIVES } from "./trips";
import { VISITS } from "./visits";

describe("courses", () => {
  it("has unique ids", () => {
    expect(new Set(COURSES.map((course) => course.id)).size).toBe(COURSES.length);
  });

  it("has ranks 1 to 50 with no gaps", () => {
    expect(COURSES.map((course) => course.rank)).toEqual(Array.from({ length: 50 }, (_, index) => index + 1));
  });

  it("ranks only courses on a published list, at most 1.5 hours away on either day", () => {
    for (const { id, lists } of COURSES) {
      expect(lists, id).toMatch(/Golf/);
      expect(Math.max(...(DRIVES[id] ?? [Infinity]).slice(0, 2)), id).toBeLessThanOrEqual(90);
    }
  });

  it("leaves Knoll West out, because public weekend play there is not confirmed", () => {
    expect(COURSES.some(({ id }) => id === "knoll-west")).toBe(false);
    expect(PAST_COURSES["knoll-west"]).toBeDefined();
  });

  it("gives every course a name, town, region, access type and link", () => {
    for (const course of COURSES) {
      for (const text of [course.name, course.town, course.region, course.access]) expect(text.trim(), course.id).not.toBe("");
      expect(course.holes, course.id).toBeGreaterThanOrEqual(18);
      expect(course.url, course.id).toMatch(/^https?:\/\/[^/]+/);
    }
  });

  it("still knows every id the prototype had, in the list or among those that left it, because saved records are keyed by it", () => {
    const old = [...prototypeSource.matchAll(/"id": ?"([^"]+)"/g)].map(([, id]) => id);
    expect(old).toHaveLength(50);
    const ids = new Set([...COURSES.map(({ id }) => id), ...Object.keys(PAST_COURSES)]);
    expect(old.filter((id) => !ids.has(id as string))).toEqual([]);
  });
});

describe("courses that have left the list", () => {
  it("keep a name and a town, and are not also in the list", () => {
    // All 205 courses the app has ever listed.
    expect(Object.keys(PAST_COURSES)).toHaveLength(155);
    for (const [id, course] of Object.entries(PAST_COURSES)) {
      expect(course?.name.trim() && course.town.trim(), id).toBeTruthy();
      expect(COURSES.some((listed) => listed.id === id), id).toBe(false);
    }
  });
});

describe("visits", () => {
  it("cover exactly the courses in the list", () => {
    expect(Object.keys(VISITS).sort()).toEqual(COURSES.map(({ id }) => id).sort());
  });

  it("give a price above 0 and its source, or none at all", () => {
    const priced = Object.entries(VISITS).flatMap(([id, visit]) => (visit?.price ? [{ id, price: visit.price }] : []));
    expect(priced).toHaveLength(33);
    for (const { id, price } of priced) {
      const amounts = [price.walk, price.ride].filter((amount) => amount !== null);
      expect(amounts.length, id).toBeGreaterThan(0);
      for (const amount of amounts) {
        expect(amount, id).toBeGreaterThan(10);
        expect(amount, id).toBeLessThan(600);
      }
      if (price.walk !== null && price.ride !== null) expect(price.ride, id).toBeGreaterThan(price.walk);
      expect(price.source, id).toMatch(/^https:\/\//);
    }
  });
});
