#!/usr/bin/env node
/**
 * Claude Code's PreToolUse hook for Bash (.claude/settings.json): the wait of a day after a
 * version is published (`min-release-age` in .npmrc, CLAUDE.md's Dependencies) is read only by
 * npm 11.10 and later; an older npm, such as Node 22's npm 10, ignores it without a word and
 * takes a version published a minute ago. So a command that has npm choose versions (install,
 * update, audit fix) is refused while the `npm` on the PATH is older, with the same command run
 * by a pinned npm 11 instead. `npm ci` and `npm run` choose no version and pass.
 * Reads the tool call as JSON on stdin; exit 2 refuses it and shows stderr to the agent.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const NEEDS = [11, 10, 0];
const PINNED = "npm@11.21.3";
// `npm` as a word (not pnpm, not npm@x as npx's argument), then a subcommand that resolves versions.
const CHOOSES =
  /(^|[\s;&|(`/])npm(?![@\w-])[^;&|\n]*?\s(install|i|in|ins|inst|insta|instal|isnt|isnta|isntal|isntall|add|update|up|upgrade|udpate|audit\s+fix)(?=\s|$|[;&|)])/;

let call;
try {
  call = JSON.parse(readFileSync(0, "utf8"));
} catch {
  process.exit(0);
}
// Quoted text (a commit message, an echo) and heredocs' bodies are words, not commands.
const command = String(call.tool_input?.command ?? "")
  .replace(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n\s*\2(?=\n|$)/g, "")
  .replace(/'[^']*'|"(?:[^"\\]|\\.)*"/g, "''");
if (!CHOOSES.test(command)) process.exit(0);

let version;
try {
  version = execFileSync("npm", ["-v"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
} catch {
  process.exit(0);
}
const parts = version.split(/[.-]/).slice(0, 3).map(Number);
// The first part that differs from NEEDS decides; an unreadable version lets the command run.
const diff = NEEDS.map((n, k) => parts[k] - n).find((d) => d !== 0) ?? 0;
const older = !parts.some(Number.isNaN) && diff < 0;
if (!older) process.exit(0);

console.error(
  `この npm（${version}）は .npmrc の min-release-age を読まないので、公開1日未満の版を選んでしまう（CLAUDE.md の Dependencies）。\n` +
    `npm を npx -y ${PINNED} に置き換えて同じコマンドを実行する（例: npx -y ${PINNED} install -D --save-exact <pkg>@<version>）。`,
);
process.exit(2);
