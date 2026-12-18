// Checks scripts/npm-age-session.mjs: with a stub npm first on the PATH reporting a version and a
// stub npm 11 already in the cache, an npm older than 11.10 puts the cache's npm first on the PATH
// that CLAUDE_ENV_FILE gives later shell commands, and a newer one leaves the file untouched.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";

const hook = fileURLToPath(new URL("./npm-age-session.mjs", import.meta.url));

function stub(dir, version) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "npm"), `#!/bin/sh\necho ${version}\n`);
  chmodSync(join(dir, "npm"), 0o755);
}

// What `npm -v` says in a later shell command (bash -c, as Claude Code runs them, after the file).
function session(version) {
  const dir = mkdtempSync(join(tmpdir(), "npm-age-"));
  try {
    stub(join(dir, "path"), version);
    stub(join(dir, "home", "npm@11.21.3", "node_modules", ".bin"), "11.21.3");
    const envFile = join(dir, "env.sh");
    writeFileSync(envFile, "");
    const PATH = `${join(dir, "path")}${delimiter}${process.env.PATH}`;
    const env = { ...process.env, PATH, CLAUDE_ENV_FILE: envFile, NPM_AGE_HOME: join(dir, "home") };
    assert.equal(spawnSync(process.execPath, [hook], { env }).status, 0);
    const later = spawnSync("bash", ["-c", `. '${envFile}'; bash -c 'npm -v'`], { env: { ...process.env, PATH }, encoding: "utf8" });
    return { npm: later.stdout.trim(), file: readFileSync(envFile, "utf8"), installed: existsSync(join(dir, "home")) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

for (const v of ["10.9.9", "11.9.4"]) assert.equal(session(v).npm, "11.21.3", `npm ${v} should be replaced`);
for (const v of ["11.10.0", "11.21.3", "12.2.3"]) {
  const s = session(v);
  assert.equal(s.npm, v, `npm ${v} should stay`);
  assert.equal(s.file, "", `npm ${v} should write nothing`);
}
console.log("npm-age-session: 5 cases ok");
