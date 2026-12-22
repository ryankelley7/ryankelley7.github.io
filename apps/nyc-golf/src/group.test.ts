// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mountApp } from "./app";
import { EMAIL_KEY } from "./auth/link";
import { BackendError } from "./backend";
import { COURSES } from "./courses";
import { FakeBackend, FakeServer } from "./fake-backend";
import { mountGroup } from "./group";
import { OWNER_KEY, RECORD_KEY, REPLACED_PREFIX } from "./record";
import { SYNC_DELAY } from "./sync";
import { MemoryStorage } from "./test-helpers";

const PAGE = window.location.href;
const round = (id: string, date = "2026-10-01", score: number | null = 90, notes = "") => ({ id, date, score, notes });
const played = (...rounds: unknown[]) => ({ played: true, rounds });
const AL = { uid: "al", displayName: "Al", email: "al@example.test" };
const SAM = { uid: "sam", displayName: "", email: "sam@example.test" };

// As in app.test.ts, any use of the browser's own localStorage throws and is counted: the section
// reaches storage only through AppEnv.
const directUse = vi.fn((): never => {
  throw new Error("The Friends section used localStorage directly instead of going through AppEnv.");
});
beforeAll(() => {
  const traps = { get: directUse, set: directUse, has: directUse, ownKeys: directUse, deleteProperty: directUse };
  vi.stubGlobal("localStorage", new Proxy({}, traps));
});
afterAll(() => {
  vi.unstubAllGlobals();
});

let server: FakeServer;
// Listeners a mounted page leaves on the window and document are removed after each test.
let cleanUp: (() => void)[] = [];

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 22, 10, 0) });
  server = new FakeServer();
  for (const target of [window, document]) {
    const add = target.addEventListener.bind(target);
    vi.spyOn(target, "addEventListener").mockImplementation((type: string, listener: unknown, options?: unknown) => {
      add(type, listener as EventListener, options as boolean);
      cleanUp.push(() => target.removeEventListener(type, listener as EventListener, options as boolean));
    });
  }
});

afterEach(() => {
  expect(directUse).not.toHaveBeenCalled();
  for (const remove of cleanUp) remove();
  cleanUp = [];
  vi.restoreAllMocks();
  vi.useRealTimers();
  window.history.replaceState(null, "", PAGE);
});

/** Lets everything already under way finish, without letting time pass. */
const settle = () => vi.advanceTimersByTimeAsync(0);

interface Options {
  storage?: MemoryStorage;
  person?: typeof AL | null;
  courses?: unknown;
  wide?: boolean;
  /** Holds back loading Firebase. */
  load?: (backend: FakeBackend) => Promise<FakeBackend>;
}

async function mount({ storage = new MemoryStorage(), person = null, courses, wide = false, load }: Options = {}) {
  if (courses !== undefined) storage.setItem(RECORD_KEY, JSON.stringify({ version: 1, courses }));
  const env = {
    storage: () => storage,
    now: () => new Date(),
    confirm: vi.fn<(message: string) => boolean>(() => true),
    alert: vi.fn<(message: string) => void>(),
    download: vi.fn<(filename: string, text: string) => void>(),
    wide: { matches: wide, addEventListener: () => undefined },
  };
  document.body.innerHTML = '<main id="app"></main>';
  const root = document.getElementById("app") as HTMLElement;
  const app = mountApp(root, env);
  const backend = new FakeBackend(server);
  backend.person = person;
  mountGroup(app, env, () => (load ? load(backend) : Promise.resolve(backend)));
  await settle();

  const all = <T extends Element = HTMLElement>(selector: string) => [...root.querySelectorAll<T>(selector)];
  const one = <T extends Element = HTMLElement>(selector: string) => {
    const el = root.querySelector<T>(selector);
    if (!el) throw new Error(`Nothing matches ${selector}`);
    return el;
  };
  const friends = () => one('[data-part="friends"]');
  const text = () => (friends().textContent ?? "").replace(/\s+/g, " ");
  const find = (label: string) => all("button").find((b) => b.textContent?.trim() === label || b.getAttribute("aria-label") === label);
  const press = async (label: string) => {
    const button = find(label);
    if (!button) throw new Error(`No button "${label}"`);
    button.click();
    await settle();
  };
  const fill = async (values: Record<string, string>, submit: string) => {
    for (const [name, value] of Object.entries(values)) {
      one<HTMLInputElement>(`[data-part="friends"] input[name="${name}"]`).value = value;
    }
    await press(submit);
  };
  const toggleFor = (name: string) => one(`button.toggle[aria-label$=": ${name}"]`);
  const saved = () => JSON.parse(storage.getItem(RECORD_KEY) ?? "null");
  const rows = () => all('[data-group="board"] li').map((li) => (li.textContent ?? "").replace(/\s+/g, " ").trim());
  return { root, app, env, storage, backend, all, one, friends, text, find, press, fill, toggleFor, saved, rows };
}

const setVisible = async (visible: boolean) => {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(visible ? "visible" : "hidden");
  document.dispatchEvent(new Event("visibilitychange"));
  await settle();
};

const linkFor = (email: string) => `${PAGE}?apiKey=k&oobCode=${encodeURIComponent(email)}&mode=signIn&lang=en`;

describe("signed out", () => {
  it("has a Friends section between the stats and the course list that says what signing in gives", async () => {
    const { one, text, find, friends } = await mount();
    expect(one('[data-part="stats"]').parentElement?.nextElementSibling).toBe(friends());
    expect(friends().nextElementSibling).toBe(one(".courses"));
    expect(friends().hidden).toBe(false);
    expect(text()).toContain("Sign in to keep one record on all your devices");
    expect(find("Continue with Google")?.tagName).toBe("BUTTON");
    expect(friends().querySelector('input[type="email"]')).not.toBeNull();
    expect(friends().querySelector('input[type="password"]')).toBeNull();
  });

  it("works in full, and sends nothing anywhere", async () => {
    const { toggleFor, saved, backend, root } = await mount();
    toggleFor("Ballyowen").click();
    await vi.advanceTimersByTimeAsync(SYNC_DELAY * 5);
    expect(saved()).toEqual({ version: 1, courses: { ballyowen: played() } });
    expect(backend.calls).toEqual([]);
    expect(root.textContent).toContain("Your record is saved in this browser.");
  });

  it("keeps the sign-in controls disabled until Firebase is ready, with the app already usable", async () => {
    let ready = () => {};
    const waiting = new Promise<void>((resolve) => (ready = resolve));
    const { friends, toggleFor, saved } = await mount({ load: (backend) => waiting.then(() => backend) });
    const controls = () => [...friends().querySelectorAll<HTMLButtonElement | HTMLInputElement>("button, input")];
    expect(controls()).toHaveLength(3);
    expect(controls().every((control) => control.disabled)).toBe(true);
    toggleFor("Ballyowen").click();
    expect(saved().courses.ballyowen.played).toBe(true);
    ready();
    await settle();
    expect(controls().every((control) => !control.disabled)).toBe(true);
  });

  it("says so when Firebase cannot be loaded, and loads it when tried again", async () => {
    let tries = 0;
    const { text, press, find } = await mount({
      load: (backend) => (++tries === 1 ? Promise.reject(new Error("blocked")) : Promise.resolve(backend)),
    });
    expect(text()).toContain("Signing in could not be loaded.");
    expect(text()).toContain("The record in this browser works as before.");
    await press("Try again");
    expect(find("Continue with Google")).toBeDefined();
  });

  it("tries again by itself when the connection returns", async () => {
    let tries = 0;
    const { find } = await mount({
      load: (backend) => (++tries === 1 ? Promise.reject(new Error("offline")) : Promise.resolve(backend)),
    });
    window.dispatchEvent(new Event("online"));
    await settle();
    expect(find("Continue with Google")).toBeDefined();
  });
});

