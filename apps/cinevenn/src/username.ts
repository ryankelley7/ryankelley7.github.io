// The name that friends find somebody by. The API has the last word on which ones are fine.

import { el, newId } from "./dom";

const SHORTEST = 3;
const LONGEST = 20;

/** Reads what somebody typed the way the API does. */
export const asUsername = (typed: string): string => typed.trim().toLowerCase().replace(/^@/, "");

/** Makes a username from somebody's name, or an empty string when that has no letter for one. */
export function usernameFrom(name: string, digits = ""): string {
  const letters = name
    .normalize("NFD")
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "");
  if (!letters) return "";
  const end = digits || (letters.length < SHORTEST ? "123".slice(letters.length - SHORTEST) : "");
  return letters.slice(0, LONGEST - end.length) + end;
}

/** Another one like it, for when that is taken or a name in other letters makes none. */
export function another(name: string): string {
  const digits = String(Math.floor(10 + Math.random() * 9990));
  return usernameFrom(name, digits) || usernameFrom("movie", digits);
}

/** A field for a username, with what goes for all of them. */
export function usernameField(value = ""): HTMLInputElement {
  return el("input", { class: "field", id: newId("username"), type: "text", autocomplete: "off", autocapitalize: "none", autocorrect: "off", spellcheck: "false", value });
}
