// The example on the welcome page. Its movies and people are made up, and every drawing is this app's own.

import { type Child, drawing, el } from "../dom";
import { ICONS } from "../icons";
import { MARK_NAMES } from "../notices";

/** Drawn posters, 60 by 90. Their colours are the classes in welcome.css. */
const POSTERS = {
  submarine: `<rect class="sea" width="60" height="90"/><circle class="moon" cx="44" cy="17" r="7"/>
    <path class="wave" d="M0 34q7.500-6 15 0t15 0 15 0 15 0V90H0z"/>
    <path class="paper" d="M9 57l12-10h22l10 10-10 10H21z"/><path class="fold" d="M9 57h44M21 47l8 10-8 10M43 47l-7 10 7 10"/>
    <path class="paper" d="M27 47v-9h7v9z"/><path class="line" d="M30 38v-8h6"/><circle class="bubble" cx="12" cy="76" r="2"/><circle class="bubble" cx="18" cy="82" r="1.500"/><circle class="bubble" cx="8" cy="83" r="1.200"/>`,
  duck: `<rect class="sun-sky" width="60" height="90"/><circle class="sun" cx="16" cy="18" r="8"/>
    <path class="hill" d="M0 62c14-12 26-12 38-4 8 5 15 5 22 1V90H0z"/>
    <path class="duck" d="M17 58c0-8 9-12 17-9 1-2 0-4 0-7a8 8 0 0 1 16 0c0 8-4 10-4 16 0 7-6 11-14 11-9 0-15-4-15-11z"/><path class="beak" d="M49 39l8 3-8 3z"/><circle class="eye" cx="43" cy="40" r="1.500"/>`,
  train: `<rect class="night" width="60" height="90"/><circle class="star" cx="12" cy="14" r="1.200"/><circle class="star" cx="28" cy="9" r="1"/><circle class="star" cx="20" cy="26" r="1"/><circle class="star" cx="36" cy="22" r="1.200"/><circle class="moon" cx="47" cy="17" r="6"/>
    <path class="train" d="M10 72V46a8 8 0 0 1 8-8h24a8 8 0 0 1 8 8v26a4 4 0 0 1-4 4H14a4 4 0 0 1-4-4z"/><rect class="window" x="16" y="45" width="12" height="12" rx="2"/><rect class="window" x="32" y="45" width="12" height="12" rx="2"/>
    <circle class="lamp" cx="19" cy="67" r="3"/><circle class="lamp" cx="41" cy="67" r="3"/><path class="rail" d="M15 90l5-14M45 90l-5-14"/>`,
} as const;

const drawn = (name: keyof typeof POSTERS) => drawing(`<svg class="drawn drawn-${name}" viewBox="0 0 60 90" aria-hidden="true">${POSTERS[name]}</svg>`);

const pick = (place: string, name: keyof typeof POSTERS, title: string, ...more: Child[]) => el("li", { class: `pick-of ${place}` }, drawn(name), el("span", { class: "pick-title" }, title), ...more);

export function example(): HTMLElement {
  return el(
    "section",
    { class: "example", "aria-label": "Example" },
    el("p", { class: "example-label" }, "Example"),
    el(
      "div",
      { class: "example-step" },
      el("p", {}, el("strong", {}, "Maya"), " gets a movie, and swipes it to the right."),
      el(
        "div",
        { class: "example-card" },
        drawn("submarine"),
        el("div", { class: "example-card-text" }, el("p", { class: "example-title" }, "The Paper Submarine"), el("p", { class: "facts" }, "2019 · Adventure")),
        el(
          "ul",
          { class: "example-choices" },
          ...(["no", "seen", "want"] as const).map((mark) => el("li", { class: `choice choice-${mark}` }, ICONS[mark](), el("span", {}, MARK_NAMES[mark]), mark === "want" && el("span", { class: "visually-hidden" }, " (chosen)"))),
        ),
      ),
    ),
    el(
      "div",
      { class: "example-step" },
      el("p", {}, "Her friend ", el("strong", {}, "Theo"), " wants to watch it too. Where their lists overlap is the match."),
      el(
        "div",
        { class: "venn" },
        el("p", { class: "venn-names" }, el("strong", {}, "Maya wants"), " ", el("strong", {}, "Theo wants")),
        el(
          "div",
          { class: "venn-area" },
          drawing('<svg class="venn-circles" viewBox="0 0 330 220" aria-hidden="true"><circle class="venn-one" cx="111" cy="110" r="108"/><circle class="venn-two" cx="219" cy="110" r="108"/><path class="venn-both" d="M165 16.470a108 108 0 0 1 0 187.060a108 108 0 0 1 0-187.060z"/></svg>'),
          el("ul", { class: "venn-picks" }, pick("pick-one", "duck", "A Duck in Lisbon"), pick("pick-both", "submarine", "The Paper Submarine", el("strong", { class: "match-label" }, "Match")), pick("pick-two", "train", "Night Bus North")),
        ),
      ),
    ),
  );
}
