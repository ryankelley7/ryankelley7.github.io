// Runs the API for `npm run dev`, inside the Firebase emulators that `npm run emulators` starts.
// Its movies are made up, unless TMDB_TOKEN is set: then they come from TMDB. Stop it with Ctrl-C.
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { startTmdb, TMDB_TOKEN } from "../tests/acceptance/tmdb.ts";

const PORT = "8787"; // the same as in src/config.ts
const { TMDB_TOKEN: token, OWNER_EMAIL: owner = "owner@example.com" } = process.env;

const binary = join(mkdtempSync(join(tmpdir(), "cinevenn-api-")), "api");
execFileSync("go", ["build", "-o", binary, "."], { cwd: fileURLToPath(new URL("../api", import.meta.url)), stdio: "inherit" });

const api = spawn(binary, [], {
  env: {
    ...process.env,
    PORT,
    OWNER_EMAIL: owner,
    FIREBASE_PROJECT_ID: "demo-cinevenn",
    ALLOWED_ORIGINS: "http://localhost:5173,http://127.0.0.1:5173",
    ...(token ? {} : { TMDB_TOKEN, TMDB_BASE_URL: (await startTmdb()).url }),
  },
  stdio: "inherit",
});
api.on("exit", (code) => process.exit(code ?? 1));
process.on("SIGINT", () => api.kill());
process.on("SIGTERM", () => api.kill());

console.log(`The API is ready. Run npm run dev in another terminal, then sign in as ${owner}, who needs no invite.`);
