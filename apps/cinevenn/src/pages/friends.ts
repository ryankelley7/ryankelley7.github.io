import { confirmed } from "../dialog";
import { el, put } from "../dom";
import { inviteBox } from "../invite-link";
import { problem, wordsFor } from "../notices";
import { friendAddress } from "../route";
import type { Session, View } from "../session";

export function friendsPage(session: Session): View {
  const box = inviteBox(session);
  const list = el("div", { class: "stack" });
  const errors = el("div");
  const page = el("div", { class: "column page" });

  const replace = el("button", { type: "button", class: "button", onclick: () => void newLink() }, "Replace link");
  box.buttons.append(replace);

  async function newLink(): Promise<void> {
    const sure = await confirmed(page, {
      title: "Replace your invite link?",
      words: "The old link stops working, also for friends who haven't opened it yet. You keep the friends you have.",
      action: "Replace link",
    });
    if (!sure) return;
    const old = session.me.invite;
    const tell = () => {
      if (session.me.invite === old) return;
      put(errors);
      box.update();
      box.say("This is your new link. The old one no longer works.");
    };
    put(errors);
    replace.disabled = true;
    try {
      const { invite } = await session.api<{ invite: string }>("POST", "/me/invite");
      session.relink(invite);
      tell();
    } catch (error) {
      put(errors, problem(`Your link could not be replaced. ${wordsFor(error)}`));
      // It was replaced all the same when only the answer got lost.
      session.refresh().then(tell, () => undefined);
    }
    replace.disabled = false;
  }

  function show(): void {
    box.update();
    const { friends } = session.me;
    put(
      list,
      friends.length
        ? el("ul", { class: "people" }, ...friends.map(({ id, name }) => el("li", {}, el("a", { href: friendAddress(id) }, name))))
        : el("p", { class: "empty-list" }, "No friends yet. Send someone your invite link."),
    );
  }

  const signOut = el("button", { type: "button", class: "button", onclick: () => void leave() }, "Sign out");
  const stays = el("div");
  async function leave(): Promise<void> {
    signOut.disabled = true;
    put(stays);
    if (await session.signOut()) return;
    signOut.disabled = false;
    signOut.focus({ preventScroll: true });
    put(stays, el("p", { class: "notice notice-warning", role: "status" }, "You are still signed in, because a mark could not be saved. Sign out again to go without it."));
  }

  put(
    page,
    el("h1", { tabindex: -1 }, "Friends"),
    list,
    el("section", { "aria-label": "Invite a friend" }, el("h2", {}, "Invite a friend"), el("p", {}, "Whoever opens your link can join CineVenn, and you two are connected. You then see each other's Want and Seen lists."), box.element, errors),
    el("section", { "aria-label": "Your account" }, el("h2", {}, "Your account"), el("p", {}, `Your friends see you as ${session.me.name}.`), el("p", { class: "small" }, `Signed in as ${session.email}`), el("div", { class: "buttons" }, signOut), stays),
  );

  /** Somebody may have opened the link since the page knew. */
  async function refresh(): Promise<void> {
    try {
      await session.refresh();
      show();
    } catch (error) {
      if (list.isConnected) list.append(problem(`This list may be out of date. ${wordsFor(error)}`, () => { show(); void refresh(); }));
    }
  }
  show();
  void refresh();
  return { title: "Friends", content: [page], update: () => put(stays) };
}
