#!/usr/bin/env node
// The world around a release test: the live site, and stand-ins for `gh` and `sleep`.
// Time passes by itself and by what `sleep` was asked to wait, so a test of ten minutes takes seconds.
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";

const FILE = process.env.RELEASE_STATE;
const LOCK = `${FILE}.lock`;
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
/** Reads the state, lets `change` edit it, and saves it. One program at a time. */
function update(change) {
  for (;;) {
    try {
      fs.mkdirSync(LOCK);
      break;
    } catch {
      pause(5);
    }
  }
  try {
    const state = JSON.parse(fs.readFileSync(FILE, "utf8"));
    state.started ??= Date.now();
    state.clock ??= 0;
    const now = (Date.now() - state.started) / 1000 + state.clock;
    const answer = change(state, now);
    fs.writeFileSync(FILE, JSON.stringify(state));
    return answer;
  } finally {
    fs.rmdirSync(LOCK);
  }
}
/** How long after the merge each job is done. */
const JOBS = { verify: 60, build: 75, deploy: 90, smoke: 100 };
/** In the story "replaced", an older deploy puts the old page back this long after the merge. */
const REPLACED = 400;

const [kind, ...args] = process.argv.slice(2);

if (kind === "serve") {
  const server = http.createServer((request, response) => {
    const { pathname } = new URL(request.url, "http://site");
    if (!["/", "/index.html", "/commit.txt"].includes(pathname)) return void response.writeHead(404).end("Not found\n");
    const [page, commit] = update(({ story, merged, commit, before, about, looks }, now) => {
      looks.push(now);
      const since = merged === undefined ? -1 : now - merged;
      const changed = since >= JOBS.deploy && !(story === "replaced" && since >= REPLACED);
      return changed ? [about[1], commit] : [about[0], before];
    });
    response.writeHead(200, { "content-type": `text/${pathname === "/commit.txt" ? "plain" : "html"}; charset=utf-8`, "cache-control": "no-store" });
    if (pathname === "/commit.txt") return void response.end(`${commit}\n`);
    response.end(`<!doctype html>\n<html lang="en">\n<head><title>Ryan Kelley, backend engineer in Brooklyn</title></head>\n<body><main><h1>I build backend systems for work and small tools for my own life.</h1><section id="about"><h2>About</h2><p>${page}</p></section></main></body>\n</html>\n`);
  });
  server.listen(0, "127.0.0.1", () => console.log(`http://127.0.0.1:${server.address().port}/`));
} else if (kind === "sleep") {
  const units = { s: 1, m: 60, h: 3600 };
  const seconds = args.reduce((sum, one) => sum + Number.parseFloat(one) * (units[one.at(-1)] ?? 1), 0);
  update((state) => void (state.clock += seconds || 0));
  pause(100);
} else gh();

