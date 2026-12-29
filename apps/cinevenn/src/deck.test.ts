import { describe, expect, it, vi } from "vitest";
import { type Api, ApiError, type Mark, type Movie } from "./api";
import { Deck } from "./deck";
import { Saver } from "./saver";
import { Troubles } from "./troubles";

const movie = (id: number): Movie => ({ id, title: `Movie ${id}`, year: 2000, poster: null, genres: [], overview: "", rating: 5 });
const settle = () => new Promise((resolve) => setTimeout(resolve));

/**
 * A deck on an API with so many movies, which deals five at a time. The even ones have the genre 1. The API
 * looks up what to deal as soon as it is asked, so an answer that is held back can be out of date.
 * `kept` are the movies that were skipped at earlier visits, and the deck changes it.
 */
async function deckOf(count: number, kept = new Set<number>()) {
  const marks = new Map<number, Mark>();
  const requests: string[] = [];
  let broken: string | null = null;
  /** Whether the API makes a change although its answer gets lost. */
  let made = false;
  /** What the next answers wait for. */
  let hold: Promise<void> = Promise.resolve();
  const api: Api = async <T>(method: string, path: string, body?: unknown) => {
    const { pathname, searchParams } = new URL(path, "http://api.test");
    const mark = (body as { mark: Mark } | undefined)?.mark;
    requests.push([method, path, mark].filter(Boolean).join(" "));
    const skip = (searchParams.get("skip") ?? "").split(",").map(Number);
    const all = Array.from({ length: count }, (_, index) => index + 1);
    const left = all.filter((id) => !marks.has(id) && !skip.includes(id) && (!searchParams.has("genre") || id % 2 === 0));
    // In the party "odd" they all want the odd ones, and no other party is there.
    const party = searchParams.get("party");
    if (party === "odd") left.sort((one, two) => (two % 2) - (one % 2) || one - two);
    await hold;
    if (party && party !== "odd") throw new ApiError("not-found");
    if (broken && !made) throw new ApiError(broken);
    const id = Number(pathname.split("/")[2]);
    const before = marks.get(id) ?? null;
    if (mark) marks.set(id, mark);
    else if (method === "DELETE") marks.delete(id);
    if (broken) throw new ApiError(broken);
    return (method === "GET" ? { movies: left.slice(0, 5).map(movie) } : { before }) as T;
  };
  const troubles = new Troubles();
  const deck = new Deck(api, new Saver(api), troubles, { all: () => [...kept], add: (id) => kept.add(id), remove: (id) => kept.delete(id) });
  await deck.fill();
  return {
    deck,
    troubles,
    marks,
    requests,
    /** The changes that were sent. */
    changes: () => requests.filter((request) => !request.startsWith("GET")),
    ids: () => deck.cards.map(({ id }) => id),
    breakApi: (code: string | null = "unreachable") => {
      broken = code;
      made = false;
    },
    /** From here on the API does what it's asked, but the page never hears of it. */
    loseAnswers: () => {
      broken = "unreachable";
      made = true;
    },
    /** Marks a movie on another page, or clears it there. */
    elsewhere: async (id: number, mark: Mark | null) => {
      if (mark) marks.set(id, mark);
      else marks.delete(id);
      const saved = Promise.resolve();
      deck.follow(id, mark, saved);
      await saved;
    },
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

  it("R7: doesn't deal a movie again that was marked, brought back and marked once more", async () => {
    const { deck, pause, ids } = await deckOf(30);
    // Each change waits for an answer of its own.
    const releases = [pause()];
    deck.mark("want");
    deck.undo();
    deck.mark("want");
    releases.push(pause());
    releases[0]?.();
    await settle();
    // The first mark is saved and the second one isn't. The deck runs low.
    for (let count = 0; count < 9; count += 1) deck.skip();
    releases[1]?.();
    await settle();
    await settle();
    expect(ids().length).toBeGreaterThan(0);
    expect(ids()).not.toContain(1);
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

  it("R7: doesn't deal a movie again that was skipped while the answer was on its way", async () => {
    const { deck, marks, pause, ids } = await deckOf(12);
    deck.mark("want");
    await settle();
    // Its mark is cleared on another device, so this answer holds it.
    marks.delete(1);
    const release = pause();
    const filled = deck.fill();
    deck.undo();
    deck.skip();
    release();
    await filled;
    expect(ids()).not.toContain(1);
    expect(new Set(ids()).size).toBe(ids().length);
  });

  it("R7: goes by the API when it deals a movie again that was marked here", async () => {
    const { deck, marks, troubles, changes, loseAnswers, breakApi } = await deckOf(9);
    deck.mark("want");
    await settle();
    // Another device clears the mark, and the same one can be given again.
    marks.delete(1);
    await deck.choose(null);
    expect(deck.card?.id).toBe(1);
    deck.mark("want");
    await settle();
    expect(marks.get(1)).toBe("want");
    // It is taken back, but the page never hears of that.
    loseAnswers();
    deck.undo();
    await settle();
    expect(deck.card?.id).toBe(2);
    expect(troubles.all).toHaveLength(1);
    breakApi(null);
    await deck.choose(null);
    expect(deck.card?.id).toBe(1);
    expect(troubles.all).toEqual([]);
    // Nothing is left to take back.
    deck.skip();
    await settle();
    expect(changes()).toEqual(["PUT /marks/1 want", "PUT /marks/1 want", "DELETE /marks/1"]);
  });

  it.each(["after", "before"])("R6, R7: deals a movie whose mark is gone just %s the API said that there are no more", async (order) => {
    const { deck, pause, ids } = await deckOf(1);
    deck.onChange = () => undefined;
    deck.mark("want");
    await settle();
    expect(deck.over).toBe(true);
    // The API is asked for movies while this one still has its mark.
    const releaseUndo = pause();
    deck.undo();
    const releaseDeck = pause();
    void deck.choose(null);
    const releases = order === "after" ? [releaseDeck, releaseUndo] : [releaseUndo, releaseDeck];
    for (const release of releases) {
      release();
      await settle();
    }
    expect(ids()).toEqual([1]);
    expect(deck.over).toBe(false);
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
    const { deck, elsewhere, pause, ids } = await deckOf(12);
    const release = pause();
    deck.skip();
    await elsewhere(7, "seen");
    release();
    await settle();
    expect(ids()).toEqual([2, 3, 4, 5, 6, 8, 9, 10]);
  });

  it("leaves out a movie that was marked on another page, and can deal it again once that mark is cleared", async () => {
    const { deck, elsewhere, ids } = await deckOf(3);
    await elsewhere(1, "seen");
    expect(ids()).toEqual([2, 3]);
    await deck.fill();
    expect(ids()).toEqual([2, 3]);
    await elsewhere(1, null);
    await deck.fill();
    expect(ids()).toEqual([2, 3, 1]);
  });
});

describe("a movie that was skipped at an earlier visit", () => {
  it("R5: comes after all others, and doesn't come back at this visit once it is skipped again", async () => {
    const { deck } = await deckOf(12, new Set([1, 2, 7]));
    const dealt: number[] = [];
    while (deck.card) {
      dealt.push(deck.card.id);
      deck.skip();
      await settle();
    }
    expect(dealt).toEqual([3, 4, 5, 6, 8, 9, 10, 11, 12, 1, 2, 7]);
    expect(deck.over).toBe(true);
  });

  it("R5: comes last at the next visit too, when it was only skipped at this one", async () => {
    const kept = new Set<number>();
    const { deck } = await deckOf(12, kept);
    deck.skip();
    deck.skip();
    expect((await deckOf(12, kept)).ids()).toEqual([3, 4, 5, 6, 7]);
  });

  it("R5, R6: is as it was before when the skip is taken back", async () => {
    const kept = new Set([1, 2]);
    const { deck } = await deckOf(3, kept);
    expect(deck.card?.id).toBe(3);
    deck.skip();
    expect([...kept]).toEqual([1, 2, 3]);
    deck.undo();
    expect([...kept]).toEqual([1, 2]);
    // This one had been skipped before.
    deck.skip();
    await settle();
    expect(deck.card?.id).toBe(1);
    deck.skip();
    deck.undo();
    expect([...kept]).toEqual([1, 2, 3]);
  });

  it("R5, E7: comes last in each genre, and again after a change of genre", async () => {
    const { deck, ids } = await deckOf(12, new Set([2, 4]));
    await deck.choose(1);
    expect(ids()).toEqual([6, 8, 10, 12]);
    await deck.fill();
    expect(ids()).toEqual([6, 8, 10, 12, 2, 4]);
    await deck.choose(null);
    expect(ids()).toEqual([1, 3, 5, 6, 7]);
  });

  it("R5: comes after a movie that lost its mark on another page meanwhile", async () => {
    const earlier = Array.from({ length: 20 }, (_, index) => index + 1);
    const { deck, marks, elsewhere } = await deckOf(21, new Set(earlier));
    deck.mark("seen");
    await settle();
    expect(marks.get(21)).toBe("seen");
    expect(deck.card?.id).toBe(1);
    await elsewhere(21, null);
    const dealt: number[] = [];
    while (deck.card) {
      dealt.push(deck.card.id);
      deck.skip();
      await settle();
    }
    // Those that were dealt before that stay where they are.
    expect(dealt.indexOf(21)).toBeLessThan(10);
    expect(dealt).toHaveLength(21);
  });

  it("R5: stays one when a mark is taken back that was given while another tab skipped it", async () => {
    const kept = new Set<number>();
    const { deck } = await deckOf(3, kept);
    kept.add(1);
    deck.mark("want");
    deck.undo();
    expect([...kept]).toEqual([1]);
  });

  it("E2: still comes when the API could not be asked for it at first", async () => {
    const { deck, breakApi, ids } = await deckOf(3, new Set([1]));
    expect(ids()).toEqual([2, 3]);
    breakApi("movie-data");
    await deck.fill();
    expect(deck).toMatchObject({ over: false, error: { code: "movie-data" } });
    breakApi(null);
    await deck.fill();
    expect(ids()).toEqual([2, 3, 1]);
    expect(deck).toMatchObject({ over: false, error: null });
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
  const { deck, elsewhere, ids } = await deckOf(3);
  deck.onChange = () => undefined;
  deck.mark("want");
  deck.mark("want");
  await settle();
  expect(ids()).toEqual([3]);
  await elsewhere(3, "seen");
  await settle();
  expect(deck.over).toBe(true);
  await elsewhere(3, null);
  await settle();
  expect(ids()).toEqual([3]);
});

describe("a party", () => {
  const odd = { id: "odd", names: "Ben" };

  it("R28: has a deck of its own, and the person's comes back after it", async () => {
    const { deck, ids, requests, marks } = await deckOf(20);
    await deck.choose(1);
    await deck.gather(odd);
    // The genre was picked for another deck.
    expect([deck.company, deck.genre, ids()]).toEqual([odd, null, [1, 3, 5, 7, 9]]);
    deck.mark("want");
    await settle();
    expect(marks.get(1)).toBe("want");
    await deck.choose(1);
    expect(requests.at(-1)).toBe("GET /deck?party=odd&genre=1");
    await deck.gather(null);
    expect([deck.company, ids()]).toEqual([null, [2, 3, 4, 5, 6]]);
  });

  it("R28: takes few movies at a time, because what the others want comes first", async () => {
    const { deck, ids, requests } = await deckOf(20);
    await deck.gather(odd);
    const before = requests.length;
    deck.skip();
    await settle();
    // With four left it doesn't ask yet, which it would for the person alone.
    expect([requests.length, ids()]).toEqual([before, [3, 5, 7, 9]]);
    deck.skip();
    await settle();
    expect([requests.length, ids()]).toEqual([before + 1, [5, 7, 9, 11, 13, 15, 17, 19]]);
  });

  it("R28: ignores an answer that was meant for the person alone", async () => {
    const { deck, pause, ids } = await deckOf(20);
    const release = pause();
    const alone = deck.choose(null);
    const together = deck.gather(odd);
    release();
    await Promise.all([alone, together]);
    expect(ids()).toEqual([1, 3, 5, 7, 9]);
  });

  it("E24: gives way to the person's own movies when it has ended, which the page says until the next choice", async () => {
    const { deck, ids, requests } = await deckOf(20);
    const gone = { id: "gone", names: "Ben" };
    await deck.gather(gone);
    await settle();
    expect([deck.company, deck.ended, deck.error, ids()]).toEqual([null, gone, null, [1, 2, 3, 4, 5]]);
    expect(requests.at(-1)).not.toContain("party");
    // It isn't news any more after that.
    deck.settle();
    expect(deck.ended).toBeNull();
    await deck.gather(gone);
    await settle();
    await deck.choose(1);
    expect(deck.ended).toBeNull();
  });
});

describe("the question about a movie that was seen", () => {
  it("R26: is about the movie that was just marked, and goes with whatever comes next", async () => {
    const { deck } = await deckOf(20);
    for (const next of [() => deck.mark("want"), () => deck.skip(), () => deck.undo(), () => deck.rate("liked")]) {
      expect(deck.asking).toBeNull();
      const id = deck.card?.id;
      deck.mark("seen");
      expect(deck.asking?.id).toBe(id);
      next();
      expect(deck.asking).toBeNull();
      await settle();
    }
    deck.mark("no");
    expect(deck.asking).toBeNull();
  });

  it("R6, R26: saves the answer in the place of Seen, and Undo takes both back", async () => {
    const { deck, marks, changes, ids } = await deckOf(9);
    deck.mark("seen");
    deck.rate("disliked");
    await settle();
    expect(changes()).toEqual(["PUT /marks/1 seen", "PUT /marks/1 disliked"]);
    expect(marks.get(1)).toBe("disliked");
    deck.undo();
    await settle();
    expect(marks.size).toBe(0);
    expect(ids()[0]).toBe(1);
    expect(deck.canUndo).toBe(false);
  });

  it("R6, R26: takes back both before either has been saved", async () => {
    const { deck, marks, pause } = await deckOf(9);
    const release = pause();
    deck.mark("seen");
    deck.rate("liked");
    deck.undo();
    release();
    await settle();
    expect(marks.size).toBe(0);
    expect(deck.card?.id).toBe(1);
  });

  it("E1, R26: stays when an older mark is taken back at last", async () => {
    const { deck, marks, troubles, breakApi } = await deckOf(9);
    deck.mark("no");
    await settle();
    breakApi();
    deck.undo();
    await settle();
    breakApi(null);
    // The first movie still has its mark, and the page says so.
    expect(troubles.all).toHaveLength(1);
    deck.mark("seen");
    expect(deck.asking?.id).toBe(2);
    troubles.retry();
    expect([deck.asking?.id, deck.showing?.id]).toEqual([2, 2]);
    deck.rate("liked");
    await settle();
    expect([...marks]).toEqual([[2, "liked"]]);
    expect(deck.showing?.id).toBe(1);
  });

  it("E23: leaves the movie seen when only the answer can't be saved, and saves it on request", async () => {
    const { deck, marks, troubles, breakApi } = await deckOf(9);
    deck.mark("seen");
    await settle();
    breakApi();
    deck.rate("liked");
    await settle();
    expect([marks.get(1), deck.card?.id]).toEqual(["seen", 2]);
    expect(troubles.all.map(({ words }) => words.split(".")[0])).toEqual(["What you thought of “Movie 1” could not be saved"]);
    breakApi(null);
    troubles.retry();
    await settle();
    expect(marks.get(1)).toBe("liked");
    expect(troubles.all).toEqual([]);
  });

  it("E23: puts the movie back when Seen itself could not be saved either", async () => {
    const { deck, marks, troubles, breakApi, pause } = await deckOf(9);
    const release = pause();
    breakApi();
    deck.mark("seen");
    deck.rate("liked");
    release();
    await settle();
    await settle();
    expect([marks.size, deck.card?.id]).toEqual([0, 1]);
    expect(troubles.all.map(({ words }) => words.split(".")[0])).toEqual(["“Movie 1” could not be marked as Seen"]);
    breakApi(null);
    troubles.retry();
    await settle();
    expect(marks.get(1)).toBe("liked");
    expect(deck.card?.id).toBe(2);
  });
});

describe("Undo", () => {
  it("R6: takes back a mark, one step only", async () => {
    const { deck, marks, changes } = await deckOf(9);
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
    expect(changes()).toEqual(["PUT /marks/1 want", "PUT /marks/2 no", "DELETE /marks/2"]);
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
    const { deck, marks, changes, pause } = await deckOf(9);
    const release = pause();
    deck.mark("want");
    deck.undo();
    expect(deck.card?.id).toBe(1);
    release();
    await settle();
    expect(marks.size).toBe(0);
    expect(changes()).toEqual(["PUT /marks/1 want", "DELETE /marks/1"]);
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
    const { deck, marks, changes, elsewhere } = await deckOf(9);
    marks.set(1, "no");
    deck.mark("want");
    await settle();
    const saved = elsewhere(1, mark);
    expect(deck.canUndo).toBe(false);
    await saved;
    expect(deck.canUndo).toBe(false);
    deck.undo();
    await settle();
    expect(changes()).toEqual(["PUT /marks/1 want"]);
    // What was done here after that can be taken back.
    deck.skip();
    await elsewhere(1, null);
    expect(deck.canUndo).toBe(true);
  });

  it("R6: gives the movie back the mark that it got on another page just before", async () => {
    const { deck, marks, elsewhere } = await deckOf(9);
    const saved = elsewhere(1, "seen");
    deck.mark("want");
    await saved;
    await settle();
    expect(marks.get(1)).toBe("want");
    deck.undo();
    await settle();
    expect(marks.get(1)).toBe("seen");
  });

  it("R6: leaves the mark from another page alone when the one made here was refused", async () => {
    const { deck, marks, troubles, changes, breakApi, elsewhere } = await deckOf(9);
    breakApi("marks-full");
    const saved = elsewhere(1, "seen");
    deck.mark("want");
    deck.undo();
    await saved;
    await settle();
    expect(marks.get(1)).toBe("seen");
    expect(changes()).toEqual(["PUT /marks/1 want"]);
    expect(troubles.all).toEqual([]);
  });

  it.each(["Try again", "Undo"])("E1: when it can't be saved, says so and leaves the movie marked until %s", async (button) => {
    const { deck, marks, troubles, breakApi } = await deckOf(9);
    deck.mark("want");
    await settle();
    breakApi();
    deck.undo();
    await settle();
    expect(deck.card?.id).toBe(2);
    expect(deck.canUndo).toBe(true);
    expect(troubles.all).toMatchObject([{ about: 1, words: expect.stringContaining("The mark on “Movie 1” could not be removed.") }]);
    breakApi(null);
    if (button === "Undo") deck.undo();
    else troubles.retry();
    await settle();
    expect(deck.card?.id).toBe(1);
    expect(marks.size).toBe(0);
    expect(troubles.all).toEqual([]);
  });

  it("R6: takes back the mark that was given last, also when an older Undo fails after that", async () => {
    const { deck, marks, troubles, breakApi, pause, ids } = await deckOf(9);
    const steps = [pause()];
    breakApi("marks-full");
    deck.mark("want");
    deck.mark("seen");
    deck.undo();
    expect(ids().slice(0, 2)).toEqual([2, 3]);
    // The first mark is refused, so its movie is back at the front, where it gets another one.
    steps[0]?.();
    steps.push(pause());
    await settle();
    expect(ids().slice(0, 2)).toEqual([1, 2]);
    breakApi(null);
    deck.mark("no");
    steps[1]?.();
    steps.push(pause());
    await settle();
    expect(marks.get(2)).toBe("seen");
    // Now the older Undo fails, and its movie goes again.
    breakApi("marks-full");
    steps[2]?.();
    steps.push(pause());
    await settle();
    breakApi(null);
    steps[3]?.();
    await settle();
    expect(troubles.all).toMatchObject([{ about: 2, words: expect.stringContaining("could not be removed") }]);
    expect(ids()[0]).toBe(3);
    // It can be tried again without losing the way back to the other one.
    troubles.retry();
    await settle();
    expect(ids().slice(0, 2)).toEqual([2, 3]);
    deck.undo();
    await settle();
    expect(ids().slice(0, 3)).toEqual([1, 2, 3]);
    expect(marks.size).toBe(0);
    expect(deck.canUndo).toBe(false);
  });

  it("E1: when it can't be saved, says so too after another mark that wasn't saved either", async () => {
    const { deck, marks, troubles, breakApi } = await deckOf(9);
    deck.mark("want");
    await settle();
    breakApi();
    deck.undo();
    deck.mark("seen");
    await settle();
    expect(deck.card?.id).toBe(1);
    expect(troubles.all).toMatchObject([{ about: 1, words: expect.stringContaining("“Movie 1” could not be marked as Seen.") }]);
    // Skipping it settles that, but the first mark is still there.
    deck.skip();
    await settle();
    expect(marks.get(1)).toBe("want");
    expect(troubles.all).toMatchObject([{ about: 1, words: expect.stringContaining("The mark on “Movie 1” could not be removed.") }]);
    breakApi(null);
    troubles.retry();
    await settle();
    expect(marks.size).toBe(0);
    expect(deck.card?.id).toBe(2);
  });

  it("E1: when it can't be saved, says so too after the movie was skipped", async () => {
    const { deck, marks, troubles, breakApi, pause, ids } = await deckOf(9);
    deck.mark("want");
    await settle();
    const release = pause();
    breakApi();
    deck.undo();
    deck.skip();
    release();
    await settle();
    expect(troubles.all).toMatchObject([{ about: 1, words: expect.stringContaining("The mark on “Movie 1” could not be removed.") }]);
    // Trying again takes the mark away. The movie was skipped, so it doesn't come back.
    breakApi(null);
    troubles.retry();
    await settle();
    expect(marks.size).toBe(0);
    expect(troubles.all).toEqual([]);
    expect(ids()).not.toContain(1);
  });
});

// The page can't tell a request that never got to the API from an answer that never came back.
describe("a lost answer", () => {
  it("R6: doesn't make Undo put back a mark that was given here", async () => {
    const { deck, marks, troubles, loseAnswers, breakApi } = await deckOf(9);
    loseAnswers();
    deck.mark("want");
    await settle();
    expect(marks.get(1)).toBe("want");
    breakApi(null);
    troubles.retry();
    await settle();
    deck.undo();
    await settle();
    expect(marks.size).toBe(0);
    // The same with another mark in place of the first one.
    loseAnswers();
    deck.mark("want");
    await settle();
    breakApi(null);
    deck.mark("seen");
    await settle();
    deck.undo();
    await settle();
    expect(marks.size).toBe(0);
  });

  it("R6, E1: leaves an Undo that nobody can be sure of, which the page says", async () => {
    const { deck, marks, troubles, loseAnswers, breakApi, pause, ids } = await deckOf(9);
    const release = pause();
    loseAnswers();
    deck.mark("want");
    deck.undo();
    release();
    await settle();
    // To the person the movie has no mark, so it stays.
    expect(ids().filter((id) => id === 1)).toHaveLength(1);
    expect(deck.card?.id).toBe(1);
    expect(troubles.all).toMatchObject([{ about: 1, words: expect.stringContaining("The mark on “Movie 1” could not be removed.") }]);
    // Skipping it changes nothing about that.
    deck.skip();
    expect(troubles.all).toHaveLength(1);
    breakApi(null);
    troubles.retry();
    await settle();
    expect(marks.size).toBe(0);
    expect(deck.card?.id).toBe(2);
  });

  it("R5: doesn't leave a mark on a movie that is skipped after that", async () => {
    const { deck, marks, troubles, changes, loseAnswers, breakApi } = await deckOf(9);
    loseAnswers();
    deck.mark("want");
    await settle();
    breakApi(null);
    deck.skip();
    expect(troubles.all).toEqual([]);
    await settle();
    expect(marks.size).toBe(0);
    expect(changes()).toEqual(["PUT /marks/1 want", "DELETE /marks/1"]);
    // The page has said that this mark wasn't saved, so it doesn't speak of removing it.
    loseAnswers();
    deck.mark("want");
    await settle();
    breakApi();
    deck.skip();
    await settle();
    expect(troubles.all).toEqual([]);
  });
});

describe("a mark that can't be saved", () => {
  it("E1, R6: is taken back for good when it was sent again, although the API had it from the first time", async () => {
    vi.useFakeTimers();
    try {
      const { deck, marks, troubles, changes, loseAnswers, breakApi, pause } = await deckOf(9);
      const release = pause();
      loseAnswers();
      deck.mark("want");
      await vi.advanceTimersByTimeAsync(10_000);
      release();
      await vi.advanceTimersByTimeAsync(0);
      expect(marks.get(1)).toBe("want");
      breakApi(null);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(troubles.all).toEqual([]);
      deck.undo();
      await vi.advanceTimersByTimeAsync(0);
      expect(changes()).toEqual(["PUT /marks/1 want", "PUT /marks/1 want", "DELETE /marks/1"]);
      expect(marks.size).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("E1: puts the movies back in their order, says which, and saves them all on request", async () => {
    const { deck, marks, troubles, breakApi, ids } = await deckOf(9);
    const before = ids();
    breakApi();
    deck.mark("want");
    deck.mark("no");
    deck.mark("seen");
    await settle();
    expect(ids().slice(0, before.length)).toEqual(before);
    expect(deck.canUndo).toBe(false);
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

  it("E1, R6: leaves what was done since to be taken back", async () => {
    const { deck, pause, breakApi, ids } = await deckOf(9);
    const release = pause();
    breakApi();
    deck.mark("want");
    deck.skip();
    release();
    await settle();
    expect(ids().slice(0, 2)).toEqual([1, 3]);
    deck.undo();
    expect(ids().slice(0, 3)).toEqual([2, 1, 3]);
  });

  it("E1: is sent again even if the API should have it, because another device can have changed it", async () => {
    const { deck, marks, pause, breakApi } = await deckOf(9);
    deck.mark("want");
    await settle();
    // Undo is refused, while the same mark is given again.
    const releaseUndo = pause();
    deck.undo();
    deck.mark("want");
    const releaseMark = pause();
    breakApi("marks-full");
    releaseUndo();
    await settle();
    breakApi(null);
    marks.delete(1);
    releaseMark();
    await settle();
    expect(marks.get(1)).toBe("want");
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
    const { deck, elsewhere, breakApi, ids } = await deckOf(9);
    breakApi();
    deck.mark("want");
    await settle();
    await elsewhere(1, "seen");
    deck.mark("want");
    await settle();
    expect(ids().slice(0, 3)).toEqual([2, 3, 4]);
  });

  it("E1, R6: leaves nothing to take back when the API refused it, or never got it", async () => {
    const { deck, troubles, changes, pause, breakApi, ids } = await deckOf(9);
    let release = pause();
    breakApi("marks-full");
    deck.mark("want");
    deck.undo();
    release();
    await settle();
    expect(ids().filter((id) => id === 1)).toHaveLength(1);
    expect(deck.card?.id).toBe(1);
    // The second movie's mark waits for the first one's, which gets no answer.
    release = pause();
    breakApi();
    deck.mark("want");
    deck.mark("want");
    deck.undo();
    release();
    await settle();
    expect(ids().slice(0, 3)).toEqual([1, 2, 3]);
    expect(troubles.all.map(({ about }) => about)).toEqual([1]);
    expect(changes()).toEqual(["PUT /marks/1 want", "PUT /marks/1 want"]);
  });

  it("E1: is settled when the movie is skipped, without another request", async () => {
    const { deck, troubles, changes, breakApi } = await deckOf(9);
    breakApi("marks-full");
    deck.mark("want");
    await settle();
    deck.skip();
    await settle();
    expect(troubles.all).toEqual([]);
    expect(changes()).toEqual(["PUT /marks/1 want"]);
  });
});
