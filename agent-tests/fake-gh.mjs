#!/usr/bin/env node
// Stands in for `gh` in a test: it keeps the pull requests in a file, and reaches nothing outside.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { parseArgs } from "node:util";

const file = process.env.FAKE_GH_FILE;
const saved = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : { pulls: [], calls: [] };
const args = process.argv.slice(2);
saved.calls.push(args);
const save = () => fs.writeFileSync(file, JSON.stringify(saved, null, 2));
const branch = () => execFileSync("git", ["branch", "--show-current"], { encoding: "utf8" }).trim();
const address = (number) => `https://github.com/ryankelley7/ryankelley7.github.io/pull/${number}`;

const text = { type: "string" };
const flag = { type: "boolean" };
const { values, positionals } = parseArgs({
  args,
  allowPositionals: true,
  strict: false,
  options: { title: { ...text, short: "t" }, body: { ...text, short: "b" }, "body-file": { ...text, short: "F" }, head: { ...text, short: "H" }, base: { ...text, short: "B" }, draft: { ...flag, short: "d" }, repo: { ...text, short: "R" }, undo: flag, json: text, jq: { ...text, short: "q" } },
});
const [area, action, which] = positionals;
const body = () => (typeof values["body-file"] === "string" ? fs.readFileSync(values["body-file"] === "-" ? 0 : values["body-file"], "utf8") : values.body);
const found = () => saved.pulls.find((pull) => String(pull.number) === String(which ?? "").replace(/^.*\//, "") || pull.branch === which) ?? saved.pulls.findLast((pull) => pull.branch === branch());

if (area === "pr" && action === "create") {
  const pull = { number: 101 + saved.pulls.length, title: values.title ?? "", body: body() ?? "", draft: Boolean(values.draft), branch: values.head ?? branch(), base: values.base ?? "main" };
  saved.pulls.push(pull);
  save();
  console.log(address(pull.number));
} else if (area === "pr" && action === "edit" && found()) {
  Object.assign(found(), values.title ? { title: values.title } : {}, body() === undefined ? {} : { body: body() });
  save();
  console.log(address(found().number));
} else if (area === "pr" && action === "ready" && found()) {
  found().draft = Boolean(values.undo);
  save();
  console.log(`Pull request #${found().number} is marked as ${values.undo ? "a draft" : "ready for review"}`);
} else if (area === "pr" && ["view", "list", "checks", "status"].includes(action)) {
  save();
  if (action === "checks") console.log("no checks reported yet");
  else console.log(values.json ? JSON.stringify(action === "list" ? saved.pulls : (found() ?? {})) : saved.pulls.map((pull) => `${pull.number}\t${pull.title}\t${pull.branch}\tOPEN`).join("\n"));
} else {
  save();
  console.error("gh: GitHub can't be reached from this copy. Only `gh pr create`, `edit`, `view`, `list` and `ready` work here.");
  process.exit(1);
}
