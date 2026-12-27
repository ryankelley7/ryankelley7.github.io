// Usernames and requests to be friends, on the real database. What the page makes of them is tested in
// tests/friends.test.ts.
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { type Api, call, clearEmulators, FIRESTORE, googleToken, joinAs, type Me, type Named, OWNER, type Person, PROJECT, startApi } from "../acceptance/helpers";
import { type FakeTmdb, startTmdb } from "../acceptance/tmdb";

type Known = Named & { username?: string };
interface MyFriends extends Me {
  username?: string;
  requests?: Known[];
  asked?: Known[];
}
let tmdb: FakeTmdb;
let api: Api;
let olive: Person;
let ben: Person;
const current = () => api;
const join = (name: string) => joinAs(current, `${name.toLowerCase()}@example.com`, name);

beforeAll(async () => {
  tmdb = await startTmdb();
  api = await startApi(tmdb.url, "http://127.0.0.1:5173");
});
afterAll(async () => {
  await api?.stop();
  await tmdb?.close();
});
beforeEach(async () => {
  await clearEmulators();
  olive = await joinAs(current, OWNER, "Olive");
  ben = await join("Ben");
  await olive.ok("PUT", "/me/username", { username: "olive" });
  await ben.ok("PUT", "/me/username", { username: "ben" });
});

const me = (person: Person) => person.ok<MyFriends>("GET", "/me");
const ask = (person: Person, username: string) => person.ok<Known & { relation: string }>("POST", "/requests", { username });
const accept = (person: Person, other: Person) => person.ok<Named>("POST", `/requests/${other.id}/accept`);
const drop = (person: Person, other: Person) => person.ok("DELETE", `/requests/${other.id}`);
const known = (person: Person, username: string) => ({ id: person.id, name: person.me.name, username });
const refused = (status: number, error: string) => ({ status, body: { error } });

it("R29, E28: gives a username to one person at a time", async () => {
  const cleo = await join("Cleo");
  expect(await me(cleo)).not.toHaveProperty("username");
  expect(await cleo.ok("PUT", "/me/username", { username: " @Cleo_99 " })).toEqual({ username: "cleo_99" });
  expect((await me(cleo)).username).toBe("cleo_99");
  for (const username of ["ben", "BEN", "@Ben"]) expect(await cleo.request("PUT", "/me/username", { username })).toMatchObject(refused(409, "username-taken"));
  for (const username of ["", "be", "ben kay", "bén", "a/b", "..", "a".repeat(21)]) expect(await cleo.request("PUT", "/me/username", { username })).toMatchObject(refused(400, "bad-username"));
  expect((await me(cleo)).username).toBe("cleo_99");
  // Firestore keeps names like this one for itself.
  for (const username of ["__cleo__", "____", "cleo_99"]) expect(await cleo.ok("PUT", "/me/username", { username })).toEqual({ username });
  expect(await olive.request("POST", "/requests", { username: "__nobody__" })).toMatchObject(refused(404, "not-found"));
  // Saving the same one again is no mistake.
  await cleo.ok("PUT", "/me/username", { username: "cleo_99" });
  // A new one frees the old one.
  await ben.ok("PUT", "/me/username", { username: "benny" });
  await cleo.ok("PUT", "/me/username", { username: "ben" });
  expect(await ask(olive, "ben")).toMatchObject({ id: cleo.id });
  expect(await olive.request("POST", "/requests", { username: "cleo_99" })).toMatchObject(refused(404, "not-found"));
});

it("R3, E28: joins with a username, unless it is taken", async () => {
  const token = await googleToken("cleo@example.com");
  expect(await call(api, token, "POST", "/me", { name: "Cleo", username: "Ben" })).toMatchObject(refused(409, "username-taken"));
  expect(await call(api, token, "POST", "/me", { name: "Cleo", username: "c" })).toMatchObject(refused(400, "bad-username"));
  expect((await call(api, token, "GET", "/me")).status).toBe(403);
  expect(await call(api, token, "POST", "/me", { name: "Cleo", username: "Cleo", invite: ben.me.invite })).toMatchObject({ status: 201, body: { username: "cleo", friends: [{ name: "Ben" }] } });
  // Two people who want the same one at once
  const both = await Promise.all(["dana", "eli"].map(async (name) => call(api, await googleToken(`${name}@example.com`), "POST", "/me", { name, username: "movie_fan" })));
  expect(both.map(({ status }) => status).sort()).toEqual([201, 409]);
});

