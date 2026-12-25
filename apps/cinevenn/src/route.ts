// The addresses of the pages, which come after the # because GitHub Pages serves only one file.

export type Route =
  | { page: "swipe" | "movies" | "friends" | "match" }
  | { page: "friend"; id: string }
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
  if (page === "movies" || page === "match") return { page };
  return { page: "swipe" };
}

export const friendAddress = (id: string) => `#/friends/${encodeURIComponent(id)}`;

export const inviteAddress = (code: string) => `#/invite/${encodeURIComponent(code)}`;

/** The full address of an invite link, on the site that this page is on. */
export const inviteLink = (code: string) => `${location.origin}${location.pathname}${inviteAddress(code)}`;
