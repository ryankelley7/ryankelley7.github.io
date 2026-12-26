// The course list's logic, kept free of the DOM: filters, search, sorting, stats and the small
// formatting rules the list and details share.

import type { Course, Region } from "./courses";
import { PAST_COURSES } from "./past-courses";
import type { CourseEntry, GolfRecord } from "./record";
import type { DriveRange, Trip } from "./trips";

export type Status = "all" | "todo" | "played";
export type SortKey = "rank" | "name" | "drive" | "cost" | "yards" | "slope" | "record";
export type Direction = 1 | -1;

export interface ListState {
  status: Status;
  /** "all", or a region name. */
  region: string;
  search: string;
  /** The longest drive in minutes, as the page shows it, or null for any. */
  maxDrive: number | null;
  /** The highest all-in cost in dollars, or null for any. */
  maxCost: number | null;
  sort: SortKey;
  dir: Direction;
  /** The course whose details are open. */
  open: string | null;
}

export const SORT_KEYS: readonly SortKey[] = ["rank", "name", "drive", "cost", "yards", "slope", "record"];

export function initialState(): ListState {
  return {
    status: "all",
    region: "all",
    search: "",
    maxDrive: null,
    maxCost: null,
    sort: "rank",
    dir: 1,
    open: null,
  };
}

export function entryOf(record: GolfRecord, id: string): CourseEntry {
  return record.courses[id] ?? { played: false, rounds: [] };
}

/** Case-insensitive, with an en dash read as a hyphen and a curly apostrophe as a straight one. */
export function normalizeText(text: string): string {
  return text.toLowerCase().replaceAll("\u2013", "-").replaceAll("\u2019", "'");
}

/** Whether a course passes every filter and the search together. One with no cost passes no limit on it. */
export function matchesFilters(course: Trip, record: GolfRecord, state: ListState): boolean {
  if (state.maxDrive !== null && course.range[1] > state.maxDrive) return false;
  // The page shows whole dollars, so a cost shown as $150 is within a limit of $150.
  if (state.maxCost !== null && (course.cost === null || Math.round(course.cost) > state.maxCost)) return false;
  const played = entryOf(record, course.id).played;
  if (state.status !== "all" && (state.status === "played") !== played) return false;
  if (state.region !== "all" && course.region !== state.region) return false;
  const query = normalizeText(state.search.trim());
  return normalizeText(`${course.name} ${course.town}`).includes(query);
}

/** A newly chosen sort starts ascending; choosing the active sort again reverses it. */
export function chooseSort(state: ListState, key: SortKey): void {
  state.dir = state.sort === key ? (-state.dir as Direction) : 1;
  state.sort = key;
}

function sortValue(course: Trip, record: GolfRecord, key: SortKey): number | string | null {
  if (key !== "record") return course[key];
  // Played with no rounds sits between unplayed and one round.
  const { played, rounds } = entryOf(record, course.id);
  return rounds.length > 0 ? rounds.length : played ? 0.5 : 0;
}

/**
 * The listed courses, sorted. The open course stays listed even when it no longer matches the
 * filters. Missing values go last in both directions, and ties go to the better rank.
 */
export function listCourses(courses: readonly Trip[], record: GolfRecord, state: ListState): Trip[] {
  return courses
    .filter((course) => course.id === state.open || matchesFilters(course, record, state))
    .sort((a, b) => {
      const x = sortValue(a, record, state.sort);
      const y = sortValue(b, record, state.sort);
      if (x === null || y === null) {
        if (x !== y) return x === null ? 1 : -1;
        return a.rank - b.rank;
      }
      const order = typeof x === "string" && typeof y === "string" ? x.localeCompare(y, "en") : Number(x) - Number(y);
      return order * state.dir || a.rank - b.rank;
    });
}

/** Regions ordered by each one's best-ranked course. */
export function regionsByRank(courses: readonly Course[]): Region[] {
  const best = new Map<Region, number>();
  for (const course of courses) {
    best.set(course.region, Math.min(best.get(course.region) ?? Infinity, course.rank));
  }
  return [...best.keys()].sort((a, b) => (best.get(a) ?? 0) - (best.get(b) ?? 0));
}

/** A course that was in the list and is not now, with what someone saved on it. */
export interface PastEntry {
  name: string;
  town: string;
  entry: CourseEntry;
}

/** The courses someone has played that have left the list, by name. */
export function pastPlayed(record: GolfRecord): PastEntry[] {
  return Object.entries(record.courses)
    .flatMap(([id, entry]) => {
      const course = Object.hasOwn(PAST_COURSES, id) ? PAST_COURSES[id] : undefined;
      return course && entry.played ? [{ ...course, entry }] : [];
    })
    .sort((a, b) => a.name.localeCompare(b.name, "en"));
}

export interface Progress {
  played: number;
  total: number;
  percent: number;
  top10: number;
  top25: number;
  /** Rounds on every course in the list, and on those that have left it. */
  rounds: number;
  /** Courses played that have left the list. */
  past: number;
}

/** Stats over the listed courses, ignoring filters. Only rounds also count courses that have left the list. */
export function progress(courses: readonly Course[], record: GolfRecord): Progress {
  const played = courses.filter((course) => entryOf(record, course.id).played);
  const within = (last: number) => played.filter((course) => course.rank <= last).length;
  const past = pastPlayed(record);
  const entries = [...courses.map((course) => entryOf(record, course.id)), ...past.map(({ entry }) => entry)];
  return {
    played: played.length,
    total: courses.length,
    percent: Math.round((played.length / courses.length) * 100),
    top10: within(10),
    top25: within(25),
    rounds: entries.reduce((sum, entry) => sum + entry.rounds.length, 0),
    past: past.length,
  };
}

/** The closest unplayed course, ties to the better rank; null when all are played. */
export function closestUnplayed(courses: readonly Trip[], record: GolfRecord): Trip | null {
  const left = courses.filter((course) => !entryOf(record, course.id).played);
  return left.sort((a, b) => a.drive - b.drive || a.rank - b.rank)[0] ?? null;
}

/** "2 rds · best 84" with rounds, "Played" when played with none, and "" otherwise. */
export function recordSummary(entry: CourseEntry): string {
  const count = entry.rounds.length;
  if (count === 0) return entry.played ? "Played" : "";
  const scores = entry.rounds.map((round) => round.score).filter((score) => score !== null);
  const parts = [`${count} rd${count > 1 ? "s" : ""}`];
  if (scores.length) parts.push(`best ${Math.min(...scores)}`);
  return parts.join(" · ");
}

/** A drive as "45–55 min". */
export const formatDrive = ([least, most]: DriveRange): string => `${least}–${most} min`;

/** Whole dollars, for the list. */
export function formatCost(dollars: number): string {
  return `$${Math.round(dollars)}`;
}
