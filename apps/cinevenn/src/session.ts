import type { Api, Genre, Mark, Me, Named } from "./api";
import { Deck } from "./deck";
import type { Child } from "./dom";
import { Saver } from "./saver";
import { Troubles } from "./troubles";

/** Everything the pages share while one person uses CineVenn. */
export interface Session {
  readonly api: Api;
  /** The person, with their friends and their invite link as far as the page knows. */
  readonly me: Me;
  /** Asks the API for that once more. */
  refresh(): Promise<Me>;
  /** Notes that this person is a friend now. */
  befriend(friend: Named): void;
  /** Notes that this person is no friend any more. */
  unfriend(id: string): void;
  /** Notes the new invite link's code. */
  relink(invite: string): void;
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
  /** Signs out once every mark made so far is saved. When one can't be, the page says so and this resolves with false. */
  signOut(): Promise<boolean>;
}

export function createSession(options: { api: Api; me: Me; email: string; signOut: () => Promise<void> }): Session {
  const { api, email, signOut } = options;
  let { me } = options;
  /** Goes up with everything new about `me`, so that an answer from before that can be told apart. */
  let news = 0;
  const saver = new Saver(api);
  const troubles = new Troubles();
  const deck = new Deck(api, saver, troubles);
  let genres: Promise<Genre[]> | null = null;

  function learn(about: Partial<Me>): void {
    const before = me.friends;
    me = { ...me, ...about };
    news += 1;
    const now = new Set(me.friends.map(({ id }) => id));
    for (const id of session.picked) if (!now.has(id)) session.picked.delete(id);
    // What friends want comes first in the deck, so other friends make another deck.
    if (before.length !== now.size || !before.every(({ id }) => now.has(id))) deck.renew();
  }

  const session: Session = {
    api,
    get me() {
      return me;
    },
    async refresh() {
      for (;;) {
        const before = news;
        const answer = await api<Me>("GET", "/me");
        // Something else was learned meanwhile, which this answer may not know yet.
        if (before !== news) continue;
        learn(answer);
        return me;
      }
    },
    befriend: (friend) => learn({ friends: [...me.friends.filter(({ id }) => id !== friend.id), friend] }),
    unfriend: (id) => learn({ friends: me.friends.filter((friend) => friend.id !== id) }),
    relink: (invite) => learn({ invite }),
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
      const known = new Set(troubles.all);
      await saver.idle();
      // What has just failed is added right after that.
      await new Promise((resolve) => setTimeout(resolve));
      if (troubles.all.some((trouble) => !known.has(trouble))) return false;
      await signOut();
      return true;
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
  /** Called when marks that could not be saved before now are, and the page didn't do that itself. */
  update?: () => void;
  /** Called when another page takes its place. */
  leave?: () => void;
}
