import type { Api, Mark, Movie } from "./api";
import type { Saver } from "./saver";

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
  /** The marks that could not be saved. Their movies are back, at the front. */
  unsaved: { movie: Movie; mark: Mark; error: unknown }[] = [];
  /** The mark that Undo could not take back. */
  notUndone: { movie: Movie; error: unknown } | null = null;

  private last: Step | null = null;
  private readonly skipped = new Set<number>();
  private readonly marked = new Set<number>();
  private readonly saving = new Set<number>();
  private request = 0;
  private loading = false;

  constructor(
    private readonly api: Api,
    private readonly saver: Saver,
    /** Called after every change. */
    private readonly changed: () => void,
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
    // What the API can't know: the movies skipped or waiting here, and marks still on their way.
    const skip = [...new Set([...this.skipped, ...this.saving, ...this.cards.map(({ id }) => id)])];
    const query = new URLSearchParams({ ...(this.genre === null ? {} : { genre: String(this.genre) }), ...(skip.length ? { skip: skip.join(",") } : {}) });
    try {
      const { movies } = await this.api<{ movies: Movie[] }>("GET", `/deck?${query}`);
      if (request !== this.request) return;
      const here = new Set(this.cards.map(({ id }) => id));
      const next = movies.filter(({ id }) => !here.has(id) && !this.skipped.has(id) && !this.marked.has(id));
      this.cards.push(...next);
      this.over = movies.length === 0;
      this.loading = false;
      if (!next.length && !this.over) {
        // Everything in the answer was marked while it was on its way.
        await this.saver.idle();
        return this.fill();
      }
    } catch (error) {
      if (request !== this.request) return;
      this.loading = false;
      this.error = error;
    }
    this.changed();
  }

  /** Starts over with this genre, or with all of them. */
  choose(genre: number | null): Promise<void> {
    this.genre = genre;
    this.cards = this.unsaved.map(({ movie }) => movie);
    this.over = false;
    this.loading = false;
    this.request += 1;
    const filled = this.fill();
    this.changed();
    return filled;
  }

  mark(mark: Mark): void {
    const movie = this.take();
    if (!movie) return;
    const step: Step = { movie, mark, saved: false, before: null };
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
    this.next();
  }

  skip(): void {
    const movie = this.take();
    if (!movie) return;
    this.skipped.add(movie.id);
    this.last = { movie, mark: null, saved: false, before: null };
    this.next();
  }

  /** Takes back the last mark or skip. */
  undo(): void {
    const step = this.last;
    if (!step) return;
    this.last = null;
    this.notUndone = null;
    const { movie } = step;
    this.skipped.delete(movie.id);
    this.marked.delete(movie.id);
    this.cards.unshift(movie);
    if (step.mark !== null) {
      this.saver
        .run(async () => {
          // A mark that could not be saved has nothing to take back.
          if (step.saved) await this.saver.send(movie.id, step.before);
        })
        .catch((error: unknown) => {
          // The mark is still there, so the movie goes again, unless the person has marked it anew.
          if (!step.saved || this.marked.has(movie.id)) return;
          this.drop(movie.id);
          this.last ??= step;
          this.notUndone = { movie, error };
          this.changed();
        });
    }
    this.changed();
  }

  /** Sends the marks that could not be saved once more. */
  retry(): void {
    const { last, unsaved } = this;
    for (const { movie, mark } of unsaved) {
      this.cards = [movie, ...this.cards.filter(({ id }) => id !== movie.id)];
      this.mark(mark);
    }
    if (!unsaved.length) this.last = last;
  }

  /** Leaves out a movie that was marked on another page. */
  drop(id: number): void {
    this.marked.add(id);
    this.cards = this.cards.filter((card) => card.id !== id);
    if (this.last?.movie.id === id) this.last = null;
    this.unsaved = this.unsaved.filter(({ movie }) => movie.id !== id);
    this.changed();
  }

  /** Lets a movie be dealt again after its mark was cleared on another page. */
  allow(id: number): void {
    this.marked.delete(id);
    this.over = false;
  }

  /** Takes the movie that is showing. Whatever was wrong with it is settled by what happens next. */
  private take(): Movie | undefined {
    const movie = this.cards.shift();
    this.unsaved = this.unsaved.filter((other) => other.movie !== movie);
    this.notUndone = null;
    return movie;
  }

  private next(): void {
    void this.fill();
    this.changed();
  }

  private putBack(step: Step, mark: Mark, error: unknown): void {
    if (this.last === step) this.last = null;
    // Undo may have brought it back already, and then there is nothing left to save.
    if (this.cards.some(({ id }) => id === step.movie.id)) return;
    this.marked.delete(step.movie.id);
    this.unsaved.push({ movie: step.movie, mark, error });
    const back = new Set(this.unsaved.map(({ movie }) => movie.id));
    this.cards = [...this.unsaved.map(({ movie }) => movie), ...this.cards.filter(({ id }) => !back.has(id))];
    this.changed();
  }
}
