import type { Page } from "puppeteer-core";
import { describe, expect, it } from "vitest";
import { count, find, go, lacks, press, reads, shows, textOf, titles, type, useBrowser } from "./browser";
import { DOWN, type Failure, LOST, NO_MOVIE_DATA, type Person } from "./fake-api";

const app = useBrowser();
const LINK = "Your invite link";
const link = (page: Page) => find(page, "textbox", LINK).map((field) => (field as HTMLInputElement).value).wait();
const at = (page: Page, hash: string) => page.waitForFunction((wanted) => location.hash === wanted, {}, hash);
/** Follows a link that somebody sent, in the same tab. */
const open = (page: Page, hash: string) => page.evaluate((hash) => void (location.hash = hash), hash);

describe("the invite link", () => {
  it("R9: is copied", async () => {
    const olive = app.api.join("Olive");
    const page = await app.open({ as: olive, hash: "#/friends" });
    await page.browserContext().overridePermissions(app.origin, ["clipboard-read", "clipboard-write"]);
    await press(page, "Copy link");
    await reads(page, "Copied. Send it to a friend.");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${app.origin}/cinevenn/#/invite/${olive.invite}`);
  });

  it("R9: is copied too where the browser has no clipboard for pages", async () => {
    const page = await app.open({
      as: app.api.join("Olive"),
      hash: "#/friends",
      first: () => {
        Object.defineProperty(navigator, "clipboard", { value: undefined });
        document.addEventListener("copy", () => Object.assign(window, { copied: getSelection()?.toString() ?? "" }));
      },
    });
    await press(page, "Copy link");
    await reads(page, "Copied. Send it to a friend.");
    expect(await page.evaluate(() => (window as unknown as { copied: string }).copied)).toBe(await link(page));
    expect(await page.evaluate(() => document.activeElement?.textContent)).toBe("Copy link");
  });

  it("R9: is replaced after a confirmation, and not without", async () => {
    const olive = app.api.join("Olive");
    app.api.join("Ben", olive);
    const page = await app.open({ as: olive, hash: "#/friends" });
    const old = await link(page);
    await press(page, "Replace link");
    await reads(page, "The old link stops working", "dialog");
    await press(page, "Cancel");
    await page.waitForFunction(() => !document.querySelector("dialog"));
    // A tap beside the window closes it too, and agrees to nothing.
    await press(page, "Replace link");
    await page.waitForSelector("dialog");
    await page.mouse.click(5, 5);
    await page.waitForFunction(() => !document.querySelector("dialog"));
    expect(await link(page)).toBe(old);
    expect(app.api.requests).not.toContain("POST /me/invite");
    await press(page, "Replace link");
    await page.locator('dialog button[value="yes"]').click();
    await reads(page, "This is your new link.");
    expect(await link(page)).toBe(`${app.origin}/cinevenn/#/invite/${olive.invite}`);
    expect(await link(page)).not.toBe(old);
    await reads(page, "Ben");
    // The other pages have it too.
    await go(page, "Swipe");
    await go(page, "Friends");
    expect(await link(page)).toContain(olive.invite);
  });

  it("R9: stays as it is when it can't be replaced, and the page says so", async () => {
    const page = await app.open({ as: app.api.join("Olive"), hash: "#/friends" });
    const old = await link(page);
    app.api.break("POST /me/invite", DOWN);
    await press(page, "Replace link");
    await page.locator('dialog button[value="yes"]').click();
    await reads(page, "Your link could not be replaced.", '[role="alert"]');
    expect(await link(page)).toBe(old);
    app.api.mend();
    await press(page, "Try again");
    await reads(page, "This is your new link.");
    // The next one fails too, so nothing says any more that there is a new one.
    app.api.break("POST /me/invite", DOWN);
    await press(page, "Replace link");
    await page.locator('dialog button[value="yes"]').click();
    await reads(page, "Your link could not be replaced.", '[role="alert"]');
    await lacks(page, "This is your new link.");
  });

  it("R9: is the new one also when only the answer about that got lost", async () => {
    const olive = app.api.join("Olive");
    const page = await app.open({ as: olive, hash: "#/friends" });
    app.api.break("POST /me/invite", LOST);
    await press(page, "Replace link");
    await page.locator('dialog button[value="yes"]').click();
    await reads(page, "This is your new link.");
    expect(await link(page)).toBe(`${app.origin}/cinevenn/#/invite/${olive.invite}`);
    await lacks(page, "could not be replaced");
  });

  it("R9: stays the new one when an older answer comes after it", async () => {
    const olive = app.api.join("Olive");
    const page = await app.open({ as: olive });
    const release = app.api.hold("GET /me");
    await go(page, "Friends");
    await expect.poll(() => app.api.requests.filter((request) => request === "GET /me").length).toBe(2);
    await press(page, "Replace link");
    await page.locator('dialog button[value="yes"]').click();
    await reads(page, "This is your new link.");
    release();
    await page.waitForNetworkIdle({ idleTime: 100 });
    expect(await link(page)).toBe(`${app.origin}/cinevenn/#/invite/${olive.invite}`);
  });

  it("R18: is sent through the phone's own share menu, where it has one", async () => {
    const olive = app.api.join("Olive");
    const page = await app.open({ as: olive, hash: "#/friends", first: () => Object.assign(navigator, { share: async (data: ShareData) => Object.assign(window, { shared: { ...data, fromTap: navigator.userActivation.isActive } }) }) });
    await press(page, "Share link");
    expect(await page.evaluate(() => (window as unknown as { shared: object }).shared)).toMatchObject({ url: `${app.origin}/cinevenn/#/invite/${olive.invite}`, fromTap: true });
    expect(await count(page, "button", "Copy link")).toBe(1);
  });

  it("R18: says to copy it when the share menu fails, and nothing when the person closes it", async () => {
    const page = await app.open({
      as: app.api.join("Olive"),
      hash: "#/friends",
      first: () => {
        const errors = ["AbortError", "NotAllowedError"];
        Object.assign(navigator, { share: async () => Promise.reject(new DOMException("", errors.shift())) });
      },
    });
    await press(page, "Share link");
    expect(await textOf(page)).not.toContain("Sharing didn't work");
    await press(page, "Share link");
    await reads(page, "Sharing didn't work here. Copy the link instead.");
  });

  it("R18: has no share button where the browser has no share menu", async () => {
    const page = await app.open({ as: app.api.join("Olive"), hash: "#/friends", first: () => void Reflect.deleteProperty(Navigator.prototype, "share") });
    await find(page, "button", "Copy link").wait();
    expect(await count(page, "button", "Share link")).toBe(0);
  });
});

