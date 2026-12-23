import { type Api, type Mark, codeOf } from "./api";

interface Job {
  run: () => Promise<unknown>;
  resolve: (answer: never) => void;
  reject: (error: unknown) => void;
}

/** Sends marks to the API one at a time, so that they are saved in the order they were made. */
export class Saver {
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

  /** Sets or clears a mark. Resolves with the mark that was there before. */
  set(id: number, mark: Mark | null): Promise<Mark | null> {
    return this.run(() => this.send(id, mark));
  }

  /** The same, from inside a job. */
  async send(id: number, mark: Mark | null): Promise<Mark | null> {
    if (mark === null) {
      await this.api("DELETE", `/marks/${id}`);
      return null;
    }
    return (await this.api<{ before?: Mark | null }>("PUT", `/marks/${id}`, { mark })).before ?? null;
  }

  /** Resolves once every mark made so far is saved or has failed, so that what is read next is complete. */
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
