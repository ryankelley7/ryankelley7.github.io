// A stand-in for the API, for the tests of the page: the contract in SPEC.md, kept in memory, with
// answers that can be made to fail or wait. What the real API does is checked in tests/acceptance/.
import type { IncomingMessage, ServerResponse } from "node:http";
import { type Card, type Genre, type Kind, kindOf, type Known, type Mark, type Movie, type Named, opinionOf, type Places } from "../src/api";

export const GENRES: Genre[] = [
  { id: 35, name: "Comedy" },
  { id: 18, name: "Drama" },
  { id: 37, name: "Western" },
];
/** Too long for the card. */
export const LONG = "A lighthouse keeper finds a door in the sea. ".repeat(12).trim();
export const NOWHERE: Places = { stream: [], rent: [], link: null };

export interface Person extends Known {
  email: string;
  invite: string;
  friends: Set<string>;
  /** The ids of those who ask to be friends, the newest last, and of those whom this person has asked. */
  requests: Set<string>;
  asked: Set<string>;
  /** The newest mark is last. */
  marks: Map<number, Mark>;
  /** Null for someone who was never asked. */
  taste: { genres: number[] } | null;
}

export interface Party {
  id: string;
  host: Person;
  /** Everyone in it but the host. */
  others: Set<Person>;
  /** Whether anybody ever joined it. */
  joined: boolean;
  invite: string;
  ends: string;
}

interface Sent {
  mark?: Mark;
  name?: string;
  username?: string;
  id?: string;
  invite?: string;
  genres?: number[];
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
  /** The newest one is first. */
  readonly parties: Party[] = [];
  /** The movies that come from another one of the person's own. */
  readonly because = new Map<number, Card["because"]>();
  /** Every request that came in, such as "PUT /marks/7 want". */
  readonly requests: string[] = [];
  private readonly failures = new Map<string, Failure>();
  private readonly waits = new Map<string, { until: Promise<void>; once: boolean }>();
  private invites = 0;
  private started = 0;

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

  /** Adds someone who has joined, and who has skipped the questions about their taste. */
  join(name: string, ...friends: Person[]): Person {
    const id = name.toLowerCase();
    const person: Person = { id, name, email: `${id}@example.com`, invite: `LINK-${(this.invites += 1)}`, friends: new Set(), requests: new Set(), asked: new Set(), marks: new Map(), taste: { genres: [] } };
    this.people.push(person);
    for (const friend of friends) this.connect(person, friend);
    return person;
  }

  connect(one: Person, two: Person): void {
    for (const [mine, other] of [[one, two.id], [two, one.id]] as const) {
      mine.friends.add(other);
      mine.requests.delete(other);
      mine.asked.delete(other);
    }
  }

  /** Lets one person ask another to be friends. */
  ask(from: Person, to: Person): void {
    from.asked.add(to.id);
    to.requests.add(from.id);
  }

  /** Starts a party that these people have joined. */
  start(host: Person, ...others: Person[]): Party {
    const party: Party = { id: `party${(this.started += 1)}`, host, others: new Set(others), joined: others.length > 0, invite: `LINK-${(this.invites += 1)}`, ends: new Date(Date.now() + 86_400_000).toISOString() };
    this.parties.unshift(party);
    return party;
  }

  end(party: Party): void {
    this.parties.splice(this.parties.indexOf(party), 1);
  }

  mark(person: Person, mark: Mark, ...ids: number[]): void {
    for (const id of ids) {
      const before = person.marks.get(id);
      // An opinion on a movie that was seen leaves it in its place.
      if (!before || kindOf(before) !== "seen" || kindOf(mark) !== "seen") person.marks.delete(id);
      person.marks.set(id, mark);
    }
  }

  /** The person's marks as an object, for comparing. */
  marksOf = (person: Person) => Object.fromEntries(person.marks);

