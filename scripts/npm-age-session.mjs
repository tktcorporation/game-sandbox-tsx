#!/usr/bin/env node
/**
 * Claude Code's SessionStart hook (.claude/settings.json): the wait of a day after a version is
 * published (`min-release-age` in .npmrc, CLAUDE.md's Dependencies) is read only by npm 11.10 and
 * later; an older npm, such as Node 22's npm 10, ignores it without a word. When the PATH's npm is
 * older, a pinned npm 11 is installed once into a cache and put first on the PATH of every shell
 * command of the session (CLAUDE_ENV_FILE), so `npm` and `npx` are that npm however a command runs
 * them (bash -c, a heredoc, $(...)). Left out: an old npm named by its own path, and a login
 * shell (bash -l), whose profile may put the old npm first again.
 * NPM_AGE_HOME sets the cache (default ~/.cache/npm-age).
 */
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const NEEDS = [11, 10, 0];
const PINNED = "11.21.3";

function older(version) {
  const parts = version.split(/[.-]/).slice(0, 3).map(Number);
  const diff = NEEDS.map((n, k) => parts[k] - n).find((d) => d !== 0) ?? 0;
  return !parts.some(Number.isNaN) && diff < 0;
}

let version;
try {
  version = execFileSync("npm", ["-v"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
} catch {
  process.exit(0);
}
if (!older(version) || !process.env.CLAUDE_ENV_FILE) process.exit(0);

const prefix = join(process.env.NPM_AGE_HOME ?? join(homedir(), ".cache", "npm-age"), `npm@${PINNED}`);
const bin = join(prefix, "node_modules", ".bin");
if (!existsSync(join(bin, "npm"))) {
  try {
    execFileSync(
      "npm",
      ["install", "--prefix", prefix, "--no-save", "--no-audit", "--no-fund", "--ignore-scripts", `npm@${PINNED}`],
      { stdio: ["ignore", "ignore", "pipe"], timeout: 120_000 },
    );
  } catch {
    // Shown to the agent at the session's start.
    console.log(
      `この npm（${version}）は .npmrc の min-release-age を読まず、npm ${PINNED} も入れられなかった。` +
        `依存の版を選ぶコマンドは npx -y npm@${PINNED} で実行する（CLAUDE.md の Dependencies）。`,
    );
    process.exit(0);
  }
}
appendFileSync(process.env.CLAUDE_ENV_FILE, `export PATH='${bin}':"$PATH"\n`);