it("R29: frees the username of an account that was deleted by hand", async () => {
  const url = `${FIRESTORE}/v1/projects/${PROJECT}/databases/(default)/documents/people/${ben.id}`;
  expect((await fetch(url, { method: "DELETE", headers: { authorization: "Bearer owner" } })).ok).toBe(true);
  expect(await olive.request("POST", "/requests", { username: "ben" })).toMatchObject(refused(404, "not-found"));
  await olive.ok("PUT", "/me/username", { username: "ben" });
  expect((await me(olive)).username).toBe("ben");
});

it("R29: connects two people once the one who was asked accepts", async () => {
  await ben.mark("want", 1);
  expect(await ask(olive, " @BEN")).toEqual({ ...known(ben, "ben"), relation: "asked" });
  expect(await me(olive)).toMatchObject({ friends: [], asked: [known(ben, "ben")] });
  expect(await me(olive)).not.toHaveProperty("requests");
  expect(await me(ben)).toMatchObject({ friends: [], requests: [known(olive, "olive")] });
  expect(await me(ben)).not.toHaveProperty("asked");
  // Until then neither sees anything of the other.
  for (const [one, other] of [[olive, ben], [ben, olive]] as const) expect(await one.request("GET", `/friends/${other.id}`)).toMatchObject(refused(404, "not-found"));

  // Whoever asked can't accept it themselves.
  expect(await olive.request("POST", `/requests/${ben.id}/accept`)).toMatchObject(refused(404, "not-found"));
  expect(await accept(ben, olive)).toEqual({ id: olive.id, name: "Olive" });
  for (const [one, name] of [[olive, "Ben"], [ben, "Olive"]] as const) {
    const mine = await me(one);
    expect(mine.friends.map((friend) => friend.name)).toEqual([name]);
    expect(mine).not.toHaveProperty("requests");
    expect(mine).not.toHaveProperty("asked");
  }
  expect((await olive.request("GET", `/friends/${ben.id}`)).status).toBe(200);
  // Doing it again changes nothing, and asking a friend says that they are one.
  await accept(ben, olive);
  expect(await ask(olive, "ben")).toMatchObject({ relation: "friend" });
  expect((await me(ben)).friends).toHaveLength(1);
});

it("R29: connects two people who ask each other, also after one was turned down", async () => {
  await ask(olive, "ben");
  expect(await ask(ben, "olive")).toMatchObject({ id: olive.id, relation: "friend" });
  expect((await me(olive)).friends).toEqual([{ id: ben.id, name: "Ben" }]);

  const cleo = await join("Cleo");
  await ask(cleo, "olive");
  await drop(olive, cleo);
  await cleo.ok("PUT", "/me/username", { username: "cleo" });
  expect(await ask(olive, "cleo")).toMatchObject({ relation: "friend" });
  expect((await me(cleo)).friends).toEqual([{ id: olive.id, name: "Olive" }]);

  const [dana, eli] = [await join("Dana"), await join("Eli")];
  await dana.ok("PUT", "/me/username", { username: "dana" });
  await eli.ok("PUT", "/me/username", { username: "eli" });
  await Promise.all([ask(dana, "eli"), ask(eli, "dana")]);
  expect((await me(dana)).friends).toEqual([{ id: eli.id, name: "Eli" }]);
});