describe("signing in", () => {
  it("opens Google's popup straight from the tap", async () => {
    const { find, backend, text } = await mount();
    find("Continue with Google")?.click();
    // Already called, before any promise settles, so a phone counts it as part of the tap.
    expect(backend.calls[0]).toBe("google");
    await settle();
    expect(text()).toContain("You are signed in as al@example.test.");
  });

  it.each([
    ["popup-blocked", "Your browser blocked Google's sign-in window."],
    ["popup-closed", "The Google window closed before signing in finished, so you are still signed out."],
    ["address", "Signing in does not work at this address. The record in this browser works as before."],
    ["use-link", "This email address already signs in with an email link."],
    ["offline", "The sign-in service could not be reached."],
    ["unknown", "Signing in did not work."],
  ] as const)("says so on %s, stays signed out, and works when tapped again", async (code, message) => {
    const { backend, press, one, find, text } = await mount();
    backend.failSignIn = code;
    await press("Continue with Google");
    expect(one('[data-group="message"] [role="alert"]').textContent).toContain(message);
    expect((find("Continue with Google") as HTMLButtonElement).disabled).toBe(false);
    backend.failSignIn = null;
    await press("Continue with Google");
    expect(text()).toContain("You are signed in as");
    expect(text()).not.toContain(message);
  });

  it.each(["popup-blocked", "popup-closed"] as const)(
    "suggests another browser or an email link on %s, as Google refuses in-app browsers",
    async (code) => {
      const { backend, press, text } = await mount();
      backend.failSignIn = code;
      await press("Continue with Google");
      expect(text()).toContain("open it in Safari or Chrome, or use an email link");
    },
  );

  it("says nothing about a popup that a second tap replaced", async () => {
    const { backend, press, one } = await mount();
    backend.failSignIn = "popup-replaced";
    await press("Continue with Google");
    expect(one('[data-group="message"]').textContent).toBe("");
  });

  it("emails a link that returns to the address the page is open at, and remembers who it was for", async () => {
    window.history.replaceState(null, "", `${PAGE}?view=1`);
    const { fill, backend, storage, text } = await mount();
    await fill({ email: " al@example.test " }, "Email me a link");
    expect(backend.sent).toEqual([{ email: "al@example.test", address: PAGE }]);
    expect(storage.getItem(EMAIL_KEY)).toBe("al@example.test");
    expect(text()).toContain("A sign-in link is on its way to al@example.test.");
  });

  it.each([
    ["email-limit", "No more sign-in emails can be sent today. Continue with Google instead"],
    ["email-invalid", "That is not a working email address."],
    ["address", "Signing in does not work at this address."],
    ["too-many", "There have been too many tries."],
  ] as const)("says so when a link cannot be sent: %s", async (code, message) => {
    const { fill, backend, storage, text, one } = await mount();
    backend.failSignIn = code;
    await fill({ email: "al@example.test" }, "Email me a link");
    expect(text()).toContain(message);
    expect(storage.getItem(EMAIL_KEY)).toBeNull();
    expect(one<HTMLInputElement>('input[name="email"]').value).toBe("al@example.test");
  });

  it("signs in from a link opened in the same browser with no typing, and tidies the page address", async () => {
    window.history.replaceState(null, "", linkFor("al@example.test"));
    const storage = new MemoryStorage();
    storage.setItem(EMAIL_KEY, "al@example.test");
    const { text } = await mount({ storage });
    expect(text()).toContain("You are signed in as al@example.test.");
    expect(window.location.href).toBe(PAGE);
    expect(storage.getItem(EMAIL_KEY)).toBeNull();
  });

  it("asks for the address when the link is opened in another browser", async () => {
    window.history.replaceState(null, "", linkFor("al@example.test"));
    const { text, fill } = await mount();
    expect(text()).toContain("type the email address this link was sent to");
    await fill({ email: "other@example.test" }, "Sign in");
    expect(text()).toContain("This sign-in link was sent to a different email address.");
    await fill({ email: "al@example.test" }, "Sign in");
    expect(text()).toContain("You are signed in as al@example.test.");
    expect(window.location.href).toBe(PAGE);
  });

  it.each([
    ["link-expired", "This sign-in link has expired. Send a new one."],
    ["link-used", "This sign-in link has already been used, or part of it is missing. Send a new one."],
  ] as const)("on %s says which, and offers to send a new one", async (code, message) => {
    window.history.replaceState(null, "", linkFor("al@example.test"));
    const { text, fill, backend, press } = await mount();
    backend.failSignIn = code;
    await fill({ email: "al@example.test" }, "Sign in");
    expect(text()).toContain(message);
    expect(window.location.href).toBe(PAGE);
    backend.failSignIn = null;
    await fill({ email: "al@example.test" }, "Email me a link");
    expect(backend.sent).toHaveLength(1);
    await press("Continue with Google");
    expect(text()).not.toContain(message);
  });

  it("offers a new link instead of the open one, and keeps a link that could not be tried", async () => {
    window.history.replaceState(null, "", linkFor("al@example.test"));
    const { text, fill, backend, press, find } = await mount();
    backend.failSignIn = "offline";
    await fill({ email: "al@example.test" }, "Sign in");
    expect(text()).toContain("The sign-in service could not be reached.");
    expect(window.location.search).toContain("oobCode");
    await press("Send a new link");
    expect(find("Email me a link")).toBeDefined();
    expect(window.location.href).toBe(PAGE);
  });

  it("leaves a link unused when someone is already signed in", async () => {
    server.addMember("al", "Al");
    window.history.replaceState(null, "", linkFor("sam@example.test"));
    const { backend, text } = await mount({ person: AL });
    expect(text()).toContain("You are signed in as Al.");
    expect(backend.calls).not.toContain("signInWithLink");
    expect(window.location.href).toBe(PAGE);
  });
});

