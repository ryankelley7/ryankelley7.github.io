import { loadConfigFromFile } from "vite";
import { describe, expect, it } from "vitest";
import { firebaseConfig, signInSetup } from "./config";

describe("which Firebase project a build uses", () => {
  const live = { apiKey: "key", projectId: "nyc-golf-live" };

  it("hides signing in from a production build while the web config is empty", () => {
    expect(signInSetup("production", true, { ...live, apiKey: "" })).toBeNull();
  });

  it("uses the live project only in a production build", () => {
    expect(signInSetup("production", true, live)).toEqual({ config: live, emulators: false });
    // The dev server can run in production mode too: npm run dev -- --mode production.
    for (const [mode, built] of [["production", false], ["development", false], ["test", false], ["emulators", true]] as const) {
      expect(signInSetup(mode, built, live), mode).toMatchObject({ config: { projectId: "demo-nyc-golf" }, emulators: true });
    }
  });

  it("counts as built only in a build, whatever the dev server's mode is", async () => {
    const flag = async (command: "build" | "serve") => {
      const { config } = (await loadConfigFromFile({ command, mode: "production" }, "vite.config.ts")) ?? {};
      return config?.define?.__BUILT__;
    };
    expect(await flag("build")).toBe("true");
    expect(await flag("serve")).toBe("false");
  });

  it("has the live project's web config, with only the settings the app uses", () => {
    expect(Object.keys(firebaseConfig).sort()).toEqual(["apiKey", "appId", "authDomain", "projectId"]);
    expect(Object.values(firebaseConfig).every(Boolean)).toBe(true);
    expect(firebaseConfig.projectId).toBe("nyc-public-golf");
    expect(firebaseConfig.authDomain).toBe("nyc-public-golf.firebaseapp.com");
    expect(signInSetup("production", true)).toEqual({ config: firebaseConfig, emulators: false });
  });
});
