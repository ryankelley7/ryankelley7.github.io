// @ts-check
import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import astro from 'eslint-plugin-astro';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
  globalIgnores(['dist/', '.astro/', '.test-builds/']),
  js.configs.recommended,
  tseslint.configs.recommended,
  astro.configs.recommended,
  {
    files: ['*.config.{js,mjs,ts}'],
    languageOptions: { globals: globals.node },
  },
  // The files in shared/, which `npm run lint` checks from that folder with this config.
  {
    files: ['theme.js'],
    languageOptions: { globals: globals.browser, sourceType: 'script' },
  },
  {
    files: ['vite.js'],
    languageOptions: { globals: globals.node },
  },
);
