// @ts-check
import { fileURLToPath } from 'node:url';
import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';
import { site } from './src/data/site.ts';

// https://astro.build/config
export default defineConfig({
  // The address is defined once, in the site data file.
  site: site.url,
  integrations: [sitemap()],
  build: {
    // One small stylesheet: inlining it saves a render-blocking request.
    inlineStylesheets: 'always',
  },
  vite: {
    // The browsers Vite's own default covers. Astro's is newer, and leaves out phones that cannot
    // read light-dark(), which the shared colours are written in. Vite rewrites it for them.
    build: { cssTarget: ['chrome111', 'edge111', 'firefox114', 'safari16.4'] },
    // The dev server serves only this folder unless told otherwise, and the shared style is outside it.
    server: { fs: { allow: ['.', fileURLToPath(new URL('../../shared/', import.meta.url))] } },
  },
});
