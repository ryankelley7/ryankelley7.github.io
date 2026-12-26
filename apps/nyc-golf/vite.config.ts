import { fileURLToPath } from "node:url";
import { sharedStyle } from "shared/vite.js";
import { configDefaults, defineConfig } from "vitest/config";

// Agent worktrees are full copies of this repo inside .claude/worktrees/. Skip this
// checkout's own worktrees folder, anchored to this file, so a worktree still watches itself.
const agentWorktrees = fileURLToPath(new URL("./.claude/worktrees/", import.meta.url));

export default defineConfig(({ command }) => ({
  // GitHub Pages serves the app at https://ryankelley7.github.io/nyc-golf/, so assets load from under that path.
  base: "/nyc-golf/",
  plugins: [
    sharedStyle({
      app: "NYC Public Golf",
      font: { file: "barlow-condensed", licence: new URL("./src/fonts/barlow-condensed-OFL.txt", import.meta.url) },
    }),
  ],
  // Whether this is a build, not the dev server. Vite's own PROD flag follows NODE_ENV instead, which the
  // dev server can also run with. src/auth/config.ts keeps the dev server off the live Firebase project.
  define: { __BUILT__: JSON.stringify(command === "build") },
  optimizeDeps: { entries: ["index.html"] },
  server: { watch: { ignored: (path: string) => path.startsWith(agentWorktrees) } },
  test: {
    // Tests that need the Firebase emulators run separately, with vitest.emulators.config.ts.
    exclude: [...configDefaults.exclude, ".claude/worktrees/**", "prototype/**", "src/**/*.emulator.test.ts"],
    // CI already rejects a leftover .only; reject it locally too so verify gives the same answer.
    allowOnly: false,
    // The colour tests read the stylesheets, which Vitest leaves empty unless told otherwise.
    css: true,
  },
}));
