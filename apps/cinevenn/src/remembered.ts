// Everything this app keeps in the browser's localStorage and sessionStorage. Firebase keeps the sign-in
// itself elsewhere.
//
// It remembers that someone is signed in on this browser. Firebase knows for sure, but it takes a moment to
// load, and until then the page has to choose between the welcome page and "Loading…". It also tells a
// sign-out in another tab, which clears this, from a sign-in that has expired, which doesn't.

const KEY = "cinevenn-signed-in";
/** The address that a sign-in link was sent to, so that opening it here needs no typing. */
const EMAIL = "cinevenn-email";
/** That the person knows how to swipe. */
const GUIDE = "cinevenn-guide";
/** The movies that someone skipped, followed by who that is. They stay after signing out, for the next time. */
const SKIPPED = "cinevenn-skipped-";
/**
 * Only so many skips are kept, because the page names all of them in the address each time it asks for
 * movies. Cloud Run takes an address twice as long as these make it, as tried on 2026-12-26.
 */
const MOST_SKIPS = 1_000;

/** The party whose deck someone swipes, followed by who that is. It lasts as long as the tab. */
const PARTY = "cinevenn-party-";
/** The matches of each party that someone knows of, followed by who that is. It lasts as long as the tab. */
const MATCHES = "cinevenn-matches-";
const ofThisTab = () => sessionStorage;

// A browser that keeps nothing can refuse even to name the storage.
function read(key: string, storage = () => localStorage): string | null {
  try {
    return storage().getItem(key);
  } catch {
    return null; // This browser keeps nothing.
  }
}

function write(key: string, value: string | null, storage = () => localStorage): void {
  try {
    if (value === null) storage().removeItem(key);
    else storage().setItem(key, value);
  } catch {
    // This browser keeps nothing.
  }
}

export const isRemembered = () => read(KEY) !== null;
export const remember = (signedIn: boolean) => write(KEY, signedIn ? "yes" : null);

/** The address a link was sent to, or an empty string. It is kept until someone is signed in. */
export const sentTo = () => read(EMAIL) ?? "";
export const rememberSentTo = (email: string | null) => write(EMAIL, email);

export const knowsSwiping = () => read(GUIDE) !== null;
export const rememberSwiping = () => write(GUIDE, "known");

/** The movies that one person skipped on this browser, the newest skip last. */
export interface Skips {
  all(): number[];
  add(id: number): void;
  remove(id: number): void;
}

export function skipsOf(person: string): Skips {
  const key = SKIPPED + person;
  // The API refuses a request that names anything but a movie's id.
  const all = () => (read(key) ?? "").split(",").map(Number).filter((id) => Number.isSafeInteger(id) && id > 0);
  // Another tab may have added some, so each change starts from what is there now.
  const others = (id: number) => all().filter((other) => other !== id);
  return {
    all,
    add: (id) => write(key, [...others(id), id].slice(-MOST_SKIPS).join(",")),
    remove: (id) => write(key, others(id).join(",") || null),
  };
}

/** The party whose deck one person swipes in this tab, or null when it is their own. A phone can throw the page away at any time, so this has to survive a reload. */
export interface Place {
  party: string | null;
}

export function placeOf(person: string): Place {
  const key = PARTY + person;
  return {
    get party() {
      return read(key, ofThisTab);
    },
    set party(id) {
      write(key, id, ofThisTab);
    },
  };
}

/** The matches of a party that the person knows of, and the ids of the others who were in it then. */
export interface Heard {
  people: string[];
  matches: number[];
}

/** The same for each party that one person has looked at, by its id. */
export interface Memory {
  heard(party: string): Heard | undefined;
  hear(party: string, heard: Heard): void;
}

export function heardBy(person: string): Memory {
  const key = MATCHES + person;
  const all = JSON.parse(read(key, ofThisTab) ?? "{}") as Record<string, Heard>;
  return {
    heard: (party) => all[party],
    hear(party, heard) {
      all[party] = heard;
      write(key, JSON.stringify(all), ofThisTab);
    },
  };
}
