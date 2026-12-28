import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, test } from "vitest";

// Runs scripts/deploy-api against a made-up repository, with stand-ins for curl, gcloud and sleep.
const script = fileURLToPath(new URL("../scripts/deploy-api", import.meta.url));
const signIn = '{"error":"sign-in"} 401';
let dir: string;
let commits: string[];

const git = (...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], {
    cwd: join(dir, "origin"),
    encoding: "utf8",
  }).trim();

function command(name: string, body: string) {
  const path = join(dir, "bin", name);
  writeFileSync(path, `#!/bin/bash\n${body}\n`);
  chmodSync(path, 0o755);
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "deploy-api-"));
  mkdirSync(join(dir, "bin"));
  mkdirSync(join(dir, "origin/apps/cinevenn/src"), { recursive: true });
  mkdirSync(join(dir, "origin/apps/cinevenn/api"));
  writeFileSync(join(dir, "origin/apps/cinevenn/src/live.ts"), readFileSync(new URL("../src/live.ts", import.meta.url)));
  git("init", "--quiet", "--initial-branch=main");
  commits = ["one", "two", "three"].map((version) => {
    writeFileSync(join(dir, "origin/apps/cinevenn/api/version"), version);
    git("add", ".");
    git("commit", "--quiet", "--message", version);
    return git("rev-parse", "HEAD");
  });
  command("sleep", "exit 0");
  command("gcloud", `echo "$* $(cat apps/cinevenn/api/version)" >> "${dir}/deploys"`);
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

// `published` holds what commit.txt says at each look, and its last entry stays. Empty means not found.
function run(merged: string, published: string[], api = signIn) {
  writeFileSync(join(dir, "published"), published.map((line) => `${line}\n`).join(""));
  writeFileSync(join(dir, "deploys"), "");
  command(
    "curl",
    `case "$*" in
  *commit.txt*)
    line=$(head -n 1 "${dir}/published")
    if [ "$(wc -l < "${dir}/published")" -gt 1 ]; then sed -i.old 1d "${dir}/published"; fi
    [ -n "$line" ] || exit 22
    echo "$line" ;;
  *.run.app/api/me) printf '%s' '${api}' ;;
  *) exit 3 ;;
esac`,
  );
  const result = spawnSync("bash", [script, merged], {
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${join(dir, "bin")}:${process.env.PATH ?? ""}`,
      GIT_CONFIG_COUNT: "1",
      GIT_CONFIG_KEY_0: `url.${join(dir, "origin")}.insteadOf`,
      GIT_CONFIG_VALUE_0: "https://github.com/ryankelley7/ryankelley7.github.io.git",
    },
  });
  return { status: result.status, errors: result.stderr, deploys: readFileSync(join(dir, "deploys"), "utf8") };
}

const deployed = (version: string) => `run deploy cinevenn-api --source apps/cinevenn/api --region us-east1 --quiet ${version}\n`;

test("waits until the merged commit is published, then deploys it", () => {
  const [one = "", two = ""] = commits;
  expect(run(two, ["", one, "<html>", two])).toMatchObject({ status: 0, deploys: deployed("two") });
});

test("deploys the published commit when it is newer than the merged one", () => {
  const [, two = "", three = ""] = commits;
  expect(run(two, [three])).toMatchObject({ status: 0, deploys: deployed("three") });
});

test("deploys nothing when the merged commit is never published", () => {
  const [one = "", two = ""] = commits;
  const result = run(two, [one]);
  expect(result).toMatchObject({ status: 1, deploys: "" });
  expect(result.errors).toContain("the API stays as it was");
  // It looks 60 times, and each look starts a few programs.
}, 60_000);

test("fails when the live API doesn't answer as it should", () => {
  const [, , three = ""] = commits;
  for (const answer of ["Service Unavailable 503", '{"error":"sign-in"} 200', " 401"]) {
    const result = run(three, [three], answer);
    expect(result).toMatchObject({ status: 1, deploys: deployed("three") });
    expect(result.errors).toContain(answer);
  }
});
