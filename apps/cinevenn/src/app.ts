// The frame of the page: who is signed in, which page shows, and the bar that leads to the others.

import { type Api, codeOf, createApi, type Invite, type Me, PATIENCE } from "./api";
import type { Setup } from "./config";
import { type Child, el, put } from "./dom";
import { hasLink, isWhole, withInvite, withoutLink } from "./email-link";
import { ICONS } from "./icons";
import { loading, problem, wordsFor } from "./notices";
import { DEAD_LINK, finishPage, wordsForLink } from "./pages/finish";
import { friendPage } from "./pages/friend";
import { friendsPage } from "./pages/friends";
import { invitePage } from "./pages/invite";
import { joinPage, type Used } from "./pages/join";
import { matchPage } from "./pages/match";
import { moviesPage } from "./pages/movies";
import { partyPage } from "./pages/party";
import { swipePage } from "./pages/swipe";
import { tastePage } from "./pages/taste";
import { welcomePage } from "./pages/welcome";
import { isRemembered, remember, rememberSentTo, sentTo } from "./remembered";
import { isPlain, readRoute, type Route, tasteAddress } from "./route";
import { createSession, type Session, type View } from "./session";
import { type Person, SignInError, type SignIn } from "./signin";
import { signInControl } from "./signin-control";

export interface Env {
  /** Null while the live addresses are missing. */
  setup: Setup | null;
  /** Brings in Firebase, which is too large to wait for. */
  loadSignIn: (setup: Setup) => Promise<SignIn>;
  fetch: typeof fetch;
  /** Loads the whole page again. */
  reload: () => void;
}

const PAGES = [
  ["swipe", "Swipe"],
  ["movies", "My movies"],
  ["friends", "Friends"],
  ["match", "Match"],
] as const;

/** The page in the bar that a page without a place there belongs to. */
const PARENTS: Partial<Record<Route["page"], string>> = { friend: "friends", party: "match", taste: "movies" };

function pageFor(route: Route, session: Session): View {
  switch (route.page) {
    case "swipe":
      return swipePage(session);
    case "movies":
      return moviesPage(session);
    case "friends":
      return friendsPage(session);
    case "friend":
      return friendPage(session, route.id);
    case "match":
      return matchPage(session);
    case "party":
      return partyPage(session, route.id);
    case "taste":
      return tastePage(session, route.party);
    case "invite":
      return invitePage(session, route.code);
  }
}

/** A page of one short text, such as an error. */
const plain = (...content: Child[]) => el("div", { class: "column page" }, ...content);

