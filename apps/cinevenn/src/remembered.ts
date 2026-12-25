// Everything this app keeps in the browser's localStorage. Firebase keeps the sign-in itself elsewhere.
//
// It remembers that someone is signed in on this browser. Firebase knows for sure, but it takes a moment to
// load, and until then the page has to choose between the welcome page and "Loading…". It also tells a
// sign-out in another tab, which clears this, from a sign-in that has expired, which doesn't.

const KEY = "cinevenn-signed-in";
/** The address that a sign-in link was sent to, so that opening it here needs no typing. */
const EMAIL = "cinevenn-email";
/** That the person knows how to swipe. */
const GUIDE = "cinevenn-guide";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // This browser keeps nothing.
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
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
