// @ts-check
// Takes the shared style into an app built with Vite: the theme script, the font's preload and the
// header go into index.html, and the font's licence into the build. The app imports the stylesheets
// itself.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { headerHtml, inlineScript } from './html.js';

/** @param {{ app: string }} options The app's name, as the header shows it. */
export function sharedStyle({ app }) {
  const script = inlineScript(readFileSync(new URL('./theme.js', import.meta.url), 'utf8'));
  const licence = readFileSync(new URL('./fonts/newsreader-OFL.txt', import.meta.url), 'utf8');
  let base = '/';
  return {
    name: 'shared-style',
    // The dev server serves only the app's own folder unless told otherwise.
    config: () => ({ server: { fs: { allow: ['.', fileURLToPath(new URL('.', import.meta.url))] } } }),
    /** @param {{ base: string }} config */
    configResolved(config) {
      base = config.base;
    },
    /** @this {{ emitFile: (file: { type: 'asset', fileName: string, source: string }) => unknown }} */
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'assets/newsreader-OFL.txt', source: licence });
    },
    /**
     * @param {string} html
     * @param {{ bundle?: Record<string, unknown> }} context Has no bundle in the dev server.
     */
    transformIndexHtml(html, { bundle = {} }) {
      const font = Object.keys(bundle).find((file) => /newsreader.*\.woff2$/.test(file));
      const head = /** @type {const} */ ('head');
      return {
        html: html.replace(/<body[^>]*>/, (body) => body + headerHtml({ app })),
        tags: [
          { tag: 'script', children: script, injectTo: head },
          ...(font
            ? [{ tag: 'link', attrs: { rel: 'preload', href: base + font, as: 'font', type: 'font/woff2', crossorigin: true }, injectTo: head }]
            : []),
        ],
      };
    },
  };
}
