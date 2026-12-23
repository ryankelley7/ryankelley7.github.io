// The button that opens Google's window, or on the emulators the form that stands in for it.

import { el, put } from "./dom";
import { problem } from "./notices";
import { SignInError, type SignIn, type SignInProblem } from "./signin";

const PROBLEMS: Record<SignInProblem, string> = {
  offline: "Google could not be reached. Check your connection, then try again.",
  blocked: "Your browser blocked Google's window. Allow pop-ups for this page, then try again. If this page is open inside another app, open it in Safari or Chrome.",
  closed: "Google's window closed before you were signed in. If this page is open inside another app, open it in Safari or Chrome.",
  expired: "Signing in didn't work. Try again.",
  failed: "Signing in didn't work. Try again in a few minutes.",
};

/** After this long the control says that it is still loading. */
const SLOW = 3_000;

interface Options {
  /** Firebase. Until it has loaded the button can't be used, because Google's window has to open straight from the tap. */
  loaded: Promise<SignIn>;
  signedIn: () => void;
  /** Loads the whole page again, for when Firebase could not be loaded. */
  reload: () => void;
}

export function signInControl({ loaded, signedIn, reload }: Options): HTMLElement {
  const button = el("button", { type: __EMULATORS__ ? "submit" : "button", class: "button button-main", disabled: true }, __EMULATORS__ ? "Sign in" : "Continue with Google");
  const waiting = el("p", { class: "small", role: "status" });
  const message = el("div");
  let signIn: SignIn | null = null;

  const slow = setTimeout(() => (waiting.textContent = "Still loading…"), SLOW);
  loaded
    .then(
      (ready) => {
        signIn = ready;
        button.disabled = false;
      },
      () => put(message, problem("Signing in could not be loaded. Check your connection, then reload the page.", reload, "Reload")),
    )
    .finally(() => {
      clearTimeout(slow);
      waiting.textContent = "";
    });

  async function attempt(email?: string): Promise<void> {
    if (!signIn) return;
    put(message);
    button.disabled = true;
    try {
      await signIn.signIn(email);
      signedIn();
    } catch (error) {
      put(message, problem(PROBLEMS[error instanceof SignInError ? error.problem : "failed"]));
    } finally {
      button.disabled = false;
    }
  }

  if (__EMULATORS__) {
    const email = el("input", { type: "email", class: "field", id: "test-email", required: true, autocomplete: "off" });
    const form = el(
      "form",
      {
        class: "sign-in-form",
        onsubmit: (event) => {
          event.preventDefault();
          void attempt(email.value.trim());
        },
      },
      el("label", { for: email.id }, "Test account email"),
      email,
      button,
    );
    return el("div", { class: "sign-in" }, form, waiting, message);
  }
  button.addEventListener("click", () => void attempt());
  return el("div", { class: "sign-in" }, button, waiting, message);
}
