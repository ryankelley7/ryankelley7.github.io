import { describe, expect, it } from "vitest";
import {
  MAX_DELETED,
  applyChanges,
  carryOver,
  changedIds,
  changesBetween,
  combineRecords,
  hasChanges,
  isEmpty,
  keepsAll,
  renameRounds,
  replaceAccount,
  sameRecord,
  sentBy,
} from "./merge";
import type { CourseEntry, Courses, Round } from "./record";

const round = (id: string, date = "2026-10-01", score: number | null = 90, notes = ""): Round => ({ id, date, score, notes });
const played = (...rounds: Round[]): CourseEntry => ({ played: true, rounds });
const unplayed: CourseEntry = { played: false, rounds: [] };
const ids = (courses: Courses, id: string) => courses[id]?.rounds.map((r) => r.id);

/** One sync: carries what changed from `before` to `after` into the account. */
const sync = (before: Courses, after: Courses, account: Courses, deleted: string[] = []) =>
  applyChanges(changesBetween(before, after), { courses: account, deleted });

describe("carrying changes into an account", () => {
  it("adds rounds added here and removes rounds deleted here, by id", () => {
    const before = { a: played(round("r1"), round("r2")) };
    const after = { a: played(round("r2"), round("r3")) };
    const result = sync(before, after, before);
    expect(ids(result.courses, "a")).toEqual(["r2", "r3"]);
    expect(result.deleted).toEqual(["r1"]);
  });

  it("keeps rounds another device added, and leaves out rounds it deleted", () => {
    const before = { a: played(round("r1"), round("r2")) };
    const after = { a: played(round("r1"), round("r2"), round("mine")) };
    const account = { a: played(round("r1"), round("theirs")), b: played(round("r9")) };
    const result = sync(before, after, account, ["r2"]);
    expect(ids(result.courses, "a")).toEqual(["r1", "theirs", "mine"]);
    expect(ids(result.courses, "b")).toEqual(["r9"]);
    expect(result.deleted).toEqual(["r2"]);
  });

  it("deletes a round that was deleted here and left alone on another device", () => {
    const before = { a: played(round("r1")) };
    expect(sync(before, { a: played() }, before).courses.a).toEqual(played());
  });

  it("takes the played mark from this browser only if it changed here", () => {
    const before = { a: unplayed, b: played() };
    expect(sync(before, before, { a: played(), b: unplayed }).courses).toEqual({ a: played(), b: unplayed });
    expect(sync(before, { a: played(), b: unplayed }, before).courses).toEqual({ a: played(), b: unplayed });
  });

  it("keeps a course played while it has rounds, even if this browser unmarked it", () => {
    const before = { a: played(round("r1")) };
    const result = sync(before, { a: unplayed }, { a: played(round("r1"), round("theirs")) });
    expect(result.courses.a).toEqual(played(round("theirs")));
  });

  it("changes nothing more when the same sync runs again", () => {
    const before = { a: played(round("r1")), b: unplayed };
    const after = { a: played(round("r2")), b: played() };
    const first = sync(before, after, before);
    expect(sync(before, after, first.courses, first.deleted)).toEqual(first);
  });

  it("does not add a round back when another device deleted it after a sync whose reply was lost", () => {
    const before = { a: played() };
    const after = { a: played(round("r1")) };
    const first = sync(before, after, before);
    const elsewhere = sync(first.courses, before, first.courses, first.deleted);
    expect(elsewhere.deleted).toEqual(["r1"]);
    expect(sync(before, after, elsewhere.courses, elsewhere.deleted)).toEqual(elsewhere);
  });

  it("keeps an entry for a course even when nothing in it is played", () => {
    const result = sync({}, { retired: unplayed }, { a: played() });
    expect(result.courses).toEqual({ a: played(), retired: unplayed });
    expect(hasChanges(changesBetween({}, { retired: unplayed }))).toBe(false);
  });

  it("does not take a mark that was switched on and off again as a change", () => {
    expect(sync({}, { a: unplayed }, { a: played() }).courses).toEqual({ a: played() });
  });

  it("treats a course missing here as one that is no longer played", () => {
    const before = { a: played(round("r1")) };
    expect(sync(before, {}, before)).toEqual({ courses: { a: unplayed }, deleted: ["r1"] });
  });

  it("keeps an id of __proto__ as an ordinary entry", () => {
    const after = JSON.parse('{"__proto__":{"played":true,"rounds":[]}}') as Courses;
    expect(Object.keys(sync({}, after, {}).courses)).toEqual(["__proto__"]);
  });

  it("keeps the ids of the last 1,000 deleted rounds, dropping the oldest", () => {
    const before = { a: played(round("new1"), round("new2")) };
    const old = Array.from({ length: MAX_DELETED }, (_, i) => `old${i}`);
    const { deleted } = sync(before, { a: played() }, before, old);
    expect(deleted).toHaveLength(1000);
    expect(deleted[0]).toBe("old2");
    expect(deleted.slice(-2)).toEqual(["new1", "new2"]);
  });

  it("never changes the records it is given", () => {
    const before = { a: played(round("r1")) };
    const after = { a: played(round("r1"), round("r2")) };
    const account = { a: played(round("r1")) };
    const copy = structuredClone({ before, after, account });
    sync(before, after, account);
    expect({ before, after, account }).toEqual(copy);
  });
});

