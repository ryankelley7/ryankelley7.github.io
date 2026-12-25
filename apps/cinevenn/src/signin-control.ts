// The two ways to sign in: the button that opens Google's window, or on the emulators the form that
// stands in for it, and below that the form that sends a link by email.

import { busy, el, newId, put } from "./dom";
import { returnAddress } from "./email-link";
import { problem } from "./notices";
import { rememberSentTo } from "./remembered";
import { SignInError, type SignIn, type SignInProblem } from "./signin";

type Words = Partial<Record<SignInProblem, string>> & { failed: string };

// Google refuses to sign people in inside some apps, such as chat apps. A link by email works there too.
const GOOGLE: Words = {
  offline: "Google could not be reached. Check your connection, then try again.",
  blocked: "Your browser blocked Google's window. Allow pop-ups for this page, then try again, or get a link by email below. If this page is open inside another app, the link works there too.",
  closed: "Google's window closed before you were signed in. If Google doesn't let you in, because this page is open inside another app, get a link by email below.",
  "use-link": "This address signs in with a link by email. Type it below to get one.",
  expired: "Signing in didn't work. Try again.",
  failed: "Signing in didn't work. Try again in a few minutes, or get a link by email below.",
};
export const NOT_AN_ADDRESS = "This isn't a whole email address. Check it, then try again.";
const EMAIL: Words = {
  address: NOT_AN_ADDRESS,
  offline: "The email could not be sent. Check your connection, then try again.",
  limit: "No more sign-in emails can be sent right now. Continue with Google instead, or try again tomorrow.",
  off: "Links by email don't work right now. Continue with Google instead.",
  failed: "The email could not be sent. Continue with Google instead, or try again in a few minutes.",
};
const wordsFrom = (words: Words, error: unknown) => (error instanceof SignInError && words[error.problem]) || words.failed;

/** After this long the control says that it is still loading. */
const SLOW = 3_000;

/** A field for an email address. Its form checks that itself, to say what is wrong in the page's own words. */
export const emailField = (id: string, value: string) =>
  el("input", { type: "email", class: "field", id, required: true, autocomplete: "email", autocapitalize: "none", spellcheck: "false", placeholder: "you@example.com", value });

interface Options {
  /** Firebase. Until it has loaded nothing can be pressed, because Google's window has to open straight from the tap. */
  loaded: Promise<SignIn>;
  /** What the field for the link starts with. */
  email: string;
  /** Why the last link didn't work, or an empty string. */
  trouble: string;
  signedIn: () => void;
  /** Loads the whole page again, for when Firebase could not be loaded. */
  reload: () => void;
}

export function signInControl({ loaded, email, trouble, signedIn, reload }: Options): HTMLElement {
  const button = el("button", { type: __EMULATORS__ ? "submit" : "button", class: "button button-main", disabled: true }, __EMULATORS__ ? "Sign in" : "Continue with Google");
  const send = el("button", { type: "submit", class: "button", disabled: true }, "Email me a link");
  const waiting = el("p", { class: "small", role: "status" });
  /** Above both ways, because it is about how the person came here. */
  const before = el("div", {}, trouble && problem(trouble));
  const message = el("div");
  let signIn: SignIn | null = null;

  const slow = setTimeout(() => (waiting.textContent = "Still loading…"), SLOW);
  loaded
    .then(
      (ready) => {
        signIn = ready;
        button.disabled = false;
        send.disabled = false;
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
    put(linkMessage);
    button.disabled = true;
    try {
      await signIn.signIn(email);
      signedIn();
    } catch (error) {
      put(message, problem(wordsFrom(GOOGLE, error)));
    } finally {
      button.disabled = false;
    }
  }

  // --- The link by email ---

  const field = emailField(newId("email"), email);
  const linkMessage = el("div");
  /** Says that the link is on its way. It is there from the start, so that a screen reader follows it. */
  const sent = el("p", { class: "sent", role: "status" });

  async function sendLink(): Promise<void> {
    if (!signIn) return;
    put(message);
    put(linkMessage);
    sent.textContent = "";
    const refuse = (words: string) => {
      put(linkMessage, problem(words));
      field.focus();
      linkMessage.scrollIntoView({ block: "nearest" });
    };
    if (!field.validity.valid) return refuse(NOT_AN_ADDRESS);
    const to = field.value.trim();
    try {
      await signIn.sendLink(to, returnAddress(location.href));
    } catch (error) {
      return refuse(wordsFrom(EMAIL, error));
    }
    // Someone who has signed in with Google meanwhile needs it no more.
    if (signIn.person) return;
    rememberSentTo(to);
    put(before);
    sent.textContent = `We sent a sign-in link to ${to}. Open it to go on. If it doesn't come in a few minutes, look in your spam folder.`;
    sent.scrollIntoView({ block: "nearest" });
  }

  const linkForm = el(
    "form",
    {
      class: "link-form",
      novalidate: true,
      onsubmit: (event) => {
        event.preventDefault();
        void busy(send, sendLink);
      },
    },
    el("label", { for: field.id }, "Or get a sign-in link by email"),
    field,
    send,
  );
  const link = [linkForm, linkMessage, sent];

  if (__EMULATORS__) {
    const account = el("input", { type: "email", class: "field", id: "test-email", required: true, autocomplete: "off" });
    const form = el(
      "form",
      {
        class: "sign-in-form",
        onsubmit: (event) => {
          event.preventDefault();
          void attempt(account.value.trim());
        },
      },
      el("label", { for: account.id }, "Test account email"),
      account,
      button,
    );
    return el("div", { class: "sign-in" }, before, form, waiting, message, ...link);
  }
  button.addEventListener("click", () => void attempt());
  return el("div", { class: "sign-in" }, before, button, waiting, message, ...link);
}
