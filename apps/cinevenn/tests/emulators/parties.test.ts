// Parties, on the real database. What the page makes of them is tested in tests/parties.test.ts.
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { type Api, call, clearEmulators, FIRESTORE, googleToken, ids, joinAs, type Matches, type Me, type Named, OWNER, type Person, PROJECT, startApi } from "../acceptance/helpers";
import { type FakeTmdb, startTmdb } from "../acceptance/tmdb";

interface Party {
  id: string;
  host: Named;
  others: Named[];
  ends: string;
  invite?: string;
}
let tmdb: FakeTmdb;
let api: Api;
let olive: Person;
let ben: Person;
let cleo: Person;
const current = () => api;
const join = (name: string, inviter?: Person) => joinAs(current, `${name.toLowerCase()}@example.com`, name, inviter);

beforeAll(async () => {
  tmdb = await startTmdb();
  api = await startApi(tmdb.url, "http://127.0.0.1:5173");
});
afterAll(async () => {
  await api?.stop();
  await tmdb?.close();
});
// Olive is a friend of Ben, and Cleo is nobody's friend.
beforeEach(async () => {
  await clearEmulators();
  olive = await joinAs(current, OWNER, "Olive");
  ben = await join("Ben", olive);
  cleo = await join("Cleo");
});

const DAY = 24 * 60 * 60 * 1000;
const start = (host: Person) => host.ok<Party>("POST", "/parties");
const parties = async (person: Person) => (await person.ok<{ parties: Party[] }>("GET", "/parties")).parties;
const look = (person: Person, { id }: Party) => person.ok<Party & Matches>("GET", `/parties/${id}`);
const news = (person: Person, { id }: Party) => person.ok<{ others: Named[]; matches: number[] }>("GET", `/parties/${id}/news`);
const enter = (person: Person, { invite }: Party) => person.ok<Named & { party?: string }>("POST", `/invites/${invite}/accept`);
const end = (person: Person, { id }: Party) => person.ok("DELETE", `/parties/${id}`);
const friendsOf = async (person: Person) => (await person.ok<Me>("GET", "/me")).friends.map(({ name }) => name);
const names = ({ others }: { others: Named[] }) => others.map(({ name }) => name);
const gone = { status: 404, body: { error: "not-found" } };

async function party(host: Person, ...others: Person[]): Promise<Party> {
  const started = await start(host);
  for (const other of others) await enter(other, started);
  return started;
}

/** Changes a document behind the API's back, the way only the emulator allows. */
async function inDatabase(method: "PATCH" | "DELETE", path: string, body?: object): Promise<void> {
  const url = `${FIRESTORE}/v1/projects/${PROJECT}/databases/(default)/documents/${path}`;
  const response = await fetch(url, { method, headers: { authorization: "Bearer owner" }, body: body && JSON.stringify(body) });
  if (!response.ok) throw new Error(await response.text());
}
const startedAt = ({ id }: Party, time: number) =>
  inDatabase("PATCH", `parties/${id}?updateMask.fieldPaths=started&currentDocument.exists=true`, { fields: { started: { timestampValue: new Date(time).toISOString() } } });

