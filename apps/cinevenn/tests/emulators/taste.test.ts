// What someone thinks of the movies they have seen, and what the API makes of a person's taste. The order
// of the deck for made-up tastes is tested in api/taste_test.go.
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { type Api, clearEmulators, ids, joinAs, type Me, type Movie, OWNER, type Person, startApi } from "../acceptance/helpers";
import { ACTION, COMEDY, DRAMA, type FakeTmdb, MOVIE_COUNT, startTmdb } from "../acceptance/tmdb";

type Judged = Movie & { opinion?: string };
type Card = Movie & { because?: { title: string; mark: string } };
let tmdb: FakeTmdb;
let api: Api;
let olive: Person;
const current = () => api;

beforeAll(async () => {
  tmdb = await startTmdb();
  api = await startApi(tmdb.url, "http://127.0.0.1:5173");
});
afterAll(async () => {
  await api?.stop();
  await tmdb?.close();
});
beforeEach(async () => {
  tmdb.down = false;
  await clearEmulators();
  olive = await joinAs(current, OWNER, "Olive");
});

const say = async (person: Person, movie: number, mark: string) => (await person.ok<{ before: string | null }>("PUT", `/marks/${movie}`, { mark })).before;
const lists = async (person: Person) => {
  const { want, seen, no } = await person.ok<Record<"want" | "seen" | "no", Judged[]>>("GET", "/marks");
  return { want: ids(want), seen: seen.map(({ id, opinion }) => [id, opinion]), no: ids(no), opinions: [...want, ...no].filter((movie) => "opinion" in movie) };
};

it("R4, R26: keeps one opinion on a movie that was seen, replaces it, and takes it back", async () => {
  expect(await say(olive, 1, "want")).toBeNull();
  expect(await say(olive, 1, "seen")).toBe("want");
  expect(await say(olive, 1, "liked")).toBe("seen");
  expect(await lists(olive)).toEqual({ want: [], seen: [[1, "liked"]], no: [], opinions: [] });
  expect(await say(olive, 1, "neutral")).toBe("liked");
  expect(await say(olive, 1, "disliked")).toBe("neutral");
  expect(await lists(olive)).toEqual({ want: [], seen: [[1, "disliked"]], no: [], opinions: [] });
  // Taken back, the movie is still seen.
  expect(await say(olive, 1, "seen")).toBe("disliked");
  expect(await lists(olive)).toEqual({ want: [], seen: [[1, undefined]], no: [], opinions: [] });
  // Wanting to watch it again and having liked it are different marks, and no movie has both.
  await say(olive, 1, "liked");
  expect(await say(olive, 1, "want")).toBe("liked");
  expect(await lists(olive)).toEqual({ want: [1], seen: [], no: [], opinions: [] });
  await say(olive, 1, "liked");
  await olive.ok("DELETE", "/marks/1");
  expect(await lists(olive)).toEqual({ want: [], seen: [], no: [], opinions: [] });
  expect(await olive.request("PUT", "/marks/1", { mark: "loved" })).toMatchObject({ status: 400, body: { error: "bad-mark" } });
});

it("R26: leaves a movie in its place among the seen ones when the opinion on it changes", async () => {
  await olive.mark("seen", 1, 2, 3);
  await say(olive, 1, "liked");
  await say(olive, 2, "disliked");
  await say(olive, 2, "seen");
  expect((await lists(olive)).seen).toEqual([[3, undefined], [2, undefined], [1, "liked"]]);
  // One that comes from another list is new here.
  await olive.mark("want", 1);
  await say(olive, 1, "neutral");
  expect((await lists(olive)).seen.map(([id]) => id)).toEqual([1, 3, 2]);
});

it("R26: takes a movie with an opinion for a seen one everywhere, and shows the opinion to nobody else", async () => {
  const ben = await joinAs(current, "ben@example.com", "Ben", olive);
  await olive.mark("want", 1, 2, 3, 4);
  for (const [movie, opinion] of [[1, "liked"], [2, "neutral"], [3, "disliked"]] as const) await say(ben, movie, opinion);
  await ben.mark("seen", 5);
  await olive.mark("seen", 5);
  await say(olive, 6, "disliked");

  const { movies } = await olive.ok<{ movies: (Judged & { mark: string | null })[] }>("GET", "/search?q=movie");
  expect(movies.filter(({ mark }) => mark === "seen").map(({ id, opinion }) => [id, opinion])).toEqual([[5, undefined], [6, "disliked"]]);
  expect(ids(await olive.deck()).filter((id) => id <= 6)).toEqual([]);

  // Ben's page shows what Ben has seen, and that is all.
  const { status, body, text } = await olive.request<{ seen: Movie[]; bothSeen: Movie[] }>("GET", `/friends/${ben.id}`);
  expect([status, ids(body.seen), ids(body.bothSeen)]).toEqual([200, [5, 3, 2, 1], [5]]);
  const matches = await olive.request<{ matches: Movie[]; almost: { movie: Movie }[] }>("GET", `/matches?with=${ben.id}`);
  expect([ids(matches.body.matches), matches.body.almost.map(({ movie }) => movie.id)]).toEqual([[], [4]]);
  for (const answer of [text, matches.text, (await olive.request("GET", "/me")).text]) expect(answer).not.toMatch(/liked|neutral|opinion/);
});

