// Tests the real Backend on the Auth and Firestore emulators, with firestore.rules in force.
// Google's popup needs a browser and Google, so it is checked by hand on the live site.

import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteDoc, doc, setDoc } from "firebase/firestore";
import { setLogLevel } from "firebase/firestore/lite";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import rules from "../../firestore.rules?raw";
import type { Backend, Person } from "../backend";
import { emulatorConfig } from "./config";
import { createFirebaseBackend } from "./firebase";
import { pageAddress } from "./link";

// Lets a test answer in place of the emulators. Firebase keeps the fetch it finds when it loads, so
// this has to be in place before the imports run.
const network = vi.hoisted(() => {
  const real = globalThis.fetch;
  const state: { answer: (() => Promise<Response>) | null } = { answer: null };
  globalThis.fetch = (...request) => (state.answer ? state.answer() : real(...request));
  return state;
});

// Firebase's build for Node has only a placeholder for the popup, which it refuses to start with.
vi.mock("firebase/auth", async (original) => ({
  ...(await original<typeof import("firebase/auth")>()),
  browserPopupRedirectResolver: undefined,
}));

const PROJECT = emulatorConfig.projectId ?? "";
const PAGE = "http://localhost:5173/nyc-golf/";
const EMPTY = { record: '{"version":1,"courses":{}}', deleted: [] };
/** When a document was made. It is 0 when the document does not say. */
const aTime = expect.toSatisfy((value: unknown) => typeof value === "number" && value > 0);

let env: RulesTestEnvironment;
let apps = 0;

/** One browser with nobody signed in. */
const browser = () => createFirebaseBackend({ config: emulatorConfig, emulators: true }, `test-${(apps += 1)}`);

