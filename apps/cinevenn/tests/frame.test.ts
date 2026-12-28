import type { Page } from "puppeteer-core";
import { describe, expect, it } from "vitest";
import { card, count, find, go, hurry, press, reads, shows, textOf, titles, type, useBrowser } from "./browser";
import type { SignInProblem } from "../src/signin";
import { NO_MOVIE_DATA, type Person } from "./fake-api";

const app = useBrowser();
const EMAIL = "Test account email";
const SEARCH = "Find a movie by its title";
const ALERT = '[role="alert"]';
/** Keeps the page from getting Firebase, once or for as long as it asks. */
const withoutFirebase = (how: "fails" | "hangs") => async (page: Page) => {
  await page.setRequestInterception(true);
  page.on("request", (request) => {
    if (!/fake-firebase/.test(request.url())) void request.continue();
    else if (how === "fails") void request.abort();
  });
};
async function signIn(page: Page, email: string) {
  await type(page, EMAIL, email);
  await press(page, "Sign in");
}
/** Follows a link that somebody sent, in the same tab. */
const open = (page: Page, hash: string) => page.evaluate((hash) => void (location.hash = hash), hash);
/** Whoever signs in as new@example.com has joined, without this page knowing. */
const joined = (name: string, ...friends: Person[]) => Object.assign(app.api.join(name, ...friends), { email: "new@example.com" });

