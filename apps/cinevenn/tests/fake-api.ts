// A stand-in for the API, for the tests of the page: the contract in SPEC.md, kept in memory, with
// answers that can be made to fail or wait. What the real API does is checked in tests/acceptance/.
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Genre, Mark, Movie, Named, Places } from "../src/api";

export const GENRES: Genre[] = [
  { id: 35, name: "Comedy" },
  { id: 18, name: "Drama" },
  { id: 37, name: "Western" },
];
/** Too long for the card. */
export const LONG = "A lighthouse keeper finds a door in the sea. ".repeat(12).trim();
export const NOWHERE: Places = { stream: [], rent: [], link: null };

export interface Person extends Named {
  email: string;
  invite: string;
  friends: Set<string>;
  /** The newest mark is last. */
  marks: Map<number, Mark>;
}

/** Instead of the right answer: an error, or none at all. With `done` the API does what it is asked all the same. */
export type Failure = { status: number; error?: string; done?: true } | "silence";
export const DOWN: Failure = { status: 500 };
/** Only the answer gets lost. */
export const LOST: Failure = { status: 500, done: true };
export const NO_MOVIE_DATA: Failure = { status: 503, error: "movie-data" };

class Refusal extends Error {
  constructor(
    readonly status: number,
    readonly error: string,
  ) {
    super(error);
  }
}
const refuse = (status: number, error: string): never => {
  throw new Refusal(status, error);
};

export class FakeApi {
  readonly people: Person[] = [];
  /** The popular ones first. The rating goes up with the id, and only the last one is a Western. */
  readonly movies: Movie[];
  /** Movies whose details are missing right now. */
  readonly unknown = new Set<number>();
  readonly places = new Map<number, Places>();
  /** Every request that came in, such as "PUT /marks/7 want". */
  readonly requests: string[] = [];
  private readonly failures = new Map<string, Failure>();
  private readonly waits = new Map<string, { until: Promise<void>; once: boolean }>();
  private invites = 0;

  constructor(origin: string, count = 40) {
    this.movies = Array.from({ length: count }, (_, index) => {
      const id = index + 1;
      return {
        id,
        title: `Movie ${String(id).padStart(2, "0")}`,
        year: 1980 + id,
        poster: `${origin}/t/p/w500/${id}.svg`,
        genres: [id === count ? "Western" : id % 2 ? "Drama" : "Comedy"],
        overview: id === 1 ? LONG : `What happens in movie ${id}.`,
        rating: 5 + id / 10,
      };
    });
  }

  /** Adds someone who has joined. */
  join(name: string, ...friends: Person[]): Person {
    const id = name.toLowerCase();
    const person: Person = { id, name, email: `${id}@example.com`, invite: `LINK-${(this.invites += 1)}`, friends: new Set(), marks: new Map() };
    this.people.push(person);
    for (const friend of friends) this.connect(person, friend);
    return person;
  }

  connect(one: Person, two: Person): void {
    one.friends.add(two.id);
    two.friends.add(one.id);
  }

  mark(person: Person, mark: Mark, ...ids: number[]): void {
    for (const id of ids) {
      person.marks.delete(id);
      person.marks.set(id, mark);
    }
  }

  /** The person's marks as an object, for comparing. */
  marksOf = (person: Person) => Object.fromEntries(person.marks);

  /** Makes every request that starts with this fail, such as "PUT /marks", until it is mended. */
  break(start: string, failure: Failure = DOWN): void {
    this.failures.set(start, failure);
  }

  get isBroken(): boolean {
    return this.failures.size > 0;
  }

  mend(): void {
    this.failures.clear();
  }

  /**
   * Keeps back the answers to every request that starts with this. Call what it returns to let them go. What
   * is read was read when it was asked for, so a late answer can be out of date. A change is made only then.
   */
  hold(start: string, once = false): () => void {
    let release = () => undefined as void;
    const wait = { until: new Promise<void>((resolve) => (release = resolve)), once };
    this.waits.set(start, wait);
    return () => {
      if (this.waits.get(start) === wait) this.waits.delete(start);
      release();
    };
  }

  /** The same for only the next one of these requests. Those after it are answered at once. */
  holdNext = (start: string): (() => void) => this.hold(start, true);

