// Tests firestore.rules on the Firestore emulator. `npm run test:emulators` starts the emulators
// and runs every *.emulator.test.ts file.

import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import type firebase from "firebase/compat/app";
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  setLogLevel,
  updateDoc,
} from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import rules from "../../firestore.rules?raw";
import { MAX_DELETED } from "../merge";
import { MAX_RECORD } from "../sync";

const CODE = "Birdie-Fescue-41";
type Db = firebase.firestore.Firestore;

let env: RulesTestEnvironment;
/** Signed in with a verified address, as Google and email links both give. */
const as = (uid: string, email_verified = true): Db =>
  env.authenticatedContext(uid, { email: `${uid}@example.test`, email_verified }).firestore();
const signedOut = (): Db => env.unauthenticatedContext().firestore();

/** What Ryan does in the Firebase console, where the rules do not apply. */
const asRyan = (work: (db: Db) => Promise<unknown>) =>
  env.withSecurityRulesDisabled(async (context) => void (await work(context.firestore())));

const membership = (code: unknown = CODE, extra: object = {}) => ({ code, joinedAt: serverTimestamp(), ...extra });
const record = (changes: object = {}) => ({
  name: "Al",
  record: '{"version":1,"courses":{"__proto__":{"played":true,"rounds":[]}}}',
  deleted: ["r1"],
  updatedAt: serverTimestamp(),
  ...changes,
});

const join = (db: Db, uid: string, data: object = membership()) => setDoc(doc(db, "members", uid), data);
const save = (db: Db, uid: string, data: object = record()) => setDoc(doc(db, "records", uid), data);
const readAll = (db: Db) => getDocs(collection(db, "records"));

beforeAll(async () => {
  // A refusal is what most of these tests expect, so it is not worth a warning.
  setLogLevel("silent");
  env = await initializeTestEnvironment({
    projectId: "demo-nyc-golf-rules",
    firestore: { rules, host: "127.0.0.1", port: 8080 },
  });
});

afterAll(() => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await asRyan(async (db) => {
    await setDoc(doc(db, "config/invite"), { code: CODE });
    for (const uid of ["al", "sam"]) {
      await setDoc(doc(db, "members", uid), { code: CODE, joinedAt: new Date() });
      await setDoc(doc(db, "records", uid), { ...record(), name: uid, updatedAt: new Date() });
    }
  });
});

describe("config/invite", () => {
  it("cannot be read, changed, deleted or listed by anyone, member or not", async () => {
    for (const db of [as("al"), as("new"), signedOut()]) {
      await assertFails(getDoc(doc(db, "config/invite")));
      await assertFails(getDocs(collection(db, "config")));
      await assertFails(setDoc(doc(db, "config/invite"), { code: "mine" }));
      await assertFails(updateDoc(doc(db, "config/invite"), { code: "mine" }));
      await assertFails(deleteDoc(doc(db, "config/invite")));
    }
  });

  it("cannot be created when it does not exist", async () => {
    await asRyan((db) => deleteDoc(doc(db, "config/invite")));
    await assertFails(setDoc(doc(as("al"), "config/invite"), { code: "mine" }));
  });
});

