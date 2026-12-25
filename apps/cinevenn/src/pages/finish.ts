// Finishes signing in with a link that was opened in another browser than the one that asked for it.

import { busy, el, newId, put } from "../dom";
import { problem } from "../notices";
import { SignInError, type SignInProblem } from "../signin";
import { emailField, NOT_AN_ADDRESS } from "../signin-control";

export const DEAD_LINK = "This sign-in link no longer works. It has expired, was used already, is incomplete or isn't the newest one. Get a new one below, or continue with Google.";

/** Says why a link that can be tried again didn't sign this person in. */
export function wordsForLink(error: unknown, email: string): string {
  const words: Partial<Record<SignInProblem, string>> = {
    "other-address": `This link wasn't sent to ${email}. Type the address that got the email with the link.`,
    offline: "Signing in didn't work. Check your connection, then try again.",
    limit: "Signing in was tried too many times. Wait a few minutes, then try again.",
    off: "Links by email don't work right now. Sign in another way instead.",
  };
  return (error instanceof SignInError && words[error.problem]) || "Signing in didn't work. Try again in a few minutes.";
}

interface Options {
  /** What the field starts with. */
  email: string;
  /** Why the link didn't work with that address. */
  trouble: string;
  /** Signs in, and resolves with what went wrong, or with an empty string. */
  finish: (email: string) => Promise<string>;
  /** Goes on without the link. */
  otherWay: () => void;
}

export function finishPage({ email, trouble, finish, otherWay }: Options): HTMLElement {
  const field = emailField(newId("email"), email);
  const errors = el("div", {}, trouble && problem(trouble));
  const button = el("button", { type: "submit", class: "button button-main" }, "Finish signing in");
  async function submit(): Promise<void> {
    put(errors);
    const typed = field.value.trim();
    const words = field.validity.valid ? await finish(typed) : NOT_AN_ADDRESS;
    if (!words) return;
    put(errors, problem(words));
    field.focus();
  }
  return el(
    "div",
    { class: "column page" },
    el("h1", { tabindex: -1 }, "Almost signed in"),
    el("p", {}, `Type the email address that got the sign-in link.${trouble ? "" : " CineVenn asks because the link was opened in another browser than the one that asked for it."}`),
    el(
      "form",
      {
        class: "finish",
        novalidate: true,
        onsubmit: (event) => {
          event.preventDefault();
          void busy(button, submit);
        },
      },
      el("label", { for: field.id }, "Email address"),
      field,
      errors,
      el("div", { class: "buttons" }, button, el("button", { type: "button", class: "button", onclick: otherWay }, "Sign in another way")),
    ),
  );
}
