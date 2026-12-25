// Shows someone new how to swipe, on top of the card's poster.

import { el } from "./dom";
import { hand } from "./icons";
import { MARK_NAMES } from "./notices";

/** `done` is called when the person says that they know. */
export function swipeGuide(done: () => void): HTMLElement {
  const arrow = (sign: string) => el("span", { "aria-hidden": "true" }, sign);
  return el(
    "div",
    { class: "guide", role: "note", "aria-label": "How to swipe" },
    el("p", { class: "guide-way guide-seen" }, arrow("↑"), el("span", { class: "visually-hidden" }, "Up: "), MARK_NAMES.seen),
    hand(),
    el("p", { class: "guide-way guide-no" }, arrow("←"), el("span", { class: "visually-hidden" }, "Left: "), MARK_NAMES.no),
    el("p", { class: "guide-way guide-want" }, el("span", { class: "visually-hidden" }, "Right: "), MARK_NAMES.want, arrow("→")),
    // The stylesheet shows the one that fits the device.
    el(
      "div",
      { class: "guide-foot" },
      el("p", { class: "guide-touch" }, "Swipe the card, or use the buttons."),
      el("p", { class: "guide-mouse" }, "Drag the card, or use the arrow keys."),
      el("button", { type: "button", class: "button", onclick: done }, "Got it"),
    ),
  );
}