it("R27: is joined by its link, by anyone who has signed in, and makes nobody friends", async () => {
  await olive.ok("PUT", "/me/username", { username: "olive_1" });
  const mine = await start(olive);
  expect(mine).toEqual({ id: expect.any(String), host: { id: olive.id, name: "Olive", username: "olive_1" }, others: [], ends: expect.any(String), invite: expect.stringMatching(/^[\w-]{16,}$/) });
  const left = Date.parse(mine.ends) - Date.now();
  expect(left).toBeGreaterThan(DAY - 60_000);
  expect(left).toBeLessThanOrEqual(DAY);

  // A friend isn't in it before they open the link.
  expect(await parties(ben)).toEqual([]);
  expect(await ben.ok("GET", `/invites/${mine.invite}`)).toEqual({ id: olive.id, name: "Olive", relation: "friend", party: { id: mine.id, joined: false } });
  expect(await enter(ben, mine)).toEqual({ id: olive.id, name: "Olive", party: mine.id });
  expect(await cleo.ok("GET", `/invites/${mine.invite}`)).toMatchObject({ relation: "none", party: { joined: false } });
  await enter(cleo, mine);
  expect(await cleo.ok("GET", `/invites/${mine.invite}`)).toMatchObject({ relation: "none", party: { joined: true } });

  // Someone new joins CineVenn with it.
  const token = await googleToken("dana@example.com");
  expect((await call(api, token, "GET", `/invites/${mine.invite}`)).status).toBe(200);
  expect(await call(api, token, "POST", "/me", { name: "Dana", invite: mine.invite })).toMatchObject({ status: 201, body: { name: "Dana", friends: [] } });

  expect(names(await look(olive, mine))).toEqual(["Ben", "Cleo", "Dana"]);
  // Only whoever started it gets the link.
  expect(await parties(ben)).toEqual([{ id: mine.id, host: mine.host, others: [{ id: cleo.id, name: "Cleo" }, { id: expect.any(String), name: "Dana" }, mine.host], ends: mine.ends }]);
  expect(await friendsOf(olive)).toEqual(["Ben"]);
  expect(await friendsOf(cleo)).toEqual([]);
  expect(await cleo.request("GET", `/friends/${olive.id}`)).toMatchObject(gone);

  // Opening it again changes nothing, also not for whoever started it.
  await enter(cleo, mine);
  expect(await enter(olive, mine)).toMatchObject({ party: mine.id });
  expect(names(await look(olive, mine))).toEqual(["Ben", "Cleo", "Dana"]);
  // A person's own link leads to no party.
  expect(await cleo.ok("GET", `/invites/${ben.me.invite}`)).toEqual({ id: ben.id, name: "Ben", relation: "none" });
});

it("R27: opens the party that nobody has joined yet instead of starting another", async () => {
  const first = await olive.request<Party>("POST", "/parties");
  await startedAt(first.body, Date.now() - DAY / 2);
  const again = await olive.request<Party>("POST", "/parties");
  expect([first.status, again.status, again.body.id, again.body.invite]).toEqual([201, 200, first.body.id, first.body.invite]);
  // It has its whole day again.
  expect(Date.parse(again.body.ends) - Date.now()).toBeGreaterThan(DAY - 60_000);
  await enter(ben, first.body);
  const second = await start(olive);
  expect(second.id).not.toBe(first.body.id);
  expect((await parties(olive)).map(({ id }) => id)).toEqual([second.id, first.body.id]);
  // Once somebody was in it, it stays the same party also when they leave.
  await end(ben, first.body);
  expect((await start(olive)).id).toBe(second.id);
  await end(olive, second);
  const twice = await Promise.all([start(olive), start(olive)]);
  expect(twice[0].id).toBe(twice[1].id);
});

it("R27, R13, R14: shows what everyone in it wants, from what they had marked before", async () => {
  await olive.mark("want", 1, 2, 3, 4);
  await ben.mark("want", 1, 2, 3);
  await cleo.mark("want", 1, 5);
  await cleo.mark("no", 3);
  const mine = await start(olive);
  // What one person wants alone is no match.
  expect(await look(olive, mine)).toMatchObject({ others: [], matches: [], almost: [] });
  expect(await news(olive, mine)).toEqual({ others: [], matches: [] });
  await enter(ben, mine);
  expect(ids((await look(olive, mine)).matches)).toEqual([3, 2, 1]);
  await enter(cleo, mine);
  const { matches, almost } = await look(ben, mine);
  expect(ids(matches)).toEqual([1]);
  // Movie 3 is missing without a word, because Cleo turned it down.
  expect(almost.map(({ movie, wantedBy }) => [movie.id, wantedBy.map(({ name }) => name).sort()])).toEqual([[2, ["Ben", "Olive"]], [5, ["Cleo"]], [4, ["Olive"]]]);
});