describe("a mark that only follows from a round", () => {
  const before = { a: unplayed };
  const logged = { a: played(round("r1")) };

  it("is not sent as a change of its own, and still marks the course played", () => {
    expect(changesBetween(before, logged).courses.get("a")).toEqual({ played: null, added: [round("r1")] });
    expect(sync(before, logged, before).courses).toEqual(logged);
  });

  it("does not come back after another device deleted the round and unmarked the course", () => {
    const first = sync(before, logged, before);
    const elsewhere = sync(first.courses, before, first.courses, first.deleted);
    expect(elsewhere).toEqual({ courses: before, deleted: ["r1"] });
    expect(sync(before, logged, elsewhere.courses, elsewhere.deleted)).toEqual(elsewhere);
  });

  it("leaves the course played when the round is deleted again later", () => {
    const first = sync(before, logged, before);
    expect(sync(first.courses, { a: played() }, first.courses).courses).toEqual({ a: played() });
    // Also when the round is deleted before the sync that added it has been answered.
    const sent = sentBy(changesBetween(before, logged), before);
    expect(applyChanges(changesBetween(before, { a: played() }, sent), first).courses).toEqual({ a: played() });
  });
});

it("carries what changed between two versions of a record over to a third", () => {
  const before = { a: played(round("r1")), b: unplayed };
  const after = { a: played(round("r1"), round("mine")), b: played() };
  const onto = { a: played(round("theirs")), c: played() };
  expect(carryOver(before, after, onto)).toEqual({ a: played(round("theirs"), round("mine")), b: played(), c: played() });
});

describe("changes sent without hearing back", () => {
  const before = { a: played(), b: unplayed };
  const after = { a: played(round("typo")), b: played() };
  const sent = sentBy(changesBetween(before, after), before);

  it("lists the rounds and played marks that were sent, on top of earlier ones", () => {
    expect(sent).toEqual({ rounds: ["typo"], played: ["b"] });
    expect(sentBy(changesBetween(after, { ...after, c: played() }), after, sent)).toEqual({ rounds: ["typo"], played: ["b", "c"] });
  });

  it("lists the course of a round that was sent, when that round is what marks it played", () => {
    const logged = { b: played(round("r1")) };
    expect(sentBy(changesBetween({ b: unplayed }, logged), { b: unplayed })).toEqual({ rounds: ["r1"], played: ["b"] });
  });

  it("unmarks a course in the account when its round was sent, then deleted here and the course unmarked", () => {
    const logged = { a: played(), b: played(round("r1")) };
    const changes = changesBetween(before, logged);
    const landed = applyChanges(changes, { courses: before, deleted: [] });
    expect(landed.courses.b?.played).toBe(true);
    const undone = changesBetween(before, before, sentBy(changes, before));
    expect(applyChanges(undone, landed).courses).toEqual(before);
  });

  it("removes a round from the account when it was sent and then deleted here", () => {
    const landed = applyChanges(changesBetween(before, after), { courses: before, deleted: [] });
    const undone = changesBetween(before, before, sent);
    expect(hasChanges(undone)).toBe(true);
    expect(applyChanges(undone, landed)).toEqual({ courses: before, deleted: ["typo"] });
  });
});

describe("replacing an account with an import", () => {
  const account = { a: played(round("r1"), round("theirs")), b: played() };

  it("holds exactly the file, un-deletes its rounds and counts the replaced ones as deleted", () => {
    const file = { a: played(round("r1"), round("back")) };
    const result = replaceAccount(file, { courses: account, deleted: ["back", "gone"] }, "mark");
    expect(result.courses).toEqual(file);
    expect(result.deleted).toEqual(["gone", "theirs", "mark"]);
  });

  it("stays within 1,000 deleted ids and always keeps its mark", () => {
    const old = Array.from({ length: 1000 }, (_, i) => `old${i}`);
    const { deleted } = replaceAccount({}, { courses: account, deleted: old }, "mark");
    expect(deleted).toHaveLength(1000);
    expect(deleted.slice(-3)).toEqual(["r1", "theirs", "mark"]);
  });
});

