import { expect, it } from "vitest";
import { another, asUsername, usernameFrom } from "./username";

/** The rule in SPEC.md, which the API goes by. */
const GOOD = /^[a-z0-9_]{3,20}$/;

it("R29: reads a username as the API does", () => {
  expect(asUsername(" @Ben_99 ")).toBe("ben_99");
});

it.each([
  ["Ryan Kelley", "ryankelley"],
  ["  José Ñandú ", "josenandu"],
  ["Anne-Marie O'Neil", "annemarieoneil"],
  ["Al", "al3"],
  ["X", "x23"],
  ["A very long name that goes on", "averylongnamethatgoe"],
  ["Юрий", ""],
  ["", ""],
])("R3: makes one from the name %s", (name, username) => {
  expect(usernameFrom(name)).toBe(username);
  if (username) expect(username).toMatch(GOOD);
});

it("R3: makes another one that is like it, or one from nothing", () => {
  expect(another("Olive")).toMatch(/^olive\d{2,4}$/);
  expect(another("Юрий")).toMatch(/^movie\d{2,4}$/);
  const long = another("A very long name that goes on");
  expect(long).toMatch(/^averylongnametha\w*\d{2,4}$/);
  expect(long).toMatch(GOOD);
});