describe("adding one by username", () => {
  const field = "Your friend's username";
  const rows = (page: Page, name: string) => page.$$eval(`ul[aria-label="${name}"] li`, (all) => all.map((row) => (row as HTMLElement).innerText.replaceAll("\n", " | ")));
  const STATUS = 'form [role="status"]';
  function two() {
    const [olive, ben] = [app.api.join("Olive"), app.api.join("Ben")];
    olive.username = "olive";
    ben.username = "ben_99";
    return { olive, ben };
  }

  it("R29: sends a request, which can be taken back", async () => {
    const { olive, ben } = two();
    const page = await app.open({ as: olive, hash: "#/friends" });
    await type(page, field, " @Ben_99");
    await page.keyboard.press("Enter");
    await reads(page, "Ben has your request. You are friends once they accept it.", STATUS);
    expect(await rows(page, "Waiting for an answer")).toEqual(["Ben | @ben_99 | Take back"]);
    expect([...ben.requests]).toEqual([olive.id]);
    expect(await find(page, "textbox", field).map((input) => (input as HTMLInputElement).value).wait()).toBe("");
    await press(page, "Take back");
    await lacks(page, "Waiting for an answer");
    expect(ben.requests.size).toBe(0);
    // The button is gone, and the keys go on from the top.
    expect(await page.evaluate(() => document.activeElement?.tagName)).toBe("H1");
  });

  it("R29: shows who asks, on the page and in the bar, and connects the two on accepting", async () => {
    const { olive, ben } = two();
    app.api.ask(ben, olive);
    app.api.ask(app.api.join("Cleo"), olive);
    const page = await app.open({ as: olive });
    await go(page, "Friends 2 requests");
    await reads(page, "Friend requests");
    expect(await rows(page, "Friend requests")).toEqual(["Cleo | Accept | No thanks", "Ben | @ben_99 | Accept | No thanks"]);
    await page.locator('ul[aria-label="Friend requests"] li:last-child button').click();
    await reads(page, "You and Ben are friends now.", STATUS);
    expect(await rows(page, "Your friends")).toEqual(["Ben"]);
    expect([...ben.friends]).toEqual([olive.id]);
    await find(page, "link", "Friends 1 request").wait();
    await press(page, "No thanks");
    await lacks(page, "Friend requests");
    await find(page, "link", "Friends").wait();
    expect([olive.requests.size, olive.friends.size]).toEqual([0, 1]);
  });

  it("R29: connects two people who ask each other", async () => {
    const { olive, ben } = two();
    const page = await app.open({ as: olive, hash: "#/friends" });
    await find(page, "textbox", field).wait();
    app.api.ask(ben, olive);
    await type(page, field, "ben_99");
    await press(page, "Send request");
    await reads(page, "Ben had asked you too, so you are friends now.", STATUS);
    expect(await rows(page, "Your friends")).toEqual(["Ben"]);
  });

  it("E28: says who can't be asked, and why", async () => {
    const { olive, ben } = two();
    app.api.connect(olive, app.api.join("Cleo"));
    Object.assign(app.api.people.at(-1) as Person, { username: "cleo" });
    const page = await app.open({ as: olive, hash: "#/friends" });
    for (const [username, words] of [["", "Type the username of a friend."], ["b", "Nobody on CineVenn is called @b."], ["bén", "Nobody on CineVenn is called @bén."], ["benny", "Nobody on CineVenn is called @benny. Check how it is spelled."], ["olive", "This is your own username."]] as const) {
      await type(page, field, username);
      await press(page, "Send request");
      await reads(page, words, 'form [role="alert"]');
    }
    await type(page, field, "cleo");
    await press(page, "Send request");
    await reads(page, "Cleo is your friend already.", STATUS);
    expect(await page.$('[role="alert"]')).toBeNull();
    app.api.break("POST /requests", { status: 409, error: "too-many-requests" });
    await type(page, field, "ben_99");
    await press(page, "Send request");
    await reads(page, "50 people haven't answered your requests yet", 'form [role="alert"]');
    // What was typed stays.
    expect(await find(page, "textbox", field).map((input) => (input as HTMLInputElement).value).wait()).toBe("ben_99");
    expect(ben.requests.size).toBe(0);
  });

  it("E29: says when a request that is accepted was taken back", async () => {
    const { olive, ben } = two();
    app.api.ask(ben, olive);
    const page = await app.open({ as: olive, hash: "#/friends" });
    await find(page, "button", "Accept").wait();
    olive.requests.clear();
    ben.asked.clear();
    await press(page, "Accept");
    await reads(page, "Ben has taken their request back.", STATUS);
    expect(await count(page, "button", "Accept")).toBe(0);
    expect(olive.friends.size).toBe(0);
  });

  it("E1: says when an answer can't be saved, and does it on request", async () => {
    const { olive, ben } = two();
    app.api.ask(ben, olive);
    const page = await app.open({ as: olive, hash: "#/friends" });
    app.api.break("POST /requests", DOWN);
    await press(page, "Accept");
    await reads(page, "You and Ben could not be connected.", ".troubles");
    app.api.mend();
    await press(page, "Try again");
    await page.waitForSelector('ul[aria-label="Your friends"]');
    expect(await rows(page, "Your friends")).toEqual(["Ben"]);
    app.api.ask(app.api.join("Cleo"), olive);
    await go(page, "Swipe");
    await go(page, "Friends");
    app.api.break("DELETE /requests", DOWN);
    await press(page, "No thanks");
    await reads(page, "The request of Cleo could not be turned down.", ".troubles");
    app.api.mend();
    await press(page, "Try again");
    await lacks(page, "Friend requests");
  });

  it("R29: hears of a request when the page comes back into sight", async () => {
    const { olive, ben } = two();
    const page = await app.open({ as: olive });
    await shows(page, "Movie 01");
    app.api.ask(ben, olive);
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await find(page, "link", "Friends 1 request").wait();
    // A request that was taken back goes as well.
    olive.requests.clear();
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await find(page, "link", "Friends").wait();
    await shows(page, "Movie 01");
  });
});

