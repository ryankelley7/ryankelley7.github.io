// What the page says while it waits and when something goes wrong.

import { codeOf, type Mark, type Movie, opinionOf } from "./api";
import { el, put } from "./dom";

/** What each mark is called, on its button and in a sentence. */
export const MARK_NAMES: Record<Mark, string> = { want: "Want to watch", seen: "Seen", no: "Not interested", liked: "Liked it", neutral: "Neutral", disliked: "Disliked it" };

const WORDS: Record<string, string> = {
  unreachable: "CineVenn can't be reached right now. Check your connection, then try again.",
  "movie-data": "Movie data is unavailable right now. Try again in a few minutes.",
  "invite-invalid": "This invite link no longer works. Ask your friend to send you their link once more.",
  "marks-full": "You have marked 10,000 movies, which is the most CineVenn keeps. Clear some in My movies first.",
  "party-full": "This party is full. It holds 10 people at most.",
  "too-many-parties": "You have started 10 parties, which is the most. End one of them first.",
  "bad-username": "A username has 3 to 20 letters from a to z, digits or underscores.",
  "username-taken": "Somebody else has this username. Try another one.",
  "own-username": "This is your own username. Type the one of a friend.",
  "too-many-requests": "50 people haven't answered your requests yet, which is the most. Take one back first.",
  "slow-down": "That was a lot at once. Wait a moment, then try again.",
};
const OTHER = "Something went wrong at CineVenn. Try again in a moment.";

/** Says in words why a request failed. */
export const wordsFor = (error: unknown): string => WORDS[codeOf(error)] ?? OTHER;

/** What the others in a party get to know. Whoever starts or joins one reads this before. */
export const SEEN_IN_PARTY = "Everyone in it can see which movies you want to watch, also people who aren't your friends. What you are not interested in and what you thought of a movie stay private.";

/** The movie's title, also when nothing is known about it right now. */
export const titleOf = ({ title }: Pick<Movie, "title">): string => title || "Title unavailable";

/** Says which change of a mark was not saved, and why. */
export function notSaved(movie: Movie, mark: Mark | null, error: unknown): string {
  const title = `“${titleOf(movie)}”`;
  const what = opinionOf(mark) ? `What you thought of ${title} could not be saved.` : mark ? `${title} could not be marked as ${MARK_NAMES[mark]}.` : `The mark on ${title} could not be removed.`;
  return `${what} ${wordsFor(error)}`;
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

/** Goes above a list that stays as it is because it can't be read again. */
export const outOfDate = (error: unknown, retry: () => void) => problem(`This list may be out of date. ${wordsFor(error)}`, retry);

interface Filling<T> {
  load: () => Promise<T>;
  show: (data: T) => void;
  /** The movies in the data, to see whether their details are there. */
  movies: (data: T) => Movie[];
}

/** The pause before asking again for details that were missing. */
const AGAIN = 1_000;

/**
 * Fills a part of the page once its data is there. Until then it says that it is loading, and a failure
 * can be tried again.
 *
 * After a month away, many movies need new details from TMDB, and one request fetches only some of them.
 * So this asks again for as long as that brings more. The promise doesn't wait for that.
 */
export async function fill<T>(part: HTMLElement, { load, show, movies }: Filling<T>): Promise<void> {
  const missing = (data: T) => movies(data).filter(({ title }) => !title).length;
  put(part, loading());
  let left: number;
  try {
    const data = await load();
    // The person may have gone to another page by now.
    if (!part.isConnected) return;
    left = missing(data);
    show(data);
  } catch (error) {
    put(part, problem(wordsFor(error), () => void fill(part, { load, show, movies })));
    return;
  }
  const complete = async () => {
    while (left > 0) {
      await new Promise((resolve) => setTimeout(resolve, AGAIN));
      if (!part.isConnected) return;
      const data = await load();
      const now = missing(data);
      if (now >= left || !part.isConnected) return;
      left = now;
      show(data);
    }
  };
  // What is there already stays when asking again fails.
  complete().catch(() => undefined);
}
