import type { Api, Genre, Mark, Me, Named } from "./api";
import { Deck } from "./deck";
import type { Child } from "./dom";
import { Saver } from "./saver";
import { Troubles } from "./troubles";

/** Everything the pages share while one person uses CineVenn. */
export interface Session {
  readonly api: Api;
  /** The person, with their friends as they were when the API last told. */
  me: Me;
  /** Asks the API who their friends are now. */
  refresh(): Promise<Me>;
  /** Notes that this person is a friend now. */
  befriend(friend: Named): void;
  /** Notes that this person is no friend any more. */
  unfriend(id: string): void;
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
  const deck = new Deck(api, saver, troubles);
  let genres: Promise<Genre[]> | null = null;

  /** What friends want comes first in the deck, so other friends make another deck. */
  function changed(before: Named[]): void {
    const now = new Set(session.me.friends.map(({ id }) => id));
    for (const id of session.picked) if (!now.has(id)) session.picked.delete(id);
    if (before.length !== now.size || !before.every(({ id }) => now.has(id))) deck.restart();
  }

  const session: Session = {
    api,
    me,
    async refresh() {
      const before = session.me.friends;
      session.me = await api<Me>("GET", "/me");
      changed(before);
      return session.me;
    },
    befriend(friend) {
      const before = session.me.friends;
      session.me = { ...session.me, friends: [...before.filter(({ id }) => id !== friend.id), friend] };
      changed(before);
    },
    unfriend(id) {
      const before = session.me.friends;
      session.me = { ...session.me, friends: before.filter((friend) => friend.id !== id) };
      changed(before);
    },
    email,
    saver,
    troubles,
    deck,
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
  return session;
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
