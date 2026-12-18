#!/usr/bin/env node
/**
 * Claude Code's PreToolUse hook for Edit, Write and MultiEdit (.claude/settings.json): keeps an
 * agent from writing Dusk's screens by hand (docs/dusk/ui/README.md, rules C-1 and P-1). A colour or a
 * font size written into a stylesheet, and DOM building or styling added to a screen's code, are
 * refused with the way to go instead: a token in dusk/ui/tokens.js, a part in dusk/ui/.
 * Reads the tool call as JSON on stdin; exit 2 refuses it and shows stderr to the agent.
 */
import { existsSync, readFileSync } from "node:fs";

/** The screens: the files that build Dusk's menus. The 3D world's files are not screens. */
const SCREEN = /(^|\/)dusk\/(app|campaign|history|hud|lab|league|options|rivals|tactical|training|workshop)\.js$/;
const SHEET = /(^|\/)dusk\/([^/]+\.css|index\.html)$/;
const RAW = [/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\((?!\s*var\()/, /font-size\s*:\s*[^;}]*\d/];
const OWN_DOM = [
  /\.(innerHTML|outerHTML)\s*=|insertAdjacentHTML\(/,
  /createElement(NS)?\(/,
  /\.className\b|\.classList\b/,
  /\.style\b|setProperty\(/,
  /["'`]\s*<(div|span|button|p|h[1-6]|ul|li|section|aside|header|footer|nav|img|svg|b|i|strong|small|label|input|table|tr|td)\b/,
];

let call;
try {
  call = JSON.parse(readFileSync(0, "utf8"));
} catch {
  process.exit(0);
}
const input = call.tool_input ?? {};
const file = String(input.file_path ?? "");
const added = [input.content, input.new_string, ...(input.edits ?? []).map((e) => e.new_string)].filter((s) => typeof s === "string").join("\n");
// A Write replaces the whole file: what it removes is the file as it stands.
const before = typeof input.content === "string" && existsSync(file) ? readFileSync(file, "utf8") : undefined;
const removed = [before, input.old_string, ...(input.edits ?? []).map((e) => e.old_string)].filter((s) => typeof s === "string").join("\n");
const count = (re, s) => (s.match(new RegExp(re.source, "g")) ?? []).length;

const refuse = (why) => {
  console.error(
    `Dusk の画面は直接書かない（docs/dusk/ui/README.md）: ${why}\n` +
      "色・字の大きさは dusk/ui/tokens.js のトークン（var(--d-…)）で呼ぶ。見た目を変えるなら docs/dusk/ui/rules.md の決まり → tokens.js → dusk/ui/ の部品の順に直し、画面は部品を呼ぶだけにする。",
  );
  process.exit(2);
};

if (SHEET.test(file)) for (const re of RAW) if (count(re, added) > count(re, removed)) refuse(`スタイルに値を手で書いている（${re.source}）。`);
if (SCREEN.test(file)) for (const re of OWN_DOM) if (count(re, added) > count(re, removed)) refuse(`画面のファイルで DOM や見た目を組んでいる（${re.source}）。`);
process.exit(0);