describe("the person's own username", () => {
  const own = "Your username";

  it("R29: is chosen by somebody who has none yet, and is never one that is taken", async () => {
    app.api.join("Ben").username = "ben";
    const olive = app.api.join("Olive");
    const page = await app.open({ as: olive, hash: "#/friends" });
    await reads(page, "Choose one, so that friends can add you with it.");
    for (const [username, words] of [["ol", "A username has 3 to 20 letters"], ["Ben", "Somebody else has this username."]] as const) {
      await type(page, own, username);
      await press(page, "Save");
      await reads(page, words, '[role="alert"]');
    }
    await type(page, own, "@Olive");
    await press(page, "Save");
    await reads(page, "Friends can add you as @olive.");
    expect(olive.username).toBe("olive");
    expect(await page.evaluate(() => document.activeElement?.textContent)).toBe("Change");
  });

  it("R29: can be changed, or left as it is", async () => {
    const olive = app.api.join("Olive");
    olive.username = "olive";
    const page = await app.open({ as: olive, hash: "#/friends" });
    await press(page, "Change");
    await type(page, own, "olivia");
    await press(page, "Cancel");
    await reads(page, "Friends can add you as @olive.");
    await press(page, "Change");
    await type(page, own, "olivia");
    // What is typed stays when there is news.
    app.api.join("Ben", olive);
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await reads(page, "Ben");
    expect(await find(page, "textbox", own).map((input) => (input as HTMLInputElement).value).wait()).toBe("olivia");
    await press(page, "Save");
    await reads(page, "Friends can add you as @olivia.");
    expect(olive.username).toBe("olivia");
  });

  it("R29: shows when it was chosen on another device", async () => {
    const olive = app.api.join("Olive");
    const page = await app.open({ as: olive, hash: "#/friends" });
    await find(page, "textbox", own).wait();
    olive.username = "olive";
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await reads(page, "Friends can add you as @olive.");
    expect(await count(page, "textbox", own)).toBe(0);
  });
});

