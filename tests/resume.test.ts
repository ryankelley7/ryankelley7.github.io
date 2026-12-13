import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, inject, test } from 'vitest';
import { root } from './helpers/build.ts';

test('public/resume.pdf exists and is a PDF', async () => {
  const pdf = await readFile(join(root, 'public', 'resume.pdf'));
  expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  expect(pdf.length).toBeGreaterThan(10_000);
});

test('the build publishes the same file at /resume.pdf', async () => {
  const source = await readFile(join(root, 'public', 'resume.pdf'));
  const built = await readFile(join(inject('site').dist, 'resume.pdf'));
  expect(built.equals(source)).toBe(true);
});
