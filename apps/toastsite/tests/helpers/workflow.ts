// Plays a GitHub workflow of this repo on this computer: it reads the file, decides as GitHub does which jobs and
// steps run, and runs their shell scripts in an empty folder with stand-ins for the commands that reach outside.
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

type Values = Record<string, unknown>;
export interface Step {
  id?: string;
  name?: string;
  if?: string;
  uses?: string;
  run?: string;
  env?: Values;
  with?: Values;
}
export interface Job {
  name?: string;
  if?: string;
  needs?: string;
  concurrency?: unknown;
  outputs?: Values;
  env?: Values;
  steps: Step[];
}
export interface Workflow {
  name: string;
  on: Record<string, { workflows?: string[]; types?: string[]; branches?: string[] }>;
  concurrency?: unknown;
  jobs: Record<string, Job>;
}

export const github = (file: string) => readFileSync(fileURLToPath(new URL(`../../../../.github/${file}`, import.meta.url)), 'utf8');

// What this file knows how to play, or may leave out. Anything else, such as `continue-on-error`, could change what
// passes without a test noticing. So it fails here, until this file plays it too.
const KNOWN = {
  workflow: ['name', 'on', 'permissions', 'concurrency', 'jobs'],
  job: ['name', 'if', 'needs', 'concurrency', 'outputs', 'env', 'steps', 'runs-on', 'timeout-minutes', 'permissions', 'environment'],
  step: ['id', 'name', 'if', 'uses', 'run', 'env', 'with'],
};
function check(kind: keyof typeof KNOWN, value: object): void {
  const unknown = Object.keys(value).filter((key) => !KNOWN[kind].includes(key));
  if (unknown.length) throw new Error(`tests/helpers/workflow.ts can't play this in a ${kind} yet: ${unknown.join(', ')}`);
}

export function workflow(file: string): Workflow {
  const read = parse(github(`workflows/${file}`)) as Workflow;
  check('workflow', read);
  for (const job of Object.values(read.jobs)) {
    check('job', job);
    for (const step of job.steps) check('step', step);
  }
  return read;
}

// The real programs that the scripts may use. Any other one needs a stand-in, so nothing reaches outside by accident.
const TOOLS = ['bash', 'cat', 'git', 'grep', 'jq', 'mkdir', 'od', 'tail', 'tr'];
function find(tool: string): string {
  const path = (process.env.PATH ?? '').split(delimiter).map((folder) => join(folder, tool)).find((file) => existsSync(file));
  if (!path) throw new Error(`The tests of the workflows need ${tool}. Install it, then run this again.`);
  return path;
}

// The functions that the workflows use. Any other one makes the test fail, and then belongs here.
const functions = {
  fromJSON: (text: unknown) => JSON.parse(String(text)) as unknown,
  toJSON: (value: unknown) => JSON.stringify(value ?? null, null, 2),
};

/** The value of what stands between `${{` and `}}`. GitHub's operators work like JavaScript's here, and a missing value is empty. */
export function evaluate(expression: string, contexts: Values): unknown {
  const get = (path: string) => path.split('.').reduce<unknown>((value, key) => (value as Values | undefined)?.[key], contexts) ?? '';
  const code = expression
    .replace(/'[^']*'|(?<!\.)\b[a-z_][\w-]*(?:\.[\w-]+)*\b(?!\()/gi, (word) =>
      word.startsWith("'") || ['true', 'false', 'null'].includes(word) ? word : `get("${word}")`,
    )
    .replaceAll(').', ')?.');
  return new Function('get', ...Object.keys(functions), `return ${code};`)(get, ...Object.values(functions));
}

const holds = (condition: string | undefined, contexts: Values) =>
  condition === undefined || Boolean(evaluate(condition.replace(/^\s*\$\{\{(.*)\}\}\s*$/s, '$1'), contexts));

/** Fills in every `${{ }}` of a text. */
export const fill = (text: unknown, contexts: Values) =>
  String(text).replace(/\$\{\{(.*?)\}\}/gs, (_, expression: string) => String(evaluate(expression, contexts) ?? ''));