describe("a friend", () => {
  function two() {
    const olive = app.api.join("Olive");
    const ben = app.api.join("Ben", olive);
    app.api.mark(ben, "want", 3, 4);
    app.api.mark(ben, "seen", 7, 8);
    app.api.mark(ben, "no", 9);
    app.api.mark(olive, "seen", 8, 9);
    return { olive, ben };
  }

  it("R11: has a page with what they want, have seen, and what both have seen", async () => {
    const { olive } = two();
    const page = await app.open({ as: olive, hash: "#/friends" });
    await go(page, "Ben");
    await find(page, "heading", "Ben").wait();
    await reads(page, "Movie 04");
    expect(await titles(page, "Want")).toEqual(["Movie 04", "Movie 03"]);
    await press(page, "Seen 2");
    expect(await titles(page, "Seen")).toEqual(["Movie 08", "Movie 07"]);
    await press(page, "Both seen 1");
    expect(await titles(page, "Both seen")).toEqual(["Movie 08"]);
    // Ben turned this one down, which stays between Ben and the server.
    expect(await textOf(page)).not.toMatch(/Movie 09|Not interested/);
  });

  it("R11, E1: has a mark that was still on its way, and one that could not be saved as soon as it is", async () => {
    const { olive } = two();
    const page = await app.open({ as: olive });
    // Ben wants 3 and 4, so those come first.
    app.api.mark(app.api.people[1] as Person, "seen", 3, 4);
    await shows(page, "Movie 03");
    const release = app.api.hold("PUT /marks");
    await press(page, "Seen");
    await page.evaluate(() => (location.hash = "#/friends/ben"));
    await reads(page, "Loading");
    release();
    await find(page, "button", "Both seen 2").wait();
    await go(page, "Swipe");
    await press(page, "Skip");
    app.api.break("PUT /marks", DOWN);
    await press(page, "Seen");
    await reads(page, "“Movie 04” could not be marked", '[role="alert"]');
    await page.evaluate(() => (location.hash = "#/friends/ben"));
    await press(page, "Both seen 2");
    app.api.mend();
    await press(page, "Try again");
    await find(page, "button", "Both seen 3").wait();
    expect(await titles(page, "Both seen")).toEqual(["Movie 04", "Movie 03", "Movie 08"]);
  });

  it("R12: is removed after a confirmation, and not without", async () => {
    const { olive, ben } = two();
    const page = await app.open({ as: olive, hash: "#/friends" });
    await go(page, "Ben");
    await press(page, "Remove Ben");
    await reads(page, "You two can no longer see each other's lists", "dialog");
    await press(page, "Cancel");
    await page.waitForFunction(() => !document.querySelector("dialog"));
    expect(ben.friends.has("olive")).toBe(true);
    await press(page, "Remove Ben");
    // The list doesn't wait for the API to say again who is left.
    const release = app.api.hold("GET /me");
    await page.locator('dialog button[value="yes"]').click();
    await at(page, "#/friends");
    await reads(page, "No friends yet.");
    release();
    expect(ben.friends.size + olive.friends.size).toBe(0);
    // Going back leads to the list, and not to the page of someone who is no friend any more.
    await page.goBack();
    await at(page, "#/friends");
    await reads(page, "No friends yet.");
  });

  it("R12: stays when they can't be removed, and the page says so", async () => {
    const page = await app.open({ as: two().olive, hash: "#/friends/ben" });
    app.api.break("DELETE /friends", DOWN);
    await press(page, "Remove Ben");
    await page.locator('dialog button[value="yes"]').click();
    await reads(page, "Ben could not be removed.", '[role="alert"]');
    // The same button does it again just as well.
    app.api.mend();
    await press(page, "Remove Ben");
    await page.locator('dialog button[value="yes"]').click();
    await reads(page, "No friends yet.");
    expect(await page.$('[role="alert"]')).toBeNull();
  });

  it("R12: who has removed the person is gone from the page", async () => {
    const { olive, ben } = two();
    const page = await app.open({ as: olive, hash: "#/friends" });
    await reads(page, "Ben");
    ben.friends.clear();
    olive.friends.clear();
    await go(page, "Ben");
    await reads(page, "Ben is no longer one of your friends.");
    app.api.hold("GET /me");
    await go(page, "All friends");
    await reads(page, "No friends yet.");
  });

  it("R10: is missing from a list that says it may be out of date, until that can be read again", async () => {
    const { olive } = two();
    const page = await app.open({ as: olive });
    app.api.join("Cleo", olive);
    app.api.break("GET /me", { status: 500, error: "server" });
    await go(page, "Friends");
    await reads(page, "This list may be out of date. Something went wrong at CineVenn.", '[role="alert"]');
    await reads(page, "Ben");
    await press(page, "Try again");
    await reads(page, "This list may be out of date.", '[role="alert"]');
    expect(await page.$$('[role="alert"]')).toHaveLength(1);
    expect(await textOf(page)).not.toContain("Cleo");
    app.api.mend();
    await press(page, "Try again");
    await reads(page, "Cleo");
    expect(await page.$('[role="alert"]')).toBeNull();
  });

  it("R11: has a page that stays when there is news of somebody else", async () => {
    const { olive } = two();
    const page = await app.open({ as: olive });
    app.api.join("Cleo", olive);
    const release = app.api.hold("GET /me");
    await go(page, "Friends");
    await go(page, "Ben");
    await reads(page, "Movie 04");
    release();
    await page.waitForNetworkIdle({ idleTime: 100 });
    expect(await titles(page, "Want")).toEqual(["Movie 04", "Movie 03"]);
  });

  it("R10: is one on every page once theirs has been opened", async () => {
    const olive = app.api.join("Olive");
    const page = await app.open({ as: olive });
    app.api.join("Ben", olive);
    app.api.hold("GET /me");
    await page.evaluate(() => (location.hash = "#/friends/ben"));
    await find(page, "heading", "Ben").wait();
    await go(page, "Match");
    await find(page, "checkbox", "Ben").wait();
  });

  it("R10: stays when an answer from before they were one comes after that", async () => {
    const olive = app.api.join("Olive");
    const ben = app.api.join("Ben");
    const page = await app.open({ as: olive });
    const release = app.api.hold("GET /me");
    await go(page, "Friends");
    await expect.poll(() => app.api.requests.filter((request) => request === "GET /me").length).toBe(2);
    await page.evaluate((code) => (location.hash = `#/invite/${code}`), ben.invite);
    await press(page, "Connect");
    await at(page, "#/friends/ben");
    release();
    await page.waitForNetworkIdle({ idleTime: 100 });
    const again = app.api.hold("GET /me");
    await go(page, "Match");
    await find(page, "checkbox", "Ben").wait();
    again();
  });

  it("shows up without a reload once they have opened the link", async () => {
    const olive = app.api.join("Olive");
    const page = await app.open({ as: olive, hash: "#/friends" });
    await reads(page, "No friends yet.");
    app.api.join("Ben", olive);
    await go(page, "Swipe");
    await go(page, "Friends");
    await find(page, "link", "Ben").wait();
  });
});

