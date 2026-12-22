import { describe, expect, it } from "vitest";
import {
  CORRUPT_PREFIX,
  RECORD_KEY,
  createRecordStore,
  isRoundDate,
  parseImport,
  summarizeImport,
  validateEntry,
  validateRecord,
  validateRound,
  type Result,
} from "./record";
import { MemoryStorage } from "./test-helpers";

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(`expected ok, got error: ${result.error}`);
  return result.value;
}

function error<T>(result: Result<T>): string {
  if (result.ok) throw new Error("expected an error");
  return result.error;
}

const NOW = new Date("2026-12-17T14:00:00.000Z");

describe("round dates", () => {
  it("accepts real dates on or after 1900-01-01, including future ones", () => {
    for (const date of ["1900-01-01", "2024-02-29", "2026-12-17", "2031-06-30", "9999-12-31"]) {
      expect(isRoundDate(date), date).toBe(true);
    }
  });

  it("rejects impossible, early or badly written dates", () => {
    for (const date of ["1899-12-31", "2023-02-29", "2026-04-31", "2026-13-01", "2026-00-10", "2026-01-00", "2026-1-5", "26-01-05", "2026-01-05T00:00", ""]) {
      expect(isRoundDate(date), date).toBe(false);
    }
  });
});

describe("validateRound", () => {
  it("keeps a valid round and drops unknown fields", () => {
    expect(value(validateRound({ date: "2026-10-12", score: 84, notes: "Blue tees", extra: 1 }))).toStrictEqual({
      date: "2026-10-12",
      score: 84,
      notes: "Blue tees",
    });
  });

  it("fills a missing score with null and missing notes with an empty string, and trims notes", () => {
    expect(value(validateRound({ date: "2026-10-12" }))).toEqual({ date: "2026-10-12", score: null, notes: "" });
    expect(value(validateRound({ date: "2026-10-12", score: null, notes: "  windy  " }))).toEqual({
      date: "2026-10-12",
      score: null,
      notes: "windy",
    });
  });

  it("accepts scores from 18 to 200 and rejects anything else", () => {
    expect(value(validateRound({ date: "2026-10-12", score: 18 })).score).toBe(18);
    expect(value(validateRound({ date: "2026-10-12", score: 200 })).score).toBe(200);
    for (const score of [17, 201, 85.5, "85", Number.NaN, true]) {
      expect(error(validateRound({ date: "2026-10-12", score })), String(score)).toBe(
        "the score must be a whole number from 18 to 200",
      );
    }
  });

  it("rejects a missing or invalid date, non-text notes and non-objects", () => {
    expect(error(validateRound({ score: 80 }))).toBe("the date is missing");
    expect(error(validateRound({ date: "" }))).toBe("the date is missing");
    expect(error(validateRound({ date: "2026-02-30" }))).toContain('"2026-02-30" is not a real date');
    expect(error(validateRound({ date: 20261012 }))).toContain("is not a real date");
    expect(error(validateRound({ date: "2026-10-12", notes: 5 }))).toBe("the notes are not text");
    expect(error(validateRound(null))).toBe("the round is not an object");
    expect(error(validateRound([]))).toBe("the round is not an object");
  });
});

describe("validateEntry", () => {
  it("defaults played to false and rounds to none", () => {
    expect(value(validateEntry({}))).toEqual({ played: false, rounds: [] });
  });

  it("marks an entry with rounds as played, whatever it says", () => {
    expect(value(validateEntry({ played: false, rounds: [{ date: "2026-10-12" }] })).played).toBe(true);
  });

  it("drops unknown fields", () => {
    expect(value(validateEntry({ played: true, rounds: [], favourite: true }))).toStrictEqual({ played: true, rounds: [] });
  });

  it("rejects a bad played flag, a bad rounds list or a bad round, naming the round", () => {
    expect(error(validateEntry({ played: "yes" }))).toBe("played must be true or false");
    expect(error(validateEntry({ rounds: {} }))).toBe("rounds must be a list");
    expect(error(validateEntry({ rounds: [{ date: "2026-10-12" }, { date: "2026-10-12", score: 7 }] }))).toBe(
      "round 2: the score must be a whole number from 18 to 200",
    );
    expect(error(validateEntry("played"))).toBe("the entry is not an object");
  });
});