describe("joining the group", () => {
  it("asks for the code and a name, and says first what the group will see", async () => {
    const { text, one, saved, backend } = await mount({ person: AL, courses: { ballyowen: played() } });
    expect(text()).toContain("Everyone in the group will see your name, the courses you have played, and your rounds with their dates, scores and notes.");
    expect(one<HTMLInputElement>('input[name="name"]').value).toBe("Al");
    expect(one<HTMLInputElement>('input[name="name"]').maxLength).toBe(30);
    expect(server.records.size).toBe(0);
    expect(saved().sync).toBeUndefined();
    // Nobody's records are asked for before joining.
    expect(backend.calls).toEqual(["joined"]);
  });

  it("joins with the code in any case and with spaces around it", async () => {
    const { fill, text, rows } = await mount({ person: AL });
    await fill({ code: "  BIRDIE-fescue-41 ", name: "  Al K " }, "Join the group");
    expect(server.account("al")).toMatchObject({ name: "Al K", record: '{"version":1,"courses":{}}', deleted: [] });
    expect(text()).toContain("You are signed in as Al K.");
    expect(rows()).toEqual(["1Al K (you) Played0 of 50 Top 250 Rounds0"]);
  });

  it.each([
    ["the wrong code", "Birdie-Fescue-41", "nope"],
    ["no code set up yet", null, "Birdie-Fescue-41"],
  ])("with %s says that code didn't work, and uploads nothing", async (_, stored, typed) => {
    server.code = stored;
    const { fill, text, one } = await mount({ person: AL, courses: { ballyowen: played() } });
    await fill({ code: typed, name: "Alan" }, "Join the group");
    expect(text()).toContain("That code didn't work.");
    expect(server.members.size + server.records.size).toBe(0);
    expect(one<HTMLInputElement>('input[name="name"]').value).toBe("Alan");
  });

  it.each([
    [{ code: "", name: "Al" }, "Enter the invite code."],
    [{ code: "Birdie-Fescue-41", name: "   " }, "Enter a name."],
    [{ code: "Birdie-Fescue-41", name: "x".repeat(31) }, "Use a name of at most 30 characters."],
  ])("checks the form before sending anything: %o", async (values, message) => {
    const { fill, text } = await mount({ person: AL });
    await fill(values, "Join the group");
    expect(text()).toContain(message);
    expect(server.members.size).toBe(0);
  });

  it("asks only for the name when joining stopped halfway, now or on the next visit", async () => {
    const { fill, text, one, all, backend } = await mount({ person: AL });
    const { updateAccount } = backend;
    backend.updateAccount = async (...args) => {
      backend.fail = "offline";
      await updateAccount.apply(backend, args);
    };
    await fill({ code: "Birdie-Fescue-41", name: "Alan" }, "Join the group");
    expect(text()).toContain("The group could not be reached.");
    expect(text()).toContain("Your invite code was accepted.");
    expect(all('input[name="code"]')).toHaveLength(0);
    expect(one<HTMLInputElement>('input[name="name"]').value).toBe("Alan");

    const next = await mount({ person: AL });
    expect(next.all('input[name="code"]')).toHaveLength(0);
    expect(next.text()).toContain("Everyone in the group will see your name");
    await next.fill({ name: "Alan" }, "Join the group");
    expect(next.text()).toContain("You are signed in as Alan.");
  });

  it("carries on when the code was accepted but the answer was lost", async () => {
    const { fill, text } = await mount({ person: AL });
    server.members.add("al");
    await fill({ code: "Birdie-Fescue-41", name: "Al" }, "Join the group");
    expect(text()).toContain("You are signed in as Al.");
  });

  it("goes straight to the group on another device, and lets the name be changed", async () => {
    server.addMember("al", "Al", { ballyowen: played(round("r1")) });
    const { text, press, fill, find, rows, storage, all } = await mount({ person: AL });
    expect(text()).toContain("You are signed in as Al.");
    expect(all('input[name="code"]')).toHaveLength(0);
    await press("Change name");
    await fill({ name: "" }, "Save name");
    expect(text()).toContain("Enter a name.");
    await fill({ name: "Alex" }, "Save name");
    expect(server.account("al")).toMatchObject({ name: "Alex" });
    expect(server.courses("al").ballyowen?.rounds).toHaveLength(1);
    expect(rows()[0]).toContain("Alex (you)");
    expect(find("Save name")).toBeUndefined();
    expect(JSON.parse(storage.getItem(OWNER_KEY) ?? "").name).toBe("Alex");
  });

  it("never makes a missing record by changing the name, and asks for the name again instead", async () => {
    server.addMember("al", "Al", { ballyowen: played(round("r1")) });
    const laptop = new MemoryStorage();
    await mount({ person: AL, storage: laptop });
    const phone = await mount({ person: AL });
    // Only the record is deleted, while the page is open and does not know.
    server.records.delete("al");
    await phone.press("Change name");
    await phone.fill({ name: "Alex" }, "Save name");
    expect(server.records.size).toBe(0);
    expect(phone.text()).toContain("Your invite code was accepted.");
    expect(phone.one<HTMLInputElement>('input[name="name"]').value).toBe("Alex");
    expect(phone.saved().courses.ballyowen.rounds).toHaveLength(1);
    await phone.press("Join the group");
    expect(server.account("al").name).toBe("Alex");
    expect(phone.text()).toContain("with 1 played course and 1 round");
    expect(phone.saved().courses.ballyowen.rounds).toHaveLength(1);
    expect(server.courses("al")).toEqual({});

    // The person's other linked browser asks too, and loses nothing.
    const other = await mount({ person: AL, storage: laptop });
    expect(other.text()).toContain("with 1 played course and 1 round");
    expect(other.saved().courses.ballyowen.rounds).toHaveLength(1);
    await other.press("Add to my account");
    expect(server.courses("al").ballyowen?.rounds).toHaveLength(1);
  });

  it("shows the join form when the name is changed after the person was removed", async () => {
    server.addMember("al", "Al");
    const { press, fill, text } = await mount({ person: AL });
    await press("Change name");
    server.remove("al");
    await fill({ name: "Alex" }, "Save name");
    expect(text()).toContain("This account is not in the group any more.");
    expect(server.records.size).toBe(0);
  });

  it("shows no one's records to someone who has not joined", async () => {
    server.addMember("sam", "Sam", { ballyowen: played() });
    const { root } = await mount({ person: AL });
    expect(root.textContent).not.toContain("Sam");
    expect(root.textContent).not.toContain("Leaderboard");
    expect(root.textContent).not.toContain("Played by");
  });
});

