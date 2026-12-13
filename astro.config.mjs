// @ts-check
import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';

// https://astro.build/config
export default defineConfig({
  site: 'https://ryankelley7.github.io',
  integrations: [sitemap()],
  build: {
    // One small stylesheet: inlining it saves a render-blocking request.
    inlineStylesheets: 'always',
  },
});
