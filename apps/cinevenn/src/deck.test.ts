import { describe, expect, it } from "vitest";
import { type Api, ApiError, type Mark, type Movie } from "./api";
import { Deck } from "./deck";
import { Saver } from "./saver";
import { Troubles } from "./troubles";

const movie = (id: number): Movie => ({ id, title: `Movie ${id}`, year: 2000, poster: null, genres: [], overview: "", rating: 5 });
const settle = () => new Promise((resolve) => setTimeout(resolve));

/**
 * A deck on an API with so many movies, which deals five at a time. The even ones have the genre 1. The API
 * looks up what to deal as soon as it is asked, so an answer that is held back can be out of date.
 */
async function deckOf(count: number) {
  const marks = new Map<number, Mark>();
  const requests: string[] = [];
  let broken: string | null = null;
  /** What the next answers wait for. */
  let hold: Promise<void> = Promise.resolve();
  const api: Api = async <T>(method: string, path: string, body?: unknown) => {
    const { pathname, searchParams } = new URL(path, "http://api.test");
    const mark = (body as { mark: Mark } | undefined)?.mark;
    requests.push([method, path, mark].filter(Boolean).join(" "));
    const skip = (searchParams.get("skip") ?? "").split(",").map(Number);
    const all = Array.from({ length: count }, (_, index) => index + 1);
    const left = all.filter((id) => !marks.has(id) && !skip.includes(id) && (!searchParams.has("genre") || id % 2 === 0));
    await hold;
    if (broken) throw new ApiError(broken);
    const id = Number(pathname.split("/")[2]);
    if (method === "PUT") {
      const before = marks.get(id) ?? null;
      marks.set(id, mark as Mark);
      return { before } as T;
    }
    if (method === "DELETE") return void marks.delete(id) as T;
    return { movies: left.slice(0, 5).map(movie) } as T;
  };
  const troubles = new Troubles();
  const deck = new Deck(api, new Saver(api), troubles);
  await deck.fill();
  return {
    deck,
    troubles,
    marks,
    requests,
    ids: () => deck.cards.map(({ id }) => id),
    breakApi: (code: string | null = "unreachable") => (broken = code),
    /** Keeps every answer back until the function it returns is called. */
    pause: () => {
      let release = () => undefined as void;
      hold = new Promise((resolve) => (release = resolve));
      return release;
    },
  };
}

describe("dealing", () => {
  it("R5, R7: goes through every movie once, and then says that there are no more", async () => {
    const { deck, marks } = await deckOf(23);
    const seen: number[] = [];
    while (deck.card) {
      seen.push(deck.card.id);
      if (seen.length % 3 === 0) deck.skip();
      else deck.mark("want");
      await settle();
    }
    expect(seen).toEqual(Array.from({ length: 23 }, (_, index) => index + 1));
    expect(deck.over).toBe(true);
    expect(marks.size).toBe(16);
  });

  it("R5: doesn't deal a movie again whose mark is still on its way", async () => {
    const { deck, pause, ids } = await deckOf(12);
    const release = pause();
    deck.mark("want");
    deck.mark("no");
    release();
    await settle();
    await settle();
    expect(ids()).not.toContain(1);
    expect(ids()).not.toContain(2);
    expect(new Set(ids()).size).toBe(ids().length);
  });

  it("R7: deals one genre, and ignores an answer that was meant for another", async () => {
    const { deck, pause, ids } = await deckOf(30);
    const release = pause();
    const first = deck.choose(1);
    expect(deck.card).toBeNull();
    const second = deck.choose(null);
    release();
    await Promise.all([first, second]);
    expect(ids().slice(0, 3)).toEqual([1, 2, 3]);
    await deck.choose(1);
    expect(ids()).toEqual([2, 4, 6, 8, 10]);
  });

  it("E2, E3: keeps the reason when it can't get more, and goes on after that", async () => {
    const { deck, breakApi } = await deckOf(9);
    breakApi("movie-data");
    await deck.choose(1);
    expect(deck).toMatchObject({ card: null, over: false, error: { code: "movie-data" } });
    breakApi(null);
    await deck.fill();
    expect(deck).toMatchObject({ card: { id: 2 }, error: null });
  });

  it("leaves out a movie that was marked on another page while the answer that holds it was on its way", async () => {
    const { deck, marks, pause, ids } = await deckOf(12);
    const release = pause();
    deck.skip();
    marks.set(7, "seen");
    deck.changed(7, "seen");
    release();
    await settle();
    expect(ids()).toEqual([2, 3, 4, 5, 6, 8, 9, 10]);
  });

  it("leaves out a movie that was marked on another page, and can deal it again once that mark is cleared", async () => {
    const { deck, marks, ids } = await deckOf(3);
    marks.set(1, "seen");
    deck.changed(1, "seen");
    expect(ids()).toEqual([2, 3]);
    await deck.fill();
    expect(ids()).toEqual([2, 3]);
    marks.delete(1);
    deck.changed(1, null);
    await deck.fill();
    expect(ids()).toEqual([2, 3, 1]);
  });
});

