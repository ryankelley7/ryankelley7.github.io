// @ts-check
// Takes the shared style into an app built with Vite: the theme script, the title font's preload and
// the header go into index.html, and the font's licence into the build. The app imports the
// stylesheets itself. An app with a title font of its own names it here, and Newsreader stays out.
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { headerHtml, inlineScript } from './html.js';

const baseCss = fileURLToPath(new URL('./base.css', import.meta.url));
const newsreader = { file: 'newsreader', licence: new URL('./fonts/newsreader-OFL.txt', import.meta.url) };

/**
 * @param {object} options
 * @param {string} options.app The app's name, as the header shows it.
 * @param {{ file: string, licence: URL }} [options.font] The app's own title font, in place of
 *   Newsreader: how its woff2 file's name starts, and where its licence is. The app's stylesheet
 *   declares the font and sets --font-serif.
 */
export function sharedStyle({ app, font = newsreader }) {
  const script = inlineScript(readFileSync(new URL('./theme.js', import.meta.url), 'utf8'));
  const licence = readFileSync(font.licence, 'utf8');
  let base = '/';
  return {
    name: 'shared-style',
    // Before Vite reads the stylesheets, so that a font taken out of base.css never reaches the build.
    enforce: /** @type {const} */ ('pre'),
    /**
     * @param {string} code
     * @param {string} id
     */
    transform(code, id) {
      if (font === newsreader || id !== baseCss) return undefined;
      return { code: code.replace(/@font-face\s*\{[^}]*\}/g, ''), map: null };
    },
    // The dev server serves only the app's own folder unless told otherwise.
    config: () => ({ server: { fs: { allow: ['.', fileURLToPath(new URL('.', import.meta.url))] } } }),
    /** @param {{ base: string }} config */
    configResolved(config) {
      base = config.base;
    },
    /** @this {{ emitFile: (file: { type: 'asset', fileName: string, source: string }) => unknown }} */
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: `assets/${basename(font.licence.pathname)}`, source: licence });
    },
    /**
     * @param {string} html
     * @param {{ bundle?: Record<string, unknown> }} context Has no bundle in the dev server.
     */
    transformIndexHtml(html, { bundle = {} }) {
      const woff2 = Object.keys(bundle).find((file) => basename(file).startsWith(font.file) && file.endsWith('.woff2'));
      const head = /** @type {const} */ ('head');
      return {
        html: html.replace(/<body[^>]*>/, (body) => body + headerHtml({ app })),
        tags: [
          { tag: 'script', children: script, injectTo: head },
          ...(woff2
            ? [{ tag: 'link', attrs: { rel: 'preload', href: base + woff2, as: 'font', type: 'font/woff2', crossorigin: true }, injectTo: head }]
            : []),
        ],
      };
    },
  };
}
