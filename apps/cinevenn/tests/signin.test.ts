// What the page shows and says around a sign-in link by email. tests/emulators/signin.test.ts does it with
// Firebase itself.
import type { Page } from "puppeteer-core";
import { describe, expect, it } from "vitest";
import type { SignInProblem } from "../src/signin";
import { count, find, go, press, reads, shows, textOf, type, useBrowser } from "./browser";

const app = useBrowser();
const FIELD = "Or get a sign-in link by email";
const ALERT = '[role="alert"]';
const NEW = "new@example.com";

/** The address the page is opened at by a link that was sent to `email`, in tests/fake-firebase.ts. */
const linkFor = (email: string, back = `${app.origin}/cinevenn/`) => `${back}${back.includes("?") ? "&" : "?"}apiKey=key&oobCode=${encodeURIComponent(email)}&mode=signIn&lang=en`;
/** The same, for the link that this page has just asked for. */
async function linkFrom(page: Page): Promise<string> {
  const { email, back } = await page.evaluate(() => window.signInTest.sent.at(-1) as { email: string; back: string });
  return linkFor(email, back);
}
async function askFor(page: Page, email: string) {
  await type(page, FIELD, email);
  await press(page, "Email me a link");
}
async function finishAs(page: Page, email: string) {
  await type(page, "Email address", email);
  await press(page, "Finish signing in");
}
const ready = (page: Page) => page.waitForFunction(() => "signInTest" in window);
const fail = async (page: Page, problem: SignInProblem) => {
  await ready(page);
  await page.evaluate((problem) => window.signInTest.fail(problem), problem);
};
const valueOf = (page: Page, name: string) => find(page, "textbox", name).map((field) => (field as HTMLInputElement).value).wait();
const query = (page: Page) => page.evaluate(() => location.search + location.hash);
/** Opens a link in a browser of its own, where nobody has asked for it. */
const openElsewhere = (email: string, hash = "") => app.open({ hash: linkFor(email).replace(/^[^?]*/, "") + hash });

describe("asking for a link", () => {
  it("R21: says where it went and to look for spam, and lets the address be corrected", async () => {
    const page = await app.open({ width: 375, height: 667 });
    await askFor(page, "wrong@example.com");
    await reads(page, "We sent a sign-in link to wrong@example.com.", '[role="status"]');
    await reads(page, "spam folder");
    // The message is in view as well.
    expect(await page.$eval(".sent", (sent) => sent.getBoundingClientRect().bottom)).toBeLessThanOrEqual(667);
    await askFor(page, NEW);
    await reads(page, `We sent a sign-in link to ${NEW}.`);
    expect(await textOf(page)).not.toContain("wrong@example.com");
    expect(await page.evaluate(() => window.signInTest.sent.map(({ email }) => email))).toEqual(["wrong@example.com", NEW]);
    // A phone can throw the page away while the person reads their email.
    await page.reload();
    expect(await valueOf(page, FIELD)).toBe(NEW);
  });

  it("E16: takes nothing that isn't an email address, and keeps what was typed", async () => {
    const page = await app.open();
    for (const typed of ["", "olive", "olive@"]) {
      await askFor(page, typed);
      await reads(page, "This isn't a whole email address.", ALERT);
      expect(await valueOf(page, FIELD)).toBe(typed);
    }
    expect(await page.evaluate(() => window.signInTest.sent)).toEqual([]);
  });

  it.each<[SignInProblem, string]>([
    ["address", "This isn't a whole email address."],
    ["offline", "The email could not be sent. Check your connection"],
    ["limit", "No more sign-in emails can be sent right now. Continue with Google instead"],
    ["off", "Links by email don't work right now. Continue with Google instead."],
    ["failed", "The email could not be sent."],
  ])("E16: says why the email can't be sent: %s", async (problem, words) => {
    const page = await app.open();
    await fail(page, problem);
    await askFor(page, NEW);
    await reads(page, words, ALERT);
    expect(await valueOf(page, FIELD)).toBe(NEW);
    expect(await page.evaluate(() => localStorage.getItem("cinevenn-email"))).toBeNull();
    await press(page, "Email me a link");
    await reads(page, `We sent a sign-in link to ${NEW}.`);
    expect(await page.$(ALERT)).toBeNull();
  });

  it("R21: leaves no address behind when the person signs in another way meanwhile", async () => {
    const olive = app.api.join("Olive");
    const page = await app.open();
    await ready(page);
    const release = await page.evaluateHandle(() => window.signInTest.hold());
    await askFor(page, NEW);
    await type(page, "Test account email", olive.email);
    await press(page, "Sign in");
    await shows(page, "Movie 01");
    await release.evaluate((release) => release());
    await page.waitForFunction(() => window.signInTest.sent.length === 1);
    expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => key === "cinevenn-email"))).toEqual([]);
  });
});