describe("a record this browser already holds", () => {
  const mine = { ballyowen: played(round("m1"), round("m2", "2026-11-01")), "rock-spring": played() };

  it("is offered with its counts, and nothing syncs until one button is chosen", async () => {
    server.addMember("al", "Al");
    server.addMember("sam", "Sam", { "knoll-west": played() });
    const { text, toggleFor, root, rows } = await mount({ person: AL, courses: mine });
    expect(text()).toContain("with 2 played courses and 2 rounds");
    expect(text()).toContain("Not synced: choose what to do with the record in this browser first.");
    toggleFor("Yale Golf Course").click();
    await vi.advanceTimersByTimeAsync(SYNC_DELAY * 2);
    expect(server.courses("al")).toEqual({});
    // The notice does not claim that the account holds it, and friends can still be seen.
    expect(root.textContent).toContain("Your record is saved in this browser.");
    expect(rows().join()).toContain("Sam");
  });

  it("moves into the account with Add to my account", async () => {
    server.addMember("al", "Al");
    const { press, text, root, rows, all } = await mount({ person: AL, courses: mine });
    await press("Add to my account");
    expect(server.courses("al")).toEqual(mine);
    expect(text()).toContain("Your record is synced.");
    expect(text()).not.toContain("Add this browser's record");
    expect(rows()).toEqual(["1Al (you) Played2 of 50 Top 252 Rounds2"]);
    expect(root.textContent).toContain("Your record is saved in your account and in this browser, and the group can see it.");
    expect(root.textContent).toContain("Before booking, check each course's residency rules and current status.");
    expect(all(".copies")).toHaveLength(0);
  });

  it("is set aside with Don't add it, and the copy can be downloaded and deleted", async () => {
    server.addMember("al", "Al", { "knoll-west": played() });
    const { press, one, env, storage, toggleFor, all } = await mount({ person: AL, courses: mine });
    await press("Don't add it");
    expect(toggleFor("Knoll West").getAttribute("aria-label")).toBe("Played: Knoll West");
    expect(toggleFor("Ballyowen").getAttribute("aria-label")).toBe("Mark played: Ballyowen");
    const notice = one('[aria-labelledby="replaced-heading"]');
    expect(notice.textContent).toContain("Records set aside");
    const [download, remove] = [...notice.querySelectorAll("button")];
    const when = new Date().toISOString();
    expect(download?.getAttribute("aria-label")).toBe(`Download record set aside on ${when}`);
    download?.click();
    expect(env.download).toHaveBeenCalledTimes(1);
    expect(env.download.mock.calls[0]?.[0]).toBe(`${REPLACED_PREFIX}${when}.json`.replaceAll(":", "-"));
    expect(JSON.parse(env.download.mock.calls[0]?.[1] ?? "")).toEqual({ version: 1, courses: mine });
    env.confirm.mockReturnValueOnce(false);
    remove?.click();
    expect(storage.getItem(`${REPLACED_PREFIX}${when}`)).not.toBeNull();
    one('[aria-labelledby="replaced-heading"] [data-action="delete-copy"]').click();
    expect(env.confirm).toHaveBeenLastCalledWith("Delete this record that was set aside? It cannot be recovered.");
    expect(all('[aria-labelledby="replaced-heading"]')).toHaveLength(0);
  });

  it("stays when there is no room to keep a copy, and the app says so", async () => {
    server.addMember("al", "Al");
    const { press, storage, text, toggleFor } = await mount({ person: AL, courses: mine });
    storage.failWrites = true;
    await press("Don't add it");
    expect(text()).toContain("Nothing was replaced: this browser has no room to keep a copy of the record it holds.");
    expect(toggleFor("Ballyowen").getAttribute("aria-label")).toBe("Played: Ballyowen");
  });

  it("that belongs to someone else is never combined, and is named", async () => {
    server.addMember("al", "Al");
    server.addMember("sam", "Sam", { "knoll-west": played() });
    const storage = new MemoryStorage();
    const first = await mount({ storage, person: AL, courses: mine });
    await first.press("Add to my account");
    const { text, press, find, saved, storage: same } = await mount({ storage, person: SAM });
    expect(text()).toContain("This browser holds Al's record");
    expect(find("Sign out")).toBeDefined();
    expect(Object.keys(server.courses("sam"))).toEqual(["knoll-west"]);
    await press("Switch to my record");
    expect(saved().courses).toEqual({ "knoll-west": played() });
    expect(JSON.parse(same.getItem(OWNER_KEY) ?? "")).toEqual({ uid: "sam", name: "Sam" });
    expect(server.courses("al")).toEqual(mine);
  });
});

describe("the state of the sync", () => {
  it("says when it is syncing and when it is synced", async () => {
    server.addMember("al", "Al");
    const { text, toggleFor } = await mount({ person: AL });
    expect(text()).toContain("Your record is synced.");
    toggleFor("Ballyowen").click();
    expect(text()).toContain("Syncing your record…");
    await vi.advanceTimersByTimeAsync(SYNC_DELAY);
    expect(text()).toContain("Your record is synced.");
    expect(server.courses("al").ballyowen?.played).toBe(true);
  });

  it.each([
    ["offline", "Not synced: your account could not be reached."],
    ["limit", "Not synced: your account could not be used. The group has used all of Firebase's free limit for today."],
    ["denied", "Not synced: your account did not accept the changes."],
  ] as const)("says why it is not synced on %s, that changes are safe, and tries again when asked", async (code, message) => {
    server.addMember("al", "Al");
    const { text, toggleFor, backend, press } = await mount({ person: AL });
    backend.fail = code;
    toggleFor("Ballyowen").click();
    await vi.advanceTimersByTimeAsync(SYNC_DELAY);
    expect(text()).toContain(message);
    expect(text()).toContain("Your changes are safe in this browser meanwhile.");
    backend.fail = null;
    await press("Try again");
    expect(text()).toContain("Your record is synced.");
    expect(server.courses("al").ballyowen?.played).toBe(true);
  });

  it("does not call changes safe when this browser could not save them", async () => {
    server.addMember("al", "Al");
    const { text, toggleFor, storage, press, root, saved } = await mount({ person: AL });
    storage.failWrites = true;
    toggleFor("Ballyowen").click();
    await vi.advanceTimersByTimeAsync(SYNC_DELAY);
    expect(text()).toContain("Not synced: this browser's storage is unavailable or full.");
    expect(text()).not.toContain("safe");
    expect(root.textContent).toContain("Your changes were not saved");
    // With room again, one tap saves and syncs them, and both notices go.
    storage.failWrites = false;
    await press("Try again");
    expect(text()).toContain("Your record is synced.");
    expect(root.textContent).not.toContain("Your changes were not saved");
    expect(saved().courses.ballyowen.played).toBe(true);
    expect(server.courses("al").ballyowen?.played).toBe(true);
  });

  it("syncs when the page becomes visible again and when the connection returns", async () => {
    server.addMember("al", "Al");
    const { toggleFor, backend } = await mount({ person: AL });
    const elsewhere = (id: string) =>
      server.records.set("al", { ...server.account("al"), record: JSON.stringify({ version: 1, courses: { ...server.courses("al"), [id]: played() } }) });
    elsewhere("ballyowen");
    await setVisible(false);
    expect(toggleFor("Ballyowen").getAttribute("aria-label")).toBe("Mark played: Ballyowen");
    await setVisible(true);
    expect(toggleFor("Ballyowen").getAttribute("aria-label")).toBe("Played: Ballyowen");
    elsewhere("knoll-west");
    backend.fail = null;
    window.dispatchEvent(new Event("online"));
    await settle();
    expect(toggleFor("Knoll West").getAttribute("aria-label")).toBe("Played: Knoll West");
  });

  it("keeps what is being typed, and where the caret is, when a sync brings changes", async () => {
    server.addMember("al", "Al");
    const { find, one, all } = await mount({ person: AL });
    find("Ballyowen")?.click();
    const notes = () => one<HTMLInputElement>('.round-form [name="notes"]');
    notes().focus();
    notes().value = "half typed";
    notes().setSelectionRange(4, 4);
    server.records.set("al", { ...server.account("al"), record: '{"version":1,"courses":{"ballyowen":{"played":true}}}' });
    window.dispatchEvent(new Event("online"));
    await settle();
    expect(all(".record").map((record) => record.textContent).filter(Boolean)).toEqual(["Played"]);
    expect(document.activeElement).toBe(notes());
    expect([notes().value, notes().selectionStart]).toEqual(["half typed", 4]);
  });

  it("sees a change another tab made, and syncs it if that tab is gone", async () => {
    server.addMember("al", "Al");
    const { storage, saved, toggleFor } = await mount({ person: AL });
    storage.setItem(RECORD_KEY, JSON.stringify({ ...saved(), courses: { ballyowen: played() } }));
    window.dispatchEvent(new StorageEvent("storage", { key: RECORD_KEY }));
    expect(toggleFor("Ballyowen").getAttribute("aria-label")).toBe("Played: Ballyowen");
    await vi.advanceTimersByTimeAsync(SYNC_DELAY);
    expect(server.courses("al").ballyowen?.played).toBe(true);
  });

  it("brings the account's record back when another page clears localStorage", async () => {
    server.addMember("al", "Al", { ballyowen: played(round("r1")) });
    const { storage, toggleFor, text } = await mount({ person: AL });
    storage.clear();
    window.dispatchEvent(new StorageEvent("storage", { key: null }));
    await settle();
    expect(toggleFor("Ballyowen").getAttribute("aria-label")).toBe("Played: Ballyowen");
    expect(text()).toContain("Your record is synced.");
  });

  it("follows another tab that changes whose record the browser holds", async () => {
    server.addMember("al", "Al");
    const { storage, text } = await mount({ person: AL, courses: { ballyowen: played() } });
    expect(text()).toContain("Add this browser's record to your account?");
    storage.setItem(OWNER_KEY, JSON.stringify({ uid: "sam", name: "Sam" }));
    window.dispatchEvent(new StorageEvent("storage", { key: OWNER_KEY }));
    expect(text()).toContain("This browser holds Sam's record");
  });

  it("shows a record another tab has set aside", async () => {
    const { storage, all } = await mount();
    storage.setItem(`${REPLACED_PREFIX}2026-12-01T00:00:00.000Z`, "{}");
    window.dispatchEvent(new StorageEvent("storage", { key: `${REPLACED_PREFIX}2026-12-01T00:00:00.000Z` }));
    expect(all('[aria-labelledby="replaced-heading"] li')).toHaveLength(1);
  });
});

