// What the page says while it waits and when something goes wrong.

import { codeOf } from "./api";
import { type Child, el, put } from "./dom";

const WORDS: Record<string, string> = {
  unreachable: "CineVenn can't be reached right now. Check your connection, then try again.",
  "movie-data": "Movie data is unavailable right now. Try again in a few minutes.",
  "marks-full": "You have marked 10,000 movies, which is the most CineVenn keeps. Clear some in My movies first.",
};
const OTHER = "Something went wrong at CineVenn. Try again in a moment.";

/** Says in words why a request failed. */
export const wordsFor = (error: unknown): string => WORDS[codeOf(error)] ?? OTHER;

export const loading = (words = "Loading…") => el("p", { class: "loading", role: "status" }, words);

/** An error, with a button that tries again. */
export function problem(words: string, retry?: () => void): HTMLElement {
  return el(
    "div",
    { class: "notice notice-error problem", role: "alert" },
    el("p", {}, words),
    retry && el("button", { type: "button", class: "button", onclick: retry }, "Try again"),
  );
}

/** Fills a part of the page once its data is there. Until then it says that it is loading, and a failure can be tried again. */
export async function fill<T>(part: HTMLElement, load: () => Promise<T>, show: (data: T) => Child[]): Promise<void> {
  put(part, loading());
  try {
    put(part, ...show(await load()));
  } catch (error) {
    put(part, problem(wordsFor(error), () => void fill(part, load, show)));
  }
}
