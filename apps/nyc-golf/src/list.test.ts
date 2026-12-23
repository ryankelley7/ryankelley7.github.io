import { describe, expect, it } from "vitest";
import { COURSES } from "./courses";
import {
  chooseSort,
  formatDrive,
  initialState,
  listCourses,
  normalizeText,
  progress,
  recordSummary,
  regionsByRank,
  type ListState,
} from "./list";
import { emptyRecord, type CourseEntry, type GolfRecord } from "./record";

const played = (rounds = 0): CourseEntry => ({
  played: true,
  rounds: Array.from({ length: rounds }, (_, i) => ({ id: `r${i}`, date: "2026-10-01", score: 90, notes: "" })),
});

function recordOf(entries: Record<string, CourseEntry>): GolfRecord {
  const record = emptyRecord();
  Object.assign(record.courses, entries);
  return record;
}

const ids = (state: Partial<ListState>, record = emptyRecord()) =>
  listCourses(COURSES, record, { ...initialState(), ...state }).map((course) => course.id);

describe("search", () => {
  it("treats en dashes as hyphens and curly apostrophes as straight ones, ignoring case", () => {
    expect(normalizeText("Crystal Springs – Wild Turkey")).toBe("crystal springs - wild turkey");
    expect(normalizeText("BALLY’S")).toBe("bally's");
  });

  it("finds Bally's when typed with an iPhone's curly apostrophe", () => {
    expect(ids({ search: "Bally’s" })).toEqual(["bally-s-golf-links-at-ferry-point"]);
  });

  it("matches a hyphen against an en dash in a course name", () => {
    expect(ids({ search: "springs - wild" })).toEqual(["crystal-springs-wild-turkey"]);
  });

  it("covers towns, ignores case and leading or trailing spaces", () => {
    expect(ids({ search: "  FARMINGDALE " })).toEqual(["bethpage-black", "bethpage-red"]);
  });

  it("lists nothing when nothing matches", () => {
    expect(ids({ search: "zzz" })).toEqual([]);
  });
});

describe("filters", () => {
  const record = recordOf({ "bethpage-black": played(), "rock-spring": played(1) });

  it("filters by status", () => {
    expect(ids({ status: "played" }, record)).toEqual(["bethpage-black", "rock-spring"]);
    expect(ids({ status: "todo" }, record)).toHaveLength(48);
  });

  it("combines status, region and search", () => {
    expect(ids({ status: "todo", region: "Long Island", search: "bethpage" }, record)).toEqual(["bethpage-red"]);
  });

  it("keeps the open course listed even when it no longer matches", () => {
    expect(ids({ status: "todo", search: "bethpage", open: "bethpage-black" }, record)).toEqual([
      "bethpage-black",
      "bethpage-red",
    ]);
  });
});

