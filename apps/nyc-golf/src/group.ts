// The Friends section: signing in, joining the group, what to do with a record this browser already
// holds, the state of the sync, and the leaderboard. It talks to sign-in and the shared records only
// through a Backend, and to the rest of the page only through App. All text from people is escaped.

import { esc, plural, type App, type AppEnv, type Group } from "./app";
import { hasLink, pageAddress, savedEmail, withoutLink } from "./auth/link";
import { BackendError, answerInTime, type Account, type AccountContent, type Backend, type FailureCode } from "./backend";
import { COURSES } from "./courses";
import { friendsWhoPlayed, leaderboard, readGroup, type Friend } from "./friends";
import { recordText } from "./record";
import { createSync, hasUnsyncedChanges, type Problem, type Sync } from "./sync";

/** The longest name, in characters. firestore.rules has the same limit. */
const MAX_NAME = 30;
/** Coming back to the page loads friends' records again once they are this old, in milliseconds. */
const STALE_AFTER = 60_000;

type Stage =
  | "loading" // Firebase is not ready
  | "unavailable" // Firebase could not be loaded
  | "signed-out"
  | "link" // a sign-in link is open, and the address it was sent to is needed
  | "checking"
  | "unreached" // signed in, but the account could not be read
  | "join"
  | "name" // the invite code was accepted, but there is no record yet
  | "joined";

// Where focus goes when the person's own tap brings up a stage, by data-focus key. For the others it
// goes to the section's heading, or to the question about this browser's record when there is one.
const FIRST: Partial<Record<Stage, string>> = {
  unavailable: "group:load",
  link: "group:email",
  unreached: "group:enter",
  join: "group:code",
  name: "group:name",
};

const SIGN_IN_FAILURES: Partial<Record<FailureCode, string>> = {
  offline: "The sign-in service could not be reached. Check your connection and try again.",
  address: "Signing in does not work at this address. The record in this browser works as before.",
  "popup-blocked":
    "Your browser blocked Google's sign-in window. Allow pop-ups for this page and try again. If this page is open inside another app, open it in Safari or Chrome, or use an email link.",
  "popup-closed":
    "The Google window closed before signing in finished, so you are still signed out. If Google would not sign you in because this page is open inside another app, open it in Safari or Chrome, or use an email link.",
  "use-link": "This email address already signs in with an email link. Send yourself a link instead of using Google.",
  "email-limit": "No more sign-in emails can be sent today. Continue with Google instead, or try again tomorrow.",
  "email-invalid": "That is not a working email address.",
  "too-many": "There have been too many tries. Wait a few minutes, then try again.",
  "link-expired": "This sign-in link has expired. Send a new one.",
  "link-used": "This sign-in link has already been used, or part of it is missing. Send a new one.",
  "link-other-email": "This sign-in link was sent to a different email address. Type that address, or send a new link.",
};
const SIGN_IN_FAILED = "Signing in did not work. Try again in a few minutes.";

const LIMIT = "The group has used all of Firebase's free limit for today. It works again tomorrow.";
// Why the account could not be read, where there is more to say than that it could not be reached.
const UNREACHED: Partial<Record<FailureCode, string>> = {
  limit: LIMIT,
  denied: "This account's email address is not verified, so it cannot use the group.",
};

const PROBLEMS: Record<Problem, string> = {
  offline: "Not synced: your account could not be reached.",
  limit: `Not synced: your account could not be used. ${LIMIT}`,
  refused: "Not synced: your account did not accept the changes.",
  "too-long":
    "Not synced: your record is over 250,000 characters, which is too long for an account. Deleting rounds with long notes makes it shorter.",
  unreadable: "Not synced: the record in your account cannot be read, so it was left as it is and syncing has stopped.",
  storage: "Not synced: this browser's storage is unavailable or full.",
  copy: "Nothing was replaced: this browser has no room to keep a copy of the old record.",
};
const SAFE = "Your changes are safe in this browser meanwhile.";