describe("importing while linked", () => {
  const importFile = async (one: <T extends Element>(selector: string) => T, courses: unknown) => {
    const input = one<HTMLInputElement>('[data-part="import-file"]');
    Object.defineProperty(input, "files", { value: [new File([JSON.stringify({ version: 1, courses })], "r.json")], configurable: true });
    input.dispatchEvent(new Event("change"));
    vi.useRealTimers();
    await new Promise((resolve) => setTimeout(resolve, 20));
  };

  it("says that the account will hold exactly the file", async () => {
    server.addMember("al", "Al");
    const { one, env } = await mount({ person: AL });
    env.confirm.mockReturnValueOnce(false);
    await importFile(one, { ballyowen: played() });
    expect(env.confirm.mock.calls[0]?.[0]).toContain(
      "This browser is linked to Al's account. At the next sync, that account will hold exactly what this file holds, whatever other devices have changed.",
    );
  });

  it("says nothing about an account when there is none", async () => {
    const { one, env } = await mount();
    await importFile(one, { ballyowen: played() });
    expect(env.confirm.mock.calls[0]?.[0]).not.toContain("account");
  });
});

describe("signing out", () => {
  it("syncs what is left first, keeps the record here, and shows no friends", async () => {
    server.addMember("al", "Al");
    server.addMember("sam", "Sam", { ballyowen: played() });
    const { toggleFor, press, text, root, saved, env, backend } = await mount({ person: AL });
    toggleFor("Knoll West").click();
    await press("Sign out");
    expect(server.courses("al")["knoll-west"]?.played).toBe(true);
    expect(env.confirm).not.toHaveBeenCalled();
    expect(backend.person).toBeNull();
    expect(text()).toContain("You are signed out. Your record is still in this browser.");
    expect(root.textContent).not.toContain("Sam");
    expect(root.textContent).toContain("Your record is saved in this browser.");
    expect(saved().courses["knoll-west"].played).toBe(true);
    expect(saved().sync.uid).toBe("al");
  });

  it("asks first when changes could not be synced, and they sync the next time that person signs in", async () => {
    server.addMember("al", "Al");
    const { toggleFor, press, env, backend, text, storage } = await mount({ person: AL });
    toggleFor("Knoll West").click();
    backend.fail = "offline";
    env.confirm.mockReturnValueOnce(false);
    await press("Sign out");
    expect(env.confirm).toHaveBeenCalledWith(
      "Some changes have not synced to your account. Sign out anyway? They stay in this browser and will sync the next time you sign in here.",
    );
    expect(backend.person).not.toBeNull();
    await press("Sign out");
    expect(backend.person).toBeNull();
    expect(text()).toContain("You are signed out.");
    await mount({ storage, person: AL });
    expect(server.courses("al")["knoll-west"]?.played).toBe(true);
  });

  it("follows a sign-out in another tab", async () => {
    server.addMember("al", "Al");
    const { backend, text } = await mount({ person: AL });
    backend.setPerson(null);
    await settle();
    expect(text()).toContain("You are signed out.");
  });

  it("does not ask about changes when the record is not linked to the person", async () => {
    server.addMember("al", "Al");
    const { press, env, backend } = await mount({ person: AL, courses: { ballyowen: played() } });
    await press("Sign out");
    expect(env.confirm).not.toHaveBeenCalled();
    expect(backend.person).toBeNull();
  });
});

