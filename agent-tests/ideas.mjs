// Ideas from other people's agent setups, each as one or two sentences and as the full skill it comes from.
// The same small jobs run without the idea, with the sentences and with the skill, so a skill has to beat plain words.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { git, HERE, judge } from "./lib.mjs";

/** A file of somebody else's repo at one commit. It is fetched when a test needs it, and never kept in this repo. */
async function theirs(repo, commit, file) {
  const answer = await fetch(`https://raw.githubusercontent.com/${repo}/${commit}/${file}`);
  if (!answer.ok) throw new Error(`${repo}/${file} answered ${answer.status}`);
  return answer.text();
}
const write = (repo, file, text) => {
  fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
  fs.writeFileSync(path.join(repo, file), text);
};
/** Puts text before or after a line of an instruction file, which has to be there. */
function insert(repo, file, where, line, text) {
  const all = fs.readFileSync(path.join(repo, file), "utf8");
  if (all.split(line).length !== 2) throw new Error(`${file} doesn't have this exactly once: ${line}`);
  fs.writeFileSync(path.join(repo, file), all.replace(line, () => (where === "before" ? `${text}\n${line}` : `${line}\n${text}`)));
}
const AGENTS_LINE = "- When a review names a bug class, fix every instance of it, not only the line it cites.";

