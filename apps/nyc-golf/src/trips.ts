// The drive to each course from the chosen starting point, and what the whole trip costs. The drives
// are estimates, prepared in advance, as SPEC.md describes.

import type { Course } from "./courses";
import grandCentral from "./grand-central.json";
import { VISITS } from "./visits";
import { SAME_AS, ZIPS } from "./zips";

export type Day = "sat" | "sun";

/** Saturday minutes, Sunday minutes, round-trip miles and round-trip tolls in cents. */
export type Drive = readonly [sat: number, sun: number, miles: number, tolls: number];

/** The drives from one starting point, by course id. Null where there is no estimate. */
export type DriveTable = Readonly<Record<string, Drive | null>>;

/** A course with what depends on the day and the starting point. */
export interface Trip extends Course {
  /** Minutes on the chosen day, or null with no estimate. */
  drive: number | null;
  /** The all-in cost for one person, or null when the price or the drive is not known. */
  cost: number | null;
}

/** The chosen ZIP code, or absent when the trip starts from Grand Central. */
export const ORIGIN_KEY = "nyc-golf-origin-v1";

const DOLLARS_PER_GALLON = 3.58;
const MILES_PER_GALLON = 28;

/** A table read from a file, or null when it does not hold one usable drive or null for every course. */
export function readDrives(data: unknown, courses: readonly Course[]): DriveTable | null {
  if (typeof data !== "object" || data === null) return null;
  const table = new Map(Object.entries(data));
  const usable = (drive: unknown) =>
    drive === null ||
    (Array.isArray(drive) && drive.length === 4 && drive.every((n) => Number.isFinite(n) && n >= 0) && drive[0] > 0 && drive[1] > 0);
  return courses.every(({ id }) => usable(table.get(id))) ? (data as DriveTable) : null;
}

// The build checks this file like every other table, in trips.test.ts.
export const GRAND_CENTRAL = grandCentral as unknown as DriveTable;

/** The ZIP code whose table to use for what was typed, or null outside New York City. */
export function zipArea(typed: string): string | null {
  const zip = typed.trim();
  return ZIPS.includes(zip) ? zip : (Object.hasOwn(SAME_AS, zip) && SAME_AS[zip]) || null;
}

/** What a round costs on foot, or with a cart where there is no price on foot. Null with no price. */
export function golfCost(id: string): number | null {
  const price = VISITS[id]?.price;
  return price ? (price.walk ?? price.ride) : null;
}

export const fuelCost = (miles: number): number => (miles / MILES_PER_GALLON) * DOLLARS_PER_GALLON;

/** One person's share of the trip: all of the golf, and an equal part of the tolls and fuel. */
export function allIn(golf: number, [, , miles, tolls]: Drive, people = 1): number {
  return golf + (tolls / 100 + fuelCost(miles)) / people;
}

export function planTrips(courses: readonly Course[], table: DriveTable, day: Day): Trip[] {
  return courses.map((course) => {
    const drive = table[course.id] ?? null;
    const golf = golfCost(course.id);
    return {
      ...course,
      drive: drive && drive[day === "sat" ? 0 : 1],
      cost: drive && golf !== null ? allIn(golf, drive) : null,
    };
  });
}

export interface OriginChoice {
  /** The saved ZIP code, or null for Grand Central, which also stands for anything unusable. */
  read(): string | null;
  save(zip: string | null): void;
}

/** Without storage, the choice lasts until the page is closed. */
export function originChoice(storage: () => Storage): OriginChoice {
  return {
    read() {
      try {
        const zip = storage().getItem(ORIGIN_KEY);
        return zip !== null && zipArea(zip) !== null ? zip : null;
      } catch {
        return null;
      }
    },
    save(zip) {
      try {
        if (zip === null) storage().removeItem(ORIGIN_KEY);
        else storage().setItem(ORIGIN_KEY, zip);
      } catch {
        // The page itself still knows.
      }
    },
  };
}
