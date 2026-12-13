// The only place colours are defined. Layout.astro turns these into CSS custom properties
// (--bg, --text and so on), light by default and dark under prefers-color-scheme: dark.
// tests/tokens.test.ts computes WCAG contrast from this file.

export type Theme = {
  /** Page background. */
  bg: string;
  /** Body text and headings. */
  text: string;
  /** Secondary text: metadata, the built-because line, inactive nav links. */
  muted: string;
  /** Hairlines between sections and under the header. */
  rule: string;
  /** The one accent, a deep green: links, focus rings and the status marker only. */
  accent: string;
};

export const tokens: { light: Theme; dark: Theme } = {
  light: {
    bg: '#fbfaf8',
    text: '#1b1b19',
    muted: '#5e5c57',
    rule: '#e3e1dc',
    accent: '#1d5c3f',
  },
  dark: {
    bg: '#141413',
    text: '#ecebe7',
    muted: '#a5a39c',
    rule: '#2c2b29',
    accent: '#7cc49c',
  },
};

function declarations(theme: Theme): string {
  return Object.entries(theme)
    .map(([name, value]) => `--${name}:${value}`)
    .join(';');
}

/** The stylesheet that exposes the tokens to CSS. */
export function tokensCss(): string {
  return (
    `:root{color-scheme:light dark;${declarations(tokens.light)}}` +
    `@media (prefers-color-scheme:dark){:root{${declarations(tokens.dark)}}}`
  );
}