describe("signing in", () => {
  it("R18: opens Google's window straight from the tap", async () => {
    const page = await app.open();
    await signIn(page, app.api.join("Olive").email);
    await shows(page, "Movie 01");
    expect(await page.evaluate(() => window.signInTest.fromTap)).toEqual([true]);
  });

  it.each<[SignInProblem, string]>([
    ["blocked", "Your browser blocked Google's window."],
    ["closed", "Google's window closed before you were signed in."],
    ["offline", "Google could not be reached."],
    ["failed", "Signing in didn't work."],
  ])("says what went wrong: %s", async (problem, words) => {
    const page = await app.open();
    await find(page, "button", "Sign in").wait();
    await page.waitForFunction(() => "signInTest" in window);
    await page.evaluate((problem) => window.signInTest.fail(problem), problem);
    await signIn(page, app.api.join("Olive").email);
    await reads(page, words, ALERT);
    await press(page, "Sign in");
    await shows(page, "Movie 01");
  });

  it("E3: shows the welcome page at once, and says when sign-in can't be loaded", async () => {
    const page = await app.open({ prepare: withoutFirebase("fails") });
    await find(page, "region", "Example").wait();
    await reads(page, "Signing in could not be loaded.", ALERT);
    await find(page, "button", "Reload").wait();
    expect(await page.$$eval('main button[type="submit"]', (buttons) => buttons.map((button) => (button as HTMLButtonElement).disabled))).toEqual([true, true]);
  });

  it("R3: asks for a name of 1 to 30 characters", async () => {
    const olive = app.api.join("Olive");
    const page = await app.open({ hash: `#/invite/${olive.invite}` });
    await signIn(page, "new@example.com");
    expect(await find(page, "textbox", "Your name").map((field) => (field as HTMLInputElement).value).wait()).toBe("new");
    for (const name of ["   ", "x".repeat(31)]) {
      await type(page, "Your name", name);
      await press(page, "Join CineVenn");
      await reads(page, "Your name needs 1 to 30 characters.", ALERT);
    }
    expect(app.api.people).toHaveLength(1);
    // An emoji counts as one character, as it does for the API.
    await type(page, "Your name", "🎬".repeat(15));
    await press(page, "Join CineVenn");
    await reads(page, "Which genres do you like?");
    expect(app.api.people).toHaveLength(2);
  });

  it("R3, R29: makes a username from the name, until they type one themselves", async () => {
    app.api.join("Someone").username = "nora";
    const page = await app.open();
    await signIn(page, "new@example.com");
    const username = () => find(page, "textbox", "Your username").map((field) => (field as HTMLInputElement).value).wait();
    expect(await username()).toBe("new");
    await type(page, "Your name", "Nora O'Neil");
    expect(await username()).toBe("noraoneil");
    await type(page, "Your username", "Nora");
    await type(page, "Your name", "Nora");
    expect(await username()).toBe("Nora");
    await press(page, "Join CineVenn");
    await reads(page, "Somebody else has this username. Try another one.", ALERT);
    expect(await page.evaluate(() => document.activeElement?.id.startsWith("username"))).toBe(true);
    await type(page, "Your username", "n");
    await press(page, "Join CineVenn");
    await reads(page, "A username has 3 to 20 letters from a to z, digits or underscores.", ALERT);
    await type(page, "Your username", "@Nora_99");
    await press(page, "Join CineVenn");
    await reads(page, "Which genres do you like?");
    expect(app.api.people.at(-1)).toMatchObject({ name: "Nora", username: "nora_99" });
  });

  it("R3: finds another username by itself when the one from the name is taken", async () => {
    app.api.join("Someone").username = "new";
    const page = await app.open();
    await signIn(page, "new@example.com");
    await press(page, "Join CineVenn");
    await reads(page, "Which genres do you like?");
    expect(app.api.people.at(-1)?.username).toMatch(/^new\d{2,4}$/);
  });

  it("R3: lets someone in who had joined already, and only didn't get the answer", async () => {
    const olive = app.api.join("Olive");
    const page = await app.open({ hash: `#/invite/${olive.invite}`, first: hurry });
    await signIn(page, "new@example.com");
    const fails = async () => {
      await press(page, "Join CineVenn");
      await page.waitForFunction(() => document.querySelector<HTMLButtonElement>("form button")?.disabled === false);
      await reads(page, "CineVenn can't be reached right now.", ALERT);
    };
    app.api.break("POST /me");
    await fails();
    app.api.mend();
    Object.assign(app.api.join("New", olive), { email: "new@example.com" });
    app.api.break("GET /me");
    await fails();
    app.api.mend();
    await press(page, "Join CineVenn");
    await shows(page, "Movie 01");
    expect(app.api.people).toHaveLength(2);
  });

  it("R3: stays signed out when the answer to joining comes after that", async () => {
    const olive = app.api.join("Olive");
    const page = await app.open({ hash: `#/invite/${olive.invite}` });
    await signIn(page, "new@example.com");
    const release = app.api.hold("POST /me");
    await press(page, "Join CineVenn");
    await press(page, "Sign out");
    await find(page, "region", "How it works").wait();
    release();
    await page.waitForNetworkIdle({ idleTime: 100 });
    await find(page, "region", "How it works").wait();
    expect(await page.$(".bar")).toBeNull();
    expect(await page.evaluate(() => location.hash)).toBe(`#/invite/${olive.invite}`);
  });

  it("R10: asks about another invite that was opened in the same tab while joining was on its way", async () => {
    const olive = app.api.join("Olive");
    const cara = app.api.join("Cara");
    const page = await app.open({ hash: `#/invite/${olive.invite}` });
    await signIn(page, "new@example.com");
    await reads(page, "Olive invited you");
    const release = app.api.hold("POST /me");
    await press(page, "Join CineVenn");
    await page.evaluate((code) => (location.hash = `#/invite/${code}`), cara.invite);
    await reads(page, "Cara invited you");
    // Pressed here too, although they have joined by the time this gets there. They are in only once.
    await press(page, "Join CineVenn");
    const late = app.api.hold("GET /me");
    release();
    await reads(page, "Connect with Cara?");
    await go(page, "Not now");
    await shows(page, "Movie 01");
    await press(page, "Skip");
    await shows(page, "Movie 02");
    late();
    await page.waitForNetworkIdle({ idleTime: 100 });
    expect(await card(page)).toBe("Movie 02");
    await page.goBack();
    await press(page, "Connect");
    await page.waitForFunction(() => location.hash === "#/friends/cara");
    expect([...(app.api.people.at(-1)?.friends ?? [])]).toEqual(["olive", "cara"]);
  });

  // They opened CineVenn without a link first, then joined with a link that opened in a new tab.
  it("R3: gets in also in a tab that was open before they joined in another one", async () => {
    const olive = app.api.join("Olive");
    const page = await app.open();
    await signIn(page, "new@example.com");
    await reads(page, "Choose your name, and start swiping.");
    joined("New", olive);
    await open(page, "#/friends");
    await find(page, "button", "Replace link").wait();
    await reads(page, "Olive");
  });

  it("R10: isn't asked to join by an answer that comes once they are in", async () => {
    const olive = app.api.join("Olive");
    const cara = app.api.join("Cara");
    const page = await app.open({ hash: `#/invite/${olive.invite}` });
    await signIn(page, "new@example.com");
    const join = app.api.hold("POST /me");
    await press(page, "Join CineVenn");
    const late = app.api.holdNext("GET /invites");
    await open(page, `#/invite/${cara.invite}`);
    await expect.poll(() => app.api.requests.at(-1)).toBe(`GET /invites/${cara.invite}`);
    join();
    await reads(page, "Connect with Cara?");
    late();
    await page.waitForNetworkIdle({ idleTime: 100 });
    expect(await textOf(page)).toContain("Connect with Cara?");
  });

  it("R3: stays in when an older question about who they are fails after that", async () => {
    const olive = app.api.join("Olive");
    const page = await app.open({ hash: `#/invite/${olive.invite}` });
    await signIn(page, "new@example.com");
    // The API lets them join, and its answer is late.
    const join = app.api.holdNext("POST /me");
    await press(page, "Join CineVenn");
    await expect.poll(() => app.api.requests.at(-1)).toBe("POST /me");
    joined("New", olive);
    const late = app.api.holdNext("GET /me");
    await open(page, "#/friends");
    await expect.poll(() => app.api.requests.at(-1)).toBe("GET /me");
    join();
    await find(page, "button", "Replace link").wait();
    app.api.break("GET /me", NO_MOVIE_DATA);
    late();
    await page.waitForNetworkIdle({ idleTime: 100 });
    await find(page, "button", "Replace link").wait();
  });

  it("R3: keeps the name that was typed when the link's owner is answered twice", async () => {
    const olive = app.api.join("Olive");
    const page = await app.open();
    await signIn(page, "new@example.com");
    const late = app.api.holdNext("GET /invites");
    await open(page, `#/invite/${olive.invite}`);
    await expect.poll(() => app.api.requests.at(-1)).toBe(`GET /invites/${olive.invite}`);
    await open(page, "#/swipe");
    await reads(page, "Choose your name, and start swiping.");
    await open(page, `#/invite/${olive.invite}`);
    await type(page, "Your name", "Nora");
    late();
    await page.waitForNetworkIdle({ idleTime: 100 });
    await press(page, "Join CineVenn");
    await reads(page, "Which genres do you like?");
    expect(app.api.people.at(-1)?.name).toBe("Nora");
  });

  it("R2: lets someone without an invite sign out again, to pick another account", async () => {
    const olive = app.api.join("Olive");
    const page = await app.open();
    await signIn(page, "stranger@example.com");
    await reads(page, "Choose your name, and start swiping.");
    await reads(page, "Signed in as stranger@example.com");
    expect(app.api.people).toHaveLength(1);
    await press(page, "Sign out");
    await signIn(page, olive.email);
    await shows(page, "Movie 01");
  });
});