/** The page address a link sent to this email opens, as Firebase's own page would send it on. */
async function openedLink(email: string): Promise<string> {
  const response = await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${PROJECT}/oobCodes`);
  const { oobCodes } = (await response.json()) as { oobCodes: { email: string; oobLink: string }[] };
  const link = new URL(oobCodes.filter((sent) => sent.email === email).at(-1)?.oobLink ?? "");
  const page = new URL(link.searchParams.get("continueUrl") ?? "");
  for (const name of ["apiKey", "oobCode", "mode", "lang"]) page.searchParams.set(name, link.searchParams.get(name) ?? "");
  return page.href;
}

async function signIn(email: string): Promise<{ backend: Backend; uid: string }> {
  const backend = await browser();
  await backend.sendLink(email, PAGE);
  await backend.signInWithLink(email, await openedLink(email));
  return { backend, uid: backend.person?.uid ?? "" };
}

async function joinAs(email: string, name: string) {
  const person = await signIn(email);
  await person.backend.join(person.uid, "local-code");
  await person.backend.updateAccount(person.uid, () => ({ name, ...EMPTY }));
  return person;
}

beforeAll(async () => {
  setLogLevel("silent");
  env = await initializeTestEnvironment({ projectId: PROJECT, firestore: { rules, host: "127.0.0.1", port: 8080 } });
});

afterAll(() => env.cleanup());

beforeEach(async () => {
  network.answer = null;
  await env.clearFirestore();
  await env.withSecurityRulesDisabled((context) => setDoc(doc(context.firestore(), "config/invite"), { code: "Local-Code" }));
});

describe("signing in with a link", () => {
  it("signs in once, at the address the page is open at, and tells the page", async () => {
    const backend = await browser();
    const seen: (Person | null)[] = [];
    backend.onPerson(() => seen.push(backend.person));
    expect(backend.person).toBeNull();
    await backend.sendLink("al@example.test", PAGE);
    const address = await openedLink("al@example.test");
    expect(pageAddress(address)).toBe(PAGE);
    expect(backend.isLink(address)).toBe(true);
    expect(backend.isLink(PAGE)).toBe(false);

    await expect(backend.signInWithLink("sam@example.test", address)).rejects.toMatchObject({ code: "link-other-email" });
    await backend.signInWithLink("al@example.test", address);
    expect(backend.person).toMatchObject({ email: "al@example.test", displayName: "" });
    await expect.poll(() => seen.at(-1)?.email).toBe("al@example.test");

    const other = await browser();
    await expect(other.signInWithLink("al@example.test", address)).rejects.toMatchObject({ code: "link-used" });
    await backend.signOut();
    expect(backend.person).toBeNull();
    await expect.poll(() => seen.at(-1)).toBeNull();
  });

  it("gives the same account on another device", async () => {
    const phone = await signIn("al@example.test");
    const laptop = await signIn("al@example.test");
    expect(laptop.uid).toBe(phone.uid);
  });
});

describe("the group", () => {
  it("lets someone join with the code, once, and keeps everyone else out", async () => {
    const { backend, uid } = await signIn("new@example.test");
    expect(await backend.joined(uid)).toBe(false);
    await expect(backend.group()).rejects.toMatchObject({ code: "denied" });
    await expect(backend.join(uid, "wrong")).rejects.toMatchObject({ code: "denied" });
    await expect(backend.updateAccount(uid, () => ({ name: "New", ...EMPTY }))).rejects.toMatchObject({ code: "removed" });
    await backend.join(uid, " LOCAL-code ");
    expect(await backend.joined(uid)).toBe(true);
    await expect(backend.join(uid, "local-code")).rejects.toMatchObject({ code: "denied" });
  });

  it("shares every member's document, and hands back what was saved", async () => {
    const al = await joinAs("al@example.test", "Al");
    const sam = await joinAs("sam@example.test", "Sam");
    const record = '{"version":1,"courses":{"__proto__":{"played":true,"rounds":[]}}}';
    await al.backend.updateAccount(al.uid, (account) => {
      expect(account).toEqual({ name: "Al", ...EMPTY, createdAt: aTime });
      return { name: "Al", record, deleted: ["r1", "r2"] };
    });
    const group = await sam.backend.group();
    expect(group.size).toBe(2);
    expect(group.get(al.uid)).toEqual({ name: "Al", record, deleted: ["r1", "r2"], createdAt: aTime });
  });

  it("keeps when a document was made through every change, and gives one made again a new time", async () => {
    const { backend, uid } = await joinAs("al@example.test", "Al");
    const madeAt = async () => (await backend.group()).get(uid)?.createdAt;
    const first = await madeAt();
    expect(first).toEqual(aTime);
    await backend.updateAccount(uid, () => ({ name: "Alex", ...EMPTY }));
    await backend.updateAccount(uid, () => ({ name: "Alex", ...EMPTY, deleted: ["r1"] }));
    expect(await madeAt()).toBe(first);
    await env.withSecurityRulesDisabled((context) => deleteDoc(doc(context.firestore(), "records", uid)));
    expect(await madeAt()).toBeUndefined();
    await backend.updateAccount(uid, (account) => {
      expect(account).toBeNull();
      return { name: "Al", ...EMPTY };
    });
    expect(await madeAt()).toBeGreaterThan(first ?? 0);
  });

  it("saves nothing when a change returns null", async () => {
    const { backend, uid } = await joinAs("al@example.test", "Al");
    let runs = 0;
    await backend.updateAccount(uid, () => ((runs += 1), null));
    expect(runs).toBe(1);
    expect((await backend.group()).get(uid)).toEqual({ name: "Al", ...EMPTY, createdAt: aTime });
  });

  it("runs a change again on the newer document when another device saves in between", async () => {
    const phone = await joinAs("al@example.test", "Al");
    const laptop = await signIn("al@example.test");
    const seen: string[][] = [];
    const add = (backend: Backend, id: string) =>
      backend.updateAccount(phone.uid, (account) => {
        seen.push(account?.deleted ?? []);
        return { name: "Al", record: EMPTY.record, deleted: [...(account?.deleted ?? []), id] };
      });
    // Both read the document before either has saved, so one of them has to start again.
    await Promise.all([add(phone.backend, "phone"), add(laptop.backend, "laptop")]);
    const { deleted } = (await phone.backend.group()).get(phone.uid) ?? { deleted: [] };
    expect([...deleted].sort()).toEqual(["laptop", "phone"]);
    expect(seen).toHaveLength(3);
  });

  it("reports a refusal by the rules as one", async () => {
    const { backend, uid } = await joinAs("al@example.test", "Al");
    await expect(backend.updateAccount(uid, () => ({ name: "x".repeat(31), ...EMPTY }))).rejects.toMatchObject({ code: "denied" });
  });
});

describe("what the live project can answer and the emulators do not", () => {
  const refuse = (status: number, error: object) => {
    network.answer = () => Promise.resolve(new Response(JSON.stringify({ error }), { status }));
  };

  it.each([
    ["QUOTA_EXCEEDED : Exceeded daily quota for email sign-in.", "email-limit"],
    ["UNAUTHORIZED_DOMAIN : Domain not allowlisted by project", "address"],
    ["TOO_MANY_ATTEMPTS_TRY_LATER : Try again later.", "too-many"],
    ["INVALID_EMAIL", "email-invalid"],
    ["OPERATION_NOT_ALLOWED", "unknown"],
  ])("to sending a link: %s", async (message, code) => {
    const backend = await browser();
    refuse(400, { code: 400, message });
    await expect(backend.sendLink("al@example.test", PAGE)).rejects.toMatchObject({ code });
  });

  it.each([
    ["EXPIRED_OOB_CODE", "link-expired"],
    ["INVALID_OOB_CODE", "link-used"],
    ["INVALID_EMAIL : The email provided does not match the sign-in email address.", "link-other-email"],
  ])("to opening a link: %s", async (message, code) => {
    const backend = await browser();
    refuse(400, { code: 400, message });
    const address = `${PAGE}?apiKey=demo&oobCode=x&mode=signIn&lang=en`;
    await expect(backend.signInWithLink("al@example.test", address)).rejects.toMatchObject({ code });
  });

  it("to a request over the free daily limit", async () => {
    const { backend, uid } = await joinAs("al@example.test", "Al");
    refuse(429, { code: 429, status: "RESOURCE_EXHAUSTED", message: "Quota exceeded." });
    await expect(backend.group()).rejects.toMatchObject({ code: "limit" });
    await expect(backend.joined(uid)).rejects.toMatchObject({ code: "limit" });
  });

  it("nothing at all, when there is no connection", async () => {
    const { backend, uid } = await joinAs("al@example.test", "Al");
    network.answer = () => Promise.reject(new TypeError("Failed to fetch"));
    await expect(backend.joined(uid)).rejects.toMatchObject({ code: "offline" });
    await expect(backend.group()).rejects.toMatchObject({ code: "offline" });
    await expect(backend.sendLink("al@example.test", PAGE)).rejects.toMatchObject({ code: "offline" });
  });
});
