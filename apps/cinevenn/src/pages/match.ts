import { codeOf, type Matches, type Movie, type Named, type Places } from "../api";
import { type Child, el, put } from "../dom";
import { inviteBox } from "../invite-link";
import { longList, movieRow } from "../movie";
import { fill } from "../notices";
import type { Session, View } from "../session";

/** How many matches are looked up at the same time for where to watch them. */
const AT_ONCE = 4;
const together = new Intl.ListFormat("en");

export function matchPage(session: Session): View {
  const { api, picked, saver } = session;
  const who = el("div", { class: "stack" });
  const result = el("div");

  function drawFriends(): void {
    const { friends } = session.me;
    if (!friends.length) {
      put(who, el("p", {}, "To find a match, you need a friend on CineVenn. Send someone your invite link. Once they open it and sign in, you are connected."), inviteBox(session).element);
      put(result);
      return;
    }
    const at = document.activeElement?.id;
    const boxes = friends.map(({ id, name }) => {
      const box = el("input", { type: "checkbox", id: `pick-${id}`, checked: picked.has(id) });
      box.addEventListener("change", () => {
        if (box.checked) picked.add(id);
        else picked.delete(id);
        void find();
      });
      return el("label", { class: "chip pick" }, box, el("span", {}, name));
    });
    put(who, el("fieldset", { class: "who" }, el("legend", {}, "Who is watching with you?"), el("div", { class: "chips" }, ...boxes)));
    if (at) document.getElementById(at)?.focus({ preventScroll: true });
  }

  // --- The matches ---

  async function find(): Promise<void> {
    if (!session.me.friends.length) return;
    if (!picked.size) return put(result, nobody());
    // Each answer goes into a part of its own, so a late one can't replace a newer one.
    const part = el("div", { class: "stack" });
    put(result, part);
    await fill<Matches | null>(part, {
      load: () => matches([...picked]),
      show: (data) => put(part, ...(data ? found(data) : [nobody()])),
      movies: (data) => (data ? [...data.matches, ...data.almost.map(({ movie }) => movie)] : []),
    });
  }

  const nobody = () => el("p", { class: "empty-list" }, "Pick at least one friend to see what you all want to watch.");

  /** Null when nobody is left to match with. */
  async function matches(ids: string[]): Promise<Matches | null> {
    if (!ids.length) return null;
    try {
      return await saver.read(() => api<Matches>("GET", `/matches?${new URLSearchParams({ with: ids.join(",") })}`));
    } catch (error) {
      if (codeOf(error) !== "not-found") throw error;
      // Somebody who was picked is no friend any more.
      await session.refresh();
      drawFriends();
      const left = ids.filter((id) => picked.has(id));
      if (left.length === ids.length) throw error;
      return matches(left);
    }
  }

  function found({ matches, almost }: Matches): Child[] {
    const swipe = el("a", { href: "#/swipe" }, "Swipe");
    const none = almost.length
      ? el("p", {}, "There is no movie yet that all of you want to watch. The ones below come close.")
      : el("p", {}, "There is no match yet. Mark more movies on ", swipe, ", and ask your friends to do the same.");
    return [
      part("Matches", matches.length, "All of you want to watch these, and nobody has seen them.", matches.length ? longList(matches, matchRow, "Matches") : [none]),
      part(
        "Almost",
        almost.length,
        "Somebody wants to watch these, and not all of you have marked them yet.",
        almost.length ? longList(almost, ({ movie, wantedBy }) => movieRow(movie, { more: el("p", { class: "wanted-by" }, wanting(wantedBy)) }), "Almost") : [el("p", {}, "No other movie comes close yet.")],
      ),
      el("p", { class: "small" }, "Where to watch is for the United States and comes from ", el("a", { href: "https://www.justwatch.com/us", target: "_blank", rel: "noopener" }, "JustWatch"), " through TMDB."),
    ];
  }

  function part(name: string, count: number, about: string, content: Child[]): HTMLElement {
    return el("section", { "aria-label": name }, el("h2", {}, name, " ", count > 0 && el("span", { class: "count" }, String(count))), count > 0 && el("p", { class: "small" }, about), ...content);
  }

  const wanting = (people: Named[]) => `Wanted by ${together.format(people.map(({ id, name }) => (id === session.me.id ? "you" : name)))}`;

  function matchRow(movie: Movie): HTMLElement {
    const places = el("div", { class: "places" }, el("p", {}, "Looking up where to watch it…"));
    void lookUp(movie, places);
    return movieRow(movie, { more: places });
  }

  // --- Where to watch ---

  const known = new Map<number, Places>();
  const waiting: (() => void)[] = [];
  let busy = 0;

  /** Says where to watch a movie, a few movies at a time so that the first ones are there soon. */
  async function lookUp(movie: Movie, places: HTMLElement): Promise<void> {
    if (busy < AT_ONCE) busy += 1;
    else await new Promise<void>((resolve) => waiting.push(resolve));
    // The row joins the page right after this has begun.
    await Promise.resolve();
    try {
      // The person may have picked other friends by now, or gone to another page.
      if (!places.isConnected) return;
      const answer = known.get(movie.id) ?? (await api<Places>("GET", `/movies/${movie.id}/where`));
      known.set(movie.id, answer);
      put(places, ...placesOf(answer, movie));
    } catch {
      put(places, el("p", {}, "Where to watch it is unavailable right now."));
    } finally {
      const next = waiting.shift();
      if (next) next();
      else busy -= 1;
    }
  }

  function placesOf({ stream, rent, link }: Places, { title }: Movie): Child[] {
    if (!stream.length && !rent.length) return [el("p", {}, "This movie isn't on a streaming service in the US right now.")];
    return [
      stream.length > 0 && el("p", {}, el("strong", {}, "Stream: "), stream.join(", ")),
      rent.length > 0 && el("p", {}, el("strong", {}, "Rent or buy: "), rent.join(", ")),
      link !== null && el("a", { href: link, target: "_blank", rel: "noopener" }, "Where to watch it, on TMDB", el("span", { class: "visually-hidden" }, `: ${title}`)),
    ];
  }

  drawFriends();
  const ready = find();
  // Somebody may have opened the invite link, or gone, since the page knew.
  const before = JSON.stringify(session.me.friends);
  session.refresh().then(
    ({ friends }) => {
      if (JSON.stringify(friends) === before || !who.isConnected) return;
      drawFriends();
      void find();
    },
    () => undefined,
  );
  return { title: "Match", content: [el("div", { class: "column page" }, el("h1", { tabindex: -1 }, "Match"), who, result)], ready, update: () => void find() };
}
