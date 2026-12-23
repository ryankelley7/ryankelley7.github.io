// Which API and Firebase project the page talks to.

import type { FirebaseOptions } from "firebase/app";

export interface Setup {
  /** The API's address, without a slash at its end. */
  api: string;
  firebase: FirebaseOptions;
  /** The Auth emulator's address. Without one, the project is live. */
  authEmulator?: string;
}

// The live addresses. All of this is public by design and safe to commit: the API checks who is asking,
// and firestore.rules keeps browsers out of the database. The Firebase part is the web app's config from
// the Firebase console (Project settings, General, Your apps). The TMDB token never goes here.
//
// While any of it is empty, a production build says that CineVenn isn't open yet and offers no sign-in.
export const live: Setup = {
  api: "",
  firebase: { apiKey: "", authDomain: "", projectId: "", appId: "" },
};

/** The addresses this copy of the page uses, or null when it can't be used yet. Only a production build may use the live ones. */
export function setupFor(emulators: boolean, env: Partial<ImportMetaEnv>, addresses = live): Setup | null {
  if (emulators) {
    return {
      api: env.VITE_API_URL ?? "http://127.0.0.1:8787",
      // Firebase never connects a "demo-" project to a real one.
      firebase: { apiKey: "demo", authDomain: "demo-cinevenn.firebaseapp.com", projectId: "demo-cinevenn" },
      authEmulator: env.VITE_AUTH_EMULATOR_URL ?? "http://127.0.0.1:9099",
    };
  }
  return addresses.api && Object.values(addresses.firebase).every(Boolean) ? addresses : null;
}
