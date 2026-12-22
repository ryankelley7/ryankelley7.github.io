// Which Firebase project the page talks to, and whether it offers signing in at all.

import type { FirebaseOptions } from "firebase/app";

// PLACEHOLDER: the Firebase project does not exist yet. Ryan creates it, then pastes the web app's
// config here from the Firebase console (Project settings, General, Your apps). The config is public
// by design and safe to commit: firestore.rules is what controls access. README.md has all the steps.
//
// While apiKey is empty, a production build hides signing in completely. There is no Friends section,
// no Firebase code is loaded, and the app works as it did before sign-in was added.
export const firebaseConfig: FirebaseOptions = {
  apiKey: "",
  authDomain: "",
  projectId: "",
  appId: "",
};

/** The demo project the local emulators run. Firebase never connects a "demo-" project to a real one. */
export const emulatorConfig: FirebaseOptions = {
  apiKey: "demo",
  authDomain: "demo-nyc-golf.firebaseapp.com",
  projectId: "demo-nyc-golf",
};

export interface SignInSetup {
  config: FirebaseOptions;
  /** Talk to the emulators on this computer instead of a live project. */
  emulators: boolean;
}

/**
 * The setup for this copy of the page, or null when signing in is hidden. Only a production build may
 * reach the live project. The dev server in any mode, `--mode production` included, and a build in
 * any other mode use the local emulators. `built` says that this is a build (see vite.config.ts).
 */
export function signInSetup(mode: string, built: boolean, live: FirebaseOptions = firebaseConfig): SignInSetup | null {
  if (!built || mode !== "production") return { config: emulatorConfig, emulators: true };
  return live.apiKey ? { config: live, emulators: false } : null;
}
