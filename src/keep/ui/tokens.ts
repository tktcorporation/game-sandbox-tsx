/**
 * KEEP's screens' tokens, derived from the measurements (docs/keep/ui/measure.md) by the rules
 * (docs/keep/ui/rules.md). Two sets are measured, CoC and Apex; every part is drawn by either.
 *
 * `MEASURED` copies the tables of measure.md and is the only place a measured number is written.
 * `derive()` turns one set into CSS custom properties by the rules' formulas; each property names
 * the rule it comes from, and `npm run lint:keep` checks that the rule exists.
 */
import { UI } from "../../ringfall/view/palette";

export type SetName = "coc" | "apex";
export const SETS: readonly SetName[] = ["coc", "apex"];
export const SET_LABEL: Record<SetName, string> = { coc: "CoC", apex: "Apex" };

type Face = { family: string; weight: number; capRatio: number };
type Hex = `#${string}`;

export interface Measured {
  /** T-2: the four steps' cap heights, in u. */
  steps: readonly [number, number, number, number];
  /** T-1 */
  display: Face;
  text: Face;
  /** T-6: the outline round the display face, and the hard shadow under it, × cap. */
  outline: number;
  drop: number;
  /** T-8: an icon beside a number, × the number's cap. */
  icon: number;
  /** L-2: the line's width, u. */
  line: number;
  /** L-5: corner radius and corner cut, u. */
  radius: number;
  cut: number;
  /** L-4: a button's thickness under it, u, and its colour as a share of the button's. */
  depth: number;
  depthShade: number;
  /** S-2: padding inside a pressable, × the cap of its text. */
  padX: number;
  padY: number;
  /** S-1, S-3: gaps inside a group and between groups, u. */
  gapIn: number;
  gapGroup: number;
  /** S-4: the screen's edge, u. */
  edge: number;
  /** C-3: the world plate's black, 0..1. */
  plateAlpha: number;
  /** C: the measured colours. */
  sheet: Hex;
  inset: Hex;
  sheetText: Hex;
  sheetBody: Hex;
  outlineColour: Hex;
  lineColour: Hex;
  primary: Hex;
  highlight: Hex;
  danger: Hex;
}

const MPLUS = 0.73;
export const MEASURED: Record<SetName, Measured> = {
  coc: {
    steps: [1.45, 1.9, 3.05, 4.2],
    display: { family: '"Lilita One", "M PLUS Rounded 1c", sans-serif', weight: 800, capRatio: 0.704 },
    text: { family: '"M PLUS Rounded 1c", sans-serif', weight: 500, capRatio: MPLUS },
    outline: 0.06,
    drop: 0.1,
    icon: 2,
    line: 0.28,
    radius: 1.1,
    cut: 0,
    depth: 0.55,
    depthShade: 0.55,
    padX: 1.3,
    padY: 1.2,
    gapIn: 1.1,
    gapGroup: 4.5,
    edge: 2.4,
    plateAlpha: 0.55,
    sheet: "#e7e6de",
    inset: "#cdcdc6",
    sheetText: "#ffffff",
    sheetBody: "#607078",
    outlineColour: "#101010",
    lineColour: "#504848",
    primary: "#68b028",
    highlight: "#f8e040",
    danger: "#c80808",
  },
  apex: {
    steps: [1.05, 1.45, 2.4, 3.8],
    display: { family: '"Barlow Condensed", "M PLUS 1p", sans-serif', weight: 600, capRatio: 0.7 },
    text: { family: '"M PLUS 1p", sans-serif', weight: 500, capRatio: MPLUS },
    outline: 0,
    drop: 0,
    icon: 1.7,
    line: 0.2,
    radius: 0,
    cut: 1.7,
    depth: 0,
    depthShade: 1,
    padX: 1.4,
    padY: 1.4,
    gapIn: 0.7,
    gapGroup: 1.7,
    edge: 4.3,
    plateAlpha: 0.7,
    sheet: "#2a2a2a",
    inset: "#343737",
    sheetText: "#ffffff",
    sheetBody: "#808888",
    outlineColour: "#101010",
    lineColour: "#a0a0a0",
    primary: "#c02818",
    highlight: "#f8d848",
    danger: "#c02818",
  },
};

/** The fonts each set loads (T-1), as Google Fonts families. */
export const FONT_LINK =
  "https://fonts.googleapis.com/css2?family=Lilita+One&family=M+PLUS+Rounded+1c:wght@500;800&family=Barlow+Condensed:wght@600&family=M+PLUS+1p:wght@500;700&display=swap";

/** C-1: what the game means by a colour, the same in both sets. */
export const MEANING = {
  mine: UI.ownBright,
  theirs: UI.rival,
  enemy: UI.foeBright,
  gain: UI.hot,
  loss: UI.foeBright,
  warn: UI.alert,
} as const;

/** U-2: the smallest text, CSS px. */
export const FLOOR_PX = 12;
/** T-5 */
export const LEAD_MANY = 1.5;
/** S-3 */
export const GROUP_OVER_IN = 2;
/** T-2 */
export const STEP_RATIO = 1.3;
/** C-2: hues closer than this are the same colour to a player. */
export const HUE_CLASH = 30;
/** C-4 */
export const CONTRAST = 4.5;
export const CONTRAST_LARGE = 3;

