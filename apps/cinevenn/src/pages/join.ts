import { type Api, codeOf, type Invite, type Me } from "../api";
import { el, newId, put } from "../dom";
import { problem, SEEN_IN_PARTY, wordsFor } from "../notices";
import { another, asUsername, usernameField, usernameFrom } from "../username";

const LONGEST = 30;
/** How many usernames the page tries by itself when the one that it filled in is taken. */
const TRIES = 5;

interface Options {
  api: Api;
  /** The name on the Google account, or an empty string without one. */
  suggested: string;
  invite: { code: string; from: Invite } | null;
  /** They opened an invite link that no longer works. */
  dead: boolean;
  /** They have an account now. `by` says what came of the invite. */
  joined: (me: Me, by: Used) => void;
}

/** What came of an invite: it was used, it was dropped because it didn't work, or they joined before this and nobody knows. */
export type Used = "used" | "dropped" | "unsure";

/** Asks someone new for the name that friends will see, and for the one that friends find them by. */
export function joinPage({ api, suggested, invite, dead, joined }: Options): HTMLElement {
  const name = el("input", { class: "field", id: newId("name"), autocomplete: "name", value: [...suggested.trim()].slice(0, LONGEST).join("") });
  const username = usernameField(usernameFrom(name.value));
  /** The person typed one themselves, which the page leaves alone. */
  let typed = false;
  name.addEventListener("input", () => {
    if (!typed) username.value = usernameFrom(name.value);
  });
  username.addEventListener("input", () => (typed = username.value !== ""));
  const button = el("button", { type: "submit", class: "button button-main" }, "Join CineVenn");
  const errors = el("div");
  let by: Used = "used";
  const refuse = (field: HTMLInputElement, words: string) => {
    put(errors, problem(words));
    field.focus();
  };

  /** Joins with this username, or with one like it when the person didn't choose it. */
  async function send(called: string): Promise<Me> {
    for (let left = TRIES; ; left -= 1) {
      const chosen = asUsername(username.value);
      try {
        return await api<Me>("POST", "/me", { name: called, username: chosen, ...(invite ? { invite: invite.code } : {}) });
      } catch (error) {
        const code = codeOf(error);
        if (code === "username-taken" && !typed && left > 0) {
          username.value = another(called);
          continue;
        }
        // It worked the first time, and only the answer got lost.
        if (code !== "already-joined") throw error;
        // Or they joined in another tab, perhaps with another invite.
        if (by === "used") by = "unsure";
        return api<Me>("GET", "/me");
      }
    }
  }

  async function join(): Promise<void> {
    const called = name.value.trim();
    if (!called || [...called].length > LONGEST) return refuse(name, `Your name needs 1 to ${LONGEST} characters.`);
    // A name in other letters makes none.
    if (!typed && !username.value) username.value = another(called);
    put(errors);
    button.disabled = true;
    try {
      joined(await send(called), by);
    } catch (error) {
      const code = codeOf(error);
      if (code === "bad-name") refuse(name, "This name can't be used. Try another one.");
      else if (code === "username-taken" || code === "bad-username") refuse(username, wordsFor(error));
      else if (invite && (code === "invite-invalid" || code === "party-full")) {
        // Joining works all the same.
        invite = null;
        by = "dropped";
        put(errors, problem(code === "party-full" ? "This party is full. You can join CineVenn without it, and add your friend later." : "This invite link stopped working just now. You can join without it, and add your friend later."));
      } else put(errors, problem(wordsFor(error)));
    } finally {
      button.disabled = false;
    }
  }

  const from = invite?.from.name;
  return el(
    "div",
    { class: "column page" },
    el("h1", { tabindex: -1 }, from ? `${from} invited you` : "Welcome to CineVenn"),
    dead && el("p", { class: "notice notice-warning" }, "This invite link no longer works. You can join without it, and add your friend later."),
    from
      ? el("p", {}, invite?.from.party ? `Join, and you are in ${from}'s party, where you swipe together to find a movie. ${SEEN_IN_PARTY}` : `Join, and you and ${from} are connected. You then see each other's Want and Seen lists, and can find movies that both of you want to watch. What you are not interested in stays private.`)
      : el("p", {}, "Choose your name, and start swiping. You can use CineVenn on your own, and add friends whenever you like."),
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
      el("p", { class: "small" }, "This is the name that your friends see, and everyone in a party with you."),
      el("label", { for: username.id }, "Your username"),
      username,
      el("p", { class: "small" }, "Friends add you with it. You can change it later."),
      errors,
      button,
    ),
  );
}
