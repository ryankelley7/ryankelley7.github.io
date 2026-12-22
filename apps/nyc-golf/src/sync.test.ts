import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TIMEOUT } from "./backend";
import { FakeBackend, FakeServer } from "./fake-backend";
import {
  CORRUPT_PREFIX,
  OWNER_KEY,
  RECORD_KEY,
  REPLACED_PREFIX,
  createRecordStore,
  parseImport,
  type GolfRecord,
  type RecordStore,
  type Round,
} from "./record";
import { SYNC_DELAY, createSync, hasUnsyncedChanges, type Sync } from "./sync";
import { MemoryStorage } from "./test-helpers";

const NOW = new Date("2026-12-22T15:00:00.000Z");

const round = (id: string, date = "2026-10-01", score: number | null = 90, notes = ""): Round => ({ id, date, score, notes });
const played = (...rounds: Round[]) => ({ played: true, rounds });
const file = (courses: unknown): GolfRecord => {
  const parsed = parseImport(JSON.stringify({ version: 1, courses }));
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.value;
};

/** One tab of one browser. Tabs of the same browser share a storage. */
interface Tab {
  storage: MemoryStorage;
  store: RecordStore;
  backend: FakeBackend;
  sync: Sync;
  onUpdate: ReturnType<typeof vi.fn<(record: boolean) => void>>;
  onGone: ReturnType<typeof vi.fn<() => void>>;
  ids(course: string): string[];
  saved(): { courses: Record<string, { played: boolean; rounds: Round[] }>; sync?: Record<string, unknown> };
}

let server: FakeServer;

function open(uid: string, storage = new MemoryStorage()): Tab {
  const store = createRecordStore(() => storage, () => NOW);
  store.load();
  const backend = new FakeBackend(server);
  backend.setPerson({ uid, displayName: uid, email: `${uid}@example.test` });
  const onUpdate = vi.fn<(record: boolean) => void>();
  const onGone = vi.fn<() => void>();
  const sync = createSync({ store, backend, uid, onUpdate, onGone });
  store.onChange(() => sync.changed());
  return {
    storage,
    store,
    backend,
    sync,
    onUpdate,
    onGone,
    ids: (course) => store.entry(course).rounds.map((r) => r.id),
    saved: () => JSON.parse(storage.getItem(RECORD_KEY) ?? "null"),
  };
}

function save(storage: MemoryStorage, courses: unknown, extra: object = {}): MemoryStorage {
  storage.setItem(RECORD_KEY, JSON.stringify({ version: 1, courses, ...extra }));
  return storage;
}

/** A browser already linked to Al's account and synced with it. */
async function linked(storage?: MemoryStorage): Promise<Tab> {
  const tab = open("al", storage);
  await tab.sync.run();
  expect(tab.sync.linked).toBe(true);
  expect(tab.sync.problem).toBeNull();
  return tab;
}

const serverIds = (course: string, uid = "al") => server.courses(uid)[course]?.rounds.map((r) => r.id);

