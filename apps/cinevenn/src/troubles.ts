import type { Mark, Movie } from "./api";

/** A change of a mark that could not be saved. */
export interface Trouble {
  movie: Movie;
  /** The mark that was not saved, or null for one that could not be removed. */
  mark: Mark | null;
  /** What was not saved, and why. */
  words: string;
  retry: () => void;
}

/** What could not be saved. The page says so wherever the person is by then, not only where they made the mark. */
export class Troubles {
  /** Called after every change. */
  onChange: () => void = () => undefined;
  private readonly found = new Map<number, Trouble>();

  get all(): Trouble[] {
    return [...this.found.values()];
  }

  of(id: number): Trouble | undefined {
    return this.found.get(id);
  }

  add(trouble: Trouble): void {
    this.found.set(trouble.movie.id, trouble);
    this.onChange();
  }

  /** Forgets about this movie, because the person has done something else with it. */
  settle(id: number): void {
    if (this.found.delete(id)) this.onChange();
  }

  clear(): void {
    this.found.clear();
    this.onChange();
  }

  retry(): void {
    const { all } = this;
    this.clear();
    for (const { retry } of all) retry();
  }
}
