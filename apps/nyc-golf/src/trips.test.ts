import { describe, expect, it } from "vitest";
import { COURSES } from "./courses";
import { DRIVES, allIn, driveRange, golfCost, planTrips, type Drive } from "./trips";

describe("the drives", () => {
  it("are there for exactly the courses in the list, and are sensible", () => {
    expect(Object.keys(DRIVES).sort()).toEqual(COURSES.map(({ id }) => id).sort());
    for (const [id, drive] of Object.entries(DRIVES)) {
      expect(drive, id).toHaveLength(4);
      const [sat, sun, miles, tolls] = drive;
      expect(Math.min(sat, sun), id).toBeGreaterThan(0);
      // Nothing here is faster than 65 miles an hour door to door, or over $90 in tolls.
      expect((miles / 2 / Math.min(sat, sun)) * 60, id).toBeLessThanOrEqual(65);
      expect(tolls, id).toBeGreaterThanOrEqual(0);
      expect(tolls, id).toBeLessThanOrEqual(9000);
    }
  });

  it("are shown as a range around both days, 10 or 15 minutes wide and never over 1.5 hours", () => {
    const range = (sat: number, sun: number) => driveRange([sat, sun, 1, 0]);
    expect(range(53, 49)).toEqual([45, 55]);
    expect(range(73, 66)).toEqual([65, 75]);
    expect(range(28, 28)).toEqual([20, 30]);
    expect(range(90, 90)).toEqual([80, 90]);
    for (const { id, range: [least, most] } of planTrips(COURSES)) {
      const [sat, sun] = DRIVES[id] as Drive;
      expect([10, 15], id).toContain(most - least);
      expect(least, id).toBeLessThanOrEqual(Math.min(sat, sun));
      expect(most, id).toBeGreaterThanOrEqual(Math.max(sat, sun));
      expect(most, id).toBeLessThanOrEqual(90);
    }
  });
});

describe("costs", () => {
  const drive: Drive = [53, 49, 56, 2000];

  it("add tolls and gas to the golf, and split only those", () => {
    // 56 miles is 2 gallons, or $7.16.
    expect(allIn(80, drive)).toBeCloseTo(107.16);
    expect(allIn(80, drive, 2)).toBeCloseTo(93.58);
    expect(allIn(80, drive, 4)).toBeCloseTo(86.79);
  });

  it("use the price on foot, or with a cart where there is none on foot", () => {
    expect(golfCost("bethpage-red")).toBe(53);
    expect(golfCost("pound-ridge")).toBe(265);
    expect(golfCost("ballyowen")).toBeNull();
  });

  it("are null without a price, never 0", () => {
    const trip = (id: string) => planTrips(COURSES).find((course) => course.id === id);
    expect(trip("ballyowen")).toMatchObject({ drive: 73, cost: null });
    expect(trip("bethpage-black")?.cost).toBeCloseTo(116.2, 0);
  });
});
