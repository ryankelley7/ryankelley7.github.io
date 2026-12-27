// Signing in with a link by email, as Firebase really does it. The emulator sends nothing, and lists its
// links instead. tests/signin.test.ts covers what the page says around that.
import type { Server } from "node:http";
import type { Browser, BrowserContext, Page } from "puppeteer-core";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { type Api, AUTH, call, clearEmulators, freePort, googleToken, joinAs, type Me, OWNER, type Person, PROJECT, startApi, unverifiedToken } from "../acceptance/helpers";
import { type FakeTmdb, startTmdb } from "../acceptance/tmdb";
import { buildPage, find, go, launchChrome, press, reads, serve, shows, textOf, type } from "../browser";

const FIELD = "Or get a sign-in link by email";
let tmdb: FakeTmdb;
let api: Api;
let server: Server;
let origin: string;
let browser: Browser;
let files: Map<string, Buffer>;
const current = () => api;

beforeAll(async () => {
  const port = await freePort();
  [{ server, origin }, tmdb] = await Promise.all([serve(() => files), startTmdb()]);
  const define = { "import.meta.env.VITE_API_URL": JSON.stringify(`http://127.0.0.1:${port}`), "import.meta.env.VITE_AUTH_EMULATOR_URL": JSON.stringify(AUTH) };
  [files, browser, api] = await Promise.all([buildPage({ mode: "emulators", define }), launchChrome(), startApi(tmdb.url, origin, port)]);
});
afterAll(async () => {
  await browser?.close();
  await api?.stop();
  await tmdb?.close();
  server?.close();
});
beforeEach(clearEmulators);
afterEach(async () => {
  for (const context of browser.browserContexts()) if (context !== browser.defaultBrowserContext()) await context.close();
});

const newBrowser = () => browser.createBrowserContext();
async function openIn(context: BrowserContext, address: string): Promise<Page> {
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  await page.goto(address.startsWith("#") || !address ? `${origin}/cinevenn/${address}` : address);
  return page;
}
/** Asks for a link on this page, and returns the one that the email would hold. */
async function askFor(page: Page, email: string): Promise<string> {
  await type(page, FIELD, email);
  await press(page, "Email me a link");
  await reads(page, `We sent a sign-in link to ${email}`);
  const { oobCodes } = (await (await fetch(`${AUTH}/emulator/v1/projects/${PROJECT}/oobCodes`)).json()) as { oobCodes: { email: string; oobLink: string; requestType: string }[] };
  const mine = oobCodes.filter((code) => code.email === email && code.requestType === "EMAIL_SIGNIN").at(-1);
  if (!mine) throw new Error(`There is no link for ${email}.`);
  return mine.oobLink;
}
async function finishAs(page: Page, email: string) {
  await type(page, "Email address", email);
  await press(page, "Finish signing in");
}
const signedInAs = (page: Page, email: string) => reads(page, `Signed in as ${email}`);
const joinOwner = () => joinAs(current, OWNER, "Olive");
const invited = (person: Person) => `#/invite/${person.me.invite}`;
const address = (page: Page) => page.evaluate(() => location.href);
const kept = (page: Page) => page.evaluate(() => Object.keys(localStorage).sort());

it("R21, R3: signs in at once in the browser that asked, and the tab that asked goes on too", async () => {
  const phone = await newBrowser();
  const asked = await openIn(phone, "");
  const link = await askFor(asked, OWNER);
  expect(await kept(asked)).toEqual(["cinevenn-email"]);
  const opened = await openIn(phone, link);
  // There is no name to start from.
  expect(await find(opened, "textbox", "Your name").map((field) => (field as HTMLInputElement).value).wait()).toBe("");
  await signedInAs(opened, OWNER);
  expect(await address(opened)).toBe(`${origin}/cinevenn/`);
  await asked.bringToFront();
  await signedInAs(asked, OWNER);
  expect(await kept(asked)).toEqual(["cinevenn-signed-in"]);
  await type(asked, "Your name", "Olive");
  await press(asked, "Join CineVenn");
  await reads(asked, "Which genres do you like?");
  await press(asked, "Skip");
  await shows(asked, "Movie 01");
});