describe("other friends", () => {
  it("R7: make another deck", async () => {
    const { deck, marks, ids } = await deckOf(9);
    marks.set(1, "no").set(3, "no");
    deck.renew();
    expect(ids()).toEqual([]);
    await deck.fill();
    expect(ids()).toEqual([2, 4, 5, 6, 7]);
  });

  it("R7: leave the movie that is showing where it is", async () => {
    const { deck, marks, ids } = await deckOf(9);
    let changes = 0;
    deck.onChange = () => (changes += 1);
    marks.set(3, "no");
    deck.renew();
    expect(ids()).toEqual([1]);
    await settle();
    expect(ids()).toEqual([1, 2, 4, 5, 6, 7]);
    deck.mark("want");
    expect(deck.card?.id).toBe(2);
    expect(changes).toBeGreaterThan(1);
  });
});

it("R7: goes on when the only movie that is showing gets its mark on another page", async () => {
  const { deck, marks, ids } = await deckOf(3);
  deck.onChange = () => undefined;
  deck.mark("want");
  deck.mark("want");
  await settle();
  expect(ids()).toEqual([3]);
  marks.set(3, "seen");
  deck.changed(3, "seen");
  await settle();
  expect(deck.over).toBe(true);
  marks.delete(3);
  deck.changed(3, null);
  await settle();
  expect(ids()).toEqual([3]);
});

