// Which API and Firebase project the page talks to.

import type { FirebaseOptions } from "firebase/app";
import { live } from "./live";

export interface Setup {
  /** The API's address, without a slash at its end. */
  api: string;
  firebase: FirebaseOptions;
  /** The Auth emulator's address. Without one, the project is live. */
  authEmulator?: string;
}

/** The addresses this copy of the page uses, or null while the live ones are missing. Only a production build may use those. */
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
