import { expect, it } from "vitest";
import { type Setup, setupFor } from "./config";

const complete: Setup = { api: "https://api.test", firebase: { apiKey: "key", authDomain: "domain", projectId: "project", appId: "app" } };

it("uses the live addresses only in a production build, and only once all of them are there", () => {
  expect(setupFor(false, {}, complete)).toBe(complete);
  expect(setupFor(false, {}, { ...complete, api: "" })).toBeNull();
  for (const missing of Object.keys(complete.firebase)) expect(setupFor(false, {}, { ...complete, firebase: { ...complete.firebase, [missing]: "" } })).toBeNull();
  const local = setupFor(true, {}, complete);
  expect(local?.firebase.projectId).toBe("demo-cinevenn");
  expect(local?.api).toBe("http://127.0.0.1:8787");
  expect(local?.authEmulator).toBe("http://127.0.0.1:9099");
});

it("takes the emulators' addresses from the environment", () => {
  const env = { VITE_API_URL: "http://127.0.0.1:1", VITE_AUTH_EMULATOR_URL: "http://127.0.0.1:2" };
  expect(setupFor(true, env)).toMatchObject({ api: env.VITE_API_URL, authEmulator: env.VITE_AUTH_EMULATOR_URL });
});

it("ignores them in a production build", () => {
  expect(setupFor(false, { VITE_API_URL: "http://127.0.0.1:1" }, complete)?.api).toBe(complete.api);
});
