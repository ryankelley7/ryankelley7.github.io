import { fileURLToPath } from "node:url";
import { sharedStyle } from "shared/vite.js";
import { configDefaults, defineConfig } from "vitest/config";

// Agent worktrees are full copies of this repo inside .claude/worktrees/. Skip this
// checkout's own worktrees folder, anchored to this file, so a worktree still watches itself.
const agentWorktrees = fileURLToPath(new URL("./.claude/worktrees/", import.meta.url));

export default defineConfig(({ command, mode }) => ({
  // GitHub Pages serves the app at https://ryankelley7.github.io/cinevenn/, so assets load from under that path.
  base: "/cinevenn/",
  plugins: [sharedStyle({ app: "CineVenn", font: { file: "bebas-neue", licence: new URL("./src/fonts/bebas-neue-OFL.txt", import.meta.url) } })],
  // False only in a production build, the one copy of the page that may use the live addresses. The
  // build drops everything behind it, such as the form that stands in for Google's window.
  define: { __EMULATORS__: JSON.stringify(command !== "build" || mode !== "production") },
  // Vite's stand-in for browsers without modulepreload only fetches files a little sooner, and it would take 700
  // bytes of the first script. They work without it.
  build: { modulePreload: { polyfill: false } },
  optimizeDeps: { entries: ["index.html"] },
  server: { watch: { ignored: (path: string) => path.startsWith(agentWorktrees) } },
  test: {
    // These two need the Firebase emulators, so each runs with a config of its own.
    exclude: [...configDefaults.exclude, ".claude/worktrees/**", "tests/acceptance/**", "tests/emulators/**"],
    // CI already rejects a leftover .only; reject it locally too so verify gives the same answer.
    allowOnly: false,
    // The tests in tests/ drive a real Chrome, which can be slow to get going on a busy machine.
    testTimeout: 20_000,
    // The colour tests read the stylesheets, which Vitest leaves empty unless told otherwise.
    css: true,
  },
}));
