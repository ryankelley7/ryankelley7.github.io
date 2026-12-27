import { codeOf, type Matches, type Party } from "../api";
import { type Child, el, put, redraw } from "../dom";
import { inviteBox } from "../invite-link";
import { matchList, moviesIn } from "../matches";
import { fill, problem, wordsFor } from "../notices";
import { ABOUT_PARTIES, endOf, namesOf, startBox } from "../parties";
import { partyAddress } from "../route";
import type { Session, View } from "../session";

export function matchPage(session: Session): View {
  const { api, picked, saver } = session;
  const going = el("div");
  const who = el("div", { class: "stack" });
  const result = el("div");
  const found = matchList(session);

  // --- The parties ---

  let asked = 0;
  /** Shows those that the person is in. Without one there is nothing to say. */
  async function loadParties(): Promise<void> {
    const mine = (asked += 1);
    let shown: Child = null;
    try {
      const { parties } = await saver.read(() => api<{ parties: Party[] }>("GET", "/parties"));
      if (parties.length) shown = el("ul", { class: "people", "aria-label": "Your parties" }, ...parties.map(partyRow));
    } catch (error) {
      shown = problem(`Your parties can't be shown. ${wordsFor(error)}`, () => void loadParties());
    }
    if (mine === asked) redraw(going, shown);
  }

  function partyRow(party: Party): HTMLElement {
    const { id, others } = party;
    return el("li", {}, el("a", { href: partyAddress(id), id: `party-${id}` }, el("span", {}, others.length ? `Party with ${namesOf(others)}` : "Nobody else is here yet", el("span", { class: "small" }, `Ends ${endOf(party)}`))));
  }

  // --- Who is watching ---

  function drawFriends(): void {
    const { friends } = session.me;
    if (!friends.length) {
      put(
        who,
        el("h2", {}, "Compare with friends"),
        el("p", {}, "To find a match, you need a friend on CineVenn. Add one by their username on the ", el("a", { href: "#/friends" }, "Friends page"), ", or send your invite link to someone who isn't on CineVenn yet."),
        inviteBox(session).element,
      );
      put(result);
      return;
    }
    const boxes = friends.map(({ id, name }) => {
      const box = el("input", { type: "checkbox", id: `pick-${id}`, checked: picked.has(id) });
      box.addEventListener("change", () => {
        if (box.checked) picked.add(id);
        else picked.delete(id);
        void find();
      });
      return el("label", { class: "chip pick" }, box, el("span", {}, name));
    });
    redraw(who, el("h2", {}, "Compare with friends"), el("fieldset", { class: "who" }, el("legend", {}, "Who is watching with you?"), el("div", { class: "chips" }, ...boxes)));
  }

  // --- The matches ---

  async function find(): Promise<void> {
    if (!session.me.friends.length) return;
    if (!picked.size) return put(result, nobody());
    // Each answer goes into a part of its own, so a late one can't replace a newer one.
    const part = el("div", { class: "stack" });
    put(result, part);
    const ids = [...picked].join(",");
    await fill<Matches>(part, { load: () => matches(ids), show: (data) => put(part, ...found(data)), movies: moviesIn });
  }

  const nobody = () => el("p", { class: "empty-list" }, "Pick at least one friend to see what you all want to watch.");

  async function matches(ids: string): Promise<Matches> {
    try {
      return await saver.read(() => api<Matches>("GET", `/matches?${new URLSearchParams({ with: ids })}`));
    } catch (error) {
      // Somebody who was picked is no friend any more. That is news, and then the page looks for matches anew.
      if (codeOf(error) === "not-found") await session.refresh();
      throw error;
    }
  }

  drawFriends();
  const ready = find();
  void loadParties();
  // Somebody may have opened the invite link, or gone, since the page knew.
  session.refresh().catch(() => undefined);
  return {
    title: "Match",
    content: [
      el(
        "div",
        { class: "column page" },
        el("h1", { tabindex: -1 }, "Match"),
        el("section", { "aria-label": "Watch together" }, el("h2", {}, "Watch together"), going, el("p", {}, ABOUT_PARTIES), startBox(session)),
        el("section", { "aria-label": "Compare with friends" }, who, result),
      ),
    ],
    ready,
    update: () => {
      void find();
      void loadParties();
    },
    news: () => {
      drawFriends();
      void find();
    },
  };
}