  async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    let text = "";
    for await (const chunk of request) text += chunk;
    const body = (text ? JSON.parse(text) : {}) as { mark?: Mark; name?: string; invite?: string };
    const url = new URL(request.url ?? "/", "http://api.test");
    const [method, path] = [request.method ?? "GET", url.pathname.replace("/api", "")];
    this.requests.push([method, path + url.search, body.mark].filter(Boolean).join(" "));
    const matching = <T>(all: Map<string, T>) => [...all].find(([start]) => `${method} ${path}`.startsWith(start)) ?? [];
    const work = (): [status: number, answer?: unknown] => {
      try {
        const answer = this.answer(method, path.split("/").slice(1).map(decodeURIComponent), url.searchParams, request.headers.authorization?.replace("Bearer ", "") ?? "", body);
        return answer === undefined ? [204] : [method === "POST" && path === "/me" ? 201 : 200, answer];
      } catch (error) {
        if (!(error instanceof Refusal)) throw error;
        return [error.status, { error: error.error }];
      }
    };
    const early = method === "GET" && work();
    const [held, wait] = matching(this.waits);
    if (held && wait?.once) this.waits.delete(held);
    await wait?.until;
    const [, failure] = matching(this.failures);
    if (failure === "silence") return;
    if (failure?.done) work();
    const [status, answer] = failure ? [failure.status, failure.error && { error: failure.error }] : early || work();
    response.writeHead(status, { "content-type": "application/json" }).end(answer && JSON.stringify(answer));
  }

  private answer(method: string, [part, id = "", action]: string[], query: URLSearchParams, email: string, body: { mark?: Mark; name?: string; invite?: string }): unknown {
    if (!email) refuse(401, "sign-in");
    const me = this.people.find((person) => person.email === email);
    const named = ({ id, name }: Person): Named => ({ id, name });
    const account = (person: Person) => ({ ...named(person), invite: person.invite, friends: this.friendsOf(person).map(named) });
    const from = (code: string) => this.people.find(({ invite }) => invite === code) ?? (refuse(404, "invite-invalid") as never);

    if (method === "POST" && part === "me" && !id) {
      if (me) refuse(409, "already-joined");
      if (!body.invite && email !== "owner@example.com") refuse(403, "invite-needed");
      const friend = body.invite ? [from(body.invite)] : [];
      const name = body.name?.trim() ?? "";
      if (!name || name.length > 30) refuse(400, "bad-name");
      return account(Object.assign(this.join(name, ...friend), { email }));
    }
    if (method === "GET" && part === "invites") {
      const person = from(id);
      return { ...named(person), relation: person === me ? "self" : me?.friends.has(person.id) ? "friend" : "none" };
    }
    if (!me) return refuse(403, "invite-needed");

    const friend = (id: string) => this.friendsOf(me).find((person) => person.id === id) ?? (refuse(404, "not-found") as never);
    const movie = () => this.movies.find((movie) => movie.id === Number(id)) ?? (refuse(404, "not-found") as never);
    const list = (person: Person, mark: Mark) => [...person.marks].reverse().flatMap(([id, other]) => (other === mark ? [this.details(id)] : []));
    switch (`${method} ${part}`) {
      case "GET me":
        return account(me);
      case "POST me":
        me.invite = `LINK-${(this.invites += 1)}`;
        return { invite: me.invite };
      case "POST invites": {
        const person = from(id);
        if (action !== "accept" || person === me) refuse(409, "own-invite");
        this.connect(me, person);
        return named(person);
      }
      case "GET friends": {
        const person = friend(id);
        const mine = new Set(list(me, "seen").map(({ id }) => id));
        return { ...named(person), want: list(person, "want"), seen: list(person, "seen"), bothSeen: list(person, "seen").filter(({ id }) => mine.has(id)) };
      }
      case "DELETE friends":
        me.friends.delete(id);
        this.people.find((person) => person.id === id)?.friends.delete(me.id);
        return undefined;
      case "GET genres":
        return { genres: GENRES };
      case "GET deck": {
        const skip = new Set((query.get("skip") ?? "").split(",").map(Number));
        const genre = GENRES.find(({ id }) => id === Number(query.get("genre")))?.name;
        const wanted = new Set(this.friendsOf(me).flatMap((person) => list(person, "want").map(({ id }) => id)));
        const left = this.movies.filter(({ id, genres }) => !me.marks.has(id) && !skip.has(id) && (!genre || genres.includes(genre)));
        return { movies: [...left.filter(({ id }) => wanted.has(id)), ...left.filter(({ id }) => !wanted.has(id))].slice(0, 10) };
      }
      case "GET search":
        return { movies: this.movies.filter(({ title }) => title.toLowerCase().includes((query.get("q") ?? "").toLowerCase())).map((movie) => ({ ...movie, mark: me.marks.get(movie.id) ?? null })) };
      case "GET marks":
        return { want: list(me, "want"), seen: list(me, "seen"), no: list(me, "no") };
      case "PUT marks": {
        const before = me.marks.get(movie().id) ?? null;
        this.mark(me, body.mark as Mark, Number(id));
        return { before };
      }
      case "DELETE marks":
        me.marks.delete(Number(id));
        return undefined;
      case "GET matches":
        return this.matches([me, ...(query.get("with") ?? "").split(",").map(friend)]);
      case "GET movies":
        return this.places.get(movie().id) ?? NOWHERE;
    }
    throw new Error(`The API has no ${method} /${part}.`);
  }

  private friendsOf = (person: Person) => this.people.filter(({ id }) => person.friends.has(id));

  /** What the API answers for a movie it knows nothing about right now is its id, with everything else empty. */
  private details(id: number): Movie {
    const movie = this.movies.find((movie) => movie.id === id);
    if (movie && !this.unknown.has(id)) return movie;
    return { id, title: "", year: null, poster: null, genres: [], overview: "", rating: 0 };
  }

  private matches(group: Person[]) {
    const all = this.movies.map((movie) => ({ movie, marks: group.map(({ marks }) => marks.get(movie.id)) }));
    const best = (one: { movie: Movie }, two: { movie: Movie }) => two.movie.rating - one.movie.rating;
    const matches = all.filter(({ marks }) => marks.every((mark) => mark === "want")).sort(best);
    const almost = all
      .filter(({ marks }) => marks.includes("want") && marks.includes(undefined) && !marks.includes("seen") && !marks.includes("no"))
      .map(({ movie, marks }) => ({ movie, wantedBy: group.filter((_, index) => marks[index] === "want").map(({ id, name }) => ({ id, name })) }))
      .sort((one, two) => two.wantedBy.length - one.wantedBy.length || best(one, two));
    return { matches: matches.map(({ movie }) => this.details(movie.id)), almost: almost.map(({ movie, wantedBy }) => ({ movie: this.details(movie.id), wantedBy })) };
  }
}
