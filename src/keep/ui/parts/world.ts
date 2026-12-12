import { el, type Kid } from "../dom";
import { cls, stepClass, toneClass, type Part, type Step, type Tone } from "../part";
import { bar } from "./show";

/*
 * Over the world, where the ground under a word is anything (T-6, C-4): the set outlines its words
 * or puts them on its black. A damage number, a name over a head with its bar, the crosshair.
 */

/** Words over the world: outlined, or on the set's plate. */
export function over(kids: readonly Kid[], step: Step = 2): HTMLElement {
  return el("div", cls("k-over", stepClass(step)), kids);
}

export function damage(n: number, crit = false): HTMLElement {
  return el("span", cls("k-damage k-d", crit ? "k-s4 k-damage-crit" : "k-s3"), [String(n)]);
}

export function headTag(name: string, share: number, tone: Tone = "enemy"): HTMLElement {
  return el("div", "k-head-tag", [el("span", cls("k-d k-s1", toneClass(tone)), [name]), bar(share, tone, 1)]);
}

export function crosshair(): HTMLElement {
  return el("div", "k-cross k-s2", [el("i"), el("i"), el("i"), el("i")], { "aria-hidden": "true" });
}

export const OVER: Part = {
  name: "over",
  ja: "世界の上の字の台",
  rules: ["T-6", "C-4"],
  css: `
.k-over { display: inline-flex; align-items: center; gap: var(--k-gap-in); background: var(--k-world-plate); padding: var(--k-world-pad); border-radius: var(--k-radius); clip-path: var(--k-clip); }
`,
};

export const DAMAGE: Part = {
  name: "damage",
  ja: "ダメージの数字",
  rules: ["T-2", "T-6", "C-2"],
  css: `
.k-damage { color: var(--k-world-text); background: var(--k-world-plate); padding: var(--k-world-pad); }
.k-damage-crit { color: var(--k-highlight); }
`,
};

export const HEAD_TAG: Part = {
  name: "head-tag",
  ja: "頭の上の名前と体力",
  rules: ["T-6", "L-6"],
  css: `
.k-head-tag { display: inline-flex; flex-direction: column; align-items: stretch; gap: var(--k-line-strong); background: var(--k-world-plate); padding: var(--k-world-pad); }
`,
};

export const CROSSHAIR: Part = {
  name: "crosshair",
  ja: "照準",
  rules: ["L-2", "T-6"],
  css: `
.k-cross { display: grid; width: var(--k-icon); height: var(--k-icon); grid-template-columns: 1fr var(--k-cap) 1fr; grid-template-rows: 1fr var(--k-cap) 1fr; }
.k-cross i { display: block; background: var(--k-world-text); box-shadow: 0 0 0 var(--k-line) var(--k-outline); }
.k-cross i:nth-child(1) { grid-column: 1; grid-row: 2; height: var(--k-line-strong); align-self: center; }
.k-cross i:nth-child(2) { grid-column: 3; grid-row: 2; height: var(--k-line-strong); align-self: center; }
.k-cross i:nth-child(3) { grid-column: 2; grid-row: 1; width: var(--k-line-strong); justify-self: center; }
.k-cross i:nth-child(4) { grid-column: 2; grid-row: 3; width: var(--k-line-strong); justify-self: center; }
`,
};
