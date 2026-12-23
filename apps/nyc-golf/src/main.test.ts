// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const loadFirebase = vi.fn<() => void>();

// The real setup, but with an empty web config, which is what hides signing in.
vi.mock("./auth/config", async (original) => {
  const { signInSetup } = await original<typeof import("./auth/config")>();
  return { signInSetup: (mode: string, built: boolean) => signInSetup(mode, built, { apiKey: "" }) };
});
vi.mock("./auth/firebase", () => {
  loadFirebase();
  return { createFirebaseBackend: () => new Promise(() => {}) };
});

/** Opens the page as a build in this mode, or the dev server, would. */
async function open(mode: string, built: boolean) {
  vi.stubEnv("MODE", mode);
  vi.stubGlobal("__BUILT__", built);
  await import("./main");
  // Long enough for a dynamic import to have started and finished.
  await new Promise((resolve) => setTimeout(resolve, 50));
}

beforeEach(() => {
  vi.resetModules();
  loadFirebase.mockClear();
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => undefined }));
  document.body.innerHTML = '<main id="app"></main>';
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  localStorage.clear();
});

const friends = () => document.querySelector<HTMLElement>('[data-part="friends"]');

describe("the page as it starts", () => {
  it("hides signing in and loads no Firebase in a production build while the web config is empty", async () => {
    await open("production", true);
    expect(document.querySelectorAll("li.card")).toHaveLength(50);
    expect(friends()?.hidden).toBe(true);
    expect(friends()?.innerHTML).toBe("");
    expect(loadFirebase).not.toHaveBeenCalled();
    document.querySelector<HTMLElement>('button.toggle[aria-label="Mark played: Ballyowen"]')?.click();
    expect(JSON.parse(localStorage.getItem("nyc-golf-record-v1") ?? "")).toEqual({
      version: 1,
      courses: { ballyowen: { played: true, rounds: [] } },
    });
  });

  it("ignores a remembered choice to look around when there is no signing in", async () => {
    localStorage.setItem("nyc-golf-browse-v1", "1");
    await open("production", true);
    expect(document.querySelectorAll("button.toggle")).toHaveLength(50);
    document.querySelector<HTMLElement>('button.toggle[aria-label="Mark played: Ballyowen"]')?.click();
    expect(localStorage.getItem("nyc-golf-record-v1")).toContain("ballyowen");
    window.dispatchEvent(new StorageEvent("storage", { key: "nyc-golf-browse-v1" }));
    expect(document.querySelectorAll("button.toggle")).toHaveLength(50);
  });

  it("offers signing in, and loads Firebase, on the dev server", async () => {
    await open("development", false);
    expect(friends()?.hidden).toBe(false);
    expect(friends()?.textContent).toContain("Continue with Google");
    expect(loadFirebase).toHaveBeenCalledTimes(1);
  });

  it("applies a remembered choice to look around when there is signing in", async () => {
    localStorage.setItem("nyc-golf-browse-v1", "1");
    await open("development", false);
    expect(document.querySelectorAll("button.toggle")).toHaveLength(0);
    expect(friends()?.textContent).toContain("Nothing is saved while you look around.");
  });
});
