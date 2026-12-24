import { codeOf, type Invite, type Named } from "../api";
import { el, put } from "../dom";
import { inviteBox } from "../invite-link";
import { loading, problem, wordsFor } from "../notices";
import { friendAddress } from "../route";
import type { Session, View } from "../session";

/** Asks someone who has joined whether to connect with the person whose link they opened. */
export function invitePage(session: Session, code: string): View {
  const path = `/invites/${encodeURIComponent(code)}`;
  const title = el("h1", { tabindex: -1 }, "Invite");
  const part = el("div", { class: "stack" }, loading());
  /** Unless the person has gone to another page meanwhile. */
  const goTo = (id: string) => part.isConnected && location.replace(friendAddress(id));
  const say = (heading: string, ...content: HTMLElement[]) => {
    title.textContent = heading;
    put(part, ...content);
  };
  const failed = (error: unknown, again: () => void) => {
    if (codeOf(error) === "invite-invalid") say("This invite link no longer works", el("p", {}, "Ask your friend to send you their link once more."), el("div", { class: "buttons" }, el("a", { class: "button", href: "#/friends" }, "Your friends")));
    else put(part, problem(wordsFor(error), again));
  };

  async function load(): Promise<void> {
    put(part, loading());
    try {
      show(await session.api<Invite>("GET", path));
    } catch (error) {
      failed(error, () => void load());
    }
  }

  function show({ id, name, relation }: Invite): void {
    if (relation === "friend") {
      // They can have been connected in another tab, or by the other person.
      if (!session.me.friends.some((friend) => friend.id === id)) session.befriend({ id, name });
      goTo(id);
    } else if (relation === "self") say("This is your own invite link", el("p", {}, "Send it to a friend. When they open it, you two are connected."), inviteBox(session).element);
    else {
      const connect = el("button", { type: "button", class: "button button-main", onclick: () => void accept(connect) }, "Connect");
      say(
        `Connect with ${name}?`,
        el("p", {}, `You and ${name} will see each other's Want and Seen lists, and you can find movies that both of you want to watch. What you are not interested in stays private.`),
        el("div", { class: "buttons" }, connect, el("a", { class: "button", href: "#/swipe" }, "Not now")),
      );
    }
  }

  async function accept(button: HTMLButtonElement): Promise<void> {
    button.disabled = true;
    try {
      const friend = await session.api<Named>("POST", `${path}/accept`);
      session.befriend(friend);
      goTo(friend.id);
    } catch (error) {
      failed(error, () => void load());
    }
  }

  return { title: "Invite", content: [el("div", { class: "column page" }, title, part)], ready: load() };
}