describe("Google", () => {
  it.each<[SignInProblem, string]>([
    ["blocked", "get a link by email below"],
    ["closed", "get a link by email below"],
    ["use-link", "This address signs in with a link by email."],
  ])("R21: isn't the only way when its window fails: %s", async (problem, words) => {
    const page = await app.open();
    await fail(page, problem);
    await type(page, "Test account email", NEW);
    await press(page, "Sign in");
    await reads(page, words, ALERT);
    await find(page, "button", "Email me a link").wait();
  });
});

describe("opening a link", () => {
  it("R21, R3: signs in at once in the same browser, where the tab that asked goes on too", async () => {
    const olive = app.api.join("Olive");
    const page = await app.open({ hash: `#/invite/${olive.invite}` });
    await askFor(page, NEW);
    await reads(page, "We sent a sign-in link");
    const other = await app.openTab(page, (await linkFrom(page)).replace(/^[^?]*/, ""));
    for (const tab of [other, page]) {
      await tab.bringToFront();
      await reads(tab, "Olive invited you");
      expect(await valueOf(tab, "Your name")).toBe("");
      expect(await query(tab)).toBe(`#/invite/${olive.invite}`);
    }
    await press(page, "Join CineVenn");
    await reads(page, "Your name needs 1 to 30 characters.", ALERT);
    expect(await page.evaluate(() => Object.keys(localStorage).sort())).toEqual(["cinevenn-signed-in", "cinevenn-test-person"]);
  });

  it("R21, E14: asks for the address in another browser, until it is the right one", async () => {
    const olive = app.api.join("Olive");
    const page = await openElsewhere(olive.email);
    await finishAs(page, "olive");
    await reads(page, "This isn't a whole email address.", ALERT);
    await finishAs(page, "ben@example.com");
    await reads(page, "This link wasn't sent to ben@example.com.", ALERT);
    expect(await valueOf(page, "Email address")).toBe("ben@example.com");
    expect(await count(page, "button", "Email me a link")).toBe(0);
    await finishAs(page, olive.email);
    await shows(page, "Movie 01");
    expect(await query(page)).toBe("");
  });

  it("E14: asks for it too when this browser last asked for another address", async () => {
    const olive = app.api.join("Olive");
    const page = await app.open({ hash: linkFor(olive.email).replace(/^[^?]*/, ""), first: () => localStorage.setItem("cinevenn-email", "typo@example.com") });
    await reads(page, "This link wasn't sent to typo@example.com.", ALERT);
    await finishAs(page, olive.email);
    await shows(page, "Movie 01");
  });

  it.each<[SignInProblem, string]>([
    ["offline", "Signing in didn't work. Check your connection"],
    ["limit", "Signing in was tried too many times."],
    ["off", "Links by email don't work right now."],
    ["failed", "Signing in didn't work. Try again"],
  ])("E14: can be tried again when it failed for another reason: %s", async (problem, words) => {
    const olive = app.api.join("Olive");
    const page = await openElsewhere(olive.email);
    await fail(page, problem);
    await finishAs(page, olive.email);
    await reads(page, words, ALERT);
    await press(page, "Finish signing in");
    await shows(page, "Movie 01");
  });

  it("E13: says that a used one no longer works, and offers a new one with the invite and the address", async () => {
    const olive = app.api.join("Olive");
    const page = await app.open({ hash: linkFor("used", `${app.origin}/cinevenn/?invite=${olive.invite}`).replace(/^[^?]*/, "") });
    await finishAs(page, NEW);
    await reads(page, "This sign-in link no longer works.", ALERT);
    await reads(page, "isn't the newest one", ALERT);
    await reads(page, "A friend invited you.");
    expect(await query(page)).toBe(`#/invite/${olive.invite}`);
    expect(await valueOf(page, FIELD)).toBe(NEW);
    await press(page, "Email me a link");
    await reads(page, `We sent a sign-in link to ${NEW}.`);
    expect(await page.$(ALERT)).toBeNull();
    expect(await linkFrom(page)).toContain(`?invite=${olive.invite}&`);
    // Loading the page again doesn't try the old one again.
    await page.reload();
    await find(page, "region", "How it works").wait();
    expect(await page.$(ALERT)).toBeNull();
  });

  it("E13: says the same at once when a part of it is missing", async () => {
    const page = await app.open({ hash: "?invite=LINK-9&apiKey=key&mode=signIn" });
    await reads(page, "This sign-in link no longer works.", ALERT);
    expect(await query(page)).toBe("#/invite/LINK-9");
  });

  it("R21: can be left for another way to sign in", async () => {
    const page = await openElsewhere(NEW, "#/invite/LINK-9");
    await press(page, "Sign in another way");
    await find(page, "button", "Sign in").wait();
    await reads(page, "A friend invited you.");
    expect(await page.$(ALERT)).toBeNull();
    expect(await query(page)).toBe("#/invite/LINK-9");
  });

  it("E15: leaves someone who is signed in as they are, and asks about the invite", async () => {
    const olive = app.api.join("Olive");
    const cleo = app.api.join("Cleo");
    for (const [code, back, words] of [[NEW, `?invite=${cleo.invite}`, "Connect with Cleo?"], ["used", "", "Movie 01"]] as const) {
      const page = await app.open({ as: olive, hash: linkFor(code, `${app.origin}/cinevenn/${back}`).replace(/^[^?]*/, "") });
      await reads(page, words);
      expect(await query(page)).toBe(back && `#/invite/${cleo.invite}`);
      expect(await page.$(ALERT)).toBeNull();
      await go(page, "Friends");
      await reads(page, `Signed in as ${olive.email}`);
    }
  });

  it("E15: does the same when they sign in in another tab while it asks", async () => {
    const olive = app.api.join("Olive");
    const page = await openElsewhere(NEW);
    await find(page, "button", "Finish signing in").wait();
    const other = await app.openTab(page);
    await type(other, "Test account email", olive.email);
    await press(other, "Sign in");
    await shows(other, "Movie 01");
    await page.bringToFront();
    await shows(page, "Movie 01");
    expect(await query(page)).toBe("");
  });
});

