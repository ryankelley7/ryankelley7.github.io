import { type Api, type Mark, codeOf } from "./api";

interface Job {
  run: () => Promise<unknown>;
  resolve: (answer: never) => void;
  reject: (error: unknown) => void;
}

/** Sends changes to the API one at a time, so that they are saved in the order they were made. */
export class Saver {
  /** How many changes the API has made. */
  saved = 0;
  private readonly waiting: Job[] = [];
  private busy = false;

  constructor(private readonly api: Api) {}

  /** Runs this once everything before it has been answered. */
  run<T>(run: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.waiting.push({ run, resolve, reject });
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
    return this.run(() => this.send(id, mark));
  }

  /** The same, from inside a job. */
  async send(id: number, mark: Mark | null): Promise<Mark | null> {
    const answer = mark ? await this.api<{ before?: Mark | null }>("PUT", `/marks/${id}`, { mark }) : await this.api("DELETE", `/marks/${id}`);
    this.saved += 1;
    return (answer as { before?: Mark | null } | undefined)?.before ?? null;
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
  async idle(): Promise<void> {
    await this.run(async () => undefined).catch(() => undefined);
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
  }
}
