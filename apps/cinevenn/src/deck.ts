import { type Api, codeOf, type Mark, type Movie } from "./api";
import { notSaved } from "./notices";
import type { Skips } from "./remembered";
import type { Saver } from "./saver";
import type { Troubles } from "./troubles";

/** What the person did last on the Swipe page: a mark, or a skip when `mark` is null. */
interface Step {
  movie: Movie;
  mark: Mark | null;
}

/** A change of a movie's mark: a new one, or null when one is taken back. */
interface Change {
  id: number;
  mark: Mark | null;
}

/** What is known about the mark of a movie that was marked here. */
interface Known {
  /** The mark it had before that, such as one from another device. Taking a mark back leads to this one. */
  before: Mark | null;
  /** What the API may have now: first what it told last, then every change since that got no clear answer. */
  now: (Mark | null)[];
  /** The last change that was made here. */
  last: Change | null;
}

/** After these the API may have made the change all the same. After any other error it hasn't. */
const UNCLEAR = ["unreachable", "server"];

/** With fewer movies than this left, the next ones are fetched. */
const LOW = 8;

/** The movies to swipe through. It knows what to show, and nothing about how the page shows it. */
export class Deck {
  /** The movies to come. The first one is showing. */
  cards: Movie[] = [];
  genre: number | null = null;
  /** There are no more movies, or no more of this genre. */
  over = false;
  /** Why no more movies could be fetched. */
  error: unknown = null;
  /** Called after every change. It is set for as long as a page shows the deck. */
  onChange: (() => void) | null = null;

  private last: Step | null = null;
  /** The movies at the front whose marks could not be saved, in the order they were marked. */
  private returned: Movie[] = [];
  /** The movies skipped at this visit. They don't come back before the next one. */
  private readonly skipped = new Set<number>();
  /** The movies skipped at earlier visits. They come after all others. */
  private readonly earlier: ReadonlySet<number>;
  /** There are no others left, so it is their turn. */
  private lastCall = false;
  /** The changes on their way to the API. */
  private readonly changes = new Set<Change>();
  private readonly known = new Map<number, Known>();
  /** The movies marked since the last request for more, which its answer can still hold. */
  private readonly marked = new Set<number>();
  private request = 0;
  private loading = false;
  /** A movie lost its mark since the last request for more, whose answer can't know that. */
  private reopened = false;

  constructor(
    private readonly api: Api,
    private readonly saver: Saver,
    private readonly troubles: Troubles,
    private readonly skips: Skips,
  ) {
    this.earlier = new Set(skips.all());
  }

  get card(): Movie | null {
    return this.cards[0] ?? null;
  }

  get canUndo(): boolean {
    return this.last !== null;
  }

  /** Fetches more movies when only a few are left. */
  async fill(): Promise<void> {
    if (this.loading || this.over || this.cards.length >= LOW) return;
    this.loading = true;
    this.error = null;
    const request = (this.request += 1);
    try {
      for (let added = 0; !added && !this.over; ) {
        const movies = await this.next();
        if (request !== this.request) return;
        for (const movie of movies) added += Number(this.deal(movie));
        if (movies.length || this.reopened) continue;
        if (this.earlier.size && !this.lastCall) this.lastCall = true;
        else this.over = true;
      }
    } catch (error) {
      if (request !== this.request) return;
      this.error = error;
    }
    this.loading = false;
    this.onChange?.();
  }

  /** Takes a movie from the API into the deck, unless something was done with it since it was asked for. */
  private deal(movie: Movie): boolean {
    const { id } = movie;
    if (this.has(id) || this.skipped.has(id) || this.marked.has(id)) return false;
    // It has no mark, whatever was known or said about that before.
    this.known.delete(id);
    if (this.troubles.of(id)?.mark === null) this.troubles.settle(id);
    this.cards.push(movie);
    return true;
  }

  /** Starts over with this genre, or with all of them. */
  choose(genre: number | null): Promise<void> {
    this.genre = genre;
    this.restart();
    const filled = this.fill();
    this.onChange?.();
    return filled;
  }

  /** Deals anew, because what friends want comes first and there are other friends now. The movie that is showing stays. */
  renew(): void {
    const showing = this.onChange ? this.cards.slice(0, 1) : [];
    this.restart();
    this.cards = showing;
    this.goOn();
  }

  /** Forgets the movies to come, so that the next time it is filled it gets new ones. */
  private restart(): void {
    this.cards = [];
    this.returned = [];
    this.over = false;
    this.lastCall = false;
    this.error = null;
    this.loading = false;
    this.request += 1;
  }

  mark(mark: Mark): void {
    if (this.card) this.save(this.card, mark);
  }

  skip(): void {
    const movie = this.card;
    if (!movie) return;
    this.remove(movie.id);
    this.skipped.add(movie.id);
    this.skips.add(movie.id);
    this.last = { movie, mark: null };
    this.letGo(movie);
    void this.fill();
    this.onChange?.();
  }

  /** Takes back the last mark or skip. */
  undo(): void {
    if (this.last) this.takeBack(this.last);
  }

  /** Follows a change that another page makes now. It comes on top of whatever was done with that movie here. */
  follow(id: number, mark: Mark | null, saved: Promise<unknown>): void {
    if (this.last?.movie.id === id) this.last = null;
    this.known.delete(id);
    saved.then(
      () => this.changed(id, mark),
      () => undefined,
    );
    this.onChange?.();
  }