describe("validateRecord", () => {
  it("accepts a version 1 record and keeps entries for courses not in the list", () => {
    const record = value(validateRecord({ version: 1, courses: { "old-course": { played: true, rounds: [] } } }));
    expect(record.courses["old-course"]).toEqual({ played: true, rounds: [] });
  });

  it("rejects a missing or unknown version and a missing courses object", () => {
    expect(error(validateRecord({ courses: {} }))).toBe("the record has no version");
    expect(error(validateRecord({ version: 2, courses: {} }))).toBe(
      "the record has version 2, which this app does not know",
    );
    expect(error(validateRecord({ version: "1", courses: {} }))).toContain('version "1"');
    expect(error(validateRecord({ version: 1 }))).toBe("the record is version 1 but has no courses object");
    expect(error(validateRecord({ version: 1, courses: [] }))).toBe("the record is version 1 but has no courses object");
  });

  it("names the course id of an entry that fails", () => {
    expect(error(validateRecord({ version: 1, courses: { "bethpage-black": { rounds: [{ date: "x" }] } } }))).toBe(
      'course "bethpage-black": round 1: the date "x" is not a real date written YYYY-MM-DD, on or after 1900-01-01',
    );
  });
});

describe("parseImport", () => {
  it("rejects text that is not JSON, or JSON that is not an object", () => {
    expect(error(parseImport("{nope"))).toBe("the file is not valid JSON");
    for (const text of ["[]", "null", "3", '"record"']) {
      expect(error(parseImport(text)), text).toBe("the file is JSON but not a record object");
    }
  });

  it("converts the prototype's unversioned export to version 1", () => {
    const record = value(
      parseImport(
        JSON.stringify({
          "bethpage-black": { played: true, rounds: [{ date: "2026-10-12", score: 88, notes: "" }] },
          "rock-spring": { played: false, rounds: [{ date: "2026-09-01", score: null, notes: "fun" }] },
          "knoll-west": { played: false, rounds: [] },
        }),
      ),
    );
    expect(record.version).toBe(1);
    expect(record.courses["rock-spring"]).toEqual({ played: true, rounds: [{ date: "2026-09-01", score: null, notes: "fun" }] });
    expect(record.courses["knoll-west"]).toEqual({ played: false, rounds: [] });
  });

  it("accepts an empty backup in either format", () => {
    expect(Object.keys(value(parseImport("{}")).courses)).toEqual([]);
    expect(Object.keys(value(parseImport('{"version":1,"courses":{}}')).courses)).toEqual([]);
  });

  it("checks versioned files with the record rules", () => {
    expect(error(parseImport('{"version":3,"courses":{}}'))).toBe("the record has version 3, which this app does not know");
    expect(error(parseImport('{"version":1}'))).toBe("the record is version 1 but has no courses object");
  });

  it("names the course id of a prototype entry that fails", () => {
    expect(error(parseImport('{"ballyowen":{"played":1}}'))).toBe('course "ballyowen": played must be true or false');
  });

  it("keeps an id of __proto__ as an ordinary entry", () => {
    const record = value(parseImport('{"__proto__":{"played":true}}'));
    expect(Object.keys(record.courses)).toEqual(["__proto__"]);
    expect(JSON.parse(JSON.stringify(record)).courses).toEqual(JSON.parse('{"__proto__":{"played":true,"rounds":[]}}'));
  });
});

describe("summarizeImport", () => {
  it("counts listed courses played, their rounds, and entries not in the list", () => {
    const record = value(
      parseImport(
        JSON.stringify({
          a: { played: true, rounds: [{ date: "2026-01-02" }, { date: "2026-01-03" }] },
          b: { played: false, rounds: [{ date: "2026-01-02" }] },
          c: { played: false },
          gone: { played: true, rounds: [{ date: "2026-01-02" }] },
        }),
      ),
    );
    expect(summarizeImport(record, new Set(["a", "b", "c"]))).toEqual({ played: 2, rounds: 3, unlisted: 1 });
  });
});

