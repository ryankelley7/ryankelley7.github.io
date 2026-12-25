import { expect, it } from "vitest";
import { hasLink, isWhole, returnAddress, withInvite, withoutLink } from "./email-link";

const PAGE = "https://site.test/cinevenn/";
const ADDED = "apiKey=key&oobCode=code&mode=signIn&lang=en";

it.each([
  [PAGE, PAGE],
  [`${PAGE}?from=mail#/movies`, PAGE],
  [`${PAGE}#/invite/AB-1_2`, `${PAGE}?invite=AB-1_2`],
  [`${PAGE}?${ADDED}#/invite/a%26b`, `${PAGE}?invite=a%26b`],
])("R21: a link asked for at %s leads to %s", (open, back) => {
  expect(returnAddress(open)).toBe(back);
});

it("E5: puts the invite back after the #, whatever is in it", () => {
  for (const code of ["AB-1_2", "a&b=c#d/e?f", "é %41"]) {
    const open = `${PAGE}#/invite/${encodeURIComponent(code)}`;
    const opened = `${returnAddress(open)}&${ADDED}`;
    expect(withoutLink(withInvite(opened))).toBe(open);
  }
  expect(withInvite(`${PAGE}?invite=`)).toBe(PAGE);
  expect(withInvite(`${PAGE}#/match`)).toBe(`${PAGE}#/match`);
});

it("E13: tells a whole link from what is left of one, and from any other address", () => {
  const read = (query: string) => [hasLink(PAGE + query), isWhole(PAGE + query)];
  expect(read(`?${ADDED}`)).toEqual([true, true]);
  for (const part of ["?apiKey=key", "?apiKey=key&oobCode=&mode=signIn", "?apiKey=key&mode=signIn", "?oobCode=code&mode=signIn", "?apiKey=key&oobCode=code&mode=si"]) expect(read(part), part).toEqual([true, false]);
  expect(read("?from=mail")).toEqual([false, false]);
});
