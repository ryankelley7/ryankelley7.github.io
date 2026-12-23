// The frame of the page: who is signed in, which page shows, and the bar that leads to the others.

import { type Api, codeOf, createApi, type Invite, type Me } from "./api";
import type { Setup } from "./config";
import { type Child, el, put } from "./dom";
import { loading, problem, wordsFor } from "./notices";
import { joinPage } from "./pages/join";
import { moviesPage } from "./pages/movies";
import { swipePage } from "./pages/swipe";
import { welcomePage } from "./pages/welcome";
import { readRoute } from "./route";
import { createSession, type Session, type View } from "./session";
import type { SignIn } from "./signin";
import { signInControl } from "./signin-control";

export interface Env {
  /** Null while the live addresses are missing. */
  setup: Setup | null;
  /** Brings in Firebase, which is too large to wait for. */
  loadSignIn: (setup: Setup) => Promise<SignIn>;
  fetch: typeof fetch;
}

const PAGES = [
  ["swipe", "Swipe"],
  ["movies", "My movies"],
  ["friends", "Friends"],
  ["match", "Match"],
] as const;

export function startApp(main: HTMLElement, env: Env): void {
  const view = el("div", { class: "view" });
  // Asks to sign in again in the place of the page, which stays as it is behind it.
  const gate = el("div", { class: "gate", hidden: true });
  put(main, view, gate);
  const bar = el("nav", { class: "bar", "aria-label": "CineVenn" }, ...PAGES.map(([page, name]) => el("a", { href: `#/${page}`, "data-page": page }, name)));

  let signIn: SignIn | null = null;
  let api: Api | null = null;
  let session: Session | null = null;
  /** Whom the page is for: the account that signed in last. */
  let uid: string | null = null;
  let leave: (() => void) | undefined;
  /** The requests that wait until the person has signed in again. */
  let again: { done: Promise<void>; resolve: () => void } | null = null;

  function show(title: string, ...content: Child[]): void {
    leave?.();
    leave = undefined;
    document.title = title ? `${title} – CineVenn` : "CineVenn";
    put(view, ...content);
  }

  // --- Signed out ---

  function welcome(): void {
    bar.remove();
    show("", welcomePage({ invited: readRoute(location.hash).page === "invite", control: signInControl(signIn, follow) }));
  }

  /** Follows who is signed in: after a sign-in on this page, and when something changed in another tab. */
  function follow(): void {
    const now = signIn?.person?.uid ?? null;
    if (now === null) {
      if (session) askAgain();
      else {
        uid = null;
        welcome();
      }
    } else if (now !== uid) {
      uid = now;
      session = null;
      openGate();
      void enter();
    } else openGate();
  }

  // --- The sign-in has expired ---

  function askAgain(): void {
    if (!gate.hidden) return;
    put(
      gate,
      el(
        "div",
        { class: "column page" },
        el("h1", { tabindex: -1 }, "Sign in again"),
        el("p", {}, "You were signed out. Sign in again to go on where you were."),
        signInControl(signIn, follow),
      ),
    );
    gate.hidden = false;
    view.hidden = true;
    bar.hidden = true;
  }

  function openGate(): void {
    gate.hidden = true;
    put(gate);
    view.hidden = false;
    bar.hidden = false;
    again?.resolve();
    again = null;
  }

  function expired(): Promise<void> {
    if (!again) {
      let resolve = () => {};
      const done = new Promise<void>((settle) => (resolve = settle));
      again = { done, resolve };
    }
    askAgain();
    return again.done;
  }

  // --- Getting in ---

  async function enter(): Promise<void> {
    bar.remove();
    show("", el("div", { class: "column page" }, loading()));
    const mine = uid;
    const ask: Api = createApi({ base: env.setup?.api ?? "", token: () => (signIn as SignIn).token(), expired, fetch: env.fetch });
    api = ask;
    try {
      const me = await ask<Me>("GET", "/me");
      if (mine === uid) begin(me);
    } catch (error) {
      if (mine !== uid) return;
      if (codeOf(error) === "invite-needed") await newcomer(ask);
      else show("", el("div", { class: "column page" }, problem(wordsFor(error), () => void enter())));
    }
  }

  /** Someone who is signed in and has no account yet. */
  async function newcomer(ask: Api): Promise<void> {
    const route = readRoute(location.hash);
    const suggested = signIn?.person?.name ?? "";
    try {
      if (route.page === "invite") {
        const from = await ask<Invite>("GET", `/invites/${encodeURIComponent(route.code)}`);
        show("Join", joinPage({ api: ask, suggested, invite: { code: route.code, from }, joined }));
        return;
      }
      // The API answers an empty name with "bad-name" only when this person may join without an invite.
      await ask("POST", "/me", { name: "" });
    } catch (error) {
      const code = codeOf(error);
      if (code === "bad-name") show("Join", joinPage({ api: ask, suggested, invite: null, joined }));
      else if (code === "invite-needed" || code === "invite-invalid") {
        show(
          "Invite needed",
          el(
            "div",
            { class: "column page" },
            el("h1", {}, code === "invite-invalid" ? "This invite link no longer works" : "You need an invite link"),
            el("p", {}, "CineVenn is by invitation. Ask a friend who uses it for their invite link, then open the link here."),
          ),
        );
      } else show("", el("div", { class: "column page" }, problem(wordsFor(error), () => void newcomer(ask))));
    }
  }

  function joined(me: Me): void {
    history.replaceState(null, "", "#/swipe");
    begin(me);
  }

  function begin(me: Me): void {
    session = createSession(api as Api, me, signIn?.person?.email ?? "", () => void signIn?.signOut());
    // The bar comes with the first page, once that has something to show.
    void open().finally(() => document.body.prepend(bar));
  }

  // --- The pages ---

  async function open(): Promise<void> {
    if (!session) return;
    const route = readRoute(location.hash);
    const page: View = route.page === "movies" ? moviesPage(session) : swipePage(session);
    show(page.title, ...page.content);
    leave = page.leave;
    for (const link of bar.querySelectorAll("a")) link.toggleAttribute("aria-current", link.dataset.page === route.page);
    await page.ready;
  }

  addEventListener("hashchange", () => {
    if (session) void open();
    else if (uid && api) void newcomer(api);
    else welcome();
  });

  async function start(): Promise<void> {
    welcome();
    if (!env.setup) return;
    signIn = await env.loadSignIn(env.setup);
    signIn.onChange(follow);
    follow();
  }
  void start();
}