describe("record store", () => {
  const setup = (saved?: string) => {
    const storage = new MemoryStorage();
    if (saved !== undefined) storage.setItem(RECORD_KEY, saved);
    const store = createRecordStore(() => storage, () => NOW);
    store.load();
    return { storage, store };
  };

  // Written out here, not imported: a renamed key would leave every record already saved behind.
  it("saves and loads under nyc-golf-record-v1, and backs up under nyc-golf-record-v1-corrupt-", () => {
    const storage = new MemoryStorage();
    storage.setItem("nyc-golf-record-v1", '{"version":1,"courses":{"rock-spring":{"played":true,"rounds":[]}}}');
    const store = createRecordStore(() => storage, () => NOW);
    store.load();
    expect(store.entry("rock-spring").played).toBe(true);
    store.togglePlayed("rock-spring");
    expect(JSON.parse(storage.getItem("nyc-golf-record-v1") ?? "")).toEqual({
      version: 1,
      courses: { "rock-spring": { played: false, rounds: [] } },
    });
    storage.setItem("nyc-golf-record-v1", "{broken");
    store.load();
    expect(storage.getItem("nyc-golf-record-v1-corrupt-2026-12-17T14:00:00.000Z")).toBe("{broken");
  });

  it("starts empty when nothing is saved, without writing anything", () => {
    const { storage, store } = setup();
    expect(store.record).toEqual({ version: 1, courses: {} });
    expect(storage.length).toBe(0);
  });

  it("loads a saved record, marking entries with rounds as played", () => {
    const { store } = setup(
      JSON.stringify({ version: 1, courses: { "rock-spring": { played: false, rounds: [{ date: "2026-09-01" }] } } }),
    );
    expect(store.entry("rock-spring")).toEqual({ played: true, rounds: [{ date: "2026-09-01", score: null, notes: "" }] });
  });

  it.each([
    ["is not valid JSON", "{broken"],
    ["fails the validator", JSON.stringify({ version: 1, courses: { x: { played: "yes" } } })],
    ["is in the prototype's unversioned shape", JSON.stringify({ x: { played: true, rounds: [] } })],
  ])("backs up saved data that %s, then saves and starts with an empty record", (_, raw) => {
    const { storage, store } = setup(raw);
    expect(storage.getItem(`${CORRUPT_PREFIX}2026-12-17T14:00:00.000Z`)).toBe(raw);
    expect(JSON.parse(storage.getItem(RECORD_KEY) ?? "")).toEqual({ version: 1, courses: {} });
    expect(store.record).toEqual({ version: 1, courses: {} });
    expect(store.corruptCopies()).toEqual([`${CORRUPT_PREFIX}2026-12-17T14:00:00.000Z`]);
  });

  it("never writes a backup over an earlier one", () => {
    const storage = new MemoryStorage();
    storage.setItem(`${CORRUPT_PREFIX}2026-12-17T14:00:00.000Z`, "first");
    storage.setItem(RECORD_KEY, "second");
    createRecordStore(() => storage, () => NOW).load();
    expect(storage.getItem(`${CORRUPT_PREFIX}2026-12-17T14:00:00.000Z`)).toBe("first");
    expect(storage.getItem(`${CORRUPT_PREFIX}2026-12-17T14:00:00.001Z`)).toBe("second");
  });

  it("saves nothing for the rest of the session when the backup cannot be written", () => {
    const storage = new MemoryStorage();
    storage.setItem(RECORD_KEY, "{broken");
    storage.failWrites = true;
    const store = createRecordStore(() => storage, () => NOW);
    store.load();
    expect(store.saveBlocked).toBe(true);
    expect(store.hasUnsavedChanges).toBe(false);
    storage.failWrites = false;
    expect(store.togglePlayed("ballyowen")).toBe(true);
    expect(store.hasUnsavedChanges).toBe(true);
    store.load();
    expect(storage.getItem(RECORD_KEY)).toBe("{broken");
    expect(storage.length).toBe(1);
  });

  it("keeps working in memory when localStorage cannot be reached", () => {
    const store = createRecordStore(() => {
      throw new DOMException("The operation is insecure.", "SecurityError");
    }, () => NOW);
    store.load();
    expect(store.togglePlayed("ballyowen")).toBe(true);
    expect(store.entry("ballyowen").played).toBe(true);
    expect(store.saveFailed).toBe(true);
    expect(store.corruptCopies()).toEqual([]);
  });

  it("flags a failed save and clears the flag once a save works", () => {
    const { storage, store } = setup();
    storage.failWrites = true;
    store.togglePlayed("ballyowen");
    expect(store.saveFailed).toBe(true);
    expect(store.entry("ballyowen").played).toBe(true);
    storage.failWrites = false;
    store.togglePlayed("rock-spring");
    expect(store.saveFailed).toBe(false);
    expect(JSON.parse(storage.getItem(RECORD_KEY) ?? "").courses.ballyowen.played).toBe(true);
  });

  it("reports changes that could not be saved until a save works", () => {
    const { storage, store } = setup();
    expect(store.hasUnsavedChanges).toBe(false);
    storage.failWrites = true;
    store.togglePlayed("ballyowen");
    expect(store.hasUnsavedChanges).toBe(true);
    storage.failWrites = false;
    store.togglePlayed("rock-spring");
    expect(store.hasUnsavedChanges).toBe(false);
  });

  it("refuses to unmark a course that has rounds", () => {
    const { store } = setup();
    store.addRound("ballyowen", { date: "2026-10-12", score: 80, notes: "" });
    expect(store.togglePlayed("ballyowen")).toBe(false);
    expect(store.entry("ballyowen").played).toBe(true);
  });

  it("marks a course played when a round is logged, and keeps it played when rounds are deleted", () => {
    const { storage, store } = setup();
    store.addRound("ballyowen", { date: "2026-10-12", score: 80, notes: "" });
    store.addRound("ballyowen", { date: "2026-10-13", score: null, notes: "" });
    store.deleteRound("ballyowen", 0);
    store.deleteRound("ballyowen", 0);
    expect(store.entry("ballyowen")).toEqual({ played: true, rounds: [] });
    expect(JSON.parse(storage.getItem(RECORD_KEY) ?? "")).toEqual({
      version: 1,
      courses: { ballyowen: { played: true, rounds: [] } },
    });
  });

  it("keeps entries for courses not in the list in storage and exports", () => {
    const { storage, store } = setup(JSON.stringify({ version: 1, courses: { retired: { played: true, rounds: [] } } }));
    store.togglePlayed("ballyowen");
    expect(JSON.parse(storage.getItem(RECORD_KEY) ?? "").courses.retired).toEqual({ played: true, rounds: [] });
    expect(JSON.parse(store.exportText()).courses.retired).toEqual({ played: true, rounds: [] });
  });

  it("lists, reads and deletes backups, ignoring other keys on the origin", () => {
    const { storage, store } = setup();
    storage.setItem(`${CORRUPT_PREFIX}2026-12-02T00:00:00.000Z`, "b");
    storage.setItem(`${CORRUPT_PREFIX}2026-12-01T00:00:00.000Z`, "a");
    storage.setItem("toastsite-theme", "dark");
    expect(store.corruptCopies()).toEqual([`${CORRUPT_PREFIX}2026-12-01T00:00:00.000Z`, `${CORRUPT_PREFIX}2026-12-02T00:00:00.000Z`]);
    expect(store.readCopy(`${CORRUPT_PREFIX}2026-12-02T00:00:00.000Z`)).toBe("b");
    store.deleteCopy(`${CORRUPT_PREFIX}2026-12-01T00:00:00.000Z`);
    expect(store.corruptCopies()).toEqual([`${CORRUPT_PREFIX}2026-12-02T00:00:00.000Z`]);
  });
});
