import { el, newId } from "./dom";
import { inviteLink } from "./route";
import type { Session } from "./session";

export interface InviteBox {
  element: HTMLElement;
  /** Shows the link that the session has now. */
  update: () => void;
  /** Says something below the buttons. */
  say: (words: string) => void;
  buttons: HTMLElement;
}

/** The person's own invite link, with what they can do with it. */
export function inviteBox(session: Session): InviteBox {
  const link = () => inviteLink(session.me.invite);
  const field = el("input", { class: "field", id: newId("link"), readonly: true, onfocus: () => field.select() });
  const says = el("p", { class: "small", role: "status" });
  const say = (words: string) => (says.textContent = words);

  async function copy(): Promise<void> {
    say("");
    if (await copied(link(), field)) say("Copied. Send it to a friend.");
    else {
      field.focus();
      field.select();
      say("This browser doesn't let the page copy. The link is selected, so copy it yourself.");
    }
  }

  async function share(): Promise<void> {
    say("");
    try {
      await navigator.share({ title: "CineVenn", text: "Let's find a movie that we both want to watch. This link connects us on CineVenn:", url: link() });
    } catch (error) {
      // Closing the share menu is no problem.
      if (!(error instanceof DOMException && error.name === "AbortError")) say("Sharing didn't work here. Copy the link instead.");
    }
  }

  const canShare = typeof navigator.share === "function";
  const buttons = el(
    "div",
    { class: "buttons" },
    canShare && el("button", { type: "button", class: "button button-main", onclick: () => void share() }, "Share link"),
    el("button", { type: "button", class: canShare ? "button" : "button button-main", onclick: () => void copy() }, "Copy link"),
  );
  const update = () => (field.value = link());
  update();
  return { element: el("div", { class: "invite-link" }, el("label", { for: field.id }, "Your invite link"), field, buttons, says), update, say, buttons };
}

/** Copies text. A browser without the clipboard, or that refuses it, copies what is selected in the field. */
async function copied(text: string, field: HTMLInputElement): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const before = document.activeElement;
    field.focus();
    field.select();
    let done = false;
    try {
      done = document.execCommand("copy");
    } catch {
      // It isn't there in every browser.
    }
    if (done && before instanceof HTMLElement) before.focus();
    return done;
  }
}