beforeEach(() => {
  vi.useFakeTimers();
  server = new FakeServer();
  server.addMember("al", "Al", { ballyowen: played(round("r1"), round("r2", "2026-10-02")) });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("linking a browser", () => {
  it("links without asking when the browser's record is empty, and shows the account's", async () => {
    const tab = await linked();
    expect(tab.sync.question).toBeNull();
    expect(tab.ids("ballyowen")).toEqual(["r1", "r2"]);
    expect(tab.saved().sync).toMatchObject({ uid: "al", name: "Al", createdAt: server.account("al").createdAt });
    expect(tab.saved().sync?.courses).toEqual(server.courses("al"));
    expect(JSON.parse(tab.storage.getItem(OWNER_KEY) ?? "")).toEqual({ uid: "al", name: "Al" });
    expect(tab.onUpdate).toHaveBeenLastCalledWith(true);
  });

  it("links without asking when both hold the same marks and rounds, taking the account's ids", async () => {
    const storage = save(new MemoryStorage(), { ballyowen: played(round("x2", "2026-10-02"), round("x1")), "knoll-west": { played: false } });
    const tab = await linked(storage);
    expect(tab.ids("ballyowen")).toEqual(["r1", "r2"]);
    expect(serverIds("ballyowen")).toEqual(["r1", "r2"]);
  });

  it("asks when the browser holds a different record, and syncs nothing until it is answered", async () => {
    const mine = { "knoll-west": played(round("m1"), round("m2", "2026-11-01")), "rock-spring": played() };
    const tab = open("al", save(new MemoryStorage(), mine));
    await tab.sync.run();
    expect(tab.sync.question).toEqual({ kind: "add", played: 2, rounds: 2 });
    expect(tab.sync.linked).toBe(false);
    tab.store.togglePlayed("ballyowen");
    await vi.advanceTimersByTimeAsync(SYNC_DELAY * 2);
    expect(tab.sync.question).toEqual({ kind: "add", played: 3, rounds: 2 });
    expect(Object.keys(server.courses("al"))).toEqual(["ballyowen"]);
    expect(tab.saved().sync).toBeUndefined();
    expect(tab.storage.getItem(OWNER_KEY)).toBeNull();
  });

  it("asks again on the next visit when the question was left unanswered", async () => {
    const storage = save(new MemoryStorage(), { "knoll-west": played() });
    await open("al", storage).sync.run();
    const later = open("al", storage);
    await later.sync.run();
    expect(later.sync.question).toEqual({ kind: "add", played: 1, rounds: 0 });
  });

  it("adds the browser's record to the account, keeping the same round once under the account's id", async () => {
    const storage = save(new MemoryStorage(), { ballyowen: played(round("same"), round("new", "2026-11-01")), "knoll-west": played() });
    const tab = open("al", storage);
    await tab.sync.run();
    await tab.sync.add();
    expect(tab.sync.question).toBeNull();
    expect(tab.sync.linked).toBe(true);
    expect(tab.ids("ballyowen")).toEqual(["r1", "r2", "new"]);
    expect(server.courses("al")).toEqual(tab.saved().courses);
    expect(server.courses("al")["knoll-west"]?.played).toBe(true);
    expect(tab.store.replacedCopies()).toEqual([]);
  });

  it("keeps what changes in the browser while its record is being added", async () => {
    const storage = save(new MemoryStorage(), { ballyowen: played(round("same"), round("new", "2026-11-01")) });
    const tab = open("al", storage);
    await tab.sync.run();
    tab.backend.during = () => {
      tab.store.deleteRound("ballyowen", "same");
      tab.store.addRound("ballyowen", round("later", "2026-11-05"));
    };
    await tab.sync.add();
    // "same" is the account's r1, so deleting it here deletes r1.
    expect(tab.ids("ballyowen")).toEqual(["r2", "new", "later"]);
    await vi.advanceTimersByTimeAsync(SYNC_DELAY);
    expect(serverIds("ballyowen")).toEqual(["r2", "new", "later"]);
  });

  it("adds a record once when the answer to adding it was lost", async () => {
    const tab = open("al", save(new MemoryStorage(), { "knoll-west": played(round("m1")) }));
    await tab.sync.run();
    tab.backend.loseNextReply = true;
    await tab.sync.add();
    expect(tab.sync.problem).toBe("offline");
    expect(tab.sync.question?.kind).toBe("add");
    await tab.sync.add();
    expect(tab.sync.linked).toBe(true);
    expect(serverIds("knoll-west")).toEqual(["m1"]);
  });

  it("sets the browser's record aside and uses the account's when it is not to be added", async () => {
    const mine = { "knoll-west": played(round("m1")) };
    const tab = open("al", save(new MemoryStorage(), mine));
    await tab.sync.run();
    await tab.sync.useAccount();
    expect(tab.sync.linked).toBe(true);
    expect(tab.saved().courses).toEqual(server.courses("al"));
    expect(server.courses("al")["knoll-west"]).toBeUndefined();
    const copies = tab.store.replacedCopies();
    expect(copies).toEqual([`${REPLACED_PREFIX}${NOW.toISOString()}`]);
    expect(JSON.parse(tab.storage.getItem(copies[0] ?? "") ?? "")).toEqual({ version: 1, courses: mine });
  });

  it("replaces nothing when the record cannot be set aside, and says so", async () => {
    const mine = { "knoll-west": played(round("m1")) };
    const storage = save(new MemoryStorage(), mine);
    const tab = open("al", storage);
    await tab.sync.run();
    storage.failWrites = true;
    await tab.sync.useAccount();
    expect(tab.sync.problem).toBe("copy");
    expect(tab.sync.question?.kind).toBe("add");
    expect(tab.saved()).toEqual({ version: 1, courses: mine });
    expect(tab.store.record.courses).toEqual(mine);
  });

  it("leaves no copy behind when the account's record cannot be saved after setting one aside", async () => {
    const storage = save(new MemoryStorage(), { "knoll-west": played(round("m1")) });
    const tab = open("al", storage);
    await tab.sync.run();
    storage.failWritesTo = RECORD_KEY;
    await tab.sync.useAccount();
    expect(tab.sync.problem).toBe("storage");
    expect(tab.store.replacedCopies()).toEqual([]);
    expect(tab.saved().courses["knoll-west"]?.played).toBe(true);
  });
});

describe("syncing", () => {
  it("sends a change about 2 seconds after it is made, and does nothing when nothing changed", async () => {
    const tab = await linked();
    const before = tab.backend.calls.length;
    await vi.advanceTimersByTimeAsync(SYNC_DELAY * 5);
    expect(tab.backend.calls).toHaveLength(before);
    tab.store.togglePlayed("knoll-west");
    expect(tab.sync.busy).toBe(true);
    await vi.advanceTimersByTimeAsync(SYNC_DELAY - 100);
    expect(server.courses("al")["knoll-west"]).toBeUndefined();
    // A second change does not put the sync off.
    tab.store.togglePlayed("rock-spring");
    await vi.advanceTimersByTimeAsync(100);
    expect(server.courses("al")["knoll-west"]).toEqual(played());
    expect(server.courses("al")["rock-spring"]).toEqual(played());
    expect(tab.sync.busy).toBe(false);
    expect(hasUnsyncedChanges(tab.store)).toBe(false);
  });

  it("carries changes between two devices, both ways", async () => {
    const phone = await linked();
    const laptop = await linked();
    phone.store.addRound("ballyowen", round("p1", "2026-11-01"));
    phone.store.deleteRound("ballyowen", "r1");
    laptop.store.addRound("ballyowen", round("l1", "2026-11-02"));
    laptop.store.togglePlayed("knoll-west");
    await phone.sync.run();
    await laptop.sync.run();
    await phone.sync.run();
    expect(laptop.ids("ballyowen")).toEqual(["r2", "p1", "l1"]);
    expect(phone.saved().courses).toEqual(laptop.saved().courses);
    expect(phone.store.entry("knoll-west").played).toBe(true);
    expect(server.account("al").deleted).toEqual(["r1"]);
  });

  it("syncs what was left unsynced when the page closed, on the next visit", async () => {
    const first = await linked();
    first.store.addRound("ballyowen", round("late", "2026-11-01"));
    first.sync.stop();
    const next = open("al", first.storage);
    await next.sync.run();
    expect(serverIds("ballyowen")).toEqual(["r1", "r2", "late"]);
  });

  it("lets the later sync win when two offline devices disagree about a played mark", async () => {
    const phone = await linked();
    const laptop = await linked();
    phone.store.togglePlayed("knoll-west");
    laptop.store.togglePlayed("knoll-west");
    laptop.store.togglePlayed("rock-spring");
    await phone.sync.run();
    phone.store.togglePlayed("knoll-west");
    await phone.sync.run();
    expect(server.courses("al")["knoll-west"]?.played).toBe(false);
    await laptop.sync.run();
    expect(server.courses("al")["knoll-west"]?.played).toBe(true);
  });

  it("changes nothing more when the reply to a sync that worked is lost, even after a deletion elsewhere", async () => {
    const phone = await linked();
    const laptop = await linked();
    phone.store.addRound("ballyowen", round("p1", "2026-11-01"));
    phone.backend.loseNextReply = true;
    await phone.sync.run();
    expect(phone.sync.problem).toBe("offline");
    expect(serverIds("ballyowen")).toEqual(["r1", "r2", "p1"]);
    await laptop.sync.run();
    laptop.store.deleteRound("ballyowen", "p1");
    await laptop.sync.run();
    const settled = server.account("al");
    await phone.sync.run();
    expect(phone.sync.problem).toBeNull();
    expect(server.account("al")).toEqual(settled);
    expect(phone.ids("ballyowen")).toEqual(["r1", "r2"]);
  });

  it("does not mark a course played again when another device has deleted its round and unmarked it", async () => {
    const phone = await linked();
    const laptop = await linked();
    phone.store.addRound("knoll-west", round("p1", "2026-11-01"));
    phone.backend.loseNextReply = true;
    await phone.sync.run();
    await laptop.sync.run();
    laptop.store.deleteRound("knoll-west", "p1");
    laptop.store.togglePlayed("knoll-west");
    await laptop.sync.run();
    expect(server.courses("al")["knoll-west"]).toEqual({ played: false, rounds: [] });
    await phone.sync.run();
    expect(server.courses("al")["knoll-west"]).toEqual({ played: false, rounds: [] });
    expect(phone.saved().courses).toEqual(server.courses("al"));
  });

  it("leaves a course played when its round is deleted again, and unmarks it when asked to", async () => {
    const tab = await linked();
    const laptop = await linked();
    const logAndDelete = async (lose: boolean) => {
      tab.store.addRound("knoll-west", round(`typo-${lose}`, "2026-11-01"));
      tab.backend.loseNextReply = lose;
      await tab.sync.run();
      tab.store.deleteRound("knoll-west", `typo-${lose}`);
    };
    for (const lose of [false, true]) {
      await logAndDelete(lose);
      await tab.sync.run();
      await laptop.sync.run();
      expect(laptop.store.entry("knoll-west")).toEqual({ played: true, rounds: [] });
      await logAndDelete(lose);
      tab.store.togglePlayed("knoll-west");
      await tab.sync.run();
      await laptop.sync.run();
      expect(laptop.store.entry("knoll-west")).toEqual({ played: false, rounds: [] });
    }
  });

  it("takes back a round and a mark that had arrived although the reply was lost", async () => {
    const tab = await linked();
    tab.store.addRound("ballyowen", round("typo", "2026-11-01", 48));
    tab.store.togglePlayed("knoll-west");
    tab.backend.loseNextReply = true;
    await tab.sync.run();
    tab.store.deleteRound("ballyowen", "typo");
    tab.store.addRound("ballyowen", round("fixed", "2026-11-01", 84));
    tab.store.togglePlayed("knoll-west");
    // The page may even be closed and opened again in between.
    const next = open("al", tab.storage);
    await next.sync.run();
    expect(next.ids("ballyowen")).toEqual(["r1", "r2", "fixed"]);
    expect(serverIds("ballyowen")).toEqual(["r1", "r2", "fixed"]);
    expect(server.courses("al")["knoll-west"]?.played).toBe(false);
    expect(next.saved().sync).not.toHaveProperty("sent");
  });

  it("keeps changes made while a sync runs, and sends them in the next one", async () => {
    const tab = await linked();
    tab.store.addRound("ballyowen", round("one", "2026-11-01"));
    tab.backend.during = () => {
      tab.store.addRound("ballyowen", round("two", "2026-11-02"));
      tab.store.deleteRound("ballyowen", "r1");
      tab.store.togglePlayed("knoll-west");
    };
    await tab.sync.run();
    expect(serverIds("ballyowen")).toEqual(["r1", "r2", "one"]);
    expect(tab.ids("ballyowen")).toEqual(["r2", "one", "two"]);
    expect(tab.sync.busy).toBe(true);
    await vi.advanceTimersByTimeAsync(SYNC_DELAY);
    expect(serverIds("ballyowen")).toEqual(["r2", "one", "two"]);
    expect(server.courses("al")["knoll-west"]?.played).toBe(true);
    expect(server.account("al").deleted).toEqual(["r1"]);
  });

  it("never writes over a round another tab saves while a sync runs", async () => {
    const tab = await linked();
    const other = open("al", tab.storage);
    tab.store.addRound("ballyowen", round("here", "2026-11-01"));
    tab.backend.during = () => {
      // The other tab has seen this one's round, and saves one more.
      other.store.load();
      other.store.addRound("ballyowen", round("there", "2026-11-02"));
    };
    await tab.sync.run();
    expect(tab.ids("ballyowen")).toEqual(["r1", "r2", "here", "there"]);
    expect(tab.saved().courses.ballyowen?.rounds).toHaveLength(4);
    await vi.advanceTimersByTimeAsync(SYNC_DELAY);
    expect(serverIds("ballyowen")).toEqual(["r1", "r2", "here", "there"]);
  });

  it("starts again when another tab finishes a sync first", async () => {
    const tab = await linked();
    const other = open("al", tab.storage);
    tab.store.addRound("ballyowen", round("here", "2026-11-01"));
    tab.backend.during = async () => {
      other.store.load();
      await other.sync.run();
    };
    await tab.sync.run();
    await vi.advanceTimersByTimeAsync(0);
    expect(tab.ids("ballyowen")).toEqual(["r1", "r2", "here"]);
    expect(serverIds("ballyowen")).toEqual(["r1", "r2", "here"]);
    expect(hasUnsyncedChanges(tab.store)).toBe(false);
    expect(tab.sync.problem).toBeNull();
  });

  it("runs once more when asked during a sync, not once per request", async () => {
    const tab = await linked();
    const before = tab.backend.calls.length;
    const runs = [tab.sync.run()];
    await Promise.resolve();
    await Promise.resolve();
    runs.push(tab.sync.run(), tab.sync.run(), tab.sync.run());
    await Promise.all(runs);
    expect(tab.backend.calls).toHaveLength(before + 2);
  });

  it("does not save to the account when nothing has changed", async () => {
    const tab = await linked();
    const account = server.account("al");
    await tab.sync.run();
    expect(server.account("al")).toBe(account);
  });

  it("takes a new name from the account, wherever it was changed", async () => {
    const tab = await linked();
    server.records.set("al", { ...server.account("al"), name: "Alex" });
    await tab.sync.run();
    expect(tab.store.owner).toEqual({ uid: "al", name: "Alex" });
    expect(JSON.parse(tab.storage.getItem(OWNER_KEY) ?? "")).toEqual({ uid: "al", name: "Alex" });
  });
});

describe("a sync that fails", () => {
  it.each([
    ["offline", "offline"],
    ["limit", "limit"],
    ["denied", "refused"],
    ["unknown", "offline"],
  ] as const)("on %s keeps the change here, says %s, and works when tried again", async (code, problem) => {
    const tab = await linked();
    tab.store.addRound("ballyowen", round("new", "2026-11-01"));
    tab.backend.fail = code;
    await tab.sync.run();
    expect(tab.sync.problem).toBe(problem);
    expect(tab.saved().courses.ballyowen?.rounds).toHaveLength(3);
    expect(hasUnsyncedChanges(tab.store)).toBe(true);
    tab.backend.fail = null;
    await tab.sync.run();
    expect(tab.sync.problem).toBeNull();
    expect(serverIds("ballyowen")).toEqual(["r1", "r2", "new"]);
  });

  it("gives up on an answer that takes too long, and the late answer changes nothing", async () => {
    const tab = await linked();
    tab.store.addRound("ballyowen", round("slow", "2026-11-01"));
    let answer = () => {};
    tab.backend.during = () => new Promise<void>((resolve) => (answer = resolve));
    const run = tab.sync.run();
    await vi.advanceTimersByTimeAsync(TIMEOUT);
    await run;
    expect(tab.sync.problem).toBe("offline");
    tab.store.deleteRound("ballyowen", "slow");
    answer();
    await vi.advanceTimersByTimeAsync(0);
    expect(serverIds("ballyowen")).toEqual(["r1", "r2"]);
  });

  it("does not sync a record over 250,000 characters, and says why", async () => {
    const tab = await linked();
    tab.store.addRound("ballyowen", round("long", "2026-11-01", null, "x".repeat(250_000)));
    await tab.sync.run();
    expect(tab.sync.problem).toBe("too-long");
    expect(serverIds("ballyowen")).toEqual(["r1", "r2"]);
    expect(tab.saved().courses.ballyowen?.rounds).toHaveLength(3);
  });

  it("does not overwrite an account's record that fails the validator", async () => {
    const tab = await linked();
    server.save("al", { name: "Al", record: '{"version":1,"courses":{"ballyowen":{"played":"yes"}}}', deleted: [] });
    const broken = server.account("al");
    tab.store.togglePlayed("knoll-west");
    await tab.sync.run();
    expect(tab.sync.problem).toBe("unreadable");
    expect(server.account("al")).toBe(broken);
    expect(tab.saved().courses["knoll-west"]?.played).toBe(true);
    const fresh = open("al", save(new MemoryStorage(), { "rock-spring": played() }));
    await fresh.sync.run();
    await fresh.sync.useAccount();
    expect(fresh.sync.problem).toBe("unreadable");
    expect(fresh.saved().courses["rock-spring"]?.played).toBe(true);
  });

  it("stops while this browser cannot save, keeping changes on the page", async () => {
    const tab = await linked();
    tab.storage.failWrites = true;
    tab.store.addRound("ballyowen", round("unsaved", "2026-11-01"));
    await tab.sync.run();
    expect(tab.sync.problem).toBe("storage");
    expect(tab.ids("ballyowen")).toEqual(["r1", "r2", "unsaved"]);
    expect(serverIds("ballyowen")).toEqual(["r1", "r2"]);
    // Nothing else has to change for a try again to work once there is room.
    tab.storage.failWrites = false;
    tab.onUpdate.mockClear();
    await tab.sync.run();
    expect(tab.sync.problem).toBeNull();
    expect(tab.saved().courses.ballyowen?.rounds).toHaveLength(3);
    expect(serverIds("ballyowen")).toEqual(["r1", "r2", "unsaved"]);
    // The page also has to take down its notice that changes were not saved.
    expect(tab.onUpdate).toHaveBeenLastCalledWith(true);
  });

  it("adds a change that could not be saved once another tab has added the record to the account", async () => {
    const storage = save(new MemoryStorage(), { "rock-spring": played(round("mine", "2026-11-01")) });
    const [tab, other] = [open("al", storage), open("al", storage)];
    storage.failWrites = true;
    tab.store.addRound("knoll-west", round("unsaved", "2026-11-02"));
    storage.failWrites = false;
    await other.sync.run();
    await other.sync.add();
    expect(other.sync.linked).toBe(true);
    // Later syncs keep the fact that it was added.
    await other.sync.run();
    expect(other.saved().sync?.added).toBe(true);
    await tab.sync.run();
    expect(tab.sync.problem).toBeNull();
    expect(tab.store.hasUnsavedChanges).toBe(false);
    expect([serverIds("ballyowen"), serverIds("rock-spring"), serverIds("knoll-west")]).toEqual([["r1", "r2"], ["mine"], ["unsaved"]]);
    expect(tab.saved().courses).toEqual(server.courses("al"));
  });

  it("keeps a change that could not be saved out of the account when another tab did not add the record", async () => {
    const storage = save(new MemoryStorage(), { "rock-spring": played(round("friend", "2026-11-01")) });
    const [tab, other] = [open("al", storage), open("al", storage)];
    storage.failWrites = true;
    tab.store.addRound("knoll-west", round("unsaved", "2026-11-02"));
    storage.failWrites = false;
    await other.sync.run();
    await other.sync.useAccount();
    await tab.sync.run();
    expect(tab.sync.problem).toBeNull();
    expect(tab.sync.question).toEqual({ kind: "unsaved", name: "Al" });
    expect(tab.ids("knoll-west")).toEqual(["unsaved"]);
    expect(Object.keys(server.courses("al"))).toEqual(["ballyowen"]);
    expect(tab.saved().courses).toEqual(server.courses("al"));
  });

  it.each([
    ["a sync", "sync", (tab: Tab) => tab.sync.run()],
    ["adding the record", "add", (tab: Tab) => tab.sync.add()],
  ])("has the page show what another tab saved as soon as %s reads it, not once the account answers", async (_, kind, start) => {
    const storage = save(new MemoryStorage(), kind === "sync" ? {} : { "rock-spring": played() });
    const tab = open("al", storage);
    await tab.sync.run();
    save(storage, { "knoll-west": played() }, { sync: tab.saved().sync });
    tab.onUpdate.mockClear();
    let shown = false;
    tab.backend.during = () => {
      shown = tab.onUpdate.mock.calls.some(([record]) => record);
    };
    await start(tab);
    expect(tab.store.entry("knoll-west").played).toBe(true);
    expect(shown).toBe(true);
  });

  it("carries on by itself when storage is full only for a moment during a sync", async () => {
    const tab = await linked();
    tab.store.togglePlayed("rock-spring");
    tab.backend.during = () => {
      tab.storage.failWrites = true;
      tab.store.addRound("ballyowen", round("unsaved", "2026-11-01"));
      tab.storage.failWrites = false;
    };
    await tab.sync.run();
    await vi.advanceTimersByTimeAsync(SYNC_DELAY);
    expect(tab.sync.problem).toBeNull();
    expect(serverIds("ballyowen")).toEqual(["r1", "r2", "unsaved"]);
    expect(server.courses("al")["rock-spring"]?.played).toBe(true);
  });

  it("changes nothing here when the result cannot be saved, and carries on once it can", async () => {
    const tab = await linked();
    const laptop = await linked();
    laptop.store.togglePlayed("knoll-west");
    await laptop.sync.run();
    tab.store.addRound("ballyowen", round("new", "2026-11-01"));
    tab.backend.during = () => void (tab.storage.failWrites = true);
    await tab.sync.run();
    expect(tab.sync.problem).toBe("storage");
    expect(tab.store.entry("knoll-west").played).toBe(false);
    expect(tab.ids("ballyowen")).toEqual(["r1", "r2", "new"]);
    tab.storage.failWrites = false;
    await tab.sync.run();
    expect(tab.store.entry("knoll-west").played).toBe(true);
    expect(serverIds("ballyowen")).toEqual(["r1", "r2", "new"]);
  });
});

describe("whose record it is", () => {
  it("drops the result of a sync when someone else has signed in meanwhile", async () => {
    const tab = await linked();
    server.records.set("al", { ...server.account("al"), record: JSON.stringify({ version: 1, courses: {} }), deleted: ["r1", "r2"] });
    const before = tab.storage.getItem(RECORD_KEY);
    tab.backend.beforeReply = () => tab.backend.setPerson({ uid: "sam", displayName: "", email: "" });
    await tab.sync.run();
    expect(tab.storage.getItem(RECORD_KEY)).toBe(before);
    expect(tab.ids("ballyowen")).toEqual(["r1", "r2"]);
  });

  it("drops the result when the browser has gone over to someone else's record in another tab", async () => {
    server.addMember("sam", "Sam", { "rock-spring": played() });
    const tab = await linked();
    tab.store.addRound("ballyowen", round("new", "2026-11-01"));
    const sam = open("sam", tab.storage);
    let switched: Promise<void> | undefined;
    tab.backend.beforeReply = () => {
      save(tab.storage, { "rock-spring": played() }, { sync: { uid: "sam", name: "Sam", createdAt: 1, courses: {} } });
      sam.store.load();
      switched = sam.sync.run();
    };
    await tab.sync.run();
    await switched;
    expect(tab.saved().courses.ballyowen).toBeUndefined();
    expect(server.courses("sam").ballyowen).toBeUndefined();
    expect(tab.sync.question?.kind).toBe("switch");
  });

  it("drops the result when the sync has been stopped", async () => {
    const tab = await linked();
    tab.store.addRound("ballyowen", round("new", "2026-11-01"));
    tab.backend.during = () => tab.sync.stop();
    await tab.sync.run();
    expect(serverIds("ballyowen")).toEqual(["r1", "r2"]);
    expect(tab.ids("ballyowen")).toEqual(["r1", "r2", "new"]);
    await vi.advanceTimersByTimeAsync(SYNC_DELAY * 2);
    expect(serverIds("ballyowen")).toEqual(["r1", "r2"]);
  });

  it("never combines two people's records, and names whose it is", async () => {
    server.addMember("sam", "Sam", { "rock-spring": played() });
    const al = await linked();
    const sam = open("sam", al.storage);
    expect(sam.sync.question).toEqual({ kind: "switch", name: "Al", unsynced: false });
    await sam.sync.run();
    expect(sam.sync.linked).toBe(false);
    expect(sam.saved().courses).toEqual(server.courses("al"));
    expect(Object.keys(server.courses("sam"))).toEqual(["rock-spring"]);
  });

  it("switches to the new person's record without a copy when everything had synced", async () => {
    server.addMember("sam", "Sam", { "rock-spring": played() });
    const { storage } = await linked();
    const sam = open("sam", storage);
    await sam.sync.useAccount();
    expect(sam.sync.question).toBeNull();
    expect(sam.saved().courses).toEqual({ "rock-spring": played() });
    expect(sam.store.owner).toEqual({ uid: "sam", name: "Sam" });
    expect(sam.store.replacedCopies()).toEqual([]);
  });

  it("sets the old record aside when it has changes that were not synced", async () => {
    server.addMember("sam", "Sam");
    const al = await linked();
    al.store.togglePlayed("knoll-west");
    al.sync.stop();
    const sam = open("sam", al.storage);
    expect(sam.sync.question).toEqual({ kind: "switch", name: "Al", unsynced: true });
    await sam.sync.useAccount();
    const [copy = ""] = sam.store.replacedCopies();
    const text = sam.storage.getItem(copy) ?? "";
    expect(JSON.parse(text).courses["knoll-west"].played).toBe(true);
    expect(text).not.toContain("sync");
    expect(sam.saved().courses).toEqual({});
    expect(server.courses("al")["knoll-west"]).toBeUndefined();
  });

  it("still knows whose record it is when the link was lost, and sets it aside to be safe", async () => {
    server.addMember("sam", "Sam");
    const al = await linked();
    save(al.storage, al.saved().courses);
    const sam = open("sam", al.storage);
    expect(sam.sync.question).toEqual({ kind: "switch", name: "Al", unsynced: true });
    await sam.sync.useAccount();
    expect(sam.store.replacedCopies()).toHaveLength(1);
  });

  it("carries on for the same person after someone else looked and signed out", async () => {
    server.addMember("sam", "Sam");
    const al = await linked();
    al.store.togglePlayed("knoll-west");
    al.sync.stop();
    const sam = open("sam", al.storage);
    await sam.sync.run();
    sam.sync.stop();
    const back = open("al", al.storage);
    await back.sync.run();
    expect(back.sync.question).toBeNull();
    expect(server.courses("al")["knoll-west"]?.played).toBe(true);
  });
});

describe("a link that was lost or no longer fits", () => {
  it("restores the account's record when the browser's is missing, deleting nothing", async () => {
    const tab = await linked();
    tab.storage.removeItem(RECORD_KEY);
    const next = open("al", tab.storage);
    await next.sync.run();
    expect(next.sync.linked).toBe(true);
    expect(next.ids("ballyowen")).toEqual(["r1", "r2"]);
    expect(serverIds("ballyowen")).toEqual(["r1", "r2"]);
  });

  it("restores the account's record when localStorage is cleared while a sync runs", async () => {
    const tab = await linked();
    tab.backend.during = () => tab.storage.clear();
    await tab.sync.run();
    await vi.advanceTimersByTimeAsync(0);
    expect(tab.sync.linked).toBe(true);
    expect(tab.ids("ballyowen")).toEqual(["r1", "r2"]);
    expect(serverIds("ballyowen")).toEqual(["r1", "r2"]);
  });

  it("copies unreadable data aside, then restores the account's record", async () => {
    const tab = await linked();
    tab.storage.setItem(RECORD_KEY, '{"version":1,"courses":{"ballyowen":{"played":1}},"sync":{}}');
    const next = open("al", tab.storage);
    await next.sync.run();
    expect(next.ids("ballyowen")).toEqual(["r1", "r2"]);
    expect(serverIds("ballyowen")).toEqual(["r1", "r2"]);
    expect(next.storage.getItem(`${CORRUPT_PREFIX}${NOW.toISOString()}`)).toContain('"played":1');
  });

  it("asks the owner again when the link is malformed, and nothing logged is lost", async () => {
    const tab = await linked();
    const { courses } = tab.saved();
    save(tab.storage, { ...courses, "knoll-west": played() }, { sync: { uid: "al", name: "Al", createdAt: 1 } });
    const next = open("al", tab.storage);
    await next.sync.run();
    expect(next.sync.question).toEqual({ kind: "add", played: 2, rounds: 2 });
    await next.sync.add();
    expect(serverIds("ballyowen")).toEqual(["r1", "r2"]);
    expect(server.courses("al")["knoll-west"]?.played).toBe(true);
  });

  it("links again by itself when an older page dropped the ids and link but nothing else changed", async () => {
    const tab = await linked();
    save(tab.storage, {
      ballyowen: { played: true, rounds: [{ date: "2026-10-01", score: 90, notes: "" }, { date: "2026-10-02", score: 90, notes: "" }] },
    });
    const next = open("al", tab.storage);
    await next.sync.run();
    expect(next.sync.question).toBeNull();
    expect(next.ids("ballyowen")).toEqual(["r1", "r2"]);
  });

  it.each([
    ["linking it", [round("x1"), round("x2", "2026-10-02")], ["r1", "r2"], (tab: Tab) => tab.sync.run()],
    ["adding it to the account", [round("mine", "2026-11-01")], ["r1", "r2", "mine"], (tab: Tab) => tab.sync.add()],
  ])("keeps the account's ids when an older page saves the record without any while %s", async (_, rounds, ids, link) => {
    const tab = open("al", save(new MemoryStorage(), { ballyowen: played(...rounds) }));
    if (rounds.length === 1) await tab.sync.run();
    tab.backend.during = () => {
      const unnamed = [...rounds, round("later", "2026-12-01")].map(({ date, score, notes }) => ({ date, score, notes }));
      save(tab.storage, { ballyowen: { played: true, rounds: unnamed } });
    };
    await link(tab);
    await tab.sync.run();
    expect(tab.sync.linked).toBe(true);
    expect(serverIds("ballyowen")).toEqual([...ids, expect.any(String)]);
    expect(server.courses("al").ballyowen?.rounds.at(-1)?.date).toBe("2026-12-01");
    expect(server.account("al").deleted).toEqual([]);
  });

  it("does not read a missing account record as everything deleted", async () => {
    const tab = await linked();
    server.records.delete("al");
    await tab.sync.run();
    expect(tab.onGone).toHaveBeenCalledTimes(1);
    expect(tab.ids("ballyowen")).toEqual(["r1", "r2"]);
    expect(tab.saved().sync).toBeUndefined();
    expect(tab.store.owner?.uid).toBe("al");
  });

  it("offers the browser's record after the person was removed and joined again", async () => {
    const tab = await linked();
    server.remove("al");
    server.addMember("al", "Al");
    const next = open("al", tab.storage);
    await next.sync.run();
    expect(next.sync.question).toEqual({ kind: "add", played: 1, rounds: 2 });
    expect(next.ids("ballyowen")).toEqual(["r1", "r2"]);
    await next.sync.add();
    expect(serverIds("ballyowen")).toEqual(["r1", "r2"]);
  });

  it("does not read an account's record that was deleted and made again as everything deleted", async () => {
    const phone = await linked();
    const laptop = await linked();
    laptop.store.togglePlayed("knoll-west");
    // Only the record is deleted, not the membership. Another browser then makes it again, empty.
    server.records.delete("al");
    server.save("al", { name: "Al", record: '{"version":1,"courses":{}}', deleted: [] });
    await laptop.sync.run();
    expect(laptop.sync.question).toEqual({ kind: "add", played: 2, rounds: 2 });
    expect(laptop.saved().sync).toBeUndefined();
    expect(server.courses("al")).toEqual({});
    await laptop.sync.add();
    expect(serverIds("ballyowen")).toEqual(["r1", "r2"]);
    await phone.sync.run();
    expect(phone.sync.question).toEqual({ kind: "add", played: 1, rounds: 2 });
    await phone.sync.add();
    expect(phone.saved().courses).toEqual(server.courses("al"));
    expect(serverIds("ballyowen")).toEqual(["r1", "r2"]);
    expect(server.courses("al")["knoll-west"]?.played).toBe(true);
  });

  it("asks before an import replaces an account's record that was made again", async () => {
    const tab = await linked();
    tab.store.replace(file({ "rock-spring": played(round("old", "2025-05-05")) }));
    server.records.delete("al");
    server.addMember("al", "Al", { ballyowen: played(round("other", "2026-11-01")) });
    await tab.sync.run();
    expect(tab.sync.question).toEqual({ kind: "add", played: 1, rounds: 1 });
    expect(serverIds("ballyowen")).toEqual(["other"]);
  });

  it("tells the page when the person has been removed, and keeps their record here", async () => {
    const tab = await linked();
    server.remove("al");
    await tab.sync.run();
    expect(tab.onGone).toHaveBeenCalledTimes(1);
    expect(tab.ids("ballyowen")).toEqual(["r1", "r2"]);
  });
});

describe("importing while linked", () => {
  const backup = file({ ballyowen: played(round("r1"), round("old", "2025-05-05")), "rock-spring": played() });

  it("makes the account hold exactly the file, whatever another device has changed", async () => {
    const phone = await linked();
    const laptop = await linked();
    laptop.store.addRound("knoll-west", round("other", "2026-11-01"));
    await laptop.sync.run();
    phone.store.replace(backup);
    await vi.advanceTimersByTimeAsync(SYNC_DELAY);
    expect(server.courses("al")).toEqual(JSON.parse(JSON.stringify(backup.courses)));
    await laptop.sync.run();
    expect(laptop.saved().courses).toEqual(phone.saved().courses);
    expect(laptop.store.entry("knoll-west").played).toBe(false);
  });

  it("brings back a round the account counted as deleted, and counts the replaced ones as deleted", async () => {
    const tab = await linked();
    tab.store.deleteRound("ballyowen", "r1");
    await tab.sync.run();
    expect(server.account("al").deleted).toEqual(["r1"]);
    tab.store.replace(backup);
    await tab.sync.run();
    expect(serverIds("ballyowen")).toEqual(["r1", "old"]);
    expect(server.account("al").deleted).not.toContain("r1");
    expect(server.account("al").deleted).toContain("r2");
  });

  it("is not lost when the page closes before the sync", async () => {
    const tab = await linked();
    tab.store.replace(backup);
    tab.sync.stop();
    const next = open("al", tab.storage);
    expect(hasUnsyncedChanges(next.store)).toBe(true);
    await next.sync.run();
    expect(server.courses("al")).toEqual(JSON.parse(JSON.stringify(backup.courses)));
    expect(next.saved().sync).not.toHaveProperty("replace");
  });

  it("replaces the account once, even when the reply is lost and another device then changes it", async () => {
    const phone = await linked();
    const laptop = await linked();
    phone.store.replace(backup);
    phone.backend.loseNextReply = true;
    await phone.sync.run();
    expect(phone.sync.problem).toBe("offline");
    await laptop.sync.run();
    laptop.store.addRound("ballyowen", round("after", "2026-12-01"));
    laptop.store.deleteRound("ballyowen", "old");
    await laptop.sync.run();
    await phone.sync.run();
    expect(serverIds("ballyowen")).toEqual(["r1", "after"]);
    expect(phone.ids("ballyowen")).toEqual(["r1", "after"]);
  });

  it("wins over a sync that was already running", async () => {
    const tab = await linked();
    tab.store.addRound("ballyowen", round("new", "2026-11-01"));
    tab.backend.during = () => tab.store.replace(backup);
    await tab.sync.run();
    await vi.advanceTimersByTimeAsync(SYNC_DELAY);
    expect(server.courses("al")).toEqual(JSON.parse(JSON.stringify(backup.courses)));
    expect(tab.ids("ballyowen")).toEqual(["r1", "old"]);
  });

  it("still replaces the account when the file is the same as the last-synced copy", async () => {
    const tab = await linked();
    const laptop = await linked();
    const same = file(server.courses("al"));
    laptop.store.togglePlayed("knoll-west");
    await laptop.sync.run();
    tab.store.addRound("ballyowen", round("new", "2026-11-01"));
    tab.backend.during = () => tab.store.replace(same);
    await tab.sync.run();
    await vi.advanceTimersByTimeAsync(SYNC_DELAY);
    expect(server.courses("al")).toEqual(JSON.parse(JSON.stringify(same.courses)));
  });

  it("does not touch an account when the browser is not linked", async () => {
    const tab = open("al", save(new MemoryStorage(), { "knoll-west": played() }));
    await tab.sync.run();
    tab.store.replace(backup);
    await vi.advanceTimersByTimeAsync(SYNC_DELAY * 2);
    expect(serverIds("ballyowen")).toEqual(["r1", "r2"]);
    expect(tab.sync.question).toEqual({ kind: "add", played: 2, rounds: 2 });
  });
});

it("agrees on every device in the end, losing no round and bringing none back", async () => {
  // Repeatable "random" numbers, so a failure can be run again. Each seed is one history.
  const numbers = (seed: number) => () => {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  };
  for (let seed = 1; seed <= 60; seed++) {
    const random = numbers(seed * 7919);
    const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;
    server = new FakeServer();
    server.addMember("al", "Al");
    const devices = [await linked(), await linked(), await linked()];
    const courses = ["ballyowen", "knoll-west", "rock-spring"];
    const logged = new Set<string>();
    const deleted = new Set<string>();

    const change = (tab: Tab) => {
      const course = pick(courses);
      const { rounds } = tab.store.entry(course);
      const action = random();
      if (action < 0.5) {
        const id = `s${seed}-${logged.size}`;
        logged.add(id);
        tab.store.addRound(course, round(id));
      } else if (action < 0.75 && rounds.length > 0) {
        const { id } = pick(rounds);
        deleted.add(id);
        tab.store.deleteRound(course, id);
      } else tab.store.togglePlayed(course);
    };

    for (let step = 0; step < 40; step++) {
      const tab = pick(devices);
      if (random() < 0.6) change(tab);
      else {
        const luck = random();
        tab.backend.fail = luck < 0.15 ? "offline" : null;
        tab.backend.loseNextReply = luck > 0.7;
        if (random() < 0.3) tab.backend.during = () => change(tab);
        await tab.sync.run();
      }
    }
    for (const tab of [...devices, ...devices]) {
      tab.backend.fail = null;
      tab.backend.loseNextReply = false;
      await tab.sync.run();
      await tab.sync.run();
    }
    const account = server.courses("al");
    const kept = Object.values(account).flatMap((entry) => entry.rounds.map((r) => r.id));
    expect(kept.sort(), `seed ${seed}`).toEqual([...logged].filter((id) => !deleted.has(id)).sort());
    for (const tab of devices) {
      expect(tab.sync.problem).toBeNull();
      expect(tab.saved().courses, `seed ${seed}`).toEqual(account);
      expect(hasUnsyncedChanges(tab.store)).toBe(false);
      tab.sync.stop();
    }
  }
});
