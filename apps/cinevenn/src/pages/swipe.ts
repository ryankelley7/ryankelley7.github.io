import type { Card, Kind, Mark, Movie } from "../api";
import { openDialog } from "../dialog";
import { el, newId, put, redraw } from "../dom";
import { draggable, type Drag } from "../drag";
import { swipeGuide } from "../guide";
import { ICONS } from "../icons";
import { matchBox } from "../match-box";
import { facts, poster } from "../movie";
import { loading, MARK_NAMES, problem, titleOf, wordsFor } from "../notices";
import { companyOf } from "../parties";
import { knowsSwiping, rememberSwiping } from "../remembered";
import { partyAddress } from "../route";
import type { Session, View } from "../session";
import { type Watch, watchParty } from "../watch";

const KEYS: Record<string, Kind> = { ArrowRight: "want", ArrowLeft: "no", ArrowUp: "seen" };
/** What the same buttons, keys and swipes say about a movie that was just marked as seen. */
const ANSWERS = { no: "disliked", seen: "neutral", want: "liked" } as const;
/** Where a card goes with each mark, in card widths and heights. A skipped card just fades. */
const WAYS: Record<Kind, [number, number]> = { want: [1.3, 0.1], no: [-1.3, 0.1], seen: [0, -1.2] };

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function swipePage(session: Session): View {
  const { deck } = session;
  const stage = el("div", { class: "stage" });
  const says = el("p", { class: "visually-hidden", role: "status" });
  const top = el("h1", { class: "visually-hidden", tabindex: -1 }, "Swipe");
  const page = el("div", { class: "column swipe" }, top);
  /** Does something that takes a part of the page away. If that had the focus, the keys go on from the top. */
  function without(part: HTMLElement | null, change: () => void): void {
    const focused = part?.contains(document.activeElement);
    change();
    if (focused) top.focus({ preventScroll: true });
  }

  // --- The genres ---

  const genre = el("select", { class: "field", id: newId("genre"), onchange: () => pick(Number(genre.value) || null) }, el("option", { value: "" }, "All genres"));
  function pick(id: number | null): void {
    watch?.awake();
    void deck.choose(id);
  }
  function loadGenres(): void {
    session.genres().then(
      (all) => {
        put(genre, el("option", { value: "" }, "All genres"), ...all.map(({ id, name }) => el("option", { value: id }, name)));
        // They can come when another page shows already.
        if (deck.onChange === show) show();
      },
      // The deck says what is wrong. Its own button tries this again too.
      () => undefined,
    );
  }

  // --- The party that the deck is for ---

  const company = el("div", { class: "company", hidden: true });
  /** What it says now, so that it is drawn again only when that is something else. */
  let said = "";
  /** How many matches the party has, or null until the page knows. */
  let matches: number | null = null;
  function showCompany(): void {
    const { company: party, ended } = deck;
    follow(party?.id ?? null);
    const now = party ? JSON.stringify([party, matches]) : ended ? "ended" : "";
    if (now === said) return;
    said = now;
    company.hidden = !now;
    if (party) {
      const who = party.names ? `Party with ${party.names}` : party.people === undefined ? "Your party" : "Waiting for others";
      redraw(
        company,
        el("a", { href: partyAddress(party.id), id: "party", class: "company-names" }, el("span", {}, who), matches !== null && party.names !== "" && el("span", { class: "count" }, matches === 1 ? "1 match" : `${matches} matches`)),
        el("button", { type: "button", class: "button", id: "alone", onclick: () => without(company, () => void deck.gather(null)) }, "Just me"),
      );
    } else without(company, () => put(company, ended && el("p", { role: "status" }, "That party is over for you."), ended && el("button", { type: "button", class: "button", onclick: () => deck.settle() }, "OK")));
  }

  const news = matchBox({
    keep: () => without(news.element, () => news.close()),
    all: () => {
      if (followed) location.hash = partyAddress(followed);
    },
    say: (words) => (says.textContent = words),
  });
  let followed: string | null = null;
  let watch: Watch | null = null;
  /** Hears of what happens in this party for as long as the deck is for it. */
  function follow(id: string | null): void {
    if (id === followed) return;
    watch?.stop();
    news.close();
    followed = id;
    matches = null;
    watch =
      id === null
        ? null
        : watchParty(session, id, {
            news: (now, fresh) => {
              matches = now.matches.length;
              // The strip shows that by itself only when the people are others too.
              deck.meet(id, companyOf(id, now.others));
              showCompany();
              if (fresh.length) news.tell(fresh, now.others);
            },
            gone: () => deck.meet(id, null),
          });
  }

  // --- The buttons ---

  /** It keeps the focus while it can't be used, which a disabled button would lose. */
  function button(press: () => void): HTMLButtonElement {
    const made = el("button", { type: "button" });
    made.addEventListener("click", () => made.getAttribute("aria-disabled") !== "true" && press());
    return made;
  }
  function label(made: HTMLElement, look: keyof typeof ICONS, name: string): void {
    made.className = `action action-${look}`;
    put(made, ICONS[look](), el("span", {}, name));
  }
  const ways = (["no", "seen", "want"] as const).map((way) => [way, button(() => give(way))] as const);
  const undo = button(() => {
    watch?.awake();
    deck.undo();
  });
  const skip = button(() => leaveWith(null, () => (deck.asking ? deck.leaveUnsaid() : deck.skip())));
  label(undo, "undo", "Undo");
  label(skip, "skip", "Skip");
  const actions = el("div", { class: "actions", role: "group" }, undo, ...ways.map(([, made]) => made), skip);
  const hint = el("p", { class: "small keys-hint" });

  /** What a button, a key or a swipe means now: a mark, or the answer to how the movie was. */
  const meant = (way: Kind): Mark => (deck.asking ? ANSWERS[way] : way);
  let labelled = "";
  function labelWays(): void {
    const question = deck.asking ? "How was it?" : "This movie";
    if (question === labelled) return;
    labelled = question;
    actions.setAttribute("aria-label", question);
    const [left, up, right] = ways.map(([way, made]) => {
      const mark = meant(way);
      label(made, mark, MARK_NAMES[mark]);
      return MARK_NAMES[mark].toLowerCase();
    });
    hint.textContent = `Keys: ← ${left}, ↑ ${up}, → ${right}`;
  }

  // --- The card ---

  /** The person swipes for others too. Then a card gives no reason, also one that was dealt before they came. */
  const together = () => !!deck.company?.people;
  /** Says which of the person's own movies this one comes from. */
  const reason = ({ because }: Card) => because && !together() && el("p", { class: "because" }, `Because you ${because.mark === "liked" ? "liked" : "want to watch"} ${because.title}`);

  function cardFor(movie: Card): HTMLElement[] {
    const words = el("p", { class: "overview" }, movie.overview);
    const more = el("button", { type: "button", class: "more", hidden: true, onclick: () => openDialog(page, titleOf(movie), facts(movie), el("p", {}, movie.overview), el("form", { method: "dialog", class: "buttons" }, el("button", { class: "button" }, "Close"))) }, "More");
    return [poster(movie, "card"), el("div", { class: "card-text" }, el("h2", {}, titleOf(movie)), facts(movie), reason(movie), movie.overview !== "" && el("div", { class: "overview-box" }, words, more), el("p", { class: "question" }, "How was it?"))];
  }

  /** Shows how to swipe, on every card until the first mark or skip of this visit. */
  let guide = knowsSwiping() ? null : swipeGuide(() => {
    rememberSwiping();
    endGuide();
  });
  function endGuide(): void {
    without(guide, () => guide?.remove());
    guide = null;
  }

  let shown: Movie | null = null;
  /** What it said last to whoever can't see the card. */
  let told = "";
  let card: HTMLElement | null = null;
  /** The card's, which says what is about to happen while it moves. */
  let stamp!: HTMLElement;
  /** The card below it, so that its poster is there by the time it is its turn. */
  const next = el("div", { class: "movie-card next-card", "aria-hidden": "true" });
  let coming: Movie | undefined;

  /** Offers the rest of a description that is cut short. */
  function cutShort(): void {
    const words = card?.querySelector(".overview");
    const more = card?.querySelector<HTMLElement>(".more");
    if (words && more) more.hidden = words.scrollHeight <= words.clientHeight + 1;
  }
  /** How much of it shows depends on the screen, and on what else is there, such as the guide or the news of a match. */
  const sizes = new ResizeObserver(cutShort);

  function show(): void {
    const { showing: movie, error, over } = deck;
    for (const made of [...ways.map(([, made]) => made), skip]) made.setAttribute("aria-disabled", String(!movie));
    undo.setAttribute("aria-disabled", String(!deck.canUndo));
    genre.value = String(deck.genre ?? "");
    showCompany();
    labelWays();
    if (movie) {
      if (movie !== shown || !card?.isConnected) {
        stamp = el("p", { class: "stamp", "aria-hidden": "true" });
        card = el("article", { class: "movie-card" }, ...(movie === coming ? next.childNodes : cardFor(movie)), stamp);
        if (movie === coming) coming = undefined;
        // It names the marks, not the answers to the question.
        if (guide && !deck.asking) card.querySelector(".card-text")?.before(guide);
        draggable(card, moved, released);
        put(stage, next, card);
        sizes.disconnect();
        for (const words of card.querySelectorAll(".overview")) sizes.observe(words);
      }
      // The next card can be one of those too.
      if (together()) for (const line of stage.querySelectorAll(".because")) line.remove();
      const asks = card.classList.toggle("asks", deck.asking !== null);
      cutShort();
      const news = asks ? `How was ${titleOf(movie)}?` : `Now showing ${titleOf(movie)}.`;
      if (news !== told && (asks || told)) says.textContent = news;
      told = news;
      const after = deck.cards[asks ? 0 : 1];
      if (after !== coming) put(next, ...(after ? cardFor(after) : []));
      coming = after;
      next.hidden = !after;
    } else {
      card = null;
      if (told) says.textContent = told = "";
      // It is missing for a moment when the person comes back to a genre.
      const name = genre.selectedOptions[0]?.textContent;
      if (error) put(stage, problem(wordsFor(error), again));
      else if (over && deck.genre !== null && name) put(stage, el("div", { class: "card empty", role: "status" }, el("p", {}, `You have been through every ${name} movie.`), el("button", { type: "button", class: "button button-main", onclick: () => pick(null) }, "Show all genres")));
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

  /** Marks the movie that is showing, or says how it was, and lets its card go that way. After Seen it stays for the question. */
  function give(way: Kind): void {
    if (!deck.showing) return;
    const { asking } = deck;
    leaveWith(way, () => (asking ? deck.rate(ANSWERS[way]) : deck.mark(way)));
    if (!asking && way === "want") watch?.soon();
  }

  /** The same after a swipe or an arrow key, which shows that the person knows how. */
  function swipe(way: Kind): void {
    if (deck.showing) rememberSwiping();
    give(way);
  }

  /** Changes the deck, and sends a copy of the old card off over the new one. */
  function leaveWith(mark: Kind | null, change: () => void): void {
    endGuide();
    watch?.awake();
    const from = card;
    change();
    if (!from || from.isConnected || calm() || typeof from.animate !== "function") return;
    const copy = el("div", { class: `${from.className} leaving`, "aria-hidden": "true" }, ...from.childNodes);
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

  /** What the buttons said when the card was picked up. */
  let heldFor = "";
  function moved({ x, y, mark, progress }: Drag): void {
    if (!card) return;
    if (!card.matches(".held")) heldFor = labelled;
    card.classList.add("held");
    card.style.transform = `translate(${x}px, ${y}px) rotate(${x / 24}deg)`;
    stamp.dataset.mark = mark ?? "";
    stamp.textContent = mark && MARK_NAMES[meant(mark)];
    stamp.style.opacity = String(progress < 1 ? progress * 0.7 : 1);
  }

  function released(drag: Drag | null): void {
    const from = card;
    if (!from) return;
    from.classList.remove("held");
    // When the question goes in the middle of a swipe, because Seen could not be saved, that swipe says nothing.
    if (drag?.mark && heldFor === labelled) swipe(drag.mark);
    // It lies there again after a swipe that was too short, and for the question after Seen.
    if (card !== from) return;
    from.style.transform = "";
    stamp.style.opacity = "0";
  }

  function onKey(event: KeyboardEvent): void {
    const mark = KEYS[event.key];
    if (!mark || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    // Not while typing, in a window over the page, or while the page asks to sign in again.
    if (event.target instanceof Element && event.target.closest("input, select, textarea")) return;
    if (page.querySelector("dialog:modal") || page.closest("[hidden]")) return;
    event.preventDefault();
    swipe(mark);
  }

  page.append(
    company,
    el("div", { class: "genre" }, el("label", { for: genre.id, class: "visually-hidden" }, "Genre"), genre),
    news.element,
    stage,
    actions,
    hint,
    says,
  );
  deck.onChange = show;
  document.addEventListener("keydown", onKey);
  loadGenres();
  const ready = deck.fill();
  show();
  return {
    title: "Swipe",
    content: [page],
    ready,
    leave: () => {
      deck.onChange = null;
      watch?.stop();
      document.removeEventListener("keydown", onKey);
      sizes.disconnect();
    },
  };
}
