import { type Child, el } from "../dom";
import { appMark, ICONS } from "../icons";
import { example } from "./example";

const STEPS = [
  ["swipe", "Mark movies", "Swipe through movies picked for you, or find one by its title. Say for each if you want to watch it, have seen it or are not interested. The more you mark, the better your picks fit."],
  ["friends", "Connect with friends", "Friends are optional. Add one by their username, or send your invite link to somebody who isn't here yet."],
  ["match", "Find a match", "Start a party and send its link. You swipe together, and hear at once when all of you want to watch the same movie. Each match says where to watch it in the US."],
] as const;

/** What someone who isn't signed in sees. It asks for no data, so it shows at once. */
export function welcomePage(options: { invited: boolean; control: Child }): HTMLElement {
  return el(
    "div",
    { class: "welcome" },
    el(
      "div",
      { class: "column welcome-top" },
      el(
        "div",
        { class: "marquee" },
        el("h1", { class: "brand", tabindex: -1 }, appMark(), "CineVenn"),
        el("p", { class: "lead" }, "Movies picked for you to swipe through, and the one that you and your friends all want to watch."),
      ),
      options.invited && el("p", { class: "invited" }, el("strong", {}, "A friend invited you."), " Sign in to see who, and to join them."),
      options.control,
      !options.invited && el("p", { class: "small" }, "Anyone can join, with or without friends."),
    ),
    el("div", { class: "column" }, example()),
    el(
      "section",
      { class: "column how", "aria-label": "How it works" },
      el("h2", {}, "How it works"),
      el("ol", { class: "steps" }, ...STEPS.map(([icon, name, words]) => el("li", {}, ICONS[icon](), el("h3", {}, name), el("p", {}, words)))),
      el("h3", {}, "Who sees what"),
      el("p", {}, "Anyone can join, but only friends you have added see what you want to watch and what you have seen. In a party, everyone in it can see which movies you want to watch. Nobody ever sees what you turned down, or what you thought of a movie."),
    ),
  );
}