describe("the deck", () => {
  it("R7: starts with what a friend wants as soon as they are one, and not after that has ended", async () => {
    const olive = app.api.join("Olive");
    const ben = app.api.join("Ben");
    app.api.mark(ben, "want", 9);
    const page = await app.open({ as: olive });
    await shows(page, "Movie 01");
    await page.evaluate((code) => (location.hash = `#/invite/${code}`), ben.invite);
    await press(page, "Connect");
    await at(page, "#/friends/ben");
    await go(page, "Swipe");
    await shows(page, "Movie 09");
    await page.evaluate(() => (location.hash = "#/friends/ben"));
    await press(page, "Remove Ben");
    await page.locator('dialog button[value="yes"]').click();
    await at(page, "#/friends");
    await go(page, "Swipe");
    await shows(page, "Movie 01");
  });

  it("R7: is dealt anew when there are other friends, and only then", async () => {
    const olive = app.api.join("Olive");
    const ben = app.api.join("Ben", olive);
    app.api.mark(ben, "want", 5);
    const page = await app.open({ as: olive });
    await shows(page, "Movie 05");
    const deals = () => app.api.requests.filter((request) => request.startsWith("GET /deck")).length;
    await go(page, "Friends");
    await page.waitForNetworkIdle({ idleTime: 100 });
    await go(page, "Swipe");
    await shows(page, "Movie 05");
    expect(deals()).toBe(1);
    // One goes and another one comes, so there are as many as before.
    ben.friends.clear();
    olive.friends.clear();
    app.api.mark(app.api.join("Cleo", olive), "want", 9);
    await go(page, "Friends");
    await reads(page, "Cleo");
    await go(page, "Swipe");
    await shows(page, "Movie 09");
  });
});

// The person has gone to Swipe before the answer comes. It leaves them there, with a card that works.
describe("an answer that comes late", () => {
  it.each([
    { request: "GET /me", hash: "#/friends", presses: [] },
    { request: "GET /friends", hash: "#/friends/ben", presses: [] },
    { request: "DELETE /friends", hash: "#/friends/ben", presses: ["Remove Ben", "Remove Ben"] },
    { request: "POST /invites", hash: "#/invite/LINK-3", presses: ["Connect"] },
    { request: "GET /invites", hash: "#/invite/LINK-2", presses: [] },
  ])("to $request on $hash changes nothing on Swipe", async ({ request, hash, presses }) => {
    const olive = app.api.join("Olive");
    app.api.join("Ben", olive);
    const cleo = app.api.join("Cleo");
    app.api.mark(cleo, "want", 9);
    const page = await app.open({ as: olive });
    await shows(page, "Movie 01");
    if (request === "GET /me") app.api.connect(olive, cleo);
    const release = app.api.hold(request);
    await page.evaluate((to) => void (location.hash = to), hash);
    for (const name of presses) await page.locator(`::-p-aria([name="${name}"][role="button"])`).click();
    await expect.poll(() => app.api.requests.filter((sent) => sent.startsWith(request)).length).toBeGreaterThan(request === "GET /me" ? 1 : 0);
    await go(page, "Swipe");
    await shows(page, "Movie 01");
    release();
    await page.waitForNetworkIdle({ idleTime: 100 });
    expect(await page.evaluate(() => [location.hash, document.title])).toEqual(["#/swipe", "Swipe – CineVenn"]);
    expect(await textOf(page, "article h2")).toBe("Movie 01");
    await press(page, "Not interested");
    await shows(page, olive.friends.has("cleo") ? "Movie 09" : "Movie 02");
    await expect.poll(() => app.api.marksOf(olive)).toEqual({ 1: "no" });
  });
});