describe("adding a browser's record to an account", () => {
  const combine = (account: Courses, browser: Courses, deleted: string[] = []) =>
    combineRecords({ courses: account, deleted }, browser);

  it("marks a course played if either says so, and keeps every entry", () => {
    const { courses } = combine({ a: played(), b: unplayed }, { b: played(), c: played(), d: unplayed });
    expect(courses).toEqual({ a: played(), b: played(), c: played(), d: unplayed });
  });

  it("keeps the same round once, under the account's id, and every other round from both", () => {
    const { courses, renamed } = combine(
      { a: played(round("acc1", "2026-10-01", 84, "Blue tees"), round("acc2", "2026-10-02")) },
      { a: played(round("mine1", "2026-10-01", 84, "Blue tees"), round("mine2", "2026-10-03")) },
    );
    expect(ids(courses, "a")).toEqual(["acc1", "acc2", "mine2"]);
    expect([...renamed]).toEqual([["mine1", "acc1"]]);
  });

  it.each([
    ["date", round("x", "2026-10-02", 84, "n")],
    ["score", round("x", "2026-10-01", 85, "n")],
    ["missing score", round("x", "2026-10-01", null, "n")],
    ["notes", round("x", "2026-10-01", 84, "other")],
  ])("keeps both rounds when they differ in %s", (_, other) => {
    const { courses } = combine({ a: played(round("acc", "2026-10-01", 84, "n")) }, { a: played(other) });
    expect(ids(courses, "a")).toEqual(["acc", "x"]);
  });

  it("keeps the same round on two different courses", () => {
    const { courses } = combine({ a: played(round("acc")) }, { b: played(round("mine")) });
    expect([ids(courses, "a"), ids(courses, "b")]).toEqual([["acc"], ["mine"]]);
  });

  it("pairs repeated rounds one to one, so two of the same on one side stay two", () => {
    expect(ids(combine({ a: played(round("acc")) }, { a: played(round("m1"), round("m2")) }).courses, "a")).toEqual(["acc", "m2"]);
    expect(ids(combine({ a: played(round("a1"), round("a2")) }, { a: played(round("m1")) }).courses, "a")).toEqual(["a1", "a2"]);
  });

  it("gives a round a new id when the account has deleted that id, or uses it for another round", () => {
    const { courses, renamed } = combine(
      { a: played(round("1", "2026-01-01")) },
      { a: played(round("1", "2026-02-02"), round("gone", "2026-03-03")) },
      ["gone"],
    );
    const result = courses.a?.rounds ?? [];
    expect(result.map((r) => r.date)).toEqual(["2026-01-01", "2026-02-02", "2026-03-03"]);
    expect(new Set(result.map((r) => r.id)).size).toBe(3);
    expect(result.map((r) => r.id)).not.toContain("gone");
    expect(renamed.get("gone")).toBe(result[2]?.id);
  });

  it("gives the same rounds when it runs twice", () => {
    const browser = { a: played(round("m1"), round("m2", "2026-10-09")) };
    const once = combine({ a: played(round("acc")) }, browser).courses;
    expect(combine(once, browser).courses).toEqual(once);
  });
});

describe("comparing records", () => {
  it("counts a record with nothing played as empty", () => {
    expect(isEmpty({})).toBe(true);
    expect(isEmpty({ a: unplayed })).toBe(true);
    expect(isEmpty({ a: played() })).toBe(false);
    expect(isEmpty({ retired: played(round("r")) })).toBe(false);
  });

  it("calls records the same when their played marks and rounds are, whatever the ids and order", () => {
    const one = { a: played(round("1"), round("2", "2026-10-02")), b: played() };
    const two = { b: played(), a: played(round("y", "2026-10-02"), round("x")), c: unplayed };
    expect(sameRecord(one, two)).toBe(true);
    expect(sameRecord(one, { ...two, c: played() })).toBe(false);
    expect(sameRecord({ ...one, c: played() }, two)).toBe(false);
    expect(sameRecord(one, { ...two, a: played(round("x")) })).toBe(false);
    expect(sameRecord({ a: played(round("1")) }, { a: played(round("1"), round("2")) })).toBe(false);
    expect(sameRecord({ a: played(round("1")) }, { b: played(round("1")) })).toBe(false);
  });

  it("renames rounds and leaves the rest", () => {
    const renamed = renameRounds({ a: played(round("1"), round("2")) }, new Map([["1", "2"], ["2", "3"]]));
    expect(ids(renamed, "a")).toEqual(["2", "3"]);
  });
});

describe("one record saved by two tabs", () => {
  it("finds the rounds whose ids changed, pairing equal rounds one to one", () => {
    const before = { a: played(round("same"), round("x1"), round("x2"), round("x3")), b: played(round("gone", "2026-10-05")) };
    const after = { a: played(round("y1"), round("same"), round("y2"), round("new", "2026-10-09")), c: played(round("y3")) };
    expect([...changedIds(before, after)]).toEqual([
      ["x1", "y1"],
      ["x2", "y2"],
    ]);
    expect(changedIds(before, before).size).toBe(0);
  });

  it("knows whether the later one still has everything", () => {
    const before = { a: played(round("r1")), b: played() };
    expect(keepsAll(before, { ...before, c: played(round("r2")) })).toBe(true);
    expect(keepsAll({}, {})).toBe(true);
    expect(keepsAll(before, { ...before, a: played() })).toBe(false);
    expect(keepsAll(before, { a: before.a })).toBe(false);
    expect(keepsAll(before, { ...before, b: unplayed })).toBe(false);
  });
});
