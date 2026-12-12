/**
 * The rules that keep KEEP's screens made only of the parts library (docs/keep/ui/README.md).
 * Called by `npm run lint:keep` (scripts/keep-ui-lint.ts); `--write` rewrites parts.md from the
 * registry and shrinks the screens' freeze.
 *
 *   1. A part's styles take every value from a token: var(--k-…), 0, a keyword, or a whole number
 *      where CSS counts (flex, order, z-index, grid lines, `1fr`). No length, no colour, no blur,
 *      no letter-spacing, no uppercase; a shadow's blur is 0 (L-4).
 *   2. A colour is written only in src/keep/ui/tokens.ts.
 *   3. Every rule a part or a token names is a `### X-n` heading of docs/keep/ui/rules.md.
 *   4. docs/keep/ui/parts.md is the registry, one row a part.
 *   5. The two sets give the same tokens, and each set's four steps of text grow by 1.3 or more (T-2).
 *   6. A screen imports the library only through src/keep/ui (its index), and the screens' own
 *      DOM building and styling (scripts/keep-ui-baseline.json) may only shrink.
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { PARTS } from "../src/keep/ui/index";
import { MEASURED, SETS, derive } from "../src/keep/ui/tokens";

type Say = (file: string, line: number, rule: string, text: string) => void;

const UI_DIR = "src/keep/ui";
const RULES = "docs/keep/ui/rules.md";
const PARTS_DOC = "docs/keep/ui/parts.md";
const BASELINE = "scripts/keep-ui-baseline.json";

/** Where a part's CSS may hold a bare whole number. */
const COUNTS = /^(flex|flex-grow|flex-shrink|order|z-index|grid-column|grid-row|grid-column-start|grid-column-end|grid-row-start|grid-row-end)$/;
const COLOUR = /#[0-9a-fA-F]{3,8}\b|\b(rgba?|hsla?|oklch|oklab|lab|lch|color)\(/;
const FORBIDDEN: [RegExp, string][] = [
  [/blur\(/, "no blur (L-4)"],
  [/^backdrop-filter$/, "no backdrop-filter (L-4)"],
  [/^letter-spacing$/, "no letter-spacing: the face's own (T-4)"],
  [/uppercase/, "no uppercase (T-4)"],
];

function libraryFiles(dir = UI_DIR): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? libraryFiles(`${dir}/${e.name}`) : e.name.endsWith(".ts") ? [`${dir}/${e.name}`] : [],
  );
}

/** The file a part's CSS is written in, for the message. */
function fileOf(name: string): string {
  for (const f of libraryFiles()) if (new RegExp(`name:\\s*"${name}"`).test(readFileSync(f, "utf8"))) return f;
  return UI_DIR;
}

