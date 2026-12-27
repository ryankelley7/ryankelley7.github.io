import { codeOf, type Friend, type Movie } from "../api";
import { confirmed } from "../dialog";
import { busy, el, put } from "../dom";
import { longList, movieRow } from "../movie";
import { fill } from "../notices";
import { startBox } from "../parties";
import type { Session, View } from "../session";

type List = "want" | "seen" | "bothSeen";

export function friendPage(session: Session, id: string): View {
  /** Their name, once the page knows it. */
  let called = session.me.friends.find((friend) => friend.id === id)?.name;
  const title = el("h1", { tabindex: -1 }, called ?? "Friend");
  const part = el("div", { class: "stack" });
  const page = el("div", { class: "column page" }, el("a", { href: "#/friends", class: "back" }, "All friends"), title, part);
  let list: List = "want";
  /** Whether the person has asked here to remove this friend. */
  let removing = false;

  function show(friend: Friend): void {
    const { name } = friend;
    called = name;
    title.textContent = name;
    document.title = `${name} – CineVenn`;
    const lists: [List, string, string, Movie[]][] = [
      ["want", "Want", `${name} has not marked a movie as Want to watch yet.`, friend.want],
      ["seen", "Seen", `${name} has not marked a movie as Seen yet.`, friend.seen],
      ["bothSeen", "Both seen", `There is no movie yet that both ${name} and you have marked as Seen.`, friend.bothSeen],
    ];
    const chips = lists.map(([kind, label, , movies]) =>
      el("button", { type: "button", class: "chip", "data-kind": kind, onclick: () => choose(kind) }, label, el("span", { class: "count" }, String(movies.length))),
    );
    const listed = el("div", { class: "stack" });
    function choose(kind: List): void {
      list = kind;
      for (const chip of chips) chip.setAttribute("aria-pressed", String(chip.dataset.kind === kind));
      const [, label, empty, movies] = lists.find(([other]) => other === kind) as (typeof lists)[number];
      put(listed, ...(movies.length ? longList(movies, (movie) => movieRow(movie), label) : [el("p", { class: "empty-list" }, empty)]));
    }
    choose(list);
    const button = el("button", { type: "button", class: "button", onclick: () => void remove() }, `Remove ${name}`);
    async function remove(): Promise<void> {
      const sure = await confirmed(page, { title: `Remove ${name}?`, words: "You two can no longer see each other's lists or find a match together, and are no longer in a party together. Whoever still has the other's invite link can connect you again. To prevent that, press Replace link on the Friends page.", action: `Remove ${name}` });
      if (!sure) return;
      removing = true;
      await busy(button, () => session.remove(friend));
    }
    put(part, startBox(session), el("div", { class: "chips", role: "group", "aria-label": `${name}'s lists` }, ...chips), listed, el("div", { class: "buttons end" }, button));
  }

  function gone(): void {
    put(part, el("p", {}, called ? `${called} is no longer one of your friends.` : "This is not one of your friends."));
  }

  const load = () =>
    fill<Friend | null>(part, {
      // What both have seen depends on the person's own marks too.
      load: () =>
        session.saver
          .read(() => session.api<Friend>("GET", `/friends/${encodeURIComponent(id)}`))
          .catch((error: unknown) => {
            if (codeOf(error) === "not-found") return null;
            throw error;
          }),
      show: (friend) => {
        if (friend) {
          // They can have been connected in another tab, or by the other person.
          session.befriend(friend);
          show(friend);
        } else {
          session.unfriend(id);
          gone();
        }
      },
      movies: (friend) => (friend ? [...friend.want, ...friend.seen] : []),
    });
  return {
    title: called ?? "Friend",
    content: [page],
    ready: load(),
    update: () => void load(),
    news: () => {
      if (session.isFriend(id)) return;
      if (removing) location.replace("#/friends");
      else gone();
    },
  };
}
