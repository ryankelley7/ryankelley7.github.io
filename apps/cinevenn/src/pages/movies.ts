import { type Found, type Judged, type Kind, kindOf, type Lists, type Mark, type Movie, type Opinion, opinionOf, OPINIONS } from "../api";
import { el, newId, put } from "../dom";
import { ICONS } from "../icons";
import { movieRow, STEP } from "../movie";
import { fill, loading, MARK_NAMES, notSaved, outOfDate, problem, titleOf, wordsFor } from "../notices";
import type { Session, View } from "../session";

const LISTS: [Kind, string, string][] = [
  ["want", "Want", "Movies you want to watch are listed here. Mark some on Swipe, or find one by its title above."],
  ["seen", "Seen", "Movies you have seen are listed here. Marking them keeps them out of your matches."],
  ["no", "Not interested", "Movies you are not interested in are listed here. Only you can see this list."],
];
/** The pause after the last letter before the search starts. */
const TYPING = 300;

/** A movie's row with its three buttons, which show its mark, and three more for one that was seen. */
interface Row {
  movie: Movie;
  element: HTMLElement;
  update: () => void;
}

/** A list that is drawn again whenever something changes, and starts with only some of its rows. */
function growing(name: string, draw: () => void) {
  let shown = STEP;
  const list = el("ul", { class: "movies", "aria-label": name });
  const more = el("button", { type: "button", class: "button more-rows" });
  more.addEventListener("click", () => {
    const first = shown;
    shown += STEP;
    draw();
    // The button moves down or goes, so whoever pressed it goes on at the first new row.
    list.children[first]?.querySelector<HTMLElement>("button")?.focus();
  });
  return {
    list,
    more,
    /** The movies whose rows show, out of all. */
    part<T>(all: T[]): T[] {
      more.hidden = all.length <= shown;
      more.textContent = `Show ${Math.min(STEP, all.length - shown)} more`;
      return all.slice(0, shown);
    },
    restart: () => void (shown = STEP),
  };
}

