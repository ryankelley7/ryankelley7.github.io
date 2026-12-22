import { describe, expect, it } from "vitest";
import { firebaseConfig, signInSetup } from "./config";

describe("which Firebase project a build uses", () => {
  const live = { apiKey: "key", projectId: "nyc-golf-live" };

  it("hides signing in from a production build while the web config is empty", () => {
    expect(signInSetup("production", { ...live, apiKey: "" })).toBeNull();
  });

  it("uses the live project only in a production build", () => {
    expect(signInSetup("production", live)).toEqual({ config: live, emulators: false });
    for (const mode of ["development", "emulators", "test"]) {
      expect(signInSetup(mode, live), mode).toMatchObject({ config: { projectId: "demo-nyc-golf" }, emulators: true });
    }
  });

  it("has a web config that is either still empty or complete", () => {
    const { apiKey, authDomain, projectId, appId } = firebaseConfig;
    const filled = [apiKey, authDomain, projectId, appId].filter(Boolean).length;
    expect([0, 4]).toContain(filled);
  });
});
