import { codeOf, type Invite, type Named } from "../api";
import { busy, el, put } from "../dom";
import { inviteBox } from "../invite-link";
import { loading, problem, wordsFor } from "../notices";
import { friendAddress } from "../route";
import type { Session, View } from "../session";

/** Asks someone who has joined whether to connect with the person whose link they opened. */
export function invitePage(session: Session, code: string): View {
  const path = `/invites/${encodeURIComponent(code)}`;
  const title = el("h1", { tabindex: -1 }, "Invite");
  const part = el("div", { class: "stack" }, loading());
  /** Whose link it is, once the page knows. */
  let from: Named | null = null;
  const say = (heading: string, ...content: HTMLElement[]) => {
    title.textContent = heading;
    put(part, ...content);
  };

  async function load(): Promise<void> {
    put(part, loading());
    try {
      // Whether they are a friend can depend on a change that is still on its way.
      await show(await session.saver.read(() => session.api<Invite>("GET", path)));
    } catch (error) {
      if (codeOf(error) === "invite-invalid") say("This invite link no longer works", el("p", {}, "Ask your friend to send you their link once more."), el("div", { class: "buttons" }, el("a", { class: "button", href: "#/friends" }, "Your friends")));
      else put(part, problem(wordsFor(error), () => void load()));
    }
  }

  /** Goes on to the friend's page as soon as they are one, unless the person has left this one. */
  function goOn(): void {
    if (from && session.isFriend(from.id) && part.isConnected) location.replace(friendAddress(from.id));
  }

  async function show(invite: Invite): Promise<void> {
    const { id, name, relation } = invite;
    from = invite;
    // They can have been connected in another tab, or by the other person, who can also have ended that. But this
    // answer can be out of date too, when it comes late.
    if ((relation === "friend") !== session.isFriend(id)) await session.refresh();
    if (session.isFriend(id)) goOn();
    else if (relation === "self") say("This is your own invite link", el("p", {}, "Send it to a friend. When they open it, you two are connected."), inviteBox(session).element);
    else {
      const connect = el("button", { type: "button", class: "button button-main", onclick: () => void busy(connect, () => session.connect(code, invite)) }, "Connect");
      say(
        `Connect with ${name}?`,
        el("p", {}, `You and ${name} will see each other's Want and Seen lists, and you can find movies that both of you want to watch. What you are not interested in stays private.`),
        el("div", { class: "buttons" }, connect, el("a", { class: "button", href: "#/swipe" }, "Not now")),
      );
    }
  }

  return { title: "Invite", content: [el("div", { class: "column page" }, title, part)], ready: load(), news: goOn };
}
