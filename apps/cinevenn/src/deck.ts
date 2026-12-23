import type { Api, Mark, Movie } from "./api";
import { notSaved } from "./notices";
import type { Saver } from "./saver";
import type { Troubles } from "./troubles";

/** What the person did last on the Swipe page: a mark, or a skip when `mark` is null. */
interface Step {
  movie: Movie;
  mark: Mark | null;
  /** Whether the API has the mark. */
  saved: boolean;
  /** The mark the movie had before, known once this one is saved. */
  before: Mark | null;
}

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
  private readonly skipped = new Set<number>();
  /** The movies whose marks are on their way to the API. */
  private readonly saving = new Set<number>();
  /** The movies marked since the last request for more, which its answer can still hold. */
  private readonly marked = new Set<number>();
  private request = 0;
  private loading = false;

  constructor(
    private readonly api: Api,
    private readonly saver: Saver,
    private readonly troubles: Troubles,
  ) {}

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
        const fresh = movies.filter(({ id }) => !this.has(id) && !this.skipped.has(id) && !this.marked.has(id));
        this.cards.push(...fresh);
        added = fresh.length;
        this.over = movies.length === 0;
      }
    } catch (error) {
      if (request !== this.request) return;
      this.error = error;
    }
    this.loading = false;
    this.onChange?.();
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
    this.take(movie);
    this.skipped.add(movie.id);
    this.last = { movie, mark: null, saved: false, before: null };
    void this.fill();
    this.onChange?.();
  }

  /** Takes back the last mark or skip. */
  undo(): void {
    if (this.last) this.takeBack(this.last);
  }

  /** Follows a change of a mark on another page. A movie that is marked there is left out here. */
  changed(id: number, mark: Mark | null): void {
    // Undo would put back what was there before that change.
    if (this.last?.movie.id === id) this.last = null;
    if (mark) {
      this.marked.add(id);
      this.remove(id);
    } else this.over = false; // This movie can be dealt again.
    this.goOn();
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
    // What the API can't know: the movies that were skipped or wait here, and marks still on their way.
    const skip = [...new Set([...this.skipped, ...this.saving, ...this.cards.map(({ id }) => id)])];
    const query = new URLSearchParams({ ...(this.genre === null ? {} : { genre: String(this.genre) }), ...(skip.length ? { skip: skip.join(",") } : {}) });
    return (await this.api<{ movies: Movie[] }>("GET", `/deck?${query}`)).movies;
  }

  private remove(id: number): void {
    this.cards = this.cards.filter((card) => card.id !== id);
    this.returned = this.returned.filter((movie) => movie.id !== id);
  }

  /** Takes a movie off the deck. Whatever was wrong with it is settled by what happens next. */
  private take({ id }: Movie): void {
    this.remove(id);
    this.troubles.settle(id);
  }

  private save(movie: Movie, mark: Mark): void {
    const step: Step = { movie, mark, saved: false, before: null };
    this.take(movie);
    this.last = step;
    this.marked.add(movie.id);
    this.saving.add(movie.id);
    this.saver
      .run(async () => {
        // Noted here and not once this has settled, because an Undo that waits behind it runs first.
        step.before = await this.saver.send(movie.id, mark);
        step.saved = true;
      })
      .catch((error: unknown) => this.putBack(step, mark, error))
      .finally(() => this.saving.delete(movie.id));
    void this.fill();
    this.onChange?.();
  }

  /** The mark was not saved, so its movie goes back to the front. */
  private putBack(step: Step, mark: Mark, error: unknown): void {
    const { movie } = step;
    if (this.last === step) this.last = null;
    // Undo has brought it back already, and nothing is left to save.
    if (this.has(movie.id)) return;
    this.marked.delete(movie.id);
    this.returned.push(movie);
    const back = new Set(this.returned.map(({ id }) => id));
    this.cards = [...this.returned, ...this.cards.filter(({ id }) => !back.has(id))];
    this.troubles.add({ movie, words: notSaved(movie, mark, error), retry: () => this.save(movie, mark) });
    this.onChange?.();
  }

  private takeBack(step: Step): void {
    const { movie } = step;
    this.last = null;
    this.take(movie);
    this.skipped.delete(movie.id);
    this.marked.delete(movie.id);
    this.cards = [movie, ...this.cards];
    this.onChange?.();
    if (step.mark === null) return;
    this.saver
      .run(async () => {
        // A mark that could not be saved leaves nothing to take back.
        if (step.saved) await this.saver.send(movie.id, step.before);
      })
      .catch((error: unknown) => {
        // The mark is still there, so the movie goes again, unless the person has marked it anew.
        if (!step.saved || !this.has(movie.id)) return;
        this.changed(movie.id, step.mark);
        this.last ??= step;
        this.troubles.add({ movie, words: notSaved(movie, step.before, error), retry: () => this.takeBack(step) });
        this.onChange?.();
      });
  }
}