// The person has gone on before the API has done it.
describe("a change that takes its time", () => {
  interface Change {
    what: string;
    request: string;
    hash: string;
    press: string;
    /** Whether the page asks before it does this. */
    asks: boolean;
    failed: string;
    /** Olive's friends and her link after it. */
    after: [string[], string];
  }
  const removal: Change = { what: "a removal", request: "DELETE /friends", hash: "#/friends/ben", press: "Remove Ben", asks: true, failed: "Ben could not be removed.", after: [[], "LINK-1"] };
  const connection: Change = { what: "a connection", request: "POST /invites", hash: "#/invite/LINK-3", press: "Connect", asks: false, failed: "You and Cleo could not be connected.", after: [["ben", "cleo"], "LINK-1"] };
  const replacement: Change = { what: "a new link", request: "POST /me/invite", hash: "#/friends", press: "Replace link", asks: true, failed: "Your link could not be replaced.", after: [["ben"], "LINK-4"] };
  const CHANGES = [removal, connection, replacement];
  /** Olive, who has Ben as a friend and not Cleo, begins a change. */
  async function begin({ request, hash, press: name, asks }: Change, failure?: Failure) {
    const olive = app.api.join("Olive");
    app.api.mark(app.api.join("Ben", olive), "want", 9);
    app.api.mark(app.api.join("Cleo"), "want", 9);
    const page = await app.open({ as: olive, hash });
    const release = app.api.hold(request);
    if (failure) app.api.break(request, failure);
    await press(page, name);
    if (asks) await page.locator('dialog button[value="yes"]').click();
    return { olive, page, release, state: () => [[...olive.friends], olive.invite] };
  }

  it.each(CHANGES)("R16: is on its way for as long as the button of $what can't be pressed", async (change) => {
    const { page, release } = await begin(change, DOWN);
    const button = () => page.$eval(`::-p-aria([name="${change.press}"][role="button"])`, (button) => [(button as HTMLButtonElement).disabled, document.activeElement === button]);
    expect(await button()).toEqual([true, false]);
    release();
    await reads(page, change.failed, '[role="alert"]');
    // Whoever uses the keyboard goes on from there.
    await expect.poll(button).toEqual([false, true]);
  });

  // Safari doesn't give it to a button that is tapped, and neither does this.
  it("R16: leaves the focus alone when the button didn't have it", async () => {
    const olive = app.api.join("Olive");
    const page = await app.open({ as: olive, hash: `#/invite/${app.api.join("Cleo").invite}` });
    app.api.break("POST /invites", DOWN);
    await find(page, "button", "Connect").map((button) => (button as HTMLButtonElement).click()).wait();
    await reads(page, "You and Cleo could not be connected.", '[role="alert"]');
    await page.waitForFunction(() => !document.querySelector("button:disabled"));
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  });

  it("R16: leaves the focus where the person has gone on to meanwhile", async () => {
    const { page, release } = await begin(replacement);
    await page.focus('::-p-aria([name="Copy link"][role="button"])');
    release();
    await reads(page, "This is your new link.");
    await page.waitForFunction(() => !document.querySelector("button:disabled"));
    expect(await page.evaluate(() => document.activeElement?.textContent)).toBe("Copy link");
  });

  it.each(CHANGES)("says on every page that $what didn't work, and tries again", async (change) => {
    const { page, release, state } = await begin(change, DOWN);
    const before = state();
    await go(page, "Swipe");
    await find(page, "button", "Seen").wait();
    release();
    await reads(page, `${change.failed} CineVenn can't be reached right now.`, '[role="alert"]');
    expect(state()).toEqual(before);
    app.api.mend();
    await press(page, "Try again");
    await page.waitForFunction(() => !document.querySelector('[role="alert"]'));
    await expect.poll(state).toEqual(change.after);
    expect(await page.evaluate(() => location.hash)).toBe("#/swipe");
  });

  it.each(CHANGES)("says nothing of the kind when only the answer about $what got lost", async (change) => {
    const { page, release, state } = await begin(change, LOST);
    await go(page, "Match");
    await reads(page, "Who is watching with you?");
    release();
    await page.waitForNetworkIdle({ idleTime: 100 });
    await page.waitForFunction(() => !document.querySelector('[role="alert"]'));
    expect(state()).toEqual(change.after);
  });

  it.each(CHANGES)("says so no more once the page learns that $what was made all the same", async (change) => {
    const { page, release, state } = await begin(change, LOST);
    app.api.break("GET /me", NO_MOVIE_DATA);
    release();
    await reads(page, change.failed, '[role="alert"]');
    await go(page, "Swipe");
    await go(page, "Friends");
    await reads(page, "This list may be out of date.");
    await reads(page, change.failed, '[role="alert"]');
    app.api.mend();
    await go(page, "Swipe");
    await go(page, "Friends");
    await page.waitForFunction(() => !document.querySelector('[role="alert"]'));
    expect(state()).toEqual(change.after);
  });

  it.each(CHANGES)("doesn't say so when the page knows already that $what was made", async (change) => {
    const { olive, page, release } = await begin(change, DOWN);
    // The API has made it, and the page sees that on Friends. Only the answer never comes.
    olive.friends = new Set(change.after[0]);
    olive.invite = change.after[1];
    await go(page, "Swipe");
    await go(page, "Friends");
    const shown = () => page.evaluate(() => [[...document.querySelectorAll(".people a")].map((name) => name.textContent?.toLowerCase()), document.querySelector<HTMLInputElement>("input[readonly]")?.value.split("/").at(-1)]);
    await expect.poll(shown).toEqual(change.after);
    app.api.hold("GET /me");
    release();
    await page.waitForNetworkIdle({ idleTime: 100, concurrency: 1 });
    expect(await page.$('[role="alert"]')).toBeNull();
  });

  it.each(CHANGES)("keeps the person signed in until $what is done", async (change) => {
    const { page, release, state } = await begin(change);
    await page.evaluate(() => (location.hash = "#/friends"));
    await press(page, "Sign out");
    await page.waitForNetworkIdle({ idleTime: 100, concurrency: 1 });
    expect(await count(page, "button", "Sign out")).toBe(1);
    release();
    await find(page, "region", "How it works").wait();
    expect(state()).toEqual(change.after);
  });

  it.each(CHANGES)("keeps the person signed in when $what didn't work", async (change) => {
    const { page, release, state } = await begin(change, DOWN);
    await page.evaluate(() => (location.hash = "#/friends"));
    await press(page, "Sign out");
    release();
    await reads(page, "You are still signed in, because a change could not be saved.");
    await reads(page, change.failed, '[role="alert"]');
    app.api.mend();
    await press(page, "Try again");
    await lacks(page, "You are still signed in");
    expect(state()).toEqual(change.after);
  });

  it.each([
    { name: "Friends", words: "No friends yet." },
    { name: "Match", words: "you need a friend on CineVenn" },
  ])("R12: takes a friend who is removed off the page $name", async ({ name, words }) => {
    const { page, release } = await begin(removal);
    await go(page, name);
    await reads(page, "Ben");
    release();
    await reads(page, words);
    await lacks(page, "Ben");
  });

  it("R10: adds a new friend to the page Match, and leaves what was picked there", async () => {
    const { page, release } = await begin(connection);
    await go(page, "Match");
    await find(page, "checkbox", "Ben").click();
    release();
    await find(page, "checkbox", "Cleo").wait();
    expect(await page.$$eval("input[type=checkbox]", (all) => all.map((box) => [(box as HTMLInputElement).checked, box === document.activeElement]))).toEqual([[true, true], [false, false]]);
  });

  it("R9: reaches the page Friends, which shows the new link", async () => {
    const { olive, page, release } = await begin(replacement);
    const old = await link(page);
    await go(page, "Swipe");
    await go(page, "Friends");
    expect(await link(page)).toBe(old);
    expect(await textOf(page)).not.toContain("This is your new link");
    release();
    await reads(page, "This is your new link. The old one no longer works.");
    expect(await link(page)).toContain(olive.invite);
  });

  it.each([
    { change: connection, invite: "LINK-3", then: "Remove Cleo" },
    { change: removal, invite: "LINK-2", then: "Connect" },
  ])("R10: is done before their link asks anything: $change.what", async ({ change, invite, then }) => {
    const { page, release } = await begin(change);
    await go(page, "Swipe");
    await shows(page, "Movie 09");
    await open(page, `#/invite/${invite}`);
    // The one request on its way is the change.
    await page.waitForNetworkIdle({ idleTime: 200, concurrency: 1 });
    await reads(page, "Loading…", ".view");
    release();
    await find(page, "button", then).wait();
  });

  it("R12: takes away somebody else's page once the page learns that they are no friend any more", async () => {
    const { olive, page, release } = await begin(removal, DOWN);
    app.api.connect(olive, app.api.people[2] as Person);
    release();
    await reads(page, "Ben could not be removed.");
    await open(page, "#/friends/cleo");
    await find(page, "button", "Remove Cleo").wait();
    olive.friends.delete("cleo");
    // This fails too, so the page asks who is left.
    await press(page, "Try again");
    await reads(page, "Cleo is no longer one of your friends.");
  });

  it("R12: names them too when their page opened before the page knew them", async () => {
    const { olive, page, release } = await begin(removal, DOWN);
    app.api.connect(olive, app.api.people[2] as Person);
    // Removing Ben fails, and the answer to who is left takes its time.
    const answer = app.api.hold("GET /me");
    release();
    await reads(page, "Ben could not be removed.");
    await open(page, "#/friends/cleo");
    await find(page, "button", "Remove Cleo").wait();
    olive.friends.delete("cleo");
    answer();
    await reads(page, "Cleo is no longer one of your friends.");
  });

  it("R12: is done before the friend's page shows anything once more", async () => {
    const { page, release } = await begin(removal);
    await go(page, "Friends");
    await go(page, "Ben");
    // The one request on its way is the removal.
    await page.waitForNetworkIdle({ idleTime: 200, concurrency: 1 });
    await reads(page, "Loading…", ".view");
    release();
    await reads(page, "Ben is no longer one of your friends.");
    expect(await count(page, "button", "Remove Ben")).toBe(0);
  });
});

