// What SPEC.md asks of the API, checked from the outside. The names start with the cases they check.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Api, call, clearEmulators, FIRESTORE, forged, googleToken, ids, joinAs, type Me, type Movie, OWNER, type Person, PROJECT, startApi, unverifiedToken } from "./helpers";
import { ACTION, COLON, COMEDY, DUST_1984, DUST_2021, type FakeTmdb, HTML_TITLE, MOVIE_COUNT, OBSCURE, startTmdb, TWIN_1990, TWIN_2005, WATCH_LINK } from "./tmdb";

const ORIGIN = "http://127.0.0.1:5173";
let tmdb: FakeTmdb;
let api: Api;
let owner: Person;
const current = () => api;
const join = (name: string, inviter: Person) => joinAs(current, `${name.toLowerCase()}@example.com`, name, inviter);

async function restart() {
  await api.stop();
  api = await startApi(tmdb.url, ORIGIN);
}

beforeAll(async () => {
  tmdb = await startTmdb();
});
afterAll(() => tmdb.close());
beforeEach(async () => {
  tmdb.down = false;
  await clearEmulators();
  api = await startApi(tmdb.url, ORIGIN);
  owner = await joinAs(current, OWNER, "Olive");
});
afterEach(() => api.stop());

describe("getting in", () => {
  it("R1: answers nobody without a valid token", async () => {
    const past = Math.floor(Date.now() / 1000) - 7200;
    const bad = [
      null,
      "nonsense",
      forged(owner.token, { aud: "another-project", iss: "https://securetoken.google.com/another-project" }),
      forged(owner.token, { iat: past, auth_time: past, exp: past + 3600 }),
    ];
    for (const token of bad) {
      for (const [method, path] of [["GET", "/me"], ["POST", "/me"], ["GET", "/marks"], ["GET", "/deck"], ["GET", `/invites/${owner.me.invite}`]] as const) {
        const { status, body } = await call(api, token, method, path, method === "POST" ? { name: "Nobody" } : undefined);
        expect([path, status, body.error]).toEqual([path, 401, "sign-in"]);
      }
    }
  });

  it("R2: lets anyone join without an invite, and nobody do more than that before", async () => {
    expect(owner.me).toEqual({ id: expect.any(String), name: "Olive", invite: expect.stringMatching(/^[\w-]{16,}$/), friends: [] });
    const token = await googleToken("stranger@example.com");
    for (const [method, path, sent] of [["GET", "/me"], ["GET", "/marks"], ["GET", "/deck"], ["GET", "/search?q=movie"], ["GET", "/genres"], ["PUT", "/marks/1", { mark: "want" }]] as const) {
      const { status, body } = await call(api, token, method, path, sent);
      expect([method, path, status, body.error]).toEqual([method, path, 403, "invite-needed"]);
    }
    const wrong = await call(api, token, "POST", "/me", { name: "Stranger", invite: "wrong-code-wrong-code" });
    expect([wrong.status, wrong.body.error]).toEqual([404, "invite-invalid"]);
    expect((await call(api, token, "GET", "/me")).status).toBe(403);
    const joined = await call(api, token, "POST", "/me", { name: "Stranger" });
    expect([joined.status, joined.body]).toEqual([201, { id: expect.any(String), name: "Stranger", invite: expect.stringMatching(/^[\w-]{16,}$/), friends: [] }]);
    expect(await call(api, token, "GET", "/me")).toMatchObject({ status: 200, body: joined.body });
    expect((await call(api, owner.token, "GET", "/me")).body).toMatchObject({ friends: [] });
  });

  it("R2: does not take an unverified email address for the owner's", async () => {
    await clearEmulators();
    await restart();
    const token = await unverifiedToken(OWNER);
    const { status, body } = await call(api, token, "POST", "/me", { name: "Impostor" });
    expect([status, body.error]).toEqual([403, "invite-needed"]);
  });

  it("R3: takes a name of 1 to 30 characters, without the spaces around it", async () => {
    const token = await googleToken("ben@example.com");
    const invite = owner.me.invite;
    for (const name of ["", "   ", "x".repeat(31)]) {
      const { status, body } = await call(api, token, "POST", "/me", { name, invite });
      expect([name, status, body.error]).toEqual([name, 400, "bad-name"]);
    }
    // 30 characters, though more than 30 bytes.
    const joined = await call<Me>(api, token, "POST", "/me", { name: `  ${"é".repeat(30)} `, invite });
    expect([joined.status, joined.body.name]).toEqual([201, "é".repeat(30)]);
    const again = await call(api, token, "POST", "/me", { name: "Ben", invite });
    expect([again.status, again.body.error]).toEqual([409, "already-joined"]);
  });

  it("answers a page from an allowed address only", async () => {
    const ask = (origin: string) =>
      fetch(`${api.url}/api/marks/1`, {
        method: "OPTIONS",
        headers: { origin, "access-control-request-method": "PUT", "access-control-request-headers": "authorization,content-type" },
      });
    const allowed = await ask(ORIGIN);
    expect(allowed.ok).toBe(true);
    expect(allowed.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    expect(allowed.headers.get("access-control-allow-methods")).toMatch(/PUT/);
    expect(allowed.headers.get("access-control-allow-headers")?.toLowerCase()).toMatch(/authorization/);
    expect((await ask("https://elsewhere.example")).headers.get("access-control-allow-origin")).toBeNull();
    // A page has to be able to read an error too.
    const refused = await fetch(`${api.url}/api/me`, { headers: { origin: ORIGIN } });
    expect([refused.status, refused.headers.get("access-control-allow-origin")]).toEqual([401, ORIGIN]);
  });

  it("keeps browsers out of the database", async () => {
    for (const collection of ["users", "people", "marks", "movies", "invites", "friends"]) {
      const url = `${FIRESTORE}/v1/projects/${PROJECT}/databases/(default)/documents/${collection}`;
      const headers = { authorization: `Bearer ${owner.token}`, "content-type": "application/json" };
      expect((await fetch(`${url}/${owner.id}`, { headers })).status).toBe(403);
      expect((await fetch(`${url}/${owner.id}`, { method: "PATCH", headers, body: '{"fields":{}}' })).status).toBe(403);
    }
  });
});

describe("marking movies", () => {
  it("R4: keeps one mark per movie, which can change and be removed", async () => {
    await owner.mark("want", 1);
    await owner.mark("seen", 1);
    let marks = await owner.marks();
    expect([ids(marks.want), ids(marks.seen), ids(marks.no)]).toEqual([[], [1], []]);
    for (let time = 0; time < 2; time += 1) expect((await owner.request("DELETE", "/marks/1")).status).toBe(204);
    marks = await owner.marks();
    expect([ids(marks.want), ids(marks.seen), ids(marks.no)]).toEqual([[], [], []]);
  });

  it("R4: refuses a mark or a movie it does not know", async () => {
    for (const sent of [{ mark: "maybe" }, {}, { mark: null }]) {
      const { status, body } = await owner.request("PUT", "/marks/1", sent);
      expect([status, body.error]).toEqual([400, "bad-mark"]);
    }
    const unknown = await owner.request("PUT", "/marks/123456", { mark: "want" });
    expect([unknown.status, unknown.body.error]).toEqual([404, "not-found"]);
    const marks = await owner.marks();
    expect([...marks.want, ...marks.seen, ...marks.no]).toEqual([]);
  });

  it("R5: gives every movie its details", async () => {
    await owner.mark("want", 1, OBSCURE);
    const { want } = await owner.marks();
    expect(want).toEqual([
      { id: OBSCURE, title: HTML_TITLE, year: null, poster: null, genres: ["Drama"], overview: "", rating: 0 },
      { id: 1, title: "Movie 01", year: 1981, poster: expect.stringMatching(/^https:\/\/image\.tmdb\.org\/t\/p\/\w+\/poster-1\.jpg$/), genres: ["Comedy"], overview: "What happens in movie 1.", rating: 4.1 },
    ]);
    expect((await owner.deck()).find(({ id }) => id === 3)).toMatchObject({ title: "Movie 03", year: 1983, genres: ["Comedy"] });
  });

  it("R7: deals unmarked movies, those a friend wants first and then the popular ones", async () => {
    const ben = await join("Ben", owner);
    expect(ids(await owner.deck())).toEqual(Array.from({ length: 20 }, (_, index) => index + 1));
    await owner.mark("no", 1);
    await owner.mark("seen", 2);
    await owner.mark("want", 3, 40);
    await ben.mark("want", 40, 44, OBSCURE);
    await ben.mark("seen", 43);
    const deck = ids(await owner.deck());
    expect(deck.slice(0, 2).sort()).toEqual([44, OBSCURE]);
    expect(deck.slice(2, 5)).toEqual([4, 5, 6]);
    expect(new Set(deck).size).toBe(deck.length);
  });

  it("R7, E7: keeps to a genre, passes over skipped movies and runs out", async () => {
    const ben = await join("Ben", owner);
    await ben.mark("want", 44, 45);
    const { genres } = await owner.ok<{ genres: { id: number; name: string }[] }>("GET", "/genres");
    expect(genres).toContainEqual({ id: ACTION, name: "Action" });
    const comedies = await owner.deck(`?genre=${COMEDY}`);
    expect(ids(comedies).slice(0, 3)).toEqual([45, 1, 3]);
    expect(comedies.every((movie) => movie.genres.includes("Comedy"))).toBe(true);
    expect(ids(await owner.deck(`?genre=${ACTION}&skip=44,2,4`)).slice(0, 2)).toEqual([6, 8]);

    // Going on until the deck is empty has to reach every movie once.
    const dealt: number[] = [];
    for (let round = 0; round < 10; round += 1) {
      const next = ids(await owner.deck(dealt.length ? `?skip=${dealt.join(",")}` : ""));
      if (!next.length) break;
      dealt.push(...next);
    }
    expect([...dealt].sort((a, b) => a - b)).toEqual(Array.from({ length: MOVIE_COUNT }, (_, index) => index + 1));
    expect(await owner.deck(`?skip=${dealt.join(",")}`)).toEqual([]);
  });

  it("R8: lists the newest mark first", async () => {
    await owner.mark("want", 5, 7, 6);
    await owner.mark("seen", 5);
    await owner.mark("want", 5);
    expect(ids((await owner.marks()).want)).toEqual([5, 6, 7]);
  });

  it("R8: finds any movie by its title, with the person's own mark", async () => {
    await owner.mark("seen", 12);
    type Found = { movies: (Movie & { mark: string | null })[] };
    expect((await owner.ok<Found>("GET", "/search?q=movie%2012")).movies).toMatchObject([{ id: 12, mark: "seen" }]);
    expect((await owner.ok<Found>("GET", "/search?q=sons")).movies).toMatchObject([{ id: OBSCURE, title: HTML_TITLE, mark: null }]);
    expect((await owner.ok<Found>("GET", "/search?q=no%20such%20movie")).movies).toEqual([]);
  });

  it("keeps everything when the server restarts", async () => {
    const ben = await join("Ben", owner);
    await owner.mark("want", 1);
    await restart();
    expect(ids((await owner.marks()).want)).toEqual([1]);
    expect(await owner.ok<Me>("GET", "/me")).toEqual({ ...owner.me, friends: [{ id: ben.id, name: "Ben" }] });
  });

  it("E10: keeps every mark made at the same time", async () => {
    const wanted = Array.from({ length: 8 }, (_, index) => index + 1);
    await Promise.all(wanted.map((id) => owner.mark("want", id)));
    expect(ids((await owner.marks()).want).sort((a, b) => a - b)).toEqual(wanted);
  });

  it("E2: keeps lists and matches working while TMDB is down", async () => {
    const ben = await join("Ben", owner);
    await owner.mark("want", 1);
    await ben.mark("want", 1);
    // A fresh server remembers only what was saved.
    tmdb.down = true;
    await restart();
    for (const path of ["/search?q=movie", "/deck", "/genres"]) {
      const { status, body } = await owner.request("GET", path);
      expect([path, status, body.error]).toEqual([path, 503, "movie-data"]);
    }
    expect((await owner.marks()).want).toMatchObject([{ id: 1, title: "Movie 01" }]);
    expect((await owner.matches(ben)).matches).toMatchObject([{ id: 1, title: "Movie 01" }]);
    expect((await owner.request("DELETE", "/marks/1")).status).toBe(204);
  });
});

describe("importing from Netflix", () => {
  type Looked = { titles: { movies: (Movie & { mark: string | null; opinion?: string; since?: string; votes: number })[]; sure: boolean }[] };
  type Imported = { added: number[]; full: number[] };
  const TODAY = new Date().toISOString().slice(0, 10);
  const look = async (...titles: [title: string, date: string][]) => (await owner.ok<Looked>("POST", "/import/titles", { titles: titles.map(([title, date]) => ({ title, date })) })).titles;
  const take = async (...movies: [id: number, date: string][]) => {
    const { added, full } = await owner.ok<Imported>("POST", "/import", { movies: movies.map(([id, date]) => ({ id, date })) });
    expect(full).toEqual([]);
    return added.sort((a, b) => a - b);
  };
  const lists = async () => {
    const { want, seen, no } = await owner.marks();
    return [ids(want), ids(seen), ids(no)];
  };

  it("R32: finds the movie that a title means", async () => {
    const found = await look(["Movie 05", "2020-03-02"], ["mOVIE 06", "2020-03-02"], ["Night Train: Homecoming", "2020-03-02"], ["Dust", "2022-03-02"], ["Dust", "1999-03-02"]);
    expect(found.map(({ movies, sure }) => [movies[0]?.id, sure])).toEqual([[5, true], [6, true], [COLON, true], [DUST_2021, true], [DUST_1984, true]]);
    expect(found[0]?.movies[0]).toMatchObject({ title: "Movie 05", year: 1985, genres: ["Comedy"], mark: null, votes: 100 });
  });

  it("R32: isn't sure when several movies fit, or only a similar name does", async () => {
    const [twins, similar] = await look(["Twin Lakes", "2022-03-02"], ["Night Train", "2022-03-02"]);
    expect([ids(twins?.movies ?? []), twins?.sure]).toEqual([[TWIN_2005, TWIN_1990], false]);
    expect([ids(similar?.movies ?? []), similar?.sure]).toEqual([[COLON], false]);
  });

  it("R32: finds nothing for an episode, or for a movie that wasn't out yet", async () => {
    // Movie 41 came out in 2021.
    expect(await look(["Some Show: Pilot", "2020-03-02"], ["Movie 41", "2020-03-02"])).toEqual([
      { movies: [], sure: false },
      { movies: [], sure: false },
    ]);
  });

  it("R33: says which mark a movie has, and whether it was on the Want list before", async () => {
    await owner.mark("want", 1);
    await owner.ok("PUT", "/marks/2", { mark: "liked" });
    const found = await look(["Movie 01", TODAY], ["Movie 01", "2020-03-02"], ["Movie 02", TODAY]);
    expect(found.map(({ movies: [movie] }) => [movie?.mark, movie?.opinion, typeof movie?.since])).toEqual([["want", undefined, "string"], ["want", undefined, "undefined"], ["seen", "liked", "undefined"]]);
    expect(Math.abs(Date.now() - Date.parse(found[0]?.movies[0]?.since ?? ""))).toBeLessThan(60_000);
  });

  it("R31: refuses titles it can't use, and says when TMDB is down", async () => {
    const one = { title: "Movie 01", date: "2020-03-02" };
    for (const titles of [undefined, [], Array.from({ length: 21 }, () => one), [{ ...one, title: " " }], [{ ...one, title: "x".repeat(201) }], [{ ...one, date: "3/2/20" }], [{ ...one, date: "2020-02-31" }]]) {
      const { status, body } = await owner.request("POST", "/import/titles", { titles });
      expect([status, body.error]).toEqual([400, "bad-titles"]);
    }
    // The most that fits in one request.
    expect(await look(...Array.from({ length: 20 }, (_, index): [string, string] => [`${index} `.padEnd(200, "x"), "2020-03-02"]))).toHaveLength(20);
    tmdb.down = true;
    const { status, body } = await owner.request("POST", "/import/titles", { titles: [one] });
    expect([status, body.error]).toEqual([503, "movie-data"]);
  });

  it("R34, R33: marks movies as seen on the day they were watched, and leaves other marks alone", async () => {
    const ben = await join("Ben", owner);
    await owner.mark("want", 1, 2);
    await owner.mark("no", 3);
    expect(await take([1, "2020-01-01"], [2, TODAY], [3, "2020-01-01"], [4, "2019-05-05"], [5, "2021-05-05"], [123456, "2020-01-01"])).toEqual([2, 4, 5]);
    // The last day comes first.
    expect(await lists()).toEqual([[1], [2, 5, 4], [3]]);
    expect(ids((await ben.ok<{ seen: Movie[] }>("GET", `/friends/${owner.id}`)).seen)).toEqual([2, 5, 4]);
    expect(ids(await owner.deck()).filter((id) => id <= 5)).toEqual([]);

    // One more movie from a newer file.
    expect(await take([6, "2020-05-05"])).toEqual([6]);
    expect(await lists()).toEqual([[1], [2, 5, 6, 4], [3]]);
  });

  it("R34: takes a whole step of an import, and keeps it while TMDB is down", async () => {
    const all = Array.from({ length: MOVIE_COUNT }, (_, index) => index + 1);
    expect(await take(...all.map((id): [number, string] => [id, `2022-01-${String((id % 28) + 1).padStart(2, "0")}`]))).toEqual(all);
    tmdb.down = true;
    await restart();
    const { seen } = await owner.marks();
    expect([seen.length, seen.filter(({ title }) => !title)]).toEqual([MOVIE_COUNT, []]);
  });

  it("E35: answers the same when it is tried again", async () => {
    await owner.mark("want", 2);
    const again = () => take([2, TODAY], [4, "2019-05-05"]);
    expect(await again()).toEqual([2, 4]);
    // An opinion doesn't change on which day the movie was watched.
    await owner.ok("PUT", "/marks/4", { mark: "liked" });
    expect(await again()).toEqual([2, 4]);
    expect(await lists()).toEqual([[], [2, 4], []]);
    expect((await owner.marks()).seen[1]).toMatchObject({ id: 4, opinion: "liked" });
  });

  it("R34, E39: takes an import back, but not what was marked in another way since", async () => {
    await owner.mark("want", 2, 1);
    const since = (await look(["Movie 02", TODAY]))[0]?.movies[0]?.since;
    await take([2, TODAY], [4, "2019-05-05"], [5, "2021-05-05"], [6, "2020-05-05"]);
    await owner.ok("PUT", "/marks/4", { mark: "liked" });
    await owner.mark("no", 5);
    expect((await owner.request("POST", "/import/undo", { movies: [{ id: 2, since }, { id: 4 }, { id: 5 }, { id: 6 }] })).status).toBe(204);
    // Movie 02 is back in its old place, behind the one that was marked after it.
    expect(await lists()).toEqual([[1, 2], [], [5]]);
  });

  it("R34: refuses an import it can't use, and marks nothing then", async () => {
    const one = { id: 1, date: "2020-01-01" };
    for (const movies of [undefined, [], Array.from({ length: 101 }, () => one), [one, { id: 0, date: "2020-01-01" }], [one, { id: 2, date: "1/1/20" }]]) {
      const { status, body } = await owner.request("POST", "/import", { movies });
      expect([status, body.error]).toEqual([400, "bad-movies"]);
    }
    expect(await lists()).toEqual([[], [], []]);
  });
});

describe("friends", () => {
  it("R9, E4: replaces an invite link without losing friends", async () => {
    const ben = await join("Ben", owner);
    const old = owner.me.invite;
    const { invite } = await owner.ok<{ invite: string }>("POST", "/me/invite");
    expect(invite).not.toBe(old);
    const { friends, invite: shown } = await owner.ok<Me>("GET", "/me");
    expect([friends, shown]).toEqual([[{ id: ben.id, name: "Ben" }], invite]);

    const token = await googleToken("cleo@example.com");
    for (const [method, path, sent] of [["GET", `/invites/${old}`], ["POST", "/me", { name: "Cleo", invite: old }]] as const) {
      const { status, body } = await call(api, token, method, path, sent);
      expect([path, status, body.error]).toEqual([path, 404, "invite-invalid"]);
    }
    expect((await call(api, token, "POST", "/me", { name: "Cleo", invite })).status).toBe(201);
  });

  it("R10, E4: says whose link it is, and connects both people only once accepted", async () => {
    const ben = await join("Ben", owner);
    const cleo = await join("Cleo", ben);
    const link = `/invites/${owner.me.invite}`;
    const whose = (person: Person) => person.ok("GET", link);
    expect(await whose(cleo)).toEqual({ id: owner.id, name: "Olive", relation: "none" });
    expect(await whose(ben)).toEqual({ id: owner.id, name: "Olive", relation: "friend" });
    expect(await whose(owner)).toEqual({ id: owner.id, name: "Olive", relation: "self" });
    expect((await call(api, await googleToken("dora@example.com"), "GET", link)).body).toEqual({ id: owner.id, name: "Olive", relation: "none" });

    expect((await cleo.request("GET", `/friends/${owner.id}`)).status).toBe(404);
    expect(await cleo.ok("POST", `${link}/accept`)).toEqual({ id: owner.id, name: "Olive" });
    expect((await cleo.request("GET", `/friends/${owner.id}`)).status).toBe(200);
    expect((await owner.request("GET", `/friends/${cleo.id}`)).status).toBe(200);
    const own = await owner.request("POST", `${link}/accept`);
    expect([own.status, own.body.error]).toEqual([409, "own-invite"]);
  });

  it("R11: shows a friend's lists, but never what they are not interested in", async () => {
    const ben = await join("Ben", owner);
    await ben.mark("want", 1);
    await ben.mark("seen", 2, 3);
    await ben.mark("no", 4);
    await owner.mark("seen", 3, 5);
    const { status, body, text } = await owner.request<{ want: Movie[]; seen: Movie[]; bothSeen: Movie[] }>("GET", `/friends/${ben.id}`);
    expect(status).toBe(200);
    expect(body).toMatchObject({ id: ben.id, name: "Ben" });
    expect([ids(body.want), ids(body.seen), ids(body.bothSeen)]).toEqual([[1], [3, 2], [3]]);
    expect(text).not.toContain("Movie 04");
    expect(Object.keys(body).sort()).toEqual(["bothSeen", "id", "name", "seen", "want"]);
  });

  it("R12: ends a friendship for both at once", async () => {
    const ben = await join("Ben", owner);
    await owner.mark("want", 45);
    expect(ids(await ben.deck())[0]).toBe(45);
    expect((await ben.request("DELETE", `/friends/${owner.id}`)).status).toBe(204);
    for (const [person, other] of [[owner, ben], [ben, owner]] as const) {
      expect((await person.ok<Me>("GET", "/me")).friends).toEqual([]);
      expect((await person.request("GET", `/friends/${other.id}`)).status).toBe(404);
      expect((await person.request("GET", `/matches?with=${other.id}`)).status).toBe(404);
    }
    expect(ids(await ben.deck())[0]).toBe(1);
  });

  it("E8: answers the same for a stranger as for nobody", async () => {
    const ben = await join("Ben", owner);
    const cleo = await join("Cleo", ben);
    for (const path of [(id: string) => `/friends/${id}`, (id: string) => `/matches?with=${id}`, (id: string) => `/matches?with=${ben.id},${id}`]) {
      const stranger = await owner.request("GET", path(cleo.id));
      const nobody = await owner.request("GET", path("nobody-at-all"));
      expect([stranger.status, stranger.body.error]).toEqual([404, "not-found"]);
      expect([nobody.status, nobody.text]).toEqual([stranger.status, stranger.text]);
    }
  });
});

describe("finding a movie", () => {
  it("R13, R15: matches what the whole group wants, best rated first", async () => {
    const ben = await join("Ben", owner);
    const cleo = await join("Cleo", owner);
    await owner.mark("want", 1, 2, 3, 4, 5);
    await ben.mark("want", 1, 2, 3, 4);
    await cleo.mark("want", 2, 4);
    await cleo.mark("seen", 3);
    expect(ids((await owner.matches(ben)).matches)).toEqual([4, 3, 2, 1]);
    expect(ids((await owner.matches(ben, cleo)).matches)).toEqual([4, 2]);
    const none = await owner.request("GET", "/matches?with=");
    expect([none.status, none.body.error]).toEqual([400, "no-friends"]);
  });

  it("R20, E12: says where a movie can be watched in the US", async () => {
    const where = (id: number) => owner.request<{ stream: string[]; rent: string[]; link: string | null; error?: string }>("GET", `/movies/${id}/where`);
    expect((await where(1)).body).toEqual({ stream: ["First Stream", "Second Stream", "Free Stream"], rent: ["Rent Shop", "Buy Shop"], link: WATCH_LINK });
    for (const id of [2, 3]) expect((await where(id)).body).toEqual({ stream: [], rent: [], link: null });
    const unknown = await where(123456);
    expect([unknown.status, unknown.body.error]).toEqual([404, "not-found"]);
    // Nothing has been asked about movie 4 yet, so no saved answer can stand in.
    tmdb.down = true;
    const { status, body } = await where(4);
    expect([status, body.error]).toEqual([503, "movie-data"]);
  });

  it("R14, R15: lists what is almost a match, with who wants it", async () => {
    const ben = await join("Ben", owner);
    const cleo = await join("Cleo", owner);
    await owner.mark("want", 1, 2, 3, 4, 5);
    await ben.mark("want", 1, 6, 7);
    await ben.mark("seen", 2);
    await ben.mark("no", 3);
    await cleo.mark("want", 5);
    await cleo.mark("no", 6);
    await cleo.mark("seen", 8);
    const answer = await owner.request<Awaited<ReturnType<Person["matches"]>>>("GET", `/matches?with=${ben.id},${cleo.id}`);
    expect(answer.body.matches).toEqual([]);
    const almost = answer.body.almost.map(({ movie, wantedBy }) => [movie.id, wantedBy.map(({ name }) => name).sort()]);
    // Two of the three want 5 and 1. One wants 7 and 4. The rest was seen or turned down by somebody.
    expect(almost).toEqual([
      [5, ["Cleo", "Olive"]],
      [1, ["Ben", "Olive"]],
      [7, ["Ben"]],
      [4, ["Olive"]],
    ]);
    for (const left of ["Movie 02", "Movie 03", "Movie 06"]) expect(answer.text).not.toContain(left);
  });
});
