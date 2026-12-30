// Signing in with a link by email, as Firebase really does it. The emulator sends nothing, and lists its
// links instead. tests/signin.test.ts covers what the page says around that.
import type { Server } from "node:http";
import type { Browser, BrowserContext, HTTPRequest, Page } from "puppeteer-core";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { type Api, AUTH, call, clearEmulators, FIRESTORE, freePort, googleToken, joinAs, type Me, OWNER, type Person, PROJECT, startApi, unverifiedToken } from "../acceptance/helpers";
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

/** What Firebase itself answers, to this person or to the project's owner. */
async function firebase<T = object>(method: string, body: object, owner = false): Promise<T> {
  const headers = { "content-type": "application/json", ...(owner ? { authorization: "Bearer owner" } : {}) };
  const answer = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:${method}?key=demo`, { method: "POST", headers, body: JSON.stringify(body) });
  if (!answer.ok) throw new Error(`accounts:${method} answered ${answer.status}: ${await answer.text()}`);
  return (await answer.json()) as T;
}
const claimsOf = (token: string) => JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString()) as { sub: string; email: string };
/** Makes this account an hour old. */
const setMade = (localId: string) => firebase("update", { localId, createdAt: String(Date.now() - 3_600_000) }, true);
const MALLORY = "mallory@example.com";
/** What the page says when a link by email led to an account from before. */
const CLEARED = "Somebody signed in with this address before and didn't join.";
/** Links the Google account of MALLORY to this person's account. */
async function linkMallory(idToken: string): Promise<void> {
  const google = JSON.stringify({ sub: MALLORY, email: MALLORY, email_verified: true });
  await firebase("signInWithIdp", { idToken, postBody: new URLSearchParams({ id_token: google, providerId: "google.com" }).toString(), requestUri: "http://localhost" });
  expect(claimsOf(await googleToken(MALLORY)).sub).toBe(claimsOf(idToken).sub);
}
/** Makes an account for this address an hour ago, with a name and the Google account of MALLORY. */
async function accountFromBefore(email: string): Promise<void> {
  const idToken = await unverifiedToken(email);
  await linkMallory(idToken);
  await firebase("update", { idToken, displayName: "Somebody's joke" });
  await setMade(claimsOf(idToken).sub);
}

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
  // The address's owner starts with an account of their own. What the other person still has opens nothing.
  await setMade(claimsOf(claimed).sub);
  expect(await call(api, await googleToken("ben@example.com"), "GET", "/me")).toMatchObject({ status: 401, body: { error: "sign-in" } });
  const ben = await joinAs(current, "ben@example.com", "Ben", olive);
  expect(ben.me.friends.map(({ name }) => name)).toEqual(["Olive"]);
  for (const path of ["/me", "/marks", `/friends/${olive.id}`]) expect(await call(api, claimed, "GET", path)).toMatchObject({ status: 401, body: { error: "sign-in" } });
});

it("E20, R3: asks someone new to sign in again when their sign-in didn't make their account, and starts afresh with their invite", async () => {
  const olive = await joinOwner();
  await accountFromBefore("ben@example.com");
  const phone = await newBrowser();
  const page = await openIn(phone, await askFor(await openIn(phone, invited(olive)), "ben@example.com"));
  await reads(page, CLEARED);
  const again = await openIn(phone, await askFor(page, "ben@example.com"));
  await reads(again, "Olive invited you");
  expect(await find(again, "textbox", "Your name").map((field) => (field as HTMLInputElement).value).wait()).toBe("");
  await type(again, "Your name", "Ben");
  await press(again, "Join CineVenn");
  await reads(again, "Which genres do you like?");
  expect(claimsOf(await googleToken(MALLORY)).email).toBe(MALLORY);
  expect(await call(api, await googleToken(MALLORY), "GET", "/me")).toMatchObject({ status: 403, body: { error: "invite-needed" } });
});

it("E20, R3: goes on by itself after Google when the sign-in didn't make the account, with the invite", async () => {
  const olive = await joinOwner();
  const { sub } = claimsOf(await unverifiedToken("ben@example.com"));
  await setMade(sub);
  const page = await openIn(await newBrowser(), invited(olive));
  // Everything that the page ever says.
  await page.evaluate(() => {
    const said = ((window as unknown as { said: string[] }).said = [] as string[]);
    new MutationObserver(() => said.push(document.body.innerText)).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
  });
  await type(page, "Test account email", "ben@example.com");
  await press(page, "Sign in");
  await reads(page, "Olive invited you");
  await signedInAs(page, "ben@example.com");
  await type(page, "Your name", "Ben");
  await press(page, "Join CineVenn");
  await reads(page, "Which genres do you like?");
  const said = await page.evaluate(() => (window as unknown as { said: string[] }).said.join("\n").toLowerCase());
  expect(said).toContain("olive invited you");
  expect(said).not.toMatch(/sign in (again|once more)/);
  const ben = await call<Me>(api, await googleToken("ben@example.com"), "GET", "/me");
  expect(ben).toMatchObject({ status: 200, body: { name: "Ben", friends: [{ name: "Olive" }] } });
  expect(ben.body.id).not.toBe(sub);
});

it("E20: gives the reason too when the account that the second sign-in made is refused later", async () => {
  await setMade(claimsOf(await unverifiedToken("ben@example.com")).sub);
  const page = await openIn(await newBrowser(), "");
  await type(page, "Test account email", "ben@example.com");
  await press(page, "Sign in");
  await type(page, "Your name", "Ben");
  // As when they have signed in on another phone since.
  await setMade(claimsOf(await googleToken("ben@example.com")).sub);
  await press(page, "Join CineVenn");
  await reads(page, CLEARED);
});

it("E20: goes on by itself after Google too when another tab was refused first", async () => {
  const { sub } = claimsOf(await unverifiedToken("ben@example.com"));
  await setMade(sub);
  const phone = await newBrowser();
  const other = await openIn(phone, "");
  await find(other, "button", "Email me a link").wait();
  const page = await openIn(phone, "");
  // Keeps back the first request of the tab that signs in, until the other one has been refused.
  let first: HTTPRequest | undefined;
  await page.setRequestInterception(true);
  page.on("request", (request) => {
    if (!first && request.method() === "GET" && new URL(request.url()).pathname === "/api/me") first = request;
    else void request.continue();
  });
  await type(page, "Test account email", "ben@example.com");
  await press(page, "Sign in");
  await expect.poll(() => textOf(other, "body"), { timeout: 10_000 }).toMatch(/sign in again/i);
  expect(first).toBeDefined();
  await first?.continue();
  for (const tab of [page, other]) {
    await tab.bringToFront();
    await reads(tab, "Choose your name, and start swiping.");
    await signedInAs(tab, "ben@example.com");
  }
  expect(claimsOf(await googleToken("ben@example.com")).sub).not.toBe(sub);
});

it.each([
  ["GET", "/me"],
  ["POST", "/me"],
])("E20: removes an account from before at %s %s", async (method, path) => {
  const olive = await joinOwner();
  await accountFromBefore("ben@example.com");
  const link = new URL(await askFor(await openIn(await newBrowser(), ""), "ben@example.com"));
  const { idToken } = await firebase<{ idToken: string }>("signInWithEmailLink", { email: "ben@example.com", oobCode: link.searchParams.get("oobCode") });
  const other = await googleToken(MALLORY);
  expect(claimsOf(other).sub).toBe(claimsOf(idToken).sub);
  const body = method === "POST" ? { name: "Ben", invite: olive.me.invite } : undefined;
  // The second one still holds a token of an account that is gone.
  for (const token of [other, idToken]) expect(await call(api, token, method, path, body)).toMatchObject({ status: 401, body: { error: "sign-in" } });
  expect(claimsOf(await googleToken(MALLORY)).email).toBe(MALLORY);
  const ben = await joinAs(current, "ben@example.com", "Ben", olive);
  expect(ben.id).not.toBe(claimsOf(idToken).sub);
  // Someone who has joined keeps their account, however old it is by then.
  await setMade(ben.id);
  expect(await call<Me>(api, await googleToken("ben@example.com"), "GET", "/me")).toMatchObject({ status: 200, body: { id: ben.id } });
});

it("E20: takes the page's word that an account isn't new, however new it seems, but only from someone new", async () => {
  const token = await googleToken("ben@example.com");
  expect(await call(api, token, "GET", "/me")).toMatchObject({ status: 403, body: { error: "invite-needed" } });
  expect(await call(api, token, "GET", "/me?account=old")).toMatchObject({ status: 401, body: { error: "sign-in" } });
  const ben = await joinAs(current, "ben@example.com", "Ben");
  expect(ben.id).not.toBe(claimsOf(token).sub);
  expect(await ben.request<Me>("GET", "/me?account=old")).toMatchObject({ status: 200, body: { id: ben.id } });
  expect(await ben.request<Me>("GET", "/me")).toMatchObject({ status: 200, body: { id: ben.id } });

  // The page says so when a link leads to an account that was there. By its times alone this one is new.
  await googleToken("cleo@example.com");
  const phone = await newBrowser();
  const link = await askFor(await openIn(phone, ""), "cleo@example.com");
  const { sub } = claimsOf(await googleToken("cleo@example.com"));
  await firebase("update", { localId: sub, createdAt: String(Date.now() + 60_000) }, true);
  await reads(await openIn(phone, link), CLEARED);
  expect(claimsOf(await googleToken("cleo@example.com")).sub).not.toBe(sub);
});

it("E20: drops a Google account of another address when a link signs somebody in", async () => {
  const ben = await joinAs(current, "ben@example.com", "Ben");
  // Google's own provider holds one account at a time.
  await firebase("update", { idToken: ben.token, deleteProvider: ["google.com"] });
  await linkMallory(ben.token);
  const phone = await newBrowser();
  const page = await openIn(phone, await askFor(await openIn(phone, "#/friends"), "ben@example.com"));
  await go(page, "Friends");
  await reads(page, "Your friends see you as Ben.");
  await expect.poll(async () => claimsOf(await googleToken(MALLORY)).email).toBe(MALLORY);
});

/** Gives this person's account another address. */
const moveTo = (email: string, person: Person) => firebase("signUp", { idToken: person.token, email, password: "made-up-password" });

it("E17, E20: keeps a person with the address they joined with, and starts afresh for another one", async () => {
  const cleo = await joinAs(current, "cleo@example.com", "Cleo");
  const mallory = await joinAs(current, MALLORY, "Mallory", cleo);
  await moveTo("ben@example.com", mallory);
  const phone = await newBrowser();
  const page = await openIn(phone, await askFor(await openIn(phone, invited(cleo)), "ben@example.com"));
  await reads(page, CLEARED);
  const again = await openIn(phone, await askFor(page, "ben@example.com"));
  await reads(again, "Cleo invited you");
  await type(again, "Your name", "Ben");
  await press(again, "Join CineVenn");
  await reads(again, "Which genres do you like?");
  const ben = await call<Me>(api, await googleToken("ben@example.com"), "GET", "/me");
  expect(ben).toMatchObject({ status: 200, body: { name: "Ben", friends: [{ name: "Cleo" }] } });
  expect(ben.body.id).not.toBe(mallory.id);
  expect(await call(api, await googleToken(MALLORY), "GET", "/me")).toMatchObject({ status: 403, body: { error: "invite-needed" } });
});

it("E17: keeps an older account with its address too", async () => {
  const mallory = await joinAs(current, MALLORY, "Mallory");
  const url = `${FIRESTORE}/v1/projects/${PROJECT}/databases/(default)/documents/people/${mallory.id}`;
  const headers = { authorization: "Bearer owner" };
  const saved = async () => ((await (await fetch(url, { headers })).json()) as { fields: { address?: { stringValue: string } } }).fields.address?.stringValue;
  const joinedWith = await saved();
  // It isn't the address itself.
  expect(joinedWith).toMatch(/^[0-9a-f]{64}$/);
  expect((await fetch(`${url}?updateMask.fieldPaths=address`, { method: "PATCH", headers, body: "{}" })).ok).toBe(true);
  expect(await saved()).toBeUndefined();
  // The page asks for several things at once.
  const answers = await Promise.all(["/me", "/marks", "/parties", "/genres"].map((path) => mallory.request("GET", path)));
  expect(answers.map(({ status }) => status)).toEqual([200, 200, 200, 200]);
  expect(await saved()).toBe(joinedWith);

  await moveTo("ben@example.com", mallory);
  const token = await googleToken("ben@example.com");
  expect(claimsOf(token).sub).toBe(mallory.id);
  expect(await call(api, token, "GET", "/marks")).toMatchObject({ status: 401, body: { error: "sign-in" } });
  expect((await joinAs(current, "ben@example.com", "Ben")).id).not.toBe(mallory.id);
  expect(await saved()).toBe(joinedWith);
});
