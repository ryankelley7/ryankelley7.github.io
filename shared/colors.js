// @ts-check
// Colours for code that cannot use CSS variables, such as an SVG icon or a contrast test.

/**
 * Every colour a stylesheet defines as `--name: light-dark(#light, #dark)`, or as `--name: #same`
 * for both themes.
 * @param {string} css
 * @returns {{ light: Record<string, string>, dark: Record<string, string> }}
 */
export function parseColors(css) {
  /** @type {{ light: Record<string, string>, dark: Record<string, string> }} */
  const colors = { light: {}, dark: {} };
  const definition = /--([\w-]+):\s*(?:light-dark\(\s*(#[0-9a-f]{6}),\s*(#[0-9a-f]{6})\s*\)|(#[0-9a-f]{6}))\s*;/gi;
  for (const [, name = '', light, dark, both = ''] of css.matchAll(definition)) {
    colors.light[name] = light ?? both;
    colors.dark[name] = dark ?? both;
  }
  return colors;
}

/** @param {string} hex WCAG 2 relative luminance of a six-digit hex colour. */
function luminance(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`Not a six-digit hex colour: ${hex}`);
  /** @param {number} start */
  const channel = (start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/**
 * The WCAG 2 contrast ratio of two six-digit hex colours, from 1 to 21.
 * @param {string} a
 * @param {string} b
 */
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
