import { describe, expect, it } from "vitest";
import prototypeSource from "../prototype/courses.js?raw";
import { COURSES, type Course } from "./courses";

// Website links corrected since the port. prototype/ is reference material and keeps the old ones.
const CORRECTED_URLS = new Map([
  // The old link, oldbridgegolfclub.com, is a course of the same name in Danville, KY.
  ["old-bridge", "https://www.obnjgolf.com"],
]);

describe("courses", () => {
  it("has unique ids", () => {
    expect(new Set(COURSES.map((course) => course.id)).size).toBe(COURSES.length);
  });

  it("has ranks 1 to 50 with no gaps", () => {
    expect(COURSES.map((course) => course.rank).sort((a, b) => a - b)).toEqual(
      Array.from({ length: 50 }, (_, i) => i + 1),
    );
  });

  it("gives every course a name, town, region and drive time", () => {
    for (const course of COURSES) {
      expect(course.name.trim(), course.id).not.toBe("");
      expect(course.town.trim(), course.id).not.toBe("");
      expect(course.region.trim(), course.id).not.toBe("");
      expect(course.drive, course.id).toBeGreaterThan(0);
    }
  });

  it("matches prototype/courses.js field for field, apart from corrected website links", () => {
    // The prototype declares `const COURSES = [ ...JSON objects... ];` with a trailing comma.
    const json = prototypeSource
      .slice(prototypeSource.indexOf("["), prototypeSource.lastIndexOf("]") + 1)
      .replace(/,\s*\]$/, "]");
    const expected = (JSON.parse(json) as Course[]).map((course) => ({
      ...course,
      url: CORRECTED_URLS.get(course.id) ?? course.url,
    }));
    expect(COURSES).toStrictEqual(expected);
  });
});
