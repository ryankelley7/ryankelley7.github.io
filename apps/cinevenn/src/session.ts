import { type Api, codeOf, type Genre, type Kind, type Known, type Me, type Named, type Party } from "./api";
import { Deck } from "./deck";
import type { Child } from "./dom";
import { wordsFor } from "./notices";
import { heardBy, type Memory, placeOf, skipsOf } from "./remembered";
import { Saver } from "./saver";
import { Troubles } from "./troubles";

/** Everything the pages share while one person uses CineVenn. */
export interface Session {
  readonly api: Api;
  /** The person, with their friends, requests and invite link as far as the page knows. */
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

  // These two answer with what came of it, because only what was typed can be wrong. They reject when it didn't work.

  /** Takes this username, and resolves with how it is saved. */
  chooseUsername(username: string): Promise<string>;
  /** Asks somebody to be friends, by their username or, in a party with them, by their id. They are friends at once when they had asked too. */
  ask(whom: { username: string } | { id: string }): Promise<Known & { relation: "asked" | "friend" }>;

  // These go on when the person leaves the page. What can't be done shows on top of every page, as it does
  // for a mark, and they resolve all the same.

  /** Accepts somebody's request. Resolves with whether it was still there. */
  accept(from: Named): Promise<boolean>;
  /** Turns down somebody's request, or takes back the one to them. */
  drop(other: Named): Promise<void>;
  /** Connects the person with whoever's link this is. The link of a party takes them into that instead, and then `party` is its id. */
  connect(code: string, from: Named, party?: string): Promise<void>;
  /** Whether the person has joined this party with such a link, and hasn't been found outside it since. */
  hasEntered(party: string): boolean;
  /** Notes that the person isn't in this party now. They may have left it since they joined it, also in another tab. */
  isOutside(party: string): void;
  /** Ends a party that the person started, or leaves somebody else's. Resolves with whether that is done. */
  quit(party: Party): Promise<boolean>;
  /** Saves the genres that the person likes best. When they are changed several times in a row, only the last ones have to arrive. */
  like(genres: number[]): Promise<void>;
  /** Notes that they don't want to be asked about their taste. When that can't be saved, they are asked again at the next visit. */
  skipTaste(): Promise<void>;
  /** Removes a friend. */
  remove(friend: Named): Promise<void>;
  /** Replaces the person's own link. */
  replaceLink(): Promise<void>;

  readonly email: string;
  readonly saver: Saver;
  readonly troubles: Troubles;
  readonly deck: Deck;
  /** What the person knows of a party's matches. */
  readonly memory: Memory;
  /** The genres to choose from, fetched once. */
  genres(): Promise<Genre[]>;
  /** The list that My movies shows. */
  list: Kind;
  /** The movies that the questions about taste have asked about at this visit, which don't come again. */
  readonly asked: Set<number>;
  /** The friends picked on the Match page. */
  readonly picked: Set<string>;
  /** Signs out once every change made so far is saved. When one can't be, the page says so and this resolves with false. */
  signOut(): Promise<boolean>;
}

