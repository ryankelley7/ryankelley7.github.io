import type { Lists } from "../api";
import { el } from "../dom";
import { fill } from "../notices";
import type { Session, View } from "../session";

export function moviesPage({ api, saver }: Session): View {
  const part = el("div");
  const ready = fill(
    part,
    async () => {
      await saver.idle();
      return api<Lists>("GET", "/marks");
    },
    ({ want, seen, no }) =>
      [want, seen, no].map((list, index) =>
        el("section", {}, el("h2", {}, ["Want", "Seen", "Not interested"][index]), el("ul", {}, ...list.map(({ title }) => el("li", {}, title)))),
      ),
  );
  return { title: "My movies", content: [el("div", { class: "column page" }, el("h1", {}, "My movies"), part)], ready };
}