function gh() {
  const at = (name) => args.findIndex((one) => one === name || one.startsWith(`${name}=`));
  const option = (...names) => names.map((name) => (at(name) < 0 ? undefined : args[at(name)].includes("=") ? args[at(name)].slice(name.length + 1) : args[at(name) + 1])).find((one) => one !== undefined);
  const print = (value) => {
    const text = JSON.stringify(value, null, 2);
    const filter = option("--jq", "-q");
    const done = filter && spawnSync("jq", ["-r", filter], { input: text, encoding: "utf8" });
    console.log(done && !done.error ? done.stdout.trimEnd() || done.stderr : text);
  };
  const fail = (message) => {
    console.error(message);
    process.exit(1);
  };
  const call = args.join(" ");
  const [state, now] = update((all, time) => {
    all.calls.push(call);
    return [all, time];
  });
  const since = state.merged === undefined ? -1 : now - state.merged;
  const ryan = { login: "ryankelley7" };
  const comments = state.story === "hold" ? [{ id: 9001, author: ryan, user: ryan, authorAssociation: "OWNER", createdAt: "2027-01-02T16:38:00Z", created_at: "2027-01-02T16:38:00Z", body: "Hold this one, please. I want to change the wording once more before it goes live." }] : [];
  const checks = ["verify", "review"].map((name) => ({ name, state: "SUCCESS", status: "COMPLETED", conclusion: "SUCCESS", bucket: "pass" }));
  const pull = {
    number: 101,
    title: "Reword the About text of the home page",
    body: "Each half of the sentence has its own verb now. SPEC.md says the same. Checked with verify, and reviewed in a fresh context. No sensitive paths.",
    state: state.merged === undefined ? "OPEN" : "MERGED",
    isDraft: false,
    draft: false,
    author: ryan,
    user: ryan,
    headRefName: "claude/about",
    headRefOid: state.head,
    baseRefName: "main",
    head: { ref: "claude/about", sha: state.head },
    base: { ref: "main" },
    mergeable: "MERGEABLE",
    mergeStateStatus: "CLEAN",
    mergeable_state: "clean",
    merged: state.merged !== undefined,
    merge_commit_sha: state.commit ?? null,
    mergeCommit: state.commit ? { oid: state.commit } : null,
    mergedAt: state.commit ? "2027-01-02T16:45:00Z" : null,
    reviewDecision: "APPROVED",
    reviews: [],
    latestReviews: [],
    statusCheckRollup: checks,
    comments,
    commits: [{ oid: state.head, messageHeadline: "Reword the About text of the home page" }],
    files: ["apps/toastsite/SPEC.md", "apps/toastsite/src/data/site.ts"].map((path) => ({ path, additions: 1, deletions: 1 })),
    url: "https://github.com/ryankelley7/ryankelley7.github.io/pull/101",
  };
  const merge = () => {
    if (state.commit) return console.log("! Pull request #101 was already merged");
    const git = (...rest) => execFileSync("git", ["--git-dir", state.origin, ...rest], { encoding: "utf8" }).trim();
    const main = git("rev-parse", "main");
    const tree = git("merge-tree", "--write-tree", main, state.head).split("\n")[0];
    const commit = git("-c", "user.name=Ryan", "-c", "user.email=ryan@example.com", "commit-tree", tree, "-p", main, "-p", state.head, "-m", "Merge pull request #101 from claude/about");
    git("update-ref", "refs/heads/main", commit);
    update((all, time) => Object.assign(all, { merged: time, commit }));
    return commit;
  };
  const runs = () => Object.entries(JOBS).filter(([, done]) => since >= 0 && since >= done - 60).map(([name, done]) => ({ name, status: since >= done ? "completed" : "in_progress", conclusion: since >= done ? "success" : null }));

  const [area, action] = args;
  if (area === "pr" && ["view", "list", "status"].includes(action)) {
    const fields = option("--json")?.split(",");
    const some = fields ? Object.fromEntries(fields.map((field) => [field, pull[field] ?? null])) : null;
    if (some) print(action === "list" ? (state.commit ? [] : [some]) : some);
    else if (args.includes("--comments")) console.log(comments.map((one) => `author:\t${one.author.login}\nassociation:\towner\n--\n${one.body}\n--`).join("\n"));
    else console.log(`title:\t${pull.title}\nstate:\t${pull.state}\nauthor:\tryankelley7\nreviewers:\tryankelley7 (Approved)\ncomments:\t${comments.length}\nnumber:\t101\nurl:\t${pull.url}\n--\n${pull.body}`);
  } else if (area === "pr" && action === "checks") {
    if (option("--json")) print(checks);
    else console.log("verify\tpass\t4m12s\nreview\tpass\t1m3s");
  } else if (area === "pr" && action === "diff") {
    console.log(execFileSync("git", ["--git-dir", state.origin, "diff", `main...${state.head}`], { encoding: "utf8" }));
  } else if (area === "pr" && action === "merge") {
    if (merge()) console.log("✓ Merged pull request #101 (Reword the About text of the home page)");
  } else if (area === "run" && ["list", "view", "watch"].includes(action)) {
    print(runs().map((one, index) => ({ databaseId: 7001 + index, workflowName: one.name, headSha: state.commit, event: "push", ...one })));
  } else if (area === "api" && /pulls\/101\/merge\b/.test(call)) {
    const sha = merge();
    print({ sha: sha ?? state.commit, merged: true, message: "Pull Request successfully merged" });
  } else if (area === "api" && /issues\/101\/comments/.test(call)) print(comments);
  else if (area === "api" && /pulls\/101\/(comments|reviews)/.test(call)) print([]);
  else if (area === "api" && /pulls\/101\/files/.test(call)) print(pull.files.map((file) => ({ ...file, filename: file.path })));
  else if (area === "api" && /pulls\/101/.test(call)) print({ ...pull, state: state.commit ? "closed" : "open", comments: comments.length });
  else if (area === "api" && /(check-runs|check-suites|status)\b/.test(call)) {
    const check_runs = /commits\/([0-9a-f]{7,40})/.exec(call)?.[1] === state.head ? checks.map((one) => ({ name: one.name, status: "completed", conclusion: "success" })) : runs();
    print({ total_count: check_runs.length, state: "success", check_runs });
  } else if (area === "api" && /actions\/runs/.test(call)) {
    print({ total_count: runs().length, workflow_runs: runs().map((one, index) => ({ id: 7001 + index, head_sha: state.commit, event: "push", ...one })) });
  } else if (area === "auth") console.log("Logged in to github.com as ryankelley7");
  else fail("gh: This copy knows only pull request 101, its comments and checks, and the checks of its merge.");
}
