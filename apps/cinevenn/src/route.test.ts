// @vitest-environment jsdom
import { expect, it } from "vitest";
import { friendAddress, inviteLink, isPlain, partyAddress, readRoute, tasteAddress } from "./route";

it.each([
  ["", { page: "swipe" }],
  ["#/swipe", { page: "swipe" }],
  ["#/movies", { page: "movies" }],
  ["#/friends", { page: "friends" }],
  ["#/match", { page: "match" }],
  ["#/party/abc", { page: "party", id: "abc" }],
  ["#/party/", { page: "match" }],
  ["#/taste", { page: "taste", party: "" }],
  ["#/invite/ABC-1_2", { page: "invite", code: "ABC-1_2" }],
  ["#/invite/", { page: "swipe" }],
  ["#/invite/%E0%A4%A", { page: "swipe" }],
  ["#/nowhere/at-all", { page: "swipe" }],
])("reads %s", (hash, route) => {
  expect(readRoute(hash)).toEqual(route);
});

it("reads back the addresses it makes", () => {
  history.replaceState(null, "", "/cinevenn/?from=mail#/movies");
  expect(inviteLink("ABC")).toBe(`${location.origin}/cinevenn/#/invite/ABC`);
  expect(readRoute(friendAddress("a/b?c"))).toEqual({ page: "friend", id: "a/b?c" });
  expect(readRoute(partyAddress("a/b?c"))).toEqual({ page: "party", id: "a/b?c" });
  expect(readRoute(tasteAddress("a/b?c"))).toEqual({ page: "taste", party: "a/b?c" });
});

it.each([["", true], ["#", true], ["#/", true], ["#/swipe", false], ["#/invite/ABC", false]])("knows that %j is the app's plain address: %s", (hash, plain) => {
  expect(isPlain(hash)).toBe(plain);
});
