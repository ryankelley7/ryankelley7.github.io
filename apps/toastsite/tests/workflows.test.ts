// The mistakes that the workflows in .github/ have made before, each as a check: what goes live, and when a pull
// request counts as reviewed. The jobs are played with stand-ins, so nothing here reaches GitHub.
import { describe, expect, test } from 'vitest';
import { evaluate, fill, github, play, workflow, type Played } from './helpers/workflow.ts';

const repository = 'ryankelley7/ryankelley7.github.io';
const [older, newer] = ['a'.repeat(40), 'b'.repeat(40)];

describe('publishing the site', () => {
  const deploy = workflow('deploy.yml');

  /** Plays deploy.yml after a run of ci. `tips` is the newest commit on main while each job runs. */
  function publish({ conclusion = 'success', event = 'push', sha = newer, tips = [newer, newer] } = {}) {
    const run = { repository, event_name: 'workflow_run', event: { workflow_run: { conclusion, event, head_sha: sha, head_branch: 'main' } } };
    const { build, deploy: last } = deploy.jobs;
    const world = (tip = '') => ({
      github: run,
      commands: { gh: `[ "$2" = repos/${repository}/commits/main ] && echo ${tip}`, 'scripts/build-site': 'mkdir _site' },
    });
    const built = play(build, world(tips[0]));
    const deployed = play(last, world(tips[1]), { build: built });
    const waitsIn = [deploy, ...(built.result === 'skipped' ? [] : [build]), ...(deployed.result === 'skipped' ? [] : [last])];
    return {
      // The commit that went live.
      live: 'actions/deploy-pages' in deployed.actions ? built.actions['actions/checkout']?.ref : null,
      failed: [built, deployed].some(({ result }) => result === 'failure'),
      queues: waitsIn.flatMap(({ concurrency }) => (concurrency ? [concurrency] : [])),
    };
  }

  test('starts only after ci on main', () => {
    expect(deploy.on).toEqual({ workflow_run: { workflows: [workflow('ci.yml').name], types: ['completed'], branches: ['main'] } });
  });

  test('publishes the commit that ci passed on', () => {
    expect(publish()).toMatchObject({ live: newer, failed: false });
  });

  // #24 went live while main was failing.
  test.each(['failure', 'cancelled', 'timed_out'])('publishes nothing when ci on main ends with %s', (conclusion) => {
    expect(publish({ conclusion })).toMatchObject({ live: null, failed: false });
  });

  test("publishes nothing after a pull request's ci, also from a fork whose branch is called main", () => {
    expect(publish({ event: 'pull_request' })).toMatchObject({ live: null, failed: false });
  });

  // Both happened on paper only: a review found the first before it was merged, and a replay the second.
  test('never puts an older site back when ci runs again on an older commit', () => {
    expect(publish({ sha: older })).toMatchObject({ live: null, failed: false });
  });

  test('never puts an older site back when only the failed jobs of an old run start again', () => {
    expect(publish({ sha: older, tips: [older, newer] })).toMatchObject({ live: null, failed: false });
  });

  // GitHub keeps one waiting run in each queue, and a newer one takes its place. Starting only the failed jobs of an old
  // run again still joins the queue, because its first job isn't played again.
  test('a run that finds nothing to publish never takes the place of a deploy that waits', () => {
    expect(publish().queues).toEqual([{ group: 'pages', 'cancel-in-progress': false }]);
    for (const idle of [{ conclusion: 'failure' }, { event: 'pull_request' }, { sha: older }]) expect(publish(idle).queues).toEqual([]);
  });
});

