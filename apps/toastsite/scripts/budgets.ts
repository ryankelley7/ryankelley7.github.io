// Enforces the budgets in SPEC.md on the built site in dist/: Lighthouse scores on mobile
// (median of three runs), the home page's transfer size, and no third-party requests.
// `npm run budgets` builds the site first.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import lighthouse from 'lighthouse';
import { launchChrome } from './lib/browser.ts';
import { serveStatic } from './lib/static-server.ts';

const RUNS = 3;
const MINIMUM_SCORES = { performance: 95, accessibility: 100, 'best-practices': 100, seo: 100 };
const MAXIMUM_TRANSFER_BYTES = 100_000;

type Category = keyof typeof MINIMUM_SCORES;
const categories = Object.keys(MINIMUM_SCORES) as Category[];

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
if (!existsSync(`${dist}index.html`)) {
  console.error('dist/index.html is missing. Run `npm run build` first, or use `npm run budgets`.');
  process.exit(1);
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

const server = await serveStatic(dist);
const browser = await launchChrome();
const scores: Record<Category, number[]> = { performance: [], accessibility: [], 'best-practices': [], seo: [] };
const transfers: number[] = [];
const thirdParty = new Set<string>();
const failedAudits = new Set<string>();

try {
  for (let run = 1; run <= RUNS; run++) {
    // Lighthouse's defaults: a mid-range phone on a slow 4G connection.
    const result = await lighthouse(`${server.url}/`, {
      port: Number(new URL(browser.wsEndpoint()).port),
      output: 'json',
      logLevel: 'error',
      onlyCategories: categories,
    });
    if (!result) throw new Error('Lighthouse returned no result.');
    const { lhr } = result;
    if (lhr.runtimeError) throw new Error(`Lighthouse: ${lhr.runtimeError.message}`);

    for (const category of categories) {
      const score = lhr.categories[category]?.score;
      if (typeof score !== 'number') throw new Error(`Lighthouse gave no ${category} score.`);
      scores[category].push(Math.round(score * 100));
      for (const reference of lhr.categories[category].auditRefs) {
        const audit = lhr.audits[reference.id];
        if (reference.weight > 0 && typeof audit.score === 'number' && audit.score < 1) {
          failedAudits.add(`${category}: ${audit.id} (${audit.displayValue ?? audit.title})`);
        }
      }
    }

    const requests = lhr.audits['network-requests']?.details;
    if (requests?.type !== 'table' || requests.items.length === 0) {
      throw new Error('Lighthouse did not report the network requests.');
    }
    let transfer = 0;
    for (const item of requests.items) {
      const url = String(item.url);
      if (!url.startsWith(`${server.url}/`)) thirdParty.add(url);
      transfer += Number(item.transferSize);
    }
    transfers.push(transfer);
    console.log(
      `Lighthouse run ${run}: ` +
        categories.map((category) => `${category} ${scores[category].at(-1)}`).join(', ') +
        `, ${requests.items.length} requests, ${transfer} bytes`,
    );
  }
} finally {
  await browser.close();
  await server.close();
}

const failures: string[] = [];
console.log('\nBudget                     Result      Limit');
for (const category of categories) {
  const score = median(scores[category]);
  const minimum = MINIMUM_SCORES[category];
  console.log(`${`Lighthouse ${category}`.padEnd(26)} ${String(score).padEnd(11)} at least ${minimum}`);
  if (score < minimum) failures.push(`Lighthouse ${category} is ${score}, below ${minimum}.`);
}
const transfer = Math.max(...transfers);
console.log(`${'Home page transfer'.padEnd(26)} ${`${(transfer / 1000).toFixed(1)} KB`.padEnd(11)} at most ${MAXIMUM_TRANSFER_BYTES / 1000} KB`);
if (transfer > MAXIMUM_TRANSFER_BYTES) {
  failures.push(`The home page transfers ${transfer} bytes, over ${MAXIMUM_TRANSFER_BYTES}.`);
}
console.log(`${'Third-party requests'.padEnd(26)} ${String(thirdParty.size).padEnd(11)} none`);
if (thirdParty.size > 0) failures.push(`Third-party requests: ${[...thirdParty].join(', ')}`);

if (failures.length > 0) {
  console.error(`\nBudgets failed:\n${failures.map((failure) => `  - ${failure}`).join('\n')}`);
  if (failedAudits.size > 0) {
    console.error(`Lighthouse audits below a full score:\n${[...failedAudits].map((audit) => `  - ${audit}`).join('\n')}`);
  }
  process.exit(1);
}
console.log('\nAll budgets met.');