describe("while the API is starting or can't be reached", () => {
  it("E3: says that it is loading, then after 10 seconds that something is wrong, and tries again", async () => {
    app.api.break("GET /me", "silence");
    const page = await app.open({ as: app.api.join("Olive"), first: hurry });
    await reads(page, "Loading…");
    expect(await page.$(ALERT)).toBeNull();
    await reads(page, "CineVenn can't be reached right now.", ALERT);
    app.api.mend();
    await press(page, "Try again");
    await shows(page, "Movie 01");
    expect(await page.$(ALERT)).toBeNull();
  });

  it.each([
    ["#/swipe", "GET /deck", "Movie 01"],
    ["#/movies", "GET /marks", "Movie 03"],
    ["#/friends/ben", "GET /friends", "Movie 04"],
    ["#/invite/LINK-3", "GET /invites", "Connect with Cleo?"],
  ])("E3: does the same on %s", async (hash, request, words) => {
    const olive = app.api.join("Olive");
    const ben = app.api.join("Ben", olive);
    app.api.join("Cleo");
    app.api.mark(olive, "want", 3);
    app.api.mark(ben, "seen", 4);
    app.api.break(request, "silence");
    const page = await app.open({ as: olive, hash, first: hurry });
    await reads(page, "Loading…");
    await reads(page, "CineVenn can't be reached right now.", ALERT);
    // The other pages are within reach, although this one has nothing to show.
    await find(page, "link", "Friends").wait();
    app.api.mend();
    await press(page, "Try again");
    if (hash.includes("ben")) await press(page, "Seen 1");
    await reads(page, words);
    expect(await page.$(ALERT)).toBeNull();
  });

  it("E3: also when it is Firebase that doesn't come", async () => {
    const page = await app.open({
      first: () => {
        localStorage.setItem("cinevenn-signed-in", "yes");
        const { setTimeout } = window;
        const waits: number[] = [];
        window.setTimeout = ((run: TimerHandler, time = 0) => {
          waits.push(time);
          return setTimeout(run, time / 20);
        }) as typeof window.setTimeout;
        Object.assign(window, { waits });
      },
      prepare: withoutFirebase("hangs"),
    });
    await reads(page, "Loading…");
    await reads(page, "CineVenn can't be reached right now.", ALERT);
    await find(page, "button", "Reload").wait();
    // Ten seconds, before `first` shortened them.
    expect(await page.evaluate(() => (window as unknown as { waits: number[] }).waits)).toContain(10_000);
  });
});

