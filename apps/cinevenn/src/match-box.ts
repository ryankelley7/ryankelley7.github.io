// Tells everyone in a party that they all want the same movie. It lies over the page without locking it,
// so that nobody who is in the middle of a swipe has to stop.

import type { Known, Movie } from "./api";
import { el, newId, put, redraw } from "./dom";
import { ICONS } from "./icons";
import { poster } from "./movie";
import { titleOf } from "./notices";
import { some } from "./parties";

interface MatchBox {
  element: HTMLElement;
  /** Shows these matches, next to any that are still showing. `others` are in the party with the person. */
  tell(movies: Movie[], others: Known[]): void;
  close(): void;
}

interface Options {
  /** The person wants to go on swiping, or to see all matches. */
  keep: () => void;
  all: () => void;
  /** Says it to somebody who can't see the page. */
  say: (words: string) => void;
}

export function matchBox({ keep, all, say }: Options): MatchBox {
  const element = el("div", { class: "match-spot" });
  let showing: Movie[] = [];
  function close(): void {
    showing = [];
    put(element);
  }
  return {
    element,
    tell(movies, others) {
      showing = [...movies, ...showing.filter(({ id }) => movies.every((movie) => movie.id !== id))];
      const [first] = showing;
      if (!first) return;
      const who = others.length === 1 ? `You and ${others[0]?.name} both` : "All of you";
      const intro = `${who} want to watch `;
      const titles = some(showing.map(titleOf));
      const heading = el("h2", { id: newId("match") }, ICONS.match(), "It's a match!");
      redraw(
        element,
        el(
          "dialog",
          { class: "match-box", open: true, "aria-labelledby": heading.id },
          poster(first, "row"),
          el("div", { class: "match-text" }, heading, el("p", {}, intro, el("strong", {}, titles), ".")),
          el("div", { class: "buttons" }, el("button", { type: "button", class: "button button-main", id: "keep", onclick: keep }, "Keep swiping"), el("button", { type: "button", class: "button", id: "all", onclick: all }, "See all matches")),
        ),
      );
      say(`It's a match! ${intro}${titles}.`);
    },
    close,
  };
}
