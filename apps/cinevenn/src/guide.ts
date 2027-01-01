// Shows someone new how to swipe, in its own row above the poster.

import { el, plainButton } from "./dom";
import { hand } from "./icons";
import { MARK_NAMES } from "./notices";

/** `done` is called when the person says that they know. */
export function swipeGuide(done: () => void): HTMLElement {
  function way(mark: "no" | "seen" | "want", sign: string, direction: string) {
    const arrow = el("span", { "aria-hidden": "true" }, sign);
    return el("p", { class: `guide-way guide-${mark}` }, mark !== "want" && arrow, el("span", { class: "visually-hidden" }, direction + ": "), MARK_NAMES[mark], mark === "want" && arrow);
  }
  return el(
    "div",
    { class: "guide", role: "note", "aria-label": "How to swipe" },
    way("seen", "↑", "Up"),
    hand(),
    way("no", "←", "Left"),
    way("want", "→", "Right"),
    // The stylesheet shows the one that fits the device.
    el(
      "div",
      { class: "guide-foot" },
      el("p", { class: "guide-touch" }, "Swipe the card, or use the buttons."),
      el("p", { class: "guide-mouse" }, "Drag the card, or use the arrow keys."),
      plainButton("Got it", done),
    ),
  );
}
