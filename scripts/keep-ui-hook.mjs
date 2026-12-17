#!/usr/bin/env node
/**
 * Claude Code's PreToolUse hook for Edit, Write and MultiEdit (.claude/settings.json): keeps an
 * agent from writing KEEP's screens by hand (docs/keep/ui/README.md, rule P-2). An edit to a
 * screen may call parts; one that adds DOM building or styling, a rule or declaration added to the old stylesheet,
 * and a class attribute added to keep/index.html are refused with the way to go instead.
 * Reads the tool call as JSON on stdin; exit 2 refuses it and shows stderr to the agent.
 */
import { existsSync, readFileSync } from "node:fs";

const SCREEN = /(^|\/)src\/keep\/(main\.ts|parts\.ts|view\/(?!(world|scenery|soldiers|sound|design)\.ts)[^/]+\.ts)$/;
const STYLE = /(^|\/)src\/keep\/style\.css$/;
const HTML = /(^|\/)keep\/index\.html$/;
const OWN_DOM = [
  /\.(innerHTML|outerHTML)\s*=|insertAdjacentHTML\(/,
  /createElement(NS)?\(/,
  /\.className\b|\.classList\b/,
  /\.style\b|setProperty\(/,
  /["'`]<(div|span|button|p|h[1-6]|ul|li|section|img|svg|b|i|strong|small|label|input|table|tr|td)\b/,
  /from\s+["'][^"']*\/ui\/[^"']+["']/,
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
    `KEEP の画面は直接書かない（docs/keep/ui/README.md, P-2）: ${why}\n` +
      "画面は src/keep/ui の部品を呼ぶだけにする。見た目を変えるなら rules.md のルール → tokens.ts → src/keep/ui/parts の部品の順に直し、見本ページ /keep/parts/ で確かめる。",
  );
  process.exit(2);
};

if (STYLE.test(file) && count(/[{:]/, added) > count(/[{:]/, removed)) refuse("src/keep/style.css は古い画面のもので、削るだけにする。");
if (HTML.test(file) && count(/\sclass="|\sstyle="/, added) > count(/\sclass="|\sstyle="/, removed)) refuse("keep/index.html に class や style を足している。");
if (SCREEN.test(file)) for (const re of OWN_DOM) if (count(re, added) > count(re, removed)) refuse(`画面のファイルで DOM や見た目を組んでいる（${re.source}）。`);
process.exit(0);
