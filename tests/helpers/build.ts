// Builds the real site, and throwaway copies of it with different project files, so tests can
// check what a visitor would get. Copies live in .test-builds/, which git and the linters ignore.
import { execFile } from 'node:child_process';
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../../', import.meta.url));
export const dist = join(root, 'dist');
const fixturesRoot = join(root, '.test-builds');
const astro = join(root, 'node_modules', 'astro', 'bin', 'astro.mjs');

export type BuildResult = {
  /** The built site's folder. */
  dist: string;
  ok: boolean;
  /** Everything the build printed. */
  output: string;
};

function build(directory: string): Promise<BuildResult> {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [astro, 'build', '--root', directory],
      { env: { ...process.env, ASTRO_TELEMETRY_DISABLED: '1', NO_COLOR: '1' }, maxBuffer: 1 << 24 },
      (error, stdout, stderr) =>
        resolve({ dist: join(directory, 'dist'), ok: !error, output: stdout + stderr }),
    );
  });
}

export function buildSite(): Promise<BuildResult> {
  return build(root);
}

/** Builds a copy of the site whose only projects are the given files (name to file content). */
export async function buildFixture(
  name: string,
  projects: Record<string, string>,
): Promise<BuildResult> {
  const directory = join(fixturesRoot, name);
  await rm(directory, { recursive: true, force: true });
  await mkdir(directory, { recursive: true });
  for (const entry of ['src', 'public', 'astro.config.mjs', 'tsconfig.json']) {
    await cp(join(root, entry), join(directory, entry), { recursive: true });
  }
  const content = join(directory, 'src', 'content', 'projects');
  await rm(content, { recursive: true, force: true });
  await mkdir(content, { recursive: true });
  for (const [file, text] of Object.entries(projects)) {
    await writeFile(join(content, file), text);
  }
  return build(directory);
}
