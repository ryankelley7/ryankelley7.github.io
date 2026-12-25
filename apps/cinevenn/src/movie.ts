// How a movie looks, on a card and in a list.

import type { Movie } from "./api";
import { type Child, el } from "./dom";
import { noPoster } from "./icons";
import { titleOf } from "./notices";

/** A movie's poster, or the drawing that stands in for it until it has loaded and when there is none. */
export function poster(movie: Movie, size: "card" | "row"): HTMLElement {
  const frame = el("div", { class: `poster poster-${size}` }, noPoster());
  if (movie.poster) {
    // The API gives the address of the size for a card. TMDB has the same picture for a list too.
    const address = size === "row" ? movie.poster.replace("/t/p/w500/", "/t/p/w154/") : movie.poster;
    const image = el("img", { alt: "", draggable: "false", decoding: "async", loading: size === "row" && "lazy", src: address });
    image.addEventListener("error", () => image.remove());
    frame.append(image);
  }
  return frame;
}

/** The rating, the year and up to three genres, as far as TMDB knows them. */
export function facts({ year, genres, rating }: Movie): HTMLElement {
  const score = rating.toFixed(1);
  const known = [year ? String(year) : "", genres.slice(0, 3).join(", ")].filter(Boolean).join(" · ");
  return el(
    "p",
    { class: "facts" },
    rating > 0 && el("span", { "aria-hidden": "true" }, `★ ${score}`),
    rating > 0 && el("span", { class: "visually-hidden" }, `Rated ${score} out of 10`),
    rating > 0 && known !== "" && " · ",
    known,
  );
}

interface Extras {
  /** Goes below the facts. */
  more?: Child;
  /** Goes below the poster and the text on a phone, and beside them on a computer. */
  across?: Child;
}

/** One movie in a list. */
export function movieRow(movie: Movie, { more, across }: Extras = {}): HTMLLIElement {
  return el("li", { class: "movie" }, poster(movie, "row"), el("div", { class: "movie-text" }, el("h3", { class: "movie-title" }, titleOf(movie)), facts(movie), more), across);
}

/** How many rows a long list starts with, and adds each time. */
export const STEP = 30;

/** A list that starts with some of its rows and shows more on request. */
export function longList<T>(items: T[], row: (item: T) => HTMLElement, name: string): HTMLElement[] {
  const list = el("ul", { class: "movies", "aria-label": name });
  const more = el("button", { type: "button", class: "button more-rows", onclick: () => add(true) });
  let shown = 0;
  function add(focus: boolean): void {
    const next = items.slice(shown, shown + STEP).map(row);
    shown += next.length;
    list.append(...next);
    const left = items.length - shown;
    more.textContent = `Show ${Math.min(left, STEP)} more`;
    if (left <= 0) more.remove();
    // The button moves down or goes, so whoever pressed it goes on at the first new row.
    if (focus && next[0]) {
      next[0].tabIndex = -1;
      next[0].focus();
    }
  }
  add(false);
  return items.length > shown ? [list, more] : [list];
}
