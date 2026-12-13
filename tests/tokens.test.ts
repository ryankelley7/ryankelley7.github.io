import { describe, expect, test } from 'vitest';
import { tokens, tokensCss, type Theme } from '../src/styles/tokens.ts';

// WCAG 2 relative luminance and contrast ratio.
function luminance(hex: string): number {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) throw new Error(`Not a six-digit hex colour: ${hex}`);
  const [r, g, b] = [0, 2, 4].map((start) => {
    const channel = parseInt(match[1].slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (lighter + 0.05) / (darker + 0.05);
}

test('the contrast formula matches known values', () => {
  expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
  expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
});

describe.each(Object.entries(tokens))('%s theme', (_name, theme: Theme) => {
  // Every text colour is used on the page background; there is no other surface.
  test.each(['text', 'muted', 'accent'] as const)('%s text has at least 4.5:1 contrast', (token) => {
    expect(contrast(theme[token], theme.bg)).toBeGreaterThanOrEqual(4.5);
  });

  test('focus rings and the status marker (accent) have at least 3:1 contrast', () => {
    expect(contrast(theme.accent, theme.bg)).toBeGreaterThanOrEqual(3);
  });

  test('the accent is a green', () => {
    const [r, g, b] = [1, 3, 5].map((start) => parseInt(theme.accent.slice(start, start + 2), 16));
    expect(g).toBeGreaterThan(r);
    expect(g).toBeGreaterThan(b);
  });
});

test('both themes define the same tokens, and the stylesheet carries every value', () => {
  expect(Object.keys(tokens.dark)).toEqual(Object.keys(tokens.light));
  const css = tokensCss();
  for (const theme of [tokens.light, tokens.dark]) {
    for (const [name, value] of Object.entries(theme)) expect(css).toContain(`--${name}:${value}`);
  }
  expect(css).toContain('@media (prefers-color-scheme:dark)');
});