describe("Undo", () => {
  it("R6: takes back a mark, one step only", async () => {
    const { deck, marks, requests } = await deckOf(9);
    expect(deck.canUndo).toBe(false);
    deck.mark("want");
    deck.mark("no");
    await settle();
    deck.undo();
    await settle();
    expect(deck.card?.id).toBe(2);
    expect([...marks]).toEqual([[1, "want"]]);
    expect(deck.canUndo).toBe(false);
    deck.undo();
    expect(requests.filter((request) => !request.startsWith("GET"))).toEqual(["PUT /marks/1 want", "PUT /marks/2 no", "DELETE /marks/2"]);
  });

  it("R6: gives the movie back the mark that it had before, from another device", async () => {
    const { deck, marks } = await deckOf(9);
    marks.set(1, "seen");
    deck.mark("want");
    await settle();
    deck.undo();
    await settle();
    expect(marks.get(1)).toBe("seen");
  });

  it("R6: works before the mark has been saved", async () => {
    const { deck, marks, requests, pause } = await deckOf(9);
    const release = pause();
    deck.mark("want");
    deck.undo();
    expect(deck.card?.id).toBe(1);
    release();
    await settle();
    expect(marks.size).toBe(0);
    expect(requests.filter((request) => !request.startsWith("GET"))).toEqual(["PUT /marks/1 want", "DELETE /marks/1"]);
  });

  it("R6: brings back a skipped movie without asking the API", async () => {
    const { deck, requests } = await deckOf(9);
    deck.skip();
    await settle();
    const before = requests.length;
    deck.undo();
    await settle();
    expect(deck.card?.id).toBe(1);
    expect(requests).toHaveLength(before);
    // It isn't skipped any more, so a new deck has it too.
    await deck.choose(null);
    expect(deck.card?.id).toBe(1);
  });

  it.each([["changed", "seen"], ["cleared", null]] as const)("R6: leaves alone a mark that was %s on another page since", async (_, mark) => {
    const { deck, marks, requests } = await deckOf(9);
    marks.set(1, "no");
    deck.mark("want");
    await settle();
    deck.changed(1, mark);
    expect(deck.canUndo).toBe(false);
    deck.undo();
    await settle();
    expect(requests.filter((request) => !request.startsWith("GET"))).toEqual(["PUT /marks/1 want"]);
    // What was done here after that can be taken back.
    deck.skip();
    deck.changed(1, null);
    expect(deck.canUndo).toBe(true);
  });

  it("E1: when it can't be saved, says so and leaves the movie marked", async () => {
    const { deck, marks, troubles, breakApi } = await deckOf(9);
    deck.mark("want");
    await settle();
    breakApi();
    deck.undo();
    await settle();
    expect(deck.card?.id).toBe(2);
    expect(troubles.all).toMatchObject([{ movie: { id: 1 }, words: expect.stringContaining("The mark on “Movie 1” could not be removed.") }]);
    breakApi(null);
    troubles.retry();
    await settle();
    expect(deck.card?.id).toBe(1);
    expect(marks.size).toBe(0);
    expect(troubles.all).toEqual([]);
  });
});

describe("a mark that can't be saved", () => {
  it("E1: puts the movies back in their order, says which, and saves them all on request", async () => {
    const { deck, marks, troubles, breakApi, ids } = await deckOf(9);
    const before = ids();
    breakApi();
    deck.mark("want");
    deck.mark("no");
    deck.mark("seen");
    await settle();
    expect(ids().slice(0, before.length)).toEqual(before);
    expect(marks.size).toBe(0);
    expect(troubles.all.map(({ words }) => words.split(".")[0])).toEqual([
      "“Movie 1” could not be marked as Want to watch",
      "“Movie 2” could not be marked as Not interested",
      "“Movie 3” could not be marked as Seen",
    ]);
    breakApi(null);
    troubles.retry();
    await settle();
    await settle();
    expect([...marks]).toEqual([[1, "want"], [2, "no"], [3, "seen"]]);
    expect(deck.card?.id).toBe(4);
    expect(troubles.all).toEqual([]);
  });

  it("E1: is settled when the person marks the movie again", async () => {
    const { deck, marks, troubles, breakApi } = await deckOf(9);
    breakApi();
    deck.mark("want");
    await settle();
    breakApi(null);
    deck.mark("seen");
    await settle();
    expect(troubles.all).toEqual([]);
    expect([...marks]).toEqual([[1, "seen"]]);
  });

  it("R7: doesn't bring the movie back once it is marked on another page", async () => {
    const { deck, marks, breakApi, ids } = await deckOf(9);
    breakApi();
    deck.mark("want");
    await settle();
    marks.set(1, "seen");
    deck.changed(1, "seen");
    deck.mark("want");
    await settle();
    expect(ids().slice(0, 3)).toEqual([2, 3, 4]);
  });

  it("E1, R6: leaves nothing to take back", async () => {
    const { deck, troubles, requests, pause, breakApi, ids } = await deckOf(9);
    const release = pause();
    breakApi();
    deck.mark("want");
    deck.undo();
    release();
    await settle();
    expect(ids().filter((id) => id === 1)).toHaveLength(1);
    expect(deck.card?.id).toBe(1);
    expect(troubles.all).toEqual([]);
    expect(requests.filter((request) => request.startsWith("DELETE"))).toEqual([]);
  });
});
