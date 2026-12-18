// A person's record of played courses and logged rounds. This module is the only code that
// reads or writes it in localStorage, and its validator is the one definition of a well-formed
// record: loading, import and the round form all use it.

export const RECORD_KEY = "nyc-golf-record-v1";
// Unreadable saved data is copied to this prefix plus an ISO timestamp before it is replaced.
export const CORRUPT_PREFIX = `${RECORD_KEY}-corrupt-`;

export interface Round {
  date: string;
  score: number | null;
  notes: string;
}

export interface CourseEntry {
  played: boolean;
  rounds: Round[];
}

export interface GolfRecord {
  version: 1;
  courses: Record<string, CourseEntry>;
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const fail = <T>(error: string): Result<T> => ({ ok: false, error });

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Course entries are keyed by course id. The map has no prototype, so an id such as
// "__proto__" in an imported file is kept as an ordinary entry.
function courseMap(): Record<string, CourseEntry> {
  return Object.create(null) as Record<string, CourseEntry>;
}

export function emptyRecord(): GolfRecord {
  return { version: 1, courses: courseMap() };
}

/** A real calendar date written YYYY-MM-DD, on or after 1900-01-01. Future dates are allowed. */
export function isRoundDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1900 || month < 1 || month > 12 || day < 1) return false;
  // Day 0 of the next month is the last day of this one.
  return day <= new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function validateRound(raw: unknown): Result<Round> {
  if (!isPlainObject(raw)) return fail("the round is not an object");
  const { date, notes } = raw;
  if (date === undefined || date === null || date === "") return fail("the date is missing");
  if (typeof date !== "string" || !isRoundDate(date)) {
    return fail(`the date ${JSON.stringify(date)} is not a real date written YYYY-MM-DD, on or after 1900-01-01`);
  }
  let score: number | null = null;
  if (raw.score !== undefined && raw.score !== null) {
    if (typeof raw.score !== "number" || !Number.isInteger(raw.score) || raw.score < 18 || raw.score > 200) {
      return fail("the score must be a whole number from 18 to 200");
    }
    score = raw.score;
  }
  if (notes !== undefined && typeof notes !== "string") return fail("the notes are not text");
  return ok({ date, score, notes: (notes ?? "").trim() });
}

export function validateEntry(raw: unknown): Result<CourseEntry> {
  if (!isPlainObject(raw)) return fail("the entry is not an object");
  if (raw.played !== undefined && typeof raw.played !== "boolean") return fail("played must be true or false");
  let rawRounds: unknown[] = [];
  if (raw.rounds !== undefined) {
    if (!Array.isArray(raw.rounds)) return fail("rounds must be a list");
    rawRounds = raw.rounds;
  }
  const rounds: Round[] = [];
  for (const [index, item] of rawRounds.entries()) {
    const round = validateRound(item);
    if (!round.ok) return fail(`round ${index + 1}: ${round.error}`);
    rounds.push(round.value);
  }
  // A course with rounds is always played.
  return ok({ played: raw.played === true || rounds.length > 0, rounds });
}

function validateCourses(raw: Record<string, unknown>): Result<Record<string, CourseEntry>> {
  const courses = courseMap();
  for (const [id, value] of Object.entries(raw)) {
    const entry = validateEntry(value);
    if (!entry.ok) return fail(`course "${id}": ${entry.error}`);
    courses[id] = entry.value;
  }
  return ok(courses);
}

/** Checks a version 1 record. Unknown fields are dropped. */
export function validateRecord(raw: unknown): Result<GolfRecord> {
  if (!isPlainObject(raw)) return fail("the record is not an object");
  if (raw.version !== 1) {
    return fail(
      raw.version === undefined
        ? "the record has no version"
        : `the record has version ${JSON.stringify(raw.version)}, which this app does not know`,
    );
  }
  if (!isPlainObject(raw.courses)) return fail("the record is version 1 but has no courses object");
  const courses = validateCourses(raw.courses);
  return courses.ok ? ok({ version: 1, courses: courses.value }) : fail(courses.error);
}

/** Reads an import file: a version 1 record, or the prototype's unversioned export. */
export function parseImport(text: string): Result<GolfRecord> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return fail("the file is not valid JSON");
  }
  if (!isPlainObject(raw)) return fail("the file is JSON but not a record object");
  if (Object.hasOwn(raw, "version")) return validateRecord(raw);
  // The prototype exported { [courseId]: { played, rounds } } with no version.
  const courses = validateCourses(raw);
  return courses.ok ? ok({ version: 1, courses: courses.value }) : fail(courses.error);
}

export interface ImportSummary {
  /** Listed courses that will be marked played. */
  played: number;
  /** Rounds held by listed courses. */
  rounds: number;
  /** Entries for course ids that are not in the list: kept, but not shown. */
  unlisted: number;
}

