// The movies that a group of people wants to watch, and where to watch them. The Match page and the page
// of a party show them.

import type { Matches, Movie, Named, Places } from "./api";
import { type Child, el, put } from "./dom";
import { longList, movieRow } from "./movie";
import { listed } from "./parties";
import type { Session } from "./session";

/** How many matches are looked up at the same time for where to watch them. */
const AT_ONCE = 4;

/** Returns what draws them. It looks up where to watch a movie only once, however often that is. */
export function matchList({ api, me }: Session): (found: Matches) => Child[] {
  function draw({ matches, almost }: Matches): Child[] {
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
    return el("section", { "aria-label": name, class: name === "Matches" && "tickets" }, el("h2", {}, name, " ", count > 0 && el("span", { class: "count" }, String(count))), count > 0 && el("p", { class: "small" }, about), ...content);
  }

  const wanting = (people: Named[]) => `Wanted by ${listed(people.map(({ id, name }) => (id === me.id ? "you" : name)))}`;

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

  return draw;
}

/** The movies in it, to see whether their details are there. */
export const moviesIn = ({ matches, almost }: Matches): Movie[] => [...matches, ...almost.map(({ movie }) => movie)];
