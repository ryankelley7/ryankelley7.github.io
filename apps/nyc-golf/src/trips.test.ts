import { describe, expect, it } from "vitest";
import { COURSES } from "./courses";
import { MemoryStorage } from "./test-helpers";
import { GRAND_CENTRAL, ORIGIN_KEY, allIn, golfCost, originChoice, planTrips, readDrives, zipArea, type Drive } from "./trips";
import { SAME_AS, ZIPS } from "./zips";

// Every table the site serves, by ZIP code.
const FILES = import.meta.glob<string>("../public/drives/*.json", { eager: true, query: "?raw", import: "default" });
const tables = Object.entries(FILES).map(([path, text]) => ({ zip: path.replace(/^.*\/|\.json$/g, ""), data: JSON.parse(text) as unknown }));
const ids = COURSES.map(({ id }) => id).sort();

describe("the drive tables", () => {
  it("are there for every ZIP code area, and only for those", () => {
    expect(ZIPS).toHaveLength(177);
    expect(tables.map(({ zip }) => zip).sort()).toEqual([...ZIPS].sort());
    for (const [zip, area] of Object.entries(SAME_AS)) {
      expect(zip).toMatch(/^1[01]\d{3}$/);
      expect(ZIPS).toContain(area);
    }
  });

  it("hold one sensible drive or null for every course", () => {
    for (const { zip, data } of [...tables, { zip: "Grand Central", data: GRAND_CENTRAL }]) {
      const table = readDrives(data, COURSES);
      if (!table) throw new Error(`${zip} is not usable.`);
      expect(Object.keys(table).sort(), zip).toEqual(ids);
      const missing = Object.keys(table).filter((id) => table[id] === null);
      expect(missing.sort(), zip).toEqual(["atlantis", "montauk-downs"]);
      const odd = Object.entries(table).filter(([, drive]) => {
        if (!drive) return false;
        const [sat, sun, miles, tolls] = drive;
        // Nothing here is faster than 65 miles an hour door to door, over 4 hours away or over $90 in tolls.
        return Math.max(sat, sun) > 240 || (miles / 2 / Math.min(sat, sun)) * 60 > 65 || tolls > 9000;
      });
      expect(odd, zip).toEqual([]);
    }
  });

  it("are refused when a course is missing or a drive is not one", () => {
    const good = Object.fromEntries(COURSES.map(({ id }) => [id, [60, 50, 80, 1200]]));
    expect(readDrives(good, COURSES)).toBe(good);
    expect(readDrives({ ...good, ballyowen: undefined }, COURSES)).toBeNull();
    for (const bad of [[60, 50, 80], [60, 50, 80, "12"], [0, 50, 80, 1200], [60, 50, -1, 1200], {}, 5]) {
      expect(readDrives({ ...good, ballyowen: bad }, COURSES), JSON.stringify(bad)).toBeNull();
    }
    for (const bad of [null, [], "x", 3]) expect(readDrives(bad, COURSES)).toBeNull();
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

  it("are null without a price or a drive, never 0", () => {
    const trip = (id: string) => planTrips(COURSES, GRAND_CENTRAL, "sat").find((course) => course.id === id);
    expect(trip("ballyowen")).toMatchObject({ drive: 73, cost: null });
    expect(trip("montauk-downs")).toMatchObject({ drive: null, cost: null });
    expect(trip("bethpage-black")?.cost).toBeCloseTo(116.2, 0);
  });

  it("follow the day only through the drive", () => {
    const [sat, sun] = (["sat", "sun"] as const).map((day) => planTrips(COURSES, GRAND_CENTRAL, day)[0]);
    expect([sat?.drive, sun?.drive]).toEqual([53, 49]);
    expect(sat?.cost).toBe(sun?.cost);
  });
});

describe("the starting point", () => {
  it("is a New York City ZIP code, or one of a single building there", () => {
    expect(zipArea(" 11222 ")).toBe("11222");
    const [building = "", area] = Object.entries(SAME_AS)[0] ?? [];
    expect(zipArea(building)).toBe(area);
    for (const typed of ["", "1122", "07030", "99999", "constructor", "Greenpoint"]) expect(zipArea(typed), typed).toBeNull();
  });

  it("is kept under the app's own key, and anything unusable counts as Grand Central", () => {
    const storage = new MemoryStorage();
    const choice = originChoice(() => storage);
    expect(choice.read()).toBeNull();
    choice.save("11222");
    expect(storage.getItem(ORIGIN_KEY)).toBe("11222");
    expect(choice.read()).toBe("11222");
    storage.setItem(ORIGIN_KEY, "90210");
    expect(choice.read()).toBeNull();
    choice.save(null);
    expect(storage.length).toBe(0);
  });

  it("does without storage", () => {
    const choice = originChoice(() => {
      throw new Error("No storage.");
    });
    expect(() => choice.save("11222")).not.toThrow();
    expect(choice.read()).toBeNull();
  });
});
