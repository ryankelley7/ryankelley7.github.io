// The course list's logic, kept free of the DOM: filters, search, sorting, stats and the small
// formatting rules the list and details share.

import type { Course, Region } from "./courses";
import type { CourseEntry, GolfRecord } from "./record";
import type { Trip } from "./trips";

export type Status = "all" | "todo" | "played";
export type View = "top" | "all";
export type SortKey = "rank" | "name" | "drive" | "cost" | "yards" | "slope" | "record";
export type Direction = 1 | -1;

export interface ListState {
  /** The top 50, or every course. */
  view: View;
  status: Status;
  /** "all", or a region name. */
  region: string;
  search: string;
  /** The longest drive in minutes, or null for any. */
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
    view: "top",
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

/** The top 50 have a rank, and no other course does. */
export const inView = (course: Course, view: View): boolean => view === "all" || course.rank !== null;

/** Whether a course passes every filter and the search together. One with no drive or cost passes no limit on it. */
export function matchesFilters(course: Trip, record: GolfRecord, state: ListState): boolean {
  if (!inView(course, state.view)) return false;
  if (state.maxDrive !== null && (course.drive === null || course.drive > state.maxDrive)) return false;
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

/** The better rank first, then courses with no rank by drive time and name. */
function byRank(a: Trip, b: Trip): number {
  const place = (course: Trip) => course.rank ?? Infinity;
  if (place(a) !== place(b)) return place(a) - place(b);
  const minutes = (course: Trip) => course.drive ?? Infinity;
  if (minutes(a) !== minutes(b)) return minutes(a) - minutes(b);
  return a.name.localeCompare(b.name, "en");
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
        return byRank(a, b);
      }
      const order = typeof x === "string" && typeof y === "string" ? x.localeCompare(y, "en") : Number(x) - Number(y);
      return order * state.dir || byRank(a, b);
    });
}

/** Regions ordered by each one's best-ranked course. */
export function regionsByRank(courses: readonly Course[]): Region[] {
  const best = new Map<Region, number>();
  for (const course of courses) {
    best.set(course.region, Math.min(best.get(course.region) ?? Infinity, course.rank ?? Infinity));
  }
  return [...best.keys()].sort((a, b) => (best.get(a) ?? 0) - (best.get(b) ?? 0));
}

export interface Progress {
  /** Of the top 50. */
  played: number;
  total: number;
  percent: number;
  top10: number;
  top25: number;
  /** Rounds on every course in the list. */
  rounds: number;
  /** Courses played past the top 50. */
  beyond: number;
}

/** Stats over the listed courses, ignoring filters. Entries for unlisted courses are ignored. */
export function progress(courses: readonly Course[], record: GolfRecord): Progress {
  const played = courses.filter((course) => entryOf(record, course.id).played);
  const within = (last: number) => played.filter((course) => course.rank !== null && course.rank <= last).length;
  const total = courses.filter((course) => course.rank !== null).length;
  return {
    played: within(total),
    total,
    percent: Math.round((within(total) / total) * 100),
    top10: within(10),
    top25: within(25),
    rounds: courses.reduce((sum, course) => sum + entryOf(record, course.id).rounds.length, 0),
    beyond: played.length - within(total),
  };
}

/** The closest unplayed course of the top 50, ties to the better rank; null when all are played. */
export function closestUnplayed(courses: readonly Trip[], record: GolfRecord): Trip | null {
  const left = courses.filter((course) => course.rank !== null && course.drive !== null && !entryOf(record, course.id).played);
  return left.sort((a, b) => Number(a.drive) - Number(b.drive) || byRank(a, b))[0] ?? null;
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

/** Minutes as "45m" or "1h 05m". */
export function formatDrive(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}

/** Whole dollars, for the list. */
export function formatCost(dollars: number): string {
  return `$${Math.round(dollars)}`;
}
