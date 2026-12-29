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
  deleteUser: vi.fn(async () => undefined),
  getAdditionalUserInfo: vi.fn(),
  onAuthStateChanged: vi.fn(),
  sendSignInLinkToEmail: vi.fn(),
  signInWithCredential: vi.fn(),
  signInWithEmailLink: vi.fn(),
  signInWithPopup: vi.fn(async () => ({})),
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

const way = (providerId: string, email: string | null, displayName: string | null = null) => ({ providerId, email, displayName });
const BEN = { uid: "ben", email: "ben@example.com", displayName: "Somebody's joke", emailVerified: true, providerData: [way("password", "ben@example.com"), way("google.com", "Ben@example.com", "Ben")] };

it("R2: takes nobody whose address isn't verified, and asks for a link in place of Google", async () => {
  vi.mocked(auth.signInWithPopup).mockImplementationOnce(async () => {
    firebase().currentUser = { ...BEN, emailVerified: false };
    return {} as auth.UserCredential;
  });
  await expect(signIn.signIn()).rejects.toMatchObject({ problem: "use-link" });
  expect(auth.signOut).toHaveBeenCalledOnce();
  // One that this browser still remembers from before.
  expect(signIn.person).toBeNull();
  firebase().currentUser = BEN;
  await signIn.signIn();
  expect(auth.signOut).toHaveBeenCalledOnce();
});

it.each([
  ["has just made", true, 1],
  ["knew already", false, 0],
])("E20: leaves the link to make the account when Google doesn't verify an address, and removes only one that it %s", async (_, isNewUser, removed) => {
  const user = { ...BEN, emailVerified: false };
  vi.mocked(auth.signInWithPopup).mockImplementation(async () => {
    firebase().currentUser = user;
    return {} as auth.UserCredential;
  });
  vi.mocked(auth.getAdditionalUserInfo).mockReturnValue({ isNewUser, profile: null, providerId: "google.com" });
  await expect(signIn.signIn()).rejects.toMatchObject({ problem: "use-link" });
  expect(vi.mocked(auth.deleteUser).mock.calls).toEqual(Array(removed).fill([user]));
  // They are signed out also when it can't be removed.
  fails(auth.deleteUser, "auth/network-request-failed");
  await expect(signIn.signIn()).rejects.toMatchObject({ problem: "use-link" });
  expect(auth.signOut).toHaveBeenCalledTimes(2);
  // One with an address that is verified stays.
  vi.mocked(auth.deleteUser).mockClear();
  user.emailVerified = true;
  await signIn.signIn();
  expect(auth.deleteUser).not.toHaveBeenCalled();
});

it("E20: signs in once more with what Google's window gave, but only once and only with the last one", async () => {
  const given = auth.GoogleAuthProvider.credential("a token");
  vi.spyOn(auth.GoogleAuthProvider, "credentialFromResult").mockReturnValue(given);
  const signsIn = async () => {
    firebase().currentUser = BEN;
    return { user: BEN } as unknown as auth.UserCredential;
  };
  vi.mocked(auth.signInWithPopup).mockImplementation(signsIn);
  vi.mocked(auth.signInWithCredential).mockImplementation(signsIn);
  expect(await signIn.again()).toBe(false);
  await signIn.signIn();
  expect(await signIn.again()).toBe(true);
  expect(vi.mocked(auth.signInWithCredential).mock.calls).toEqual([[expect.anything(), given]]);
  expect(await signIn.again()).toBe(false);

  await signIn.signIn();
  fails(auth.signInWithCredential, "auth/invalid-credential");
  expect(await signIn.again()).toBe(false);

  // Signing in or out since then leaves nothing to go on with.
  vi.mocked(auth.signInWithEmailLink).mockImplementation(signsIn);
  for (const since of [() => signIn.signOut(), () => signIn.openLink("ben@example.com", "https://site.test/")]) {
    await signIn.signIn();
    await since();
    expect(await signIn.again()).toBe(false);
  }
  expect(auth.signInWithCredential).toHaveBeenCalledTimes(2);

  // Google has to vouch for the address this time too.
  await signIn.signIn();
  vi.mocked(auth.signInWithCredential).mockImplementation(async () => {
    firebase().currentUser = { ...BEN, emailVerified: false };
    return {} as auth.UserCredential;
  });
  vi.mocked(auth.getAdditionalUserInfo).mockReturnValue({ isNewUser: true, profile: null, providerId: "google.com" });
  vi.mocked(auth.signOut).mockClear();
  expect(await signIn.again()).toBe(false);
  expect(auth.deleteUser).toHaveBeenCalledOnce();
  expect(auth.signOut).toHaveBeenCalledOnce();
});

it("E15, E20: ends a sign-in that the API may have refused before it sends a link, so that the link is taken", async () => {
  await signIn.sendLink("ben@example.com", "https://site.test/");
  expect(auth.signOut).not.toHaveBeenCalled();
  firebase().currentUser = BEN;
  vi.mocked(auth.sendSignInLinkToEmail).mockClear();
  await signIn.sendLink("ben@example.com", "https://site.test/");
  expect(auth.signOut).toHaveBeenCalledOnce();
  // Whoever signs in while it is being sent stays.
  expect(auth.signOut).toHaveBeenCalledBefore(vi.mocked(auth.sendSignInLinkToEmail));
});