  /** Makes every request that starts with this fail, such as "PUT /marks", until it is mended. A space at the end stands for the end of the address. */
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
    const body = (text ? JSON.parse(text) : {}) as Sent;
    const url = new URL(request.url ?? "/", "http://api.test");
    const [method, path] = [request.method ?? "GET", url.pathname.replace("/api", "")];
    this.requests.push([method, path + url.search, body.mark].filter(Boolean).join(" "));
    const matching = <T>(all: Map<string, T>) => [...all].find(([start]) => `${method} ${path} `.startsWith(start)) ?? [];
    const work = (): [status: number, answer?: unknown] => {
      try {
        const answer = this.answer(method, path.split("/").slice(1).map(decodeURIComponent), url.searchParams, request.headers.authorization?.replace("Bearer ", "") ?? "", body);
        return answer === undefined ? [204] : [method === "POST" && ["/me", "/parties"].includes(path) ? 201 : 200, answer];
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

  private answer(method: string, [part, id = "", action]: string[], query: URLSearchParams, email: string, body: Sent): unknown {
    if (!email) refuse(401, "sign-in");
    const me = this.people.find((person) => person.email === email);
    const named = ({ id, name }: Person): Named => ({ id, name });
    const known = ({ id, name, username }: Person): Known => ({ id, name, ...(username ? { username } : {}) });
    const account = (person: Person) => {
      const [requests, asked] = [[...person.requests].reverse(), [...person.asked]].map((ids) => ids.flatMap((id) => this.people.filter((other) => other.id === id).map(known)));
      return { ...known(person), invite: person.invite, friends: this.friendsOf(person).map(named), ...(requests?.length ? { requests } : {}), ...(asked?.length ? { asked } : {}), ...(person.taste ? { taste: person.taste } : {}) };
    };
    const partyOf = (code: string) => this.parties.find(({ invite }) => invite === code);
    const from = (code: string) => this.people.find(({ invite }) => invite === code) ?? partyOf(code)?.host ?? (refuse(404, "invite-invalid") as never);

    /** Lets someone into this party, which holds 10 people. */
    const enter = (party: Party, person: () => Person) => {
      if (party.others.size >= 9 && !(me && party.others.has(me))) refuse(409, "party-full");
      const joined = person();
      if (joined !== party.host) {
        party.others.add(joined);
        party.joined = true;
      }
      return joined;
    };
    /** The username that was sent, unless somebody else has it. */
    const free = (username = "") => {
      const name = username.toLowerCase().replace(/^@/, "");
      if (!/^[a-z0-9_]{3,20}$/.test(name)) refuse(400, "bad-username");
      if (this.people.some((person) => person !== me && person.username === name)) refuse(409, "username-taken");
      return name;
    };

    if (method === "POST" && part === "me" && !id) {
      if (me) refuse(409, "already-joined");
      const [friend, party] = [body.invite ? from(body.invite) : null, partyOf(body.invite ?? "")];
      const name = body.name?.trim() ?? "";
      if (!name || name.length > 30) refuse(400, "bad-name");
      const username = body.username ? { username: free(body.username) } : {};
      const join = () => Object.assign(this.join(name, ...(friend && !party ? [friend] : [])), { email, taste: null, ...username });
      return account(party ? enter(party, join) : join());
    }
    if (method === "GET" && part === "invites") {
      const [person, party] = [from(id), partyOf(id)];
      return { ...named(person), relation: person === me ? "self" : me?.friends.has(person.id) ? "friend" : "none", ...(party ? { party: { id: party.id, joined: person === me || (me !== undefined && party.others.has(me)) } } : {}) };
    }
    if (!me) return refuse(403, "invite-needed");

    const friend = (id: string) => this.friendsOf(me).find((person) => person.id === id) ?? (refuse(404, "not-found") as never);
    const movie = () => this.movies.find((movie) => movie.id === Number(id)) ?? (refuse(404, "not-found") as never);
    const list = (person: Person, kind: Kind) => [...person.marks].reverse().flatMap(([id, mark]) => (kindOf(mark) === kind ? [this.details(id)] : []));
    const judged = (movie: Movie) => {
      const opinion = opinionOf(me.marks.get(movie.id));
      return opinion ? { ...movie, opinion } : movie;
    };
    const isIn = (party: Party) => party.host === me || party.others.has(me);
    const party = (id: string) => this.parties.find((party) => party.id === id && isIn(party)) ?? (refuse(404, "not-found") as never);
    /** The others in it, by name. */
    const company = ({ host, others }: Party) => [host, ...others].filter((other) => other !== me).sort((one, two) => one.name.localeCompare(two.name));
    const shown = (party: Party) => ({ id: party.id, host: known(party.host), others: company(party).map(known), ends: party.ends, ...(party.host === me ? { invite: party.invite } : {}) });
    const common = (party: Party) => (company(party).length ? this.matches([me, ...company(party)]) : { matches: [], almost: [] });
    switch (`${method} ${part}`) {
      case "GET me":
        return account(me);
      case "POST me":
        me.invite = `LINK-${(this.invites += 1)}`;
        return { invite: me.invite };
      case "POST invites": {
        const [person, joined] = [from(id), partyOf(id)];
        if (joined) enter(joined, () => me);
        else if (person === me) refuse(409, "own-invite");
        else this.connect(me, person);
        return { ...named(person), ...(joined ? { party: joined.id } : {}) };
      }
      case "POST requests": {
        if (action === "accept") {
          const other = this.people.find((person) => person.id === id && me.requests.has(id) && person.asked.has(me.id)) ?? (refuse(404, "not-found") as never);
          this.connect(me, other);
          return named(other);
        }
        const other = this.people.find((person) => (body.id ? person.id === body.id && this.parties.some((party) => isIn(party) && company(party).includes(person)) : person.username === body.username)) ?? (refuse(404, "not-found") as never);
        if (other === me) refuse(409, "own-username");
        if (other.asked.has(me.id)) this.connect(me, other);
        else if (!me.friends.has(other.id)) this.ask(me, other);
        return { ...known(other), relation: me.friends.has(other.id) ? "friend" : "asked" };
      }
      case "DELETE requests":
        // Somebody whose request was turned down isn't told.
        if (!me.requests.delete(id) && me.asked.delete(id)) this.people.find((person) => person.id === id)?.requests.delete(me.id);
        return undefined;
      case "PUT me":
        if (id === "username") {
          me.username = free(body.username);
          return { username: me.username };
        }
        me.taste = { genres: body.genres ?? [] };
        return me.taste;
      case "GET starters": {
        const names = GENRES.filter(({ id }) => query.get("genres")?.split(",").includes(String(id))).map(({ name }) => name);
        const skipped = query.get("skip")?.split(",");
        const left = this.movies.filter(({ id }) => !me.marks.has(id) && !skipped?.includes(String(id)));
        return { movies: [...left.filter(({ genres }) => names.includes(genres[0] ?? "")), ...left.filter(({ genres }) => !names.includes(genres[0] ?? ""))].slice(0, 12) };
      }
      case "GET parties": {
        if (!id) return { parties: this.parties.filter(isIn).map(shown) };
        const found = party(id);
        if (action === "news") return { others: company(found).map(known), matches: common(found).matches.map(({ id }) => id) };
        return { ...shown(found), ...common(found) };
      }
      case "POST parties":
        return shown(this.parties.find(({ host, joined }) => host === me && !joined) ?? this.start(me));
      case "DELETE parties": {
        const found = this.parties.find((party) => party.id === id && isIn(party));
        if (found?.host === me) this.end(found);
        else found?.others.delete(me);
        return undefined;
      }
      case "GET friends": {
        const person = friend(id);
        const mine = new Set(list(me, "seen").map(({ id }) => id));
        return { ...named(person), want: list(person, "want"), seen: list(person, "seen"), bothSeen: list(person, "seen").filter(({ id }) => mine.has(id)) };
      }
      case "DELETE friends": {
        const other = this.people.find((person) => person.id === id);
        me.friends.delete(id);
        other?.friends.delete(me.id);
        // They are in no party together any more. Whoever started one stays in it, and its old link is known to both.
        for (const party of this.parties) {
          if (!other || !isIn(party) || !company(party).includes(other)) continue;
          party.others.delete(party.host === me ? other : me);
          party.invite = `LINK-${(this.invites += 1)}`;
        }
        return undefined;
      }
      case "GET genres":
        return { genres: GENRES };
      case "GET deck": {
        const skip = new Set((query.get("skip") ?? "").split(",").map(Number));
        const genre = GENRES.find(({ id }) => id === Number(query.get("genre")))?.name;
        const together = query.get("party");
        const found = together ? party(together) : null;
        const others = found ? company(found) : this.friendsOf(me);
        const wanted = new Set(others.flatMap((person) => list(person, "want").map(({ id }) => id)));
        const out = new Set((found ? others : []).flatMap((person) => [...person.marks].flatMap(([id, mark]) => (mark === "want" ? [] : [id]))));
        const left = this.movies.filter(({ id, genres }) => !me.marks.has(id) && !out.has(id) && !skip.has(id) && (!genre || genres.includes(genre)));
        const cards = left.map((movie) => ({ ...movie, ...((!found || !others.length) && this.because.has(movie.id) ? { because: this.because.get(movie.id) } : {}) }));
        return { movies: [...cards.filter(({ id }) => wanted.has(id)), ...cards.filter(({ id }) => !wanted.has(id))].slice(0, 10) };
      }
      case "GET search":
        return { movies: this.movies.filter(({ title }) => title.toLowerCase().includes((query.get("q") ?? "").toLowerCase())).map((movie) => ({ ...judged(movie), mark: me.marks.has(movie.id) ? kindOf(me.marks.get(movie.id) as Mark) : null })) };
      case "GET marks":
        return { want: list(me, "want"), seen: list(me, "seen").map(judged), no: list(me, "no") };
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
      .filter(({ marks }) => marks.includes("want") && marks.includes(undefined) && marks.every((mark) => !mark || mark === "want"))
      .map(({ movie, marks }) => ({ movie, wantedBy: group.filter((_, index) => marks[index] === "want").map(({ id, name }) => ({ id, name })) }))
      .sort((one, two) => two.wantedBy.length - one.wantedBy.length || best(one, two));
    return { matches: matches.map(({ movie }) => this.details(movie.id)), almost: almost.map(({ movie, wantedBy }) => ({ movie: this.details(movie.id), wantedBy })) };
  }
}
