// A person's record of played courses and logged rounds. This module is the only code that
// reads or writes it in localStorage, and its validator is the one definition of a well-formed
// record: loading, import, the round form and sync all use it.

import { carryOver, changedIds, renameRounds } from "./merge";

export const RECORD_KEY = "nyc-golf-record-v1";
// Unreadable saved data is copied to this prefix plus an ISO timestamp before it is replaced.
export const CORRUPT_PREFIX = `${RECORD_KEY}-corrupt-`;
// A record set aside for an account's record is copied to this prefix plus an ISO timestamp.
export const REPLACED_PREFIX = `${RECORD_KEY}-replaced-`;
// Whose record this browser holds, kept apart from the record so that losing one keeps the other.
export const OWNER_KEY = "nyc-golf-owner-v1";

export interface Round {
  /** Tells two rounds apart, so sync can match them across devices. */
  id: string;
  date: string;
  score: number | null;
  notes: string;
}

export interface CourseEntry {
  played: boolean;
  rounds: Round[];
}

export type Courses = Record<string, CourseEntry>;

export interface GolfRecord {
  version: 1;
  courses: Courses;
}

export interface Owner {
  /** The account's id. */
  uid: string;
  name: string;
}

/** What a sync has sent without hearing back, so it may or may not have reached the account. */
export interface Sent {
  /** Ids of the rounds it added. */
  rounds: string[];
  /** Ids of the courses whose played mark it changed. */
  played: string[];
}

/** Links this browser's record to an account. Saved with the record, in the same write. */
export interface SyncState extends Owner {
  /** When the account's document was made, in milliseconds. One that was deleted and made again differs. */
  createdAt: number;
  /** The courses as they were after the last sync. Comparing with them shows what changed here. */
  courses: Courses;
  /**
   * The record was nobody's until the person added it to this account. A tab still showing that record
   * may then save its changes here. Missing when it was replaced instead, or when nobody was asked.
   */
  added?: true;
  sent?: Sent;
  /** Set by an import: the next sync replaces the account's record. The value is new for each import. */
  replace?: string;
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const fail = <T>(error: string): Result<T> => ({ ok: false, error });

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Course entries are keyed by course id. The map has no prototype, so an id such as
// "__proto__" in an imported file is kept as an ordinary entry.
export function courseMap(from: Courses = {}): Courses {
  return Object.assign(Object.create(null) as Courses, from);
}

export function emptyRecord(): GolfRecord {
  return { version: 1, courses: courseMap() };
}

/** The record as text without line breaks: what an account holds. An export is the same JSON, indented. */
export function recordText(courses: Courses): string {
  return JSON.stringify({ version: 1, courses });
}

/** A new random round id. randomUUID() is missing on a page served over plain HTTP, as to a phone in development. */
export function newId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** The round ids seen so far in one record, and whether any round has needed a new one. */
class RoundIds {
  private readonly seen = new Set<string>();
  added = false;

