import { expect, it } from "vitest";
import { dragTo } from "./drag";

const WIDTH = 340;

it.each([
  ["right", 100, 20, "want"],
  ["left", -100, 20, "no"],
  ["up", 20, -100, "seen"],
  ["down", 20, 100, null],
])("R5: a swipe %s is %4$s", (_, x, y, mark) => {
  expect(dragTo(x, y, WIDTH).mark).toBe(mark);
});

it("R18: marks only after a quarter of the card's width", () => {
  expect(dragTo(84, 0, WIDTH).progress).toBeLessThan(1);
  expect(dragTo(85, 0, WIDTH).progress).toBe(1);
  expect(dragTo(0, -84, WIDTH).progress).toBeLessThan(1);
  expect(dragTo(0, -300, WIDTH).progress).toBe(1);
  expect(dragTo(0, 300, WIDTH).progress).toBe(0);
});
