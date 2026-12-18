// Checks scripts/npm-age-hook.mjs: with a stub `npm` first on the PATH reporting a version, the
// commands that have npm choose versions are refused under npm 11.10, and nothing else is.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";

const hook = fileURLToPath(new URL("./npm-age-hook.mjs", import.meta.url));

// A stub npm reporting `version` in dir.
function stub(dir, version) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "npm"), `#!/bin/sh\necho ${version}\n`);
  chmodSync(join(dir, "npm"), 0o755);
}

// `{OLD}` in a command is a directory holding an npm 10.9.9 that is not on the PATH, and
// `./old/npm` the same npm relative to the tool call's directory.
function run(version, command) {
  const dir = mkdtempSync(join(tmpdir(), "npm-age-hook-"));
  try {
    stub(join(dir, "path"), version);
    stub(join(dir, "old"), "10.9.9");
    const out = spawnSync(process.execPath, [hook], {
      input: JSON.stringify({ tool_name: "Bash", cwd: dir, tool_input: { command: command.replaceAll("{OLD}", join(dir, "old")) } }),
      env: { ...process.env, PATH: `${join(dir, "path")}${delimiter}${process.env.PATH}` },
      encoding: "utf8",
    });
    return out.status;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const refused = [
  "npm install",
  "npm i -D --save-exact typescript@7.1.2",
  "cd /x && npm install vite@8.4.4",
  "npm --prefix x add foo",
  "npm update",
  "npm up tsx",
  "npm audit fix",
  "/usr/bin/env npm install foo",
  'echo "x" && npm install foo',
  "cat > a <<'EOF'\nhi\nEOF\nnpm install foo",
  "bash -lc 'npm install foo'",
  'npm "install" foo',
  'echo "$(npm install foo)"',
  "bash <<'EOF'\nnpm install foo\nEOF",
  "cat <<'EOF' | sh\nnpm install foo\nEOF",
];
// An older npm named by its path is refused whatever npm the PATH has.
const named = ["{OLD}/npm install foo", "./old/npm i foo", "npm run x && {OLD}/npm update"];
const passed = ["npm ci", "npm run build", "npm run sim:ringfall -- 30", "npx tsx scripts/x.ts", "pnpm install", "npx -y npm@11.21.3 install foo", "npm view typescript time", "npm audit", "git commit -m 'npm install'",
  'git commit -m "use npm install for x"',
  "cat > notes.md <<'EOF'\nrun npm install first\nEOF",
  `git commit -m "$(cat <<'EOF'\nRun npm install foo first\nEOF\n)"`,
  "gh api repos/a/b/issues/1/comments -f body='use npm install x'",
  "gh pr create --title 'npm update' --body \"npm install\"",
];

for (const c of refused) assert.equal(run("10.9.9", c), 2, `npm 10.9.9 should refuse: ${c}`);
for (const c of refused) assert.equal(run("11.9.4", c), 2, `npm 11.9.4 should refuse: ${c}`);
for (const c of refused) assert.equal(run("11.10.0", c), 0, `npm 11.10.0 should pass: ${c}`);
for (const c of refused) assert.equal(run("12.2.3", c), 0, `npm 12.2.3 should pass: ${c}`);
for (const c of passed) assert.equal(run("10.9.9", c), 0, `npm 10.9.9 should pass: ${c}`);
for (const c of named) assert.equal(run("11.21.3", c), 2, `the named npm 10.9.9 should refuse: ${c}`);
console.log(`npm-age-hook: ${refused.length * 4 + passed.length + named.length} cases ok`);
