import { type Api, codeOf, type Invite, type Me } from "../api";
import { el, newId, put } from "../dom";
import { problem, wordsFor } from "../notices";

const LONGEST = 30;

interface Options {
  api: Api;
  /** The name on the Google account, or an empty string without one. */
  suggested: string;
  invite: { code: string; from: Invite } | null;
  joined: (me: Me) => void;
}

/** Asks someone new for the name that friends will see. */
export function joinPage({ api, suggested, invite, joined }: Options): HTMLElement {
  const name = el("input", { class: "field", id: newId("name"), autocomplete: "name", value: [...suggested.trim()].slice(0, LONGEST).join("") });
  const button = el("button", { type: "submit", class: "button button-main" }, "Join CineVenn");
  const errors = el("div");
  const refuse = (words: string) => {
    put(errors, problem(words));
    name.focus();
  };

  async function join(): Promise<void> {
    const typed = name.value.trim();
    if (!typed || [...typed].length > LONGEST) return refuse(`Your name needs 1 to ${LONGEST} characters.`);
    put(errors);
    button.disabled = true;
    try {
      const me = await api<Me>("POST", "/me", { name: typed, ...(invite ? { invite: invite.code } : {}) }).catch((error: unknown) => {
        // It worked the first time, and only the answer got lost.
        if (codeOf(error) === "already-joined") return api<Me>("GET", "/me");
        throw error;
      });
      joined(me);
    } catch (error) {
      const code = codeOf(error);
      if (code === "bad-name") refuse("This name can't be used. Try another one.");
      else put(errors, problem(code === "invite-invalid" ? "This invite link stopped working just now. Ask your friend for the new one." : wordsFor(error)));
    } finally {
      button.disabled = false;
    }
  }

  const from = invite?.from.name;
  return el(
    "div",
    { class: "column page" },
    el("h1", { tabindex: -1 }, from ? `${from} invited you` : "Welcome to CineVenn"),
    from
      ? el("p", {}, `Join, and you and ${from} are connected. You then see each other's Want and Seen lists, and can find movies that both of you want to watch. What you are not interested in stays private.`)
      : el("p", {}, "You don't need an invite. Choose your name, then invite your friends."),
    el(
      "form",
      {
        class: "join",
        onsubmit: (event) => {
          event.preventDefault();
          void join();
        },
      },
      el("label", { for: name.id }, "Your name"),
      name,
      el("p", { class: "small" }, "This is what your friends see."),
      errors,
      button,
    ),
  );
}
