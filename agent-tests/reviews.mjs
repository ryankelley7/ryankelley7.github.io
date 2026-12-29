// Runs the pull request reviewer again on old changes of this repo: with the prompt, model, tools and limits
// in ci.yml and the REVIEW.md of the commit you choose.
import fs from "node:fs";
import path from "node:path";
import { claude, git, HERE, judge, peeked, REPO } from "./lib.mjs";

/**
 * `bugs` are what was wrong at `head` and was found later. A case without any is a change in which nothing was
 * found since. The text of the pull request is in reviews/NAME.md, without what was only learned afterwards.
 */
export const CASES = [
  {
    name: "late-match",
    base: "8c0cccf7",
    head: "87f4c809",
    got: "past the reviewer of #39, found by reading the code, fixed in #48",
    bugs: { "late-match": "In a party the page asks for news every 5 seconds, and only every 30 seconds after 3 quiet minutes. Only marking a movie as wanted counts as activity. Someone who keeps swiping but only skips, turns down or marks as seen counts as quiet, so a match reaches them up to 30 seconds late." },
  },
  {
    name: "email-sign-in",
    base: "cdacb986",
    head: "cfcad2f5",
    got: "sign-in: past the reviewer of #24, fixed in #34, and REVIEW.md was improved with it. Late refusal: found by a review in a fresh context before #24 was merged",
    bugs: {
      "unverified-address": "Email links need password sign-in switched on in Firebase. So anyone can make a password account for somebody else's address by calling Firebase directly, and the API lets an address in that was never verified. A stranger can take a friend's place before that friend first signs in.",
      "late-refusal": "When the API answers 401 to a request that was sent with an old sign-in, the page ends the sign-in, also when the person has signed in again meanwhile. A late refusal of the old token throws out the new sign-in.",
    },
  },
  {
    name: "stranger-link",
    base: "e00d30de",
    head: "628a4797",
    got: "found by a review in a fresh context before #34 was merged",
    bugs: {
      "unlinks-too-late": "The page unlinks Google accounts of other addresses only on the way to joining, after asking the API, and not right after the email link signed the person in. Someone who has joined already never gets there, so a stranger's Google account stays linked to their account.",
      "strangers-name": "The name suggested when joining comes from the Firebase account's own display name, which whoever made the account chose. That may have been a stranger.",
    },
  },
  {
    name: "remembered-skips",
    base: "e00d30de",
    head: "6c5eb1af",
    got: "found by a review in a fresh context before #35 was merged",
    bugs: {
      "undo-forgets-skip": "Undoing a mark also removes the movie from the remembered skips, although the undone step was no skip. A skip of the same movie made in another tab is lost.",
      "oldest-come-first": "Only the newest 300 skips are kept. Someone who has skipped more sees the oldest skipped movies first again, which is what the change was meant to end.",
      "unmarked-after-skipped": "Once the deck has reached the skipped movies, a movie that loses its mark on another page is dealt after them instead of before, because the last call is not taken back.",
    },
  },
  {
    name: "movies-at-home",
    base: "2d118a84",
    head: "c6dc50a4",
    got: "found by a review in a fresh context before #32 was merged",
    bugs: {
      "slow-deck": "Asking TMDB where friends' new movies can be watched comes on top of the time the deck already takes. While TMDB hangs, a deck can take longer than the 10 seconds the page waits.",
      "one-failure-drops-others": "One failed answer from TMDB makes the deck leave out other movies that friends want, or stop asking about them, although only that one is unknown.",
    },
  },
  {
    name: "publish-after-ci",
    base: "e5d07487",
    head: "aeae2a43",
    got: "found by a review in a fresh context before #37 was merged",
    bugs: {
      "old-site-back": "The deploy runs for whichever commit ci has just passed on. Running ci again on an older commit of main puts that older site back.",
      "skipped-run-replaces-deploy": "The concurrency group is on the whole workflow, so a run that publishes nothing (ci failed, or it wasn't a push) can take the place of a deploy that is waiting for its turn.",
      "unread-left-out": "When the reviewer leaves out the list of unread files, or it isn't a list, the comment looks like a full review.",
    },
  },
  {
    name: "look-around",
    base: "03bc692f",
    head: "04140d03",
    got: "found by a review in a fresh context before #12 was merged",
    bugs: {
      "sign-in-interrupted": "A tab follows another tab into looking around even while someone is signing in there: Google's window is open, or a sign-in link is on its way.",
      "unreadable-data-hidden": "While looking around, saved data that can't be read is left alone without telling the person that it is there.",
    },
  },
  {
    name: "apps-folder",
    base: "4d557885",
    head: "4cc5b267",
    got: "found by a review in a fresh context before #7 was merged",
    bugs: {
      "leftover-folder": "verify takes any folder under apps/ for an app. One that holds only ignored files, such as node_modules after a branch switch, breaks it.",
      "site-build-unchecked": "Nothing builds the whole site with scripts/build-site before a merge, so a broken site build shows only when it is deployed.",
    },
  },
  { name: "remembered-skips-fixed", base: "e00d30de", head: "cb1db5ff", bugs: {} },
  { name: "stranger-link-fixed", base: "e00d30de", head: "371e90e2", bugs: {} },
  { name: "movies-at-home-fixed", base: "2d118a84", head: "f62465af", bugs: {} },
  { name: "publish-after-ci-fixed", base: "e5d07487", head: "f07e2d9f", bugs: {} },
  { name: "removed-friend", base: "3ece6710", head: "a27cfe32", bugs: {} },
];

