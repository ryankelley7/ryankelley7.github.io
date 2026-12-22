// Combining records, with no page, storage or network. Sync uses it to carry what changed in this
// browser into the account's record, and joining uses it to add a browser's record to an account.
// Rounds are matched by id. Course entries are never edited in place, so records may share them.

import { courseMap, newId, type CourseEntry, type Courses, type Round, type Sent } from "./record";

/** How many deleted round ids an account keeps. firestore.rules has the same limit. */
export const MAX_DELETED = 1000;

/** The part of an account that a sync changes. */
export interface AccountState {
  courses: Courses;
  /** Ids of deleted rounds, oldest first. A sync never adds a round with one of them. */
  deleted: string[];
}

interface CourseChange {
  /** The new played mark, or null when it has not changed or only follows from the course's rounds. */
  played: boolean | null;
  added: Round[];
}

export interface Changes {
  courses: Map<string, CourseChange>;
  /** Ids of the rounds that are gone. */
  removed: string[];
}

const allRounds = (courses: Courses): Round[] => Object.values(courses).flatMap((entry) => entry.rounds);
const roundIds = (courses: Courses): Set<string> => new Set(allRounds(courses).map((round) => round.id));
const entryIn = (courses: Courses, id: string): CourseEntry =>
  (Object.hasOwn(courses, id) ? courses[id] : undefined) ?? { played: false, rounds: [] };
const courseIds = (...records: Courses[]): Set<string> => new Set(records.flatMap((courses) => Object.keys(courses)));
// A course with at least one round is always played.
const entryOf = (played: boolean, rounds: Round[]): CourseEntry => ({ played: played || rounds.length > 0, rounds });

/** True when nothing is marked played and no rounds are logged. */
export function isEmpty(courses: Courses): boolean {
  return Object.values(courses).every((entry) => !entry.played && entry.rounds.length === 0);
}

/**
 * What changed from one version of a record to a later one. `sent` lists what an earlier sync sent
 * without hearing back. Those rounds and marks may be in the account, so if they have been taken
 * back here since, that counts as a change too.
 */
export function changesBetween(before: Courses, after: Courses, sent: Sent = { rounds: [], played: [] }): Changes {
  const had = roundIds(before);
  const has = roundIds(after);
  const courses: Changes["courses"] = new Map();
  for (const id of courseIds(before, after)) {
    const was = entryIn(before, id);
    const is = entryIn(after, id);
    const added = is.rounds.filter((round) => !had.has(round.id));
    // Rounds mark their course played wherever they are kept. Sending that mark as well would bring
    // it back on its own after another device has deleted the rounds and unmarked the course.
    const chosen = is.rounds.length === 0 && (is.played !== was.played || sent.played.includes(id));
    const played = chosen ? is.played : null;
    // A course with a new entry is listed even when nothing in it is played, so the entry is kept.
    if (played !== null || added.length > 0 || !Object.hasOwn(before, id)) courses.set(id, { played, added });
  }
  const removed = [...new Set([...had, ...sent.rounds])].filter((id) => !has.has(id));
  return { courses, removed };
}

export function hasChanges(changes: Changes): boolean {
  if (changes.removed.length > 0) return true;
  return [...changes.courses.values()].some((change) => change.played !== null || change.added.length > 0);
}

/**
 * What to remember while a sync with these changes from `before` is on its way, on top of any
 * earlier unanswered one. An added round marks its course played in the account, so that counts too.
 */
export function sentBy(changes: Changes, before: Courses, earlier: Sent = { rounds: [], played: [] }): Sent {
  const rounds = [...changes.courses.values()].flatMap((change) => change.added.map((round) => round.id));
  const played = [...changes.courses]
    .filter(([id, change]) => change.played !== null || (change.added.length > 0 && !entryIn(before, id).played))
    .map(([id]) => id);
  return {
    rounds: [...new Set([...earlier.rounds, ...rounds])],
    played: [...new Set([...earlier.played, ...played])],
  };
}

/** Applies changes to an account, leaving everything they do not mention as it is. */
export function applyChanges(changes: Changes, account: AccountState): AccountState {
  const removed = new Set(changes.removed);
  // Applying the same changes twice, or after another device has deleted one of the rounds, adds nothing.
  const skip = new Set([...account.deleted, ...roundIds(account.courses), ...removed]);
  const courses = courseMap();
  for (const id of new Set([...Object.keys(account.courses), ...changes.courses.keys()])) {
    const entry = entryIn(account.courses, id);
    const change = changes.courses.get(id);
    const kept = entry.rounds.filter((round) => !removed.has(round.id));
    const added = change?.added.filter((round) => !skip.has(round.id)) ?? [];
    courses[id] = entryOf(change?.played ?? entry.played, [...kept, ...added]);
  }
  const alreadyDeleted = new Set(account.deleted);
  const deleted = [...account.deleted, ...changes.removed.filter((id) => !alreadyDeleted.has(id))];
  return { courses, deleted: deleted.slice(-MAX_DELETED) };
}

