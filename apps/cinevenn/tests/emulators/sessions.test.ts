// Matching sessions, on the real database. What the page makes of them is tested in tests/sessions.test.ts.
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { type Api, call, clearEmulators, FIRESTORE, googleToken, ids, joinAs, type Matches, type Me, type Movie, type Named, OWNER, type Person, PROJECT, startApi } from "../acceptance/helpers";
import { type FakeTmdb, startTmdb } from "../acceptance/tmdb";

interface Session {
  id: string;
  host: Named;
  others: (Named & { joined: boolean })[];
  missing: number;
  joined: boolean;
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
// Olive is a friend of Ben and of Cleo, who aren't friends of each other.
beforeEach(async () => {
  await clearEmulators();
  olive = await joinAs(current, OWNER, "Olive");
  ben = await join("Ben", olive);
  cleo = await join("Cleo", olive);
});

const start = (host: Person, ...others: Person[]) => host.ok<Session>("POST", "/sessions", { with: others.map(({ id }) => id) });
const sessions = async (person: Person) => (await person.ok<{ sessions: Session[] }>("GET", "/sessions")).sessions;
const look = (person: Person, { id }: Session) => person.ok<Session & Partial<Matches>>("GET", `/sessions/${id}`);
const enter = (person: Person, { id }: Session) => person.ok<Session>("POST", `/sessions/${id}/join`);
const end = (person: Person, { id }: Session) => person.ok("DELETE", `/sessions/${id}`);
const friendsOf = async (person: Person) => (await person.ok<Me>("GET", "/me")).friends.map(({ name }) => name);
const names = ({ others }: Session) => others.map(({ name, joined }) => [name, joined]);
const gone = { status: 404, body: { error: "not-found" } };

it("R27: starts with friends, who find it and join or turn it down", async () => {
  const mine = await start(olive, ben, cleo);
  expect(mine).toEqual({ id: expect.any(String), host: { id: olive.id, name: "Olive" }, others: [{ id: ben.id, name: "Ben", joined: false }, { id: cleo.id, name: "Cleo", joined: false }], missing: 0, joined: true, invite: expect.stringMatching(/^[\w-]{16,}$/) });

  // Ben hears of it, but not of Cleo, who isn't a friend and hasn't agreed to it yet. Only Olive gets the link.
  expect(await sessions(ben)).toEqual([{ id: mine.id, host: { id: olive.id, name: "Olive" }, others: [{ id: olive.id, name: "Olive", joined: true }], missing: 1, joined: false }]);
  expect(await look(ben, mine)).not.toHaveProperty("matches");
  expect(await ben.request("GET", `/deck?session=${mine.id}`)).toMatchObject(gone);

  expect(await enter(ben, mine)).toMatchObject({ joined: true, missing: 1 });
  expect(names(await look(olive, mine))).toEqual([["Ben", true], ["Cleo", false]]);
  await enter(cleo, mine);
  expect(names(await look(ben, mine))).toEqual([["Cleo", true], ["Olive", true]]);
  // Sharing a session makes no friends.
  expect(await friendsOf(ben)).toEqual(["Olive"]);
  expect(await ben.request("GET", `/friends/${cleo.id}`)).toMatchObject(gone);

  const second = await start(olive, ben);
  await end(ben, second);
  expect(await sessions(ben)).toHaveLength(1);
  expect(names(await look(olive, second))).toEqual([]);
});

it("R27: opens the session that is there when it is started with the same people again", async () => {
  const first = await olive.request<Session>("POST", "/sessions", { with: [ben.id, cleo.id] });
  const again = await olive.request<Session>("POST", "/sessions", { with: [cleo.id, ben.id, cleo.id] });
  expect([first.status, again.status, again.body.id]).toEqual([201, 200, first.body.id]);
  const other = await start(olive, ben);
  expect(other.id).not.toBe(first.body.id);
  expect((await sessions(olive)).map(({ id }) => id)).toEqual([other.id, first.body.id]);
  // Ben's own is another one, also with the same people in it.
  expect((await start(ben, olive)).id).not.toBe(other.id);
  await end(olive, other);
  const twice = await Promise.all([start(olive, ben), start(olive, ben)]);
  expect(twice[0].id).toBe(twice[1].id);
});

it("R27, R13, R14: shows what the whole group wants, also those who aren't friends", async () => {
  await olive.mark("want", 1, 2, 3, 4);
  await ben.mark("want", 1, 2, 3);
  await cleo.mark("want", 1, 5);
  await cleo.mark("no", 3);
  const group = await start(olive, ben, cleo);
  await enter(ben, group);
  // Cleo hasn't joined. Olive is a friend and sees what they want anyway, and for Ben they don't count yet.
  expect(ids((await look(olive, group)).matches ?? [])).toEqual([1]);
  expect(ids((await look(ben, group)).matches ?? [])).toEqual([3, 2, 1]);
  await enter(cleo, group);
  const { matches = [], almost = [] } = await look(ben, group);
  expect(ids(matches)).toEqual([1]);
  // Movie 3 is missing without a word, because Cleo turned it down.
  expect(almost.map(({ movie, wantedBy }) => [movie.id, wantedBy.map(({ name }) => name).sort()])).toEqual([[2, ["Ben", "Olive"]], [5, ["Cleo"]], [4, ["Olive"]]]);
});

it("R28: deals what the others want first, and nothing that one of them has seen or turned down", async () => {
  const group = await start(olive, ben);
  await enter(ben, group);
  await ben.mark("want", 40, 41);
  await cleo.mark("want", 42);
  await ben.mark("seen", 1);
  await ben.mark("no", 2);
  await ben.ok("PUT", "/marks/3", { mark: "disliked" });
  const deck = await olive.ok<{ movies: { id: number }[] }>("GET", `/deck?session=${group.id}`);
  const dealt = deck.movies.map(({ id }) => id);
  expect(dealt.slice(0, 2)).toEqual([41, 40]);
  expect(dealt).toHaveLength(20);
  for (const id of [1, 2, 3]) expect(dealt).not.toContain(id);
  expect(JSON.stringify(deck)).not.toContain("because");
  // Olive's own deck has them all, with what both friends want first.
  expect((await olive.deck()).slice(0, 5).map(({ id }) => id)).toEqual([42, 41, 40, 1, 2]);
  // A mark made there is an ordinary one.
  await olive.mark("want", 41);
  expect(ids((await look(ben, group)).matches ?? [])).toEqual([41]);
  expect(ids((await olive.marks()).want)).toEqual([41]);
});

it("R28: takes nothing but what they want from someone who hasn't joined yet", async () => {
  await ben.mark("want", 40);
  await ben.mark("no", 1);
  await ben.mark("seen", 2);
  const group = await start(olive, ben);
  const deck = async () => ids((await olive.ok<{ movies: Movie[] }>("GET", `/deck?session=${group.id}`)).movies);
  expect((await deck()).slice(0, 3)).toEqual([40, 1, 2]);
  await enter(ben, group);
  expect((await deck()).slice(0, 3)).toEqual([40, 3, 4]);
});

it("R27: lets someone in by the session's link, who becomes a friend of whoever started it", async () => {
  const group = await start(olive, ben);
  await enter(ben, group);
  const token = await googleToken("dana@example.com");
  expect(await call(api, token, "GET", `/invites/${group.invite}`)).toMatchObject({ status: 200, body: { id: olive.id, name: "Olive", relation: "none", session: { id: group.id, joined: false } } });
  expect((await call(api, token, "POST", "/me", { name: "Dana", invite: group.invite })).status).toBe(201);
  expect(await friendsOf(olive)).toEqual(["Ben", "Cleo", "Dana"]);
  expect(await friendsOf(ben)).toEqual(["Olive"]);
  expect(names(await look(ben, group))).toEqual([["Dana", true], ["Olive", true]]);

  // Someone who has an account, and a friend who was never asked.
  const eli = await join("Eli");
  expect(await eli.ok("POST", `/invites/${group.invite}/accept`)).toEqual({ id: olive.id, name: "Olive", session: group.id });
  expect(await friendsOf(eli)).toEqual(["Olive"]);
  await cleo.ok("POST", `/invites/${group.invite}/accept`);
  expect(await cleo.ok("GET", `/invites/${group.invite}`)).toMatchObject({ relation: "friend", session: { id: group.id, joined: true } });
  expect(names(await look(olive, group))).toEqual([["Ben", true], ["Cleo", true], ["Dana", true], ["Eli", true]]);
  expect(await olive.request("POST", `/invites/${group.invite}/accept`)).toMatchObject({ status: 409, body: { error: "own-invite" } });

  // A person's own link leads to no session.
  expect(await cleo.ok("GET", `/invites/${ben.me.invite}`)).toEqual({ id: ben.id, name: "Ben", relation: "none" });
  await end(olive, group);
  expect(await ben.request("GET", `/invites/${group.invite}`)).toMatchObject({ status: 404, body: { error: "invite-invalid" } });
});

it("R27: ends or is left without touching a friendship or a mark", async () => {
  await olive.mark("want", 1);
  await ben.mark("want", 1);
  await ben.ok("PUT", "/marks/2", { mark: "liked" });
  const group = await start(olive, ben, cleo);
  for (const person of [ben, cleo]) await enter(person, group);
  const before = await Promise.all([ben.ok("GET", "/me"), ben.ok("GET", "/marks"), olive.ok("GET", "/me"), olive.ok("GET", "/marks")]);
  await end(cleo, group);
  expect(names(await look(olive, group))).toEqual([["Ben", true]]);
  expect(await cleo.request("GET", `/sessions/${group.id}`)).toMatchObject(gone);
  await end(olive, group);
  for (const person of [olive, ben, cleo]) {
    expect(await sessions(person)).toEqual([]);
    expect(await person.request("GET", `/sessions/${group.id}`)).toMatchObject(gone);
    expect(await person.request("GET", `/deck?session=${group.id}`)).toMatchObject(gone);
    // Nothing is left to do, which is no failure.
    expect((await person.request("DELETE", `/sessions/${group.id}`)).status).toBe(204);
  }
  expect(await Promise.all([ben.ok("GET", "/me"), ben.ok("GET", "/marks"), olive.ok("GET", "/me"), olive.ok("GET", "/marks")])).toEqual(before);
});

it("R12: parts two people who are no longer friends in their sessions too", async () => {
  const hers = await start(olive, ben, cleo);
  await enter(ben, hers);
  const his = await start(ben, olive);
  await enter(olive, his);
  await ben.ok("DELETE", `/friends/${olive.id}`);
  // Whoever started a session stays in it.
  expect(names(await look(olive, hers))).toEqual([["Cleo", false]]);
  expect(await ben.request("GET", `/sessions/${hers.id}`)).toMatchObject(gone);
  expect(names(await look(ben, his))).toEqual([]);
  expect(await olive.request("GET", `/sessions/${his.id}`)).toMatchObject(gone);

  // In one that somebody else started, the person who removed the other leaves.
  const dana = await join("Dana", cleo);
  await olive.ok("POST", `/invites/${dana.me.invite}/accept`);
  const theirs = await start(cleo, olive, dana);
  for (const person of [olive, dana]) await enter(person, theirs);
  await olive.ok("DELETE", `/friends/${dana.id}`);
  expect(names(await look(cleo, theirs))).toEqual([["Dana", true]]);
  expect(await sessions(olive)).toHaveLength(1);
});

it("E8: takes only friends, and tells nobody else that a session is there", async () => {
  const group = await start(olive, ben);
  expect(await ben.request("POST", "/sessions", { with: [olive.id, cleo.id] })).toMatchObject(gone);
  expect(await ben.request("POST", "/sessions", { with: ["nobody"] })).toMatchObject(gone);
  // Without a list it isn't clear who should be in it.
  expect(await ben.request("POST", "/sessions", {})).toMatchObject({ status: 400, body: { error: "bad-request" } });
  expect(await sessions(ben)).toHaveLength(1);
  for (const [method, path] of [["GET", ""], ["POST", "/join"]] as const) {
    expect(await cleo.request(method, `/sessions/${group.id}${path}`)).toMatchObject(gone);
    expect(await cleo.request(method, `/sessions/not-a-session${path}`)).toMatchObject(gone);
  }
  expect((await cleo.request("DELETE", `/sessions/${group.id}`)).status).toBe(204);
  expect(names(await look(olive, group))).toEqual([["Ben", false]]);
  expect((await call(api, await googleToken("stranger@example.com"), "GET", "/sessions")).status).toBe(403);
});

it("R27, E26: holds ten people, and one person starts ten at most", async () => {
  const alone = await start(olive);
  expect(await look(olive, alone)).toMatchObject({ others: [], missing: 0, matches: [], almost: [] });
  expect(await sessions(olive)).toHaveLength(1);
  for (let count = 1; count < 10; count += 1) {
    const token = await googleToken(`guest${count}@example.com`);
    expect((await call(api, token, "POST", "/me", { name: `Guest ${count}`, invite: alone.invite })).status).toBe(201);
  }
  expect((await look(olive, alone)).others).toHaveLength(9);
  const token = await googleToken("late@example.com");
  expect(await call(api, token, "POST", "/me", { name: "Late", invite: alone.invite })).toMatchObject({ status: 409, body: { error: "session-full" } });
  // Nothing of that was saved.
  expect((await call(api, token, "GET", "/me")).status).toBe(403);
  expect(await ben.request("POST", `/invites/${alone.invite}/accept`)).toMatchObject({ status: 409, body: { error: "session-full" } });

  const others = (await olive.ok<Me>("GET", "/me")).friends.map(({ id }) => id);
  expect(await olive.request("POST", "/sessions", { with: others })).toMatchObject({ status: 409, body: { error: "session-full" } });
  for (let count = 1; count < 10; count += 1) await olive.ok("POST", "/sessions", { with: [others[count]] });
  expect(await olive.request("POST", "/sessions", { with: [others[10]] })).toMatchObject({ status: 409, body: { error: "too-many-sessions" } });
  // Those that others started don't count.
  await start(ben, olive);
  expect(await sessions(olive)).toHaveLength(11);
});

it("R27: goes on without someone whose account was deleted, and is gone with whoever started it", async () => {
  const group = await start(olive, ben, cleo);
  for (const person of [ben, cleo]) await enter(person, group);
  const remove = async ({ id }: Person) => {
    for (const kind of ["people", "marks"]) {
      const response = await fetch(`${FIRESTORE}/v1/projects/${PROJECT}/databases/(default)/documents/${kind}/${id}`, { method: "DELETE", headers: { authorization: "Bearer owner" } });
      if (!response.ok) throw new Error(await response.text());
    }
  };
  await remove(cleo);
  expect(await look(olive, group)).toMatchObject({ others: [{ name: "Ben" }], missing: 0 });
  await remove(olive);
  expect(await sessions(ben)).toEqual([]);
  expect(await ben.request("GET", `/sessions/${group.id}`)).toMatchObject(gone);
  expect(await ben.request("GET", `/deck?session=${group.id}`)).toMatchObject(gone);
  expect(await ben.request("GET", `/invites/${group.invite}`)).toMatchObject({ status: 404 });
});