it("R30: tells everyone in it of a new match", async () => {
  const mine = await party(olive, ben, cleo);
  await olive.mark("want", 1, 2);
  await ben.mark("want", 1, 2);
  expect(await news(cleo, mine)).toEqual({ others: [{ id: ben.id, name: "Ben" }, { id: olive.id, name: "Olive" }], matches: [] });
  await cleo.mark("want", 2);
  for (const person of [olive, ben, cleo]) expect((await news(person, mine)).matches).toEqual([2]);
  await ben.mark("no", 2);
  // It says nothing about who turned it down.
  expect(await news(cleo, mine)).toEqual({ others: [{ id: ben.id, name: "Ben" }, { id: olive.id, name: "Olive" }], matches: [] });
});

it("R28: deals what the others want first, and nothing that one of them has seen or turned down", async () => {
  const mine = await start(olive);
  await ben.mark("want", 40, 41);
  await cleo.mark("want", 42);
  await ben.mark("seen", 1);
  await ben.mark("no", 2);
  await ben.ok("PUT", "/marks/3", { mark: "disliked" });
  const deal = () => olive.ok<{ movies: { id: number }[] }>("GET", `/deck?party=${mine.id}`);
  // Nobody has joined, so it is as if they weren't there.
  expect(ids((await deal()).movies as never).slice(0, 3)).toEqual([1, 2, 3]);
  await enter(ben, mine);
  const deck = await deal();
  const dealt = deck.movies.map(({ id }) => id);
  expect(dealt.slice(0, 2)).toEqual([41, 40]);
  expect(dealt).toHaveLength(20);
  for (const id of [1, 2, 3]) expect(dealt).not.toContain(id);
  expect(JSON.stringify(deck)).not.toContain("because");
  // Olive's own deck still has them all, with what the friend wants first.
  expect((await olive.deck()).slice(0, 5).map(({ id }) => id)).toEqual([41, 40, 1, 2, 3]);
  // A mark made there is an ordinary one.
  await olive.mark("want", 41);
  expect((await news(ben, mine)).matches).toEqual([41]);
  expect(ids((await olive.marks()).want)).toEqual([41]);
});

it("R27: ends or is left without touching a friendship or a mark", async () => {
  await olive.mark("want", 1);
  await ben.mark("want", 1);
  await ben.ok("PUT", "/marks/2", { mark: "liked" });
  const mine = await party(olive, ben, cleo);
  const all = () => Promise.all([olive, ben].flatMap((person) => [person.ok("GET", "/me"), person.ok("GET", "/marks")]));
  const before = await all();
  await end(cleo, mine);
  expect(names(await look(olive, mine))).toEqual(["Ben"]);
  expect(await cleo.request("GET", `/parties/${mine.id}`)).toMatchObject(gone);
  // The link still lets them back in.
  await enter(cleo, mine);
  await end(olive, mine);
  for (const person of [olive, ben, cleo]) {
    expect(await parties(person)).toEqual([]);
    for (const path of [`/parties/${mine.id}`, `/parties/${mine.id}/news`, `/deck?party=${mine.id}`]) expect(await person.request("GET", path)).toMatchObject(gone);
    // Nothing is left to do, which is no failure.
    expect((await person.request("DELETE", `/parties/${mine.id}`)).status).toBe(204);
  }
  expect(await ben.request("GET", `/invites/${mine.invite}`)).toMatchObject({ status: 404, body: { error: "invite-invalid" } });
  expect(await all()).toEqual(before);
});

it("R27: ends by itself after 24 hours", async () => {
  const mine = await party(olive, ben);
  await startedAt(mine, Date.now() - DAY + 60_000);
  expect(names(await look(ben, mine))).toEqual(["Olive"]);
  await startedAt(mine, Date.now() - DAY);
  for (const person of [olive, ben]) {
    for (const path of [`/parties/${mine.id}`, `/parties/${mine.id}/news`, `/deck?party=${mine.id}`]) expect(await person.request("GET", path)).toMatchObject(gone);
  }
  expect(await cleo.request("GET", `/invites/${mine.invite}`)).toMatchObject({ status: 404, body: { error: "invite-invalid" } });
  expect(await cleo.request("POST", `/invites/${mine.invite}/accept`)).toMatchObject({ status: 404 });
  expect(await parties(ben)).toEqual([]);
  // Then nothing of it is left. The time can't be changed any more, because the document is gone.
  await expect(startedAt(mine, Date.now())).rejects.toThrow("NOT_FOUND");
  expect((await start(olive)).id).not.toBe(mine.id);
});