it("R24: remembers the genres someone likes, and that they were asked", async () => {
  expect(olive.me).not.toHaveProperty("taste");
  expect(await olive.ok("PUT", "/me/taste", { genres: [COMEDY, ACTION, COMEDY] })).toEqual({ genres: [ACTION, COMEDY] });
  expect((await olive.ok<Me & { taste: unknown }>("GET", "/me")).taste).toEqual({ genres: [ACTION, COMEDY] });
  // Skipping it is an answer too, and so is taking them all back.
  expect(await olive.ok("PUT", "/me/taste", { genres: [] })).toEqual({ genres: [] });
  expect((await olive.ok<Me & { taste: unknown }>("GET", "/me")).taste).toEqual({ genres: [] });
  expect(await olive.request("PUT", "/me/taste", { genres: [ACTION, 12345] })).toMatchObject({ status: 400, body: { error: "bad-genres" } });
  // No list is no answer.
  await olive.ok("PUT", "/me/taste", { genres: [DRAMA] });
  for (const body of [{}, { genres: null }]) expect(await olive.request("PUT", "/me/taste", body)).toMatchObject({ status: 400, body: { error: "bad-genres" } });
  expect((await olive.ok<Me & { taste: unknown }>("GET", "/me")).taste).toEqual({ genres: [DRAMA] });
  // Skipping works without TMDB.
  const ben = await joinAs(current, "ben@example.com", "Ben", olive);
  tmdb.down = true;
  expect(await ben.ok("PUT", "/me/taste", { genres: [] })).toEqual({ genres: [] });
  expect((await olive.request("GET", "/me")).body).toMatchObject({ friends: [{ id: ben.id, name: "Ben" }] });
  expect((await olive.request("GET", "/me")).text.match(/taste/g)).toHaveLength(1);
});

it("R24: offers well-known movies of different genres, without those that are marked", async () => {
  const offered = async (query = "") => (await olive.ok<{ movies: Movie[] }>("GET", `/starters${query}`)).movies;
  const all = await offered();
  expect(all).toHaveLength(12);
  expect(all.filter(({ genres }) => genres.includes("Action"))).toHaveLength(6);
  const comedies = await offered(`?genres=${COMEDY}`);
  expect(comedies.filter(({ genres }) => genres.includes("Comedy"))).toHaveLength(8);
  await say(olive, comedies[0]?.id ?? 0, "liked");
  expect(ids(await offered(`?genres=${COMEDY}`))).not.toContain(comedies[0]?.id);
  // Those that were shown before can be left out too.
  const shown = ids(comedies);
  const others = ids(await offered(`?genres=${COMEDY}&skip=${shown.join(",")}`));
  expect(others).toHaveLength(12);
  for (const id of shown) expect(others).not.toContain(id);
  // Nothing is well known in this one, so the others make up for it.
  expect(await offered(`?genres=${DRAMA}`)).toHaveLength(12);
  expect(await olive.request("GET", "/starters?genres=comedy")).toMatchObject({ status: 400 });
});

it("R25, E32: taste orders a pool with no well-known movies for each person", async () => {
  expect(ids(await olive.deck())).toEqual(Array.from({ length: 20 }, (_, index) => index + 1));
  await olive.ok("PUT", "/me/taste", { genres: [COMEDY] });
  const deck = (await olive.ok<{ movies: Card[] }>("GET", "/deck")).movies;
  expect(deck).toHaveLength(20);
  // Every movie in this catalog has fewer than 1,000 votes. The fallback uses the
  // same score as Discovery, so Olive's favorite outranks even the most popular action film.
  expect(ids(deck)).toEqual(Array.from({ length: 20 }, (_, index) => 2 * index + 1));
  // The deck is Olive's own: Ben, who has said nothing, gets the popular ones.
  const ben = await joinAs(current, "ben@example.com", "Ben", olive);
  expect(ids(await ben.deck())).toEqual(Array.from({ length: 20 }, (_, index) => index + 1));
  // It still deals every movie before it runs out.
  const dealt: number[] = [];
  for (let more = ids(deck); more.length; more = ids(await olive.deck(`?skip=${dealt.join(",")}`))) dealt.push(...more);
  expect([...dealt].sort((a, b) => a - b)).toEqual(Array.from({ length: MOVIE_COUNT }, (_, index) => index + 1));
  expect(new Set(dealt).size).toBe(MOVIE_COUNT);
});