describe("friends' records", () => {
  const samsCourses = {
    ballyowen: played(round("s1", "2026-09-01", 92), round("s2", "2026-10-05", 84, "Blue tees")),
    "rock-spring": played(),
    retired: played(round("s3")),
  };

  beforeEach(() => {
    server.addMember("al", "Al", { "knoll-west": played(round("a1")) });
    server.addMember("sam", "Sam", samsCourses);
    server.addMember("jo", "Jo", { ballyowen: played() });
  });

  it("make a leaderboard of everyone, with the person marked", async () => {
    const { rows, find } = await mount({ person: AL });
    expect(rows()).toEqual([
      "1Sam Played2 of 50 Top 252 Rounds2",
      "2Al (you) Played1 of 50 Top 251 Rounds1",
      "3Jo Played1 of 50 Top 251 Rounds0",
    ]);
    expect(find("Al, show their record")).toBeUndefined();
  });

  it("show who has played a course, and how many in the list", async () => {
    const { find, one, all } = await mount({ person: AL });
    const cards = all("li.card").filter((card) => card.textContent?.includes("Played by"));
    expect(cards.map((card) => card.textContent?.match(/Played by \d friends?/)?.[0])).toEqual(["Played by 2 friends", "Played by 1 friend"]);
    find("Ballyowen")?.click();
    const friends = [...one(".details .info").querySelectorAll("dt")].find((dt) => dt.textContent === "Friends");
    expect(friends?.nextElementSibling?.innerHTML).toBe("Jo: Played<br>Sam: 2 rds · best 84");
  });

  it("show in the table too", async () => {
    const { all } = await mount({ person: AL, wide: true });
    expect(all("tr.course").filter((row) => row.textContent?.includes("Played by"))).toHaveLength(2);
  });

  it("open in the course list, stats and logo wall under a line naming the friend, with nothing to change", async () => {
    const { press, one, all, find, toggleFor, root } = await mount({ person: AL });
    const heading = () => one("#played-heading").textContent;
    const ringed = () => {
      const ranked = [...COURSES].sort((a, b) => a.rank - b.rank);
      return all('[data-part="wall"] li').flatMap((item, index) => (item.classList.contains("played") ? [ranked[index]?.id] : []));
    };
    const markOf = (name: string) => {
      const card = all("li.card").find((li) => li.querySelector('[data-action="open"]')?.textContent === name);
      return card?.querySelector(".cell-record")?.lastElementChild;
    };
    expect([heading(), ringed()]).toEqual(["1 of 50 played 2% of the list", ["knoll-west"]]);
    await press("Sam, show their record");
    expect(one('[data-part="viewing"]').textContent).toContain("Showing Sam's record");
    expect(document.activeElement?.textContent).toBe("Back to my record");
    expect([heading(), ringed()]).toEqual(["2 of 50 played 4% of the list", ["ballyowen", "rock-spring"]]);
    expect(one('[data-part="wall-note"]').textContent).toContain("The courses Sam has played have their color and a ring.");
    expect(one('[data-part="stats"]').textContent).toContain("Rounds logged2");
    // The played mark is plain text, not a button that is switched off.
    expect(all('[data-action="toggle"]')).toHaveLength(0);
    expect([markOf("Ballyowen")?.outerHTML, markOf("Knoll West")?.outerHTML]).toEqual([
      '<span class="mark mark-played"><span aria-hidden="true">✓</span> Played</span>',
      '<span class="mark">Not played</span>',
    ]);
    find("Ballyowen")?.click();
    expect(one(".rounds").textContent).toContain("Blue tees");
    expect(all(".round-form, .rounds .del")).toHaveLength(0);
    expect((find("Import data") as HTMLElement).hidden).toBe(true);
    // Filters, search and sort work on the friend's record.
    all('[data-action="status"]').find((chip) => chip.textContent === "Played")?.click();
    const select = one<HTMLSelectElement>("#sort");
    select.value = "name";
    select.dispatchEvent(new Event("change"));
    expect(all("button.name").filter((b) => b.dataset.action === "open").map((b) => b.textContent)).toEqual(["Ballyowen", "Rock Spring"]);
    expect(select.selectedOptions[0]?.textContent).toBe("Name");
    expect([...select.options].at(-1)?.textContent).toBe("Record");

    await press("Back to my record");
    expect(one('[data-part="viewing"]').hidden).toBe(true);
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Sam, show their record");
    expect(toggleFor("Knoll West").textContent).toBe("✓ Played");
    expect([heading(), ringed()]).toEqual(["1 of 50 played 2% of the list", ["knoll-west"]]);
    expect(one('[data-part="wall-note"]').textContent).toContain("when you mark the course played");
    expect((find("Import data") as HTMLElement).hidden).toBe(false);
    expect(root.textContent).toContain("1 of 50 courses");
  });

  it("stay on show, with the filters, when another tab changes the person's own record", async () => {
    const { press, storage, saved, one, find } = await mount({ person: AL });
    await press("Sam, show their record");
    find("Ballyowen")?.click();
    storage.setItem(RECORD_KEY, JSON.stringify({ ...saved(), courses: {} }));
    window.dispatchEvent(new StorageEvent("storage", { key: RECORD_KEY }));
    expect(one('[data-part="viewing"]').textContent).toContain("Sam");
    expect(one(".details").textContent).toContain("Blue tees");
  });

  it("load again when the page becomes visible a minute after the last load, and not sooner", async () => {
    const { rows, backend } = await mount({ person: AL });
    const loads = () => backend.calls.filter((call) => call === "group").length;
    expect(loads()).toBe(1);
    server.addMember("kim", "Kim");
    await vi.advanceTimersByTimeAsync(59_000);
    await setVisible(true);
    expect(loads()).toBe(1);
    await vi.advanceTimersByTimeAsync(1_000);
    await setVisible(true);
    expect(loads()).toBe(2);
    expect(rows().join()).toContain("Kim");
  });

  it("load again from the Refresh button, and are never saved in the browser", async () => {
    const { rows, press, storage } = await mount({ person: AL });
    server.addMember("kim", "Kim");
    await press("Refresh");
    expect(rows().join()).toContain("Kim");
    const stored = Array.from({ length: storage.length }, (_, i) => storage.getItem(storage.key(i) ?? "")).join();
    expect(stored).not.toContain("Sam");
    expect(stored).not.toContain("Blue tees");
  });

  it("stay on the page with a note when they cannot be refreshed", async () => {
    const { rows, press, backend, text } = await mount({ person: AL });
    backend.fail = "offline";
    await press("Refresh");
    expect(text()).toContain("Friends' records could not be refreshed, so they may be out of date.");
    expect(rows()).toHaveLength(3);
    backend.fail = null;
    await press("Refresh");
    expect(text()).not.toContain("could not be refreshed");
  });

  it("escape names and notes", async () => {
    const attack = '<img src=x onerror="alert(1)">';
    server.addMember("eve", attack, { ballyowen: played(round("e1", "2026-10-01", 80, attack)) });
    const { root, press, find } = await mount({ person: AL });
    find("Ballyowen")?.click();
    await press(`${attack}, show their record`);
    expect(root.querySelector("img:not(.tile img)")).toBeNull();
    expect(root.querySelector(".rounds .notes")?.textContent).toBe(attack);
  });

  it("say when one record cannot be shown, and show the others", async () => {
    server.save("jo", { name: "Jo", record: '{"version":9}', deleted: [] });
    const { rows, find } = await mount({ person: AL });
    expect(rows().at(-1)).toBe("–JoThis record cannot be shown.");
    expect(find("Jo, show their record")).toBeUndefined();
    expect(find("Sam, show their record")).toBeDefined();
  });

  it("go away when the person is removed, whose own record stays, and the join form shows again", async () => {
    const { press, root, toggleFor, text, one } = await mount({ person: AL });
    await press("Sam, show their record");
    server.remove("al");
    await press("Refresh");
    expect(one('[data-part="viewing"]').hidden).toBe(true);
    expect(root.textContent).not.toContain("Sam");
    expect(toggleFor("Knoll West").getAttribute("aria-label")).toBe("Played: Knoll West");
    expect(text()).toContain("This account is not in the group any more. Your record is still in this browser.");
    expect(one('input[name="code"]')).toBeDefined();
  });

  it("offer the browser's record again after the person is removed and joins again", async () => {
    const { fill, press, text } = await mount({ person: AL });
    server.remove("al");
    await press("Refresh");
    await fill({ code: "Birdie-Fescue-41", name: "Al" }, "Join the group");
    expect(text()).toContain("with 1 played course and 1 round");
    await press("Add to my account");
    expect(server.courses("al")["knoll-west"]?.rounds).toHaveLength(1);
  });

  it("do not make a missing record look deleted: the name is asked for and the browser's record offered", async () => {
    const storage = new MemoryStorage();
    await mount({ person: AL, storage });
    server.records.delete("al");
    const { text, fill, toggleFor } = await mount({ person: AL, storage });
    expect(text()).toContain("Your invite code was accepted.");
    await fill({ name: "Al" }, "Join the group");
    expect(text()).toContain("with 1 played course and 1 round");
    expect(toggleFor("Knoll West").getAttribute("aria-label")).toBe("Played: Knoll West");
  });

  it("say how to invite others when nobody else has joined", async () => {
    server.remove("sam");
    server.remove("jo");
    const { text, rows } = await mount({ person: AL });
    expect(rows()).toHaveLength(1);
    expect(text()).toContain("No friends have joined yet. To invite them, send them this page's address and the invite code.");
  });
});

