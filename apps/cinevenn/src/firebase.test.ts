// What the page makes of Firebase's errors, those too that its emulator never gives.
import { FirebaseError } from "firebase/app";
import * as auth from "firebase/auth";
import { beforeEach, expect, it, vi } from "vitest";
import { createSignIn } from "./firebase";
import type { SignIn } from "./signin";

vi.mock("firebase/app", async (original) => ({ ...(await original<object>()), initializeApp: () => ({}) }));
vi.mock("firebase/auth", async (original) => ({
  ...(await original<object>()),
  initializeAuth: () => ({ authStateReady: async () => undefined, currentUser: null }),
  sendSignInLinkToEmail: vi.fn(),
  signInWithEmailLink: vi.fn(),
  signInWithPopup: vi.fn(),
}));

let signIn: SignIn;
beforeEach(async () => {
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