describe("a sign-in that expires", () => {
  it("E9: is asked for again, and the page is as it was", async () => {
    const olive = app.api.join("Olive");
    const page = await app.open({ as: olive, hash: "#/movies" });
    await type(page, SEARCH, "movie 2", "searchbox");
    await page.waitForFunction(() => document.querySelectorAll('ul[aria-label="Movies found"] li').length === 10);
    await page.evaluate(() => window.signInTest.expire());
    await reads(page, "Sign in again");
    expect(await textOf(page)).not.toContain("Movie 20");
    expect(await page.$$eval(".bar, .app", (all) => all.every((element) => getComputedStyle(element).display === "none"))).toBe(true);
    await signIn(page, olive.email);
    await reads(page, "Movie 20");
    expect(await page.evaluate(() => location.hash)).toBe("#/movies");
    expect(await find(page, "searchbox", SEARCH).map((field) => (field as HTMLInputElement).value).wait()).toBe("movie 2");
    expect(await titles(page, "Movies found")).toHaveLength(10);
    // The next letter goes where the person was typing.
    await page.keyboard.type("0");
    await page.waitForFunction(() => document.querySelectorAll('ul[aria-label="Movies found"] li').length === 1);
  });

  it("E9: is asked for also while a window is open, which closes and agrees to nothing", async () => {
    const olive = app.api.join("Olive");
    const page = await app.open({ as: olive, hash: "#/friends" });
    await press(page, "Replace link");
    await reads(page, "The old link stops working", "dialog");
    await page.evaluate(() => window.signInTest.expire());
    await reads(page, "Sign in again");
    await signIn(page, olive.email);
    await reads(page, "Your friends see you as Olive.");
    expect(await page.$("dialog")).toBeNull();
    expect(app.api.requests).not.toContain("POST /me/invite");
    // The key goes to the button that opened it.
    await page.keyboard.press("Enter");
    await page.locator('dialog button[value="yes"]').click();
    await reads(page, "This is your new link.");
  });

  it("E9: doesn't lose the mark that was being made", async () => {
    const olive = app.api.join("Olive");
    const page = await app.open({ as: olive });
    await shows(page, "Movie 01");
    app.api.break("PUT /marks", { status: 401, error: "sign-in" });
    await press(page, "Want to watch");
    await reads(page, "Sign in again");
    app.api.mend();
    await signIn(page, olive.email);
    await shows(page, "Movie 02");
    await expect.poll(() => app.api.marksOf(olive)).toEqual({ 1: "want" });
    expect(await page.$(ALERT)).toBeNull();
  });

  it("E9: still knows whose page it is when that happens while they get in", async () => {
    const olive = app.api.join("Olive");
    const page = await app.open({ hash: `#/invite/${olive.invite}` });
    const signsIn = () => signIn(page, "new@example.com");
    const expiresDuring = async (request: string, begin: () => Promise<void>) => {
      const release = app.api.hold(request);
      await begin();
      await expect.poll(() => app.api.requests.at(-1)).toContain(request);
      await page.evaluate(() => window.signInTest.expire());
      await reads(page, "Sign in again");
      release();
      await page.waitForNetworkIdle({ idleTime: 100 });
    };
    await expiresDuring("GET /me", signsIn);
    await expiresDuring("GET /invites", signsIn);
    await signsIn();
    await reads(page, "Signed in as new@example.com");
    expect(await find(page, "textbox", "Your name").map((field) => (field as HTMLInputElement).value).wait()).toBe("new");
    await expiresDuring("POST /me", () => press(page, "Join CineVenn"));
    await signsIn();
    await go(page, "Friends");
    await reads(page, "Your friends see you as new.");
    await reads(page, "Signed in as new@example.com");
  });

  it("E9: starts over when somebody else signs in, and never marks anything in their name", async () => {
    const olive = app.api.join("Olive");
    const ben = app.api.join("Ben");
    const page = await app.open({ as: olive });
    await shows(page, "Movie 01");
    app.api.break("PUT /marks", { status: 401, error: "sign-in" });
    await press(page, "Want to watch");
    await reads(page, "Sign in again");
    app.api.mend();
    await signIn(page, ben.email);
    await shows(page, "Movie 01");
    await go(page, "Friends");
    await reads(page, "Your friends see you as Ben.");
    expect([app.api.marksOf(olive), app.api.marksOf(ben)]).toEqual([{}, {}]);
    expect(await page.$(ALERT)).toBeNull();
  });
});

describe("another person", () => {
  it("who signs in in another tab doesn't get the marks that are still waiting to be saved", async () => {
    const olive = app.api.join("Olive");
    const ben = app.api.join("Ben");
    const page = await app.open({ as: olive });
    await shows(page, "Movie 01");
    const release = app.api.hold("PUT /marks");
    await press(page, "Want to watch");
    await shows(page, "Movie 02");
    await press(page, "Not interested");
    await shows(page, "Movie 03");
    const other = await app.openTab(page, "#/friends");
    await press(other, "Sign out");
    // Whoever signs out waits for their own marks, and this tab has none.
    await find(other, "region", "How it works").wait();
    await signIn(other, ben.email);
    await reads(other, "Your friends see you as Ben.");
    await page.bringToFront();
    await shows(page, "Movie 01");
    release();
    await go(page, "Friends");
    await reads(page, "Your friends see you as Ben.");
    // The first one was sent as Olive, before she signed out. The second one is never sent.
    await expect.poll(() => app.api.marksOf(olive)).toEqual({ 1: "want" });
    expect(app.api.marksOf(ben)).toEqual({});
    expect(app.api.requests.filter((request) => request.startsWith("PUT"))).toEqual(["PUT /marks/1 want"]);
  });
});

