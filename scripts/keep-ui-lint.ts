/**
 * KEEP's screens' rules, checked without a browser: the parts library's (docs/keep/ui/README.md,
 * scripts/keep-ui-library.ts) and the old stylesheet's (docs/keep/ui/legacy.md):
 *
 *   npm run lint:keep            # fails on a broken rule, naming the line
 *   npm run lint:keep -- --write # rewrites the stylesheet's token block and the doc's table from src/keep/view/design.ts
 *
 * The tokens are written once, in src/keep/view/design.ts. The stylesheet's `:root` block and the
 * table in docs/keep/ui/legacy.md are written from it, and every value the stylesheet uses must be one of
 * them: a colour by its name, a size of the type scale, a weight the page loads, a corner of the set.
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { FONTS, RADII, TYPE, WEIGHTS, Z_MAX, tokenTable, tokens } from "../src/keep/view/design";
import { lintLibrary } from "./keep-ui-library";
import { FONT_LINK } from "../src/keep/ui/tokens";

const CSS = "src/keep/style.css";
const HTML = "keep/index.html";
const DOC = "docs/keep/ui/legacy.md";
const write = process.argv.includes("--write");

const problems: string[] = [];
const say = (file: string, line: number, rule: string, text: string) => problems.push(`${file}:${line}  [${rule}]  ${text}`);

const CSS_BLOCK = /\/\* tokens:start[\s\S]*?\/\* tokens:end \*\//;
const DOC_BLOCK = /<!-- tokens:start[\s\S]*?<!-- tokens:end -->/;

function cssBlock(): string {
  const lines = tokens().map(([k, v]) => `  ${k}: ${v};`);
  return ["/* tokens:start — written from src/keep/view/design.ts by `npm run lint:keep -- --write`; change a value there. */", ":root {", ...lines, "}", "/* tokens:end */"].join("\n");
}
function docBlock(): string {
  return ["<!-- tokens:start — written from src/keep/view/design.ts by `npm run lint:keep -- --write`; change a value there. -->", "", tokenTable(), "", "<!-- tokens:end -->"].join("\n");
}

/** Keeps a generated block as the tokens give it, or rewrites it with --write. */
function synced(file: string, re: RegExp, want: string): string {
  let text = readFileSync(file, "utf8");
  const have = text.match(re)?.[0];
  if (!have) say(file, 1, "tokens", "no token block to keep: put the markers back");
  else if (have !== want) {
    if (write) writeFileSync(file, (text = text.replace(re, want)));
    else say(file, 1, "tokens", "the token block is not what src/keep/view/design.ts gives: run `npm run lint:keep -- --write`");
  }
  return text;
}

const COLOUR = /#[0-9a-fA-F]{3,8}\b|\b(rgba?|hsla?)\((?!from var\()[^)]*\)/g;
const WEIGHT_OK = [...WEIGHTS.map(String), "inherit"];
const screensTs = () => [...readdirSync("src/keep/view").map((f) => `src/keep/view/${f}`), "src/keep/main.ts"].filter((f) => f.endsWith(".ts"));

