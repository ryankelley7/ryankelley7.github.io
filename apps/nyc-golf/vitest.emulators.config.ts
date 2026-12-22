import { defineConfig } from "vitest/config";

// The tests of firestore.rules and of the real Firebase code. They need the emulators, which
// `npm run test:emulators` starts first, and vite.config.ts leaves them out of the other tests.
export default defineConfig({
  test: {
    include: ["src/**/*.emulator.test.ts"],
    allowOnly: false,
    // The files share one Firestore emulator, and each clears it between tests.
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
