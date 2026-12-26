// The real sign-in: Firebase Authentication with a Google account or a link by email. main.ts loads this file only after
// the page has been drawn, because it brings all of Firebase with it. Nothing else imports Firebase.

import { FirebaseError, initializeApp } from "firebase/app";
import {
  GoogleAuthProvider,
  browserPopupRedirectResolver,
  connectAuthEmulator,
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
  type User,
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

  return {
    get person() {
      const user = auth.currentUser;
      // The API takes nobody else either.
      if (!user?.emailVerified) return null;
      // Whoever made the account chose its own name, and that may have been someone else.
      const google = user.providerData.find((provider) => provider.providerId === GoogleAuthProvider.PROVIDER_ID && isOwn(user, provider));
      return { uid: user.uid, name: google?.displayName ?? "", email: user.email ?? "" };
    },

    onChange(listener) {
      onAuthStateChanged(auth, () => listener());
    },

    async signIn(email) {
      try {
        if (__EMULATORS__ && email) {
          // The emulator takes these words in place of a token from Google.
          const account = { sub: email, email, email_verified: true, name: email.split("@")[0] };
          await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify(account)));
        } else {
          const google = new GoogleAuthProvider();
          // Always ask which account, so that someone else can sign in on this phone.
          google.setCustomParameters({ prompt: "select_account" });
          await signInWithPopup(auth, google);
        }
        // Google may not vouch for an address that another company runs. A link by email does.
        if (auth.currentUser?.emailVerified) return;
        await signOut(auth);
      } catch (error) {
        throw problem(error);
      }
      throw new SignInError("use-link");
    },

    async sendLink(email, back) {
      try {
        await sendSignInLinkToEmail(auth, email, { url: back, handleCodeInApp: true });
      } catch (error) {
        throw problem(error);
      }
    },

    async openLink(email, link) {
      try {
        const { user } = await signInWithEmailLink(auth, email, link);
        await unlinkOthers(auth, user);
      } catch (error) {
        const known = problem(error);
        // Here Firebase's "invalid email" means that the link was sent to another address.
        throw known.problem === "address" ? new SignInError("other-address", { cause: error }) : known;
      }
    },

    async signOut() {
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