describe("sorting", () => {
  it("starts by rank, ascending", () => {
    expect(ids({}).slice(0, 3)).toEqual(["bethpage-black", "ballyowen", "yale-golf-course"]);
  });

  it("starts a newly chosen sort ascending and reverses it when chosen again", () => {
    const state = initialState();
    chooseSort(state, "drive");
    expect([state.sort, state.dir]).toEqual(["drive", 1]);
    chooseSort(state, "drive");
    expect([state.sort, state.dir]).toEqual(["drive", -1]);
    chooseSort(state, "name");
    expect([state.sort, state.dir]).toEqual(["name", 1]);
  });

  it("puts courses without yards or slope last in both directions, by rank", () => {
    const noYards = ["bally-s-golf-links-at-ferry-point", "royce-brook"];
    expect(ids({ sort: "yards", dir: 1 }).slice(-2)).toEqual(noYards);
    expect(ids({ sort: "yards", dir: -1 }).slice(-2)).toEqual(noYards);
    const noSlope = ["bally-s-golf-links-at-ferry-point", "mountain-view", "royce-brook"];
    expect(ids({ sort: "slope", dir: 1 }).slice(-3)).toEqual(noSlope);
    expect(ids({ sort: "slope", dir: -1 }).slice(-3)).toEqual(noSlope);
    expect(ids({ sort: "yards", dir: -1 })[0]).toBe("bethpage-black");
  });

  it("breaks ties by rank, ascending, in both directions", () => {
    const up = ids({ sort: "drive", dir: 1 });
    expect(up.indexOf("bethpage-black")).toBe(up.indexOf("bethpage-red") - 1);
    const down = ids({ sort: "drive", dir: -1 });
    expect(down.slice(0, 3)).toEqual(["the-links-at-union-vale", "yale-golf-course", "casperkill"]);
    expect(down.indexOf("bethpage-black")).toBe(down.indexOf("bethpage-red") - 1);
  });

  it("sorts by name", () => {
    const names = listCourses(COURSES, emptyRecord(), { ...initialState(), sort: "name" }).map((c) => c.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "en")));
  });

  it("orders 'your record' as unplayed, played with no rounds, then by rounds", () => {
    const record = recordOf({ "rock-spring": played(2), "knoll-west": played(0), ballyowen: played(1) });
    const up = ids({ sort: "record", dir: 1 }, record);
    expect(up.slice(-3)).toEqual(["knoll-west", "ballyowen", "rock-spring"]);
    expect(up[0]).toBe("bethpage-black");
    expect(ids({ sort: "record", dir: -1 }, record).slice(0, 3)).toEqual(["rock-spring", "ballyowen", "knoll-west"]);
  });
});

describe("regions", () => {
  it("orders regions by their best-ranked course", () => {
    expect(regionsByRank(COURSES)).toEqual(["Long Island", "New Jersey", "Connecticut", "NYC", "Hudson Valley", "Pennsylvania"]);
  });
});

describe("progress", () => {
  it("counts played courses, the top 10 and 25, and rounds", () => {
    const record = recordOf({ "bethpage-black": played(2), "great-river": played(0), "hominy-hill": played(1) });
    expect(progress(COURSES, record)).toMatchObject({ played: 3, total: 50, percent: 6, top10: 2, top25: 3, rounds: 3 });
  });

  it("ignores entries for courses not in the list", () => {
    const record = recordOf({ "closed-course": played(4) });
    expect(progress(COURSES, record)).toMatchObject({ played: 0, rounds: 0 });
  });

  it("finds the closest unplayed course, ties going to the better rank", () => {
    expect(progress(COURSES, emptyRecord()).closest?.id).toBe("bally-s-golf-links-at-ferry-point");
    // With the four closest played, Middle Bay (rank 26) and Galloping Hill (rank 48) tie at 42 minutes.
    const record = recordOf({
      "bally-s-golf-links-at-ferry-point": played(),
      "hendricks-field": played(),
      "harbor-links": played(),
      "eisenhower-park-red": played(),
    });
    expect(progress(COURSES, record).closest?.id).toBe("middle-bay");
  });

  it("has no closest course once all 50 are played", () => {
    const record = recordOf(Object.fromEntries(COURSES.map((course) => [course.id, played()])));
    expect(progress(COURSES, record)).toMatchObject({ played: 50, percent: 100, closest: null });
  });
});

describe("formatting", () => {
  it("summarizes a record as the prototype did", () => {
    expect(recordSummary({ played: false, rounds: [] })).toBe("");
    expect(recordSummary({ played: true, rounds: [] })).toBe("Played");
    expect(recordSummary(played(1))).toBe("1 rd · best 90");
    expect(
      recordSummary({
        played: true,
        rounds: [
          { id: "a", date: "2026-10-01", score: 92, notes: "" },
          { id: "b", date: "2026-10-02", score: 85, notes: "" },
        ],
      }),
    ).toBe("2 rds · best 85");
    expect(recordSummary({ played: true, rounds: [{ id: "a", date: "2026-10-01", score: null, notes: "" }] })).toBe("1 rd");
  });

  it("formats drive times", () => {
    expect(formatDrive(29)).toBe("29m");
    expect(formatDrive(60)).toBe("1h 00m");
    expect(formatDrive(119)).toBe("1h 59m");
  });
});
