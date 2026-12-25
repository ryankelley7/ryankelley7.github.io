// Sign-in links by email: where one leads back to, and what it adds to the page's address.

import { inviteAddress, readRoute } from "./route";

/** Holds the code of an invite in a link, because the part after the # may not survive the way through Firebase. */
const INVITE = "invite";
/** What Firebase adds to the page's address when a link is opened. */
const ADDED = ["apiKey", "oobCode", "mode", "lang", "continueUrl", "tenantId"];

/** The address a link leads back to: this page, with the invite it is open at. */
export function returnAddress(address: string): string {
  const { origin, pathname, hash } = new URL(address);
  const url = new URL(origin + pathname);
  const route = readRoute(hash);
  if (route.page === "invite") url.searchParams.set(INVITE, route.code);
  return url.href;
}

/** The same address with the invite back in its place after the #. */
export function withInvite(address: string): string {
  const url = new URL(address);
  const code = url.searchParams.get(INVITE);
  if (code === null) return address;
  url.searchParams.delete(INVITE);
  if (code) url.hash = inviteAddress(code);
  return url.href;
}

/** Whether the page was opened with a sign-in link, or with what is left of one. */
export function hasLink(address: string): boolean {
  const { searchParams } = new URL(address);
  return ["apiKey", "oobCode", "mode"].some((name) => searchParams.has(name));
}

/** Whether everything that signing in needs is there. Only Firebase knows whether the link still works. */
export function isWhole(link: string): boolean {
  const { searchParams } = new URL(link);
  return Boolean(searchParams.get("apiKey") && searchParams.get("oobCode")) && searchParams.get("mode") === "signIn";
}

/** The same address without what a link added. */
export function withoutLink(address: string): string {
  const url = new URL(address);
  for (const name of ADDED) url.searchParams.delete(name);
  return url.href;
}
