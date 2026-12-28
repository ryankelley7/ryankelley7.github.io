// The questions about someone's taste: the genres they like, then some well-known movies one at a time.

import type { Genre, Movie, Opinion } from "../api";
import { busy, el, land, put } from "../dom";
import { ICONS } from "../icons";
import { facts, poster } from "../movie";
import { loading, MARK_NAMES, notSaved, problem, titleOf, wordsFor } from "../notices";
import { partyAddress } from "../route";
import type { Session, View } from "../session";

/** What someone can answer about a movie. Null marks nothing. */
type Answer = Opinion | null;
const ANSWERS: [Answer, string, Opinion | "unseen"][] = [
  ["disliked", MARK_NAMES.disliked, "disliked"],
  ["neutral", MARK_NAMES.neutral, "neutral"],
  ["liked", MARK_NAMES.liked, "liked"],
  [null, "Haven't seen it", "unseen"],
];

/** Someone new who was invited to a party goes on to that. `party` is empty for everyone else. */
export function tastePage(session: Session, party: string): View {
  const { api, saver, deck, troubles, asked } = session;
  /** Whether they were never asked before. */
  const first = !session.me.taste;
  const picked = new Set(session.me.taste?.genres);
  /** Whether they have picked or dropped a genre here, and whether that still has to be saved. */
  let touched = false;
  let unsaved = false;
  const chips = new Map<number, HTMLElement>();
  const part = el("div", { class: "stack" });
  const says = el("p", { class: "visually-hidden", role: "status" });
  const page = el("div", { class: "column page" }, el("h1", { tabindex: -1 }, "Your taste"), part, says);
  /** Whether the deck has something new to go by. */
  let changed = false;

  /** The way on. Someone who was asked before goes back to their movies. */
  const [onward, next] = party ? ["Go to the party", partyAddress(party)] : first ? ["Start swiping", "#/swipe"] : ["Back to My movies", "#/movies"];
  const wayOut = (look = "button") => el("a", { class: look, href: next }, onward);

  // --- The genres ---

  async function askGenres(): Promise<void> {
    put(part, loading());
    let all: Genre[];
    try {
      all = await session.genres();
    } catch (error) {
      put(part, problem(wordsFor(error), () => void askGenres().then(() => land(part.querySelector("h2") ?? part))), el("div", { class: "buttons" }, wayOut()));
      return;
    }
    for (const { id, name } of all) chips.set(id, el("button", { type: "button", class: "chip", onclick: () => choose(id) }, name));
    showPicked();
    const on = el("button", { type: "button", class: "button button-main", onclick: () => void busy(on, save) }, "Next");
    const skip = first ? el("button", { type: "button", class: "button", onclick: () => void busy(skip as HTMLButtonElement, leaveOut) }, "Skip") : wayOut();
    put(
      part,
      first && el("p", {}, "Two quick questions, so that your first movies fit you. You can change your answers later in My movies."),
      el("section", { "aria-label": "Genres" }, el("h2", { tabindex: -1 }, "Which genres do you like?"), el("div", { class: "chips", role: "group", "aria-label": "Genres" }, ...chips.values())),
      el("div", { class: "buttons" }, on, skip),
    );
  }

  function showPicked(): void {
    for (const [id, chip] of chips) chip.setAttribute("aria-pressed", String(picked.has(id)));
  }

  function choose(id: number): void {
    if (!picked.delete(id)) picked.add(id);
    touched = true;
    unsaved = true;
    showPicked();
    // Someone who comes back to change them is done with that. The first time, it is an answer only once they go on.
    if (!first) keep();
  }

  /** Saves the genres. Whatever can't be saved shows on top of the page, and the next question doesn't need it. */
  function keep(): void {
    unsaved = false;
    changed = true;
    void session.like([...picked]);
  }

  /** The genres may have been picked on another device since this page knew. */
  function news(): void {
    const { taste } = session.me;
    if (touched || !taste) return;
    picked.clear();
    for (const id of taste.genres) picked.add(id);
    showPicked();
  }

  async function save(): Promise<void> {
    if (first || unsaved) keep();
    await askMovies();
  }

  async function leaveOut(): Promise<void> {
    if (!unsaved) await session.skipTaste();
    // What they picked is saved as they leave.
    if (part.isConnected) location.hash = next;
  }

  // --- The movies ---

  async function askMovies(): Promise<void> {
    put(part, loading());
    try {
      const query = new URLSearchParams({ genres: [...picked].join(","), skip: [...asked].join(",") });
      const { movies } = await saver.read(() => api<{ movies: Movie[] }>("GET", `/starters?${query}`));
      if (movies.length) ask(movies);
      else finish(0);
    } catch (error) {
      put(part, problem(wordsFor(error), () => void askMovies()), el("div", { class: "buttons" }, wayOut()));
    }
  }

  function ask(movies: Movie[]): void {
    const answers = new Map<number, Answer>();
    const card = el("div", { class: "asked" });
    const left = el("p", { class: "small asked-left" });
    const buttons = ANSWERS.map(([answer, name, look]) => el("button", { type: "button", class: `action action-${look}`, onclick: () => give(answer) }, ICONS[look](), el("span", {}, name)));
    const back = el("button", { type: "button", class: "button", onclick: () => at > 0 && show(at - 1) }, "Back");
    const enough = el("button", { type: "button", class: "button", onclick: () => finish(given()) }, "That's enough");
    const title = el("h2", { tabindex: -1 }, "Did you like these?");
    /** How many movies they liked or disliked. */
    const given = () => [...answers.values()].filter((answer) => answer && answer !== "neutral").length;
    let at = 0;

    function show(index: number): void {
      at = index;
      const movie = movies[at];
      if (!movie) return finish(given());
      put(card, poster(movie, "card"), el("div", { class: "asked-text" }, el("h3", { class: "movie-title" }, titleOf(movie)), facts(movie)));
      left.textContent = at + 1 < movies.length ? `${movies.length - at} movies to go` : "The last one";
      for (const [place, [answer]] of ANSWERS.entries()) buttons[place]?.setAttribute("aria-pressed", String(answers.has(movie.id) && answers.get(movie.id) === answer));
      // It keeps the focus while it can't be used, which a disabled button would lose.
      back.setAttribute("aria-disabled", String(at === 0));
      says.textContent = titleOf(movie);
      // The poster after this one is there by the time it is its turn.
      const after = movies[at + 1]?.poster;
      if (after) new Image().src = after;
    }

    function give(answer: Answer): void {
      const movie = movies[at] as Movie;
      const before = answers.get(movie.id);
      answers.set(movie.id, answer);
      asked.add(movie.id);
      // Someone who went back can take an answer back, too.
      if (answer || before) mark(movie, answer);
      show(at + 1);
    }

    put(
      part,
      el("section", { "aria-label": "Movies" }, title, left, card, el("div", { class: "answers", role: "group", "aria-label": "Your answer" }, ...buttons)),
      el("div", { class: "buttons" }, back, enough),
    );
    show(0);
    land(title);
  }

  function mark(movie: Movie, answer: Answer): void {
    changed = true;
    troubles.settle(movie.id);
    const saved = saver.set(movie.id, answer);
    deck.follow(movie.id, answer, saved);
    saved.then(
      () => troubles.settle(movie.id),
      (error: unknown) => troubles.add({ about: movie.id, mark: answer, words: notSaved(movie, answer, error), retry: () => mark(movie, answer) }),
    );
  }

  // --- The end ---

  function finish(rated: number): void {
    const more = el("button", { type: "button", class: "button", onclick: () => void busy(more, askMovies) }, "Rate more movies");
    const title = el("h2", { tabindex: -1 }, rated || picked.size ? "Your movies are picked for you" : "All set");
    put(
      part,
      title,
      el("p", {}, "Every movie you mark from here on makes your picks better."),
      el("div", { class: "buttons" }, wayOut("button button-main"), next === "#/movies" && el("a", { class: "button", href: "#/swipe" }, "Start swiping"), more),
    );
    title.focus({ preventScroll: true });
    renew();
  }

  /** Lets the deck start over with what is known now, once that is saved. */
  function renew(): void {
    if (!changed) return;
    changed = false;
    void saver.idle().then(() => deck.renew());
  }

  function leave(): void {
    if (unsaved) keep();
    renew();
  }

  // An older tab may not know what was answered since.
  session.refresh().catch(() => undefined);
  return { title: "Your taste", content: [page], ready: askGenres(), news, leave };
}
