// The course list's logic, kept free of the DOM: filters, search, sorting, stats and the small
// formatting rules the list and details share.

import type { Course, Region } from "./courses";
import type { CourseEntry, GolfRecord } from "./record";

export type Status = "all" | "todo" | "played";
export type SortKey = "rank" | "name" | "drive" | "yards" | "slope" | "record";
export type Direction = 1 | -1;

export interface ListState {
  status: Status;
  /** "all", or a region name. */
  region: string;
  search: string;
  sort: SortKey;
  dir: Direction;
  /** The course whose details are open. */
  open: string | null;
}

export const SORT_KEYS: readonly SortKey[] = ["rank", "name", "drive", "yards", "slope", "record"];

export function initialState(): ListState {
  return { status: "all", region: "all", search: "", sort: "rank", dir: 1, open: null };
}

export function entryOf(record: GolfRecord, id: string): CourseEntry {
  return record.courses[id] ?? { played: false, rounds: [] };
}

/** Case-insensitive, with an en dash read as a hyphen and a curly apostrophe as a straight one. */
export function normalizeText(text: string): string {
  return text.toLowerCase().replaceAll("\u2013", "-").replaceAll("\u2019", "'");
}

/** Whether a course passes the status filter, region filter and search together. */
export function matchesFilters(course: Course, record: GolfRecord, state: ListState): boolean {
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

function sortValue(course: Course, record: GolfRecord, key: SortKey): number | string | null {
  if (key !== "record") return course[key];
  // Played with no rounds sits between unplayed and one round.
  const { played, rounds } = entryOf(record, course.id);
  return rounds.length > 0 ? rounds.length : played ? 0.5 : 0;
}

/**
 * The listed courses, sorted. The open course stays listed even when it no longer matches the
 * filters. Missing values go last in both directions, and ties go to the better rank.
 */
export function listCourses(courses: readonly Course[], record: GolfRecord, state: ListState): Course[] {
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

export interface Progress {
  played: number;
  total: number;
  percent: number;
  top10: number;
  top25: number;
  rounds: number;
  /** The closest unplayed course by drive time, ties to the better rank; null when all are played. */
  closest: Course | null;
}

/** Stats over every listed course, ignoring filters. Entries for unlisted courses are ignored. */
export function progress(courses: readonly Course[], record: GolfRecord): Progress {
  const isPlayed = (course: Course) => entryOf(record, course.id).played;
  const played = courses.filter(isPlayed);
  const unplayed = courses
    .filter((course) => !isPlayed(course))
    .sort((a, b) => a.drive - b.drive || a.rank - b.rank);
  return {
    played: played.length,
    total: courses.length,
    percent: Math.round((played.length / courses.length) * 100),
    top10: played.filter((course) => course.rank <= 10).length,
    top25: played.filter((course) => course.rank <= 25).length,
    rounds: courses.reduce((sum, course) => sum + entryOf(record, course.id).rounds.length, 0),
    closest: unplayed[0] ?? null,
  };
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