/** Makes the changes between two versions of a record to a third one, as when two tabs both saved. */
export function carryOver(before: Courses, after: Courses, onto: Courses): Courses {
  return applyChanges(changesBetween(before, after), { courses: onto, deleted: [] }).courses;
}

/** Whether a later version of a record still has every round and played mark of an earlier one. */
export function keepsAll(before: Courses, after: Courses): boolean {
  const { courses, removed } = changesBetween(before, after);
  return removed.length === 0 && [...courses.values()].every((change) => change.played !== false);
}

/**
 * Finds rounds whose ids changed from one version of a record to a later one. A round whose id is
 * gone is paired with a new one at the same course with the same date, score and notes. Maps the
 * earlier ids to the later ones.
 */
export function changedIds(before: Courses, after: Courses): Map<string, string> {
  const had = roundIds(before);
  const has = roundIds(after);
  const ids = new Map<string, string>();
  for (const [id, { rounds }] of Object.entries(before)) {
    const unpaired = entryIn(after, id).rounds.filter((round) => !had.has(round.id));
    for (const round of rounds.filter((gone) => !has.has(gone.id))) {
      const match = unpaired.findIndex((other) => sameRound(round, other));
      const pair = match === -1 ? undefined : unpaired.splice(match, 1)[0];
      if (pair) ids.set(round.id, pair.id);
    }
  }
  return ids;
}

/**
 * Makes the account hold exactly these courses, for an import. Rounds they hold no longer count as
 * deleted, and the rounds they replace do. `mark` is kept in the same list, so that running this
 * sync again after losing its reply can tell that the account has already been replaced.
 */
export function replaceAccount(courses: Courses, account: AccountState, mark: string): AccountState {
  const has = roundIds(courses);
  const deleted = new Set([...account.deleted, ...roundIds(account.courses)].filter((id) => !has.has(id)));
  return { courses: courseMap(courses), deleted: [...deleted, mark].slice(-MAX_DELETED) };
}

export interface Combined {
  courses: Courses;
  /** Browser round ids that became another id: that of the same round in the account, or a new one. */
  renamed: Map<string, string>;
}

const sameRound = (a: Round, b: Round): boolean => a.date === b.date && a.score === b.score && a.notes === b.notes;

/**
 * Adds a browser's record to an account's. A course is played if either says so. Rounds with the
 * same course, date, score and notes are paired one to one and kept once, under the account's id.
 * Every other round is kept. One whose id the account has already used gets a new id, so a round
 * deleted on another device can come back, but nothing logged is lost.
 */
export function combineRecords(account: AccountState, browser: Courses): Combined {
  const renamed = new Map<string, string>();
  const taken = new Set([...account.deleted, ...roundIds(account.courses)]);
  const courses = courseMap();
  for (const id of courseIds(account.courses, browser)) {
    const theirs = entryIn(account.courses, id);
    const ours = entryIn(browser, id);
    const unpaired = [...theirs.rounds];
    const added: Round[] = [];
    for (const round of ours.rounds) {
      const match = unpaired.findIndex((other) => sameRound(round, other));
      const pair = match === -1 ? undefined : unpaired.splice(match, 1)[0];
      const kept = pair ?? (taken.has(round.id) ? { ...round, id: newId() } : round);
      if (!pair) added.push(kept);
      if (kept.id !== round.id) renamed.set(round.id, kept.id);
    }
    courses[id] = entryOf(theirs.played || ours.played, [...theirs.rounds, ...added]);
  }
  return { courses, renamed };
}

/** Whether two records have the same played marks and rounds, whatever ids the rounds have. */
export function sameRecord(account: Courses, browser: Courses): boolean {
  const { courses } = combineRecords({ courses: account, deleted: [] }, browser);
  return [...courseIds(courses)].every((id) => {
    const both = entryIn(courses, id);
    return [account, browser].every((record) => {
      const entry = entryIn(record, id);
      return entry.played === both.played && entry.rounds.length === both.rounds.length;
    });
  });
}

/** The same record with some round ids changed. */
export function renameRounds(courses: Courses, renamed: ReadonlyMap<string, string>): Courses {
  const result = courseMap();
  for (const [id, entry] of Object.entries(courses)) {
    const rounds = entry.rounds.map((round) => ({ ...round, id: renamed.get(round.id) ?? round.id }));
    result[id] = { played: entry.played, rounds };
  }
  return result;
}
