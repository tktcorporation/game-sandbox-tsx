import { STEPS, TONES, type Part } from "../part";

/*
 * What every part stands on: the root (a set's tokens, the world's ink), the four steps (T-2), the
 * two faces (T-1, T-3, T-6, T-7) and the tones (C-1, C-4). A ground (the world, a sheet, an inset)
 * sets the ink and the tones that read on it; a part inside takes them.
 */

const steps = STEPS.map(
  (s) => `${s === 1 ? ".k-root, .k-page, " : ""}.k-s${s} {
  --k-cap: var(--k-cap-${s});
  --k-size-d: var(--k-size-display-${s});
  --k-size-t: var(--k-size-text-${s});
  --k-stroke: var(--k-stroke-${s});
  --k-drop: var(--k-drop-${s});
  --k-icon: var(--k-icon-${s});
  --k-pad-x: var(--k-pad-x-${s});
  --k-pad-y: var(--k-pad-y-${s});
}`,
).join("\n");

const ground = (sel: string, on: "" | "sheet" | "inset") =>
  `${sel} {\n${TONES.map((t) => `  --k-c-${t}: var(--k-${t}${on ? `-${on}` : ""});\n  --k-c-${t}-d: var(--k-${t}${on ? `-${on}-d` : ""});`).join("\n")}\n}`;

const tones = TONES.map((t) => `.k-tone-${t} { color: var(--k-c-${t}); }\n.k-d.k-tone-${t}, .k-tone-${t} .k-d, .k-tone-${t} .k-icon { color: var(--k-c-${t}-d); }`).join("\n");

export const BASE: Part = {
  name: "root",
  ja: "土台（組・字の段・字面・色の意味）",
  rules: ["U-1", "U-2", "T-1", "T-2", "T-3", "T-4", "T-6", "T-7", "C-1", "C-4"],
  css: `
.k-root { container-type: size; position: relative; overflow: hidden; }
.k-root, .k-page {
  --k-ink: var(--k-world-text);
  --k-ink-body: var(--k-world-text);
  --k-t-outline: var(--k-outline);
  color: var(--k-ink);
  font-family: var(--k-face-text);
  font-weight: var(--k-weight-text);
  -webkit-tap-highlight-color: transparent;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}
.k-root *, .k-root *::before, .k-root *::after, .k-page *, .k-page *::before, .k-page *::after { box-sizing: border-box; margin: 0; }
${steps}
.k-d {
  font-family: var(--k-face-display);
  font-weight: var(--k-weight-display);
  font-size: var(--k-size-d);
  line-height: var(--k-lead-one);
  color: var(--k-ink);
  -webkit-text-stroke: var(--k-stroke) var(--k-outline);
  paint-order: stroke fill;
  text-shadow: 0 var(--k-drop) 0 var(--k-outline);
  font-synthesis: none;
  text-box: trim-both cap alphabetic;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.k-t {
  font-family: var(--k-face-text);
  font-weight: var(--k-weight-text);
  font-size: var(--k-size-t);
  line-height: var(--k-lead-one);
  color: var(--k-ink-body);
  -webkit-text-stroke: var(--k-stroke) var(--k-t-outline);
  paint-order: stroke fill;
  text-shadow: 0 var(--k-drop) 0 var(--k-t-outline);
  font-synthesis: none;
  text-box: trim-both cap alphabetic;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
${ground(".k-root, .k-page", "")}
${ground(".k-on-sheet", "sheet")}
${ground(".k-on-inset", "inset")}
.k-root, .k-page, .k-on-sheet { --k-press: var(--k-inset); --k-press-depth: var(--k-inset-depth); }
.k-on-inset { --k-press: var(--k-sheet); --k-press-depth: var(--k-sheet-depth); }
.k-on-sheet { --k-ink: var(--k-sheet-text); --k-ink-body: var(--k-quiet); --k-t-outline: transparent; }
.k-on-inset { --k-ink: var(--k-sheet-text); --k-ink-body: var(--k-sheet-body); --k-t-outline: transparent; }
${tones}
.k-icon { display: block; flex: none; width: var(--k-icon); height: var(--k-icon); fill: currentColor; }
.k-icon path, .k-icon circle, .k-icon rect { stroke: var(--k-outline); stroke-width: var(--k-outline-on); paint-order: stroke fill; }
`,
};
