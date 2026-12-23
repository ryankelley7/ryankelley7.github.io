// What the page says while it waits and when something goes wrong.

import { codeOf, type Mark, type Movie } from "./api";
import { type Child, el, put } from "./dom";

/** What each mark is called, on its button and in a sentence. */
export const MARK_NAMES: Record<Mark, string> = { want: "Want to watch", seen: "Seen", no: "Not interested" };

const WORDS: Record<string, string> = {
  unreachable: "CineVenn can't be reached right now. Check your connection, then try again.",
  "movie-data": "Movie data is unavailable right now. Try again in a few minutes.",
  "marks-full": "You have marked 10,000 movies, which is the most CineVenn keeps. Clear some in My movies first.",
};
const OTHER = "Something went wrong at CineVenn. Try again in a moment.";

/** Says in words why a request failed. */
export const wordsFor = (error: unknown): string => WORDS[codeOf(error)] ?? OTHER;

/** The movie's title, also when nothing is known about it right now. */
export const titleOf = ({ title }: Pick<Movie, "title">): string => title || "Title unavailable";

/** Says which change of a mark was not saved, and why. */
export function notSaved(movie: Movie, mark: Mark | null, error: unknown): string {
  const title = `“${titleOf(movie)}”`;
  return `${mark ? `${title} could not be marked as ${MARK_NAMES[mark]}.` : `The mark on ${title} could not be removed.`} ${wordsFor(error)}`;
}

export const loading = (words = "Loading…") => el("p", { class: "loading", role: "status" }, words);

/** An error, with a button that does something about it. */
export function problem(words: string, retry?: () => void, action = "Try again"): HTMLElement {
  return el(
    "div",
    { class: "notice notice-error problem", role: "alert" },
    el("p", {}, words),
    retry && el("button", { type: "button", class: "button", onclick: retry }, action),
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
