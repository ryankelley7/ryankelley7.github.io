// The drive to each course from NYC, and what the whole trip costs. The drives are estimates, prepared
// in advance from Grand Central, as SPEC.md describes.

import type { Course } from "./courses";
import drives from "./drives.json";
import { VISITS } from "./visits";

/** Saturday minutes, Sunday minutes, round-trip miles and round-trip tolls in cents. */
export type Drive = readonly [sat: number, sun: number, miles: number, tolls: number];

/** A course with its drive and what the trip costs. */
export interface Trip extends Course {
  /** Minutes on a Saturday, the slower day. The page never shows it, only the range around it. */
  drive: number;
  /** The least and most minutes the page gives for a weekend morning. */
  range: DriveRange;
  /** The all-in cost for one person, or null when the price is not known. */
  cost: number | null;
}

export type DriveRange = readonly [least: number, most: number];

const DOLLARS_PER_GALLON = 3.58;
const MILES_PER_GALLON = 28;

// A test checks that this file has one sensible drive for every course.
export const DRIVES = drives as unknown as Readonly<Record<string, Drive>>;

/** Both days' estimates rounded outwards to 5 minutes, and at least 10 minutes apart. */
export function driveRange([sat, sun]: Drive): DriveRange {
  const most = Math.ceil(Math.max(sat, sun) / 5) * 5;
  return [Math.min(Math.floor(Math.min(sat, sun) / 5) * 5, most - 10), most];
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

export function planTrips(courses: readonly Course[]): Trip[] {
  return courses.map((course) => {
    const drive = DRIVES[course.id];
    if (!drive) throw new Error(`${course.id} has no drive.`);
    const golf = golfCost(course.id);
    return { ...course, drive: drive[0], range: driveRange(drive), cost: golf === null ? null : allIn(golf, drive) };
  });
}