describe("signing out", () => {
  it("leads to the welcome page, and leaves nothing of the person behind", async () => {
    const olive = app.api.join("Olive");
    app.api.mark(olive, "want", 3);
    const page = await app.open({ as: olive, hash: "#/movies" });
    await reads(page, "Movie 03");
    await go(page, "Friends");
    await press(page, "Sign out");
    await find(page, "region", "How it works").wait();
    expect(await page.$(".bar")).toBeNull();
    await page.goBack();
    await reads(page, "How it works");
    expect(await page.evaluate(() => [document.body.innerText.includes("Movie 03"), Object.keys(localStorage)])).toEqual([false, []]);
    await page.reload();
    await find(page, "region", "How it works").wait();
  });

  it("R5: keeps which movies were skipped, for that person alone", async () => {
    const olive = app.api.join("Olive");
    const ben = app.api.join("Ben");
    const page = await app.open({ as: olive });
    const change = async (email: string) => {
      await go(page, "Friends");
      await press(page, "Sign out");
      await find(page, "region", "How it works").wait();
      await signIn(page, email);
      await reads(page, `Signed in as ${email}`);
      await go(page, "Swipe");
    };
    await shows(page, "Movie 01");
    await press(page, "Skip");
    await shows(page, "Movie 02");
    await change(ben.email);
    await shows(page, "Movie 01");
    await change(olive.email);
    await shows(page, "Movie 02");
  });

  it("waits until the marks that were made before it are saved", async () => {
    const olive = app.api.join("Olive");
    const page = await app.open({ as: olive });
    await shows(page, "Movie 01");
    const release = app.api.hold("PUT /marks");
    await press(page, "Want to watch");
    await shows(page, "Movie 02");
    await press(page, "Not interested");
    await shows(page, "Movie 03");
    await go(page, "Friends");
    await press(page, "Sign out");
    release();
    await find(page, "region", "How it works").wait();
    expect(app.api.marksOf(olive)).toEqual({ 1: "want", 2: "no" });
  });

  it("does the same in every other tab, which isn't an expired sign-in", async () => {
    const olive = app.api.join("Olive");
    const page = await app.open({ as: olive, hash: "#/friends" });
    const other = await app.openTab(page);
    await shows(other, "Movie 01");
    await page.bringToFront();
    await press(page, "Sign out");
    await find(page, "region", "How it works").wait();
    await other.bringToFront();
    await find(other, "region", "How it works").wait();
    expect(await textOf(other)).not.toContain("Sign in again");
  });
});

describe("a page that is still loading", () => {
  it("R2: stays signed out when that was done in another tab meanwhile", async () => {
    const olive = app.api.join("Olive");
    const other = await app.open({ as: olive, hash: "#/friends" });
    const late = app.api.holdNext("GET /me");
    const page = await app.openTab(other);
    await expect.poll(() => app.api.requests.at(-1)).toBe("GET /me");
    await reads(page, "Loading…");
    await other.bringToFront();
    await press(other, "Sign out");
    await page.bringToFront();
    await find(page, "region", "How it works").wait();
    late();
    await page.waitForNetworkIdle({ idleTime: 100 });
    expect(await count(page, "region", "How it works")).toBe(1);
    expect(await page.$(".bar")).toBeNull();
  });
});