  /** Another page has saved this. A movie that is marked now is left out here. */
  private changed(id: number, mark: Mark | null): void {
    const known = this.known.get(id);
    if (known) {
      // It was marked here in the meantime, and that comes on top.
      known.before = mark;
      known.now = [mark];
      return;
    }
    if (this.last?.movie.id === id) this.last = null;
    if (mark) {
      this.marked.add(id);
      this.remove(id);
    } else this.reopen();
    this.goOn();
  }

  /** A movie has no mark any more, so it can be dealt again. */
  private reopen(): void {
    this.over = false;
    this.lastCall = false;
    this.reopened = true;
  }

  /** After a change from another page. The page that shows the deck may need the next movies. */
  private goOn(): void {
    if (this.onChange) void this.fill();
    this.onChange?.();
  }

  private has(id: number): boolean {
    return this.cards.some((card) => card.id === id);
  }

  private async next(): Promise<Movie[]> {
    this.marked.clear();
    this.reopened = false;
    // What the API can't know: the movies that were skipped or wait here, and marks still on their way.
    const skip = [...new Set([...this.skipped, ...(this.lastCall ? [] : this.earlier), ...[...this.changes, ...this.cards].map(({ id }) => id)])];
    const query = new URLSearchParams({ ...(this.genre === null ? {} : { genre: String(this.genre) }), ...(skip.length ? { skip: skip.join(",") } : {}) });
    return (await this.api<{ movies: Movie[] }>("GET", `/deck?${query}`)).movies;
  }

  private remove(id: number): void {
    this.cards = this.cards.filter((card) => card.id !== id);
    this.returned = this.returned.filter((movie) => movie.id !== id);
  }

  private save(movie: Movie, mark: Mark): void {
    const step: Step = { movie, mark };
    this.remove(movie.id);
    this.troubles.settle(movie.id);
    this.last = step;
    this.marked.add(movie.id);
    this.send({ id: movie.id, mark }, (error) => this.putBack(step, mark, error));
    void this.fill();
    this.onChange?.();
  }

  /** The mark was not saved, so its movie goes back to the front. */
  private putBack(step: Step, mark: Mark, error: unknown): void {
    const { movie } = step;
    if (this.last === step) this.last = null;
    this.returned.push(movie);
    const back = new Set(this.returned.map(({ id }) => id));
    this.cards = [...this.returned, ...this.cards.filter(({ id }) => !back.has(id))];
    this.troubles.add({ about: movie.id, mark, words: notSaved(movie, mark, error), retry: () => this.save(movie, mark) });
    this.onChange?.();
  }

  private takeBack(step: Step): void {
    const { movie, mark } = step;
    if (this.last === step) this.last = null;
    this.remove(movie.id);
    this.skipped.delete(movie.id);
    if (!mark && !this.earlier.has(movie.id)) this.skips.remove(movie.id);
    this.cards = [movie, ...this.cards];
    if (mark) {
      this.troubles.settle(movie.id);
      this.restore(movie, step);
    }
    this.onChange?.();
  }

  /**
   * A skipped movie has no mark from here. One that could not be saved is settled by the skip, but it has to
   * go when it is there all the same, because only the answer got lost.
   */
  private letGo(movie: Movie): void {
    // The page still says that a mark could not be taken back, with a button that tries again.
    if (this.troubles.of(movie.id)?.mark === null) return;
    this.troubles.settle(movie.id);
    const known = this.known.get(movie.id);
    if (known && !(known.last && this.changes.has(known.last))) this.restore(movie, null);
  }

  /** Takes back the marks that were given here. `step` is the one that the person asks to take back. */
  private restore(movie: Movie, step: Step | null): void {
    const { id } = movie;
    this.send({ id, mark: null }, (error, { before, now }) => {
      // No mark ever got there.
      if (now.every((mark) => mark === before)) return;
      const there = now[0] !== before;
      // Nobody asked, and as far as anyone knows there is no mark.
      if (!step && !there) return;
      // The mark is still there, so the movie goes again.
      const goes = step && there && this.has(id);
      if (goes) {
        this.remove(id);
        // It can be taken back once more, unless the person has done something else since.
        this.last ??= step;
      }
      this.troubles.add({ about: movie.id, mark: before, words: notSaved(movie, before, error), retry: () => (goes ? this.takeBack(step) : this.restore(movie, step)) });
      this.onChange?.();
    });
  }

  /** Sends a change to the API after the ones before it. `failed` hears of an error, unless something else was done with the movie since. */
  private send(change: Change, failed: (error: unknown, known: Known) => void): void {
    const { id, mark } = change;
    const known = this.known.get(id) ?? { before: null, now: [null], last: null };
    this.known.set(id, known);
    known.last = change;
    this.changes.add(change);
    this.saver
      .run(async () => {
        const next = mark ?? known.before;
        // There is nothing to take back.
        if (!mark && known.now.every((other) => other === next)) return;
        try {
          const replaced = await this.saver.send(id, next);
          // A mark that nothing here explains comes from another device.
          if (mark && !known.now.includes(replaced)) known.before = replaced;
          known.now = [next];
        } catch (error) {
          if (UNCLEAR.includes(codeOf(error))) known.now = [...known.now, next];
          throw error;
        }
      })
      .finally(() => this.changes.delete(change))
      .then(
        () => {
          if (mark || this.has(id) || this.skipped.has(id)) return;
          this.reopen();
          this.goOn();
        },
        (error: unknown) => {
          if (this.known.get(id)?.last === change) failed(error, known);
        },
      );
  }
}