function lintPartCss(say: Say, defined: Set<string>) {
  for (const p of PARTS) {
    const file = fileOf(p.name);
    for (const m of p.css.matchAll(/([-a-z]+)\s*:\s*([^;{}]+);/g)) {
      const [, prop, raw] = m;
      const value = raw.trim();
      const where = `${p.name}: ${prop}: ${value}`;
      for (const v of value.matchAll(/var\((--[a-zA-Z0-9-]+)/g))
        if (!v[1].startsWith("--k-")) say(file, 1, "token", `${where} — only the library's tokens (--k-…)`);
        else if (!defined.has(v[1])) say(file, 1, "token", `${where} — ${v[1]} is no token`);
      const bare = value.replace(/var\(--k-[a-zA-Z0-9-]+\)/g, "V");
      if (COLOUR.test(bare)) say(file, 1, "colour", `${where} — a colour is a token (src/keep/ui/tokens.ts)`);
      for (const [re, why] of FORBIDDEN) if (re.test(prop) || re.test(bare)) say(file, 1, "rule", `${where} — ${why}`);
      if (/^(box-shadow|text-shadow)$/.test(prop) && bare !== "none")
        for (const sh of bare.split(","))
          if ((sh.trim().split(/\s+/)[2] ?? "0") !== "0") say(file, 1, "L-4", `${where} — a shadow's blur is 0`);
      for (const n of bare.matchAll(/(?<![\w-])(\d*\.?\d+)([a-z%]*)/g)) {
        const [all, digits, unit] = n;
        if (digits === "0" && !unit) continue;
        if (unit === "fr" && /^grid-template/.test(prop) && digits === "1") continue;
        if (!unit && COUNTS.test(prop) && /^\d+$/.test(digits)) continue;
        say(file, 1, "token", `${where} — ${all} is written in the part: make it a token`);
      }
    }
  }
}

function lintColoursOutsideTokens(say: Say) {
  for (const f of libraryFiles().filter((f) => !f.endsWith("/tokens.ts")))
    readFileSync(f, "utf8")
      .split("\n")
      .forEach((l, i) => {
        if (/^\s*(\/\/|\*|\/\*)/.test(l)) return;
        if (COLOUR.test(l)) say(f, i + 1, "colour", "a colour is written only in src/keep/ui/tokens.ts");
      });
}

function lintRuleIds(say: Say) {
  const ids = new Set([...readFileSync(RULES, "utf8").matchAll(/^### ([A-Z]-\d+)\b/gm)].map((m) => m[1]));
  for (const p of PARTS) for (const r of p.rules) if (!ids.has(r)) say(fileOf(p.name), 1, "rules", `${p.name} names ${r}, which is not in ${RULES}`);
  for (const set of SETS) for (const t of derive(set)) if (!ids.has(t.rule)) say(`${UI_DIR}/tokens.ts`, 1, "rules", `${t.name} names ${t.rule}, which is not in ${RULES}`);
}

const PARTS_START = "<!-- parts:start";
const PARTS_END = "<!-- parts:end -->";
function partsTable(): string {
  const rows = PARTS.map((p) => `| \`${p.name}\` | ${p.ja} | ${p.rules.join(", ")} |`);
  return [
    `${PARTS_START} — written from src/keep/ui/index.ts by \`npm run lint:keep -- --write\`; add a part there. -->`,
    "",
    "| 部品 | 何か | 従うルール |",
    "| --- | --- | --- |",
    ...rows,
    "",
    PARTS_END,
  ].join("\n");
}
function lintPartsDoc(say: Say, write: boolean) {
  const text = readFileSync(PARTS_DOC, "utf8");
  const re = /<!-- parts:start[\s\S]*?<!-- parts:end -->/;
  const have = text.match(re)?.[0];
  const want = partsTable();
  if (!have) say(PARTS_DOC, 1, "parts", "no parts block: put the markers back");
  else if (have !== want) {
    if (write) writeFileSync(PARTS_DOC, text.replace(re, want));
    else say(PARTS_DOC, 1, "parts", "the table is not the registry (src/keep/ui/index.ts): run `npm run lint:keep -- --write`");
  }
  const names = PARTS.map((p) => p.name);
  for (const n of names.filter((n, i) => names.indexOf(n) !== i)) say(`${UI_DIR}/index.ts`, 1, "parts", `two parts are named ${n}`);
}

function lintSets(say: Say) {
  const keys = SETS.map((s) => derive(s).map((t) => t.name).sort().join(" "));
  if (new Set(keys).size !== 1) say(`${UI_DIR}/tokens.ts`, 1, "tokens", `the sets ${SETS.join(" and ")} give different tokens`);
  for (const s of SETS) {
    const st = MEASURED[s].steps;
    for (let i = 1; i < st.length; i++)
      if (st[i] < st[i - 1] * 1.3) say(`${UI_DIR}/tokens.ts`, 1, "T-2", `${s}: step ${i + 1} (${st[i]}) is less than 1.3 × step ${i} (${st[i - 1]})`);
  }
}

/** The screens: what the library draws for. The 3D world's files are not screens. */
export const SCREENS = (): string[] => [
  "src/keep/main.ts",
  "src/keep/parts.ts",
  ...readdirSync("src/keep/view")
    .filter((f) => f.endsWith(".ts") && !/^(world|scenery|soldiers|sound|design)\.ts$/.test(f))
    .map((f) => `src/keep/view/${f}`),
];
/** What a screen does when it builds or styles its own DOM rather than call a part. */
export const OWN_DOM: [string, RegExp][] = [
  ["innerHTML", /\.(innerHTML|outerHTML)\s*=|insertAdjacentHTML\(/g],
  ["createElement", /createElement(NS)?\(/g],
  ["className", /\.className\b|\.classList\b/g],
  ["style", /\.style\b|setProperty\(/g],
  ["tag", /["'`]<(div|span|button|p|h[1-6]|ul|li|section|img|svg|b|i|strong|small|label|input|table|tr|td)\b/g],
];
const count = (text: string): Record<string, number> =>
  Object.fromEntries(OWN_DOM.map(([k, re]) => [k, [...text.matchAll(re)].length]));

function freeze(): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {};
  for (const f of SCREENS()) out[f] = count(readFileSync(f, "utf8"));
  out["keep/index.html"] = { class: [...readFileSync("keep/index.html", "utf8").matchAll(/\sclass="/g)].length };
  out["src/keep/style.css"] = { rules: [...readFileSync("src/keep/style.css", "utf8").matchAll(/\{/g)].length };
  return out;
}

function lintScreens(say: Say, write: boolean) {
  for (const f of SCREENS())
    readFileSync(f, "utf8")
      .split("\n")
      .forEach((l, i) => {
        const m = l.match(/from\s+["']([^"']*\/ui\/[^"']+)["']/);
        if (m) say(f, i + 1, "P-2", `${m[1]}: a screen takes the library only from its index (…/ui)`);
      });
  const now = freeze();
  let base: Record<string, Record<string, number>>;
  try {
    base = JSON.parse(readFileSync(BASELINE, "utf8"));
  } catch {
    if (!write) return say(BASELINE, 1, "P-2", "no freeze: run `npm run lint:keep -- --write` once");
    base = now; // the first freeze takes the screens as they stand
  }
  let grew = false;
  for (const [f, kinds] of Object.entries(now))
    for (const [k, n] of Object.entries(kinds)) {
      const was = base[f]?.[k] ?? 0;
      if (n > was) {
        grew = true;
        say(f, 1, "P-2", `${k} ${was} → ${n}: a screen is made of parts (src/keep/ui); add or change a part instead`);
      }
    }
  if (write && !grew) {
    const shrunk = Object.fromEntries(Object.entries(now).map(([f, kinds]) => [f, Object.fromEntries(Object.entries(kinds).map(([k, n]) => [k, Math.min(n, base[f]?.[k] ?? n)]))]));
    writeFileSync(BASELINE, JSON.stringify(shrunk, null, 2) + "\n");
  }
}

export function lintLibrary(say: Say, write: boolean): number {
  const defined = new Set<string>(SETS.flatMap((s) => derive(s).map((t) => t.name)));
  for (const p of PARTS) for (const m of p.css.matchAll(/(--k-[a-zA-Z0-9-]+)\s*:/g)) defined.add(m[1]);
  for (const f of libraryFiles()) for (const m of readFileSync(f, "utf8").matchAll(/setProperty\(\s*["'`](--k-[a-zA-Z0-9-]+)/g)) defined.add(m[1]);
  lintPartCss(say, defined);
  lintColoursOutsideTokens(say);
  lintRuleIds(say);
  lintPartsDoc(say, write);
  lintSets(say);
  lintScreens(say, write);
  return PARTS.length;
}
