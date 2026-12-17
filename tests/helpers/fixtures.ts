// Project files for the throwaway builds in global-setup.ts.
import { site } from '../../src/data/site.ts';

type Fields = Record<string, unknown>;

const valid: Fields = {
  title: 'Example',
  pitch: 'A one-line pitch.',
  builtBecause: 'I wanted it to exist.',
  status: 'live',
  tech: ['TypeScript'],
  started: '2025-03',
};

/** A project file. Values are written as JSON, which YAML reads as-is. */
export function project(overrides: Fields, omit: string[] = []): string {
  const fields: Fields = { ...valid, ...overrides };
  const lines = Object.entries(fields)
    .filter(([key]) => !omit.includes(key))
    .map(([key, value]) => `${key}: ${JSON.stringify(value)}`);
  return `---\n${lines.join('\n')}\n---\n`;
}

const longWord = 'Supercalifragilisticexpialidocious'.repeat(3);

export const fixtures = {
  // Several valid projects covering links, ordering, every status and long text.
  many: {
    'site-and-repo.md': project({
      title: 'Zebra',
      started: '2026-05',
      links: { site: 'https://zebra.example.com/app', repo: 'https://github.com/example/zebra' },
      image: { src: './zebra.svg', alt: 'A zebra.' },
    }),
    'zebra.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>',
    'repo-only.md': project({
      title: 'Apple',
      started: '2026-05',
      status: 'planned',
      links: { repo: 'https://www.github.com/example/apple' },
    }),
    'no-links.md': project({ title: 'Newest', started: '2026-11', status: 'in-progress' }),
    'oldest.md': project({
      title: `Oldest ${longWord}`,
      pitch: `A pitch with a very long word, ${longWord}, that has to wrap inside the column.`,
      started: '2019-01',
      status: 'retired',
      tech: [],
    }),
    // The date is not quoted here, the way it is written in SPEC.md.
    'unquoted-date.md': '---\ntitle: Middle\npitch: A pitch.\nbuiltBecause: A reason.\nstatus: live\ntech: [Go]\nstarted: 2024-12\n---\n',
  },
  // Links to pages on this site, which show their path as well as the host.
  'own-site': {
    'app.md': project({ title: 'App', links: { site: `${site.url}/app/` } }),
    'home.md': project({ title: 'Home', links: { site: `${site.url}/` } }),
    'www.md': project({ title: 'Www', links: { site: `${site.url.replace('://', '://www.')}/tool//` } }),
  },
  empty: {},
  // Each of these must fail the build and name the file and the field.
  'missing-field': { 'broken-entry.md': project({}, ['pitch']) },
  'unknown-status': { 'broken-entry.md': project({ status: 'abandoned' }) },
  'malformed-url': { 'broken-entry.md': project({ links: { site: 'not a url' } }) },
  'script-url': { 'broken-entry.md': project({ links: { repo: 'javascript:alert(1)' } }) },
  'image-without-alt': { 'broken-entry.md': project({ image: { src: './picture.png' } }) },
  'two-line-pitch': { 'broken-entry.md': project({ pitch: 'First line.\nSecond line.' }) },
  'bad-date': { 'broken-entry.md': project({ started: 'October 2026' }) },
} satisfies Record<string, Record<string, string>>;

export type FixtureName = keyof typeof fixtures;
