// @ts-check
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
});
