import { el, type Kid } from "../dom";
import { mark } from "../icons";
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

/** How a hit landed: a weak point, from behind or unseen, head-on into armour, or plain. */
export type HitKind = "plain" | "crit" | "flank" | "front";

/** A damage number, with the word for how it landed (奇襲, 背後, 崩し) beside it. */
export function damage(n: number, kind: HitKind | boolean = "plain", tag?: string): HTMLElement {
  const k: HitKind = kind === true ? "crit" : kind === false ? "plain" : kind;
  return el("span", cls("k-damage", `k-damage-${k}`), [
    el("b", cls("k-d", k === "crit" ? "k-s4" : k === "front" ? "k-s2" : "k-s3"), [String(n)]),
    tag ? el("span", "k-d k-s1", [tag]) : null,
  ]);
}

export function headTag(name: string, share: number, tone: Tone = "enemy"): HTMLElement {
  return el("div", "k-head-tag", [el("span", cls("k-d k-s1", toneClass(tone)), [name]), bar(share, tone, 1)]);
}

/** The crosshair, with the mark a hit shows on it: state(e, "hit"), state(e, "kill"), state(e, "aim"). */
export function crosshair(): HTMLElement {
  return el("div", "k-cross k-s2", [el("i"), el("i"), el("i"), el("i"), el("span", "k-cross-hit", [mark("close")])], { "aria-hidden": "true" });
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
.k-damage { display: inline-flex; align-items: center; gap: var(--k-gap-in); background: var(--k-world-plate); padding: var(--k-world-pad); }
.k-damage .k-d { color: var(--k-world-text); }
.k-damage-crit .k-d, .k-damage-flank .k-d { color: var(--k-highlight); }
.k-damage-front .k-d { color: var(--k-quiet); }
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
.k-cross { position: relative; display: grid; width: var(--k-icon); height: var(--k-icon); grid-template-columns: 1fr var(--k-cap) 1fr; grid-template-rows: 1fr var(--k-cap) 1fr; }
.k-cross i { display: block; background: var(--k-world-text); box-shadow: 0 0 0 var(--k-line) var(--k-outline); }
.k-cross i:nth-child(1) { grid-column: 1; grid-row: 2; height: var(--k-line-strong); align-self: center; }
.k-cross i:nth-child(2) { grid-column: 3; grid-row: 2; height: var(--k-line-strong); align-self: center; }
.k-cross i:nth-child(3) { grid-column: 2; grid-row: 1; width: var(--k-line-strong); justify-self: center; }
.k-cross i:nth-child(4) { grid-column: 2; grid-row: 3; width: var(--k-line-strong); justify-self: center; }
.k-cross-hit { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; visibility: hidden; color: var(--k-world-text); }
.k-cross[data-k-hit] .k-cross-hit { visibility: visible; }
.k-cross[data-k-kill] .k-cross-hit { visibility: visible; color: var(--k-loss); }
.k-cross[data-k-aim] i { visibility: hidden; }
`,
};
