import { confirmed } from "../dialog";
import { busy, el, put, redraw } from "../dom";
import { inviteBox } from "../invite-link";
import { outOfDate } from "../notices";
import { friendAddress } from "../route";
import type { Session, View } from "../session";

export function friendsPage(session: Session): View {
  const box = inviteBox(session);
  const list = el("div", { class: "stack" });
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
    box.hush();
    await busy(replace, () => session.replaceLink());
  }

  /** Says that the list may be out of date, for as long as it may be. */
  let stale: HTMLElement | null = null;
  function show(): void {
    box.update();
    const { friends } = session.me;
    redraw(
      list,
      stale,
      friends.length
        ? el("ul", { class: "people" }, ...friends.map(({ id, name }) => el("li", {}, el("a", { href: friendAddress(id), id: `friend-${id}` }, name))))
        : el("p", { class: "empty-list" }, "No friends yet. Send someone your invite link."),
    );
  }

  const signOut = el("button", { type: "button", class: "button", onclick: () => void busy(signOut, leave) }, "Sign out");
  const stays = el("div");
  async function leave(): Promise<void> {
    put(stays);
    if (await session.signOut()) return;
    put(stays, el("p", { class: "notice notice-warning", role: "status" }, "You are still signed in, because a change could not be saved. Sign out again to go without it."));
  }

  put(
    page,
    el("h1", { tabindex: -1 }, "Friends"),
    list,
    el("section", { "aria-label": "Invite a friend" }, el("h2", {}, "Invite a friend"), el("p", {}, "Whoever opens your link can join CineVenn, and you two are connected. You then see each other's Want and Seen lists."), box.element),
    el("section", { "aria-label": "Your account" }, el("h2", {}, "Your account"), el("p", {}, `Your friends see you as ${session.me.name}.`), el("p", { class: "small" }, `Signed in as ${session.email}`), el("div", { class: "buttons" }, signOut), stays),
  );

  /** Somebody may have opened the link since the page knew. */
  async function refresh(): Promise<void> {
    stale = null;
    show();
    try {
      await session.refresh();
    } catch (error) {
      stale = outOfDate(error, () => void refresh());
      show();
    }
  }
  void refresh();
  return { title: "Friends", content: [page], update: () => put(stays), news: show };
}