describe("an opened invite link", () => {
  it("R10: says whose it is, and connects only once accepted", async () => {
    const olive = app.api.join("Olive");
    const ben = app.api.join("Ben");
    const page = await app.open({ as: ben, hash: `#/invite/${olive.invite}` });
    await reads(page, "Connect with Olive?");
    await reads(page, "will see each other's Want and Seen lists");
    expect(ben.friends.size).toBe(0);
    await go(page, "Not now");
    await at(page, "#/swipe");
    expect(ben.friends.size).toBe(0);
    await page.goBack();
    await press(page, "Connect");
    await at(page, "#/friends/olive");
    await find(page, "heading", "Olive").wait();
    expect(ben.friends.has("olive")).toBe(true);
    await go(page, "Match");
    await find(page, "checkbox", "Olive").wait();
  });

  it("E4: says that it no longer works when it was replaced", async () => {
    const page = await app.open({ as: app.api.join("Ben"), hash: "#/invite/OLD" });
    await reads(page, "This invite link no longer works");
    expect(await count(page, "button", "Connect")).toBe(0);
  });

  it("E4: says so also when it was replaced just before Connect", async () => {
    const olive = app.api.join("Olive");
    const page = await app.open({ as: app.api.join("Ben"), hash: `#/invite/${olive.invite}` });
    await reads(page, "Connect with Olive?");
    olive.invite = "NEW";
    await press(page, "Connect");
    await reads(page, "You and Olive could not be connected. This invite link no longer works. Ask your friend to send you their link once more.", '[role="alert"]');
    expect(olive.friends.size).toBe(0);
  });

  it("R10: connects the person again with a friend who has removed them", async () => {
    const olive = app.api.join("Olive");
    const ben = app.api.join("Ben", olive);
    const page = await app.open({ as: olive });
    ben.friends.clear();
    olive.friends.clear();
    // The page has to ask whether that is so, and can't at first.
    app.api.break("GET /me", { status: 500, error: "server" });
    await open(page, `#/invite/${ben.invite}`);
    await reads(page, "Something went wrong at CineVenn.", '[role="alert"]');
    app.api.mend();
    await press(page, "Try again");
    await press(page, "Connect");
    await at(page, "#/friends/ben");
    await find(page, "button", "Remove Ben").wait();
    expect([...olive.friends]).toEqual(["ben"]);
  });

  it("R10: leaves someone a friend when its answer is from before they were one", async () => {
    const olive = app.api.join("Olive");
    const ben = app.api.join("Ben");
    const page = await app.open({ as: olive });
    const release = app.api.hold("GET /invites");
    await open(page, `#/invite/${ben.invite}`);
    await expect.poll(() => app.api.requests).toContain(`GET /invites/${ben.invite}`);
    app.api.connect(olive, ben);
    await go(page, "Friends");
    await reads(page, "Ben", ".people");
    release();
    await page.waitForNetworkIdle({ idleTime: 100 });
    expect(await textOf(page, ".view")).toContain("Ben");
  });

  it("E4: says so when it is the person's own", async () => {
    const olive = app.api.join("Olive");
    const page = await app.open({ as: olive, hash: `#/invite/${olive.invite}` });
    await reads(page, "This is your own invite link");
    expect(await count(page, "button", "Connect")).toBe(0);
  });

  it("E4: opens the page of someone already connected", async () => {
    const olive = app.api.join("Olive");
    const ben = app.api.join("Ben", olive);
    const page = await app.open({ as: ben, hash: `#/invite/${olive.invite}` });
    await at(page, "#/friends/olive");
    await find(page, "heading", "Olive").wait();
    // Someone whom the page doesn't know as a friend yet is one everywhere after that.
    const cleo = app.api.join("Cleo", ben);
    await page.evaluate((code) => (location.hash = `#/invite/${code}`), cleo.invite);
    await at(page, "#/friends/cleo");
    const release = app.api.hold("GET /me");
    await go(page, "Match");
    await find(page, "checkbox", "Cleo").wait();
    release();
  });

  it("R10: is asked about after joining with another one in another tab", async () => {
    const olive = app.api.join("Olive");
    const ben = app.api.join("Ben");
    const page = await app.open({ hash: `#/invite/${olive.invite}` });
    await find(page, "textbox", "Test account email").fill("new@example.com");
    await press(page, "Sign in");
    await reads(page, "Olive invited you");
    const tab = await app.openTab(page, `#/invite/${ben.invite}`);
    await reads(tab, "Ben invited you");
    await page.bringToFront();
    await press(page, "Join CineVenn");
    await reads(page, "Which genres do you like?");
    await tab.bringToFront();
    await press(tab, "Join CineVenn");
    await reads(tab, "Connect with Ben?");
    await press(tab, "Connect");
    await at(tab, "#/friends/ben");
    expect([...(app.api.people.find(({ email }) => email === "new@example.com")?.friends ?? [])]).toEqual(["olive", "ben"]);
  });

  it("E4: says that it no longer works to someone who hasn't joined, and works again with another link", async () => {
    const olive = app.api.join("Olive");
    const page = await app.open({ hash: "#/invite/OLD" });
    await find(page, "textbox", "Test account email").fill("new@example.com");
    await press(page, "Sign in");
    await reads(page, "This invite link no longer works");
    await page.evaluate((code) => (location.hash = `#/invite/${code}`), olive.invite);
    await reads(page, "Olive invited you");
    await lacks(page, "no longer works");
  });
});

