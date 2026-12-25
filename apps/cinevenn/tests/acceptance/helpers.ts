// Starts the real API against the Firebase emulators and the stand-in for TMDB, and makes accounts.
import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { TMDB_TOKEN } from "./tmdb";

export const PROJECT = "demo-cinevenn";
export const AUTH = "http://127.0.0.1:9099";
export const FIRESTORE = "http://127.0.0.1:8080";
export const OWNER = "owner@example.com";
export const APP = fileURLToPath(new URL("../..", import.meta.url));

export interface Movie {
  id: number;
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
export interface Matches {
  matches: Movie[];
  almost: { movie: Movie; wantedBy: Named[] }[];
}

export async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  await new Promise((resolve) => server.close(resolve));
  if (address === null || typeof address === "string") throw new Error("No free port.");
  return address.port;
}

/** Empties the emulators: no accounts and no data. */
export async function clearEmulators(): Promise<void> {
  const cleared = await Promise.all([
    fetch(`${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: "DELETE" }),
    fetch(`${FIRESTORE}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: "DELETE" }),
  ]);
  for (const response of cleared) if (!response.ok) throw new Error(`Could not clear an emulator: ${response.status}`);
}

let built: string | undefined;
function buildApi(): string {
  if (!built) {
    built = join(mkdtempSync(join(tmpdir(), "cinevenn-api-")), "api");
    execFileSync("go", ["build", "-o", built, "."], { cwd: join(APP, "api"), stdio: "inherit" });
  }
  return built;
}

export interface Api {
  url: string;
  stop(): Promise<void>;
}

/** Starts the API and waits until it answers. Give `port` to start it again at the same address. */
export async function startApi(tmdbUrl: string, origin: string, port?: number): Promise<Api> {
  const binary = buildApi();
  const at = port ?? (await freePort());
  const child: ChildProcess = spawn(binary, [], {
    env: {
      ...process.env,
      PORT: String(at),
      TMDB_TOKEN,
      TMDB_BASE_URL: tmdbUrl,
      OWNER_EMAIL: OWNER,
      FIREBASE_PROJECT_ID: PROJECT,
      ALLOWED_ORIGINS: origin,
      FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080",
      FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
      NO_PROXY: "127.0.0.1,localhost",
      no_proxy: "127.0.0.1,localhost",
    },
    stdio: ["ignore", "inherit", "inherit"],
  });
  const ended = new Promise<void>((resolve) => {
    child.once("exit", () => resolve());
    child.once("error", () => resolve());
  });
  const url = `http://127.0.0.1:${at}`;
  for (const deadline = Date.now() + 20_000; ; ) {
    const answer = await fetch(`${url}/api/me`).catch(() => null);
    if (answer) break;
    if (child.exitCode !== null || Date.now() > deadline) {
      child.kill("SIGKILL");
      throw new Error(`The API did not start. Exit code: ${child.exitCode}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return {
    url,
    stop: async () => {
      child.kill();
      const force = setTimeout(() => child.kill("SIGKILL"), 5_000);
      await ended;
      clearTimeout(force);
    },
  };
}

async function auth(method: string, body: object): Promise<string> {
  const response = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:${method}?key=demo`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ returnSecureToken: true, ...body }),
  });
  if (!response.ok) throw new Error(`Signing in to the emulator failed: ${await response.text()}`);
  return ((await response.json()) as { idToken: string }).idToken;
}

/** Signs in with a made-up Google account and returns its ID token. */
export function googleToken(email: string): Promise<string> {
  const idToken = JSON.stringify({ sub: email, email, email_verified: true, name: email.split("@")[0] });
  return auth("signInWithIdp", {
    postBody: new URLSearchParams({ id_token: idToken, providerId: "google.com" }).toString(),
    requestUri: "http://localhost",
    returnIdpCredential: true,
  });
}

/** Signs up with a password, which leaves the email address unverified. */
export const unverifiedToken = (email: string) => auth("signUp", { email, password: "made-up-password" });

/** The same token with some claims changed. The emulator's tokens are not signed, so only the claims can give it away. */
export function forged(token: string, claims: object): string {
  const [header, payload] = token.split(".");
  const read = JSON.parse(Buffer.from(payload ?? "", "base64url").toString()) as object;
  return `${header}.${Buffer.from(JSON.stringify({ ...read, ...claims })).toString("base64url")}.`;
}

export interface Answer<T> {
  status: number;
  body: T;
  text: string;
}

export async function call<T = { error?: string }>(api: Api, token: string | null, method: string, path: string, body?: unknown): Promise<Answer<T>> {
  const response = await fetch(`${api.url}/api${path}`, {
    method,
    headers: {
      ...(token === null ? {} : { authorization: `Bearer ${token}` }),
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  let read: unknown = null;
  try {
    read = JSON.parse(text);
  } catch {
    // An empty answer, as after a deletion.
  }
  return { status: response.status, body: read as T, text };
}

/** Someone who is signed in, with the requests the tests make as them. */
export class Person {
  constructor(
    private readonly api: () => Api,
    readonly token: string,
    readonly me: Me,
  ) {}
  get id() {
    return this.me.id;
  }
  request<T = { error?: string }>(method: string, path: string, body?: unknown) {
    return call<T>(this.api(), this.token, method, path, body);
  }
  /** A request that has to succeed. */
  async ok<T>(method: string, path: string, body?: unknown): Promise<T> {
    const { status, body: read, text } = await this.request<T>(method, path, body);
    if (status < 200 || status > 299) throw new Error(`${method} ${path} answered ${status}: ${text}`);
    return read;
  }
  async mark(mark: Mark, ...ids: number[]) {
    for (const id of ids) await this.ok("PUT", `/marks/${id}`, { mark });
  }
  deck = async (query = "") => (await this.ok<{ movies: Movie[] }>("GET", `/deck${query}`)).movies;
  marks = () => this.ok<Record<Mark, Movie[]>>("GET", "/marks");
  matches = (...friends: Person[]) => this.ok<Matches>("GET", `/matches?with=${friends.map(({ id }) => id).join(",")}`);
}

/** Joins as a new person. `inviter` may be left out only for the owner. */
export async function joinAs(api: () => Api, email: string, name: string, inviter?: Person): Promise<Person> {
  const token = await googleToken(email);
  const invite = inviter ? { invite: inviter.me.invite } : {};
  const { status, body, text } = await call<Me>(api(), token, "POST", "/me", { name, ...invite });
  if (status !== 201) throw new Error(`Joining answered ${status}: ${text}`);
  return new Person(api, token, body);
}

export const ids = (movies: Movie[]) => movies.map(({ id }) => id);
