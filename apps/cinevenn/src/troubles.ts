import type { Mark } from "./api";

/** A change that could not be saved. */
export interface Trouble {
  /** What it changes: a movie by its number, a friend by their id, a request, a party, the "taste" or the "link". */
  about: number | string;
  /** For a movie, the mark that was not saved, or null for one that could not be removed. */
  mark?: Mark | null;
  /** What was not saved, and why. */
  words: string;
  retry: () => void;
  /** Whether it is so all the same, as far as the page knows by now. */
  done?: () => boolean;
}

/** What could not be saved. The page says so wherever the person is by then, not only where they made the change. */
export class Troubles {
  /** Called after every change. */
  onChange: () => void = () => undefined;
  private readonly found = new Map<Trouble["about"], Trouble>();

  get all(): Trouble[] {
    return [...this.found.values()];
  }

  of(about: Trouble["about"]): Trouble | undefined {
    return this.found.get(about);
  }

  add(trouble: Trouble): void {
    this.found.set(trouble.about, trouble);
    this.onChange();
  }

  /** Forgets about this one, because the person has done something else with it. */
  settle(about: Trouble["about"]): void {
    if (this.found.delete(about)) this.onChange();
  }

  /** Forgets about those that are done all the same, because only the answer got lost. */
  tidy(): void {
    for (const { about, done } of this.all) if (done?.()) this.settle(about);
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
