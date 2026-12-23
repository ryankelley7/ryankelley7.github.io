import type { Api, Genre, Mark, Me } from "./api";
import { Deck } from "./deck";
import type { Child } from "./dom";
import { Saver } from "./saver";
import { Troubles } from "./troubles";

/** Everything the pages share while one person uses CineVenn. */
export interface Session {
  readonly api: Api;
  me: Me;
  readonly email: string;
  readonly saver: Saver;
  readonly troubles: Troubles;
  readonly deck: Deck;
  /** The genres to choose from, fetched once. */
  genres(): Promise<Genre[]>;
  /** The list that My movies shows. */
  list: Mark;
  /** The friends picked on the Match page. */
  readonly picked: Set<string>;
  /** Signs out, once every mark made so far has been answered. */
  signOut(): Promise<void>;
}

export function createSession(options: { api: Api; me: Me; email: string; signOut: () => Promise<void> }): Session {
  const { api, me, email, signOut } = options;
  const saver = new Saver(api);
  const troubles = new Troubles();
  let genres: Promise<Genre[]> | null = null;
  return {
    api,
    me,
    email,
    saver,
    troubles,
    deck: new Deck(api, saver, troubles),
    genres() {
      genres ??= api<{ genres: Genre[] }>("GET", "/genres").then(
        (answer) => answer.genres,
        (error: unknown) => {
          genres = null;
          throw error;
        },
      );
      return genres;
    },
    list: "want",
    picked: new Set(),
    async signOut() {
      await saver.idle();
      await signOut();
    },
  };
}

/** One page of the app. */
export interface View {
  title: string;
  content: Child[];
  /** Settles once the page shows its first data, or says why it can't. */
  ready?: Promise<unknown>;
  /** Called when another page takes its place. */
  leave?: () => void;
}
