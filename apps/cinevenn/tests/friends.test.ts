import type { Page } from "puppeteer-core";
import { describe, expect, it } from "vitest";
import { count, find, go, lacks, press, reads, shows, textOf, titles, useBrowser } from "./browser";
import { DOWN, LOST, type Person } from "./fake-api";

const app = useBrowser();
const LINK = "Your invite link";
const link = (page: Page) => find(page, "textbox", LINK).map((field) => (field as HTMLInputElement).value).wait();
const at = (page: Page, hash: string) => page.waitForFunction((wanted) => location.hash === wanted, {}, hash);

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
  });

  it("R12: who has removed the person is gone from the page", async () => {
    const { olive, ben } = two();
    const page = await app.open({ as: olive, hash: "#/friends" });
    await reads(page, "Ben");
    ben.friends.clear();
    olive.friends.clear();
    await go(page, "Ben");
    await reads(page, "Ben is no longer one of your friends.");
    await go(page, "All friends");
    await reads(page, "No friends yet.");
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
    await press(page, "Seen");
    await shows(page, olive.friends.has("cleo") ? "Movie 09" : "Movie 02");
    await expect.poll(() => app.api.marksOf(olive)).toEqual({ 1: "seen" });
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
    await shows(page, "Movie 01");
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
    await reads(page, "You are still signed in, because a mark could not be saved.");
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