export function moviesPage(session: Session): View {
  const { api, saver, deck, troubles } = session;
  let lists: Lists = { want: [], seen: [], no: [] };
  let loaded = false;
  /** Says that the lists may be out of date, for as long as they may be. */
  let stale: HTMLElement | null = null;
  /** What the search found, or null while the lists are showing. */
  let found: Found[] | null = null;
  /** The movies whose marks are being saved, each with the button that was pressed last. */
  const saving = new Map<number, { button: Mark }>();
  /** Puts a movie on top of a list. One that is there already keeps its place, as it does in the API. */
  const add = (movies: Judged[], movie: Judged) => (movies.some(({ id }) => id === movie.id) ? movies.map((other) => (other.id === movie.id ? movie : other)) : [movie, ...movies]);
  const rows = new Map<number, Row>();

  const says = el("p", { class: "visually-hidden", role: "status" });
  const search = el("input", { type: "search", class: "field", id: newId("search"), autocomplete: "off", enterkeyhint: "search", maxlength: 100, placeholder: "Find a movie by its title" });
  const results = el("div", { class: "stack", hidden: true });
  const listed = el("div", { class: "stack" });
  const chips = LISTS.map(([kind, name]) => ({ kind, count: el("span", { class: "count" }), name }));
  const tabs = el(
    "div",
    { class: "chips", role: "group", "aria-label": "Your lists" },
    ...chips.map(({ kind, name, count }) => el("button", { type: "button", class: "chip", "data-kind": kind, onclick: () => choose(kind) }, name, count)),
  );
  const marked = growing("", () => draw());
  const hits = growing("Movies found", () => draw());
  const typeMore = el("p", { class: "small" }, "Is your movie not here? Type more of its title.");

  // --- The marks ---

  function markOf(id: number): Kind | null {
    // The search can know of a newer mark than the lists do, such as one from another device.
    const result = found?.find((movie) => movie.id === id);
    if (result) return result.mark;
    return LISTS.find(([kind]) => lists[kind].some((movie) => movie.id === id))?.[0] ?? null;
  }
  const judged = (id: number): Opinion | undefined => (found?.find((movie) => movie.id === id) ?? lists.seen.find((movie) => movie.id === id))?.opinion;

  /** A button sets its mark, or takes it away when the movie has it. An opinion that is taken away leaves the movie seen. */
  function press(movie: Movie, button: Mark): void {
    const last = saving.get(movie.id);
    // Until that one is saved, the buttons show the mark from before. The same button again is a double tap.
    if (last?.button === button) return;
    const has = !last && (opinionOf(button) ? judged(movie.id) : markOf(movie.id)) === button;
    void save(movie, has ? (opinionOf(button) ? "seen" : null) : button, button);
  }

  /** Saves a mark, or its removal, and shows it only then. */
  async function save(movie: Movie, mark: Mark | null, button: Mark): Promise<void> {
    const mine = { button };
    saving.set(movie.id, mine);
    troubles.settle(movie.id);
    rows.get(movie.id)?.update();
    const saved = saver.set(movie.id, mark);
    deck.follow(movie.id, mark, saved);
    try {
      await saved;
      // This one goes on top of an earlier one that failed while it was waiting.
      troubles.settle(movie.id);
      const now = mark && kindOf(mark);
      const opinion = opinionOf(mark);
      for (const [kind] of LISTS) if (kind !== now) lists[kind] = lists[kind].filter(({ id }) => id !== movie.id);
      if (now) lists[now] = add(lists[now], { ...movie, opinion });
      found = found && found.map((other) => (other.id === movie.id ? { ...other, opinion, mark: now } : other));
      says.textContent = mark ? `${titleOf(movie)} is marked as ${MARK_NAMES[mark]}.` : `The mark on ${titleOf(movie)} is removed.`;
    } catch (error) {
      troubles.add({ about: movie.id, mark, words: notSaved(movie, mark, error), retry: () => void save(movie, mark, button) });
    }
    // Another button may have been pressed meanwhile, which is saved next.
    if (saving.get(movie.id) === mine) saving.delete(movie.id);
    draw();
  }

  function rowFor(movie: Movie): Row {
    const buttons = LISTS.map(([kind, name]) => el("button", { type: "button", class: "mark", "data-kind": kind, onclick: () => press(movie, kind) }, name));
    const opinions = OPINIONS.map((opinion) => el("button", { type: "button", class: "opinion", "data-kind": opinion, onclick: () => press(movie, opinion) }, ICONS[opinion](), el("span", {}, MARK_NAMES[opinion])));
    const thought = el("div", { class: "opinions", role: "group", "aria-label": `What you thought of ${titleOf(movie)}` }, ...opinions);
    const element = movieRow(movie, { across: el("div", { class: "marked" }, el("div", { class: "marks", role: "group", "aria-label": `Your mark on ${titleOf(movie)}` }, ...buttons), thought) });
    const update = () => {
      const mark = markOf(movie.id);
      const opinion = judged(movie.id);
      element.classList.toggle("saving", saving.has(movie.id));
      for (const button of buttons) button.setAttribute("aria-pressed", String(button.dataset.kind === mark));
      for (const button of opinions) button.setAttribute("aria-pressed", String(button.dataset.kind === opinion));
      thought.hidden = mark !== "seen";
    };
    return { movie, element, update };
  }

  /** Puts these movies in a list. A row that is there already stays the same element, and keeps its poster and its focus. */
  function rowsOf(movies: Movie[]): HTMLElement[] {
    return movies.map((movie) => {
      const known = rows.get(movie.id);
      // One that was made without the movie's details gives way as soon as they are there.
      const row = known && (known.movie.title || !movie.title) ? known : rowFor(movie);
      rows.set(movie.id, row);
      row.update();
      return row.element;
    });
  }

  // --- The lists ---

  function choose(kind: Kind): void {
    session.list = kind;
    marked.restart();
    draw();
  }

  function draw(): void {
    if (found) drawResults(found);
    if (!loaded) return;
    const { list, more } = marked;
    const at = document.activeElement;
    const place = [...list.children].findIndex((row) => row.contains(at));

    for (const { kind, count } of chips) count.textContent = String(lists[kind].length);
    for (const chip of tabs.children) chip.setAttribute("aria-pressed", String((chip as HTMLElement).dataset.kind === session.list));
    const all = lists[session.list];
    const [, name, empty] = LISTS.find(([kind]) => kind === session.list) as (typeof LISTS)[number];
    list.setAttribute("aria-label", name);
    // While a search is showing, its results have the rows.
    put(list, ...(found ? [] : rowsOf(marked.part(all))));
    put(listed, tabs, stale, all.length ? list : el("p", { class: "empty-list" }, empty), more);

    // Moving a row takes the focus from it. When it left the list, the row now in its place goes on.
    if (place < 0 || !(at instanceof HTMLElement)) return;
    if (at.isConnected) at.focus({ preventScroll: true });
    else {
      const row = list.children[Math.min(place, list.children.length - 1)];
      (row?.querySelector<HTMLElement>(`[data-kind="${at.dataset.kind}"]`) ?? tabs.querySelector<HTMLElement>('[aria-pressed="true"]'))?.focus({ preventScroll: true });
    }
  }

  const load = () => saver.read(() => api<Lists>("GET", "/marks"));

  function show(data: Lists): void {
    lists = data;
    loaded = true;
    stale = null;
    draw();
  }

  /** Reads again what is showing, which stays until then. */
  function update(): void {
    stale = null;
    draw();
    load().then(show, (error: unknown) => {
      stale = outOfDate(error, update);
      draw();
    });
    if (found) void look(search.value.trim(), typed);
  }

  // --- The search ---

  let typed = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function onType(): void {
    const text = search.value.trim();
    const mine = (typed += 1);
    clearTimeout(timer);
    hits.restart();
    results.hidden = text === "";
    listed.hidden = text !== "";
    if (text === "") {
      found = null;
      draw();
      return;
    }
    if (!found) put(results, loading("Searching…"));
    timer = setTimeout(() => void look(text, mine), TYPING);
  }

  async function look(text: string, mine: number): Promise<void> {
    try {
      const { movies } = await saver.read(() => api<{ movies: Found[] }>("GET", `/search?${new URLSearchParams({ q: text })}`));
      if (mine !== typed) return;
      found = movies;
      drawResults(movies);
      says.textContent = movies.length === 1 ? "1 movie found." : `${movies.length} movies found.`;
    } catch (error) {
      if (mine !== typed) return;
      found = null;
      put(results, problem(wordsFor(error), () => void look(text, mine)));
    }
  }

  function drawResults(movies: Found[]): void {
    const at = document.activeElement;
    put(hits.list, ...rowsOf(hits.part(movies)));
    if (movies.length) put(results, hits.list, hits.more, movies.length > STEP && typeMore);
    else put(results, el("p", { class: "empty-list" }, `No movie found for “${search.value.trim()}”.`));
    if (at instanceof HTMLElement && results.contains(at)) at.focus({ preventScroll: true });
  }

  search.addEventListener("input", onType);
  // The results are there already, so the search key only has to put a phone's keyboard away.
  search.addEventListener("keydown", (event) => event.key === "Enter" && search.blur());
  const ready = fill(listed, { load, show, movies: ({ want, seen, no }) => [...want, ...seen, ...no] });
  return {
    title: "My movies",
    content: [
      el("div", { class: "column page" }, el("h1", { tabindex: -1 }, "My movies"), el("p", { class: "taste-link" }, "Your picks follow your marks and the genres you like. ", el("a", { href: "#/taste" }, "Change your taste")), el("div", { class: "search", role: "search" }, el("label", { for: search.id, class: "visually-hidden" }, "Find a movie by its title"), search), results, listed, says),
    ],
    ready,
    update,
    leave: () => clearTimeout(timer),
  };
}
