import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// The build's own tests that need the Firebase emulators, which `npm run test:emulators` starts first.
export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  cacheDir: fileURLToPath(new URL("../../node_modules/.vite", import.meta.url)),
  test: {
    include: ["*.test.ts"],
    allowOnly: false,
    // The files share the emulators, and each test clears them.
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});
