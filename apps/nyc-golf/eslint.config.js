import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig(
  // .claude/worktrees/ holds agent worktrees, which are full copies of this repo.
  globalIgnores(["dist/", "coverage/", "prototype/", ".claude/worktrees/"]),
  js.configs.recommended,
  tseslint.configs.recommended,
  { languageOptions: { parserOptions: { tsconfigRootDir: import.meta.dirname } } },
  // App code runs in the browser; root-level config files run in Node.
  { files: ["src/**"], languageOptions: { globals: globals.browser } },
  { files: ["*.{js,ts}"], languageOptions: { globals: globals.node } },
);
