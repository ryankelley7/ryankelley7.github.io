import { describe, expect, it } from "vitest";
import prototypeSource from "../prototype/courses.js?raw";
import { COURSES } from "./courses";
import { GRAND_CENTRAL } from "./trips";
import { VISITS } from "./visits";

describe("courses", () => {
  it("has unique ids", () => {
    expect(new Set(COURSES.map((course) => course.id)).size).toBe(COURSES.length);
  });

  it("has ranks 1 to 50 with no gaps, then the courses with none", () => {
    expect(COURSES.map((course) => course.rank)).toEqual(
      COURSES.map((_, index) => (index < 50 ? index + 1 : null)),
    );
    expect(COURSES).toHaveLength(205);
  });

  it("ranks only courses on a published list, at most 2 hours from Grand Central on a Saturday", () => {
    for (const course of COURSES.filter(({ rank }) => rank !== null)) {
      expect(course.lists, course.id).not.toBeNull();
      expect(GRAND_CENTRAL[course.id]?.[0], course.id).toBeLessThanOrEqual(120);
    }
  });

  it("leaves Knoll West out of the top 50, and says why, because public weekend play is not confirmed", () => {
    const knoll = COURSES.find(({ id }) => id === "knoll-west");
    expect(knoll?.rank).toBeNull();
    expect(knoll?.note).toContain("not confirmed");
  });

  it("gives every course a name, town, region, access type and link", () => {
    for (const course of COURSES) {
      for (const text of [course.name, course.town, course.region, course.access]) expect(text.trim(), course.id).not.toBe("");
      expect(course.holes, course.id).toBeGreaterThanOrEqual(18);
      expect(course.url, course.id).toMatch(/^https?:\/\/[^/]+/);
    }
  });

  it("keeps every id the prototype had, because saved records are keyed by it", () => {
    const old = [...prototypeSource.matchAll(/"id": ?"([^"]+)"/g)].map(([, id]) => id);
    expect(old).toHaveLength(50);
    const ids = new Set(COURSES.map(({ id }) => id));
    expect(old.filter((id) => !ids.has(id as string))).toEqual([]);
  });
});

describe("visits", () => {
  it("cover exactly the courses in the list", () => {
    expect(Object.keys(VISITS).sort()).toEqual(COURSES.map(({ id }) => id).sort());
  });

  it("give a price above 0 and its source, or none at all", () => {
    const priced = Object.entries(VISITS).flatMap(([id, visit]) => (visit?.price ? [{ id, price: visit.price }] : []));
    expect(priced).toHaveLength(139);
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
