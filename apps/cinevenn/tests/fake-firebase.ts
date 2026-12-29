// Takes the place of src/firebase.ts in the tests of the page, which have no emulators. Whoever signs in
// is whoever's address was typed, and the address is the token. It keeps the person where every tab of
// the browser sees it, as Firebase does.
import { type Person, type SignIn, SignInError, type SignInProblem } from "../src/signin";

const KEY = "cinevenn-test-person";
/** Before the address of someone who signed in with a link, and so has no name. */
const NAMELESS = "link:";

declare global {
  interface Window {
    /** What the tests can do to the sign-in. */
    signInTest: {
      /** The sign-in stops being valid, as when the account was signed out everywhere. */
      /** `told` is whether the page hears of it at once. It doesn't during `again`. */
      expire: (told?: boolean) => void;
      /** The next attempt to sign in or to send a link fails this way. */
      fail: (problem: SignInProblem) => void;
      /** For every attempt to sign in: whether it came straight from a tap, as phones ask for. */
      fromTap: boolean[];
      /** Every link that was sent: to whom, and where it leads back to. See `linkFor` in signin.test.ts. */
      sent: { email: string; back: string }[];
      /** Keeps back every answer from now on, until what this returns is called. */
      hold: () => () => void;
    };
  }
}

export async function createSignIn(): Promise<SignIn> {
  const listeners: (() => void)[] = [];
  const changed = () => listeners.forEach((listener) => listener());
  const read = () => localStorage.getItem(KEY)?.replace(NAMELESS, "") ?? null;
  let failure: SignInProblem | null = null;
  const fromTap: boolean[] = [];
  const sent: { email: string; back: string }[] = [];
  let held: Promise<void> | undefined;
  /** Fails when a test asked for that. */
  const failing = () => {
    const problem = failure;
    failure = null;
    if (problem) throw new SignInError(problem);
  };

  window.signInTest = {
    expire: (told = true) => {
      localStorage.removeItem(KEY);
      if (told) changed();
    },
    fail: (problem) => (failure = problem),
    fromTap,
    sent,
    hold: () => {
      let release = () => undefined as void;
      held = new Promise<void>((resolve) => (release = resolve));
      return release;
    },
  };
  addEventListener("storage", ({ key }) => key === KEY && changed());

  return {
    get person(): Person | null {
      const email = read();
      return email === null ? null : { uid: email, email, name: localStorage.getItem(KEY)?.startsWith(NAMELESS) ? "" : (email.split("@")[0] ?? "") };
    },
    onChange(listener) {
      listeners.push(listener);
      // Firebase tells everyone once who is there.
      void Promise.resolve().then(listener);
    },
    async signIn(email = "") {
      // Chrome counts a tap for seconds, and a phone doesn't. `window.event` is there only while the page
      // is still handling the tap itself, so it can't have waited for anything.
      fromTap.push(navigator.userActivation.isActive && window.event !== undefined);
      failing();
      localStorage.setItem(KEY, email);
      changed();
    },
    // tests/emulators/signin.test.ts covers the real one.
    async again() {
      const before = read();
      await held;
      return read() !== before;
    },
    async sendLink(email, back) {
      if (read() !== null) {
        localStorage.removeItem(KEY);
        changed();
      }
      await held;
      failing();
      sent.push({ email, back });
    },
    async openLink(email, link) {
      await held;
      failing();
      // The code of a made-up link is the address it was sent to.
      const code = new URL(link).searchParams.get("oobCode");
      if (code === "used") throw new SignInError("dead-link");
      if (code !== email) throw new SignInError("other-address");
      localStorage.setItem(KEY, NAMELESS + email);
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
