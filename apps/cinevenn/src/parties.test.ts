import { expect, it } from "vitest";
import { endOf, namesOf } from "./parties";

const others = (...names: string[]) => names.map((name) => ({ id: name, name }));

it("names everyone in a small party, and only some of a large one", () => {
  expect(namesOf([])).toBe("");
  expect(namesOf(others("Ben"))).toBe("Ben");
  expect(namesOf(others("Ben", "Cleo", "Dana", "Eli"))).toBe("Ben, Cleo, Dana, and Eli");
  expect(namesOf(others("Ben", "Cleo", "Dana", "Eli", "Finn"))).toBe("Ben, Cleo, Dana, and 2 others");
});

it("R27: says when a party ends", () => {
  const now = new Date(2026, 11, 31, 22, 15);
  expect(endOf({ ends: new Date(2026, 11, 31, 23, 5).toISOString() }, now)).toBe("today at 11:05 PM");
  expect(endOf({ ends: new Date(2027, 0, 1, 22, 15).toISOString() }, now)).toBe("tomorrow at 10:15 PM");
});