it("R21, E5, E14: asks for the address in another browser, and keeps the invite", async () => {
  const olive = await joinOwner();
  const link = await askFor(await openIn(await newBrowser(), invited(olive)), "ben@example.com");
  expect(decodeURIComponent(link)).toContain(`/cinevenn/?invite=${olive.me.invite}`);
  const page = await openIn(await newBrowser(), link);
  await finishAs(page, "someone@example.com");
  await reads(page, "This link wasn't sent to someone@example.com.", '[role="alert"]');
  // It survives the phone throwing the page away while the person looks the address up.
  await page.reload();
  await finishAs(page, "ben@example.com");
  await reads(page, "Olive invited you");
  expect(await address(page)).toBe(`${origin}/cinevenn/${invited(olive)}`);
  await type(page, "Your name", "Ben");
  await press(page, "Join CineVenn");
  await reads(page, "Which genres do you like?");
  await go(page, "Friends");
  await reads(page, "Olive");
});

it("R21, E13: signs in only once, and offers a new link that still has the invite", async () => {
  const olive = await joinOwner();
  const phone = await newBrowser();
  const link = await askFor(await openIn(phone, invited(olive)), "ben@example.com");
  await reads(await openIn(phone, link), "Olive invited you");

  const other = await openIn(await newBrowser(), link);
  await finishAs(other, "ben@example.com");
  await reads(other, "This sign-in link no longer works", '[role="alert"]');
  expect(await address(other)).toBe(`${origin}/cinevenn/${invited(olive)}`);
  await reads(other, "A friend invited you.");
  await finishAs(await openIn(await newBrowser(), await askFor(other, "ben@example.com")), "ben@example.com");

  // One that was cut short is refused as well.
  const third = await openIn(await newBrowser(), "");
  const short = (await askFor(third, "cleo@example.com")).replace(/(oobCode=.{10})[^&]*/, "$1");
  await third.goto(short);
  await reads(third, "This sign-in link no longer works", '[role="alert"]');
});

it.each(["Google", "a link"])("R21: gives the same account with Google and a link, starting with %s", async (first) => {
  const withGoogle = async () => {
    const page = await openIn(await newBrowser(), "#/friends");
    await type(page, "Test account email", OWNER);
    await press(page, "Sign in");
    return page;
  };
  const withLink = async () => {
    const page = await openIn(await newBrowser(), "#/friends");
    await page.goto(await askFor(page, OWNER));
    return page;
  };
  const [one, two] = first === "Google" ? [withGoogle, withLink] : [withLink, withGoogle];
  const page = await one();
  // The owner gets in without an invite either way.
  await type(page, "Your name", "Olive");
  await press(page, "Join CineVenn");
  await find(page, "link", "Friends").wait();
  const again = await two();
  await go(again, "Friends");
  await reads(again, "Your friends see you as Olive.");
});

it("E15: leaves someone who is signed in as they are, and asks about the invite", async () => {
  const olive = await joinOwner();
  const ben = await joinAs(current, "ben@example.com", "Ben", olive);
  const cleo = await joinAs(current, "cleo@example.com", "Cleo", ben);
  const phone = await newBrowser();
  const link = await askFor(await openIn(phone, invited(cleo)), "someone@example.com");
  const page = await openIn(phone, "#/friends");
  await type(page, "Test account email", OWNER);
  await press(page, "Sign in");
  await signedInAs(page, OWNER);
  await page.goto(link);
  await reads(page, "Connect with Cleo?");
  expect(await address(page)).toBe(`${origin}/cinevenn/${invited(cleo)}`);
  await go(page, "Friends");
  await signedInAs(page, OWNER);
});

