import { describe, expect, it } from "vitest";
import type { Account } from "./backend";
import { COURSES } from "./courses";
import { friendsWhoPlayed, leaderboard, readGroup } from "./friends";

const round = (score: number | null = 90) => ({ id: crypto.randomUUID(), date: "2026-10-01", score, notes: "" });

const account = (name: string, courses: unknown): Account => ({
  name,
  record: JSON.stringify({ version: 1, courses }),
  deleted: [],
  createdAt: 1,
});

/** Marks the courses at these ranks played, with this many rounds on the first. */
const ranks = (list: number[], rounds = 0) =>
  Object.fromEntries(
    list.map((rank, i) => [
      COURSES.find((course) => course.rank === rank)?.id,
      { played: true, rounds: i === 0 ? Array.from({ length: rounds }, () => round()) : [] },
    ]),
  );

const board = (accounts: Record<string, Account>) =>
  leaderboard(COURSES, readGroup(new Map(Object.entries(accounts)))).map((row) => [row.position, row.name]);

describe("leaderboard", () => {
  it("orders by courses played, then top 25 played, then rounds, then name", () => {
    expect(
      board({
        a: account("Few", ranks([1, 2], 9)),
        b: account("Low ranks", ranks([30, 31, 32], 5)),
        c: account("Zoe", ranks([1, 2, 30], 2)),
        d: account("Adam", ranks([1, 2, 31], 2)),
        e: account("Rounds", ranks([1, 2, 30], 3)),
      }),
    ).toEqual([
      [1, "Rounds"],
      [2, "Adam"],
      [2, "Zoe"],
      [4, "Low ranks"],
      [5, "Few"],
    ]);
  });

  it("counts courses, top 25 and rounds over listed courses only", () => {
    const [row] = leaderboard(
      COURSES,
      readGroup(new Map([["a", account("Al", { ...ranks([1, 25, 26], 2), retired: { played: true, rounds: [round()] } })]])),
    );
    expect(row).toMatchObject({ played: 3, top25: 2, rounds: 2 });
  });

  it("lists two friends with the same name", () => {
    expect(board({ a: account("Sam", ranks([1])), b: account("Sam", ranks([1, 2])) })).toEqual([
      [1, "Sam"],
      [2, "Sam"],
    ]);
  });

  it("puts a record that fails the validator last, with no position, and keeps the others", () => {
    const people = {
      a: { ...account("Broken", {}), record: "{oops" },
      b: account("Bad round", { ballyowen: { rounds: [{ date: "never" }] } }),
      c: account("Sam", {}),
    };
    expect(board(people)).toEqual([
      [1, "Sam"],
      [null, "Bad round"],
      [null, "Broken"],
    ]);
  });
});

describe("friends who have played a course", () => {
  it("are listed by name with the summary the list uses", () => {
    const friends = readGroup(
      new Map(
        Object.entries({
          a: account("Zoe", { ballyowen: { played: true, rounds: [round(92), round(84)] } }),
          b: account("Adam", { ballyowen: { played: true } }),
          c: account("Not yet", { ballyowen: { played: false } }),
          d: { ...account("Broken", {}), record: "" },
        }),
      ),
    );
    expect(friendsWhoPlayed(friends, "ballyowen")).toEqual([
      { name: "Adam", summary: "Played" },
      { name: "Zoe", summary: "2 rds · best 84" },
    ]);
    expect(friendsWhoPlayed(friends, "rock-spring")).toEqual([]);
  });
});