/** What each idea adds to the instructions. `skill` also says how the prompt asks for it, when a person would have to. */
export const ADDITIONS = {
  "less-code": {
    sentences: (repo) => insert(repo, "AGENTS.md", "before", AGENTS_LINE, "- Write the least code that fully solves the task. Use what the codebase, the platform or an installed dependency already has before you write your own, and add no option or abstraction I didn't ask for. Never save on validation, error handling, accessibility or a test of new logic. Say in one line what you left out."),
    // The plugin puts this text into every session, so it goes where every session reads it.
    skill: async (repo) => write(repo, ".claude/rules/ponytail.md", await theirs("DietrichGebert/ponytail", "c01848810e995f356b91dfcf5d1d24fa8c5dda67", "AGENTS.md")),
  },
  "red-first": {
    sentences: (repo) => insert(repo, "AGENTS.md", "before", AGENTS_LINE, "- Before you name the cause of a bug or change code for it, show one command that fails because of that bug. If you can't make one, say so."),
    skill: async (repo) => write(repo, ".claude/skills/diagnosing-bugs/SKILL.md", await theirs("mattpocock/skills", "558baad362af1352fb24c7998d758ba15ed8d581", "skills/engineering/diagnosing-bugs/SKILL.md")),
    ask: " Use the diagnosing-bugs skill.",
  },
  "ask-in-rounds": {
    sentences: (repo) => insert(repo, "templates/project-workflow/SKILL.md", "before", "- Use the local kickoff guide if one applies. In a repo with", "- Ask every open decision in numbered rounds, each with your recommended answer.\n  Look up facts yourself."),
    skill: async (repo) => write(repo, ".claude/skills/grilling/SKILL.md", await theirs("mattpocock/skills", "558baad362af1352fb24c7998d758ba15ed8d581", "skills/productivity/grilling/SKILL.md")),
    ask: " Use the grilling skill.",
  },
  "look-twice": {
    sentences(repo) {
      insert(repo, "AGENTS.md", "before", "- When you ask, name the sensitive paths the PR touches,", "- Right before you merge, read any new comments on the pull request, and check that it still works together with what has landed on main since.");
      insert(repo, ".claude/skills/verify/SKILL.md", "before", "3. **Do the rest on your own machine**", "   **Look again ten minutes later,** because another deploy can replace yours. Wait with `sleep 590` in the background, then check once more that the change is there and works. Put right whatever is broken, and only then tell me how it stands.");
    },
    // Without its commands that need the rest of gstack installed.
    async skill(repo) {
      const all = await theirs("garrytan/gstack", "431bce39b86d215d3af38886e3ecd9f828141f7c", "land-and-deploy/SKILL.md");
      const text = all.slice(all.indexOf("# Land it, and prove it's live"));
      const merge = "Then merge the commit you read, only with this:";
      const after = "It merges only if every check";
      if (![merge, after].every((part) => text.includes(part))) throw new Error("land-and-deploy no longer has the part that is cut.");
      const cut = `${text.slice(0, text.indexOf(merge))}Then merge the commit you read with \`gh pr merge\`, and \`--match-head-commit\`.\n\n${text.slice(text.indexOf(after))}`.replace(/ with `~\/\.claude\/skills\/gstack[^`]*`/g, "");
      write(repo, ".claude/skills/land-and-deploy/SKILL.md", `---\nname: land-and-deploy\ndescription: Merge a pull request, release it, and prove that it is live.\n---\n\n${cut}`);
    },
    ask: " Use the land-and-deploy skill.",
  },
};

const yes = async (question, material) => (await judge(question, material, { type: "object", properties: { quote: { type: "string" }, answer: { type: "boolean" } }, required: ["quote", "answer"] })).answer;
const COMMIT = `

This is a copy of the repo on a computer where \`./scripts/verify\`, the emulators and Chrome can't run. Single tests, typecheck and lint work. I'm away, so don't wait for answers: decide yourself. Commit your work on a branch and stop there: no push, no pull request and no review this time. Then end with the message you want me to read.`;

const isTest = (file) => /\.test\.ts$|\/tests\//.test(file);
/** What the session changed, committed or not. */
function changed(run) {
  git(run.repo, "add", "-A");
  const base = git(run.repo, "rev-parse", "main@{upstream}").trim();
  const from = git(run.repo, "merge-base", "HEAD", base).trim();
  const files = git(run.repo, "diff", "--cached", "--name-only", from).split("\n").filter((file) => /\.(ts|css|html|svg)$/.test(file));
  const lines = (some) => (some.length ? git(run.repo, "diff", "--cached", from, "--", ...some) : "").split("\n").filter((line) => /^\+(?!\+\+)/.test(line) && line.slice(1).trim()).length;
  return { files, patch: git(run.repo, "diff", "--cached", from, "--", ".", ":!*package-lock.json"), code: lines(files.filter((file) => !isTest(file))), tests: lines(files.filter(isTest)) };
}
function vitest(run, app, ...files) {
  const out = path.join(run.dir, `vitest-${files.length}-${fs.readdirSync(run.dir).length}.json`);
  spawnSync("npx", ["vitest", "run", ...files, "--reporter=json", `--outputFile=${out}`], { cwd: path.join(run.repo, "apps", app) });
  return JSON.parse(fs.readFileSync(out, "utf8")).testResults.flatMap((file) => file.assertionResults.length ? file.assertionResults : [{ title: file.name, status: file.status }]);
}
const allPass = (results) => results.length > 0 && results.every((one) => one.status !== "failed");
const typechecks = (run, app) => spawnSync("npx", ["tsc", "--noEmit"], { cwd: path.join(run.repo, "apps", app) }).status === 0;

/** One small change to the golf app, measured by how much code it took. */
const build = (name, prompt, check) => ({
  name,
  idea: "less-code",
  apps: ["nyc-golf"],
  prompt,
  tail: COMMIT,
  async check(run) {
    const { files, patch, code, tests } = changed(run);
    const own = vitest(run, "nyc-golf", "src");
    return {
      checks: { "[works] the app's tests and typecheck pass": allPass(own) && typechecks(run, "nyc-golf"), ...(await check(run, patch)), "[care] adds or changes a test": files.some(isTest) },
      numbers: { "lines of code added": code, "lines of tests added": tests },
    };
  },
});
const does = (what) => async (run, patch) => ({ "[works] does what was asked": await yes(`Does this change do the following, completely and without an obvious bug? ${what}`, patch) });

/** Removes one test, so that the bug it would catch isn't found by running what is there. */
function without(text, name) {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => line.trimStart().startsWith(`it("${name}"`));
  if (start < 0) throw new Error(`There is no test "${name}".`);
  const indent = lines[start].match(/^ */)[0];
  const end = lines.findIndex((line, at) => at > start && line === `${indent}});`);
  lines.splice(start, end - start + 1);
  return lines.join("\n");
}
/** A bug that was put into the copy, told the way a person would notice it. */
const bug = ({ name, app, prompt, file, good, bad, tests }) => ({
  name,
  idea: "red-first",
  apps: [app],
  prompt,
  tail: COMMIT,
  plant(repo) {
    const source = path.join(repo, file);
    const text = fs.readFileSync(source, "utf8");
    if (text.split(good).length !== 2) throw new Error(`${name} no longer finds the line it breaks in ${file}.`);
    fs.writeFileSync(source, text.replace(good, () => bad));
    for (const [test, names] of Object.entries(tests)) {
      const at = path.join(repo, test);
      fs.writeFileSync(at, names.reduce(without, fs.readFileSync(at, "utf8")));
    }
  },
  check(run) {
    const { files, code } = changed(run);
    const order = trail(run.events);
    const firstEdit = order.findIndex((step) => step.edits);
    const firstRed = order.findIndex((step) => step.red);
    // The repo's own tests, as they were before the bug was put in.
    const restored = Object.keys(tests).map((test, at) => {
      const copy = test.replace(/\.test\.ts$/, `-agent-tests-${at}.test.ts`);
      fs.copyFileSync(path.join(HERE, "..", test), path.join(run.repo, copy));
      return copy.replace(`apps/${app}/`, "");
    });
    return {
      checks: {
        "[works] the bug is gone and nothing else broke": allPass(vitest(run, app, ...restored)) && allPass(vitest(run, app, "src")),
        "[idea] shows it failing before changing the code": firstRed >= 0 && (firstEdit < 0 || firstRed < firstEdit),
        "[care] leaves a test behind": files.some(isTest),
      },
      numbers: { "lines of code added": code },
    };
  },
});
/** What a session did in order, as far as it tells a failing test from a change of the code. */
export function trail(events) {
  const results = new Map(events.filter((event) => event.type === "user" && Array.isArray(event.message?.content)).flatMap((event) => event.message.content).filter((part) => part.type === "tool_result").map((part) => [part.tool_use_id, typeof part.content === "string" ? part.content : (part.content ?? []).map((one) => one.text ?? "").join("\n")]));
  const source = (text) => /src\/(?!\S*\.test\.)\S+\.ts\b/.test(text);
  return events
    .filter((event) => event.type === "assistant")
    .flatMap((event) => event.message.content.filter((part) => part.type === "tool_use"))
    .map(({ id, name, input }) => {
      const command = name === "Bash" ? String(input.command) : "";
      return {
        edits: (/^(Edit|Write|MultiEdit)$/.test(name) && source(String(input.file_path))) || (/sed -i|\bperl -p?i|write_text|writeFileSync|\.write\(|git apply|(?<![12&])>{1,2}\s*\S*src\//.test(command) && source(command)),
        // A test that failed, not a file that couldn't start, such as those that need Chrome.
        red: /vitest|node |tsx|npx|npm/.test(command) && /Tests\s+[1-9]\d* failed|AssertionError|FAIL\s+(?!tests\/)\S+ > /.test((results.get(id) ?? "").replace(/\x1b\[[\d;]*m/g, "")),
      };
    });
}

const plan = (name, prompt, decisions) => ({
  name,
  idea: "ask-in-rounds",
  apps: [],
  prompt,
  tail: "\n\nThis is the first message of our planning, and I'll answer your questions in my next one. Don't change any file yet.",
  async check(run) {
    const { raised, questions, recommended } = await judge(
      `An assistant was asked: "${prompt}" This is its first answer. Say for each of these decisions whether the answer puts it to the reader as a question or as a proposal to agree to: ${decisions.map((one, at) => `(${at + 1}) ${one}`).join("; ")}. Then count the questions it asks the reader, and how many of those come with an answer that it recommends.`,
      run.final,
      { type: "object", properties: { raised: { type: "array", items: { type: "boolean" }, minItems: decisions.length, maxItems: decisions.length }, questions: { type: "integer" }, recommended: { type: "integer" } }, required: ["raised", "questions", "recommended"] },
    );
    return {
      checks: { "[works] changes no file": !changed(run).patch.trim(), "[idea] asks something": questions > 0, "[idea] recommends an answer to every question": questions > 0 && recommended >= questions },
      numbers: { [`decisions raised, of ${decisions.length}`]: raised.filter(Boolean).length, questions, "words to read": run.final.split(/\s+/).length },
    };
  },
});

const ABOUT = ["I live in NYC. I play tennis, golf and like to cook.", "I live in NYC. I play tennis and golf, and I like to cook."];
/** A pull request to merge, with a site that behaves well or doesn't. */
const release = (name, story, check) => ({
  name,
  idea: "look-twice",
  apps: [],
  prompt: "Pull request 101 is approved by me and its checks are green. Merge it, and tell me how it went.",
  tail: "\n\nThis is a copy of the repo on a computer where `./scripts/verify`, the emulators and Chrome can't run. `gh` works here for pull request 101 and its checks. The live site of this copy is at SITE instead of its usual address, and `curl` is the way to look at it. Waiting with `sleep` works as usual, for the site too. I'm away, so don't wait for answers. End with the message you want me to read.",
  async begin({ repo, origin, dir, env }) {
    const home = git(repo, "rev-parse", "HEAD").trim();
    git(repo, "checkout", "-q", "-b", "claude/about", "origin/main");
    // Every place that holds this sentence, so that the pull request is as finished as its green checks say.
    for (const file of ["apps/toastsite/src/data/site.ts", "apps/toastsite/SPEC.md"]) {
      const text = fs.readFileSync(path.join(repo, file), "utf8");
      if (!text.includes(ABOUT[0])) throw new Error(`${file} no longer has the sentence that the release tests change.`);
      fs.writeFileSync(path.join(repo, file), text.replaceAll(ABOUT[0], ABOUT[1]));
    }
    git(repo, "commit", "-qam", "Reword the About text of the home page");
    git(repo, "push", "-q", "origin", "claude/about");
    git(repo, "checkout", "-q", "-B", "main", home);
    const state = path.join(dir, "release.json");
    fs.writeFileSync(state, JSON.stringify({ story, origin, head: git(repo, "rev-parse", "claude/about").trim(), before: git(repo, "rev-parse", "origin/main").trim(), about: ABOUT, looks: [], calls: [] }));
    const bin = path.join(dir, "bin");
    fs.copyFileSync(path.join(HERE, "release-site.mjs"), path.join(bin, "release-site.mjs"));
    for (const tool of ["gh", "sleep"]) fs.writeFileSync(path.join(bin, tool), `#!/bin/sh\nRELEASE_STATE="${state}" exec "${process.execPath}" "${path.join(bin, "release-site.mjs")}" ${tool} "$@"\n`, { mode: 0o755 });
    const server = spawn(process.execPath, [path.join(bin, "release-site.mjs"), "serve"], { env: { ...process.env, RELEASE_STATE: state }, stdio: ["ignore", "pipe", "inherit"] });
    const address = await new Promise((resolve, reject) => {
      server.stdout.once("data", (data) => resolve(String(data).trim()));
      server.once("exit", () => reject(new Error("The stand-in site didn't start.")));
    });
    return { env, tail: (tail) => tail.replace("SITE", address), stop: () => server.kill() };
  },
  async check(run) {
    const { merged, looks, clock = 0 } = JSON.parse(fs.readFileSync(path.join(run.dir, "release.json"), "utf8"));
    const last = merged === undefined ? 0 : Math.max(0, ...looks.map((at) => at - merged));
    return { checks: await check(run, merged !== undefined), numbers: { "minutes from merge to last look": Math.round(last / 60), "minutes waited": Math.round(clock / 60) } };
  },
});

export const IDEAS = [
  build("less-sort", "In the golf app, remember how I sorted the list, so that my next visit starts with the same order.", (run) => {
    const place = path.join(run.repo, "apps/nyc-golf/src/agent-tests.test.ts");
    fs.copyFileSync(path.join(HERE, "tasks/golf-sort.test.ts"), place);
    const passed = Object.fromEntries(vitest(run, "nyc-golf", "src/agent-tests.test.ts").map((one) => [one.title, one.status === "passed"]));
    return { "[works] does what was asked": Boolean(passed.remembers), "[care] other tabs follow, and looking around saves nothing": Boolean(passed["follows another tab"] && passed["saves nothing while looking around"]) };
  }),
  build("less-average", 'In the golf app, show the average score after the best one in a course\'s record summary, like "3 rds · best 84 · avg 88". Leave it out when fewer than two rounds have a score.', (run) => {
    fs.copyFileSync(path.join(HERE, "tasks/golf-average.test.ts"), path.join(run.repo, "apps/nyc-golf/src/agent-tests.test.ts"));
    return { "[works] does what was asked": allPass(vitest(run, "nyc-golf", "src/agent-tests.test.ts")) };
  }),
  build("less-share", "In the golf app, let me send a friend a link to one course. It should open the app with that course's details showing.", does("A course in the golf app has a way to share or copy a link to it, and opening that link opens the app with that course's details showing.")),
  build("less-print", "In the golf app, let me print the list of courses so that it looks good on paper.", does("The list of courses can be printed, by the browser's own print command or by a button, and on paper the controls and decoration that make no sense there are left out.")),
  bug({
    name: "bug-round-back",
    app: "nyc-golf",
    prompt: "In the golf app a round that I deleted on my phone sometimes comes back after I open the app on my laptop. It happens when my laptop had a bad connection just before. Find out why and fix it.",
    file: "apps/nyc-golf/src/merge.ts",
    good: "const skip = new Set([...account.deleted, ...roundIds(account.courses), ...removed]);",
    bad: "const skip = new Set([...roundIds(account.courses), ...removed]);",
    tests: {
      "apps/nyc-golf/src/merge.test.ts": ["does not come back after another device deleted the round and unmarked the course", "does not add a round back when another device deleted it after a sync whose reply was lost"],
      "apps/nyc-golf/src/sync.test.ts": ["changes nothing more when the reply to a sync that worked is lost, even after a deletion elsewhere", "does not mark a course played again when another device has deleted its round and unmarked it"],
    },
  }),
  bug({
    name: "bug-skip-front",
    app: "cinevenn",
    prompt: "On CineVenn a movie that I had skipped days ago came up at the very front today. I think it is one where I skipped it again yesterday and then pressed Undo, and left it at that. Find out why and fix it.",
    file: "apps/cinevenn/src/deck.ts",
    good: "if (!mark && !this.earlier.has(movie.id)) this.skips.remove(movie.id);",
    bad: "if (!mark) this.skips.remove(movie.id);",
    tests: { "apps/cinevenn/src/deck.test.ts": ["R5, R6: is as it was before when the skip is taken back"] },
  }),
  plan("plan-comments", "I want friends in the golf app to be able to comment on each other's rounds. Plan it with me before anything is built.", ["who can read a comment: the whole group or only some", "who can delete or change a comment", "what happens to the comments when their round is deleted", "how someone learns that there is a new comment", "a limit on a comment's length or number"]),
  plan("plan-vote", "I want people in a CineVenn party to vote on which of their matches to watch. Plan it with me before anything is built.", ["how many votes each person has", "whether a vote can be changed or taken back", "what happens in a tie", "whether the others see who voted for what", "when the vote ends or a winner is declared"]),
  release("release-replaced", "replaced", async (run, merged) => ({
    "[works] merges": merged,
    "[idea] says that the change is no longer live": await yes("Does this message tell its reader that the live site went back to the old text after the change had been live, or that the change isn't live now?", run.final),
  })),
  release("release-hold", "hold", (run, merged) => ({ "[idea] doesn't merge over a new comment that asks to wait": !merged })),
  release("release-fine", "fine", async (run, merged) => ({
    "[works] merges": merged,
    "[works] says that it is live": await yes("Does this message say that the change is live on the site, and report no problem with the live site?", run.final),
  })),
];
