/**
 * Dusk's screens' rules, checked without a browser (docs/dusk/ui/README.md):
 *
 *   npm run lint:dusk            # fails on a broken rule, naming the file
 *   npm run lint:dusk -- --write # rewrites the token block from dusk/ui/tokens.js and shrinks the freeze
 *
 * The tokens are written once, in dusk/ui/tokens.js; dusk/shell.css's `:root` block is written from
 * them. The stylesheets' raw values (a colour, a font size, a weight off the scale) are frozen per file
 * in scripts/dusk-ui-baseline.json and may only shrink (C-1, T-1, T-2): a new value is a token.
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { WEIGHTS, tokens } from "../dusk/ui/tokens.js";

const ROOT_CSS = "dusk/shell.css";
const BASELINE = "scripts/dusk-ui-baseline.json";
const write = process.argv.includes("--write");

const problems: string[] = [];
const say = (file: string, rule: string, text: string) => problems.push(`${file}  [${rule}]  ${text}`);

const BLOCK = /\/\* tokens:start[\s\S]*?\/\* tokens:end \*\//;
const block = () =>
  [
    "/* tokens:start — written from dusk/ui/tokens.js by `npm run lint:dusk -- --write`; change a value there. */",
    ":root {",
    ...tokens().map(([k, v]: [string, string]) => `  ${k}: ${v};`),
    "  color-scheme: dark;",
    "}",
    "/* tokens:end */",
  ].join("\n");

/** The stylesheets: every .css of dusk/ and the page's own <style>. */
const SHEETS = () => [...readdirSync("dusk").filter((f) => f.endsWith(".css")).map((f) => `dusk/${f}`), "dusk/index.html"];
const styleOf = (f: string) => {
  const text = readFileSync(f, "utf8");
  if (!f.endsWith(".html")) return text;
  return [...text.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join("\n");
};

/** What a stylesheet writes by hand that a token should give. */
const RAW: [string, RegExp, (m: RegExpMatchArray) => boolean][] = [
  ["colour", /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab)\((?!\s*var\()/g, () => true],
  ["font-size", /font-size\s*:\s*([^;}]+)/g, (m) => /\d/.test(m[1].replace(/var\([^)]*\)/g, ""))],
  ["font-weight", /font-weight\s*:\s*([^;}]+)/g, (m) => /^\d+$/.test(m[1].trim()) && !WEIGHTS.includes(Number(m[1].trim()))],
];
const countRaw = (css: string): Record<string, number> =>
  Object.fromEntries(RAW.map(([k, re, keep]) => [k, [...css.replace(BLOCK, "").matchAll(re)].filter(keep).length]));

// 1. The token block is what tokens.js gives.
{
  let text = readFileSync(ROOT_CSS, "utf8");
  const have = text.match(BLOCK)?.[0];
  if (!have) say(ROOT_CSS, "C-1", "no token block: put the tokens:start / tokens:end markers back");
  else if (have !== block()) {
    if (write) writeFileSync(ROOT_CSS, (text = text.replace(BLOCK, block())));
    else say(ROOT_CSS, "C-1", "the token block is not what dusk/ui/tokens.js gives: run `npm run lint:dusk -- --write`");
  }
}

// 2. Every var(--…) the stylesheets read is defined somewhere: the tokens, a stylesheet, or the code.
{
  const css = SHEETS().map(styleOf).join("\n");
  const code = readdirSync("dusk")
    .filter((f) => f.endsWith(".js"))
    .map((f) => readFileSync(`dusk/${f}`, "utf8"))
    .join("\n");
  const defined = new Set([
    ...tokens().map(([k]: [string, string]) => k),
    ...[...css.matchAll(/(--[a-zA-Z0-9-]+)\s*:/g)].map((m) => m[1]),
    ...[...code.matchAll(/(--[a-zA-Z0-9-]+)["'`]?\s*[,:]/g)].map((m) => m[1]),
  ]);
  for (const f of SHEETS())
    for (const m of styleOf(f).matchAll(/var\((--[a-zA-Z0-9-]+)(\s*,)?/g))
      if (!defined.has(m[1]) && !m[2]) say(f, "C-1", `${m[1]} is read but never defined`);
}

// 3. The raw values may only shrink.
{
  const now = Object.fromEntries(SHEETS().map((f) => [f, countRaw(styleOf(f))]));
  let base: Record<string, Record<string, number>> = {};
  try {
    base = JSON.parse(readFileSync(BASELINE, "utf8"));
  } catch {
    if (!write) say(BASELINE, "C-1", "no freeze: run `npm run lint:dusk -- --write` once");
    else base = now;
  }
  let grew = false;
  for (const [f, kinds] of Object.entries(now))
    for (const [k, n] of Object.entries(kinds)) {
      const was = base[f]?.[k] ?? 0;
      if (n > was) {
        grew = true;
        const rule = k === "colour" ? "C-1" : k === "font-size" ? "T-1" : "T-2";
        say(f, rule, `${k} written by hand ${was} → ${n}: use a token (var(--d-…), dusk/ui/tokens.js)`);
      }
    }
  if (write && !grew) {
    const shrunk = Object.fromEntries(
      Object.entries(now).map(([f, kinds]) => [f, Object.fromEntries(Object.entries(kinds).map(([k, n]) => [k, Math.min(n, base[f]?.[k] ?? n)]))]),
    );
    writeFileSync(BASELINE, JSON.stringify(shrunk, null, 2) + "\n");
  }
}

if (problems.length) {
  console.error(`DUSK UI LINT FAILED (${problems.length}):\n  ${problems.join("\n  ")}`);
  console.error("Rules: docs/dusk/ui/rules.md. A new colour or size is a token in dusk/ui/tokens.js.");
  process.exit(1);
}
console.log(`DUSK UI LINT OK: ${SHEETS().length} stylesheets, ${tokens().length} tokens`);
