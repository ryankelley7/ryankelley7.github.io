import { describe, expect, it } from "vitest";
import {
  CORRUPT_PREFIX,
  OWNER_KEY,
  RECORD_KEY,
  REPLACED_PREFIX,
  createRecordStore,
  isRoundDate,
  newId,
  parseImport,
  parseRecordText,
  recordText,
  summarizeImport,
  validateEntry,
  validateRecord,
  validateRound,
  type Courses,
  type Result,
  type RecordStore,
  type SyncState,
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
// A round that was saved or imported without an id gets a random one.
const anId = expect.stringMatching(/^[0-9a-f]{32}$/) as unknown as string;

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
    expect(value(validateRound({ id: "r1", date: "2026-10-12", score: 84, notes: "Blue tees", extra: 1 }))).toStrictEqual({
      id: "r1",
      date: "2026-10-12",
      score: 84,
      notes: "Blue tees",
    });
  });

  it("fills a missing score with null and missing notes with an empty string, and trims notes", () => {
    expect(value(validateRound({ date: "2026-10-12" }))).toEqual({ id: anId, date: "2026-10-12", score: null, notes: "" });
    expect(value(validateRound({ date: "2026-10-12", score: null, notes: "  windy  " }))).toEqual({
      id: anId,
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

describe("round ids", () => {
  const idsOf = (rounds: unknown[]) => value(validateEntry({ rounds })).rounds.map((round) => round.id);

  it("keeps a usable id of 1 to 64 characters", () => {
    expect(idsOf([{ id: "a", date: "2026-10-12" }, { id: "x".repeat(64), date: "2026-10-12" }])).toEqual(["a", "x".repeat(64)]);
  });

  it("gives a missing, unusable or repeated id a new one instead of rejecting the round", () => {
    const rounds = [undefined, "", "x".repeat(65), 7, null, "a", "a"].map((id) => ({ id, date: "2026-10-12" }));
    const ids = idsOf(rounds);
    expect(ids.map((id) => id === "a")).toEqual([false, false, false, false, false, true, false]);
    expect(ids.filter((id) => id !== "a")).toEqual(Array.from({ length: 6 }, () => anId));
    expect(new Set(ids).size).toBe(7);
  });

  it("counts an id as repeated anywhere in the same record, not only on the same course", () => {
    const round = { id: "a", date: "2026-10-12" };
    const record = value(validateRecord({ version: 1, courses: { one: { rounds: [round] }, two: { rounds: [round] } } }));
    expect(record.courses.one?.rounds[0]?.id).toBe("a");
    expect(record.courses.two?.rounds[0]?.id).toEqual(anId);
  });

  it("are random and never the same twice", () => {
    expect(new Set(Array.from({ length: 100 }, newId)).size).toBe(100);
  });
});

describe("the text an account holds", () => {
  it("is the same JSON as an export, without line breaks, and reads back the same", () => {
    const record = value(parseImport('{"__proto__":{"played":true},"ballyowen":{"rounds":[{"id":"r1","date":"2026-10-12"}]}}'));
    const text = recordText(record.courses);
    expect(text).not.toContain("\n");
    expect(JSON.parse(text)).toEqual(JSON.parse(JSON.stringify(record)));
    expect(value(parseRecordText(text))).toEqual(record);
  });

  it("is refused when it is not JSON or fails the validator", () => {
    expect(error(parseRecordText("{oops"))).toBe("the record is not valid JSON");
    expect(error(parseRecordText(""))).toBe("the record is not valid JSON");
    expect(error(parseRecordText('{"version":2,"courses":{}}'))).toContain("version 2");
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
    expect(record.courses["rock-spring"]).toEqual({ played: true, rounds: [{ id: anId, date: "2026-09-01", score: null, notes: "fun" }] });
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
    expect(store.entry("rock-spring")).toEqual({ played: true, rounds: [{ id: anId, date: "2026-09-01", score: null, notes: "" }] });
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
    store.addRound("ballyowen", { id: "r1", date: "2026-10-12", score: 80, notes: "" });
    expect(store.togglePlayed("ballyowen")).toBe(false);
    expect(store.entry("ballyowen").played).toBe(true);
  });

  it("marks a course played when a round is logged, and keeps it played when rounds are deleted", () => {
    const { storage, store } = setup();
    store.addRound("ballyowen", { id: "r1", date: "2026-10-12", score: 80, notes: "" });
    store.addRound("ballyowen", { id: "r2", date: "2026-10-13", score: null, notes: "" });
    store.deleteRound("ballyowen", "r1");
    store.deleteRound("ballyowen", "r2");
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

describe("new round ids in the store", () => {
  const oldRecord = { version: 1, courses: { ballyowen: { played: true, rounds: [{ date: "2026-10-12", score: 80, notes: "" }] } } };

  it("are saved straight away, so every later visit finds the same ones", () => {
    const storage = new MemoryStorage();
    storage.setItem(RECORD_KEY, JSON.stringify(oldRecord));
    const store = createRecordStore(() => storage, () => NOW);
    store.load();
    const id = store.entry("ballyowen").rounds[0]?.id;
    expect(id).toEqual(anId);
    expect(JSON.parse(storage.getItem(RECORD_KEY) ?? "").courses.ballyowen.rounds[0].id).toBe(id);
    store.load();
    expect(store.entry("ballyowen").rounds[0]?.id).toBe(id);
  });

  it("are not reported as a failed save when there is no room, since nothing the person did is lost", () => {
    const storage = new MemoryStorage();
    storage.setItem(RECORD_KEY, JSON.stringify(oldRecord));
    storage.failWrites = true;
    const store = createRecordStore(() => storage, () => NOW);
    store.load();
    expect(store.entry("ballyowen").rounds).toHaveLength(1);
    expect(store.saveFailed).toBe(false);
    expect(store.hasUnsavedChanges).toBe(false);
  });
});

describe("a record linked to an account", () => {
  const round = { id: "r1", date: "2026-10-12", score: 80, notes: "" };
  const courses = { ballyowen: { played: true, rounds: [round] } };
  const link: SyncState = { uid: "al", name: "Al", createdAt: 5, courses };
  const setup = (sync?: unknown) => {
    const storage = new MemoryStorage();
    if (sync !== undefined) storage.setItem(RECORD_KEY, JSON.stringify({ version: 1, courses, sync }));
    const store = createRecordStore(() => storage, () => NOW);
    store.load();
    return { storage, store, saved: () => JSON.parse(storage.getItem(RECORD_KEY) ?? "null") };
  };

  it("is saved with its link in one write, and the owner separately", () => {
    const { storage, store, saved } = setup();
    expect(store.commit(courses, link)).toBe(true);
    expect(saved()).toEqual({ version: 1, courses, sync: link });
    expect(JSON.parse(storage.getItem(OWNER_KEY) ?? "")).toEqual({ uid: "al", name: "Al" });
    store.togglePlayed("knoll-west");
    expect(saved().sync).toEqual(link);
    expect(saved().courses["knoll-west"].played).toBe(true);
  });

  it("never exports the link, or keeps it in a copy set aside", () => {
    const { storage, store } = setup(link);
    expect(JSON.parse(store.exportText())).toEqual({ version: 1, courses });
    const key = store.setAside() ?? "";
    expect(key).toBe(`${REPLACED_PREFIX}2026-12-17T14:00:00.000Z`);
    expect(JSON.parse(storage.getItem(key) ?? "")).toEqual({ version: 1, courses });
    expect(store.setAside()).toBe(`${REPLACED_PREFIX}2026-12-17T14:00:00.001Z`);
    expect(store.replacedCopies()).toHaveLength(2);
    expect(store.corruptCopies()).toEqual([]);
  });

  it("changes nothing when a sync's result cannot be saved", () => {
    const { storage, store, saved } = setup(link);
    storage.failWrites = true;
    expect(store.commit({}, null)).toBe(false);
    expect(store.setAside()).toBeNull();
    expect(store.record.courses).toEqual(courses);
    expect(store.sync).toEqual(link);
    expect(saved()).toEqual({ version: 1, courses, sync: link });
    expect(store.saveFailed).toBe(false);
  });

  it("never lets a sync's result replace changes that could not be saved", () => {
    const { storage, store } = setup(link);
    storage.failWrites = true;
    store.togglePlayed("knoll-west");
    expect(store.refresh()).toBe(false);
    storage.failWrites = false;
    expect(store.commit({}, link)).toBe(false);
    expect(store.entry("knoll-west").played).toBe(true);
  });

  describe("with a change that could not be saved, tries again when it is refreshed", () => {
    const mine = { id: "mine", date: "2026-11-01", score: 85, notes: "" };
    const theirs = { id: "theirs", date: "2026-11-02", score: 95, notes: "" };
    const setupUnsaved = (sync?: unknown, change = (store: RecordStore) => store.addRound("ballyowen", mine)) => {
      const all = setup(sync ?? null);
      all.storage.failWrites = true;
      change(all.store);
      expect(all.store.saveFailed).toBe(true);
      all.storage.failWrites = false;
      return all;
    };

    it("and saves it with its link", () => {
      const { store, saved } = setupUnsaved(link);
      expect(store.refresh()).toBe(true);
      expect(saved()).toEqual({ version: 1, courses: { ballyowen: { played: true, rounds: [round, mine] } }, sync: link });
      expect(store.hasUnsavedChanges).toBe(false);
      expect(store.saveFailed).toBe(false);
    });

    it("and adds it to what another tab has saved and synced since", () => {
      const { storage, store, saved } = setupUnsaved(link);
      const newer = { "rock-spring": { played: true, rounds: [theirs] }, ballyowen: courses.ballyowen };
      storage.setItem(RECORD_KEY, JSON.stringify({ version: 1, courses: newer, sync: { ...link, courses: newer } }));
      expect(store.refresh()).toBe(true);
      expect(store.record.courses).toEqual({ ...newer, ballyowen: { played: true, rounds: [round, mine] } });
      expect(saved()).toEqual({ version: 1, courses: store.record.courses, sync: { ...link, courses: newer } });
    });

    it("and does the same when the next change is saved instead", () => {
      const { storage, store, saved } = setupUnsaved(link);
      const newer = { "rock-spring": { played: true, rounds: [theirs] }, ballyowen: courses.ballyowen };
      storage.setItem(RECORD_KEY, JSON.stringify({ version: 1, courses: newer, sync: link }));
      store.togglePlayed("knoll-west");
      expect(saved().courses).toEqual({
        "rock-spring": { played: true, rounds: [theirs] },
        ballyowen: { played: true, rounds: [round, mine] },
        "knoll-west": { played: true, rounds: [] },
      });
      expect(store.record.courses).toEqual(saved().courses);
      expect(store.hasUnsavedChanges).toBe(false);
    });

    it("and saves it again when localStorage has been cleared since", () => {
      const { storage, store, saved } = setupUnsaved(link);
      storage.clear();
      expect(store.refresh()).toBe(true);
      expect(saved().courses.ballyowen.rounds).toEqual([round, mine]);
      expect(saved().sync).toEqual(link);
    });

    it("and saves an import as it is, whatever another tab has saved since", () => {
      const file = { version: 1 as const, courses: { "rock-spring": { played: true, rounds: [mine] } } };
      const { storage, store, saved } = setupUnsaved(link, (target) => target.replace(file));
      storage.setItem(RECORD_KEY, JSON.stringify({ version: 1, courses: { ballyowen: { played: true, rounds: [round, theirs] } }, sync: link }));
      expect(store.refresh()).toBe(true);
      expect(saved().courses).toEqual(file.courses);
      expect(saved().sync.replace).toEqual(anId);
    });

    describe("and knows whose record it was", () => {
      const al = JSON.stringify({ uid: "al", name: "Al" });
      const sam = JSON.stringify({ uid: "sam", name: "Sam" });
      /** A tab with a record that is not linked, belongs to `owner`, and has a round it could not save. */
      const setupOwned = (owner: string | null, had: Courses = courses, change = (store: RecordStore) => store.addRound("knoll-west", mine)) => {
        const storage = new MemoryStorage();
        storage.setItem(RECORD_KEY, JSON.stringify({ version: 1, courses: had }));
        if (owner) storage.setItem(OWNER_KEY, owner);
        const store = createRecordStore(() => storage, () => NOW);
        store.load();
        storage.failWrites = true;
        change(store);
        storage.failWrites = false;
        return { storage, store, saved: () => JSON.parse(storage.getItem(RECORD_KEY) ?? "null") };
      };
      const anotherTab = (storage: MemoryStorage, owner: string | null, now: object) => {
        if (owner) storage.setItem(OWNER_KEY, owner);
        storage.setItem(RECORD_KEY, JSON.stringify({ version: 1, ...now }));
      };

      it.each([
        ["with other rounds", { "rock-spring": { played: true, rounds: [theirs] } }],
        // The saved text is then the same as before, and only the owner tells them apart.
        ["with the same marks", { ballyowen: { played: true, rounds: [] } }],
      ])("so it is not added to someone else's record %s", (_, now) => {
        const { storage, store, saved } = setupOwned(sam, { ballyowen: { played: true, rounds: [] } });
        anotherTab(storage, al, { courses: now });
        expect(store.refresh()).toBe(false);
        store.togglePlayed("rock-spring");
        expect(saved()).toEqual({ version: 1, courses: now });
        expect(storage.getItem(OWNER_KEY)).toBe(al);
        expect(store.entry("knoll-west").rounds).toEqual([mine]);
        expect(store.entry("rock-spring").played).toBe(true);
        // The page still shows Sam's record, so that is whose it says it is.
        expect(store.owner).toEqual({ uid: "sam", name: "Sam" });
        expect(store.hasUnsavedChanges).toBe(true);
        expect(store.saveFailed).toBe(true);
      });

      it.each([
        ["that person's", al],
        ["nobody's yet", null],
      ])("so it is added once another tab has linked it, when it was %s", (_, owner) => {
        const { storage, store, saved } = setupOwned(owner);
        // Adding it to the account gave the round the account's id, and brought the account's rounds.
        const now = { ballyowen: { played: true, rounds: [{ ...round, id: "account" }, theirs] } };
        anotherTab(storage, al, { courses: now, sync: { ...link, courses: now, added: true } });
        expect(store.refresh()).toBe(true);
        expect(saved().courses).toEqual({ ...now, "knoll-west": { played: true, rounds: [mine] } });
        expect(saved().sync).toEqual({ ...link, courses: now, added: true });
        expect(store.record.courses).toEqual(saved().courses);
        expect(store.hasUnsavedChanges).toBe(false);
      });

      it("so a round deleted here is found again when another tab has given it another id", () => {
        const { storage, store, saved } = setupOwned(null, courses, (target) => target.deleteRound("ballyowen", round.id));
        const now = { ballyowen: { played: true, rounds: [theirs, { ...round, id: "account" }] } };
        anotherTab(storage, al, { courses: now, sync: { ...link, courses: now, added: true } });
        expect(store.refresh()).toBe(true);
        expect(saved().courses).toEqual({ ballyowen: { played: true, rounds: [theirs] } });
      });

      it.each([
        ["a round", courses],
        ["a played mark", { "rock-spring": { played: true, rounds: [] } }],
      ])("so it stays on the page when another tab has replaced a record nobody owned, which had %s", (_, had) => {
        const { storage, store, saved } = setupOwned(null, had);
        // The account may hold all of the old record too. Without `added`, that proves nothing.
        const now = { ...had, "retired": { played: true, rounds: [theirs] } };
        anotherTab(storage, al, { courses: now, sync: { ...link, courses: now } });
        expect(store.refresh()).toBe(false);
        expect(store.refusal).toEqual({ kind: "other-record", name: "Al" });
        expect(saved().courses).toEqual(now);
        expect(store.entry("knoll-west").rounds).toEqual([mine]);
        expect(store.hasUnsavedChanges).toBe(true);
      });

      it("so it is saved when an older version of the page has dropped the link and the ids", () => {
        const { storage, store, saved } = setupUnsaved(link);
        const bare = { date: round.date, score: round.score, notes: round.notes };
        anotherTab(storage, al, { courses: { ballyowen: { played: true, rounds: [bare] } } });
        expect(store.refresh()).toBe(true);
        expect(saved()).toEqual({ version: 1, courses: { ballyowen: { played: true, rounds: [{ ...round, id: anId }, mine] } } });
        expect(store.owner).toEqual({ uid: "al", name: "Al" });
      });

      it("so the record still has its owner when localStorage has been cleared since", () => {
        const { storage, store, saved } = setupOwned(sam);
        storage.clear();
        expect(store.refresh()).toBe(true);
        expect(saved().courses).toEqual({ ...courses, "knoll-west": { played: true, rounds: [mine] } });
        expect(store.owner).toEqual({ uid: "sam", name: "Sam" });
      });
    });

    it.each([
      ["linked it to someone else", { version: 1, courses: {}, sync: { ...link, uid: "sam", name: "Sam" } }],
      ["dropped the link", { version: 1, courses: {} }],
      ["left something unreadable", { version: 9 }],
    ])("but keeps it on the page when another tab has %s", (_, now) => {
      const { storage, store, saved } = setupUnsaved(link);
      storage.setItem(RECORD_KEY, JSON.stringify(now));
      expect(store.refresh()).toBe(false);
      expect(saved()).toEqual(now);
      expect(store.entry("ballyowen").rounds).toEqual([round, mine]);
      expect(store.hasUnsavedChanges).toBe(true);
    });
  });

  describe("when another tab has saved something this one has not heard about yet", () => {
    const theirs = { id: "theirs", date: "2026-11-02", score: 95, notes: "" };

    it("adds a change to it", () => {
      const { storage, store, saved } = setup(link);
      const newer = { ballyowen: { played: true, rounds: [round, theirs] } };
      storage.setItem(RECORD_KEY, JSON.stringify({ version: 1, courses: newer, sync: { ...link, courses: newer } }));
      store.togglePlayed("knoll-west");
      expect(saved()).toEqual({
        version: 1,
        courses: { ...newer, "knoll-west": { played: true, rounds: [] } },
        sync: { ...link, courses: newer },
      });
      expect(store.record.courses).toEqual(saved().courses);
    });

    it("never writes one person's record over another's", () => {
      const { storage, store, saved } = setup({ ...link, uid: "sam", name: "Sam" });
      const now = { version: 1, courses: { "rock-spring": { played: true, rounds: [theirs] } }, sync: link };
      storage.setItem(RECORD_KEY, JSON.stringify(now));
      store.togglePlayed("knoll-west");
      expect(saved()).toEqual(now);
      expect(store.entry("knoll-west").played).toBe(true);
      expect(store.hasUnsavedChanges).toBe(true);
    });
  });

  it("reads what another tab saved when it is refreshed, and nothing when storage is unavailable", () => {
    const { storage, store } = setup(link);
    storage.setItem(RECORD_KEY, JSON.stringify({ version: 1, courses: {}, sync: link }));
    expect(store.refresh()).toBe(true);
    expect(store.record.courses).toEqual({});
    const blocked = createRecordStore(() => {
      throw new DOMException("The operation is insecure.", "SecurityError");
    }, () => NOW);
    blocked.togglePlayed("ballyowen");
    expect(blocked.refresh()).toBe(false);
    expect(blocked.entry("ballyowen").played).toBe(true);
  });

  it("marks an import, so the next sync replaces the account's record", () => {
    const { store, saved } = setup({ ...link, sent: { rounds: ["r1"], played: [] } });
    const file = { version: 1 as const, courses: { "rock-spring": { played: true, rounds: [] } } };
    store.replace(file);
    expect(saved()).toEqual({ ...file, sync: { ...link, courses: file.courses, replace: anId } });
    const first = store.sync?.replace;
    store.replace(file);
    expect(store.sync?.replace).not.toBe(first);
  });

  it("does not link a browser by importing", () => {
    const { store, saved } = setup();
    store.replace({ version: 1, courses });
    expect(saved()).toEqual({ version: 1, courses });
  });

  it.each([
    ["is missing", undefined],
    ["is not an object", "al"],
    ["has no account id", { ...link, uid: "" }],
    ["has no name", { ...link, name: undefined }],
    ["does not say when the account was made", { ...link, createdAt: "5" }],
    ["has no last-synced copy", { ...link, courses: undefined }],
    ["has a last-synced copy that fails the validator", { ...link, courses: { ballyowen: { played: "yes" } } }],
    ["has a last-synced round without an id", { ...link, courses: { ballyowen: { rounds: [{ date: "2026-10-12" }] } } }],
    ["has a malformed list of what was sent", { ...link, sent: { rounds: [1], played: [] } }],
    ["has a malformed import mark", { ...link, replace: true }],
  ])("drops a link that %s, keeping the record", (_, sync) => {
    const { store } = setup(sync ?? null);
    expect(store.sync).toBeNull();
    expect(store.record.courses).toEqual(courses);
  });

  it("knows whose record it is from the link, or from the saved owner when the link is lost", () => {
    const { storage, store } = setup(link);
    storage.setItem(OWNER_KEY, JSON.stringify({ uid: "sam", name: "Sam" }));
    expect(store.owner).toEqual({ uid: "al", name: "Al" });
    storage.setItem(RECORD_KEY, JSON.stringify({ version: 1, courses }));
    store.load();
    expect(store.owner).toEqual({ uid: "sam", name: "Sam" });
    for (const bad of ["{oops", "null", '{"uid":5,"name":"Al"}', '{"uid":"al"}']) {
      storage.setItem(OWNER_KEY, bad);
      expect(store.owner, bad).toBeNull();
    }
  });

  it("tells listeners about changes made here, not about loads or syncs", () => {
    const { store } = setup(link);
    let changes = 0;
    store.onChange(() => (changes += 1));
    store.load();
    store.commit(courses, link);
    expect(changes).toBe(0);
    store.togglePlayed("knoll-west");
    store.addRound("knoll-west", round);
    store.deleteRound("knoll-west", round.id);
    store.replace({ version: 1, courses });
    expect(changes).toBe(4);
  });
});