describe("the four pages", () => {
  it("say which one is showing, to the eye and to a screen reader", async () => {
    const olive = app.api.join("Olive");
    app.api.join("Ben", olive);
    const page = await app.open({ as: olive });
    const current = () => page.$$eval(".bar a", (all) => all.filter((link) => link.hasAttribute("aria-current")).map((link) => `${link.textContent} ${link.getAttribute("aria-current")}`));
    for (const name of ["My movies", "Friends", "Match", "Swipe"]) {
      await go(page, name);
      await page.waitForFunction((name) => document.title === `${name} – CineVenn`, {}, name);
      expect(await current()).toEqual([`${name} page`]);
      // Whoever can't see the page hears its name, and goes on from there.
      expect(await page.evaluate(() => [document.activeElement?.tagName, document.activeElement?.textContent])).toEqual(["H1", name]);
    }
    await go(page, "Friends");
    await go(page, "Ben");
    await page.waitForFunction(() => document.title === "Ben – CineVenn");
    expect(await current()).toEqual(["Friends true"]);
  });

  it("R5: can be opened from themselves, as Swipe is at the app's plain address", async () => {
    const olive = app.api.join("Olive");
    const page = await app.open({ as: olive });
    await shows(page, "Movie 01");
    await go(page, "Swipe");
    await page.waitForFunction(() => location.hash === "#/swipe");
    await press(page, "Want to watch");
    await shows(page, "Movie 02");
    await page.goBack();
    await page.waitForFunction(() => location.hash === "");
    await press(page, "Not interested");
    await shows(page, "Movie 03");
    await press(page, "Undo");
    await shows(page, "Movie 02");
    await expect.poll(() => app.api.marksOf(olive)).toEqual({ 1: "want" });
  });

  it("start at their top", async () => {
    const olive = app.api.join("Olive");
    app.api.mark(olive, "want", ...app.api.movies.map(({ id }) => id));
    const page = await app.open({ as: olive, hash: "#/movies" });
    await reads(page, "Show 10 more");
    await page.evaluate(() => scrollTo(0, 2000));
    await go(page, "Friends");
    await page.waitForFunction(() => scrollY === 0 && document.title.startsWith("Friends"));
  });

  it("start at their top also after signing out, which is far down on a phone", async () => {
    const olive = app.api.join("Olive");
    for (const name of ["Ben", "Cleo", "Dan"]) app.api.join(name, olive);
    const page = await app.open({ as: olive, hash: "#/friends", width: 375, height: 667 });
    await reads(page, "Dan");
    await press(page, "Sign out");
    await find(page, "region", "How it works").wait();
    expect(await page.evaluate(() => scrollY)).toBe(0);
  });

  it("R18: are at the top of a computer's screen", async () => {
    const page = await app.open({ as: app.api.join("Olive"), width: 1280, height: 800 });
    expect(await page.$eval(".bar", (bar) => bar.getBoundingClientRect().top)).toBe(56);
  });
});

describe("the keyboard alone", () => {
  /** Presses Tab until this control has the focus, and checks that the focus shows all along. */
  async function tabTo(page: Page, name: string) {
    for (let presses = 0; presses < 80; presses += 1) {
      await page.keyboard.press("Tab");
      const at = await page.evaluate(() => {
        const element = document.activeElement as HTMLElement;
        // A checkbox shows it on its whole label.
        const shown = [element, element.closest("label")].some((part) => part && getComputedStyle(part).outlineStyle !== "none" && parseFloat(getComputedStyle(part).outlineWidth) >= 2);
        const label = element instanceof HTMLInputElement || element instanceof HTMLSelectElement ? element.labels?.[0]?.innerText : null;
        const { top, bottom } = element.getBoundingClientRect();
        return { name: (label ?? element.innerText).replaceAll("\n", " ").trim(), shown: shown || element === document.body, inView: element === document.body || (bottom > 0 && top < innerHeight) };
      });
      expect(at, `the focus on "${at.name}"`).toMatchObject({ shown: true, inView: true });
      if (at.name === name) return;
    }
    throw new Error(`Tab never reached "${name}".`);
  }

  it("R16: is enough to sign in, mark movies, invite, and find a match", async () => {
    const olive = app.api.join("Olive");
    const ben = app.api.join("Ben", olive);
    app.api.mark(ben, "want", 9);
    const page = await app.open({ width: 375, height: 667 });
    await page.waitForFunction(() => "signInTest" in window);
    await tabTo(page, EMAIL);
    await page.keyboard.type(olive.email);
    await page.keyboard.press("Enter");
    await shows(page, "Movie 09");
    // The keys mark without any button.
    await page.keyboard.press("ArrowRight");
    await shows(page, "Movie 01");
    await tabTo(page, "More");
    await page.keyboard.press("Enter");
    await page.waitForSelector("dialog");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector("dialog"));
    await tabTo(page, "Seen");
    // The buttons are in view already, so the page doesn't move.
    expect(await page.evaluate(() => scrollY)).toBe(0);
    await page.keyboard.press("Space");
    await reads(page, "How was it?", "article");
    // The answers are right there for the keys.
    await tabTo(page, "Liked it");
    await page.keyboard.press("Space");
    await shows(page, "Movie 02");
    await page.keyboard.press("ArrowLeft");
    await shows(page, "Movie 03");
    await expect.poll(() => app.api.marksOf(olive)).toEqual({ 9: "want", 1: "liked", 2: "no" });

    await tabTo(page, "My movies");
    await page.keyboard.press("Enter");
    await reads(page, "Movie 09");
    await tabTo(page, SEARCH);
    await page.keyboard.type("movie 12");
    await reads(page, "Movie 12");
    await tabTo(page, "Want");
    await page.keyboard.press("Space");
    await expect.poll(() => app.api.marksOf(olive)[12]).toBe("want");

    await tabTo(page, "Friends");
    await page.keyboard.press("Enter");
    await reads(page, "Invite a friend");
    await tabTo(page, "Replace link");
    await page.keyboard.press("Enter");
    await page.waitForSelector("dialog");
    await tabTo(page, "Cancel");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => !document.querySelector("dialog"));

    await tabTo(page, "Match");
    await page.keyboard.press("Enter");
    await reads(page, "Who is watching with you?");
    await tabTo(page, "Ben");
    await page.keyboard.press("Space");
    await find(page, "region", "Matches").wait();
    expect(await titles(page, "Matches")).toEqual(["Movie 09"]);
  });

  it.each([
    { on: "a phone", width: 375, height: 667 },
    { on: "a computer", width: 1280, height: 800 },
  ])("R16: never goes to a control behind the bar, on $on", async ({ width, height }) => {
    const olive = app.api.join("Olive");
    app.api.mark(olive, "want", ...app.api.movies.slice(0, 12).map(({ id }) => id));
    const page = await app.open({ as: olive, hash: "#/movies", width, height });
    await reads(page, "Movie 12");
    /** The controls on the page that the bar covers a part of while they have the focus, and how many had it. */
    const hidden = async (key: "Tab" | "Shift+Tab") => {
      const found: string[] = [];
      if (key === "Shift+Tab") await page.keyboard.down("Shift");
      let seen = 0;
      for (let presses = 0; presses < 60; presses += 1) {
        await page.keyboard.press("Tab");
        const at = await page.evaluate(() => {
          const element = document.activeElement as HTMLElement;
          if (!element.closest("main, footer")) return null;
          const [control, bar] = [element, document.querySelector(".bar") as HTMLElement].map((part) => part.getBoundingClientRect()) as [DOMRect, DOMRect];
          return { name: `${element.innerText} at ${Math.round(control.top)}`, covered: control.bottom > bar.top + 1 && control.top < bar.bottom - 1 };
        });
        if (at) seen += 1;
        if (at?.covered) found.push(at.name);
      }
      await page.keyboard.up("Shift");
      return { found, seen };
    };
    for (const key of ["Tab", "Shift+Tab"] as const) {
      const { found, seen } = await hidden(key);
      expect(found, key).toEqual([]);
      expect(seen).toBeGreaterThan(40);
    }
  });

  it("R5: leaves the arrow keys to the genres while those have the focus, and to the browser with another key", async () => {
    const olive = app.api.join("Olive");
    const page = await app.open({ as: olive });
    await shows(page, "Movie 01");
    await page.waitForFunction(() => document.querySelectorAll("select option").length === 4);
    await page.focus("select");
    await page.keyboard.press("ArrowRight");
    await shows(page, "Movie 02");
    expect(await page.$eval("select", (select) => select.value)).toBe("35");
    await page.keyboard.press("ArrowLeft");
    await shows(page, "Movie 01");
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    for (const key of ["Shift", "Control", "Alt"] as const) {
      await page.keyboard.down(key);
      await page.keyboard.press("ArrowUp");
      await page.keyboard.up(key);
    }
    expect(await card(page)).toBe("Movie 01");
    expect(app.api.marksOf(olive)).toEqual({});
  });
});

