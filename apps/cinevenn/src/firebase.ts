// The real sign-in: Firebase Authentication with a Google account or a link by email. main.ts loads this file only after
// the page has been drawn, because it brings all of Firebase with it. Nothing else imports Firebase.

import { FirebaseError, initializeApp } from "firebase/app";
import {
  GoogleAuthProvider,
  browserPopupRedirectResolver,
  connectAuthEmulator,
  deleteUser,
  getAdditionalUserInfo,
  indexedDBLocalPersistence,
  initializeAuth,
  onAuthStateChanged,
  sendSignInLinkToEmail,
  signInWithCredential,
  signInWithEmailLink,
  signInWithPopup,
  signOut,
  unlink,
  type Auth,
  type AuthCredential,
  type User,
  type UserCredential,
  type UserInfo,
} from "firebase/auth";
import type { Setup } from "./config";
import { SignInError, type SignIn, type SignInProblem } from "./signin";

const PROBLEMS: Record<string, SignInProblem> = {
  "auth/network-request-failed": "offline",
  "auth/timeout": "offline",
  "auth/popup-blocked": "blocked",
  "auth/popup-closed-by-user": "closed",
  "auth/user-cancelled": "closed",
  "auth/cancelled-popup-request": "closed",
  "auth/account-exists-with-different-credential": "use-link",
  "auth/email-already-in-use": "use-link",
  "auth/invalid-email": "address",
  "auth/missing-email": "address",
  "auth/invalid-recipient-email": "address",
  "auth/too-many-requests": "limit",
  "auth/quota-exceeded": "limit",
  "auth/operation-not-allowed": "off",
  "auth/expired-action-code": "dead-link",
  "auth/invalid-action-code": "dead-link",
  // The account was signed out everywhere, disabled or deleted since this browser signed in.
  "auth/user-token-expired": "expired",
  "auth/user-disabled": "expired",
  "auth/user-not-found": "expired",
  "auth/invalid-user-token": "expired",
  "auth/invalid-refresh-token": "expired",
};

function problem(error: unknown): SignInError {
  const known = error instanceof FirebaseError ? PROBLEMS[error.code] : undefined;
  return new SignInError(known ?? "failed", { cause: error });
}

/** Whether this way into the account belongs to the account's own address. */
const isOwn = (user: User, { email }: UserInfo) => email?.toLowerCase() === user.email?.toLowerCase();

/** Someone else may have made this account before, and linked their own Google account to it. Without that gone, nobody stays signed in. */
async function unlinkOthers(auth: Auth, user: User): Promise<void> {
  try {
    for (const provider of user.providerData) if (!isOwn(user, provider)) await unlink(user, provider.providerId);
  } catch (error) {
    await signOut(auth);
    throw error;
  }
}

/**
 * Whether Google vouches for the address of whoever it has signed in. It may not when another company runs the address.
 * A link by email does. It has to make the account itself (E20 in SPEC.md), so one that Google has only just made goes again.
 */
async function isVouchedFor(auth: Auth, result: UserCredential): Promise<boolean> {
  const user = auth.currentUser;
  if (user?.emailVerified) return true;
  if (user && getAdditionalUserInfo(result)?.isNewUser) await deleteUser(user).catch(() => undefined);
  await signOut(auth);
  return false;
}

