import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// The acceptance tests of SPEC.md. They need the Firebase emulators, which `npm run test:acceptance`
// starts first.
export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  test: {
    include: ["*.test.ts"],
    allowOnly: false,
    // The files share the emulators, and each test clears them.
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 180_000,
  },
});
