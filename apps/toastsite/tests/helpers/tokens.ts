// The shared colours, for checking what the built page shows.
import { readFileSync } from 'node:fs';
import { parseColors } from 'shared/colors.js';

export const sharedDirectory = new URL('../../../../shared/', import.meta.url);
export const sharedFile = (name: string) => readFileSync(new URL(name, sharedDirectory), 'utf8');
export const tokens = parseColors(sharedFile('base.css'));
export const rgb = (hex: string) =>
  `rgb(${[1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16)).join(', ')})`;