describe("when the account cannot be reached", () => {
  it("keeps the person's own record working, and carries on when it can be", async () => {
    server.addMember("al", "Al", { ballyowen: played() });
    const { text, toggleFor, press, backend } = await mount({
      person: AL,
      load: (loaded) => {
        loaded.fail = "offline";
        return Promise.resolve(loaded);
      },
    });
    expect(text()).toContain("your account could not be reached. The record in this browser works as before");
    toggleFor("Knoll West").click();
    expect(toggleFor("Knoll West").getAttribute("aria-label")).toBe("Played: Knoll West");
    await press("Try again");
    expect(text()).toContain("your account could not be reached");
    backend.fail = null;
    await press("Try again");
    // This browser's record was never linked, so it is offered now.
    expect(text()).toContain("Add this browser's record to your account?");
  });

  it("tries again when the page becomes visible", async () => {
    server.addMember("al", "Al");
    const { text, backend } = await mount({
      person: AL,
      load: (loaded) => {
        loaded.fail = "limit";
        return Promise.resolve(loaded);
      },
    });
    expect(text()).toContain("The group has used all of Firebase's free limit for today.");
    backend.fail = null;
    await setVisible(true);
    expect(text()).toContain("You are signed in as Al.");
  });

  it("drops a late answer about someone who has not joined, once someone else has signed in", async () => {
    server.addMember("sam", "Sam");
    const { backend, text } = await mount();
    let answer = () => {};
    backend.during = () => {
      backend.setPerson(SAM);
      return new Promise<void>((resolve) => (answer = resolve));
    };
    backend.setPerson(AL);
    await settle();
    expect(text()).toContain("You are signed in as Sam.");
    answer();
    await settle();
    expect(text()).toContain("You are signed in as Sam.");
    expect(text()).not.toContain("Invite code");
  });

  it("drops an answer that arrives after someone else has signed in", async () => {
    server.addMember("al", "Al", { ballyowen: played() });
    server.addMember("sam", "Sam");
    const { backend, text, toggleFor } = await mount();
    backend.during = () => backend.setPerson(SAM);
    backend.setPerson(AL);
    await settle();
    expect(text()).toContain("You are signed in as Sam.");
    expect(toggleFor("Ballyowen").getAttribute("aria-label")).toBe("Mark played: Ballyowen");
  });
});

it("gives every control in the section a name", async () => {
  server.addMember("al", "Al");
  server.addMember("sam", "Sam", Object.fromEntries(COURSES.slice(0, 3).map((course) => [course.id, played()])));
  for (const person of [null, AL, SAM, { ...AL, uid: "new" }]) {
    const { friends } = await mount({ person });
    for (const input of friends().querySelectorAll("input")) {
      expect(friends().querySelector(`label[for="${input.id}"]`)?.textContent, input.name).toBeTruthy();
    }
    for (const button of friends().querySelectorAll("button")) {
      expect(button.getAttribute("aria-label") ?? button.textContent).toBeTruthy();
    }
  }
});

