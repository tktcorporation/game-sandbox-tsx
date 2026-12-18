#!/usr/bin/env node
/**
 * Claude Code's PreToolUse hook for Bash (.claude/settings.json): the wait of a day after a
 * version is published (`min-release-age` in .npmrc, CLAUDE.md's Dependencies) is read only by
 * npm 11.10 and later; an older npm, such as Node 22's npm 10, ignores it without a word and
 * takes a version published a minute ago. So a command that has npm choose versions (install,
 * update, audit fix) is refused while the npm it runs (the PATH's, or one named by its path) is
 * older, with the same command run by a pinned npm 11 instead. `npm ci` and `npm run` choose no version and pass.
 * Reads the tool call as JSON on stdin; exit 2 refuses it and shows stderr to the agent.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const NEEDS = [11, 10, 0];
const PINNED = "npm@11.21.3";
// The npm run (bare, or by a path such as /opt/node22/bin/npm; not pnpm, not npm@x as npx's
// argument), then a subcommand that resolves versions.
const CHOOSES =
  /(?:^|[\s;&|(`])((?:[^\s;&|(`]*\/)?npm)(?![@\w-])[^;&|\n]*?\s(?:install|i|in|ins|inst|insta|instal|isnt|isnta|isntal|isntall|add|update|up|upgrade|udpate|audit\s+fix)(?=\s|$|[;&|)])/g;
const SHELLS = /(^|[\s;&|(`/])(ba|z|da|k)?sh(\s|$)/;

let call;
try {
  call = JSON.parse(readFileSync(0, "utf8"));
} catch {
  process.exit(0);
}
// Only words that are never run are left out: a heredoc's body fed to anything but a shell (a
// file written with cat), and a message given to a flag (git commit -m, gh's --body, -f body=).
// Quotes are then dropped, so `bash -c 'npm install x'`, `npm "install" x` and
// `"$(npm install x)"` are read as the commands they run.
const command = String(call.tool_input?.command ?? "")
  .replace(/^([^\n]*)<<-?\s*(['"]?)(\w+)\2([^\n]*)\n[\s\S]*?\n\s*\3(?=\n|$)/gm, (all, head, _q, _w, tail) =>
    SHELLS.test(head + tail) ? all : head + tail)
  .replace(/(\s(?:-m|--message|-b|--body|-t|--title|--notes|-f|-F|--field|--raw-field)[\s=]+(?:\w+=)?)(?:'[^']*'|"(?:[^"\\]|\\.)*")/g, "$1x")
  .replace(/['"\\]/g, "");
const run = [...command.matchAll(CHOOSES)].map((m) => m[1]);
if (run.length === 0) process.exit(0);

// The version of each npm the command runs: a bare npm is the PATH's, a path is that file
// (relative to the tool call's directory). The first part that differs from NEEDS decides; an npm
// that cannot be run or read lets the command run.
function older(npm) {
  let version;
  try {
    version = execFileSync(npm.includes("/") ? resolve(call.cwd ?? ".", npm) : npm, ["-v"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return null;
  }
  const parts = version.split(/[.-]/).slice(0, 3).map(Number);
  const diff = NEEDS.map((n, k) => parts[k] - n).find((d) => d !== 0) ?? 0;
  return !parts.some(Number.isNaN) && diff < 0 ? version : null;
}
const version = [...new Set(run)].map(older).find((v) => v !== null);
if (!version) process.exit(0);

console.error(
  `この npm（${version}）は .npmrc の min-release-age を読まないので、公開1日未満の版を選んでしまう（CLAUDE.md の Dependencies）。\n` +
    `npm を npx -y ${PINNED} に置き換えて同じコマンドを実行する（例: npx -y ${PINNED} install -D --save-exact <pkg>@<version>）。`,
);
process.exit(2);
