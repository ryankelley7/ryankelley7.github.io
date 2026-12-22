// The link preview image's source. scripts/social-preview.ts draws it, and a test uses the
// fingerprint to notice when the committed image is older than the copy, colours or font.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { crc32 } from 'node:zlib';
import { parseColors } from 'shared/colors.js';
import { site } from '../../src/data/site.ts';

const shared = new URL('../../../../shared/', import.meta.url);
const KEYWORD = 'social-preview-source';

const escapeHtml = (value: string) => value.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** The HTML page that is photographed: the name and headline in the site's typography. */
export async function socialPreviewHtml(): Promise<string> {
  const font = await readFile(new URL('fonts/newsreader-latin-wght-400-700.woff2', shared));
  const { bg, text, muted } = parseColors(await readFile(new URL('base.css', shared), 'utf8')).light;
  const { width, height } = site.socialImage;
  return `<!doctype html>
<meta charset="utf-8">
<style>
  @font-face {
    font-family: Newsreader;
    src: url(data:font/woff2;base64,${font.toString('base64')}) format('woff2');
    font-weight: 400 700;
  }
  html, body { margin: 0; }
  body {
    box-sizing: border-box;
    width: ${width}px;
    height: ${height}px;
    padding: 76px 88px 72px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    background: ${bg};
    color: ${text};
    font-family: system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .name { font-size: 32px; font-weight: 600; }
  h1 {
    margin: 0;
    max-width: 960px;
    font-family: Newsreader, Georgia, serif;
    font-size: 84px;
    font-weight: 500;
    line-height: 1.08;
    letter-spacing: -0.015em;
    text-wrap: balance;
  }
  .address {
    color: ${muted};
    font-family: ui-monospace, 'SF Mono', SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 24px;
  }
</style>
<div class="name">${escapeHtml(site.name)}</div>
<h1>${escapeHtml(site.headline)}</h1>
<div class="address">${escapeHtml(new URL(site.url).host)}</div>`;
}

export function fingerprint(html: string): string {
  return createHash('sha256').update(html).digest('hex');
}

/** Returns the PNG with the fingerprint stored in a text chunk right after the header chunk. */
export function stampPng(png: Uint8Array, value: string): Buffer {
  const body = Buffer.concat([Buffer.from('tEXt'), Buffer.from(`${KEYWORD}\0${value}`, 'latin1')]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(body.length - 4);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(body));
  // 8 bytes of signature, then the 25-byte IHDR chunk.
  const headerEnd = 33;
  return Buffer.concat([png.subarray(0, headerEnd), length, body, checksum, png.subarray(headerEnd)]);
}

/** Reads the fingerprint back out of a stamped PNG. */
export function readStamp(png: Buffer): string | undefined {
  const start = png.indexOf(`tEXt${KEYWORD}\0`, 0, 'latin1');
  if (start < 4) return undefined;
  const length = png.readUInt32BE(start - 4);
  return png.subarray(start + 4 + KEYWORD.length + 1, start + 4 + length).toString('latin1');
}