export function createSession(options: { api: Api; me: Me; email: string; signOut: () => Promise<void> }): Session {
  const { api, email, signOut } = options;
  // The API leaves out what is empty.
  const whole = (answer: Me): Me => ({ requests: [], asked: [], ...answer });
  let me = whole(options.me);
  /** Goes up with everything new about `me`, so that an answer from before that can be told apart. */
  let news = 0;
  const saver = new Saver(api);
  const troubles = new Troubles();
  const deck = new Deck(api, saver, troubles, skipsOf(me.id), placeOf(me.id));
  let genres: Promise<Genre[]> | null = null;
  /** The parties that the person joined with a link. */
  const entered = new Set<string>();
  /** The ones that they ended or left. */
  const quitted = new Set<string>();
  /** The genres that the person picked last, and the ones that were saved last. */
  let picks: number[] = [];
  let kept: number[] | null = null;

  const isFriend = (id: string) => me.friends.some((friend) => friend.id === id);
  /** The requests from others and to them, without those of this person. */
  const without = (id: string) => ({ requests: me.requests?.filter((other) => other.id !== id), asked: me.asked?.filter((other) => other.id !== id) });
  const isOpen = (id: string) => [...(me.requests ?? []), ...(me.asked ?? [])].some((other) => other.id === id);

  function learn(about: Partial<Me>): void {
    const before = me;
    me = { ...me, ...about };
    news += 1;
    for (const id of session.picked) if (!isFriend(id)) session.picked.delete(id);
    // What friends want comes first in the deck, so other friends make another deck.
    if (before.friends.length !== me.friends.length || !before.friends.every(({ id }) => isFriend(id))) deck.renew();
    troubles.tidy();
    if (JSON.stringify(before) !== JSON.stringify(me)) session.onNews();
  }

  /** Changes something about the person, after the marks made before that. */
  async function change(about: string, failed: string, run: () => Promise<void>, done: () => boolean): Promise<void> {
    troubles.settle(about);
    try {
      await saver.change(run);
    } catch (error) {
      // Perhaps only the answer got lost. The page can know that already, and otherwise it asks.
      if (done()) return;
      troubles.add({ about, words: `${failed} ${wordsFor(error)}`, retry: () => void change(about, failed, run, done), done });
      session.refresh().catch(() => undefined);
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
        if (before === news) return learn(whole(answer));
      }
    },
    onNews: () => undefined,
    isFriend,
    befriend({ id, name }) {
      if (!isFriend(id)) learn({ friends: [...me.friends, { id, name }], ...without(id) });
    },
    unfriend(id) {
      if (isFriend(id)) learn({ friends: me.friends.filter((friend) => friend.id !== id) });
    },
    chooseUsername: (username) =>
      saver.run(async () => {
        const saved = await api<{ username: string }>("PUT", "/me/username", { username });
        learn(saved);
        return saved.username;
      }),
    ask: (whom) =>
      saver.run(async () => {
        const answer = await api<Known & { relation: "asked" | "friend" }>("POST", "/requests", whom);
        const { relation, ...other } = answer;
        if (relation === "friend") session.befriend(other);
        else learn({ asked: [...(me.asked ?? []).filter(({ id }) => id !== other.id), other] });
        return answer;
      }),
    async accept({ id, name }) {
      let there = true;
      await change(
        id,
        `You and ${name} could not be connected.`,
        async () => {
          try {
            session.befriend(await api<Named>("POST", `/requests/${encodeURIComponent(id)}/accept`));
          } catch (error) {
            if (codeOf(error) !== "not-found") throw error;
            there = false;
            learn(without(id));
          }
        },
        () => isFriend(id),
      );
      return there;
    },
    drop: ({ id, name }) =>
      change(
        `request-${id}`,
        me.asked?.some((other) => other.id === id) ? `Your request to ${name} could not be taken back.` : `The request of ${name} could not be turned down.`,
        async () => {
          await api("DELETE", `/requests/${encodeURIComponent(id)}`);
          learn(without(id));
        },
        () => !isOpen(id),
      ),
    connect: (code, { id, name }, party) =>
      change(
        party ?? id,
        party ? `You could not join the party of ${name}.` : `You and ${name} could not be connected.`,
        async () => {
          const from = await api<Named & { party?: string }>("POST", `/invites/${encodeURIComponent(code)}/accept`);
          if (from.party) entered.add(from.party);
          else session.befriend(from);
        },
        () => (party ? entered.has(party) : isFriend(id)),
      ),
    hasEntered: (party) => entered.has(party),
    isOutside: (party) => void entered.delete(party),
    async quit({ id, host }) {
      // The other way round.
      quitted.delete(id);
      await change(
        `party-${id}`,
        host.id === me.id ? "The party could not be ended." : "You could not leave the party.",
        async () => {
          await api("DELETE", `/parties/${encodeURIComponent(id)}`);
          quitted.add(id);
          troubles.tidy();
        },
        () => quitted.has(id),
      );
      return quitted.has(id);
    },
    like(genres) {
      picks = genres;
      return change(
        "taste",
        "The genres you like could not be saved.",
        async () => {
          const now = picks;
          if (kept === now) return;
          learn({ taste: await api<{ genres: number[] }>("PUT", "/me/taste", { genres: now }) });
          kept = now;
        },
        () => me.taste !== undefined && me.taste.genres.length === picks.length && picks.every((id) => me.taste?.genres.includes(id)),
      );
    },
    async skipTaste() {
      await saver
        .change(async () => {
          // They may have answered on another device or in another tab, and that stays.
          if (!me.taste) learn(whole(await api<Me>("GET", "/me")));
          if (!me.taste) learn({ taste: await api<{ genres: number[] }>("PUT", "/me/taste", { genres: [] }) });
        })
        .catch(() => undefined);
    },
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
    memory: heardBy(me.id),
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
    asked: new Set(),
    picked: new Set(),
    async signOut() {
      const known = new Set(troubles.all);
      await saver.read(async () => undefined);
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
  /** Called when the person's friends, requests, username or link are not what they were. */
  news?: () => void;
  /** Called when another page takes its place. */
  leave?: () => void;
}
