// Whether the person has chosen to look around without signing in.

/** Set while they are looking around, so that the next visit starts that way. */
export const BROWSE_KEY = "nyc-golf-browse-v1";

export interface BrowseChoice {
  read(): boolean;
  save(on: boolean): void;
}

/** Without storage, the choice lasts until the page is closed. */
export function browseChoice(storage: () => Storage): BrowseChoice {
  return {
    read() {
      try {
        return storage().getItem(BROWSE_KEY) === "1";
      } catch {
        return false;
      }
    },
    save(on) {
      try {
        if (on) storage().setItem(BROWSE_KEY, "1");
        else storage().removeItem(BROWSE_KEY);
      } catch {
        // The page itself still knows.
      }
    },
  };
}