const codeOf = (error: unknown): FailureCode => (error instanceof BackendError ? error.code : "unknown");

/** Adds the Friends section to the page. `load` brings in Firebase, which is too large to wait for. */
export function mountGroup(app: App, env: Pick<AppEnv, "now" | "storage" | "confirm">, load: () => Promise<Backend>): void {
  const { root, store } = app;
  const page = root.ownerDocument.defaultView as Window;
  const part = (name: string): HTMLElement => {
    const el = root.querySelector<HTMLElement>(`[data-part="${name}"]`);
    if (!el) throw new Error(`The page has no ${name} part.`);
    return el;
  };
  const section = part("friends");
  const viewingEl = part("viewing");
  const coursesHeading = root.querySelector<HTMLElement>("#courses-heading");
  const email = savedEmail(env.storage);

  let backend: Backend | null = null;
  let stage: Stage = "loading";
  let message: { text: string; error: boolean } | null = null;
  // The person signed in, as last seen. An answer that arrives for anyone else is dropped.
  let uid: string | null = null;
  let sync: Sync | null = null;
  let friends: Friend[] = [];
  let viewingUid: string | null = null;
  let loadedAt = 0;
  let refreshing = false;
  let notRefreshed = false;
  let renaming = false;
  // The name typed while joining, so that a failure does not lose it.
  let typedName = "";
  // A form or button is waiting for an answer, so a second tap does nothing.
  let busy = false;
  // Google's windows that have not finished or closed.
  let windows = 0;
  // The person's own tap in this section is moving it to another stage, so focus goes there with it.
  // A page load, a sync in the background and another tab never move focus.
  let following = false;
  // The person's last tap or key press was on another part of the page. What has focus does not always
  // tell: Safari on an iPhone leaves it where it was when a button is tapped.
  let elsewhere = false;

  // --- What the rest of the page shows ---

  const others = () => friends.filter((friend) => friend.uid !== uid);

  const group: Group = {
    get viewing() {
      const friend = others().find((candidate) => candidate.uid === viewingUid);
      return friend?.record ? { name: friend.name, record: friend.record } : null;
    },
    get inAccount() {
      return stage === "joined" && sync !== null && sync.linked;
    },
    get signingIn() {
      return uid !== null || busy || windows > 0 || !["loading", "unavailable", "signed-out"].includes(stage);
    },
    playedBy: (courseId) => friendsWhoPlayed(others(), courseId),
    rendered: update,
    savedElsewhere() {
      // With the link gone, as when all of localStorage is cleared, the account's record comes back.
      if (sync && !sync.linked && !sync.question) void sync.run();
      sync?.changed();
      update();
    },
  };

  // --- Rendering ---

  section.innerHTML = `<h2 class="serif" id="friends-heading" tabindex="-1" data-focus="group:heading">Friends</h2>
    ${["message", "main", "question", "status", "person", "board"].map((name) => `<div data-group="${name}"></div>`).join("")}`;
  section.hidden = false;

  // Only what has changed is replaced, so typing in a form survives and nothing is announced twice.
  const shown = new Map<HTMLElement, string>();
  function put(el: HTMLElement, html: string): void {
    if (shown.get(el) === html) return;
    shown.set(el, html);
    el.innerHTML = html;
    el.hidden = html === "";
  }

  function update(): void {
    app.keepingFocus(() => {
      const joined = stage === "joined";
      const parts: Record<string, string> = {
        message: messageHtml(),
        main: mainHtml(),
        question: joined ? questionHtml() : "",
        status: joined ? statusHtml() : "",
        person: joined ? personHtml() : "",
        board: joined ? boardHtml() : "",
      };
      for (const [name, html] of Object.entries(parts)) {
        put(section.querySelector(`[data-group="${name}"]`) as HTMLElement, html);
      }
      // A phone blocks a popup that does not open straight from a tap, so these wait for Firebase.
      for (const control of section.querySelectorAll<HTMLButtonElement | HTMLInputElement>("[data-needs-firebase]")) {
        control.disabled = stage === "loading";
      }
      put(viewingEl, viewingHtml());
    });
  }

  const button = (action: string, text: string, kind = "button", extra = "") =>
    `<button type="button" class="${kind}" data-action="${action}" data-focus="group:${action}"${extra}>${text}</button>`;

  function messageHtml(): string {
    if (!message || app.lookingAround) return "";
    return message.error
      ? `<p class="notice notice-error" role="alert">${esc(message.text)}</p>`
      : `<p role="status">${esc(message.text)}</p>`;
  }

  function mainHtml(): string {
    if (app.lookingAround) {
      return `<p>Nothing is saved while you look around. Signing in keeps a record and shows your friends' records.</p>
        <div class="group-actions">${button("sign-in", "Sign in")}</div>`;
    }
    const who = backend?.person?.email;
    const as = who ? ` as ${esc(who)}` : "";
    switch (stage) {
      case "loading":
      case "signed-out":
        return `<p>Sign in to keep one record on all your devices and to share it with your friends: who has played each course, a leaderboard, and each other's rounds. You need your group's invite code. Without signing in, everything here works as before and stays in this browser.</p>
          <div class="group-actions">${button("google", "Continue with Google", "button button-main", " data-needs-firebase")}</div>
          <form class="group-form" data-form="email">
            <label class="small" for="group-email">Or get a sign-in link by email</label>
            <input type="email" class="field" id="group-email" name="email" autocomplete="email" required value="${esc(email.get())}" data-focus="group:email" data-needs-firebase>
            <button type="submit" class="button" data-focus="group:send" data-needs-firebase>Email me a link</button>
          </form>
          <div class="group-actions">${button("look-around", "Skip signing in, just poke around")}</div>`;
      case "unavailable":
        return `<p>Signing in could not be loaded. Check your connection and try again, or reload the page. The record in this browser works as before.</p>
          <div class="group-actions">${button("load", "Try again")}</div>`;
      case "link":
        return `<form class="group-form" data-form="link">
            <label class="small" for="group-email">To finish signing in, type the email address this link was sent to</label>
            <input type="email" class="field" id="group-email" name="email" autocomplete="email" required value="${esc(email.get())}" data-focus="group:email">
            <button type="submit" class="button button-main" data-focus="group:send">Sign in</button>
          </form>
          <div class="group-actions">${button("new-link", "Send a new link")}</div>`;
      case "checking":
        return `<p>Checking your account…</p>`;
      case "unreached":
        return `<p>You are signed in${as}, but your account could not be reached. The record in this browser works as before, and its changes will sync later.</p>
          <div class="group-actions">${button("enter", "Try again")}${button("sign-out", "Sign out")}</div>`;
      case "join":
      case "name":
        return `<p>You are signed in${as}. ${stage === "join" ? "To join the group, enter its invite code and the name your friends know you by." : "Your invite code was accepted. Choose the name your friends know you by."}</p>
          <p>Everyone in the group will see your name, the courses you have played, and your rounds with their dates, scores and notes.</p>
          <form class="group-form" data-form="join">
            ${stage === "join" ? `<label class="small" for="group-code">Invite code</label>${codeInput}` : ""}
            <label class="small" for="group-name">Your name</label>
            ${nameInput(typedName || (backend?.person?.displayName ?? ""))}
            <button type="submit" class="button button-main" data-focus="group:join">Join the group</button>
          </form>
          <div class="group-actions">${button("sign-out", "Sign out")}</div>`;
      case "joined":
        return "";
    }
  }

  const codeInput = `<input type="text" class="field" id="group-code" name="code" autocomplete="off" autocapitalize="none" spellcheck="false" data-focus="group:code">`;
  const nameInput = (name: string) =>
    `<input type="text" class="field" id="group-name" name="name" autocomplete="name" maxlength="${MAX_NAME}" value="${esc(name.trim().slice(0, MAX_NAME).trim())}" data-focus="group:name">`;

  function questionHtml(): string {
    const question = sync?.question;
    if (!question) return "";
    const box = (heading: string, text: string, buttons: string) =>
      `<section class="notice notice-warning" aria-labelledby="question-heading">
        <h2 id="question-heading" tabindex="-1" data-focus="group:question">${heading}</h2>${text}<div class="group-actions">${buttons}</div>
      </section>`;
    if (question.kind === "add") {
      return box(
        "Add this browser's record to your account?",
        `<p>This browser holds a record that is not in your account, with ${plural(question.played, "played course")} and ${plural(question.rounds, "round")}. If it is yours, add it, and it is combined with the record in your account. If this is someone else's phone, do not add it: the app keeps a copy of it here and shows your account's record instead.</p>`,
        button("add", "Add to my account") + button("use-account", "Don't add it"),
      );
    }
    if (question.kind === "unsaved") {
      const now = question.name ? `${esc(question.name)}'s record` : "another record";
      return box(
        "This page shows a record this browser no longer holds",
        `<p>Its last changes are only on this page, because this browser now holds ${now}. If you switch, the app keeps a copy of the record on this page here, with those changes.</p>`,
        button("use-account", "Switch to my record") + button("sign-out", "Sign out"),
      );
    }
    const name = esc(question.name);
    return box(
      `This browser holds ${name}'s record`,
      `<p>Two people's records are never combined. ${question.unsynced ? `Some of ${name}'s changes have not synced, so if you switch, the app keeps a copy of that record here.` : `All of ${name}'s changes are in ${name}'s account, so switching loses nothing.`}</p>`,
      button("use-account", "Switch to my record") + button("sign-out", "Sign out"),
    );
  }

  function statusHtml(): string {
    if (!sync) return "";
    if (sync.problem && !sync.busy) {
      const unsaved = store.hasUnsavedChanges || store.saveBlocked;
      return `<div class="notice notice-warning" role="alert"><p>${PROBLEMS[sync.problem]}${unsaved ? "" : ` ${SAFE}`}</p>
        <div class="group-actions">${button("sync", "Try again")}</div></div>`;
    }
    if (sync.question) return `<p class="small">Not synced: choose what to do with the record ${store.hasUnsavedChanges ? "on this page first." : `in this browser first. ${SAFE}`}</p>`;
    return `<p class="small">${sync.busy || !sync.linked ? "Syncing your record…" : "Your record is synced."}</p>`;
  }

  const ownName = () => friends.find((friend) => friend.uid === uid)?.name ?? "";

  function personHtml(): string {
    if (!renaming) {
      return `<p>You are signed in as <strong>${esc(ownName())}</strong>.</p>
        <div class="group-actions">${button("rename", "Change name")}${button("sign-out", "Sign out")}</div>`;
    }
    return `<form class="group-form" data-form="rename">
        <label class="small" for="group-name">Your name</label>
        ${nameInput(ownName())}
        <button type="submit" class="button button-main" data-focus="group:save-name">Save name</button>
        ${button("keep-name", "Cancel")}
      </form>`;
  }

  function boardHtml(): string {
    const people = friends.map((friend) =>
      // The person's own row follows this browser's record, which may be ahead of their account.
      friend.uid === uid && sync?.linked ? { ...friend, record: store.record } : friend,
    );
    const rows = leaderboard(COURSES, people).map((row) => {
      const name = esc(row.name);
      const title =
        row.uid === uid
          ? `<span class="group-self serif">${name} <span class="small">(you)</span></span>`
          : row.record
            ? `<button type="button" class="name serif" data-action="friend" data-uid="${esc(row.uid)}" data-focus="friend:${esc(row.uid)}" aria-label="${name}, show their record">${name}</button>`
            : `<span class="group-self serif">${name}</span>`;
      const meta = row.record
        ? `<dl class="card-meta">
            <div><dt>Played</dt><dd>${row.played} of ${COURSES.length}</dd></div>
            <div><dt>Top 25</dt><dd>${row.top25}</dd></div>
            <div><dt>Rounds</dt><dd>${row.rounds}</dd></div>
          </dl>`
        : `<p class="small">This record cannot be shown.</p>`;
      const position = row.position === null ? "–" : row.position;
      return `<li class="card"><div class="card-top"><span class="rank">${position}</span><div class="card-title">${title}</div></div>${meta}</li>`;
    });
    return `<div class="group-board-head"><h3 class="serif">Leaderboard</h3>${button("refresh", refreshing ? "Refreshing…" : "Refresh")}</div>
      ${notRefreshed ? `<p class="notice notice-warning" role="alert">Friends' records could not be refreshed, so they may be out of date.</p>` : ""}
      <ol class="cards" role="list">${rows.join("")}</ol>
      ${others().length === 0 ? `<p class="small">No friends have joined yet. To invite them, send them this page's address and the invite code.</p>` : `<p class="small">Tap a friend to see their record in the course list.</p>`}`;
  }

  function viewingHtml(): string {
    const { viewing } = group;
    if (!viewing) return "";
    return `<div class="group-viewing"><p>Showing <strong>${esc(viewing.name)}</strong>'s record</p>${button("back", "Back to my record")}</div>`;
  }

  // --- Changing stage ---

  function say(text: string, error = false): void {
    message = text ? { text, error } : null;
    if (text && error) stopLookingAround();
  }

  // Opening a sign-in link and an error while signing in both need the full section.
  function stopLookingAround(): void {
    if (app.lookingAround) app.lookAround(false);
  }

  function show(next: Stage, text = "", error = false): void {
    stage = next;
    say(text, error);
    busy = false;
    if (next === "joined") app.render();
    else leaveGroup();
    if (following) moveTo(sync?.question ? "group:question" : (FIRST[next] ?? "group:heading"));
    if (next !== "loading" && next !== "checking") following = false;
  }

  // Moves focus to what the person's own tap has brought up, so that a phone shows it and a screen
  // reader reads it. Someone who has gone on to another part of the page is left there.
  function moveTo(key: string): void {
    const { activeElement, body } = page.document;
    if (elsewhere) return;
    if (activeElement !== null && activeElement !== body && !section.contains(activeElement)) return;
    goTo(key);
  }

  function goTo(key: string): void {
    const target = section.querySelector<HTMLElement>(`[data-focus="${key}"]`);
    target?.focus();
    // Focus only brings the heading of a question into view, and its buttons matter as much.
    target?.closest(".notice")?.scrollIntoView?.({ block: "nearest" });
  }

  // Syncs because the person asked for it, or has just come in. If that raises a question about this
  // browser's record, focus goes to it, unless they are typing by then.
  async function syncAndAsk(): Promise<void> {
    const current = sync;
    if (!current) return;
    const asked = current.question !== null;
    await current.run();
    if (current !== sync || asked || !current.question) return;
    if (!(page.document.activeElement instanceof HTMLInputElement)) moveTo("group:question");
  }

  // Friends' records are only for someone in the group, so leaving this stage drops them.
  function leaveGroup(): void {
    sync?.stop();
    sync = null;
    friends = [];
    viewingUid = null;
    renaming = false;
    notRefreshed = false;
    refreshing = false;
    app.render();
  }

  async function start(): Promise<void> {
    show("loading");
    try {
      backend = await load();
    } catch {
      show("unavailable");
      return;
    }
    backend.onPerson(personChanged);
  }

  function personChanged(): void {
    const next = backend?.person?.uid ?? null;
    if (next === uid && stage !== "loading") return;
    const wasSignedIn = uid !== null;
    uid = next;
    typedName = "";
    if (backend?.isLink(page.location.href)) stopLookingAround();
    if (next !== null) {
      // Forgets a choice that another tab has just saved, too.
      app.lookAround(false);
      email.clear();
      dropLink();
      void enter();
    } else if (backend?.isLink(page.location.href)) {
      // Opening the link is how this person signs in, so it counts as a tap here.
      following = true;
      void openLink(email.get());
    } else {
      show("signed-out", wasSignedIn ? "You are signed out. Your record is still in this browser." : "");
    }
  }

  // Removes a used link from the page address, so reloading or sharing the page does not try it again.
  function dropLink(): void {
    if (backend?.isLink(page.location.href)) {
      page.history.replaceState(page.history.state, "", withoutLink(page.location.href));
    }
  }

  async function openLink(address: string): Promise<void> {
    if (!backend) return;
    if (!address) return show("link");
    show("checking");
    try {
      await backend.signInWithLink(address, page.location.href);
      // personChanged() takes it from here.
    } catch (error) {
      if (uid !== null) return;
      const code = codeOf(error);
      const text = SIGN_IN_FAILURES[code] ?? SIGN_IN_FAILED;
      if (code === "link-expired" || code === "link-used") {
        dropLink();
        show("signed-out", text, true);
      } else {
        // The link still works, so the address can be typed again.
        if (code === "link-other-email") email.clear();
        show("link", text, true);
      }
    }
  }

  // Finds out where a signed-in person stands: not joined, joined without a record, or joined.
  async function enter(): Promise<void> {
    const who = uid;
    if (!backend || who === null) return;
    show("checking");
    try {
      const joined = await answerInTime(backend.joined(who));
      if (uid !== who) return;
      if (!joined) {
        const removed = store.owner?.uid === who;
        const text = "This account is not in the group any more. Your record is still in this browser. To join again, enter the invite code.";
        return show("join", removed ? text : "");
      }
      const accounts = await answerInTime(backend.group());
      if (uid !== who) return;
      if (!accounts.has(who)) {
        // The account's record is gone, so the link to it must not make its rounds look deleted.
        if (store.sync?.uid === who && store.refresh()) store.commit(store.record.courses, null);
        return show("name");
      }
      sync = createSync({ store, backend, uid: who, onUpdate: syncUpdated, onGone: () => void enter() });
      setFriends(accounts);
      const followed = following;
      show("joined");
      void (followed ? syncAndAsk() : sync.run());
    } catch (error) {
      if (uid !== who) return;
      show("unreached", UNREACHED[codeOf(error)] ?? "", true);
    }
  }

  function syncUpdated(record: boolean): void {
    if (record) app.render();
    else update();
  }

  function setFriends(accounts: ReadonlyMap<string, Account>): void {
    friends = readGroup(accounts);
    loadedAt = env.now().getTime();
    notRefreshed = false;
    if (!group.viewing) viewingUid = null;
  }

  async function refresh(tapped = false): Promise<void> {
    const who = uid;
    if (!backend || refreshing || stage !== "joined") return;
    refreshing = true;
    const again = () => {
      following = tapped;
      void enter();
    };
    update();
    try {
      const accounts = await answerInTime(backend.group());
      if (uid !== who || stage !== "joined") return;
      refreshing = false;
      if (!accounts.has(uid ?? "")) return again();
      setFriends(accounts);
      app.render();
    } catch (error) {
      if (uid !== who || stage !== "joined") return;
      refreshing = false;
      // The rules let only members read, so this may mean that the person has been removed.
      if (codeOf(error) === "denied") return again();
      notRefreshed = true;
      update();
    }
  }

  // --- Forms and buttons ---

  const field = (form: HTMLFormElement, name: string): string =>
    form.querySelector<HTMLInputElement>(`[name="${name}"]`)?.value.trim() ?? "";

  // Runs one request at a time, and shows what went wrong if it fails.
  async function request(text: string, work: () => Promise<void>, failed: (code: FailureCode) => string): Promise<void> {
    if (busy) return;
    busy = true;
    say(text);
    update();
    const who = uid;
    try {
      await work();
    } catch (error) {
      if (uid === who) say(failed(codeOf(error)), true);
    } finally {
      busy = false;
      update();
    }
  }

  const signInFailed = (code: FailureCode): string => SIGN_IN_FAILURES[code] ?? SIGN_IN_FAILED;

  async function continueWithGoogle(): Promise<void> {
    if (!backend) return;
    following = true;
    // Nothing slow may come before this call, or a phone no longer counts it as part of the tap.
    const popup = backend.signInWithGoogle();
    say("");
    windows += 1;
    update();
    try {
      await popup;
    } catch (error) {
      const code = codeOf(error);
      if (code === "popup-replaced" || uid !== null) return;
      following = false;
      // They gave up on the window when they chose to look around instead.
      if (code === "popup-closed" && app.lookingAround) return;
      say(signInFailed(code), true);
      update();
    } finally {
      windows -= 1;
    }
  }

  function sendLink(address: string): Promise<void> {
    return request(
      "Sending the link…",
      async () => {
        await backend?.sendLink(address, pageAddress(page.location.href));
        email.set(address);
        say(`A sign-in link is on its way to ${address}. Open it in this browser if you can. If it does not arrive in a few minutes, look in your spam folder.`);
      },
      signInFailed,
    );
  }

  // Why a typed name cannot be used, or "" when it can. The access rules check the same.
  function nameProblem(name: string): string {
    if (!name) return "Enter a name.";
    return name.length > MAX_NAME ? `Use a name of at most ${MAX_NAME} characters.` : "";
  }

  // Saves a name in the person's document, or in the one given when they have none yet. Returns false
  // when there is nowhere to save it: the document is gone, or the person is no longer in the group.
  async function saveName(who: string, name: string, none: AccountContent | null): Promise<boolean> {
    if (!backend) return false;
    let found = false;
    const change = (account: Account | null): AccountContent | null => {
      const content = account ?? none;
      found = content !== null;
      return content && { ...content, name };
    };
    try {
      await answerInTime(backend.updateAccount(who, change));
      return found;
    } catch (error) {
      if (codeOf(error) === "removed") return false;
      throw error;
    }
  }

  function join(code: string, name: string): Promise<void> {
    const problem = (stage === "join" && !code && "Enter the invite code.") || nameProblem(name);
    const who = uid;
    if (problem || !backend || who === null) {
      say(problem, true);
      update();
      return Promise.resolve();
    }
    const service = backend;
    return request(
      "Joining…",
      async () => {
        if (stage === "join") {
          try {
            await answerInTime(service.join(who, code));
          } catch (error) {
            // Joining twice is refused too, as when another device, or a try whose answer was lost, was first.
            const already = codeOf(error) === "denied" && (await answerInTime(service.joined(who)));
            if (!already) throw error;
          }
          if (uid !== who) return;
          // From here on the code is accepted, so a failure asks only for the name.
          typedName = name;
          show("name", "Joining…");
          busy = true;
        }
        // Only joining makes the document.
        await saveName(who, name, { name, record: recordText({}), deleted: [] });
        if (uid !== who) return;
        following = true;
        await enter();
      },
      (code) => {
        if (code === "denied") return stage === "join" ? "That code didn't work." : "That name could not be saved.";
        return "The group could not be reached. Check your connection and try again.";
      },
    );
  }

  async function rename(name: string): Promise<void> {
    const problem = nameProblem(name);
    const who = uid;
    if (problem || who === null) {
      say(problem, true);
      update();
      return;
    }
    await request(
      "Saving your name…",
      async () => {
        const saved = await saveName(who, name, null);
        if (uid !== who) return;
        if (!saved) {
          // The document is gone. Making an empty one here would look, to this person's other
          // devices, like their record. The next step makes it, once this browser has let go of it.
          typedName = name;
          following = true;
          return enter();
        }
        friends = friends.map((friend) => (friend.uid === who ? { ...friend, name } : friend));
        renaming = false;
        say("");
        // Brings the new name into this browser's record of whose it is.
        void sync?.run();
      },
      (code) =>
        code === "denied" ? "That name could not be saved." : "Your name was not changed: your account could not be reached.",
    );
    if (uid === who && stage === "joined" && !renaming) moveTo("group:rename");
  }

  function setRenaming(on: boolean): void {
    renaming = on;
    say("");
    update();
    moveTo(on ? "group:name" : "group:rename");
  }

  function signOut(): Promise<void> {
    return request(
      "Signing out…",
      async () => {
        const who = uid;
        if (sync?.linked) await sync.run();
        if (uid !== who) return;
        if (store.sync?.uid === who && hasUnsyncedChanges(store)) {
          const text = store.hasUnsavedChanges
            ? "Some changes are only on this page, because this browser could not save them. Sign out anyway? They are lost when you close the page."
            : "Some changes have not synced to your account. Sign out anyway? They stay in this browser and will sync the next time you sign in here.";
          if (!env.confirm(text)) return say("");
        }
        following = true;
        await backend?.signOut();
      },
      () => {
        following = false;
        return "Signing out did not work. Try again.";
      },
    );
  }

  function lookAround(): void {
    if (message?.error) say("");
    app.lookAround(true);
    coursesHeading?.focus({ preventScroll: true });
    coursesHeading?.scrollIntoView?.();
  }

  // Back to the choices, and to the first that can be used: none of them can until Firebase is ready.
  function chooseAgain(): void {
    app.lookAround(false);
    goTo(FIRST[stage] ?? (stage === "loading" ? "group:heading" : "group:google"));
  }

  function view(next: string | null): void {
    const from = viewingUid;
    viewingUid = next;
    app.recordShown();
    app.render();
    const target = next === null ? `friend:${from}` : "group:back";
    [...root.querySelectorAll<HTMLElement>("[data-focus]")].find((el) => el.dataset.focus === target)?.focus();
    if (next === null) return;
    // Everything from the line naming the friend down has changed, so the page goes to that line. It is
    // held at the top of the window while the page is further down, so it is let go of to find its place.
    viewingEl.style.position = "static";
    viewingEl.scrollIntoView?.();
    viewingEl.style.position = "";
  }

  // Seen on the way down, so that a tap here counts before the handler below acts on it.
  for (const type of ["click", "keydown"]) {
    const note = ({ target }: Event) => (elsewhere = !(target instanceof Node && section.contains(target)));
    page.document.addEventListener(type, note, true);
  }

  root.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-action]") : null;
    switch (target?.dataset.action) {
      case "look-around":
        lookAround();
        break;
      case "sign-in":
        chooseAgain();
        break;
      case "google":
        void continueWithGoogle();
        break;
      case "load":
        following = true;
        void start();
        break;
      case "new-link":
        dropLink();
        show("signed-out");
        moveTo("group:email");
        break;
      case "enter":
        following = true;
        void enter();
        break;
      case "sign-out":
        void signOut();
        break;
      case "add":
        void sync?.add();
        break;
      case "use-account":
        void sync?.useAccount();
        break;
      case "sync":
        void syncAndAsk();
        break;
      case "refresh":
        void refresh(true);
        break;
      case "rename":
      case "keep-name":
        setRenaming(target.dataset.action === "rename");
        break;
      case "friend":
        view(target.dataset.uid ?? null);
        break;
      case "back":
        view(null);
        break;
    }
  });

  section.addEventListener("submit", (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    event.preventDefault();
    switch (form.dataset.form) {
      case "email":
        void sendLink(field(form, "email"));
        break;
      case "link":
        following = true;
        void openLink(field(form, "email"));
        break;
      case "join":
        void join(field(form, "code"), field(form, "name"));
        break;
      case "rename":
        void rename(field(form, "name"));
        break;
    }
  });

  store.onChange(() => sync?.changed());

  page.document.addEventListener("visibilitychange", () => {
    if (page.document.visibilityState !== "visible") return;
    if (stage === "unreached") void enter();
    void sync?.run();
    if (stage === "joined" && env.now().getTime() - loadedAt >= STALE_AFTER) void refresh();
  });
  page.addEventListener("online", () => {
    if (stage === "unavailable") void start();
    if (stage === "unreached") void enter();
    void sync?.run();
  });

  if (hasLink(page.location.href)) stopLookingAround();
  app.setGroup(group);
  void start();
}
