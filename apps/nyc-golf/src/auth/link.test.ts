import { describe, expect, it } from "vitest";
import { MemoryStorage } from "../test-helpers";
import { EMAIL_KEY, pageAddress, savedEmail, withoutLink } from "./link";

describe("sign-in link addresses", () => {
  it("open the page wherever it is served, with nothing about the host written in", () => {
    expect(pageAddress("https://ryankelley7.github.io/nyc-golf/?mode=signIn#top")).toBe("https://ryankelley7.github.io/nyc-golf/");
    expect(pageAddress("https://golf.vercel.app/nyc-golf/")).toBe("https://golf.vercel.app/nyc-golf/");
    expect(pageAddress("http://localhost:5173/nyc-golf/")).toBe("http://localhost:5173/nyc-golf/");
  });

  it("lose only what the link added once it has been used", () => {
    const base = "https://ryankelley7.github.io/nyc-golf/";
    expect(withoutLink(`${base}?apiKey=k&oobCode=c&mode=signIn&lang=en`)).toBe(base);
    expect(withoutLink(`${base}?view=1&oobCode=c&mode=signIn#list`)).toBe(`${base}?view=1#list`);
  });
});

describe("the address a link was sent to", () => {
  it("is kept under a key that starts with the app's folder name, until it is cleared", () => {
    const storage = new MemoryStorage();
    const email = savedEmail(() => storage);
    expect(email.get()).toBe("");
    email.set("al@example.test");
    expect(EMAIL_KEY).toBe("nyc-golf-email-v1");
    expect(storage.getItem(EMAIL_KEY)).toBe("al@example.test");
    expect(email.get()).toBe("al@example.test");
    email.clear();
    expect(storage.length).toBe(0);
  });

  it("is simply not known when storage is unavailable", () => {
    const email = savedEmail(() => {
      throw new DOMException("The operation is insecure.", "SecurityError");
    });
    email.set("al@example.test");
    email.clear();
    expect(email.get()).toBe("");
  });
});