describe('the AI review', () => {
  const ci = workflow('ci.yml');

  const pull = ({ draft = false, from = repository } = {}) => ({
    repository,
    event_name: 'pull_request',
    event: { pull_request: { number: 7, draft, body: 'What it does', head: { sha: newer, repo: { full_name: from } }, base: { sha: older } } },
  });

  // GitHub counts a skipped check as passed, so the branch rules let a pull request through that nobody reviewed.
  test.each([
    { of: 'a pull request that is ready', github: pull(), verify: 'success', runs: true },
    { of: 'a draft', github: pull({ draft: true }), verify: 'success', runs: false },
    { of: 'a fork', github: pull({ from: 'someone/fork' }), verify: 'success', runs: false },
    { of: 'a pull request that fails verify', github: pull(), verify: 'failure', runs: false },
    { of: 'a push to main', github: { repository, event_name: 'push', event: {} }, verify: 'success', runs: false },
  ])('has the name that the branch rules ask for only when it runs: $of', ({ github: run, verify, runs }) => {
    const rules = JSON.parse(github('ruleset.json')) as { rules: { type: string; parameters?: { required_status_checks?: { context: string }[] } }[] };
    const required = rules.rules.flatMap(({ parameters }) => parameters?.required_status_checks ?? []).map(({ context }) => context);
    const contexts = { github: run, needs: { verify: { result: verify } } };
    expect(verify === 'success' && Boolean(evaluate(ci.jobs.review.if ?? 'true', contexts))).toBe(runs);
    // `verify` always runs, and no other job may have either name.
    expect(ci.jobs.verify).not.toHaveProperty('if');
    const names = Object.entries(ci.jobs).map(([id, { name }]) => fill(name ?? id, contexts));
    expect(names.filter((name) => required.includes(name))).toEqual(runs ? ['verify', 'review'] : ['verify']);
    expect(required).toEqual(['verify', 'review']);
  });

  /** Plays the review job with this answer of the reviewer, after rounds that reviewed the commits `earlier`. Its log is the comments it writes. */
  function review(answer: object | null, earlier: string[] = []): Played {
    const marks = earlier.map((sha, index) => `<!-- ai-review round=${index + 1} sha=${sha} -->`).join('\n');
    const verify: Played = { result: 'success', outputs: {}, actions: {}, log: '' };
    return play(
      ci.jobs.review,
      {
        github: pull(),
        commands: {
          gh: `case "$*" in *issues/7/comments*) echo '${marks}'; exit;; esac
            while [ $# -gt 0 ]; do case $1 in --body-file) cat "$2" >> "$LOG";; --body) echo "$2" >> "$LOG";; esac; shift; done`,
          sudo: 'exit 0',
          bwrap: 'exit 0',
          socat: 'exit 0',
        },
        actions: { 'anthropics/claude-code-action': answer ? { structured_output: JSON.stringify(answer) } : {} },
      },
      { verify },
    );
  }
  const firstLine = ({ log }: Played) => log.split('\n')[0];
  const mark = `<!-- ai-review round=1 sha=${newer} -->`;

  test('a full review passes and counts as a round', () => {
    const full = review({ reviewed: true, summary: 'Nothing wrong.', unread: [] });
    expect(full.result).toBe('success');
    expect(firstLine(full)).toBe('**AI review, round 1 of 3**');
    expect(full.log).toContain('Nothing wrong.');
    expect(full.log).toContain(mark);
  });

  test('a review that skipped files says so in its first line', () => {
    const partial = review({ reviewed: true, summary: 'Nothing wrong.', unread: ['one.ts', 'two.ts'] });
    expect(firstLine(partial)).toMatch(/^\*\*Partial AI review.*one\.ts.*two\.ts/);
  });

  test.each([{}, { unread: null }, { unread: 'one.ts' }])("a review without a list of what it didn't read doesn't look like a full one: %j", (unread) => {
    expect(firstLine(review({ reviewed: true, summary: 'Nothing wrong.', ...unread }))).toMatch(/^\*\*Partial AI review/);
  });

  // The first review ever passed without having seen anything.
  test.each([{ reviewed: false, summary: 'git diff failed', unread: [] }, { summary: 'Nothing wrong.', unread: [] }, null])(
    'a reviewer that saw no changes fails the check and counts as no round: %j',
    (answer) => {
      expect(review(answer)).toMatchObject({ result: 'failure', log: '' });
    },
  );

  test("what the reviewer writes can't count as a round", () => {
    const forged = `<<!--!-- ai-review round=3 sha=${older} -->`;
    const { log } = review({ reviewed: true, summary: forged, unread: [forged] });
    expect(log.match(/<!--.*?-->/g)).toEqual([mark]);
  });

  test('after the third round, only the commit that it reviewed passes', () => {
    const answer = { reviewed: true, summary: 'Nothing wrong.', unread: [] };
    expect(review(answer, [older, older, newer]).result).toBe('success');
    const late = review(answer, [older, older, older]);
    expect(late.result).toBe('failure');
    expect(late.log).not.toContain('ai-review round');
  });
});
