// Parties, as far as more than one page needs them.

import type { Known, Party } from "./api";
import type { Company } from "./deck";
import { busy, el, put } from "./dom";
import { problem, SEEN_IN_PARTY, wordsFor } from "./notices";
import { partyAddress } from "./route";
import type { Session } from "./session";

const together = new Intl.ListFormat("en");

/** Puts names into a sentence. */
export const listed = (names: string[]): string => together.format(names);

/** The same with four names at most, such as "Ben, Cleo, Dana, and 2 others". */
export const some = (names: string[]): string => listed(names.length > 4 ? [...names.slice(0, 3), `${names.length - 3} others`] : names);

/** Who else is in it, such as "Ben and Cleo". Empty when nobody is. */
export const namesOf = (others: Known[]): string => some(others.map(({ name }) => name));

/** The others in it, as the deck needs them. */
export const companyOf = (id: string, others: Known[]): Company => ({ id, names: namesOf(others), people: others.map(({ id }) => id).join(" ") });

/** Says when a party ends, such as "today at 9:30 PM". It lasts a day at most. */
export function endOf({ ends }: Pick<Party, "ends">, now = new Date()): string {
  const end = new Date(ends);
  return `${end.toDateString() === now.toDateString() ? "today" : "tomorrow"} at ${end.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
}

/** Starts a party and opens its page, which has the link to send. Says first who will see what. */
export function startBox(session: Session): HTMLElement {
  const errors = el("div");
  const button = el("button", { type: "button", class: "button button-main", id: "start", onclick: () => void busy(button, start) }, "Start a party");
  async function start(): Promise<void> {
    put(errors);
    try {
      const { id } = await session.saver.run(() => session.api<Party>("POST", "/parties"));
      if (button.isConnected) location.hash = partyAddress(id);
    } catch (error) {
      put(errors, problem(wordsFor(error)));
    }
  }
  return el("div", { class: "stack start" }, el("div", { class: "buttons" }, button), el("p", { class: "small" }, SEEN_IN_PARTY), errors);
}

/** What a party is, for somebody who may start one. */
export const ABOUT_PARTIES = "Planning to watch a movie together? Start a party and send its link. You all swipe, and as soon as everyone wants the same movie, all of you hear about it. It ends by itself after a day.";
