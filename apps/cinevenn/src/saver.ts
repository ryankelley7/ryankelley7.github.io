import { type Api, type Mark, codeOf, PATIENCE } from "./api";

/** How long a mark is sent again on a slow connection, in milliseconds. */
export const LONGEST = 60_000;
/** The pause before each time. */
const PAUSE = 1_000;

interface Job {
  run: () => Promise<unknown>;
  resolve: (answer: never) => void;
  reject: (error: unknown) => void;
  /** Whether it can wait while a mark before it is sent again. */
  patient: boolean;
}

/** Sends changes to the API one at a time, so that they are saved in the order they were made. */
export class Saver {
  /** How many changes the API has made. */
  saved = 0;
  private readonly waiting: Job[] = [];
  private busy = false;
  /** Whether a mark got no answer in time, until everything that waits is over. */
  slow = false;
  /** Called whenever `slow` changes. */
  onSlow: (slow: boolean) => void = () => undefined;

  constructor(private readonly api: Api) {}

  /** Runs this once everything before it has been answered. Unless it is patient, a slow mark before it isn't sent again. */
  run<T>(run: () => Promise<T>, patient = false): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.waiting.push({ run, resolve, reject, patient });
      void this.work();
    });
  }

  /** The same for something that changes what `read` reads. */
  change(run: () => Promise<void>): Promise<void> {
    return this.run(async () => {
      await run();
      this.saved += 1;
    });
  }

  /** Sets or clears a mark. Resolves with the mark that was there before. */
  set(id: number, mark: Mark | null): Promise<Mark | null> {
    return this.run(() => this.send(id, mark), true);
  }

  /**
   * The same, from inside a job. A mark that got no answer in time is sent again for about a minute, because
   * setting it twice does no harm. `unclear` hears of it first: from then on the API may have the mark already,
   * and name it as the one that was there before.
   */
  async send(id: number, mark: Mark | null, unclear?: () => unknown): Promise<Mark | null> {
    const start = Date.now();
    for (;;) {
      try {
        const answer = await this.api<{ before?: Mark | null } | undefined>(mark ? "PUT" : "DELETE", `/marks/${id}`, mark ? { mark } : undefined);
        this.saved += 1;
        return answer?.before ?? null;
      } catch (error) {
        const spent = Date.now() - start;
        // When already the first try fails at once, the connection isn't slow, and the page can say so at once.
        if (codeOf(error) !== "unreachable" || spent < PATIENCE - PAUSE || spent > LONGEST - PATIENCE || this.waiting.some(({ patient }) => !patient)) throw error;
        unclear?.();
        this.setSlow(true);
        await new Promise((resolve) => setTimeout(resolve, PAUSE));
      }
    }
  }

  private setSlow(slow: boolean): void {
    if (this.slow !== slow) this.onSlow((this.slow = slow));
  }

  /** Reads something that depends on the changes: after those made so far, and once more when another came in between. */
  async read<T>(read: () => Promise<T>): Promise<T> {
    for (;;) {
      await this.idle();
      const before = this.saved;
      const answer = await read();
      if (before === this.saved && !this.busy) return answer;
    }
  }

  /** Resolves once every change made so far is saved or has failed. */
  async idle(patient = false): Promise<void> {
    await this.run(async () => undefined, patient).catch(() => undefined);
  }

  private async work(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    for (let job = this.waiting.shift(); job; job = this.waiting.shift()) {
      try {
        job.resolve((await job.run()) as never);
      } catch (error) {
        job.reject(error);
        // The ones behind it would each wait for an answer that isn't coming.
        if (codeOf(error) === "unreachable") for (const other of this.waiting.splice(0)) other.reject(error);
      }
    }
    this.busy = false;
    this.setSlow(false);
  }
}