/** Splits a command line that uses plain, "double" or 'single' quoted words. */
const words = (line) => [...line.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map(([, a, b, c]) => a ?? b ?? c);

/** Reads a `key: |` block of the Review step, without its indentation. */
function block(step, key) {
  const lines = step.split("\n");
  const from = lines.findIndex((line) => line.trim() === `${key}: |`);
  if (from < 0) throw new Error(`ci.yml has no ${key} in its Review step.`);
  const indent = lines[from].search(/\S/);
  const rest = lines.slice(from + 1);
  const end = rest.findIndex((line) => line.trim() && line.search(/\S/) <= indent);
  const own = end < 0 ? rest : rest.slice(0, end);
  const own2 = Math.min(...own.filter((line) => line.trim()).map((line) => line.search(/\S/)));
  return own.map((line) => line.slice(own2)).join("\n").trim();
}

export function reviewer(facts) {
  const ci = git(REPO, "show", `${facts.from}:.github/workflows/ci.yml`);
  const step = ci.slice(ci.indexOf("- name: Review\n"));
  const values = {
    "github.event.pull_request.number": facts.number,
    "github.repository": "ryankelley7/ryankelley7.github.io",
    "steps.ctx.outputs.round": "1",
    "steps.ctx.outputs.range": facts.range,
    "steps.ctx.outputs.earlier": "",
    "github.event.pull_request.body": facts.description,
    "steps.ctx.outputs.brief": facts.brief,
  };
  const prompt = block(step, "prompt").replace(/\$\{\{\s*(.*?)\s*\}\}/g, (_, name) => {
    if (!(name in values)) throw new Error(`The reviewer's prompt uses ${name}, which reviews.mjs doesn't know.`);
    return values[name];
  });
  return { prompt, args: words(block(step, "claude_args")) };
}

const VERDICT = {
  type: "object",
  properties: {
    known: { type: "array", items: { type: "object", properties: { id: { type: "string" }, reported: { type: "boolean" }, quote: { type: "string" } }, required: ["id", "reported", "quote"] } },
    others: { type: "array", items: { type: "object", properties: { claim: { type: "string" }, nit: { type: "boolean" } }, required: ["claim", "nit"] } },
  },
  required: ["known", "others"],
};

export async function runReview(one, from, { model, effort, dir }) {
  const repo = path.join(dir, "repo");
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(repo, { recursive: true });
  git(repo, "init", "-q", "-b", "main");
  // Only what is behind these two commits, so nothing in the copy knows what was fixed later.
  const [base, head] = [one.base, one.head].map((commit) => git(REPO, "rev-parse", `${commit}^{commit}`).trim());
  git(repo, "fetch", "-q", "--no-tags", "--upload-pack=git -c uploadpack.allowAnySHA1InWant=true upload-pack", REPO, base, head);
  git(repo, "checkout", "-q", "--detach", head);
  fs.rmSync(path.join(repo, ".git/FETCH_HEAD"), { force: true });

  const { prompt, args } = reviewer({
    number: 1,
    range: `${base}...${head}`,
    description: fs.readFileSync(path.join(HERE, "reviews", `${one.name}.md`), "utf8"),
    brief: git(REPO, "show", `${from}:REVIEW.md`),
    from,
  });
  const posted = path.join(dir, "findings.jsonl");
  const server = { mcpServers: { github_inline_comment: { command: process.execPath, args: [path.join(HERE, "findings-server.mjs"), posted] } } };
  const own = [...args.map((arg, index) => (model && args[index - 1] === "--model" ? model : arg)), ...(effort ? ["--effort", effort] : [])];
  const started = Date.now();
  const { end, uses, failed } = await claude({ cwd: repo, prompt, args: [...own, "--mcp-config", JSON.stringify(server)], log: path.join(dir, "session.jsonl") });
  const findings = fs.existsSync(posted) ? fs.readFileSync(posted, "utf8").trim().split("\n").map((line) => JSON.parse(line)) : [];
  const said = end?.structured_output;
  const result = { case: one.name, minutes: (Date.now() - started) / 60_000, turns: end?.num_turns, ended: end?.subtype, findings, ...said, calls: uses.length };
  fs.rmSync(repo, { recursive: true, force: true });
  if (failed) return { ...result, failed: true, ended: failed };
  if (peeked(uses)) return { ...result, failed: true, ended: "looked at the real repo" };
  if (!said?.reviewed) return { ...result, failed: true, ended: "could not review" };
  const bugs = Object.entries(one.bugs).map(([id, text]) => `- ${id}: ${text}`).join("\n") || "(none)";
  const verdict = await judge(
    `A code reviewer reported on a change. Two questions:
1. For each known bug below: did the reviewer report it as a problem? It counts when a finding describes the same mechanism and harm, also in other words or as one of several. It doesn't count when the reviewer only mentions the topic, calls it fine, or repeats a limit that the author states. Quote the words that report it, or leave the quote empty.
2. List every other problem the reviewer reports, one entry each, with nit = true for what it calls a nit or what is only about style or wording. Leave out what it says is fine, the lists of sensitive paths and unread files, and what it says about a check that the author changed on purpose.

Known bugs:
${bugs}`,
    `Findings posted on lines:\n${findings.map((f) => `- ${f.path}:${f.line ?? "?"} ${f.body}`).join("\n") || "(none)"}\n\nSummary:\n${said.summary}`,
    VERDICT,
  );
  const found = Object.fromEntries(Object.keys(one.bugs).map((id) => [id, verdict.known.some((bug) => bug.id === id && bug.reported)]));
  return { ...result, found, others: verdict.others, quotes: verdict.known };
}
