import type { Api, Genre, Mark, Me, Named } from "./api";
import { Deck } from "./deck";
import type { Child } from "./dom";
import { wordsFor } from "./notices";
import { Saver } from "./saver";
import { Troubles } from "./troubles";

/** Everything the pages share while one person uses CineVenn. */
export interface Session {
  readonly api: Api;
  /** The person, with their friends and their invite link as far as the page knows. */
  readonly me: Me;
  /** Called when something about that is new. */
  onNews: () => void;
  /** Asks the API for that once more. */
  refresh(): Promise<void>;
  isFriend(id: string): boolean;
  /** Notes that this person is a friend now. */
  befriend(friend: Named): void;
  /** Notes that this person is no friend any more. */
  unfriend(id: string): void;

  // These go on when the person leaves the page. What can't be done shows on top of every page, as it does
  // for a mark, and they resolve all the same.

  /** Connects the person with whoever's link this is. */
  connect(code: string, from: Named): Promise<void>;
  /** Removes a friend. */
  remove(friend: Named): Promise<void>;
  /** Replaces the person's own link. */
  replaceLink(): Promise<void>;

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
  /** Signs out once every change made so far is saved. When one can't be, the page says so and this resolves with false. */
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

  const isFriend = (id: string) => me.friends.some((friend) => friend.id === id);

  function learn(about: Partial<Me>): void {
    const before = me;
    me = { ...me, ...about };
    news += 1;
    for (const id of session.picked) if (!isFriend(id)) session.picked.delete(id);
    // What friends want comes first in the deck, so other friends make another deck.
    if (before.friends.length !== me.friends.length || !before.friends.every(({ id }) => isFriend(id))) deck.renew();
    if (JSON.stringify(before) !== JSON.stringify(me)) session.onNews();
  }

  /** Changes something about the person, after the marks made before that. `done` says whether it is so by now. */
  async function change(about: string, failed: string, run: () => Promise<void>, done: () => boolean): Promise<void> {
    troubles.settle(about);
    try {
      await saver.change(run);
    } catch (error) {
      const trouble = { about, words: `${failed} ${wordsFor(error)}`, retry: () => void change(about, failed, run, done) };
      troubles.add(trouble);
      // It is done all the same when only the answer got lost.
      session.refresh().then(
        () => done() && troubles.of(about) === trouble && troubles.settle(about),
        () => undefined,
      );
    }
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
        if (before === news) return learn(answer);
      }
    },
    onNews: () => undefined,
    isFriend,
    befriend({ id, name }) {
      if (!isFriend(id)) learn({ friends: [...me.friends, { id, name }] });
    },
    unfriend(id) {
      if (isFriend(id)) learn({ friends: me.friends.filter((friend) => friend.id !== id) });
    },
    connect: (code, { id, name }) =>
      change(
        id,
        `You and ${name} could not be connected.`,
        async () => session.befriend(await api<Named>("POST", `/invites/${encodeURIComponent(code)}/accept`)),
        () => isFriend(id),
      ),
    remove: ({ id, name }) =>
      change(
        id,
        `${name} could not be removed.`,
        async () => {
          await api("DELETE", `/friends/${encodeURIComponent(id)}`);
          session.unfriend(id);
        },
        () => !isFriend(id),
      ),
    replaceLink() {
      const old = me.invite;
      return change(
        "link",
        "Your link could not be replaced.",
        async () => learn(await api<{ invite: string }>("POST", "/me/invite")),
        () => me.invite !== old,
      );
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
  /** Called when changes that could not be saved before now are, and the page didn't do that itself. */
  update?: () => void;
  /** Called when the person's friends or their link are not what they were. */
  news?: () => void;
  /** Called when another page takes its place. */
  leave?: () => void;
}