it("R12: parts two people who are no longer friends in their parties too", async () => {
  const hers = await party(olive, ben, cleo);
  const his = await party(ben, olive);
  const theirs = await party(cleo, olive, ben);
  await ben.ok("DELETE", `/friends/${olive.id}`);
  // Whoever started a party stays in it. In somebody else's, the person who removed the other leaves.
  expect(names(await look(olive, hers))).toEqual(["Cleo"]);
  expect(await ben.request("GET", `/parties/${hers.id}`)).toMatchObject(gone);
  expect(names(await look(ben, his))).toEqual([]);
  expect(names(await look(cleo, theirs))).toEqual(["Olive"]);
  expect(await parties(ben)).toHaveLength(1);
  // The link that Ben still has no longer leads there, and Olive has a new one.
  expect(await ben.request("POST", `/invites/${hers.invite}/accept`)).toMatchObject({ status: 404, body: { error: "invite-invalid" } });
  const { invite } = await look(olive, hers);
  expect(invite).not.toBe(hers.invite);
  expect((await cleo.request("GET", `/invites/${invite}`)).status).toBe(200);
});

it("E8: tells nobody who isn't in it that it is there", async () => {
  const mine = await party(olive, ben);
  for (const id of [mine.id, "not-a-party", "nothing"]) {
    for (const path of [`/parties/${id}`, `/parties/${id}/news`, `/deck?party=${id}`]) expect(await cleo.request("GET", path)).toMatchObject(gone);
    expect((await cleo.request("DELETE", `/parties/${id}`)).status).toBe(204);
  }
  expect(names(await look(olive, mine))).toEqual(["Ben"]);
  expect((await call(api, await googleToken("stranger@example.com"), "GET", "/parties")).status).toBe(403);
});

it("R27, E21: holds ten people, and one person starts ten at most", async () => {
  const mine = await start(olive);
  for (let count = 1; count < 10; count += 1) {
    const token = await googleToken(`guest${count}@example.com`);
    expect((await call(api, token, "POST", "/me", { name: `Guest ${count}`, invite: mine.invite })).status).toBe(201);
  }
  expect((await look(olive, mine)).others).toHaveLength(9);
  const token = await googleToken("late@example.com");
  expect(await call(api, token, "POST", "/me", { name: "Late", username: "late", invite: mine.invite })).toMatchObject({ status: 409, body: { error: "party-full" } });
  // Nothing of that was saved, and the username is still free.
  expect((await call(api, token, "GET", "/me")).status).toBe(403);
  await cleo.ok("PUT", "/me/username", { username: "late" });
  expect(await cleo.request("POST", `/invites/${mine.invite}/accept`)).toMatchObject({ status: 409, body: { error: "party-full" } });

  for (let count = 1; count < 10; count += 1) await party(olive, ben);
  expect(await olive.request("POST", "/parties")).toMatchObject({ status: 409, body: { error: "too-many-parties" } });
  // Those that others started don't count.
  await party(ben, olive);
  expect(await parties(olive)).toHaveLength(11);
});

it("R27: goes on without someone whose account was deleted, and is gone with whoever started it", async () => {
  const mine = await party(olive, ben, cleo);
  const remove = async ({ id }: Person) => {
    for (const kind of ["people", "marks"]) await inDatabase("DELETE", `${kind}/${id}`);
  };
  await remove(cleo);
  expect(names(await look(olive, mine))).toEqual(["Ben"]);
  await remove(olive);
  expect(await parties(ben)).toEqual([]);
  for (const path of [`/parties/${mine.id}`, `/parties/${mine.id}/news`, `/deck?party=${mine.id}`]) expect(await ben.request("GET", path)).toMatchObject(gone);
  expect(await ben.request("GET", `/invites/${mine.invite}`)).toMatchObject({ status: 404 });
});
