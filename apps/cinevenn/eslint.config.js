import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig(
  // .claude/worktrees/ holds agent worktrees, which are full copies of this repo.
  globalIgnores(["dist/", "coverage/", ".claude/worktrees/"]),
  js.configs.recommended,
  tseslint.configs.recommended,
  { languageOptions: { parserOptions: { tsconfigRootDir: import.meta.dirname } } },
  // App code runs in the browser; config files, scripts and tests run in Node.
  { files: ["src/**"], languageOptions: { globals: globals.browser } },
  { files: ["*.{js,ts}", "scripts/**", "tests/**"], languageOptions: { globals: globals.node } },
  // Taking a property out with { left, ...rest } leaves `left` unused on purpose. An acceptance test does that.
  { rules: { "@typescript-eslint/no-unused-vars": ["error", { ignoreRestSiblings: true }] } },
);
