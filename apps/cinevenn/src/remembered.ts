// Remembers that someone is signed in on this browser. Firebase knows for sure, but it takes a moment to
// load, and until then the page has to choose between the welcome page and "Loading…". It also tells a
// sign-out in another tab, which clears this, from a sign-in that has expired, which doesn't.

const KEY = "cinevenn-signed-in";

export function isRemembered(): boolean {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return false; // This browser keeps nothing.
  }
}

export function remember(signedIn: boolean): void {
  try {
    if (signedIn) localStorage.setItem(KEY, "yes");
    else localStorage.removeItem(KEY);
  } catch {
    // This browser keeps nothing.
  }
}
