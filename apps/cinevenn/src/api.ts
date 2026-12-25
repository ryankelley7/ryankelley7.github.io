// The page's side of the API. SPEC.md lists the requests and answers under "Contract".

import { SignInError } from "./signin";

export interface Movie {
  id: number;
  /** Empty when nothing is known about the movie right now. */
  title: string;
  year: number | null;
  poster: string | null;
  genres: string[];
  overview: string;
  rating: number;
}
export type Mark = "want" | "seen" | "no";
export interface Named {
  id: string;
  name: string;
}
export interface Me extends Named {
  invite: string;
  friends: Named[];
}
export interface Invite extends Named {
  relation: "none" | "self" | "friend";
}
export interface Friend extends Named {
  want: Movie[];
  seen: Movie[];
  bothSeen: Movie[];
}
export type Lists = Record<Mark, Movie[]>;
export type Found = Movie & { mark: Mark | null };
export interface Genre {
  id: number;
  name: string;
}
export interface Matches {
  matches: Movie[];
  almost: { movie: Movie; wantedBy: Named[] }[];
}
export interface Places {
  stream: string[];
  rent: string[];
  link: string | null;
}

/** A request that failed. `code` is the API's own, or "unreachable" when it gave no usable answer. */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    options?: ErrorOptions,
  ) {
    super(code, options);
  }
}

export const codeOf = (error: unknown): string => (error instanceof ApiError ? error.code : "unreachable");

/** How long a request may take, in milliseconds. The API's server may have to start first. */
export const PATIENCE = 10_000;
/** The pause before a request that got no answer is sent again. */
const PAUSE = 1_000;

type Method = "GET" | "POST" | "PUT" | "DELETE";
export type Api = <T = void>(method: Method, path: string, body?: unknown) => Promise<T>;

export interface ApiOptions {
  /** The API's address, without a slash at its end. */
  base: string;
  token: () => Promise<string>;
  /** Asks the person to sign in again, and resolves once they have. */
  expired: () => Promise<void>;
  fetch: typeof fetch;
}

/** Settles as the promise does, or rejects as soon as the time is up. */
function before<T>(limit: AbortSignal, promise: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const stop = () => reject(new Error("There was no answer in time."));
    if (limit.aborted) stop();
    limit.addEventListener("abort", stop, { once: true });
    promise.then(resolve, reject);
  });
}

export function createApi({ base, token, expired, fetch }: ApiOptions): Api {
  const isExpired = (error: unknown) => error instanceof SignInError && error.problem === "expired";

  /** Sends a request once. Rejects with an ApiError when the API says why, and with another error when it says nothing. */
  async function send(method: Method, path: string, body: unknown, signal: AbortSignal): Promise<unknown> {
    const used = await token();
    const headers: Record<string, string> = { authorization: `Bearer ${used}` };
    if (body !== undefined) headers["content-type"] = "application/json";
    const answer = await fetch(`${base}/api${path}`, { method, headers, signal, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    if (answer.status === 401) {
      // The person may have signed in again since this was sent. Then only the old sign-in was refused.
      if ((await token()) !== used) return send(method, path, body, signal);
      throw new SignInError("expired");
    }
    const text = await answer.text();
    const read = (text ? JSON.parse(text) : undefined) as { error?: unknown } | undefined;
    if (answer.ok) return read;
    if (typeof read?.error === "string") throw new ApiError(read.error);
    throw new Error(`The API answered ${answer.status}.`);
  }

  /** Sends a request until it is answered or the time is up. */
  async function sendInTime(method: Method, path: string, body: unknown): Promise<unknown> {
    const limit = new AbortController();
    const timer = setTimeout(() => limit.abort(), PATIENCE);
    try {
      for (;;) {
        try {
          return await before(limit.signal, send(method, path, body, limit.signal));
        } catch (error) {
          if (error instanceof ApiError || isExpired(error)) throw error;
          // Reading is tried again while there is time, because the server may be starting. A change is
          // not, so that the page can say at once that it was not saved.
          if (method !== "GET" || limit.signal.aborted) throw new ApiError("unreachable", { cause: error });
        }
        await before(limit.signal, new Promise((resolve) => setTimeout(resolve, PAUSE))).catch(() => undefined);
      }
    } finally {
      clearTimeout(timer);
    }
  }

  return async <T>(method: Method, path: string, body?: unknown): Promise<T> => {
    for (;;) {
      try {
        return (await sendInTime(method, path, body)) as T;
      } catch (error) {
        if (!isExpired(error)) throw error;
      }
      await expired();
    }
  };
}
