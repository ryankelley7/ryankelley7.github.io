// Runs once before the tests: builds the real site into dist/ and every fixture site.
import type { TestProject } from 'vitest/node';
import { buildFixture, buildSite, type BuildResult } from './build.ts';
import { fixtures, type FixtureName } from './fixtures.ts';

declare module 'vitest' {
  export interface ProvidedContext {
    site: BuildResult;
    fixtures: Record<FixtureName, BuildResult>;
  }
}

export default async function setup(project: TestProject) {
  const names = Object.keys(fixtures) as FixtureName[];
  const [site, ...built] = await Promise.all([
    buildSite(),
    ...names.map((name) => buildFixture(name, fixtures[name])),
  ]);
  if (!site.ok) throw new Error(`The site failed to build:\n${site.output}`);
  project.provide('site', site);
  project.provide(
    'fixtures',
    Object.fromEntries(names.map((name, index) => [name, built[index]])) as Record<
      FixtureName,
      BuildResult
    >,
  );
}