// --- colour arithmetic (C-2, C-4) ---
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (c: number[]) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}` as Hex;
export function luminance(h: string): number {
  const [r, g, b] = rgb(h).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
export function hue(h: string): number {
  const [r, g, b] = rgb(h).map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d === 0) return 0;
  const k = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (k * 60 + 360) % 360;
}
const hueGap = (a: string, b: string) => {
  const d = Math.abs(hue(a) - hue(b)) % 360;
  return Math.min(d, 360 - d);
};
/** C-4: moves `fg` toward black or white, whichever is further from `bg`, until it reads. */
export function readable(fg: Hex, bg: Hex, need = CONTRAST): Hex {
  const to = luminance(bg) > 0.4 ? [0, 0, 0] : [255, 255, 255];
  const c = rgb(fg);
  for (let t = 0; t <= 1; t += 0.02) {
    const m = hex(c.map((v, i) => v + (to[i] - v) * t));
    if (contrast(m, bg) >= need) return m;
  }
  return hex(to);
}
/** C-2: the set's primary, unless a meaning colour has its hue. */
export function actColour(m: Measured): { colour: Hex; clash: string | null } {
  const clash = Object.entries(MEANING).find(([, c]) => hueGap(c, m.primary) < HUE_CLASH)?.[0] ?? null;
  return { colour: clash ? m.highlight : m.primary, clash };
}
/** C-4: the ink on a filled colour: black or white, whichever reads; outlined white where the set outlines (T-6). */
const inkOn = (m: Measured, bg: string): Hex => (m.outline || contrast("#ffffff", bg) >= contrast("#101010", bg) ? "#ffffff" : "#101010");
/** L-4: a colour darkened to the measured share, for a button's thickness. */
const shade = (c: Hex, k: number): Hex => hex(rgb(c).map((v) => v * k));

export type Token = { name: string; value: string; rule: string };

const n = (v: number) => Number(v.toFixed(4)).toString();
const cap = (k: number) => `var(--k-cap-${k})`;

/** One set's tokens, as CSS custom properties with the rule each comes from. */
export function derive(set: SetName): Token[] {
  const m = MEASURED[set];
  const t: Token[] = [];
  const put = (name: string, value: string, rule: string) => t.push({ name: `--k-${name}`, value, rule });

  // U
  // 1cqmin is 1vmin when the root fills the window; a framed root (the sample page's) is a screen of its own.
  put("u", `max(1cqmin, ${n((FLOOR_PX * m.text.capRatio) / m.steps[0])}px)`, "U-2");
  // T
  put("face-display", m.display.family, "T-1");
  put("face-text", m.text.family, "T-1");
  put("weight-display", String(m.display.weight), "T-1");
  put("weight-text", String(m.text.weight), "T-1");
  m.steps.forEach((s, i) => {
    const k = i + 1;
    put(`cap-${k}`, `calc(var(--k-u) * ${n(s)})`, "T-2");
    put(`size-display-${k}`, `calc(${cap(k)} / ${n(m.display.capRatio)})`, "T-3");
    put(`size-text-${k}`, `calc(${cap(k)} / ${n(m.text.capRatio)})`, "T-3");
    put(`stroke-${k}`, m.outline ? `max(1px, calc(${cap(k)} * ${n(m.outline * 2)}))` : "0", "T-6");
    put(`drop-${k}`, m.drop ? `max(1px, calc(${cap(k)} * ${n(m.drop)}))` : "0", "T-6");
    put(`icon-${k}`, `calc(${cap(k)} * ${n(m.icon)})`, "T-8");
    put(`pad-x-${k}`, `calc(${cap(k)} * ${n(m.padX)})`, "S-2");
    put(`pad-y-${k}`, `calc(${cap(k)} * ${n(m.padY)})`, "S-2");
  });
  put("lead-one", "1", "T-3");
  put("lead-many", n(LEAD_MANY), "T-5");
  put("measure", "40em", "T-5");
  // T-5: a card is half the measure, twenty characters of the smallest text.
  put("card-min", "calc(var(--k-size-text-1) * 20)", "T-5");
  put("outline-on", m.outline ? "1" : "0", "T-6");
  // L
  put("line", `max(1px, calc(var(--k-u) * ${n(m.line)}))`, "L-2");
  put("line-strong", `calc(var(--k-line) * 2)`, "L-2");
  // L-5: a cut corner has no line along it, so a set that cuts draws no frame round what it cuts.
  put("frame", m.cut ? "0px" : "var(--k-line)", "L-5");
  // L-5: one corner shape a set. A cut is a clip; a set without one clips nothing, so its depth shows.
  put("radius", m.radius ? `calc(var(--k-u) * ${n(m.radius)})` : "0px", "L-5");
  put("cut", m.cut ? `calc(var(--k-u) * ${n(m.cut)})` : "0px", "L-5");
  put(
    "clip",
    m.cut
      ? "polygon(var(--k-cut) 0, 100% 0, 100% calc(100% - var(--k-cut)), calc(100% - var(--k-cut)) 100%, 0 100%, 0 var(--k-cut))"
      : "none",
    "L-5",
  );
  // L-6: a bar is at least ten characters of the smallest text.
  put("bar-min", "calc(var(--k-size-text-1) * 10)", "L-6");
  put("depth", m.depth ? `calc(var(--k-u) * ${n(m.depth)})` : "0px", "L-4");
  // S
  put("gap-in", `calc(var(--k-u) * ${n(m.gapIn)})`, "S-1");
  put("gap-group", `calc(var(--k-u) * ${n(Math.max(m.gapGroup, m.gapIn * GROUP_OVER_IN))})`, "S-3");
  put("edge", `calc(var(--k-u) * ${n(m.edge)})`, "S-4");
  for (const side of ["top", "right", "bottom", "left"])
    put(`edge-${side}`, `max(var(--k-edge), env(safe-area-inset-${side}))`, "S-4");
  // C
  const act = actColour(m).colour;
  const plate = `rgb(0 0 0 / ${n(m.plateAlpha)})`;
  put("plate", plate, "C-3");
  put("sheet", m.sheet, "C-3");
  put("inset", m.inset, "C-3");
  put("sheet-text", m.sheetText, "C-4");
  put("sheet-body", readable(m.sheetBody, m.inset), "C-4");
  put("world-text", "#ffffff", "C-4");
  put("quiet", readable(m.sheetBody, m.sheet), "C-4");
  put("outline", m.outlineColour, "T-6");
  put("line-colour", m.lineColour, "L-2");
  put("act", act, "C-2");
  put("act-ink", inkOn(m, act), "C-4");
  put("act-depth", shade(act, m.depthShade), "L-4");
  put("danger", m.danger, "C-2");
  put("danger-ink", inkOn(m, m.danger), "C-4");
  put("danger-depth", shade(m.danger, m.depthShade), "L-4");
  put("inset-depth", shade(m.inset, m.depthShade), "L-4");
  put("sheet-depth", shade(m.sheet, m.depthShade), "L-4");
  put("highlight", m.highlight, "C-2");
  for (const [k, c] of Object.entries(MEANING)) {
    put(k, c, "C-1");
    // C-4 on a sheet and on an inset; T-6: an outlined face carries its own contrast.
    for (const [on, bg] of [["sheet", m.sheet], ["inset", m.inset]] as const) {
      put(`${k}-${on}`, readable(c, bg), "C-4");
      put(`${k}-${on}-d`, m.outline ? c : readable(c, bg), "T-6");
    }
  }
  put("track", readable(m.inset, m.sheet, 1.4), "C-4");
  put("tab-off", shade(m.inset, 0.8), "C-3");
  // T-6: a set that does not outline puts the world's words on a plate.
  put("world-plate", m.outline ? "transparent" : plate, "T-6");
  put("world-pad", m.outline ? "0px" : "var(--k-pad-y-1)", "T-6");
  // C-4: the worst ground a word over the world must read on, the brightest and the darkest of the game's.
  put("ground", `repeating-linear-gradient(115deg, ${UI.paper} 0 calc(var(--k-u) * 6), ${UI.scope} calc(var(--k-u) * 6) calc(var(--k-u) * 12), ${UI.sand} calc(var(--k-u) * 12) calc(var(--k-u) * 18), ${UI.sky} calc(var(--k-u) * 18) calc(var(--k-u) * 24))`, "C-4");
  // P-4: a finger's press, and the stick that stands wherever the left thumb lands.
  // Never taller than a sixth of the screen, so the right thumb's three rows and the top pair fit a phone held sideways.
  put("touch", "max(44px, min(calc(var(--k-u) * 11), 16vh))", "P-4");
  put("touch-main", "calc(var(--k-touch) * 1.5)", "P-4");
  put("stick", "calc(var(--k-touch) * 2.6)", "P-4");
  put("zone-move", "45%", "P-4");
  put("zone-look", "55%", "P-4");
  // What the right thumb's buttons take from the screen's right edge: the HUD's bottom right stands left of it.
  put("touch-clear", "calc(var(--k-touch-main) + var(--k-touch) + var(--k-gap-group) * 2)", "P-4");
  put("stick-off", "calc(var(--k-stick) / -2)", "P-4");
  put("half-back", "-50%", "P-3");
  put("side-max", "45%", "S-3");
  // P-5: where a hit came from, on a ring round the middle; the edge while health is low.
  put("hurt-reach", "calc(var(--k-u) * -30)", "P-5");
  put("hurt-edge", "calc(var(--k-line) * 4)", "P-5");
  put("full", "100%", "P-1");
  put("window", "100dvh", "P-1");
  return t;
}

/** The stylesheet block of both sets: `[data-ui="coc"] { … }` and `[data-ui="apex"] { … }`. */
export function tokenCss(): string {
  return SETS.map((s) => `[data-ui="${s}"] {\n${derive(s).map((t) => `  ${t.name}: ${t.value};`).join("\n")}\n}`).join("\n");
}
