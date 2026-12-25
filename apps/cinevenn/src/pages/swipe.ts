import type { Mark, Movie } from "../api";
import { openDialog } from "../dialog";
import { el, newId, put } from "../dom";
import { draggable, type Drag } from "../drag";
import { swipeGuide } from "../guide";
import { ICONS } from "../icons";
import { facts, poster } from "../movie";
import { loading, MARK_NAMES, problem, titleOf, wordsFor } from "../notices";
import { knowsSwiping, rememberSwiping } from "../remembered";
import type { Session, View } from "../session";

const KEYS: Record<string, Mark> = { ArrowRight: "want", ArrowLeft: "no", ArrowUp: "seen" };
/** Where a card goes with each mark, in card widths and heights. A skipped card just fades. */
const WAYS: Record<Mark, [number, number]> = { want: [1.3, 0.1], no: [-1.3, 0.1], seen: [0, -1.2] };

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function swipePage(session: Session): View {
  const { deck } = session;
  const stage = el("div", { class: "stage" });
  const says = el("p", { class: "visually-hidden", role: "status" });
  const page = el("div", { class: "column swipe" }, el("h1", { class: "visually-hidden", tabindex: -1 }, "Swipe"));

  // --- The genres ---

  const genre = el("select", { class: "field", id: newId("genre"), onchange: () => void deck.choose(Number(genre.value) || null) }, el("option", { value: "" }, "All genres"));
  function loadGenres(): void {
    session.genres().then(
      (all) => {
        put(genre, el("option", { value: "" }, "All genres"), ...all.map(({ id, name }) => el("option", { value: id }, name)));
        show();
      },
      // The deck says what is wrong. Its own button tries this again too.
      () => undefined,
    );
  }

  // --- The buttons ---

  /** It keeps the focus while it can't be used, which a disabled button would lose. */
  function button(name: string, look: string, icon: () => Element, press: () => void): HTMLButtonElement {
    const made = el("button", { type: "button", class: `action action-${look}` }, icon(), el("span", {}, name));
    made.addEventListener("click", () => made.getAttribute("aria-disabled") !== "true" && press());
    return made;
  }
  const marks = (["no", "seen", "want"] as const).map((mark) => button(MARK_NAMES[mark], mark, ICONS[mark], () => give(mark)));
  const undo = button("Undo", "undo", ICONS.undo, () => deck.undo());
  const skip = button("Skip", "skip", ICONS.skip, () => leaveWith(null, () => deck.skip()));

  // --- The card ---

  function cardFor(movie: Movie): HTMLElement[] {
    const words = el("p", { class: "overview" }, movie.overview);
    const more = el("button", { type: "button", class: "more", hidden: true, onclick: () => openDialog(page, titleOf(movie), facts(movie), el("p", {}, movie.overview), el("form", { method: "dialog", class: "buttons" }, el("button", { class: "button" }, "Close"))) }, "More");
    return [poster(movie, "card"), el("div", { class: "card-text" }, el("h2", {}, titleOf(movie)), facts(movie), movie.overview !== "" && el("div", { class: "overview-box" }, words, more))];
  }

  /** Shows how to swipe, on every card until the first mark or skip of this visit. */
  let guide = knowsSwiping() ? null : swipeGuide(() => {
    rememberSwiping();
    endGuide();
  });
  function endGuide(): void {
    const focused = guide?.contains(document.activeElement);
    guide?.remove();
    guide = null;
    // The description may have more room now.
    cutShort();
    // The focus was on the guide's button. The keys go on from the top of the page.
    if (focused) page.querySelector("h1")?.focus({ preventScroll: true });
  }

  let shown: Movie | null = null;
  let card: HTMLElement | null = null;
  /** The card below it, so that its poster is there by the time it is its turn. */
  const next = el("div", { class: "movie-card next-card", "aria-hidden": "true" });
  let coming: Movie | undefined;

  /** Offers the rest of a description that is cut short. */
  function cutShort(): void {
    const words = card?.querySelector(".overview");
    const more = card?.querySelector<HTMLElement>(".more");
    if (words && more) more.hidden = words.scrollHeight <= words.clientHeight + 1;
  }

  function show(): void {
    const { card: movie, error, over } = deck;
    for (const made of [...marks, skip]) made.setAttribute("aria-disabled", String(!movie));
    undo.setAttribute("aria-disabled", String(!deck.canUndo));
    genre.value = String(deck.genre ?? "");
    if (movie) {
      if (movie !== shown || !card?.isConnected) {
        card = el("article", { class: "movie-card" }, ...(movie === coming ? next.childNodes : cardFor(movie)), el("p", { class: "stamp", "aria-hidden": "true" }));
        if (movie === coming) coming = undefined;
        if (guide) card.querySelector(".card-text")?.before(guide);
        draggable(card, moved, released);
        put(stage, next, card);
        cutShort();
        if (shown) says.textContent = `Now showing ${titleOf(movie)}`;
      }
      const after = deck.cards[1];
      if (after !== coming) put(next, ...(after ? cardFor(after) : []));
      coming = after;
      next.hidden = !after;
    } else {
      card = null;
      // It is missing for a moment when the person comes back to a genre.
      const name = genre.selectedOptions[0]?.textContent;
      if (error) put(stage, problem(wordsFor(error), again));
      else if (over && deck.genre !== null && name) put(stage, el("div", { class: "card empty", role: "status" }, el("p", {}, `You have been through every ${name} movie.`), el("button", { type: "button", class: "button button-main", onclick: () => void deck.choose(null) }, "Show all genres")));
      else if (over && deck.genre === null) put(stage, el("div", { class: "card empty", role: "status" }, el("p", {}, "You have been through every movie. You can still find one by its title."), el("a", { class: "button button-main", href: "#/movies" }, "Find a movie")));
      else put(stage, loading());
    }
    shown = movie;
  }

  function again(): void {
    if (genre.options.length < 2) loadGenres();
    void deck.fill();
    show();
  }

  // --- Marking ---

  /** Marks the movie that is showing, and lets its card go the way of the mark. */
  function give(mark: Mark): void {
    if (deck.card) leaveWith(mark, () => deck.mark(mark));
  }

  /** The same after a swipe or an arrow key, which shows that the person knows how. */
  function swipe(mark: Mark): void {
    if (deck.card) rememberSwiping();
    give(mark);
  }

  /** Changes the deck, and sends a copy of the old card off over the new one. */
  function leaveWith(mark: Mark | null, change: () => void): void {
    endGuide();
    const from = card;
    change();
    if (!from || from.isConnected || calm() || typeof from.animate !== "function") return;
    const copy = el("div", { class: "movie-card leaving", "aria-hidden": "true" }, ...from.childNodes);
    copy.dataset.mark = mark ?? "";
    stage.append(copy);
    const at = from.style.transform || "none";
    const [x, y] = mark ? WAYS[mark] : [0, 0];
    const to = mark ? `translate(${x * 100}%, ${y * 100}%) rotate(${x * 12}deg)` : "scale(0.96)";
    copy.animate([{ transform: at, opacity: 1 }, { transform: to, opacity: mark ? 0.6 : 0 }], { duration: mark ? 260 : 140, easing: "ease-in" }).finished.then(
      () => copy.remove(),
      () => copy.remove(),
    );
  }

  function moved({ x, y, mark, progress }: Drag): void {
    if (!card) return;
    card.classList.add("held");
    card.style.transform = `translate(${x}px, ${y}px) rotate(${x / 24}deg)`;
    const stamp = card.querySelector<HTMLElement>(".stamp");
    if (!stamp) return;
    stamp.dataset.mark = mark ?? "";
    stamp.textContent = mark && MARK_NAMES[mark];
    stamp.style.opacity = String(progress < 1 ? progress * 0.7 : 1);
  }

  function released(drag: Drag | null): void {
    if (!card) return;
    card.classList.remove("held");
    if (drag?.mark) return swipe(drag.mark);
    card.style.transform = "";
    const stamp = card.querySelector<HTMLElement>(".stamp");
    if (stamp) stamp.style.opacity = "0";
  }

  function onKey(event: KeyboardEvent): void {
    const mark = KEYS[event.key];
    if (!mark || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    // Not while typing, in a window over the page, or while the page asks to sign in again.
    if (event.target instanceof Element && event.target.closest("input, select, textarea")) return;
    if (page.querySelector("dialog") || page.closest("[hidden]")) return;
    event.preventDefault();
    swipe(mark);
  }

  page.append(
    el("div", { class: "genre" }, el("label", { for: genre.id, class: "visually-hidden" }, "Genre"), genre),
    stage,
    el("div", { class: "actions", role: "group", "aria-label": "This movie" }, undo, ...marks, skip),
    el("p", { class: "small keys-hint" }, "Keys: ← not interested, ↑ seen, → want to watch"),
    says,
  );
  deck.onChange = show;
  document.addEventListener("keydown", onKey);
  const sizes = new ResizeObserver(cutShort);
  sizes.observe(stage);
  loadGenres();
  const ready = deck.fill();
  show();
  return {
    title: "Swipe",
    content: [page],
    ready,
    leave: () => {
      deck.onChange = null;
      document.removeEventListener("keydown", onKey);
      sizes.disconnect();
    },
  };
}
