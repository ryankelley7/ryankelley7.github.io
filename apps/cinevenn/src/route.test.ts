// @vitest-environment jsdom
import { expect, it } from "vitest";
import { friendAddress, inviteLink, readRoute } from "./route";

it.each([
  ["", { page: "swipe" }],
  ["#/swipe", { page: "swipe" }],
  ["#/movies", { page: "movies" }],
  ["#/friends", { page: "friends" }],
  ["#/match", { page: "match" }],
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
});
