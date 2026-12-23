import { type Api, codeOf, type Invite, type Me } from "../api";
import { el, newId } from "../dom";
import { problem, wordsFor } from "../notices";

const LONGEST = 30;

interface Options {
  api: Api;
  /** The name on the Google account. */
  suggested: string;
  invite: { code: string; from: Invite } | null;
  joined: (me: Me) => void;
}

/** Asks someone new for the name that friends will see. */
export function joinPage({ api, suggested, invite, joined }: Options): HTMLElement {
  const name = el("input", { class: "field", id: newId("name"), autocomplete: "name", value: [...suggested.trim()].slice(0, LONGEST).join("") });
  const button = el("button", { type: "submit", class: "button button-main" }, "Join CineVenn");
  const errors = el("div");
  const form = el(
    "form",
    {
      onsubmit: (event) => {
        event.preventDefault();
        void join();
      },
    },
    el("label", { for: name.id }, "Your name"),
    name,
    errors,
    button,
  );

  async function join(): Promise<void> {
    button.disabled = true;
    try {
      joined(await api<Me>("POST", "/me", { name: name.value.trim(), ...(invite ? { invite: invite.code } : {}) }));
    } catch (error) {
      const words = codeOf(error) === "bad-name" ? `Your name needs 1 to ${LONGEST} characters.` : wordsFor(error);
      errors.replaceChildren(problem(words));
    } finally {
      button.disabled = false;
    }
  }

  return el("div", { class: "column page" }, el("h1", {}, invite ? `${invite.from.name} invited you` : "Welcome to CineVenn"), form);
}
