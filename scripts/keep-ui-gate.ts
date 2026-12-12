/**
 * KEEP's UI comes from its rule text (docs/keep/ui/README.md): a change to the parts library
 * (src/keep/ui/) comes with a change to the text it is derived from (docs/keep/ui/), so the rule
 * is decided before the part. Run in CI on a pull request:
 *
 *   npx tsx scripts/keep-ui-gate.ts [base]   # base defaults to origin/main
 *
 * A change that leaves every rule as it was (a bug in a part) says so in a commit of the range with
 * the trailer `KEEP-UI-Rules: unchanged — <why>`.
 */
import { execFileSync } from "node:child_process";

const base = process.argv[2] ?? "origin/main";
const git = (...a: string[]) => execFileSync("git", a, { encoding: "utf8" });
const from = git("merge-base", base, "HEAD").trim();
const files = git("diff", "--name-only", `${from}...HEAD`).split("\n").filter(Boolean);
const lib = files.filter((f) => f.startsWith("src/keep/ui/"));
const doc = files.filter((f) => f.startsWith("docs/keep/ui/"));
const waived = /^KEEP-UI-Rules:\s*unchanged\b/im.test(git("log", "--format=%B", `${from}..HEAD`));

if (lib.length && !doc.length && !waived) {
  console.error(`KEEP UI GATE FAILED: the parts library changed without its rule text:\n  ${lib.join("\n  ")}`);
  console.error("Write the rule first (docs/keep/ui/rules.md, measure.md), then the part.");
  console.error("If no rule changes (a bug in a part), add the commit trailer `KEEP-UI-Rules: unchanged — <why>`.");
  process.exit(1);
}
console.log(`KEEP UI GATE OK: ${lib.length} library file(s), ${doc.length} rule file(s)${waived && !doc.length ? ", waived" : ""}`);