/** Resolves once Firebase knows who is signed in and Google's window can open straight from a tap. */
export async function createSignIn({ firebase, authEmulator }: Setup): Promise<SignIn> {
  // The name keeps this app's sign-in apart from other apps' on the same address.
  const auth = initializeAuth(initializeApp(firebase, "cinevenn"), {
    // IndexedDB only. Firebase's localStorage option would save keys that do not start with cinevenn-.
    persistence: indexedDBLocalPersistence,
    // On a phone, Firebase gets Google's window ready as soon as it knows about this.
    ...(authEmulator ? {} : { popupRedirectResolver: browserPopupRedirectResolver }),
  });
  if (authEmulator) connectAuthEmulator(auth, authEmulator, { disableWarnings: true });
  await auth.authStateReady();

  /** The account that a link on this page led to, if Firebase knew it already. */
  let old = "";
  /** What Google's window gave last and whose account it led to, until it is used for one more sign-in. */
  let fromGoogle: { credential: AuthCredential; uid: string } | null = null;
  /** The sign-in with that, while it runs, and everyone who was signed in meanwhile, here or in another tab. Null stands for nobody. */
  let trying: { seen: (string | null)[]; done: Promise<boolean> } | null = null;
  /** While a link signs somebody in, nobody hears of it, because that takes more than one step. */
  let opening = false;
  let missed = false;
  let tell = (): void => undefined;

  return {
    get person() {
      const user = auth.currentUser;
      // The API takes nobody else either.
      if (!user?.emailVerified) return null;
      // Whoever made the account chose its own name, and that may have been someone else.
      const google = user.providerData.find((provider) => provider.providerId === GoogleAuthProvider.PROVIDER_ID && isOwn(user, provider));
      return { uid: user.uid, name: google?.displayName ?? "", email: user.email ?? "", ...(user.uid === old ? { old: true } : {}) };
    },

    onChange(listener) {
      tell = () => {
        missed = opening;
        if (!opening) listener();
      };
      onAuthStateChanged(auth, (user) => {
        // Whoever called `again` looks for themselves once it is over.
        if (!trying) tell();
        else trying.seen.push(user?.uid ?? null);
      });
    },

    async signIn(email) {
      fromGoogle = null;
      try {
        let result: UserCredential;
        let credential: AuthCredential | null;
        if (__EMULATORS__ && email) {
          // The emulator takes these words in place of a token from Google.
          const account = { sub: email, email, email_verified: true, name: email.split("@")[0] };
          credential = GoogleAuthProvider.credential(JSON.stringify(account));
          result = await signInWithCredential(auth, credential);
        } else {
          const google = new GoogleAuthProvider();
          // Always ask which account, so that someone else can sign in on this phone.
          google.setCustomParameters({ prompt: "select_account" });
          result = await signInWithPopup(auth, google);
          credential = GoogleAuthProvider.credentialFromResult(result);
        }
        if (await isVouchedFor(auth, result)) {
          fromGoogle = credential && { credential, uid: result.user.uid };
          return;
        }
      } catch (error) {
        throw problem(error);
      }
      throw new SignInError("use-link");
    },

    again() {
      if (trying) return trying.done;
      const given = fromGoogle;
      const user = auth.currentUser;
      fromGoogle = null;
      // Another person may have signed in since, in another tab.
      if (!given || given.uid !== user?.uid) return Promise.resolve(false);
      const mine = { seen: [] as (string | null)[], done: Promise.resolve(false) };
      /** Whether somebody has signed out or another person in. The person's new account can have another address than the old one. */
      const left = (uid = given.uid) => mine.seen.some((seen) => seen !== given.uid && seen !== uid);
      trying = mine;
      mine.done = (async () => {
        try {
          const result = await signInWithCredential(auth, given.credential);
          if (!(await isVouchedFor(auth, result))) return left();
          if (left(result.user.uid)) await signOut(auth);
          return true;
        } catch {
          return left();
        } finally {
          trying = null;
        }
      })();
      return mine.done;
    },

    async sendLink(email, back) {
      try {
        // The page leaves a link alone while somebody is signed in, even if the API has refused them. Whoever signs in
        // while the link is being sent stays.
        fromGoogle = null;
        if (auth.currentUser) await signOut(auth);
        await sendSignInLinkToEmail(auth, email, { url: back, handleCodeInApp: true });
      } catch (error) {
        throw problem(error);
      }
    },

    async openLink(email, link) {
      opening = true;
      fromGoogle = null;
      try {
        const result = await signInWithEmailLink(auth, email, link);
        old = getAdditionalUserInfo(result)?.isNewUser === false ? result.user.uid : "";
        await unlinkOthers(auth, result.user);
      } catch (error) {
        const known = problem(error);
        // Here Firebase's "invalid email" means that the link was sent to another address.
        throw known.problem === "address" ? new SignInError("other-address", { cause: error }) : known;
      } finally {
        opening = false;
        if (missed) tell();
      }
    },

    async signOut() {
      fromGoogle = null;
      trying?.seen.push(null);
      await signOut(auth);
    },

    async token() {
      if (!auth.currentUser) throw new SignInError("expired");
      try {
        return await auth.currentUser.getIdToken();
      } catch (error) {
        throw problem(error);
      }
    },
  };
}
