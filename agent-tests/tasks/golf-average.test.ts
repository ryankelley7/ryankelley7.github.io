// Tries the average in a course's record summary. ideas.mjs copies this into the golf app.
import { expect, it } from "vitest";
import { recordSummary } from "./list";

const summary = (...scores: (number | null)[]) => recordSummary({ played: true, rounds: scores.map((score, at) => ({ id: `r${at}`, date: "2026-10-01", score, notes: "" })) });

it("shows the average in whole strokes", () => {
  expect(summary(84, 88, 93)).toBe("3 rds · best 84 · avg 88");
});

it("leaves rounds without a score out of it", () => {
  expect(summary(84, null, 92)).toBe("3 rds · best 84 · avg 88");
});

it("needs two scores", () => {
  expect(summary(84)).toBe("1 rd · best 84");
  expect(summary(84, null)).toBe("2 rds · best 84");
  expect(summary()).toBe("Played");
});
