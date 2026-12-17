import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

// Agent worktrees are full copies of this repo inside .claude/worktrees/. Skip this
// checkout's own worktrees folder, anchored to this file, so a worktree still watches itself.
const agentWorktrees = fileURLToPath(new URL("./.claude/worktrees/", import.meta.url));

export default defineConfig({
  optimizeDeps: { entries: ["index.html"] },
  server: { watch: { ignored: (path: string) => path.startsWith(agentWorktrees) } },
  test: {
    exclude: [...configDefaults.exclude, ".claude/worktrees/**", "prototype/**"],
    // CI already rejects a leftover .only; reject it locally too so verify gives the same answer.
    allowOnly: false,
  },
});
