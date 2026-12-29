// Follows a party while its page or its deck shows: who is in it, and the movies that they all want by now.

import { codeOf, type Matches, type Movie, type Party, type PartyNews } from "./api";
import type { Session } from "./session";

/** How often the page asks, in milliseconds: usually, and once nothing has happened for a while. */
const OFTEN = 5_000;
const SELDOM = 30_000;
const A_WHILE = 3 * 60_000;

interface Hears {
  /**
   * Something is new. `fresh` are the matches that the person hasn't heard of yet, and with those comes the
   * whole party. The same news comes again when this resolves to false.
   */
  news: (news: PartyNews, fresh: Movie[], party: (Party & Matches) | null) => unknown;
  /** The party is over, or the person isn't in it any more. */
  gone: () => void;
}

export interface Watch {
  /** The person is there. Asks as often as usual again, and at once when it had been quiet for a while. */
  awake(): void;
  /** The person has done something that can make a match, so there may be news. Asks once what they have marked is saved. */
  soon(): void;
  stop(): void;
}

export function watchParty(session: Session, id: string, { news, gone }: Hears): Watch {
  const { api, saver, memory } = session;
  const path = `/parties/${encodeURIComponent(id)}`;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let asking = false;
  /** Somebody wants to know while the page is asking, and that answer may be too old. */
  let again = false;
  /** When something happened last. */
  let lively = Date.now();
  /** What was told last. */
  let told = "";

  function stop(): void {
    stopped = true;
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", seen);
  }

  function seen(): void {
    clearTimeout(timer);
    if (document.hidden) return;
    lively = Date.now();
    void ask();
  }

  async function ask(): Promise<void> {
    clearTimeout(timer);
    if (stopped || document.hidden) return;
    if (asking) return void (again = true);
    asking = true;
    try {
      do {
        again = false;
        await take(await api<PartyNews>("GET", `${path}/news`));
      } while (again && !stopped);
    } catch (error) {
      // Any other failure is no news. The matches are on the party's page all the same.
      if (!stopped && codeOf(error) === "not-found") {
        stop();
        gone();
      }
    }
    asking = false;
    if (!stopped && !document.hidden) timer = setTimeout(() => void ask(), quiet() ? SELDOM : OFTEN);
  }

  async function take(now: PartyNews): Promise<void> {
    if (stopped) return;
    const { others, matches } = now;
    const people = others.map(({ id }) => id);
    const before = memory.heard(id);
    // Whoever looks at a party for the first time finds its matches on its page. After that, all that
    // everyone wants is news once more when somebody joins: they can have made the match before the page knew of them.
    const known = !before ? matches : people.some((one) => !before.people.includes(one)) ? [] : before.matches;
    const unheard = matches.filter((match) => !known.includes(match));
    const party = unheard.length ? await api<Party & Matches>("GET", path) : null;
    if (stopped) return;
    const fresh = (party?.matches ?? []).filter((movie) => unheard.includes(movie.id));
    // A match that is gone is forgotten, so that it is news when it comes back.
    memory.hear(id, { people, matches: matches.filter((match) => known.includes(match) || fresh.some((movie) => movie.id === match)) });
    const what = JSON.stringify([people, matches]);
    if (what === told && !fresh.length) return;
    lively = Date.now();
    told = (await news(now, fresh, party)) === false ? "" : what;
  }

  const quiet = () => Date.now() - lively > A_WHILE;

  document.addEventListener("visibilitychange", seen);
  void ask();
  return {
    awake() {
      const wasQuiet = quiet();
      lively = Date.now();
      if (wasQuiet) void ask();
    },
    soon() {
      lively = Date.now();
      void saver.idle(true).then(ask);
    },
    stop,
  };
}