const fillAll = (values: Values = {}, contexts: Values) =>
  Object.fromEntries(Object.entries(values).map(([key, value]) => [key, fill(value, contexts)]));

export interface World {
  /** What GitHub knows about the run, as `github` in the workflow. */
  github: Values;
  /** Programs that stand in for the real ones, each a bash script. They start in the job's folder. */
  commands: Record<string, string>;
  /** What an action answers, by its name. An action without an answer here does nothing. */
  actions?: Record<string, Values>;
}

export interface Played {
  /** `skipped` when its condition or a job before it kept it from running. */
  result: 'success' | 'failure' | 'skipped';
  outputs: Values;
  /** The actions that ran, with what they were given. */
  actions: Record<string, Values>;
  /** What the stand-ins left in the file `log`. */
  log: string;
}

/** Plays one job. `needs` holds the jobs before it. */
export function play(job: Job, { github, commands, actions: answers = {} }: World, needs: Record<string, Played> = {}): Played {
  const played: Played = { result: 'skipped', outputs: {}, actions: {}, log: '' };
  const steps: Record<string, Values> = {};
  const contexts = { github, needs, steps, secrets: {} };
  const before = Object.keys(needs).join();
  if ((job.needs ?? '') !== before) throw new Error(`The job ${job.name} needs "${job.needs ?? ''}", but the test played "${before}" before it.`);
  const ready = Object.values(needs).every(({ result }) => result === 'success');
  if (!ready || !holds(job.if, contexts)) return played;

  const folder = mkdtempSync(join(tmpdir(), 'workflow-'));
  const at = (name: string) => join(folder, name);
  try {
    mkdirSync(at('bin'));
    mkdirSync(at('work'));
    for (const tool of TOOLS) symlinkSync(find(tool), at(`bin/${tool}`));
    for (const [name, body] of Object.entries(commands)) {
      // One with a slash is a script of the repo, and any other one is found through PATH.
      const file = name.includes('/') ? at(`work/${name}`) : at(`bin/${name}`);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, `#!/bin/bash\n${body}\n`);
      chmodSync(file, 0o755);
    }
    played.result = 'success';
    for (const step of job.steps) {
      if (!holds(step.if, contexts)) continue;
      let outputs: Values = {};
      if (step.uses) {
        const action = step.uses.replace(/@.*/, '');
        played.actions[action] = fillAll(step.with, contexts);
        outputs = answers[action] ?? {};
      } else {
        writeFileSync(at('output'), '');
        writeFileSync(at('script'), fill(step.run, contexts));
        // Nothing of this computer's own environment, which may hold a real token.
        const { status, stderr } = spawnSync('bash', ['-e', at('script')], {
          cwd: at('work'),
          encoding: 'utf8',
          timeout: 20_000,
          env: {
            PATH: at('bin'),
            GITHUB_REPOSITORY: String(github.repository),
            GITHUB_OUTPUT: at('output'),
            GITHUB_STEP_SUMMARY: at('summary'),
            RUNNER_TEMP: folder,
            LOG: at('log'),
            ...fillAll(job.env, contexts),
            ...fillAll(step.env, contexts),
          },
        });
        if (stderr) console.error(`${step.name ?? step.run}: ${stderr}`);
        const text = readFileSync(at('output'), 'utf8');
        outputs = Object.fromEntries([...text.matchAll(/^(\w+)(?:=(.*)|<<(.+)\n([^]*?)\n?^\3)$/gm)].map(([, key, line, , lines]) => [key, line ?? lines]));
        if (status !== 0) {
          played.result = 'failure';
          break;
        }
      }
      if (step.id) steps[step.id] = { outputs, outcome: 'success' };
    }
    played.outputs = fillAll(job.outputs, contexts);
    if (existsSync(at('log'))) played.log = readFileSync(at('log'), 'utf8');
    return played;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