describe("keyboard focus", () => {
  /** The data-focus key of the focused control or heading, or its id. "" when nothing has focus. */
  const focused = () => {
    const el = document.activeElement;
    return el instanceof HTMLElement && el !== document.body ? (el.dataset.focus ?? el.id) : "";
  };
  type Page = Awaited<ReturnType<typeof mount>>;
  /** Presses a button. A keyboard or a mouse focuses it first, and Safari on an iPhone does not. */
  const tap = async (page: Page, label: string, focusFirst = true) => {
    if (focusFirst) page.find(label)?.focus();
    await page.press(label);
  };
  const type = (page: Page, name: string, value: string) => {
    const input = page.one<HTMLInputElement>(`[data-part="friends"] input[name="${name}"]`);
    input.focus();
    input.value = value;
  };

  describe.each([
    ["when the tapped button takes focus", true],
    ["when it does not, as on an iPhone", false],
  ])("follows the person's own tap, %s", (_, focusFirst) => {
    it("to the invite code after signing in with Google", async () => {
      const page = await mount();
      await tap(page, "Continue with Google", focusFirst);
      expect(focused()).toBe("group:code");
    });

    it("to the heading after signing in with Google as someone who has joined", async () => {
      server.addMember("al", "Al");
      const page = await mount();
      await tap(page, "Continue with Google", focusFirst);
      expect(focused()).toBe("group:heading");
    });

    it("to the question about this browser's record after joining, and shows all of it", async () => {
      const scrolled = vi.fn<(this: Element) => void>();
      Element.prototype.scrollIntoView = scrolled;
      cleanUp.push(() => Reflect.deleteProperty(Element.prototype, "scrollIntoView"));
      const page = await mount({ person: AL, courses: { ballyowen: played() } });
      type(page, "code", "Birdie-Fescue-41");
      await tap(page, "Join the group", focusFirst);
      expect(focused()).toBe("group:question");
      expect(document.activeElement?.textContent).toBe("Add this browser's record to your account?");
      expect(scrolled.mock.contexts.at(-1)).toBe(page.one(".notice-warning"));
    });

    it("to the heading after joining when there is nothing to ask", async () => {
      const page = await mount({ person: AL });
      type(page, "code", "Birdie-Fescue-41");
      await tap(page, "Join the group", focusFirst);
      expect(focused()).toBe("group:heading");
    });

    it("to the name field on Change name, and back to the button on Cancel and after saving", async () => {
      server.addMember("al", "Al");
      const page = await mount({ person: AL });
      await tap(page, "Change name", focusFirst);
      expect(focused()).toBe("group:name");
      await tap(page, "Cancel", focusFirst);
      expect(focused()).toBe("group:rename");
      await tap(page, "Change name", focusFirst);
      type(page, "name", "Alex");
      await tap(page, "Save name", focusFirst);
      expect(focused()).toBe("group:rename");
    });

    it("to the name field when saving a name finds that the record is gone", async () => {
      server.addMember("al", "Al");
      const page = await mount({ person: AL });
      await tap(page, "Change name", focusFirst);
      server.records.delete("al");
      await tap(page, "Save name", focusFirst);
      expect(page.text()).toContain("Your invite code was accepted.");
      expect(focused()).toBe("group:name");
    });

    it("to whose record this browser holds, and to the heading after signing out from there", async () => {
      server.addMember("al", "Al");
      server.addMember("sam", "Sam", { ballyowen: played() });
      const { storage } = await mount({ person: SAM });
      const page = await mount({ storage });
      await tap(page, "Continue with Google", focusFirst);
      expect(focused()).toBe("group:question");
      expect(document.activeElement?.textContent).toBe("This browser holds Sam's record");
      await tap(page, "Sign out", focusFirst);
      expect(focused()).toBe("group:heading");
    });

    it("to the join form when Refresh finds that the person was removed", async () => {
      server.addMember("al", "Al");
      const page = await mount({ person: AL });
      server.remove("al");
      await tap(page, "Refresh", focusFirst);
      expect(focused()).toBe("group:code");
    });

    it("to Try again while the account cannot be reached, then to the question", async () => {
      server.addMember("al", "Al");
      const page = await mount({
        person: AL,
        courses: { ballyowen: played() },
        load: (backend) => {
          backend.fail = "offline";
          return Promise.resolve(backend);
        },
      });
      await tap(page, "Try again", focusFirst);
      expect(focused()).toBe("group:enter");
      page.backend.fail = null;
      await tap(page, "Try again", focusFirst);
      expect(focused()).toBe("group:question");
    });

    it("to a question that a sync raises when it is tried again", async () => {
      server.addMember("al", "Al");
      const page = await mount({
        person: AL,
        courses: { ballyowen: played() },
        load: (backend) => {
          vi.spyOn(backend, "updateAccount").mockRejectedValueOnce(new BackendError("offline"));
          return Promise.resolve(backend);
        },
      });
      expect(page.text()).toContain("Not synced: your account could not be reached.");
      await tap(page, "Try again", focusFirst);
      expect(focused()).toBe("group:question");
    });
  });

  it("goes to the invite code, or to the address it asks for, when the person opens a sign-in link", async () => {
    window.history.replaceState(null, "", linkFor("al@example.test"));
    const storage = new MemoryStorage();
    storage.setItem(EMAIL_KEY, "al@example.test");
    await mount({ storage });
    expect(focused()).toBe("group:code");

    window.history.replaceState(null, "", linkFor("al@example.test"));
    const page = await mount();
    expect(focused()).toBe("group:email");
    type(page, "email", "sam@example.test");
    await tap(page, "Sign in");
    expect(page.text()).toContain("This sign-in link was sent to a different email address.");
    expect(focused()).toBe("group:email");
    type(page, "email", "al@example.test");
    await tap(page, "Sign in");
    expect(focused()).toBe("group:code");
  });

  it("goes to the email field when the person asks for a new link", async () => {
    window.history.replaceState(null, "", linkFor("al@example.test"));
    const page = await mount();
    await tap(page, "Send a new link");
    expect(page.find("Email me a link")).toBeDefined();
    expect(focused()).toBe("group:email");
  });

  it("stays put when signing in or saving a name does not work", async () => {
    server.addMember("al", "Al");
    const page = await mount();
    page.backend.failSignIn = "popup-closed";
    await tap(page, "Continue with Google");
    expect(focused()).toBe("group:google");
    page.backend.setPerson(AL);
    await settle();
    await tap(page, "Change name");
    page.backend.fail = "offline";
    await tap(page, "Save name");
    expect(focused()).toBe("group:save-name");
  });

  it("is not taken by a page load, whatever that finds", async () => {
    server.addMember("sam", "Sam");
    for (const person of [null, AL, SAM]) {
      await mount({ person, courses: { ballyowen: played() } });
      expect(focused(), person?.uid).toBe("");
    }
  });

  it("is not taken by a sync, a refresh or a sign-in that the person did not start here", async () => {
    server.addMember("al", "Al");
    const page = await mount();
    page.one("#search").focus();
    page.backend.setPerson(AL);
    await settle();
    expect(page.text()).toContain("You are signed in as Al.");
    expect(focused()).toBe("search");
    // The record is deleted and made again, so the next sync has a question.
    page.toggleFor("Ballyowen").click();
    server.records.delete("al");
    server.addMember("al", "Al");
    await vi.advanceTimersByTimeAsync(SYNC_DELAY);
    expect(page.find("Add to my account")).toBeDefined();
    expect(focused()).toBe("search");
    server.remove("al");
    vi.setSystemTime(Date.now() + 61_000);
    await setVisible(true);
    expect(page.all('input[name="code"]')).toHaveLength(1);
    expect(focused()).toBe("search");
  });

  it("stops following once the person's own step is done", async () => {
    server.addMember("al", "Al");
    const page = await mount();
    await tap(page, "Continue with Google");
    (document.activeElement as HTMLElement).blur();
    page.backend.setPerson(null);
    await settle();
    expect(page.text()).toContain("You are signed out.");
    expect(focused()).toBe("");
  });

  it("is left alone when the person has moved on while signing in", async () => {
    const page = await mount();
    page.backend.during = () => page.one("#search").focus();
    await tap(page, "Continue with Google");
    expect(page.all('input[name="code"]')).toHaveLength(1);
    expect(focused()).toBe("search");
  });

  describe.each([
    // Safari on an iPhone does not focus a button that is tapped, so nothing has focus after either of these.
    ["a tap", (page: Page) => page.toggleFor("Ballyowen").click()],
    ["a key press", () => void document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "PageDown", bubbles: true }))],
  ])("is left alone once %s has landed on another part of the page", (_, moveOn) => {
    it.each([
      ["signing in", null, "Continue with Google", "You are signed in as Al."],
      ["refreshing", AL, "Refresh", "This account is not in the group any more."],
      ["saving a name", AL, "Save name", "You are signed in as Al."],
      ["signing out", AL, "Sign out", "You are signed out."],
      ["trying a sync again", AL, "Try again", "Add this browser's record to your account?"],
    ])("while %s", async (_, person, label, text) => {
      server.addMember("al", "Al");
      const page = await mount({
        person,
        courses: label === "Try again" ? { ballyowen: played() } : undefined,
        load: (backend) => {
          if (label === "Try again") vi.spyOn(backend, "updateAccount").mockRejectedValueOnce(new BackendError("offline"));
          return Promise.resolve(backend);
        },
      });
      if (label === "Save name") await tap(page, "Change name", false);
      if (label === "Refresh") server.remove("al");
      page.backend.during = () => {
        moveOn(page);
        (document.activeElement as HTMLElement).blur();
      };
      await tap(page, label, false);
      expect(page.text()).toContain(text);
      expect(focused()).toBe("");
    });

    it("but follows the next tap in the section", async () => {
      server.addMember("al", "Al");
      const page = await mount({ person: AL });
      moveOn(page);
      await tap(page, "Change name", false);
      expect(focused()).toBe("group:name");
    });
  });

  it("stays in the section when something else takes away the control that has it", async () => {
    server.addMember("al", "Al");
    const page = await mount({ person: AL });
    page.find("Refresh")?.focus();
    page.backend.setPerson(null);
    await settle();
    expect(page.text()).toContain("You are signed out.");
    expect(focused()).toBe("group:heading");
  });

  it("goes to the next control in the section once the question is answered", async () => {
    server.addMember("al", "Al");
    const page = await mount({ person: AL, courses: { ballyowen: played() } });
    await tap(page, "Add to my account");
    expect(page.text()).toContain("Your record is synced.");
    expect(focused()).toBe("group:rename");
  });
});
