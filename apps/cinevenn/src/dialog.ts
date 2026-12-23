// Windows over the page, with the browser's own dialog: it keeps the focus inside, closes with Esc and
// gives the focus back.

import { type Child, el, newId } from "./dom";

/** Opens a window inside `host`, so that it goes when the page does. A tap beside it closes it. */
export function openDialog(host: Element, title: string, ...content: Child[]): HTMLDialogElement {
  // The heading takes the focus, so that a window that doesn't fit the screen starts at its top.
  const heading = el("h2", { id: newId("dialog"), tabindex: -1, autofocus: true }, title);
  const dialog = el("dialog", { class: "dialog", "aria-labelledby": heading.id }, el("div", { class: "dialog-content" }, heading, ...content));
  dialog.addEventListener("click", (event) => {
    // The content fills the whole window, so what reaches the dialog itself was a tap beside it.
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener("close", () => dialog.remove());
  host.append(dialog);
  dialog.showModal();
  return dialog;
}

/** Asks before something that can't be taken back. Resolves with whether the person agreed. */
export function confirmed(host: Element, options: { title: string; words: string; action: string }): Promise<boolean> {
  const { title, words, action } = options;
  const dialog = openDialog(
    host,
    title,
    el("p", {}, words),
    el("form", { method: "dialog", class: "buttons" }, el("button", { class: "button button-main", value: "yes" }, action), el("button", { class: "button", value: "no" }, "Cancel")),
  );
  return new Promise((resolve) => dialog.addEventListener("close", () => resolve(dialog.returnValue === "yes")));
}
