// @ts-check
// The shared markup, as strings, so any build that can run JavaScript can use it.

/** @type {Record<string, string>} */
const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
/** @param {string} text */
const escape = (text) => text.replace(/[&<>"]/g, (character) => entities[character] ?? character);

/** @param {string} paths */
const icon = (paths) =>
  `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;

const moon = icon('<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>');
const sun = icon(
  '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
);

const themeSwitch =
  `<button type="button" class="theme-switch">` +
  `<span class="to-dark">${moon}<span class="visually-hidden">Switch to dark mode</span></span>` +
  `<span class="to-light">${sun}<span class="visually-hidden">Switch to light mode</span></span>` +
  `</button>`;

/**
 * The header: "Ryan Kelley", linking to the home page, then the app's name, and the switch.
 * The home page passes `links` to its sections in place of `app`.
 * @param {object} options
 * @param {string} [options.app] The app's name.
 * @param {{ text: string, href: string, download?: string }[]} [options.links]
 * @param {string} [options.name]
 * @param {string} [options.href] Where the name links to.
 * @param {string} [options.label] The navigation's name for screen readers.
 */
export function headerHtml({ app, links, name = 'Ryan Kelley', href = '/', label = 'Site' }) {
  const items = (links ?? []).map(({ text, href, download }) => {
    const saveAs = download === undefined ? '' : ` download="${escape(download)}"`;
    return `<li><a href="${escape(href)}"${saveAs}>${escape(text)}</a></li>`;
  });
  return (
    `<header class="site-header"><nav class="site-nav column" aria-label="${escape(label)}">` +
    `<a class="site-name${app === undefined ? ' site-here' : ''}" href="${escape(href)}">${escape(name)}</a>` +
    (app === undefined ? '' : `<span class="site-app site-here"><span class="site-slash" aria-hidden="true">/</span>${escape(app)}</span>`) +
    (links === undefined ? '' : `<ul class="site-links">${items.join('')}</ul>`) +
    `${themeSwitch}</nav></header>`
  );
}

/**
 * A script without its comment lines and indentation, for putting inline in a page.
 * @param {string} source The text of theme.js.
 */
export function inlineScript(source) {
  return source.replace(/^\s*\/\/.*\n/gm, '').replace(/^\s+/gm, '');
}