it("E9: goes on in the tab where the sign-in expired, also when the account's sign-ins were ended", async () => {
  await joinOwner();
  const phone = await newBrowser();
  const page = await openIn(phone, "#/friends");
  await type(page, "Test account email", OWNER);
  await press(page, "Sign in");
  await signedInAs(page, OWNER);
  await go(page, "My movies");
  await type(page, "Find a movie by its title", "movie 2", "searchbox");
  await reads(page, "Movie 20");
  // The API refuses this sign-in, while Firebase still takes it for a good one.
  await page.setRequestInterception(true);
  let refusing = true;
  page.on("request", (request) => {
    if (!refusing || request.method() !== "GET" || !request.url().startsWith(api.url)) return void request.continue();
    void request.respond({ status: 401, headers: { "access-control-allow-origin": origin }, contentType: "application/json", body: '{"error":"sign-in"}' });
  });
  await type(page, "Find a movie by its title", "movie 21", "searchbox");
  await reads(page, "Sign in again");
  refusing = false;
  const opened = await openIn(phone, await askFor(page, OWNER));
  await reads(opened, "Which genres do you like?");
  await page.bringToFront();
  await reads(page, "Movie 21");
  expect(await textOf(page)).not.toContain("Sign in again");
});

// Anyone can make an account with a password for any address, by asking Firebase itself.
it("R2, E20: lets nobody in with an address that isn't verified, not even with an invite", async () => {
  const olive = await joinOwner();
  const claimed = await unverifiedToken("ben@example.com");
  const refused = { status: 403, body: { error: "invite-needed" } };
  for (const [method, path, body] of [
    ["GET", `/invites/${olive.me.invite}`],
    ["POST", "/me", { name: "Ben", invite: olive.me.invite }],
    ["GET", "/me"],
  ] as const) {
    expect(await call(api, claimed, method, path, body)).toMatchObject(refused);
  }
  // The address's owner gets the same Firebase account. What the other person still has opens nothing.
  const ben = await joinAs(current, "ben@example.com", "Ben", olive);
  expect(ben.me.friends.map(({ name }) => name)).toEqual(["Olive"]);
  for (const path of ["/me", "/marks", `/friends/${olive.id}`]) expect(await call(api, claimed, "GET", path)).toMatchObject(refused);
});

it("E20, R3: drops the Google account and the name that someone else gave the account, before its owner joins", async () => {
  const olive = await joinOwner();
  // What signing in with that Google account leads to.
  const others = async () => JSON.parse(Buffer.from((await googleToken("mallory@example.com")).split(".")[1] ?? "", "base64url").toString()) as { email: string };
  const idToken = await unverifiedToken("ben@example.com");
  const google = JSON.stringify({ sub: "mallory@example.com", email: "mallory@example.com", email_verified: true });
  const changes = {
    signInWithIdp: { idToken, postBody: new URLSearchParams({ id_token: google, providerId: "google.com" }).toString(), requestUri: "http://localhost" },
    update: { idToken, displayName: "Somebody's joke" },
  };
  for (const [method, body] of Object.entries(changes)) {
    const answer = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:${method}?key=demo`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    expect(answer.status).toBe(200);
  }
  expect((await others()).email).toBe("ben@example.com");

  const phone = await newBrowser();
  const page = await openIn(phone, await askFor(await openIn(phone, invited(olive)), "ben@example.com"));
  await reads(page, "Olive invited you");
  await expect.poll(async () => (await others()).email).toBe("mallory@example.com");
  expect(await find(page, "textbox", "Your name").map((field) => (field as HTMLInputElement).value).wait()).toBe("");
  await type(page, "Your name", "Ben");
  await press(page, "Join CineVenn");
  await reads(page, "Which genres do you like?");
  expect(await call<Me>(api, await googleToken("mallory@example.com"), "GET", "/me")).toMatchObject({ status: 403, body: { error: "invite-needed" } });
});