describe("the controls", () => {
  /** Every control that shows, and its size. A link inside a sentence is a part of the text. */
  const sizes = (page: Page) =>
    page.$$eval("button, select, input:not([type=checkbox]), label:has(input), a[href]", (all) =>
      all
        .filter((element) => element.checkVisibility() && !(element.matches("a") && element.closest("p")))
        .map((element) => {
          const { width, height } = element.getBoundingClientRect();
          // The site's name in the shared header has an invisible box around it that takes taps too.
          const around = element.matches(".site-name") ? parseFloat(getComputedStyle(element, "::after").height) : 0;
          return { name: (element as HTMLElement).innerText || element.getAttribute("aria-label") || element.className, width, height: Math.max(height, around) };
        }),
    );
  const small = async (page: Page) => (await sizes(page)).filter(({ width, height }) => width < 43.9 || height < 43.9); // Layout can round 44 pixels to a hair less.

  it.each([320, 390, 1280])("R16: are at least 44 by 44 pixels on every page, on a screen %i pixels wide", async (width) => {
    const olive = app.api.join("Olive");
    const ben = app.api.join("Ben", olive);
    const cleo = app.api.join("Cleo");
    app.api.mark(olive, "want", ...app.api.movies.slice(0, 35).map(({ id }) => id));
    app.api.mark(ben, "want", 5, 39);
    app.api.places.set(5, { stream: ["Streamly"], rent: [], link: "https://www.themoviedb.org/movie/5/watch" });
    const height = width > 1000 ? 800 : 640;
    const welcome = await app.open({ width, height });
    await find(welcome, "button", "Sign in").wait();
    expect(await small(welcome)).toEqual([]);

    const page = await app.open({ as: olive, width, height });
    const check = async (hash: string, ready: string, controls: number) => {
      await page.evaluate((hash) => (location.hash = hash), hash);
      await reads(page, ready);
      expect(await small(page), hash).toEqual([]);
      // So that the check itself can't come to nothing. The header has two and the bar four.
      expect((await sizes(page)).length, hash).toBeGreaterThanOrEqual(controls);
    };
    await check("#/swipe", "Movie 39", 13);
    await press(page, "Seen");
    await check("#/swipe", "How was it?", 13);
    await press(page, "Undo");
    await shows(page, "Movie 39");
    app.api.mark(olive, "liked", 38);
    await check("#/movies", "Show 5 more", 100);
    await page.locator(".chips ::-p-text(Seen)").click();
    await check("#/movies", "Liked it", 16);
    await check("#/taste", "Which genres do you like?", 11);
    await press(page, "Next");
    await check("#/taste", "4 movies to go", 12);
    await check("#/friends", "Invite a friend", 11);
    await check("#/friends/ben", "Remove Ben", 11);
    await check("#/match", "Who is watching", 8);
    await find(page, "checkbox", "Ben").click();
    await check("#/match", "Stream: Streamly", 9);
    const [party, bens] = [app.api.start(olive, ben, cleo), app.api.start(ben)];
    await check(`#/party/${party.id}`, "Add friend", 12);
    await go(page, "Swipe together");
    await check("#/swipe", "Just me", 14);
    app.api.mark(ben, "want", 39);
    app.api.mark(cleo, "want", 39);
    await press(page, "Want to watch");
    // It grows to its full size as it opens.
    await page.waitForFunction(() => document.querySelector(".match-box")?.getAnimations().every(({ playState }) => playState === "finished"));
    await check("#/swipe", "It's a match!", 16);
    await press(page, "Just me");
    await check(`#/invite/${bens.invite}`, "Join the party", 9);
    await check("#/match", "Party with Ben", 10);
    app.api.ask(app.api.join("Dana"), olive);
    olive.username = "olive";
    await check("#/friends", "Friend requests", 15);
    await press(page, "Change");
    await check("#/friends", "Friends can no longer add you with the old one.", 17);
    await check(`#/invite/${cleo.invite}`, "Connect with Cleo?", 9);
    await check(`#/invite/${olive.invite}`, "This is your own invite link", 8);
    await check("#/invite/OLD", "no longer works", 8);
    await page.evaluate(() => (location.hash = "#/friends"));
    await press(page, "Replace link");
    await page.waitForSelector("dialog");
    expect(await small(page)).toEqual([]);
    await press(page, "Cancel");

    // With nothing left to swipe, and with something wrong.
    await page.evaluate(() => (location.hash = "#/swipe"));
    await page.waitForFunction(() => document.querySelectorAll("select option").length === 4);
    app.api.break("PUT /marks");
    await page.select("select", "37");
    await check("#/swipe", "Movie 40", 13);
    await press(page, "Skip");
    await check("#/swipe", "You have been through every Western movie.", 13);
    await page.select("select", "");
    // Olive wants the one before it since the party.
    await check("#/swipe", "Movie 36", 13);
    await press(page, "Seen");
    await check("#/swipe", "could not be marked", 15);
    app.api.break("GET /marks", NO_MOVIE_DATA);
    await check("#/movies", "Movie data is unavailable right now", 10);
    app.api.mark(olive, "seen", ...app.api.movies.map(({ id }) => id));
    const other = await app.openTab(page);
    await reads(other, "You have been through every movie.");
    expect(await small(other)).toEqual([]);
  });

  it("R17, R19: come with TMDB's logo and the app's own icon", async () => {
    const page = await app.open();
    const logo = await page.$eval('img[alt="TMDB"]', (image) => ({ loaded: (image as HTMLImageElement).naturalWidth > 0, height: image.getBoundingClientRect().height }));
    expect(logo).toEqual({ loaded: true, height: 36 });
    const icon = await page.$eval('link[rel="icon"]', (link) => (link as HTMLLinkElement).href);
    expect(icon).toBe(`${app.origin}/cinevenn/icon.svg`);
    // Rejects when the file can't be drawn, which a tab would not tell anyone.
    await page.evaluate(async (icon) => {
      const image = new Image();
      image.src = icon;
      await image.decode();
    }, icon);
    expect(await count(page, "link", "TMDB")).toBe(1);
  });

  it("R1: the example's posters look the same in both themes, as real ones do", async () => {
    const colors = async (theme: string) => {
      const page = await app.open({ prepare: (page) => page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: theme }]) });
      await find(page, "region", "Example").wait();
      const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
      return { background, posters: await page.$$eval(".drawn *", (parts) => parts.map((part) => [getComputedStyle(part).fill, getComputedStyle(part).stroke])) };
    };
    const [light, dark] = [await colors("light"), await colors("dark")];
    expect(dark.background).not.toBe(light.background);
    expect(light.posters.length).toBeGreaterThan(20);
    expect(dark.posters).toEqual(light.posters);
  });
});
