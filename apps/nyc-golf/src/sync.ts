// Keeps this browser's record and the signed-in person's account the same. It decides whether the
// two may be linked, asks when only the person can know, and carries changes both ways. The browser's
// record stays the one the page reads and writes, so nothing here ever holds up an action.

import { BackendError, answerInTime, type Account, type AccountContent, type Backend } from "./backend";
import {
  applyChanges,
  carryOver,
  changesBetween,
  combineRecords,
  hasChanges,
  isEmpty,
  renameRounds,
  replaceAccount,
  sameRecord,
  sentBy,
  type AccountState,
} from "./merge";
import { courseMap, parseRecordText, recordText, type Courses, type RecordStore, type SyncState } from "./record";

/** The longest record an account can hold, in characters. firestore.rules has the same limit. */
export const MAX_RECORD = 250_000;
/** How long after a change a sync starts. */
export const SYNC_DELAY = 2000;

/** Why the record is not synced. */
export type Problem =
  | "offline"
  | "limit"
  | "refused"
  | "too-long" // the record is over MAX_RECORD
  | "unreadable" // the account's own record fails the validator
  | "storage" // this browser cannot save
  | "copy"; // the record could not be set aside, so it was not replaced

/** What only the person can answer before anything syncs. */
export type Question =
  /** The browser's record is not linked to any account. */
  | { kind: "add"; played: number; rounds: number }
  /** The browser's record belongs to someone else. `unsynced` says whether it holds changes they have not synced. */
  | { kind: "switch"; name: string; unsynced: boolean }
  /** Changes on this page were made to a record this browser no longer holds. `name` is whose it holds now, or "". */
  | { kind: "unsaved"; name: string };

export interface Sync {
  readonly question: Question | null;
  readonly problem: Problem | null;
  /** A sync is running, or is about to because something changed here. */
  readonly busy: boolean;
  /** This browser's record is linked to the signed-in person's account. */
  readonly linked: boolean;
  /** Syncs now, or as soon as the sync that is running has finished. */
  run(): Promise<void>;
  /** Something in the saved record changed, so a sync starts soon if it needs one. */
  changed(): void;
  /** Answers the "add" question: combines the browser's record with the account's. */
  add(): Promise<void>;
  /** Answers either question: uses the account's record, setting this browser's aside if it holds anything unsynced. */
  useAccount(): Promise<void>;
  /** Ends this person's sync. Whatever is still running changes nothing in this browser. */
  stop(): void;
}

export interface SyncEnv {
  store: RecordStore;
  backend: Pick<Backend, "person" | "updateAccount">;
  uid: string;
  /** The question, problem or progress changed. `record` is true when the browser's record or its link did too. */
  onUpdate: (record: boolean) => void;
  /** The person's document is gone, or they are no longer in the group. */
  onGone: () => void;
}

class SyncFailure extends Error {
  readonly problem: Problem;

  constructor(problem: Problem) {
    super(`Not synced: ${problem}`);
    this.problem = problem;
  }
}

function problemOf(error: unknown): Problem {
  if (error instanceof SyncFailure) return error.problem;
  if (!(error instanceof BackendError)) throw error;
  if (error.code === "limit") return "limit";
  return error.code === "denied" ? "refused" : "offline";
}

/** An account's record after a transaction. */
interface Answer {
  courses: Courses;
  name: string;
  createdAt: number;
}

/** Whether a linked browser's record holds changes that are not known to have reached its account. */
export function hasUnsyncedChanges(store: RecordStore): boolean {
  const { record, sync } = store;
  // With the link lost, there is no telling what had reached the account.
  if (!sync) return !isEmpty(record.courses);
  if (store.hasUnsavedChanges || sync.replace !== undefined) return true;
  return hasChanges(changesBetween(sync.courses, record.courses, sync.sent));
}

