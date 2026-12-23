// The real Backend: Firebase Authentication and Cloud Firestore's Lite client. main.ts loads this
// file only after the first render, because it brings all of Firebase with it.
//
// Firestore holds three collections, and firestore.rules decides who can read and write them:
// - config/invite { code }: the group's invite code, which only Ryan can see or change.
// - members/{uid} { code, joinedAt }: created by joining with the right code.
// - records/{uid} { name, record, deleted, createdAt, updatedAt }: a person's name, their record as
//   the JSON text an export holds, the ids of their last deleted rounds, and when the document was
//   made and last saved. After an import, `deleted` also holds a mark that says the import has arrived (see src/merge.ts).

import { FirebaseError, initializeApp } from "firebase/app";
import {
  GoogleAuthProvider,
  browserPopupRedirectResolver,
  connectAuthEmulator,
  indexedDBLocalPersistence,
  initializeAuth,
  isSignInWithEmailLink,
  onAuthStateChanged,
  sendSignInLinkToEmail,
  signInWithEmailLink,
  signInWithPopup,
  signOut,
} from "firebase/auth";
import {
  Timestamp,
  collection,
  connectFirestoreEmulator,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  runTransaction,
  serverTimestamp,
  setDoc,
  type DocumentData,
} from "firebase/firestore/lite";
import { BackendError, type Account, type Backend, type FailureCode } from "../backend";
import type { SignInSetup } from "./config";

// Any Firestore error not listed here means there was no usable answer.
const FIRESTORE_CODES: Record<string, FailureCode> = {
  "permission-denied": "denied",
  unauthenticated: "denied",
  "resource-exhausted": "limit",
};

const AUTH_CODES: Record<string, FailureCode> = {
  "auth/network-request-failed": "offline",
  "auth/timeout": "offline",
  "auth/too-many-requests": "too-many",
  // The site's address is missing from Firebase's authorized domains, or cannot be on it.
  "auth/unauthorized-domain": "address",
  "auth/unauthorized-continue-uri": "address",
  "auth/invalid-continue-uri": "address",
  "auth/operation-not-supported-in-this-environment": "address",
  "auth/popup-blocked": "popup-blocked",
  "auth/popup-closed-by-user": "popup-closed",
  "auth/user-cancelled": "popup-closed",
  "auth/cancelled-popup-request": "popup-replaced",
  "auth/account-exists-with-different-credential": "use-link",
  "auth/quota-exceeded": "email-limit",
  "auth/invalid-email": "email-invalid",
  "auth/expired-action-code": "link-expired",
  "auth/invalid-action-code": "link-used",
};

function failure(error: unknown, codes: Record<string, FailureCode>, otherwise: FailureCode): BackendError {
  if (error instanceof BackendError) return error;
  const code = error instanceof FirebaseError ? codes[error.code] : undefined;
  return new BackendError(code ?? otherwise, { cause: error });
}

const authFailure = (error: unknown) => failure(error, AUTH_CODES, "unknown");
const storeFailure = (error: unknown) => failure(error, FIRESTORE_CODES, "offline");

function accountOf(data: DocumentData): Account {
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  const deleted: unknown[] = Array.isArray(data.deleted) ? data.deleted : [];
  return {
    name: text(data.name),
    record: text(data.record),
    deleted: deleted.filter((id) => typeof id === "string"),
    createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : 0,
  };
}

/** Resolves once Firebase knows who is signed in and its popup can open straight from a tap. */
export async function createFirebaseBackend({ config, emulators }: SignInSetup, appName = "nyc-golf"): Promise<Backend> {
  const app = initializeApp(config, appName);
  const auth = initializeAuth(app, {
    // IndexedDB only. Firebase's localStorage option would save keys that do not start with nyc-golf-.
    persistence: indexedDBLocalPersistence,
    popupRedirectResolver: browserPopupRedirectResolver,
  });
  const db = getFirestore(app);
  if (emulators) {
    // The same hosts and ports as firebase.json.
    connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    connectFirestoreEmulator(db, "127.0.0.1", 8080);
  }
  await auth.authStateReady();

  const memberDoc = (uid: string) => doc(db, "members", uid);
  const recordDoc = (uid: string) => doc(db, "records", uid);

  return {
    get person() {
      const user = auth.currentUser;
      return user && { uid: user.uid, displayName: user.displayName ?? "", email: user.email ?? "" };
    },

    onPerson(listener) {
      onAuthStateChanged(auth, () => listener());
    },

    async signInWithGoogle() {
      const provider = new GoogleAuthProvider();
      // Always ask which account, so that someone else can sign in on this phone.
      provider.setCustomParameters({ prompt: "select_account" });
      try {
        await signInWithPopup(auth, provider);
      } catch (error) {
        throw authFailure(error);
      }
    },

    async sendLink(email, address) {
      try {
        await sendSignInLinkToEmail(auth, email, { url: address, handleCodeInApp: true });
      } catch (error) {
        throw authFailure(error);
      }
    },

    isLink: (address) => isSignInWithEmailLink(auth, address),

    async signInWithLink(email, address) {
      try {
        await signInWithEmailLink(auth, email, address);
      } catch (error) {
        const known = authFailure(error);
        // Here Firebase's "invalid email" means the link was sent to a different address.
        throw known.code === "email-invalid" ? new BackendError("link-other-email", { cause: error }) : known;
      }
    },

    async signOut() {
      try {
        await signOut(auth);
      } catch (error) {
        throw authFailure(error);
      }
    },

    async joined(uid) {
      try {
        return (await getDoc(memberDoc(uid))).exists();
      } catch (error) {
        throw storeFailure(error);
      }
    },

    async join(uid, code) {
      try {
        await setDoc(memberDoc(uid), { code, joinedAt: serverTimestamp() });
      } catch (error) {
        throw storeFailure(error);
      }
    },

    async group() {
      try {
        const records = await getDocs(collection(db, "records"));
        return new Map(records.docs.map((record) => [record.id, accountOf(record.data())]));
      } catch (error) {
        throw storeFailure(error);
      }
    },

    async updateAccount(uid, change) {
      // Thrown to leave a transaction that has nothing to save, which would otherwise still cost a request.
      const nothingToSave = new Error("Nothing to save");
      try {
        await runTransaction(db, async (transaction) => {
          const member = await transaction.get(memberDoc(uid));
          if (!member.exists()) throw new BackendError("removed");
          const own = await transaction.get(recordDoc(uid));
          const next = change(own.exists() ? accountOf(own.data()) : null);
          if (!next) throw nothingToSave;
          const { name, record, deleted } = next;
          const saved = { name, record, deleted, updatedAt: serverTimestamp() };
          // An update leaves createdAt as it is, which the rules insist on.
          if (own.exists()) transaction.update(recordDoc(uid), saved);
          else transaction.set(recordDoc(uid), { ...saved, createdAt: serverTimestamp() });
        });
      } catch (error) {
        if (error !== nothingToSave) throw storeFailure(error);
      }
    },
  };
}
