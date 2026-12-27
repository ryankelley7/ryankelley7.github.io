// Plays the deck at random, with answers that come late, are refused or get lost, and checks what has to be
// true whatever happens. A failure names its seed and everything that led to it.
import { expect, it } from "vitest";
import { type Api, ApiError, type Mark, type Movie, OPINIONS } from "./api";
import { Deck } from "./deck";
import { Saver } from "./saver";
import { Troubles } from "./troubles";

const MOVIES = 14;
const DEALT = 4;
const KINDS: Mark[] = ["want", "seen", "no"];
const movie = (id: number): Movie => ({ id, title: `Movie ${id}`, year: 2000, poster: null, genres: [], overview: "", rating: 5 });

/** Lets everything run that waits for nothing outside. */
async function settle(): Promise<void> {
  for (let turn = 0; turn < 30; turn += 1) await null;
}

/** Whole numbers from 0 up to but not including a limit, the same ones for the same seed. */
function numbers(seed: number): (limit: number) => number {
  let state = seed;
  return (limit) => {
    state = (state * 48271) % 2147483647;
    return state % limit;
  };
}

async function play(seed: number): Promise<void> {
  const random = numbers(seed);
  const log = [`seed ${seed}`];
  const say = (words: string) => [words, ...log].join("\n");

  // --- The API ---

  const marks = new Map<number, Mark>();
  /** The movies with a change that got no answer. */
  const lost = new Set<number>();
  let healthy = false;
  /** The requests on their way. `work` does what was asked, and after that `answer` tells the page. */
  const open: { work: (() => void) | null; answer: () => void }[] = [];
  const api: Api = <T>(method: string, path: string, body?: unknown) =>
    new Promise<T>((resolve, reject) => {
      const { pathname, searchParams } = new URL(path, "http://api.test");
      const [id, mark] = [Number(pathname.split("/")[2]), (body as { mark: Mark } | undefined)?.mark];
      const result = (): unknown => {
        if (mark) {
          const before = marks.get(id) ?? null;
          marks.set(id, mark);
          return { before };
        }
        if (method === "DELETE") return void marks.delete(id);
        const skip = new Set((searchParams.get("skip") ?? "").split(",").map(Number));
        const left = Array.from({ length: MOVIES }, (_, index) => index + 1).filter((id) => !marks.has(id) && !skip.has(id) && (!searchParams.has("genre") || id % 2 === 0));
        return { movies: left.slice(0, DEALT).map(movie) };
      };
      const request: (typeof open)[number] = {
        work: () => {
          const luck = healthy ? 9 : random(10);
          const code = luck === 0 ? "marks-full" : luck < 3 ? "unreachable" : luck === 3 ? "server" : null;
          // Without an answer nobody knows whether it was done.
          const done = !code || (code !== "marks-full" && random(2) === 1);
          const found = done ? result() : undefined;
          request.answer = () => {
            log.push(`    ${[method, path, mark].filter(Boolean).join(" ")}: ${done ? "done" : "not done"}, ${code ?? "answered"}`);
            if (method !== "GET" && code !== "marks-full") lost[code ? "add" : "delete"](id);
            if (code) reject(new ApiError(code));
            else resolve(found as T);
          };
        },
        answer: () => undefined,
      };
      open.push(request);
    });
  /** Takes one of the open requests a step further. */
  async function advance(): Promise<void> {
    const request = open[random(open.length)];
    if (request?.work) {
      request.work();
      request.work = null;
    } else if (request) {
      open.splice(open.indexOf(request), 1);
      request.answer();
      await settle();
    }
  }

  // --- The person ---

  const troubles = new Troubles();
  const saver = new Saver(api);
  // In every other game some movies were skipped at an earlier visit.
  const kept = new Set(seed % 2 ? [] : [1, 2, 5, 9]);
  const deck = new Deck(api, saver, troubles, { all: () => [...kept], add: (id) => kept.add(id), remove: (id) => kept.delete(id) });
  /** The mark that each movie should have after the last thing that was done with it: this one, or what it had before the deck. */
  const wishes = new Map<number, Mark | null | "before">();
  /** The marks that were made on another page. "unsure" is one that failed there. */
  const elsewhere = new Map<number, Mark | null | "unsure">();
  /** The movies whose mark was changed on another device since anything was done with them here. */
  const foreign = new Set<number>();
  /** How many of the changes on another page are on their way. */
  const away = new Map<number, number>();
  const skipped = new Set<number>();
  /** The movies that Undo brought back, with whatever mark they had before. */
  const undone = new Set<number>();
  /** The movie that Undo has to bring back now. It is null when that is an older one, or can't be told. */
  let latest: number | null = null;
  /** The movies with a failure that the page doesn't say any more, or that isn't the deck's to tell. */
  const letGo = new Set<number>();
  const wishOf = (id: number) => {
    const wish = wishes.get(id) ?? "before";
    if (wish !== "before") return wish;
    return foreign.has(id) ? "unsure" : (elsewhere.get(id) ?? null);
  };

  const actions: Record<string, () => void> = {
    mark() {
      if (!deck.card) return;
      const [{ id }, mark] = [deck.card, KINDS[random(3)] as Mark];
      log.push(`mark ${id} ${mark}`);
      wishes.set(id, mark);
      undone.delete(id);
      letGo.delete(id);
      latest = id;
      deck.mark(mark);
    },
    rate() {
      if (!deck.asking) return;
      const [{ id }, opinion] = [deck.asking, OPINIONS[random(3)] ?? "liked"];
      log.push(`say what they thought of ${id}: ${opinion}`);
      // It is on top of the mark, and Undo takes back both. The page can't know of a change on another device.
      if (!foreign.has(id)) expect(wishes.get(id), say("the page asks about a movie that wasn't seen")).toBe("seen");
      wishes.set(id, opinion);
      deck.rate(opinion);
    },
    skip() {
      if (!deck.card) return;
      const { id } = deck.card;
      log.push(`skip ${id}`);
      // A mark that could not be saved is settled by this. When its answer got lost, it is taken back quietly.
      if (wishes.has(id)) wishes.set(id, "before");
      if (lost.has(id)) letGo.add(id);
      skipped.add(id);
      latest = id;
      deck.skip();
    },
    undo() {
      if (!deck.canUndo) return;
      deck.undo();
      const { id } = deck.card as Movie;
      log.push(`undo ${id}`);
      // A mark that could not be saved is none to take back.
      if (latest !== null && !troubles.of(latest) && !letGo.has(latest)) expect(id, say("Undo takes back something older")).toBe(latest);
      latest = null;
      undone.add(id);
      if (!skipped.delete(id)) wishes.set(id, "before");
    },
    again() {
      log.push("try again");
      for (const { about, mark } of troubles.all) if (!mark) undone.add(Number(about));
      latest = null;
      troubles.retry();
    },
    dismiss() {
      log.push("dismiss");
      for (const { about } of troubles.all) letGo.add(Number(about));
      troubles.clear();
    },
    renew() {
      log.push("other friends");
      deck.renew();
    },
    genre() {
      log.push("another genre");
      void deck.choose(random(2) ? 1 : null);
    },
    elsewhere() {
      const [id, mark] = [1 + random(MOVIES), [...KINDS, null][random(4)] as Mark | null];
      log.push(`on another page: ${id} ${mark}`);
      wishes.set(id, mark);
      undone.delete(id);
      foreign.delete(id);
      if (latest === id) latest = null;
      away.set(id, (away.get(id) ?? 0) + 1);
      troubles.settle(id);
      const back = (now: Mark | null | "unsure") => {
        elsewhere.set(id, now);
        away.set(id, (away.get(id) ?? 1) - 1);
        if (!away.get(id)) away.delete(id);
      };
      const saved = saver.set(id, mark);
      deck.follow(id, mark, saved);
      saved.then(
        () => {
          back(mark);
          troubles.settle(id);
        },
        () => {
          back("unsure");
          if (wishes.get(id) === mark) wishes.set(id, "before");
        },
      );
    },
    device() {
      const [id, mark] = [1 + random(MOVIES), [...KINDS, null][random(4)] as Mark | null];
      log.push(`on another device: ${id} ${mark}`);
      if (mark) marks.set(id, mark);
      else marks.delete(id);
      // The page can't know, so all that counts is what is done here after this.
      wishes.set(id, "before");
      foreign.add(id);
    },
  };
  const names = ["mark", "mark", "mark", "mark", "rate", "rate", "rate", "skip", "skip", "undo", "undo", "again", "dismiss", "renew", "genre", "elsewhere", "device"];

  // --- What has to be true ---

  const state = () => JSON.stringify([deck.cards.map(({ id }) => id), deck.canUndo, deck.over, deck.error !== null]);
  /** What the page shows. It draws that when the deck says so, and after asking the deck itself. */
  let drawn = "";
  const draw = () => void (drawn = state());

  function check(): void {
    expect(drawn, say("the page doesn't show what the deck holds")).toBe(state());
    const ids = deck.cards.map(({ id }) => id);
    const told = (id: number) => troubles.of(id) !== undefined || letGo.has(id) || away.has(id) || wishOf(id) === "unsure";
    expect(new Set(ids).size, say("a movie is there twice")).toBe(ids.length);
    for (const id of ids) {
      expect(skipped.has(id), say(`movie ${id} is back after its skip`)).toBe(false);
      if (!told(id) && !undone.has(id)) expect(wishOf(id), say(`movie ${id} is back after its mark`)).toBeNull();
    }
    // The page speaks only of the last thing that was done with a movie.
    for (const { about, mark } of troubles.all) if (wishOf(Number(about)) !== "unsure") expect(mark, say(`what the page says of movie ${about}`)).toBe(wishOf(Number(about)));
    if (open.length) return;
    for (const { about, mark } of troubles.all) if (!mark && !lost.has(Number(about)) && !foreign.has(Number(about))) expect(marks.has(Number(about)), say(`the page says that movie ${about} still has a mark`)).toBe(true);
    for (const id of wishes.keys()) if (!told(id)) expect(marks.get(id) ?? null, say(`the API's mark of movie ${id}`)).toBe(wishOf(id));
  }

  deck.onChange = draw;
  void deck.fill();
  draw();
  for (let step = 0; step < 40; step += 1) {
    if (open.length && random(5) < 3) await advance();
    else {
      actions[names[random(names.length)] as string]?.();
      await settle();
    }
    check();
  }

  // In the end all is well at the API, and the person tries everything again and skips the rest.
  healthy = true;
  log.push("all is well again");
  for (let round = 0; round < 100 && !(deck.over && deck.genre === null && !deck.card && !open.length && !troubles.all.length); round += 1) {
    while (open.length) await advance();
    check();
    if (troubles.all.length) actions.again?.();
    else if (deck.card) actions.skip?.();
    else if (deck.genre !== null) void deck.choose(null);
    else {
      void deck.fill();
      draw();
    }
    await settle();
  }
  expect(troubles.all, say("something is still not saved")).toEqual([]);
  expect(deck.over, say("the deck doesn't end")).toBe(true);
  check();
  // Every movie was dealt, or has a mark.
  for (let id = 1; id <= MOVIES; id += 1) if (!marks.has(id) && !letGo.has(id) && wishOf(id) !== "unsure") expect(skipped.has(id), say(`movie ${id} never came`)).toBe(true);
}

it("R5, R6, R7, E1: whatever happens, the API has what the person did last, or the page says that it doesn't", async () => {
  for (let seed = 1; seed <= 1_000; seed += 1) await play(seed);
});