function lintCss() {
  const css = synced(CSS, CSS_BLOCK, cssBlock());
  const code = screensTs()
    .map((f) => readFileSync(f, "utf8"))
    .join("\n");
  // A custom property is defined in the stylesheet or set by the screens' code (setProperty("--a", …)).
  const defined = new Set([...css.matchAll(/(--[a-zA-Z0-9-]+)\s*:/g), ...code.matchAll(/setProperty\(\s*["'`](--[a-zA-Z0-9-]+)/g)].map((m) => m[1]));
  const body = css.replace(CSS_BLOCK, (b) => b.replace(/[^\n]/g, " "));
  body.split("\n").forEach((raw, i) => {
    const n = i + 1;
    const l = raw.trim();
    if (l.startsWith("/*") || l.startsWith("*") || l.endsWith("{") || !l.includes(":")) return;
    const prop = l.slice(0, l.indexOf(":")).trim();
    const value = l.slice(l.indexOf(":") + 1).replace(/;\s*$/, "").trim();
    if (prop.startsWith("--")) {
      if (/^--[a-z]/.test(prop) && tokens().some(([k]) => k === prop)) say(CSS, n, "token", `${prop} is a token: change it in src/keep/view/design.ts`);
    }
    // Colours: by name, so a meaning has one colour on every screen.
    if (!/mask/.test(prop)) for (const c of value.match(COLOUR) ?? []) say(CSS, n, "colour", `${c} — a token: var(--name) or rgb(from var(--name) r g b / a)`);
    for (const v of value.matchAll(/var\((--[a-zA-Z0-9-]+)/g)) if (!defined.has(v[1])) say(CSS, n, "token", `${v[1]} is not defined`);
    if (prop === "font-size") {
      const px = value.match(/^([0-9.]+)px$/);
      if (px && !(TYPE as readonly number[]).includes(Number(px[1]))) say(CSS, n, "type-scale", `${value} — the scale is ${TYPE.join(", ")} px`);
      if (!px && !/^([0-9.]+em|inherit)$/.test(value)) say(CSS, n, "type-scale", `${value} — a px of the scale or an em`);
    }
    if (prop === "font-weight" && !WEIGHT_OK.includes(value)) say(CSS, n, "font-weight", `${value} — the page loads ${WEIGHTS.join(", ")} only`);
    if (prop === "font-family" && !/^(var\(--(num|jp)\)|inherit)$/.test(value)) say(CSS, n, "font-family", `${value} — var(--num) for numbers and short labels, var(--jp) for Japanese`);
    if (prop === "font" && value !== "inherit") say(CSS, n, "font-family", `font: ${value} — no shorthand but inherit`);
    if (prop === "z-index" && !(Number(value) >= 0 && Number(value) <= Z_MAX)) say(CSS, n, "z-index", `${value} — the layers run 0 to ${Z_MAX}`);
    if (prop.startsWith("border") && prop.endsWith("radius") && !value.split(/\s+/).every((p) => (RADII as readonly string[]).includes(p)))
      say(CSS, n, "radius", `${value} — one of ${RADII.join(", ")}`);
  });
}

function lintHtml() {
  const html = readFileSync(HTML, "utf8");
  // The fonts come with the parts library (mountUi() puts FONT_LINK on the page): the old stylesheet
  // may use only the faces and weights it loads.
  const css = readFileSync(CSS, "utf8").replace(CSS_BLOCK, "");
  const link = FONT_LINK;
  const used = (Object.keys(FONTS) as (keyof typeof FONTS)[]).filter((k) => css.includes(`var(--${k})`));
  for (const face of used.map((k) => FONTS[k].match(/"([^"]+)"/)![1].replace(/ /g, "+")))
    if (!link.includes(`family=${face}`)) say(CSS, 1, "font-family", `the parts' font link does not load ${face.replace(/\+/g, " ")}`);
  const loaded = new Set([...link.matchAll(/wght@([0-9;]+)/g)].flatMap((m) => m[1].split(";")));
  for (const w of new Set([...css.matchAll(/font-weight:\s*([0-9]+)/g)].map((m) => m[1])))
    if (!loaded.has(w)) say(CSS, 1, "font-weight", `the parts' font link does not load weight ${w}`);
  if (/fonts\.googleapis\.com/.test(html)) say(HTML, 1, "font-link", "the fonts come with the parts library (mountUi): no font link in the page");
  html.split("\n").forEach((l, i) => {
    if (/\sstyle="/.test(l)) say(HTML, i + 1, "inline-style", "a style attribute: style it in src/keep/style.css");
  });
}

function lintTs() {
  for (const f of screensTs().filter((f) => !/\/(design|world|scenery|soldiers)\.ts$/.test(f)))
    readFileSync(f, "utf8")
      .split("\n")
      .forEach((l, i) => {
        if (/^\s*(\/\/|\*|\/\*)/.test(l)) return;
        const code = l.replace(/\/\/.*$/, "");
        for (const c of code.match(/["'`(:]\s*#[0-9a-fA-F]{3,6}\b/g) ?? []) say(f, i + 1, "colour", `${c.trim()}: take it from UI in src/ringfall/view/palette.ts`);
        if (/font-size:\s*[0-9]|fontSize\s*=/.test(code)) say(f, i + 1, "type-scale", "a font size set in code: give the element a class and size it in style.css");
      });
}

synced(DOC, DOC_BLOCK, docBlock());
lintCss();
lintHtml();
lintTs();
const parts = lintLibrary(say, write);
if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`\nKEEP UI LINT FAILED: ${problems.length}`);
  process.exit(1);
}
console.log(`KEEP UI LINT OK: ${parts} parts, ${tokens().length} old tokens, type scale ${TYPE.join("/")} px`);
