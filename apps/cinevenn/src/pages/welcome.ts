import { type Child, el } from "../dom";

/** What someone who isn't signed in sees. */
export function welcomePage(options: { invited: boolean; control: Child }): HTMLElement {
  return el(
    "div",
    { class: "column page welcome" },
    el("h1", {}, "CineVenn"),
    el("p", { class: "lead" }, "Find a movie that you and your friends all want to watch, and none of you has seen."),
    options.invited && el("p", {}, "A friend invited you to CineVenn. Sign in to go on."),
    options.control,
  );
}