it("E20: never signs in the person from Google's window once somebody else is there, or nobody", async () => {
  vi.spyOn(auth.GoogleAuthProvider, "credentialFromResult").mockReturnValue(auth.GoogleAuthProvider.credential("a token"));
  const signsIn = async () => {
    firebase().currentUser = BEN;
    return { user: BEN } as unknown as auth.UserCredential;
  };
  vi.mocked(auth.signInWithPopup).mockImplementation(signsIn);
  const listener = vi.fn();
  signIn.onChange(listener);
  const changes = vi.mocked(auth.onAuthStateChanged).mock.calls[0]?.[1] as (user: object | null) => void;
  const cleo = { ...BEN, uid: "cleo", email: "cleo@example.com" };

  // They came or went before it began, in another tab.
  for (const now of [cleo, null]) {
    await signIn.signIn();
    firebase().currentUser = now;
    expect(await signIn.again()).toBe(false);
  }
  expect(auth.signInWithCredential).not.toHaveBeenCalled();

  // Or while it ran, in another tab or in this one.
  for (const meanwhile of [() => changes(cleo), () => changes(null), () => void signIn.signOut()]) {
    await signIn.signIn();
    let finish = () => undefined as void;
    vi.mocked(auth.signInWithCredential).mockImplementationOnce(() => new Promise((resolve) => (finish = () => resolve({ user: BEN } as unknown as auth.UserCredential))));
    const again = signIn.again();
    meanwhile();
    vi.mocked(auth.signOut).mockClear();
    finish();
    // Nobody stays signed in, and the page looks who is.
    expect(await again).toBe(true);
    expect(auth.signOut).toHaveBeenCalledOnce();
  }
  expect(listener).not.toHaveBeenCalled();

  // Two requests that were refused at once share it, and the person's own new account is no reason to stop.
  await signIn.signIn();
  const again = { ...BEN, uid: "ben again", email: "ben@other.example" };
  vi.mocked(auth.signInWithCredential).mockClear().mockImplementationOnce(async () => {
    firebase().currentUser = again;
    return { user: again } as unknown as auth.UserCredential;
  });
  vi.mocked(auth.signOut).mockClear();
  const both = [signIn.again(), signIn.again()];
  changes(again);
  expect(await Promise.all(both)).toEqual([true, true]);
  expect(auth.signOut).not.toHaveBeenCalled();
  expect(auth.signInWithCredential).toHaveBeenCalledOnce();
  changes(BEN);
  expect(listener).toHaveBeenCalledOnce();
});

it("R3, E20: takes only the name on the person's own Google account", () => {
  firebase().currentUser = BEN;
  expect(signIn.person).toEqual({ uid: "ben", name: "Ben", email: "ben@example.com" });
  for (const other of [[], [way("google.com", "someone@example.com", "Someone")]]) {
    firebase().currentUser = { ...BEN, providerData: [way("password", "ben@example.com"), ...other] };
    expect(signIn.person?.name).toBe("");
  }
});

it("E20: a link unlinks the accounts of other addresses, and signs nobody in when that fails", async () => {
  const opens = (user: object) => vi.mocked(auth.signInWithEmailLink).mockResolvedValueOnce({ user } as auth.UserCredential);
  const open = () => signIn.openLink("ben@example.com", "https://site.test/");
  opens(BEN);
  await open();
  expect(auth.unlink).not.toHaveBeenCalled();
  const claimed = { ...BEN, providerData: [way("password", "ben@example.com"), way("google.com", "someone@example.com"), way("other", null)] };
  opens(claimed);
  await open();
  expect(vi.mocked(auth.unlink).mock.calls).toEqual([
    [claimed, "google.com"],
    [claimed, "other"],
  ]);
  expect(auth.signOut).not.toHaveBeenCalled();
  opens(claimed);
  fails(auth.unlink, "auth/network-request-failed");
  await expect(open()).rejects.toMatchObject({ problem: "offline" });
  expect(auth.signOut).toHaveBeenCalledOnce();
});

it("E20: says after a link whether Firebase knew the account, and tells of the sign-in only once all is done", async () => {
  const heard: (object | null)[] = [];
  let changed = (): void => undefined;
  vi.mocked(auth.onAuthStateChanged).mockImplementation((_, listener) => {
    changed = listener as () => void;
    return () => undefined;
  });
  signIn.onChange(() => heard.push(signIn.person));
  const claimed = { ...BEN, providerData: [way("password", "ben@example.com"), way("google.com", "someone@example.com")] };
  const open = async (isNewUser: boolean) => {
    vi.mocked(auth.signInWithEmailLink).mockImplementationOnce(async () => {
      firebase().currentUser = claimed;
      changed();
      return { user: claimed } as unknown as auth.UserCredential;
    });
    vi.mocked(auth.getAdditionalUserInfo).mockReturnValueOnce({ isNewUser, profile: null, providerId: null });
    vi.mocked(auth.unlink).mockImplementationOnce(async (user) => {
      expect(heard).toEqual([]);
      return user;
    });
    await signIn.openLink("ben@example.com", "https://site.test/");
    return heard.splice(0);
  };
  const ben = { uid: "ben", name: "", email: "ben@example.com" };
  expect(await open(false)).toEqual([{ ...ben, old: true }]);
  expect(await open(true)).toEqual([ben]);
  // It goes on listening, also after a link that failed.
  fails(auth.signInWithEmailLink, "auth/invalid-action-code");
  await expect(signIn.openLink("ben@example.com", "https://site.test/")).rejects.toMatchObject({ problem: "dead-link" });
  expect(heard).toEqual([]);
  changed();
  expect(heard).toEqual([ben]);
});
