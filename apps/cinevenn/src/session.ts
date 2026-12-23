import type { Api, Mark, Me } from "./api";
import { Deck } from "./deck";
import type { Child } from "./dom";
import { Saver } from "./saver";

/** Everything the pages share while one person uses CineVenn. */
export interface Session {
  readonly api: Api;
  me: Me;
  readonly email: string;
  readonly saver: Saver;
  readonly deck: Deck;
  /** What to do when the deck changes, while the Swipe page is open. */
  onDeck: () => void;
  /** The list that My movies shows. */
  list: Mark;
  /** The friends picked on the Match page. */
  readonly picked: Set<string>;
  signOut(): void;
}

export function createSession(api: Api, me: Me, email: string, signOut: () => void): Session {
  const saver = new Saver(api);
  const session: Session = {
    api,
    me,
    email,
    saver,
    deck: new Deck(api, saver, () => session.onDeck()),
    onDeck: () => undefined,
    list: "want",
    picked: new Set(),
    signOut,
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
