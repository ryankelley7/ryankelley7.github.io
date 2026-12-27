// The page of a party: who is in it, what they all want to watch, its link, and the way to its deck.

import { codeOf, type Known, type Matches, type Movie, type Party, type PartyNews } from "../api";
import { confirmed } from "../dialog";
import { busy, el, land, put, redraw } from "../dom";
import { linkBox } from "../invite-link";
import { matchBox } from "../match-box";
import { matchList, moviesIn } from "../matches";
import { fill, problem, SEEN_IN_PARTY, wordsFor } from "../notices";
import { companyOf, endOf, listed, namesOf } from "../parties";
import { friendAddress, inviteLink } from "../route";
import type { Session, View } from "../session";
import { type Watch, watchParty } from "../watch";

type Whole = Party & Matches;

export function partyPage(session: Session, id: string): View {
  const { api, saver, deck } = session;
  const path = `/parties/${encodeURIComponent(id)}`;
  const title = el("h1", { tabindex: -1 }, "Party");
  const part = el("div", { class: "stack" });
  const says = el("p", { class: "visually-hidden", role: "status" });
  const found = matchList(session);
  /** What shows now, or null before that and once the party is over. */
  let shown: Whole | null = null;
  let link: ReturnType<typeof linkBox> | null = null;
  let inviting: HTMLElement | null = null;
  let watch: Watch | null = null;

  const news = matchBox({
    keep: swipe,
    all: () => {
      news.close();
      const matches = part.querySelector<HTMLElement>('[aria-label="Matches"] h2');
      if (!matches) return land(title);
      matches.tabIndex = -1;
      matches.focus();
    },
    say: (words) => (says.textContent = words),
  });
  const page = el("div", { class: "column page" }, el("a", { href: "#/match", class: "back" }, "Match"), title, says, news.element, part);

  function call(name: string): void {
    title.textContent = name;
    document.title = `${name} – CineVenn`;
  }

  function gone(): void {
    shown = null;
    watch?.stop();
    watch = null;
    news.close();
    // What was picked for the party is no use any more.
    if (deck.company?.id === id) void deck.gather(null);
    call("Party");
    put(part, el("p", {}, "This party is over, or you are no longer in it. Your friends and everything you have marked are as they were."), el("div", { class: "buttons" }, el("a", { class: "button", href: "#/match" }, "Go to Match")));
    land(title);
  }

  function show(party: Whole): void {
    shown = party;
    watch ??= watchParty(session, id, { news: hear, gone });
    const { host, others, matches, almost } = party;
    // The deck may be for people who have left since, or not for one who has joined.
    deck.meet(id, companyOf(id, others));
    const mine = host.id === session.me.id;
    const alone = !others.length;
    call(alone ? "Your party" : `Party with ${namesOf(others)}`);
    const quit = el("button", { type: "button", class: "button", id: "quit", onclick: () => void ask(party) }, mine ? "End party" : "Leave party");
    const start = el("a", { class: alone ? "button" : "button button-main", id: "swipe", href: "#/swipe", onclick: gather }, alone ? "Start swiping" : "Swipe together");
    redraw(
      part,
      el("p", { class: "small" }, `${mine ? "You" : host.name} started it. It ends ${endOf(party)}.`),
      alone && el("p", {}, "Nobody else is here yet. Send your friends the link below. Whoever opens it and signs in is in the party, and shows up here by themselves."),
      alone && invite(party),
      alone && el("p", {}, "You can start swiping already. What each of you has marked counts as soon as they join."),
      el("div", { class: "buttons" }, start),
      ...(alone ? [] : found({ matches, almost })),
      !alone && company(others),
      !alone && invite(party),
      el("div", { class: "buttons end" }, quit),
    );
  }

  // --- The link ---

  /** Whoever started the party can send its link. The same part stays when the page is drawn again, with what it says and with the focus. */
  function invite({ invite: code }: Party): HTMLElement | null {
    if (code === undefined) return null;
    link ??= linkBox({ label: "Link to this party", link: () => inviteLink(shown?.invite ?? code), text: "Let's find a movie to watch together. Join my party on CineVenn:" });
    // It is another one once somebody was removed as a friend.
    link.update();
    return (inviting ??= el("section", { "aria-label": "Invite someone" }, el("h2", {}, "Invite someone"), link.element, el("p", { class: "small" }, SEEN_IN_PARTY)));
  }

  // --- Who is in it ---

  const errors = el("div");
  const company = (others: Known[]) =>
    el(
      "section",
      { "aria-label": "In this party" },
      el("h2", {}, "In this party"),
      el("ul", { class: "people", "aria-label": "In this party" }, ...others.map(personRow)),
      errors,
      others.some(({ id }) => !session.isFriend(id)) && el("p", { class: "small" }, "Friends stay after the party. They see each other's Want and Seen lists."),
    );

  function personRow(other: Known): HTMLElement {
    const { me } = session;
    if (session.isFriend(other.id)) return el("li", {}, el("a", { href: friendAddress(other.id), id: `person-${other.id}` }, el("span", {}, other.name, el("span", { class: "small" }, "Your friend"))));
    const hasAsked = me.requests?.some(({ id }) => id === other.id);
    const isAsked = me.asked?.some(({ id }) => id === other.id);
    const add = el("button", { type: "button", class: "button", id: `add-${other.id}`, "aria-label": `${hasAsked ? "Accept" : "Add"} ${other.name}`, onclick: () => void busy(add, () => befriend(other, hasAsked === true)).then(() => land(title)) }, hasAsked ? "Accept" : "Add friend");
    return el(
      "li",
      { class: "person" },
      el("span", {}, other.name, (hasAsked || isAsked || other.username) && el("span", { class: "small" }, hasAsked ? "Wants to be your friend" : isAsked ? "You asked them to be friends" : `@${other.username}`)),
      !isAsked && add,
    );
  }

  async function befriend(other: Known, hasAsked: boolean): Promise<void> {
    put(errors);
    const { id, name } = other;
    const say = (words: string) => put(errors, problem(words));
    try {
      if (!hasAsked) await session.ask({ id });
      else if (!(await session.accept(other))) say(`${name} has taken their request back.`);
    } catch (error) {
      say(codeOf(error) === "not-found" ? `${name} is no longer in this party.` : wordsFor(error));
    }
  }

  // --- The deck ---

  /** The Swipe page opens with the party's deck, which goes on where it was. */
  function gather(): void {
    if (shown && deck.company?.id !== id) void deck.gather(companyOf(id, shown.others));
  }
  function swipe(): void {
    gather();
    location.hash = "#/swipe";
  }

  // --- Ending it ---

  async function ask(party: Party): Promise<void> {
    const words = "Your friends and everything you have marked stay as they are.";
    const mine = party.host.id === session.me.id;
    const sure = await confirmed(page, mine ? { title: "End this party?", words: `It ends for everyone in it. ${words}`, action: "End party" } : { title: "Leave this party?", words: `The others go on without you. ${words}`, action: "Leave party" });
    const quit = document.getElementById("quit");
    if (!sure || !(quit instanceof HTMLButtonElement)) return;
    await busy(quit, async () => {
      if (!(await session.quit(party))) return;
      if (deck.company?.id === id) void deck.gather(null);
      if (part.isConnected) location.replace("#/match");
    });
  }

  // --- What is new ---

  const get = () =>
    // The matches depend on the person's own marks too.
    saver
      .read(() => api<Whole>("GET", path))
      .catch((error: unknown) => {
        if (codeOf(error) === "not-found") return null;
        throw error;
      });
  const whatIs = (others: Known[], matches: number[]) => JSON.stringify([others.map(({ id }) => id), [...matches].sort((one, two) => one - two)]);

  /** Draws the page again when it says something else now. Resolves to false when that can't be read. */
  async function renew({ others, matches }: PartyNews): Promise<boolean> {
    if (!shown || whatIs(others, matches) === whatIs(shown.others, shown.matches.map((movie) => movie.id))) return true;
    const now = await get().catch(() => undefined);
    if (now === undefined) return false;
    if (part.isConnected) draw(now);
    return true;
  }

  async function hear(now: PartyNews, fresh: Movie[], party: Whole | null): Promise<boolean> {
    const names = now.others.filter(({ id }) => !shown?.others.some((other) => other.id === id)).map(({ name }) => name);
    if (party) show(party);
    else if (!(await renew(now))) return false;
    if (names.length) says.textContent = `${listed(names)} joined the party.`;
    if (fresh.length) news.tell(fresh, now.others);
    return true;
  }

  const draw = (party: Whole | null) => (party ? show(party) : gone());
  const load = () => fill<Whole | null>(part, { load: get, show: draw, movies: (party) => (party ? moviesIn(party) : []) });
  return {
    title: "Party",
    content: [page],
    ready: load(),
    update: () => void load(),
    // Somebody in it may be a friend now, or none any more.
    news: () => shown && show(shown),
    leave: () => watch?.stop(),
  };
}