it("E9: goes on where the person was, once the link is opened in the same browser", async () => {
  const olive = app.api.join("Olive");
  const page = await app.open({ as: olive, width: 375, height: 667 });
  await shows(page, "Movie 01");
  app.api.break("PUT /marks", { status: 401, error: "sign-in" });
  await press(page, "Want to watch");
  await reads(page, "Sign in again");
  // Both ways are in view, and the address is known.
  expect(await page.evaluate(() => scrollY)).toBe(0);
  for (const name of ["Sign in", "Email me a link"]) expect(await find(page, "button", name).map((button) => button.getBoundingClientRect().bottom).wait()).toBeLessThanOrEqual(667);
  expect(await valueOf(page, FIELD)).toBe(olive.email);
  app.api.mend();
  await press(page, "Email me a link");
  await reads(page, `We sent a sign-in link to ${olive.email}.`);
  const other = await app.openTab(page, (await linkFrom(page)).replace(/^[^?]*/, ""));
  await other.waitForSelector(".bar");
  await page.bringToFront();
  await shows(page, "Movie 02");
  await expect.poll(() => app.api.marksOf(olive)).toEqual({ 1: "want" });
});

it("E9, E20: says why it asks for another sign-in, right after one and on a later visit", async () => {
  const inView = async (page: Page) => {
    expect(await page.evaluate(() => scrollY)).toBe(0);
    for (const name of ["Sign in", "Email me a link"]) expect(await find(page, "button", name).map((button) => button.getBoundingClientRect().bottom).wait()).toBeLessThanOrEqual(667);
    expect(await valueOf(page, FIELD)).toBe(NEW);
  };
  app.api.break("GET /me", { status: 401, error: "sign-in" });
  const page = await app.open({ width: 375, height: 667 });
  await type(page, "Test account email", NEW);
  await press(page, "Sign in");
  await reads(page, "Somebody signed in with this address before and didn't join.");
  await inView(page);
  app.api.mend();
  await type(page, "Test account email", NEW);
  await press(page, "Sign in");
  await reads(page, "Choose your name, and start swiping.");

  app.api.break("GET /me", { status: 401, error: "sign-in" });
  await page.reload();
  await reads(page, "Your sign-in has expired. Sign in again to go on.");
  await inView(page);
});

it("E9, E20: gives the API's reason too when another tab was refused first and has signed out", async () => {
  const page = await app.open({});
  const answer = app.api.hold("GET /me");
  app.api.break("GET /me", { status: 401, error: "sign-in" });
  await type(page, "Test account email", NEW);
  await press(page, "Sign in");
  await expect.poll(() => app.api.requests.at(-1)).toContain("GET /me");
  await page.evaluate(() => window.signInTest.expire());
  await reads(page, "Your sign-in has expired. Sign in again to go on.");
  answer();
  await reads(page, "Somebody signed in with this address before and didn't join.");
  app.api.mend();
  await type(page, "Test account email", NEW);
  await press(page, "Sign in");
  await reads(page, "Choose your name, and start swiping.");
});

