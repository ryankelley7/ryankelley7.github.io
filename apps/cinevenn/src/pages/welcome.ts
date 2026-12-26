import { type Child, el } from "../dom";
import { appMark, ICONS } from "../icons";
import { example } from "./example";

const STEPS = [
  ["swipe", "Mark movies", "Swipe through popular movies, or find one by its title. Say for each if you want to watch it, have seen it or are not interested."],
  ["friends", "Connect with friends", "Send a friend your own invite link. Once they open it and sign in, you two are connected."],
  ["match", "Find a match", "Pick who is watching. You get the movies that all of you want to watch and none of you has seen, best rated first, and where to watch them in the US."],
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
        el("p", { class: "lead" }, "Find a movie that you and your friends all want to watch, and none of you has seen."),
      ),
      options.invited && el("p", { class: "invited" }, el("strong", {}, "A friend invited you."), " Sign in to see who, and to connect with them."),
      options.control,
      !options.invited && el("p", { class: "small" }, "CineVenn is by invitation. To join, open a friend's invite link."),
    ),
    el("div", { class: "column" }, example()),
    el(
      "section",
      { class: "column how", "aria-label": "How it works" },
      el("h2", {}, "How it works"),
      el("ol", { class: "steps" }, ...STEPS.map(([icon, name, words]) => el("li", {}, ICONS[icon](), el("h3", {}, name), el("p", {}, words)))),
      el("h3", {}, "Who sees what"),
      el("p", {}, "Friends see what you want to watch and what you have seen. They never see what you turned down. CineVenn is by invitation, so only people a friend has invited can join."),
    ),
  );
}