export function createSync({ store, backend, uid, onUpdate, onGone }: SyncEnv): Sync {
  // The browser's record was compared with the account's and differs, so only the person can decide.
  let mustAsk = false;
  let problem: Problem | null = null;
  let running = false;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Tasks run one at a time. A run() asked for while one is waiting to start is that same run.
  let last: Promise<void> = Promise.resolve();
  let waiting: Promise<void> | null = null;

  // This browser's record belongs to someone else, belongs to this person's account, or is not linked.
  const isOthers = () => (store.owner?.uid ?? uid) !== uid;
  const isLinked = () => store.sync?.uid === uid;
  const isUnlinked = () => !store.sync && !isOthers();

  function question(): Question | null {
    const { refusal } = store;
    if (refusal) return { kind: "unsaved", name: refusal.kind === "other-record" ? refusal.name : "" };
    if (isOthers()) return { kind: "switch", name: store.owner?.name ?? "", unsynced: hasUnsyncedChanges(store) };
    if (!mustAsk || !isUnlinked()) return null;
    const entries = Object.values(store.record.courses);
    return {
      kind: "add",
      played: entries.filter((entry) => entry.played).length,
      rounds: entries.reduce((sum, entry) => sum + entry.rounds.length, 0),
    };
  }

  // Reads the account and saves what `plan` returns, in one transaction. `plan` returns null to
  // change nothing. Returns null when the person's document is gone.
  async function transact(plan: (account: AccountState, createdAt: number) => AccountState | null): Promise<Answer | null> {
    let answer: Answer | null = null;
    let failure: SyncFailure | null = null;
    // A sync given up on must not come back later and apply what it knew then.
    let abandoned = false;
    const change = (account: Account | null): AccountContent | null => {
      answer = null;
      failure = null;
      if (!account || abandoned || stopped) return null;
      const parsed = parseRecordText(account.record);
      if (!parsed.ok) {
        failure = new SyncFailure("unreadable");
        return null;
      }
      const next = plan({ courses: parsed.value.courses, deleted: account.deleted }, account.createdAt);
      const courses = next?.courses ?? parsed.value.courses;
      answer = { courses, name: account.name, createdAt: account.createdAt };
      if (!next) return null;
      const record = recordText(courses);
      if (record.length > MAX_RECORD) {
        failure = new SyncFailure("too-long");
        return null;
      }
      const same = record === account.record && JSON.stringify(next.deleted) === JSON.stringify(account.deleted);
      return same ? null : { name: account.name, record, deleted: next.deleted };
    };
    try {
      await answerInTime(backend.updateAccount(uid, change));
    } catch (error) {
      abandoned = true;
      if (error instanceof BackendError && error.code === "removed") return null;
      throw error;
    }
    if (failure) throw failure;
    return answer;
  }

  // Reads the saved record again. The page shows any change at once, not when the sync has finished,
  // because what is on it is what the person is about to tap. Returns false when the page's changes were
  // made to another record than the saved one, which only the person can settle: see question().
  function refresh(): boolean {
    const before = view();
    const read = store.refresh();
    if (!read && !store.refusal) throw new SyncFailure("storage");
    if (view() !== before) onUpdate(true);
    return read;
  }

  // What the page shows of the record.
  const view = () => `${isLinked()} ${store.hasUnsavedChanges} ${JSON.stringify(store.refusal)} ${recordText(store.record.courses)}`;

  // Before a result is written: the same person is still signed in, and this browser's record is read
  // again. False means the result no longer belongs here and is dropped.
  function stillMine(): boolean {
    if (stopped || backend.person?.uid !== uid) return false;
    return refresh();
  }

  // Saves the browser's record, linked to the account as it is after a sync.
  function save(courses: Courses, account: Answer, added = store.sync?.uid === uid && store.sync.added): void {
    const link: SyncState = { uid, name: account.name, createdAt: account.createdAt, courses: account.courses };
    if (added) link.added = true;
    if (!store.commit(courses, link)) throw new SyncFailure("storage");
  }

  // Changes made here while a transaction was running are kept, and go in the next sync.
  function withChangesSince(start: Courses, account: Answer): Courses {
    return carryOver(start, store.record.courses, account.courses);
  }

  // The account no longer matches the link, so nothing may be read as deleted. The browser's record
  // is then treated as one that is not linked yet.
  function unlink(): void {
    if (!store.commit(store.record.courses, null)) throw new SyncFailure("storage");
  }

  function gone(): void {
    if (stopped) return;
    stop();
    onGone();
  }

  async function syncLinked(link: SyncState): Promise<void> {
    const start = courseMap(store.record.courses);
    const changes = changesBetween(link.courses, start, link.sent);
    // Saved before sending, so that if the reply is lost and the person then takes the change back,
    // the next sync knows the account may hold it. This also checks that this browser can save.
    const sent = hasChanges(changes) ? sentBy(changes, link.courses, link.sent) : link.sent;
    if (!store.commit(start, { ...link, ...(sent && { sent }) })) throw new SyncFailure("storage");

    let recreated = false;
    const account = await transact((current, createdAt) => {
      // The account's document was deleted and made again, so this is not the account that was synced.
      recreated = createdAt !== link.createdAt;
      if (recreated) return null;
      // An import replaces the account once. Its mark there means that an earlier try arrived.
      const mark = link.replace;
      if (mark !== undefined && !current.deleted.includes(mark)) return replaceAccount(start, current, mark);
      return applyChanges(changes, current);
    });
    if (!stillMine()) return;
    // Another tab has linked, synced or imported meanwhile. Start again from what it saved.
    const now = store.sync;
    const unchanged =
      now?.uid === uid &&
      now.createdAt === link.createdAt &&
      now.replace === link.replace &&
      JSON.stringify(now.courses) === JSON.stringify(link.courses);
    if (!unchanged) {
      void run();
      return;
    }
    if (!account || recreated) {
      unlink();
      if (!account) gone();
      else await linkRecord();
      return;
    }
    save(withChangesSince(start, account), account);
  }

  // Links a record that is not linked to any account. It asks first unless the browser's record is
  // empty or the same as the account's.
  async function linkRecord(): Promise<void> {
    const start = courseMap(store.record.courses);
    let same = false;
    const account = await transact((current) => {
      same = isEmpty(start) || sameRecord(current.courses, start);
      return null;
    });
    if (!account) return gone();
    if (!stillMine()) return;
    if (!isUnlinked()) return void run();
    mustAsk = !same;
    if (same) adopt(start, account);
  }

  // Links the browser to an account that now holds everything the browser's record did at `start`.
  function adopt(start: Courses, account: Answer, added = false): void {
    // An older version of the page may have saved here meanwhile and dropped every id. The rounds it
    // kept are given back the ids they had, or they would all look deleted and logged again.
    const now = store.record.courses;
    const since = renameRounds(now, combineRecords({ courses: start, deleted: [] }, now).renamed);
    // The account may have the same rounds under other ids, so changes made since are matched to those.
    const { renamed } = combineRecords({ courses: account.courses, deleted: [] }, start);
    save(carryOver(renameRounds(start, renamed), renameRounds(since, renamed), account.courses), account, added);
  }

  async function pass(): Promise<void> {
    if (!refresh() || isOthers()) return;
    if (store.sync) await syncLinked(store.sync);
    else await linkRecord();
  }

  // Runs a task after the ones before it, and turns a failure into a problem the page can show.
  function task(work: () => Promise<void>): Promise<void> {
    const next = last.then(async () => {
      if (stopped) return;
      clearTimeout(timer);
      timer = undefined;
      running = true;
      onUpdate(false);
      const before = view();
      try {
        await work();
        problem = null;
      } catch (error) {
        problem = problemOf(error);
      } finally {
        running = false;
      }
      if (stopped) return;
      if (!problem) changed();
      onUpdate(view() !== before);
    });
    last = next.catch(() => undefined);
    return next;
  }

  function run(): Promise<void> {
    if (waiting) return waiting;
    const next = task(() => {
      waiting = null;
      return pass();
    });
    waiting = next;
    return next;
  }

  function changed(): void {
    if (stopped || timer !== undefined || store.refusal || !isLinked() || !hasUnsyncedChanges(store)) return;
    timer = setTimeout(() => {
      timer = undefined;
      void run();
    }, SYNC_DELAY);
  }

  function stop(): void {
    stopped = true;
    clearTimeout(timer);
    timer = undefined;
  }

  return {
    get question() {
      return question();
    },
    get problem() {
      return problem;
    },
    get busy() {
      return running || waiting !== null || timer !== undefined;
    },
    get linked() {
      return isLinked();
    },
    run,
    changed,
    add: () =>
      task(async () => {
        if (!refresh()) return;
        if (!isUnlinked()) return void run();
        const start = courseMap(store.record.courses);
        const account = await transact((current) => {
          const { courses } = combineRecords(current, start);
          return { courses, deleted: current.deleted };
        });
        if (!account) return gone();
        if (!stillMine()) return;
        if (!isUnlinked()) return void run();
        // A record that already had an owner is not one that a tab showing nobody's record can have open.
        adopt(start, account, store.owner === null);
      }),
    useAccount: () =>
      task(async () => {
        const account = await transact(() => null);
        if (!account) return gone();
        if (!stillMine()) {
          if (stopped || !store.refusal) return;
          if (!store.letGo()) throw new SyncFailure("copy");
        }
        // Another tab may have answered already.
        if (isLinked()) return void run();
        const copy = hasUnsyncedChanges(store) ? store.setAside() : undefined;
        if (copy === null) throw new SyncFailure("copy");
        try {
          save(account.courses, account);
        } catch (error) {
          if (copy !== undefined) store.deleteCopy(copy);
          throw error;
        }
      }),
    stop,
  };
}
