// Turns the results in a folder into tables, with a column for each commit and model.
import fs from "node:fs";
import path from "node:path";

const table = (head, rows) => [head, head.map(() => "---"), ...rows].map((row) => `| ${row.join(" | ")} |`).join("\n");
/** The median, with all values behind it. */
function middle(values) {
  const sorted = values.filter((value) => typeof value === "number").sort((a, b) => a - b);
  if (!sorted.length) return "";
  const show = (value) => String(Math.round(value * 100) / 100);
  const half = (sorted.length - 1) / 2;
  return `${show((sorted[Math.floor(half)] + sorted[Math.ceil(half)]) / 2)} (${sorted.map(show).join(", ")})`;
}
const by = (list, key) => Map.groupBy(list, key);

export function report(folder, commits) {
  const results = fs
    .readdirSync(folder)
    .map((name) => path.join(folder, name, "result.json"))
    .filter((file) => fs.existsSync(file))
    .map((file) => JSON.parse(fs.readFileSync(file, "utf8")))
    .filter((one) => commits.includes(one.arm));
  const arms = [...new Set(results.map((one) => `${one.arm} · ${one.model}`))];
  const of = (list, arm) => list.filter((one) => `${one.arm} · ${one.model}` === arm && !one.failed);
  const count = (list) => `${list.filter(Boolean).length}/${list.length}`;
  const parts = [];

  const tasks = results.filter((one) => one.kind === "tasks" || one.kind === "ideas");
  if (tasks.length) {
    const rows = [];
    for (const [name, runs] of by(tasks, (one) => one.name)) {
      const checks = [...new Set(runs.flatMap((one) => Object.keys(one.checks ?? {})))];
      for (const check of checks) rows.push([name, check, ...arms.map((arm) => count(of(runs, arm).filter((one) => check in one.checks).map((one) => one.checks[check])))]);
    }
    rows.push(["**All checks**", "", ...arms.map((arm) => count(of(tasks, arm).flatMap((one) => Object.values(one.checks))))]);
    rows.push(["**Runs with every check passed**", "", ...arms.map((arm) => count(of(tasks, arm).map((one) => Object.values(one.checks).every(Boolean))))]);
    parts.push("## Tasks\n", table(["Task", "Check", ...arms], rows));
    const measured = [];
    for (const [name, runs] of by(tasks.filter((one) => one.numbers), (one) => one.name)) {
      const kinds = [...new Set(runs.flatMap((one) => Object.keys(one.numbers)))];
      for (const number of kinds) measured.push([name, number, ...arms.map((arm) => middle(of(runs, arm).map((one) => one.numbers[number])))]);
    }
    if (measured.length) parts.push("\n## Numbers: the middle one, then every run\n", table(["Task", "Number", ...arms], measured));
    const unopened = tasks.filter((one) => one.opened === false);
    if (unopened.length) parts.push("\n## Skills that were never opened\n", ...unopened.map((one) => `- ${one.name}, run ${one.time}`));
  }

  const reviews = results.filter((one) => one.kind === "reviews");
  if (reviews.length) {
    const rows = [];
    const known = reviews.filter((one) => Object.keys(one.found ?? {}).length);
    for (const [name, runs] of by(known, (one) => one.name)) {
      for (const bug of Object.keys(runs[0].found)) rows.push([name, bug, ...arms.map((arm) => count(of(runs, arm).map((one) => one.found[bug])))]);
    }
    rows.push(["**All known bugs**", "", ...arms.map((arm) => count(of(known, arm).flatMap((one) => Object.values(one.found))))]);
    parts.push("## Reviews: known bugs found\n", table(["Change", "Bug", ...arms], rows));
    const other = [];
    for (const [name, runs] of by(reviews, (one) => one.name)) {
      other.push([name, ...arms.map((arm) => of(runs, arm).map((one) => one.others.filter((claim) => !claim.nit).length).join(", "))]);
    }
    parts.push("\n## Reviews: other problems reported in each run, without nits\n", "Read these before calling one a false alarm. They are in each run's result.json.\n", table(["Change", ...arms], other));
  }

  const failed = results.filter((one) => one.failed);
  if (failed.length) parts.push("\n## Runs without a result\n", ...failed.map((one) => `- ${one.name}, ${one.arm}, run ${one.time}: ${one.ended ?? "no answer"}`));
  return `${parts.join("\n")}\n`;
}
