import type { Mark } from "../api";
import { el, put } from "../dom";
import { loading, problem, wordsFor } from "../notices";
import type { Session, View } from "../session";

const MARKS: [Mark, string][] = [
  ["no", "Not interested"],
  ["seen", "Seen"],
  ["want", "Want to watch"],
];

export function swipePage({ deck }: Session): View {
  const stage = el("div", { class: "stage" });
  const buttons = el(
    "div",
    { class: "actions" },
    ...MARKS.map(([mark, name]) => el("button", { type: "button", class: "button", onclick: () => deck.mark(mark) }, name)),
  );

  function show(): void {
    const { card } = deck;
    if (card) put(stage, el("article", { class: "card" }, el("h2", {}, card.title), el("p", {}, card.overview)));
    else if (deck.error) put(stage, problem(wordsFor(deck.error), () => void deck.fill()));
    else put(stage, deck.over ? el("p", {}, "That's every movie.") : loading());
  }

  deck.onChange = show;
  show();
  return {
    title: "Swipe",
    content: [el("div", { class: "column page" }, el("h1", { tabindex: -1 }, "Swipe"), stage, buttons)],
    ready: deck.fill(),
    leave: () => (deck.onChange = () => undefined),
  };
}