  /** The round's own id when it can be kept, or a new one. */
  take(raw: unknown): string {
    const usable = typeof raw === "string" && raw.length >= 1 && raw.length <= 64 && !this.seen.has(raw);
    const id = usable ? raw : newId();
    if (!usable) this.added = true;
    this.seen.add(id);
    return id;
  }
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

/** A round with no usable id gets a new one, which is never a reason to reject it. */
export function validateRound(raw: unknown, ids = new RoundIds()): Result<Round> {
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
  return ok({ id: ids.take(raw.id), date, score, notes: (notes ?? "").trim() });
}

export function validateEntry(raw: unknown, ids = new RoundIds()): Result<CourseEntry> {
  if (!isPlainObject(raw)) return fail("the entry is not an object");
  if (raw.played !== undefined && typeof raw.played !== "boolean") return fail("played must be true or false");
  let rawRounds: unknown[] = [];
  if (raw.rounds !== undefined) {
    if (!Array.isArray(raw.rounds)) return fail("rounds must be a list");
    rawRounds = raw.rounds;
  }
  const rounds: Round[] = [];
  for (const [index, item] of rawRounds.entries()) {
    const round = validateRound(item, ids);
    if (!round.ok) return fail(`round ${index + 1}: ${round.error}`);
    rounds.push(round.value);
  }
  // A course with rounds is always played.
  return ok({ played: raw.played === true || rounds.length > 0, rounds });
}

function validateCourses(raw: Record<string, unknown>, ids = new RoundIds()): Result<Courses> {
  const courses = courseMap();
  for (const [id, value] of Object.entries(raw)) {
    const entry = validateEntry(value, ids);
    if (!entry.ok) return fail(`course "${id}": ${entry.error}`);
    courses[id] = entry.value;
  }
  return ok(courses);
}

/** Checks a version 1 record. Unknown fields are dropped. */
export function validateRecord(raw: unknown, ids = new RoundIds()): Result<GolfRecord> {
  if (!isPlainObject(raw)) return fail("the record is not an object");
  if (raw.version !== 1) {
    return fail(
      raw.version === undefined
        ? "the record has no version"
        : `the record has version ${JSON.stringify(raw.version)}, which this app does not know`,
    );
  }
  if (!isPlainObject(raw.courses)) return fail("the record is version 1 but has no courses object");
  const courses = validateCourses(raw.courses, ids);
  return courses.ok ? ok({ version: 1, courses: courses.value }) : fail(courses.error);
}

/** Reads the text an account holds. */
export function parseRecordText(text: string): Result<GolfRecord> {
  try {
    return validateRecord(JSON.parse(text));
  } catch {
    return fail("the record is not valid JSON");
  }
}

const isTextList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

function validateOwner(raw: unknown): Owner | null {
  if (!isPlainObject(raw) || typeof raw.uid !== "string" || raw.uid === "" || typeof raw.name !== "string") return null;
  return { uid: raw.uid, name: raw.name };
}

// Null when any part is malformed. A last-synced copy that cannot be trusted would make sync read
// rounds as deleted here, so none of it is used.
function validateSync(raw: unknown): SyncState | null {
  const owner = validateOwner(raw);
  if (!owner || !isPlainObject(raw) || !isPlainObject(raw.courses)) return null;
  if (typeof raw.createdAt !== "number") return null;
  const ids = new RoundIds();
  const courses = validateCourses(raw.courses, ids);
  if (!courses.ok || ids.added) return null;
  const sync: SyncState = { ...owner, createdAt: raw.createdAt, courses: courses.value };
  if (raw.added === true) sync.added = true;
  if (raw.sent !== undefined) {
    if (!isPlainObject(raw.sent) || !isTextList(raw.sent.rounds) || !isTextList(raw.sent.played)) return null;
    sync.sent = { rounds: raw.sent.rounds, played: raw.sent.played };
  }
  if (raw.replace !== undefined) {
    if (typeof raw.replace !== "string") return null;
    sync.replace = raw.replace;
  }
  return sync;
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

/** Why a change was not saved although storage works. */
export type Refusal =
  /** The saved record is not the one that was changed. `name` is its owner's, or "" when not known. */
  | { kind: "other-record"; name: string }
  /** Another tab or page left something that cannot be read. */
  | { kind: "unreadable" };

export interface RecordStore {
  /** The record in memory. Change it only through this store. */
  readonly record: GolfRecord;
  /** Unreadable saved data could not be backed up, so nothing is saved for the rest of the session. */
  readonly saveBlocked: boolean;
  /** The last save failed, for example because localStorage is unavailable or full. */
  readonly saveFailed: boolean;
  /** A change made here could not be saved, so the record in memory is its only copy. */
  readonly hasUnsavedChanges: boolean;
  /** Set when unsaved changes were kept from the saved record on purpose, and not for lack of storage. */
  readonly refusal: Refusal | null;
  /** The saved data cannot be read, and is left as it is because nothing may be written (see hold). */
  readonly leftUnreadable: boolean;
  /** The account this browser's record is linked to, or null. */
  readonly sync: SyncState | null;
  /** The person this record belongs to, known even when `sync` has been lost. */
  readonly owner: Owner | null;
  /** Reads the saved record. Unreadable data is backed up and replaced with an empty record. */
  load(): void;
  /**
   * While on, nothing is written, so what is saved stays exactly as it is: loading backs nothing up and
   * saves no new ids, and a change would stay unsaved. Turning it off backs up data that could not be read.
   */
  hold(on: boolean): void;
  /**
   * Reads the saved record again before sync uses or replaces it, so that nothing another tab has
   * saved is missed. A change that could not be saved is tried again first. Returns false, changing
   * nothing, when this browser's storage cannot be relied on.
   */
  refresh(): boolean;
  entry(id: string): CourseEntry;
  /** Returns false, changing nothing, when the course has rounds and so must stay played. */
  togglePlayed(id: string): boolean;
  addRound(id: string, round: Round): void;
  /** Deletes the round with this id from a course. The course stays played. */
  deleteRound(id: string, roundId: string): void;
  /** Uses an imported record. When linked, the next sync makes the account's record the same. */
  replace(record: GolfRecord): void;
  /**
   * Saves the result of a sync, or of linking to an account (or unlinking, with null). Returns false,
   * changing nothing, when it cannot be saved. The record's own changes go through the methods above.
   */
  commit(courses: Courses, sync: SyncState | null): boolean;
  /**
   * Gives up a record whose changes were refused: sets it aside with those changes, then reads the saved
   * one. Returns false, changing nothing, when the copy could not be saved.
   */
  letGo(): boolean;
  /** Copies the record aside before it is replaced. Returns the copy's key, or null if it could not be saved. */
  setAside(): string | null;
  /** Calls the listener after every change made through this store, but not after a load or a sync. */
  onChange(listener: () => void): void;
  exportText(): string;
  /** Keys of the backed-up copies of unreadable data, oldest first. */
  corruptCopies(): string[];
  /** Keys of the records set aside, oldest first. */
  replacedCopies(): string[];
  readCopy(key: string): string | null;
  deleteCopy(key: string): void;
}

/**
 * `storage` returns localStorage, and may throw where it is unavailable. Every access is
 * guarded, so the app still works from memory when storage fails.
 */
export function createRecordStore(storage: () => Storage, now: () => Date): RecordStore {
  let record = emptyRecord();
  let sync: SyncState | null = null;
  let saveBlocked = false;
  let saveFailed = false;
  let unsaved = false;
  let held = false;
  // The saved data could not be read while nothing may be written, so it still has to be backed up.
  let leftAlone = false;
  // An import has not been saved yet. Once it can be, it replaces whatever is saved by then.
  let imported = false;
  let refusal: Refusal | null = null;
  // What this tab last read or saved, to tell whether another tab has saved something since, and
  // whose record that was, or null when nobody is known to own it.
  let last: { text: string | null; courses: Courses } = { text: null, courses: courseMap() };
  let mine: Owner | null = null;
  const listeners: (() => void)[] = [];

  // Writes a record and its link in one go, so the two can never disagree, and says whether it was written.
  function put(courses: Courses, link: SyncState | null): boolean {
    if (saveBlocked || held) return false;
    try {
      const text = JSON.stringify({ version: 1, courses, ...(link && { sync: link }) });
      storage().setItem(RECORD_KEY, text);
      last = { text, courses: courseMap(courses) };
      imported = false;
      return true;
    } catch {
      return false;
    }
  }

  // Runs after every change made here. One that cannot be saved stays in memory, unsaved.
  function changed(): void {
    unsaved = !save();
    saveFailed = unsaved && !saveBlocked;
    for (const listener of listeners) listener();
  }

  // Saves the record in memory. If another tab has saved since this one last did, this tab's changes
  // are made to what it saved, so neither is lost. Returns false, leaving them unsaved, when that
  // record belongs to someone else or can no longer be read.
  function save(): boolean {
    refusal = null;
    let text: string | null;
    try {
      text = storage().getItem(RECORD_KEY);
    } catch {
      return false;
    }
    let saved: { courses: Courses; sync: SyncState | null } = { courses: last.courses, sync };
    const merge = text !== null && text !== last.text && !imported;
    if (text !== null && text !== last.text) {
      const parsed = parseSaved(text);
      if (!parsed.ok) {
        refusal = { kind: "unreadable" };
        return false;
      }
      saved = { courses: parsed.value.record.courses, sync: parsed.value.sync };
    }
    // An older version of the page drops the ids of rounds, and adding a record to an account can change them.
    const ids = changedIds(last.courses, saved.courses);
    const before = renameRounds(last.courses, ids);
    const owner = saved.sync ?? savedOwner();
    if (owner?.uid !== mine?.uid) {
      // Another page may have cleared localStorage. Otherwise the record has to be the one this tab
      // was showing, which nobody owned until the person added it to an account in another tab. Only the
      // link says so: an account can hold the same rounds as a record that was not added to it.
      const cleared = text === null && !owner;
      if (!cleared && (mine || !saved.sync?.added)) {
        refusal = { kind: "other-record", name: owner?.name ?? "" };
        return false;
      }
    }
    const courses = merge ? carryOver(before, renameRounds(record.courses, ids), saved.courses) : record.courses;
    const link = merge ? saved.sync : sync;
    if (!put(courses, link)) return false;
    record = { version: 1, courses: courseMap(courses) };
    sync = link;
    if (mine && !owner) putOwner(mine);
    mine = currentOwner();
    unsaved = false;
    saveFailed = false;
    return true;
  }

  // Copies text under a prefix and returns the copy's key. A copy is never written over an earlier
  // one: on a clash the timestamp moves on a millisecond. Throws when it cannot be written.
  function writeCopy(prefix: string, text: string): string {
    const store = storage();
    let time = now().getTime();
    let key = prefix + new Date(time).toISOString();
    while (store.getItem(key) !== null) {
      time += 1;
      key = prefix + new Date(time).toISOString();
    }
    store.setItem(key, text);
    return key;
  }

  function copies(prefix: string): string[] {
    try {
      const store = storage();
      const keys: string[] = [];
      for (let i = 0; i < store.length; i++) {
        const key = store.key(i);
        if (key?.startsWith(prefix)) keys.push(key);
      }
      return keys.sort();
    } catch {
      return [];
    }
  }

  function parseSaved(text: string): Result<{ record: GolfRecord; sync: SyncState | null; newIds: boolean }> {
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      return fail("the saved record is not valid JSON");
    }
    const ids = new RoundIds();
    const parsed = validateRecord(raw, ids);
    if (!parsed.ok) return parsed;
    return ok({ record: parsed.value, sync: validateSync((raw as { sync?: unknown }).sync), newIds: ids.added });
  }

  function load(): void {
    unsaved = false;
    imported = false;
    refusal = null;
    leftAlone = false;
    record = emptyRecord();
    sync = null;
    mine = savedOwner();
    let raw: string | null;
    try {
      raw = storage().getItem(RECORD_KEY);
    } catch {
      return;
    }
    last = { text: raw, courses: courseMap() };
    if (raw === null) return;
    const parsed = parseSaved(raw);
    if (parsed.ok) {
      ({ record, sync } = parsed.value);
      last = { text: raw, courses: courseMap(record.courses) };
      mine = currentOwner();
      // New ids are saved straight away, so that every later read finds the same ones. If that
      // fails, nothing the person did is lost, so there is nothing to tell them.
      if (parsed.value.newIds) put(record.courses, sync);
      return;
    }
    if (saveBlocked) return;
    if (held) {
      leftAlone = true;
      return;
    }
    try {
      writeCopy(CORRUPT_PREFIX, raw);
    } catch {
      saveBlocked = true;
      return;
    }
    saveFailed = !put(record.courses, sync);
  }

  function setAside(): string | null {
    try {
      return writeCopy(REPLACED_PREFIX, recordText(record.courses));
    } catch {
      return null;
    }
  }

  function savedOwner(): Owner | null {
    try {
      return validateOwner(JSON.parse(storage().getItem(OWNER_KEY) ?? "null"));
    } catch {
      return null;
    }
  }

  function putOwner({ uid, name }: Owner): void {
    try {
      storage().setItem(OWNER_KEY, JSON.stringify({ uid, name }));
    } catch {
      // A link saved with the record names the owner too, and the next sync tries this again.
    }
  }

  // The link is saved with the record itself, so it is right even if saving the owner failed.
  function currentOwner(): Owner | null {
    return sync ? { uid: sync.uid, name: sync.name } : savedOwner();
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
    get refusal() {
      return refusal;
    },
    get leftUnreadable() {
      return leftAlone;
    },
    get sync() {
      return sync;
    },
    get owner() {
      // While changes are unsaved, the record in memory may not be the one another tab has saved since.
      return unsaved ? mine : currentOwner();
    },
    load,
    hold(on) {
      held = on;
      if (!on && leftAlone) load();
    },
    refresh() {
      // Changes this tab could not save exist only here, and reading the record again would lose them.
      if (saveBlocked || (unsaved && !save())) return false;
      try {
        storage().getItem(RECORD_KEY);
      } catch {
        return false;
      }
      load();
      return !saveBlocked;
    },
    entry,
    togglePlayed(id) {
      const current = entry(id);
      if (current.rounds.length > 0) return false;
      record.courses[id] = { played: !current.played, rounds: [] };
      changed();
      return true;
    },
    addRound(id, round) {
      record.courses[id] = { played: true, rounds: [...entry(id).rounds, round] };
      changed();
    },
    deleteRound(id, roundId) {
      const current = entry(id);
      record.courses[id] = { played: current.played, rounds: current.rounds.filter((round) => round.id !== roundId) };
      changed();
    },
    replace(next) {
      record = next;
      if (sync) {
        const { uid, name, createdAt, added } = sync;
        sync = { uid, name, createdAt, courses: courseMap(next.courses), ...(added && { added }), replace: newId() };
      }
      imported = true;
      changed();
    },
    commit(courses, link) {
      if (unsaved || !put(courses, link)) return false;
      record = { version: 1, courses: courseMap(courses) };
      sync = link;
      if (link) putOwner(link);
      mine = currentOwner();
      return true;
    },
    letGo() {
      if (held || setAside() === null) return false;
      saveFailed = false;
      load();
      return true;
    },
    setAside,
    onChange(listener) {
      listeners.push(listener);
    },
    exportText() {
      return JSON.stringify(record, null, 2);
    },
    corruptCopies: () => copies(CORRUPT_PREFIX),
    replacedCopies: () => copies(REPLACED_PREFIX),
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