export function startApp(main: HTMLElement, env: Env): void {
  // What could not be saved, on top of every page.
  const troubles = el("div", { class: "column troubles" });
  const view = el("div", { class: "view" });
  const app = el("div", { class: "app" }, troubles, view);
  // Asks to sign in again in the place of the app, which stays as it is behind it.
  const gate = el("div", { class: "gate", hidden: true });
  put(main, app, gate);
  const links = PAGES.map(([page, name]) => el("a", { href: `#/${page}`, "data-page": page }, ICONS[page](), el("span", {}, name)));
  const bar = el("nav", { class: "bar", "aria-label": "CineVenn" }, ...links);
  // How many people ask to be friends, next to the name of the page that has them.
  const badge = el("span", { class: "badge" });
  links.find((link) => link.dataset.page === "friends")?.append(badge);
  function showRequests(): void {
    const count = session?.me.requests?.length ?? 0;
    put(badge, count > 0 && String(count), count > 0 && el("span", { class: "visually-hidden" }, count === 1 ? " request" : " requests"));
  }

  const loaded = env.setup && env.loadSignIn(env.setup);
  let signIn: SignIn | null = null;
  /** Whose page this is: whoever signed in last, also once that has expired. */
  let who: Person | null = null;
  let api: Api | null = null;
  let session: Session | null = null;
  /** Whether the person is being asked to join. */
  let joining = false;
  /** The page of the app that shows. */
  let page: View | null = null;
  /** The sign-in link that the page was opened with, until someone is signed in or it turns out not to work. */
  let link: string | null = null;
  /** Whether the page is signing in with it, or asks for the address it was sent to. */
  let finishing = false;
  /** The id of whoever signed in on this page last. Anyone else is here from before, or from another tab. */
  let mine: string | undefined;
  /** Goes up whenever someone else signs in or out, so that late answers can be told apart. */
  let turn = 0;
  /** Goes up whenever a try to let the person in begins or is over, so that its late answers can be told apart. */
  let attempt = 0;

  /** The page that shows lets go of what it shares with the others, such as the deck. */
  function leave(): void {
    page?.leave?.();
    page = null;
  }

  function show(name: string, title: string, ...content: Child[]): void {
    leave();
    app.dataset.page = name;
    document.title = title ? `${title} – CineVenn` : "CineVenn";
    put(view, ...content);
    scrollTo(0, 0);
  }

  function showTroubles(): void {
    const all = session?.troubles.all ?? [];
    const words = all.length > 1 ? `${all.length} changes could not be saved. The last one: ${all.at(-1)?.words}` : all[0]?.words;
    const shown = words && problem(words, () => void saveAgain());
    if (shown) shown.append(el("button", { type: "button", class: "button", onclick: () => session?.troubles.clear() }, "Dismiss"));
    put(troubles, session?.saver.slow && el("p", { class: "notice notice-warning", role: "status" }, "Your connection is slow. Keep this page open until your marks are saved."), shown);
  }

  /** Tries again to save what could not be saved, and lets the page show what has come of that. */
  async function saveAgain(): Promise<void> {
    if (!session) return;
    const { saver, troubles } = session;
    const before = saver.saved;
    troubles.retry();
    await saver.idle(true);
    if (saver.saved > before) page?.update?.();
  }

  // --- Who is signed in ---

  /** Follows who is signed in: after a sign-in on this page, and after a change in another tab. `cleared` is for `askAgain`. */
  function follow(cleared = false): void {
    const now = signIn?.person;
    if (!now) {
      // Without a sign-in to remember it was ended on purpose, in this tab or another one. Otherwise it has expired, maybe before this visit.
      if (isRemembered() && (who || !link)) askAgain(cleared);
      else if (link) void finish(link);
      else welcome();
      return;
    }
    remember(true);
    rememberSentTo(null);
    dropLink();
    if (now.uid === who?.uid) return openGate();
    who = now;
    startOver();
    void enter();
  }

  /** Goes on after a sign-in on this page. `cleared` is for `askAgain`. */
  function signedIn(cleared = false): void {
    follow(cleared);
    mine = who?.uid;
  }

  /** Forgets everything about whoever was signed in before. */
  function startOver(): void {
    turn += 1;
    attempt += 1;
    api = null;
    session = null;
    joining = false;
    bar.remove();
    showTroubles();
    openGate(new SignInError("failed"));
  }

  /** The ways to sign in. `email` is what the field for a link starts with, and `trouble` says why the last link didn't work. */
  const control = (email = "", trouble = "") => (loaded ? signInControl({ loaded, email: email || sentTo(), trouble, signedIn, reload: env.reload }) : el("p", { class: "notice notice-warning" }, "CineVenn isn't open yet."));

  let welcomed: HTMLElement | null = null;
  /** `trouble` says why a sign-in link didn't work, and `email` is the address that was typed for it. */
  function welcome(trouble = "", email = ""): void {
    // It stays when it is showing already, with whatever was typed into it.
    if (!who && welcomed?.isConnected) return;
    who = null;
    startOver();
    welcomed = welcomePage({ invited: readRoute(location.hash).page === "invite", control: control(email, trouble) });
    show("welcome", "", welcomed);
  }

  // --- A sign-in link ---

  /** Signs in with the link that the page was opened with. Another browser has to ask who it was sent to. */
  async function finish(opened: string): Promise<void> {
    if (finishing) return;
    finishing = true;
    if (!isWhole(opened)) return giveUp(DEAD_LINK);
    const email = sentTo();
    if (email) show("plain", "", plain(loading("Signing you in…")));
    const trouble = email && (await signInWith(email));
    if (link) show("plain", "Finish signing in", finishPage({ email: trouble ? email : "", trouble, finish: signInWith, otherWay: () => giveUp() }));
  }

  /** Resolves with what went wrong when the link can be tried again, and otherwise shows the next page. */
  async function signInWith(email: string): Promise<string> {
    if (!link) return "";
    try {
      await (signIn as SignIn).openLink(email, link);
    } catch (error) {
      // Someone has signed in meanwhile, in another way or another tab.
      if (!link) return "";
      if (!(error instanceof SignInError && error.problem === "dead-link")) return wordsForLink(error, email);
      giveUp(DEAD_LINK, email);
      return "";
    }
    signedIn();
    return "";
  }

  /** Goes on without the link. */
  function giveUp(trouble = "", email = ""): void {
    dropLink();
    // Nobody is signed in, so no sign-in can be said to have expired.
    remember(false);
    welcome(trouble, email);
  }

  /** Takes the link out of the address, so that loading or sharing the page doesn't try it again. */
  function dropLink(): void {
    finishing = false;
    if (!link) return;
    link = null;
    history.replaceState(history.state, "", withoutLink(location.href));
  }

  // --- The sign-in has expired ---

  /** The requests that wait until the same person has signed in again. */
  const waiting: { resolve: () => void; reject: (error: unknown) => void }[] = [];
  /** What had the focus before the page asked. */
  let focused: Element | null = null;

  /** `cleared` says that the API refused someone new right after they signed in, because their address had an account from before (E20 in SPEC.md). */
  function askAgain(cleared = false): void {
    // It stays when it is showing already, unless the API's answer has brought a better reason.
    if (!gate.hidden && !cleared) return;
    const why = cleared
      ? "Somebody signed in with this address before and didn't join. In case that wasn't you, it was cleared. Sign in again to start fresh."
      : `Your sign-in has expired. Sign in again to go on${session ? " where you were" : ""}.`;
    // An open window keeps everything beside it from being used. Closing it gives the focus back.
    for (const dialog of app.querySelectorAll("dialog")) dialog.close();
    if (gate.hidden) focused = document.activeElement;
    const title = el("h1", { tabindex: -1 }, "Sign in again");
    put(gate, plain(title, el("p", {}, why), control(who?.email)));
    gate.hidden = false;
    app.hidden = true;
    bar.hidden = true;
    title.focus();
  }

  /** Goes on with the page, and with the requests that waited unless `refused` says why they can't. */
  function openGate(refused?: SignInError): void {
    for (const { resolve, reject } of waiting.splice(0)) {
      if (refused) reject(refused);
      else resolve();
    }
    if (gate.hidden) return;
    gate.hidden = true;
    put(gate);
    app.hidden = false;
    bar.hidden = false;
    if (!refused && focused instanceof HTMLElement) focused.focus({ preventScroll: true });
  }

  /** `refused` says that the API didn't take the sign-in. */
  async function expired(refused: boolean): Promise<void> {
    // Someone new needs an account that this sign-in makes (E20 in SPEC.md). Right after Google's window it can
    // be made without asking them for anything. Whoever isn't signed in any more has to do that themselves.
    const isMine = mine === who?.uid;
    const cleared = refused && isMine && !session;
    if (!session && (await signIn?.again())) return signedIn(cleared);
    return new Promise((resolve, reject) => {
      waiting.push({ resolve, reject });
      askAgain(cleared);
      // Firebase may still take it for a good one. Then a sign-in link would be left alone in another tab. A tab that only
      // follows another one leaves that to it, because the other one may be signing in once more.
      if (session || isMine) signIn?.signOut().catch(() => undefined);
    });
  }

  // --- Getting in ---

  /** The API, as the person who is signed in now. No request is ever sent as someone who signs in later. */
  function connect(): Api {
    const mine = turn;
    const still = () => {
      if (mine !== turn) throw new SignInError("failed");
    };
    return createApi({
      base: env.setup?.api ?? "",
      token: async () => {
        still();
        const token = await (signIn as SignIn).token();
        still();
        return token;
      },
      expired: async (refused) => {
        still();
        await expired(refused);
      },
      fetch: env.fetch,
    });
  }

  /** Begins to let the person in, in place of any try before. What this returns says whether that is over. */
  function tryAnew(): () => boolean {
    const mine = (attempt += 1);
    return () => mine !== attempt;
  }

  async function enter(): Promise<void> {
    const over = tryAnew();
    joining = false;
    api = connect();
    show("plain", "", plain(loading()));
    try {
      const me = await api<Me>("GET", who?.old ? "/me?account=old" : "/me");
      if (!over()) begin(me);
    } catch (error) {
      if (over()) return;
      if (codeOf(error) === "invite-needed") await newcomer();
      else show("plain", "", plain(problem(wordsFor(error), () => void enter())));
    }
  }

  /** Whoever is signed in has no account yet. They can join with an invite or without one. */
  async function newcomer(): Promise<void> {
    if (!api) return;
    const over = tryAnew();
    joining = true;
    const mine = turn;
    const address = location.hash;
    const route = readRoute(address);
    let from: Invite | null = null;
    /** Goes on with someone who has joined, unless they signed out since, or are in already. */
    const joined = (me: Me, by: Used) => {
      if (mine !== turn || session) return;
      // An invite that has connected nobody still has to be asked about: this one, when they joined with
      // another one in another tab, or one that they opened here meanwhile.
      const party = from?.party;
      const used = !from || by === "dropped" || (party ? by === "used" : me.friends.some(({ id }) => id === from?.id));
      const settled = used && address === location.hash;
      // The questions about taste come first, and lead on to the party that the invite was for.
      if (settled) history.replaceState(null, "", me.taste ? "#/swipe" : party && by === "used" ? tasteAddress(party.id) : "#/taste");
      begin(me);
    };
    const options = { api, suggested: who?.name ?? "", joined };
    const ask = (invite: { code: string; from: Invite } | null, dead = false) => show("plain", "Join", joinPage({ ...options, invite, dead }), account());
    if (route.page !== "invite") return ask(null);
    show("plain", "", plain(loading()));
    try {
      from = await api<Invite>("GET", `/invites/${encodeURIComponent(route.code)}`);
      if (!over()) ask({ code: route.code, from });
    } catch (error) {
      if (over()) return;
      if (codeOf(error) === "invite-invalid") ask(null, true);
      else show("plain", "", plain(problem(wordsFor(error), () => void newcomer())));
    }
  }

  /** Says who is signed in, for someone who joined with another address or picked the wrong Google account. */
  function account(): HTMLElement {
    const words = "An account belongs to the email address it was made with. If you joined with another one, sign out and use that.";
    return el("div", { class: "column account" }, el("p", { class: "small" }, el("strong", {}, `Signed in as ${who?.email ?? ""}`), el("br"), words), el("button", { type: "button", class: "button", onclick: () => void signOut() }, "Sign out"));
  }

  async function signOut(): Promise<void> {
    remember(false);
    await signIn?.signOut();
    follow();
  }

  /** Opens the app. */
  function begin(me: Me): void {
    attempt += 1;
    joining = false;
    session = createSession({ api: api as Api, me, email: who?.email ?? "", signOut });
    // Whoever comes to the app itself is asked once. Every other address opens what it names.
    if (!me.taste && isPlain(location.hash)) history.replaceState(null, "", "#/taste");
    session.troubles.onChange = session.saver.onSlow = showTroubles;
    const mine = turn;
    session.onNews = () => {
      if (mine !== turn) return;
      showRequests();
      page?.news?.();
    };
    showRequests();
    // The bar comes with the first page, once that has something to show.
    void open().finally(() => mine === turn && document.body.prepend(bar));
  }

  // --- The pages ---

  async function open(): Promise<void> {
    if (!session) return;
    const route = readRoute(location.hash);
    // Before the next one takes the same things, which can be the same page once more.
    leave();
    const next = pageFor(route, session);
    show(route.page, next.title, ...next.content);
    page = next;
    for (const link of links) {
      if (link.dataset.page === route.page) link.setAttribute("aria-current", "page");
      else if (link.dataset.page === PARENTS[route.page]) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    }
    await next.ready;
  }

  addEventListener("hashchange", () => {
    if (session) {
      void open();
      view.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
    } else if (joining) void enter();
    else if (!who && welcomed) {
      welcomed = null;
      welcome();
    }
  });

  // Somebody may have asked to be friends, or accepted, while the page was out of sight.
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) session?.refresh().catch(() => undefined);
  });

  // --- The start ---

  const address = withInvite(location.href);
  if (address !== location.href) history.replaceState(history.state, "", address);
  if (loaded && hasLink(address)) link = address;
  if (loaded && (link || isRemembered())) show("plain", "", plain(loading()));
  else welcome();
  if (!loaded) return;
  const slow = setTimeout(() => !welcomed && show("plain", "", plain(problem(wordsFor(null), env.reload, "Reload"))), PATIENCE);
  loaded
    .then(
      (ready) => {
        signIn = ready;
        ready.onChange(follow);
        follow();
      },
      () => !welcomed && show("plain", "", plain(problem(wordsFor(null), env.reload, "Reload"))),
    )
    .finally(() => clearTimeout(slow));
}
