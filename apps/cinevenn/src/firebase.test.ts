// What the page makes of Firebase's errors, those too that its emulator never gives.
import { FirebaseError } from "firebase/app";
import * as auth from "firebase/auth";
import { beforeEach, expect, it, vi } from "vitest";
import { createSignIn } from "./firebase";
import type { SignIn } from "./signin";

vi.mock("firebase/app", async (original) => ({ ...(await original<object>()), initializeApp: () => ({}) }));
vi.mock("firebase/auth", async (original) => ({
  ...(await original<object>()),
  initializeAuth: vi.fn(() => ({ authStateReady: async () => undefined, currentUser: null })),
  sendSignInLinkToEmail: vi.fn(),
  signInWithEmailLink: vi.fn(),
  signInWithPopup: vi.fn(),
  signOut: vi.fn(),
  unlink: vi.fn(),
}));

let signIn: SignIn;
/** Whoever Firebase says is signed in. */
const firebase = (): { currentUser: object | null } => vi.mocked(auth.initializeAuth).mock.results.at(-1)?.value;
beforeEach(async () => {
  vi.clearAllMocks();
  signIn = await createSignIn({ api: "", firebase: {} });
});
const fails = (work: unknown, code: string) => vi.mocked(work as () => Promise<never>).mockRejectedValueOnce(new FirebaseError(code, code));

it.each([
  ["auth/invalid-email", "address"],
  ["auth/network-request-failed", "offline"],
  ["auth/too-many-requests", "limit"],
  ["auth/quota-exceeded", "limit"],
  ["auth/operation-not-allowed", "off"],
  ["auth/unauthorized-continue-uri", "failed"],
])("E16: an email that can't be sent for %s: %s", async (code, problem) => {
  fails(auth.sendSignInLinkToEmail, code);
  await expect(signIn.sendLink("ben@example.com", "https://site.test/")).rejects.toMatchObject({ problem });
});

it.each([
  ["auth/expired-action-code", "dead-link"],
  ["auth/invalid-action-code", "dead-link"],
  ["auth/invalid-email", "other-address"],
  ["auth/network-request-failed", "offline"],
  ["auth/operation-not-allowed", "off"],
])("E13, E14: a link that fails with %s: %s", async (code, problem) => {
  fails(auth.signInWithEmailLink, code);
  await expect(signIn.openLink("ben@example.com", "https://site.test/")).rejects.toMatchObject({ problem });
});

it.each([
  ["auth/account-exists-with-different-credential", "use-link"],
  ["auth/popup-blocked", "blocked"],
  ["auth/popup-closed-by-user", "closed"],
])("R21: Google's window that fails with %s: %s", async (code, problem) => {
  fails(auth.signInWithPopup, code);
  await expect(signIn.signIn()).rejects.toMatchObject({ problem });
});

it("R2: takes nobody whose address isn't verified, and asks for a link in place of Google", async () => {
  const user = { uid: "ben", email: "ben@example.com", displayName: "Ben", emailVerified: false };
  vi.mocked(auth.signInWithPopup).mockImplementationOnce(async () => {
    firebase().currentUser = user;
    return {} as auth.UserCredential;
  });
  await expect(signIn.signIn()).rejects.toMatchObject({ problem: "use-link" });
  expect(auth.signOut).toHaveBeenCalledOnce();
  // One that this browser still remembers from before.
  expect(signIn.person).toBeNull();
  firebase().currentUser = { ...user, emailVerified: true };
  expect(signIn.person).toEqual({ uid: "ben", name: "Ben", email: "ben@example.com" });
  await signIn.signIn();
  expect(auth.signOut).toHaveBeenCalledOnce();
});

it("R2: unlinks only the accounts of other addresses", async () => {
  const linked = (providerId: string, email: string | null) => ({ providerId, email });
  const user = { email: "ben@example.com", providerData: [linked("password", "ben@example.com"), linked("google.com", "Ben@example.com")] };
  firebase().currentUser = user;
  await signIn.unlinkOthers();
  expect(auth.unlink).not.toHaveBeenCalled();
  user.providerData = [linked("password", "ben@example.com"), linked("google.com", "someone@example.com"), linked("other", null)];
  await signIn.unlinkOthers();
  expect(vi.mocked(auth.unlink).mock.calls).toEqual([
    [user, "google.com"],
    [user, "other"],
  ]);
  fails(auth.unlink, "auth/network-request-failed");
  await expect(signIn.unlinkOthers()).rejects.toMatchObject({ problem: "offline" });
});
