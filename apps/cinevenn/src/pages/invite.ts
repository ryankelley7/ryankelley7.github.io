import { codeOf, type Invite } from "../api";
import { busy, type Child, el, put } from "../dom";
import { inviteBox } from "../invite-link";
import { loading, problem, SEEN_IN_PARTY, wordsFor } from "../notices";
import { friendAddress, partyAddress } from "../route";
import type { Session, View } from "../session";

/** Asks someone who has joined whether to connect with the person whose link they opened, or to join the party that it is for. */
export function invitePage(session: Session, code: string): View {
  const path = `/invites/${encodeURIComponent(code)}`;
  const title = el("h1", { tabindex: -1 }, "Invite");
  const part = el("div", { class: "stack" }, loading());
  /** Whose link it is, once the page knows. */
  let from: Invite | null = null;
  const say = (heading: string, ...content: Child[]) => {
    title.textContent = heading;
    put(part, ...content);
  };

  async function load(): Promise<void> {
    put(part, loading());
    try {
      // Whether they are a friend can depend on a change that is still on its way.
      await show(await session.saver.read(() => session.api<Invite>("GET", path)));
    } catch (error) {
      if (codeOf(error) === "invite-invalid") say("This invite link no longer works", el("p", {}, "Ask your friend to send you a new one. The link of a party works only until the party is over."), el("div", { class: "buttons" }, el("a", { class: "button", href: "#/friends" }, "Your friends")));
      else put(part, problem(wordsFor(error), () => void load()));
    }
  }

  /**
   * Goes on to the friend's page as soon as they are one, unless the person has left this one. The link of a
   * party leads to that as soon as the person is in it.
   */
  function goOn(): void {
    if (!from || !part.isConnected) return;
    const { id, party } = from;
    if (party) {
      if (party.joined || session.hasEntered(party.id)) location.replace(partyAddress(party.id));
    } else if (session.isFriend(id)) location.replace(friendAddress(id));
  }

  async function show(invite: Invite): Promise<void> {
    const { id, name, relation } = invite;
    from = invite;
    if (invite.party && !invite.party.joined) session.isOutside(invite.party.id);
    // They can have been connected in another tab, or by the other person, who can also have ended that. But this
    // answer can be out of date too, when it comes late.
    if ((relation === "friend") !== session.isFriend(id)) await session.refresh();
    if (invite.party) joinIn(invite, invite.party);
    else if (session.isFriend(id)) goOn();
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

  /** Asks whether to join the party that the link is for. */
  function joinIn(invite: Invite, party: { id: string; joined: boolean }): void {
    if (party.joined) return goOn();
    const { name } = invite;
    // That is no news about the person, so nothing else would lead on.
    const enter = () => session.connect(code, invite, party.id).then(goOn);
    const join = el("button", { type: "button", class: "button button-main", onclick: () => void busy(join, enter) }, "Join the party");
    say(
      `Join ${name}'s party?`,
      el("p", {}, `${name} is looking for a movie to watch together. You all swipe, and as soon as everyone wants the same movie, all of you hear about it.`),
      el("p", {}, SEEN_IN_PARTY),
      el("div", { class: "buttons" }, join, el("a", { class: "button", href: "#/swipe" }, "Not now")),
    );
  }

  return { title: "Invite", content: [el("div", { class: "column page" }, title, part)], ready: load(), update: goOn, news: goOn };
}