describe("joining", () => {
  it("works with the right code", async () => {
    await assertSucceeds(join(as("new"), "new"));
  });

  it("ignores capital letters and surrounding spaces, in what is typed and in the stored code", async () => {
    await assertSucceeds(join(as("one"), "one", membership("birdie-fescue-41")));
    await asRyan((db) => setDoc(doc(db, "config/invite"), { code: "  BIRDIE-fescue-41 " }));
    await assertSucceeds(join(as("two"), "two", membership(" Birdie-FESCUE-41  ")));
  });

  it.each([
    ["a wrong code", "Birdie-Fescue-42"],
    ["part of the code", "Birdie"],
    ["an empty code", ""],
    ["a code that is not text", 41],
    ["no code", undefined],
  ])("is refused with %s", async (_, code) => {
    const { joinedAt } = membership();
    await assertFails(join(as("new"), "new", code === undefined ? { joinedAt } : membership(code)));
  });

  it("is refused when no code is set up", async () => {
    await asRyan((db) => deleteDoc(doc(db, "config/invite")));
    for (const code of [CODE, "", "undefined", "null"]) await assertFails(join(as("new"), "new", membership(code)));
  });

  it("is refused, even with a matching code, when the stored code is blank, missing or not text", async () => {
    for (const [stored, typed] of [[{ code: "" }, ""], [{ code: "  " }, " "], [{}, ""], [{ code: 7 }, "7"]] as const) {
      await asRyan((db) => setDoc(doc(db, "config/invite"), stored));
      await assertFails(join(as("new"), "new", membership(typed)));
    }
  });

  it("is refused without a verified email address, or signed out", async () => {
    await assertFails(join(as("new", false), "new"));
    await assertFails(join(signedOut(), "new"));
  });

  it("is refused for someone else", async () => {
    await assertFails(join(as("al"), "new"));
  });

  it("is refused with an extra field or a time the server did not set", async () => {
    await assertFails(join(as("new"), "new", membership(CODE, { admin: true })));
    await assertFails(join(as("new"), "new", { code: CODE }));
    await assertFails(join(as("new"), "new", { code: CODE, joinedAt: new Date(2020, 1, 1) }));
  });

  it("happens once: a membership cannot be changed or deleted, even by its owner", async () => {
    await assertFails(join(as("al"), "al"));
    await assertFails(updateDoc(doc(as("al"), "members/al"), { joinedAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(as("al"), "members/al")));
    await assertFails(deleteDoc(doc(as("al"), "members/sam")));
  });
});

describe("reading a membership", () => {
  it("is only for its owner, joined or not", async () => {
    await assertSucceeds(getDoc(doc(as("al"), "members/al")));
    await assertSucceeds(getDoc(doc(as("new"), "members/new")));
    await assertFails(getDoc(doc(as("sam"), "members/al")));
    await assertFails(getDoc(doc(as("al", false), "members/al")));
    await assertFails(getDoc(doc(signedOut(), "members/al")));
    await assertFails(getDocs(collection(as("al"), "members")));
  });
});

describe("reading records", () => {
  it("is for every member, and covers everyone's", async () => {
    const all = await assertSucceeds(readAll(as("sam")));
    expect(all.docs.map((found) => found.id)).toEqual(["al", "sam"]);
    await assertSucceeds(getDoc(doc(as("sam"), "records/al")));
  });

  it("is refused to someone who has not joined, has no verified address, or is signed out", async () => {
    for (const db of [as("new"), as("al", false), signedOut()]) {
      await assertFails(readAll(db));
      await assertFails(getDoc(doc(db, "records/al")));
    }
  });

  it("stops when Ryan removes someone, along with writing", async () => {
    await assertSucceeds(readAll(as("sam")));
    await asRyan((db) => Promise.all([deleteDoc(doc(db, "members/sam")), deleteDoc(doc(db, "records/sam"))]));
    await assertFails(readAll(as("sam")));
    await assertFails(getDoc(doc(as("sam"), "records/al")));
    await assertFails(save(as("sam"), "sam"));
  });

  it("goes on for people who have joined when the code changes", async () => {
    await asRyan((db) => setDoc(doc(db, "config/invite"), { code: "New-Code-1234" }));
    await assertSucceeds(readAll(as("sam")));
    await assertSucceeds(save(as("sam"), "sam"));
    await assertFails(join(as("new"), "new"));
  });
});

describe("writing a record", () => {
  it("works for a member's own, new or not", async () => {
    await assertSucceeds(save(as("al"), "al"));
    await assertSucceeds(join(as("new"), "new"));
    await assertSucceeds(save(as("new"), "new"));
    await assertSucceeds(updateDoc(doc(as("new"), "records/new"), { name: "Newt", updatedAt: serverTimestamp() }));
  });

  it("is refused for someone else's, and for anyone who has not joined", async () => {
    await assertFails(save(as("sam"), "al"));
    await assertFails(save(as("sam"), "nobody"));
    await assertFails(updateDoc(doc(as("sam"), "records/al"), { name: "Sam", updatedAt: serverTimestamp() }));
    await assertFails(save(as("new"), "new"));
    await assertFails(save(as("al", false), "al"));
    await assertFails(save(signedOut(), "al"));
  });

  it("cannot be used to delete one, even the person's own", async () => {
    await assertFails(deleteDoc(doc(as("al"), "records/al")));
    await assertFails(deleteDoc(doc(as("sam"), "records/al")));
  });

  it("is refused with an extra field, a missing one, or a time the server did not set", async () => {
    await assertFails(save(as("al"), "al", record({ admin: true })));
    for (const field of ["name", "record", "deleted", "updatedAt"]) {
      await assertFails(updateDoc(doc(as("al"), "records/al"), { updatedAt: serverTimestamp(), [field]: deleteField() }));
    }
    await assertFails(save(as("al"), "al", record({ updatedAt: new Date(2020, 1, 1) })));
    await assertFails(updateDoc(doc(as("al"), "records/al"), { name: "Alan" }));
  });

  it("takes a name of 1 to 30 characters with no spaces around it", async () => {
    for (const name of ["A", "x".repeat(30), "é".repeat(30)]) await assertSucceeds(save(as("al"), "al", record({ name })));
    for (const name of ["", " ", " Al", "Al ", "x".repeat(31), 5, null]) await assertFails(save(as("al"), "al", record({ name })));
  });

  it("takes a record of at most 250,000 characters, as text", async () => {
    expect(MAX_RECORD).toBe(250_000);
    await assertSucceeds(save(as("al"), "al", record({ record: "x".repeat(MAX_RECORD) })));
    await assertFails(save(as("al"), "al", record({ record: "x".repeat(MAX_RECORD + 1) })));
    await assertFails(save(as("al"), "al", record({ record: { version: 1, courses: {} } })));
  });

  it("takes at most 1,000 deleted ids, as a list", async () => {
    expect(MAX_DELETED).toBe(1000);
    const ids = (count: number) => Array.from({ length: count }, (_, i) => `r${i}`);
    await assertSucceeds(save(as("al"), "al", record({ deleted: ids(MAX_DELETED) })));
    await assertFails(save(as("al"), "al", record({ deleted: ids(MAX_DELETED + 1) })));
    await assertFails(save(as("al"), "al", record({ deleted: "r1" })));
  });
});

it("denies everything else", async () => {
  for (const path of ["other/al", "records/al/notes/one", "members/al/notes/one"]) {
    await assertFails(getDoc(doc(as("al"), path)));
    await assertFails(setDoc(doc(as("al"), path), { text: "hello" }));
  }
});
