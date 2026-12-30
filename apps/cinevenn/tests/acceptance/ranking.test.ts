// Exercise the public deck with the real API and only invented movies.
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { type Api, clearEmulators, ids, joinAs, OWNER, type Person, startApi } from "./helpers";
import { ACTION, COMEDY, type FakeTmdb, startTmdb } from "./tmdb";

let api: Api;
let tmdb: FakeTmdb;
let me: Person;
const current = () => api;

beforeAll(async () => {
  tmdb = await startTmdb();
});
beforeEach(async () => {
  await clearEmulators();
  api = await startApi(tmdb.url, "http://127.0.0.1:5173");
  me = await joinAs(current, OWNER, "Olive");
});
afterEach(() => api.stop());
afterAll(() => tmdb.close());

function film(id: number, votes: number, rating: number, popularity = 100, genre = ACTION, language = "en", year = 2010) {
  return {
    id, title: `Test film ${id}`, release_date: `${year}-01-01`, genre, overview: "A story.", poster_path: null,
    vote_count: votes, vote_average: rating, popularity, original_language: language,
  };
}

const comedy = () => me.ok("PUT", "/me/taste", { genres: [COMEDY] });

it("R25: interleaves four blockbusters, three personal picks, two acclaimed films and a discovery", async () => {
  tmdb.catalog = [
    film(1, 40000, 7, 100, ACTION, "en", 1954), film(4, 30000, 7), film(7, 20000, 7), film(10, 10000, 7),
    film(2, 9000, 7.8, 100, COMEDY), film(5, 8000, 7.8, 100, COMEDY), film(9, 7000, 7.8, 100, COMEDY),
    // The 9.5 with fewer votes loses to the 9.0 after confidence adjustment.
    film(8, 1000, 9.5), film(3, 5000, 9), film(6, 999, 8),
  ].reverse();
  await comedy();
  expect(ids(await me.deck())).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

it("R25: weighs taste, lifetime votes, adjusted quality and current popularity before breaking ties by id", async () => {
  // All qualify for the first place. With neutral taste the scores are about 67.05, 64.80 and 61.35, and 73.55
  // for the second one once comedies count.
  tmdb.catalog = [film(31, 100000, 7.6, 50), film(32, 10000, 8, 100, COMEDY), film(33, 10000, 7, 300)];
  expect(ids(await me.deck())[0]).toBe(31);
  await comedy();
  expect(ids(await me.deck())[0]).toBe(32);
});

it("R25: puts a good rating before today's popularity", async () => {
  // The scores are about 63.96 and 59.96.
  tmdb.catalog = [film(2, 20000, 6.6, 200), film(1, 20000, 8.2, 10)];
  expect(ids(await me.deck())).toEqual([1, 2]);
});

it("R25: gives a personal place to the movie that fits the person's taste, not to the next blockbuster", async () => {
  // The second one has the higher score, about 71.0 against 55.3.
  tmdb.catalog = [film(1, 40000, 8.5), film(2, 30000, 8.5), film(3, 1500, 6.6, 1, COMEDY)];
  await comedy();
  expect(ids(await me.deck())).toEqual([1, 3, 2]);
});

it("R25: keeps clearly disliked genres out of the top-rated places while there is anything else", async () => {
  tmdb.catalog = [
    film(1, 20000, 7.5, 100, COMEDY), film(2, 15000, 7.5, 100, COMEDY), film(4, 3000, 8, 100, COMEDY), film(5, 2000, 7, 100, COMEDY),
    film(3, 5000, 9), film(8, 3000, 7), film(9, 3000, 7),
  ];
  await comedy();
  for (const id of [8, 9]) await me.ok("PUT", `/marks/${id}`, { mark: "disliked" });
  expect(ids(await me.deck())).toEqual([1, 2, 4, 5, 3]);
});

it("R25, E32: fills the discovery place with something else when only a disliked genre is left for it", async () => {
  tmdb.catalog = [
    ...[1, 2, 3, 4, 5, 6].map((id) => film(id, 70000 - 10000 * id, 7.5, 100, COMEDY)),
    film(7, 900, 8), film(8, 3000, 7), film(9, 3000, 7),
  ];
  await comedy();
  for (const id of [8, 9]) await me.ok("PUT", `/marks/${id}`, { mark: "disliked" });
  expect(ids(await me.deck())).toEqual([1, 2, 3, 4, 5, 6, 7]);
});

it("R25: finds a widely known classic even outside the first hundred popular films", async () => {
  tmdb.catalog = [
    ...Array.from({ length: 101 }, (_, i) => film(100 + i, 2000, 7, 500 - i)),
    film(7, 42000, 8, 1, ACTION, "en", 1950),
  ];
  expect(ids(await me.deck())[0]).toBe(7);
});

it("R25: uses popularity for close calls and gives equal consideration to older releases", async () => {
  tmdb.catalog = [film(9, 10000, 7, 200), film(8, 10000, 7, 200, ACTION, "en", 1940), film(1, 10000, 7, 100)];
  expect(ids(await me.deck())).toEqual([8, 9, 1]);
});

it("R25: allows only one lower-rated blockbuster and two exceptional international picks per full ten", async () => {
  tmdb.catalog = [
    film(1, 100000, 6.1, 900), film(2, 90000, 6.2, 800),
    film(3, 99000, 9, 500, ACTION, "fr"), film(4, 95000, 9, 500, ACTION, "ko"),
    film(5, 91000, 9, 500, ACTION, "es"), film(6, 98000, 7.4, 950, ACTION, "de"),
    ...Array.from({ length: 18 }, (_, i) => film(10 + i, 10000, 6.5, 1)),
  ];
  const deck = ids(await me.deck());
  expect(deck).toHaveLength(20);
  expect(new Set(deck).size).toBe(20);
  expect(deck.slice(0, 10).filter((id) => id < 10)).toEqual([3, 4, 2]);
  expect(deck.slice(10).filter((id) => id < 10)).toEqual([5, 1]);
});

it("R7, R25, E32: a thin genre fills missing places without relaxing filters, skips or marks", async () => {
  tmdb.catalog = [film(1, 11000, 9), film(2, 10000, 8), film(3, 1100, 7), film(4, 20000, 9, 100, COMEDY), film(5, 500, 5, 1, ACTION, "it")];
  await me.mark("seen", 1);
  const query = `?genre=${ACTION}&skip=2`;
  expect(ids(await me.deck(query))).toEqual([3, 5]);
  expect(await me.deck(query + ",3,5")).toEqual([]);
});

it("E32, E33: deals a movie without a rating after every rated one", async () => {
  tmdb.catalog = [film(1, 20000, 0), film(2, 300, 5.1, 1), film(3, 2000, 7)];
  expect(ids(await me.deck())).toEqual([3, 2, 1]);
});

it("R7, R28: requested movies precede the mix and a party excludes seen and rejected movies without reasons", async () => {
  tmdb.catalog = [film(1, 200, 5), film(2, 20000, 7, 10), film(3, 12000, 7, 11), film(4, 60000, 9), film(5, 50000, 9)];
  const ben = await joinAs(current, "ben@example.com", "Ben", me);
  await ben.mark("want", 1);
  await ben.mark("no", 4);
  await ben.mark("seen", 5);
  expect(ids(await me.deck()).slice(0, 2)).toEqual([1, 4]);
  const party = await me.ok<{ id: string; invite: string }>("POST", "/parties");
  await ben.ok("POST", `/invites/${party.invite}/accept`);
  const deck = await me.deck(`?party=${party.id}`);
  expect(ids(deck)).toEqual([1, 2, 3]);
  for (const card of deck) expect(card).not.toHaveProperty("because");
});