export function summarizeImport(record: GolfRecord, listedIds: ReadonlySet<string>): ImportSummary {
  const summary: ImportSummary = { played: 0, rounds: 0, unlisted: 0 };
  for (const [id, entry] of Object.entries(record.courses)) {
    if (!listedIds.has(id)) {
      summary.unlisted += 1;
      continue;
    }
    if (entry.played) summary.played += 1;
    summary.rounds += entry.rounds.length;
  }
  return summary;
}

export interface RecordStore {
  /** The record in memory. Change it only through this store. */
  readonly record: GolfRecord;
  /** Unreadable saved data could not be backed up, so nothing is saved for the rest of the session. */
  readonly saveBlocked: boolean;
  /** The last save failed, for example because localStorage is unavailable or full. */
  readonly saveFailed: boolean;
  /** A change made here could not be saved, so the record in memory is its only copy. */
  readonly hasUnsavedChanges: boolean;
  /** Reads the saved record. Unreadable data is backed up and replaced with an empty record. */
  load(): void;
  entry(id: string): CourseEntry;
  /** Returns false, changing nothing, when the course has rounds and so must stay played. */
  togglePlayed(id: string): boolean;
  addRound(id: string, round: Round): void;
  /** Deletes the round at this index in the course's rounds. The course stays played. */
  deleteRound(id: string, index: number): void;
  replace(record: GolfRecord): void;
  exportText(): string;
  /** Keys of the backed-up copies of unreadable data, oldest first. */
  corruptCopies(): string[];
  readCopy(key: string): string | null;
  deleteCopy(key: string): void;
}

/**
 * `storage` returns localStorage, and may throw where it is unavailable. Every access is
 * guarded, so the app still works from memory when storage fails.
 */
export function createRecordStore(storage: () => Storage, now: () => Date): RecordStore {
  let record = emptyRecord();
  let saveBlocked = false;
  let saveFailed = false;
  let unsaved = false;

  // Writes the record unless saving is blocked, and says whether it was written.
  function write(): boolean {
    if (saveBlocked) return false;
    try {
      storage().setItem(RECORD_KEY, JSON.stringify(record));
      saveFailed = false;
      return true;
    } catch {
      saveFailed = true;
      return false;
    }
  }

  // Saves a change made here. A change that cannot be written stays in memory, unsaved.
  function save(): void {
    unsaved = !write();
  }

  // A copy is never written over an earlier one: on a clash the timestamp moves on a millisecond.
  function freeCopyKey(store: Storage): string {
    let time = now().getTime();
    let key = CORRUPT_PREFIX + new Date(time).toISOString();
    while (store.getItem(key) !== null) {
      time += 1;
      key = CORRUPT_PREFIX + new Date(time).toISOString();
    }
    return key;
  }

  function parseSaved(raw: string): Result<GolfRecord> {
    try {
      return validateRecord(JSON.parse(raw));
    } catch {
      return fail("the saved record is not valid JSON");
    }
  }

  function load(): void {
    unsaved = false;
    let store: Storage;
    let raw: string | null;
    try {
      store = storage();
      raw = store.getItem(RECORD_KEY);
    } catch {
      record = emptyRecord();
      return;
    }
    if (raw === null) {
      record = emptyRecord();
      return;
    }
    const parsed = parseSaved(raw);
    if (parsed.ok) {
      record = parsed.value;
      return;
    }
    record = emptyRecord();
    if (saveBlocked) return;
    try {
      store.setItem(freeCopyKey(store), raw);
    } catch {
      saveBlocked = true;
      return;
    }
    write();
  }

  function entry(id: string): CourseEntry {
    return record.courses[id] ?? { played: false, rounds: [] };
  }

  return {
    get record() {
      return record;
    },
    get saveBlocked() {
      return saveBlocked;
    },
    get saveFailed() {
      return saveFailed;
    },
    get hasUnsavedChanges() {
      return unsaved;
    },
    load,
    entry,
    togglePlayed(id) {
      const current = entry(id);
      if (current.rounds.length > 0) return false;
      record.courses[id] = { played: !current.played, rounds: [] };
      save();
      return true;
    },
    addRound(id, round) {
      record.courses[id] = { played: true, rounds: [...entry(id).rounds, round] };
      save();
    },
    deleteRound(id, index) {
      const current = entry(id);
      record.courses[id] = { played: current.played, rounds: current.rounds.filter((_, i) => i !== index) };
      save();
    },
    replace(next) {
      record = next;
      save();
    },
    exportText() {
      return JSON.stringify(record, null, 2);
    },
    corruptCopies() {
      try {
        const store = storage();
        const keys: string[] = [];
        for (let i = 0; i < store.length; i++) {
          const key = store.key(i);
          if (key?.startsWith(CORRUPT_PREFIX)) keys.push(key);
        }
        return keys.sort();
      } catch {
        return [];
      }
    },
    readCopy(key) {
      try {
        return storage().getItem(key);
      } catch {
        return null;
      }
    },
    deleteCopy(key) {
      try {
        storage().removeItem(key);
      } catch {
        // Nothing to do: the warning stays while the copy is still listed.
      }
    },
  };
}