it("E20: gives the API's reason too when another tab signs out during the second sign-in", async () => {
  const page = await app.open({});
  await ready(page);
  await page.evaluate(() => ((window as unknown as { release: () => void }).release = window.signInTest.hold()));
  app.api.break("GET /me", { status: 401, error: "sign-in" });
  const refused = page.waitForResponse((response) => response.url().endsWith("/me"));
  await type(page, "Test account email", NEW);
  await press(page, "Sign in");
  await refused;
  await page.evaluate(() => {
    window.signInTest.expire(false);
    (window as unknown as { release: () => void }).release();
  });
  await reads(page, "Somebody signed in with this address before and didn't join.");
});

it("E9: says that a sign-in has expired when it ended before this visit, and not after signing out", async () => {
  const olive = app.api.join("Olive");
  const page = await app.open({ as: olive });
  await shows(page, "Movie 01");
  await page.evaluate(() => window.signInTest.expire(false));
  await page.reload();
  await reads(page, "Your sign-in has expired. Sign in again to go on.");
  // A link still signs in.
  const other = await app.openTab(page, linkFor(olive.email).replace(/^[^?]*/, ""));
  await finishAs(other, olive.email);
  await shows(other, "Movie 01");
  await page.bringToFront();
  await shows(page, "Movie 01");
  await go(page, "Friends");
  await press(page, "Sign out");
  await find(page, "button", "Email me a link").wait();
  await page.reload();
  await find(page, "button", "Email me a link").wait();
  expect(await textOf(page, "body")).not.toContain("expired");
});

it("E9, E13: says that a link doesn't work, also when a sign-in from before has expired", async () => {
  const page = await app.open({ as: app.api.join("Olive") });
  await shows(page, "Movie 01");
  await page.evaluate(() => window.signInTest.expire(false));
  const other = await app.openTab(page, "?apiKey=key&oobCode=code");
  await reads(other, "This sign-in link no longer works");
  await find(other, "button", "Email me a link").wait();
  expect(await textOf(other, "body")).not.toContain("Your sign-in has expired");
});

it("E20: leaves the sign-in to the tab where somebody new has signed in, also when somebody else did here before", async () => {
  const olive = app.api.join("Olive");
  const page = await app.open({});
  await type(page, "Test account email", olive.email);
  await press(page, "Sign in");
  await shows(page, "Movie 01");
  const other = await app.openTab(page);
  await shows(other, "Movie 01");
  await page.evaluate(() => window.signInTest.expire());
  await reads(other, "Your sign-in has expired.");
  // The second sign-in of the tab with Google's window is still running when this one is refused.
  await other.evaluate(() => void window.signInTest.hold());
  app.api.break("GET /me", { status: 401, error: "sign-in" });
  await type(other, "Test account email", NEW);
  await press(other, "Sign in");
  await page.bringToFront();
  await expect.poll(() => app.api.requests.filter((request) => request.startsWith("GET /me")).length).toBeGreaterThanOrEqual(4);
  await reads(page, "Your sign-in has expired. Sign in again to go on.");
  expect(await page.evaluate(() => localStorage.getItem("cinevenn-test-person"))).toBe(NEW);
});

it("E20: stays signed out when somebody signs out during the second sign-in", async () => {
  const page = await app.open({});
  await type(page, "Test account email", NEW);
  await press(page, "Sign in");
  await type(page, "Your name", "Ben");
  app.api.break("POST /me", { status: 401, error: "sign-in" });
  await page.evaluate(() => ((window as unknown as { release: () => void }).release = window.signInTest.hold()));
  const refused = page.waitForResponse((response) => response.request().method() === "POST" && response.url().endsWith("/me"));
  await press(page, "Join CineVenn");
  await refused;
  await press(page, "Sign out");
  await find(page, "button", "Email me a link").wait();
  await page.evaluate(() => (window as unknown as { release: () => void }).release());
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 200)));
  expect(await textOf(page, "body")).not.toMatch(/sign in (again|once more)/i);
  await find(page, "button", "Email me a link").wait();
});

it("E17: says which address is signed in where it asks for an invite or a name, and offers to sign out", async () => {
  const olive = app.api.join("Olive");
  for (const [hash, words] of [["", "Choose your name, and start swiping."], [`#/invite/${olive.invite}`, "Olive invited you"], ["#/invite/OLD", "This invite link no longer works"]] as const) {
    const page = await app.open({ hash });
    await type(page, "Test account email", NEW);
    await press(page, "Sign in");
    await reads(page, words);
    await reads(page, `Signed in as ${NEW}`);
    await reads(page, "An account belongs to the email address it was made with.");
    await press(page, "Sign out");
    await find(page, "button", "Email me a link").wait();
  }
});
