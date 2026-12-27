// The addresses of the pages, which come after the # because GitHub Pages serves only one file.

export type Route =
  | { page: "swipe" | "movies" | "friends" | "match" }
  | { page: "friend" | "party"; id: string }
  /** `party` is the one that it leads on to, or empty. */
  | { page: "taste"; party: string }
  | { page: "invite"; code: string };

/** Reads the part of the address from the # on. An address nobody knows is the Swipe page. */
export function readRoute(hash: string): Route {
  const [page = "", detail = ""] = hash.replace(/^#?\/?/, "").split("/");
  let value = "";
  try {
    value = decodeURIComponent(detail);
  } catch {
    // Not an address this app has made.
  }
  if (page === "invite" && value) return { page, code: value };
  if (page === "friends") return value ? { page: "friend", id: value } : { page };
  if (page === "party" && value) return { page, id: value };
  if (page === "match" || page === "party") return { page: "match" };
  if (page === "taste") return { page, party: value };
  if (page === "movies") return { page };
  return { page: "swipe" };
}

/** The app's own address, with no page in it. */
export const isPlain = (hash: string) => /^#?\/?$/.test(hash);

export const friendAddress = (id: string) => `#/friends/${encodeURIComponent(id)}`;

export const partyAddress = (id: string) => `#/party/${encodeURIComponent(id)}`;

/** The questions about someone's taste, which lead on to this party. */
export const tasteAddress = (party: string) => `#/taste/${encodeURIComponent(party)}`;

export const inviteAddress = (code: string) => `#/invite/${encodeURIComponent(code)}`;

/** The full address of an invite link, on the site that this page is on. */
export const inviteLink = (code: string) => `${location.origin}${location.pathname}${inviteAddress(code)}`;
