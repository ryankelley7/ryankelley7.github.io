// Takes the place of src/firebase.ts in the tests of the page, which have no emulators. Whoever signs in
// is whoever's address was typed, and the address is the token. It keeps the person where every tab of
// the browser sees it, as Firebase does.
import { type Person, type SignIn, SignInError, type SignInProblem } from "../src/signin";

const KEY = "cinevenn-test-person";

declare global {
  interface Window {
    /** What the tests can do to the sign-in. */
    signInTest: {
      /** The sign-in stops being valid, as when the account was signed out everywhere. */
      expire: () => void;
      /** The next attempt to sign in fails this way. */
      fail: (problem: SignInProblem) => void;
      /** For every attempt to sign in: whether it came straight from a tap, as phones ask for. */
      fromTap: boolean[];
    };
  }
}

export async function createSignIn(): Promise<SignIn> {
  const listeners: (() => void)[] = [];
  const changed = () => listeners.forEach((listener) => listener());
  const read = () => localStorage.getItem(KEY);
  let failure: SignInProblem | null = null;
  const fromTap: boolean[] = [];

  window.signInTest = {
    expire: () => {
      localStorage.removeItem(KEY);
      changed();
    },
    fail: (problem) => (failure = problem),
    fromTap,
  };
  addEventListener("storage", ({ key }) => key === KEY && changed());

  return {
    get person(): Person | null {
      const email = read();
      return email === null ? null : { uid: email, email, name: email.split("@")[0] ?? "" };
    },
    onChange: (listener) => void listeners.push(listener),
    async signIn(email = "") {
      // Chrome counts a tap for seconds, and a phone doesn't. `window.event` is there only while the page
      // is still handling the tap itself, so it can't have waited for anything.
      fromTap.push(navigator.userActivation.isActive && window.event !== undefined);
      const problem = failure;
      failure = null;
      if (problem) throw new SignInError(problem);
      localStorage.setItem(KEY, email);
      changed();
    },
    async signOut() {
      localStorage.removeItem(KEY);
      changed();
    },
    async token() {
      const email = read();
      if (email === null) throw new SignInError("expired");
      return email;
    },
  };
}