describe("signing out", () => {
  it("E1: waits for a mark, and doesn't lose one that can't be saved without a word", async () => {
    const olive = app.api.join("Olive");
    const page = await app.open({ as: olive });
    await shows(page, "Movie 01");
    let release = app.api.hold("PUT /marks");
    app.api.break("PUT /marks", DOWN);
    await press(page, "Want to watch");
    await go(page, "Friends");
    await press(page, "Sign out");
    release();
    await reads(page, "“Movie 01” could not be marked as Want to watch.", '[role="alert"]');
    await reads(page, "You are still signed in, because a change could not be saved.");
    app.api.mend();
    await press(page, "Try again");
    await lacks(page, "You are still signed in");
    expect(app.api.marksOf(olive)).toEqual({ 1: "want" });
    // With nothing left to save it goes ahead.
    await go(page, "Swipe");
    release = app.api.hold("PUT /marks");
    await press(page, "Seen");
    await go(page, "Friends");
    await press(page, "Sign out");
    expect(await count(page, "button", "Sign out")).toBe(1);
    release();
    await find(page, "textbox", "Test account email").wait();
    expect(app.api.marksOf(olive)).toEqual({ 1: "want", 2: "seen" });
  });

  it("E1: goes ahead when the person wants to in spite of that", async () => {
    const page = await app.open({ as: app.api.join("Olive") });
    await shows(page, "Movie 01");
    app.api.break("PUT /marks", DOWN);
    await press(page, "Want to watch");
    await reads(page, "could not be marked", '[role="alert"]');
    await go(page, "Friends");
    await press(page, "Sign out");
    await find(page, "textbox", "Test account email").wait();
  });
});
