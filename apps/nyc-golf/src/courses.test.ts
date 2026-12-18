import { describe, expect, it } from "vitest";
import prototypeSource from "../prototype/courses.js?raw";
import { COURSES } from "./courses";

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

  it("matches prototype/courses.js field for field", () => {
    // The prototype declares `const COURSES = [ ...JSON objects... ];` with a trailing comma.
    const json = prototypeSource
      .slice(prototypeSource.indexOf("["), prototypeSource.lastIndexOf("]") + 1)
      .replace(/,\s*\]$/, "]");
    expect(COURSES).toStrictEqual(JSON.parse(json));
  });
});