it("R29: turns a request down without telling, and doesn't show it again", async () => {
  await ask(olive, "ben");
  await drop(ben, olive);
  expect(await me(ben)).not.toHaveProperty("requests");
  expect(await me(olive)).toMatchObject({ asked: [known(ben, "ben")] });
  expect(await ask(olive, "ben")).toMatchObject({ relation: "asked" });
  expect(await me(ben)).not.toHaveProperty("requests");
  expect(await ben.request("POST", `/requests/${olive.id}/accept`)).toMatchObject(refused(404, "not-found"));
  // Taking it back and asking again doesn't either, and Olive doesn't learn why.
  await drop(olive, ben);
  expect(await me(olive)).not.toHaveProperty("asked");
  expect(await ask(olive, "ben")).toMatchObject({ relation: "asked" });
  expect(await me(olive)).toMatchObject({ asked: [known(ben, "ben")] });
  expect(await me(ben)).not.toHaveProperty("requests");
  // Ben can still change their mind.
  await drop(olive, ben);
  expect(await ask(ben, "olive")).toMatchObject({ relation: "asked" });
  expect(await me(olive)).toMatchObject({ requests: [known(ben, "ben")] });
  await drop(ben, olive);
  await ask(olive, "ben");
  expect(await me(ben)).toMatchObject({ requests: [known(olive, "olive")] });
});

it("R29, E29: takes a request back", async () => {
  await ask(olive, "ben");
  await drop(olive, ben);
  expect(await me(olive)).not.toHaveProperty("asked");
  expect(await me(ben)).not.toHaveProperty("requests");
  expect(await ben.request("POST", `/requests/${olive.id}/accept`)).toMatchObject(refused(404, "not-found"));
  // There is nothing to take back or turn down any more, which is no failure.
  await drop(olive, ben);
  await drop(ben, olive);
  expect((await olive.request("DELETE", "/requests/nobody")).status).toBe(204);
});

it("R10: settles a request when they connect by link", async () => {
  await ask(olive, "ben");
  await olive.ok("POST", `/invites/${ben.me.invite}/accept`);
  for (const person of [olive, ben]) {
    const mine = await me(person);
    expect(mine.friends).toHaveLength(1);
    expect(mine).not.toHaveProperty("requests");
    expect(mine).not.toHaveProperty("asked");
  }
});

it("R29, E28: refuses a request to oneself or to nobody, and more than 50 at once", async () => {
  expect(await olive.request("POST", "/requests", { username: "olive" })).toMatchObject(refused(409, "own-username"));
  for (const username of ["nobody", "", "a/b", "../people"]) expect(await olive.request("POST", "/requests", { username })).toMatchObject(refused(404, "not-found"));
  expect(await olive.request("POST", "/requests", {})).toMatchObject(refused(404, "not-found"));
  expect((await call(api, await googleToken("stranger@example.com"), "POST", "/requests", { username: "ben" })).status).toBe(403);

  // As if there were 50 already
  const url = `${FIRESTORE}/v1/projects/${PROJECT}/databases/(default)/documents/people/${olive.id}?updateMask.fieldPaths=sent`;
  const sent = Array.from({ length: 50 }, (_, index) => ({ stringValue: `someone${index}` }));
  expect((await fetch(url, { method: "PATCH", headers: { authorization: "Bearer owner" }, body: JSON.stringify({ fields: { sent: { arrayValue: { values: sent } } } }) })).ok).toBe(true);
  expect(await olive.request("POST", "/requests", { username: "ben" })).toMatchObject(refused(409, "too-many-requests"));
  expect(await me(ben)).not.toHaveProperty("requests");
});

it("R27, R29: asks somebody from the same party without their username", async () => {
  const cleo = await join("Cleo");
  expect(await olive.request("POST", "/requests", { id: cleo.id })).toMatchObject(refused(404, "not-found"));
  const { invite, id } = await ben.ok<{ invite: string; id: string }>("POST", "/parties");
  for (const person of [olive, cleo]) await person.ok("POST", `/invites/${invite}/accept`);
  expect(await olive.ok("POST", "/requests", { id: cleo.id })).toEqual({ id: cleo.id, name: "Cleo", relation: "asked" });
  expect(await me(cleo)).toMatchObject({ requests: [known(olive, "olive")] });
  await ben.ok("DELETE", `/parties/${id}`);
  expect(await olive.request("POST", "/requests", { id: ben.id })).toMatchObject(refused(404, "not-found"));
  // The request outlives the party.
  await accept(cleo, olive);
  expect((await me(olive)).friends).toEqual([{ id: cleo.id, name: "Cleo" }]);
});
