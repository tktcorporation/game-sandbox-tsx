import { el } from "../dom";
import { mark, type Mark } from "../icons";
import { cls, num, stepClass, toneClass, type Part, type Step, type Tone } from "../part";

/*
 * Words and numbers. A heading and a number are the display face; a label and a body are the text
 * face (T-1). A number's unit is a step smaller than the number (T-7); a body runs to 40 characters
 * at leading 1.5 (T-5).
 */

export function heading(text: string, step: Step = 3, tone?: Tone): HTMLElement {
  return el("h2", cls("k-d", stepClass(step), toneClass(tone)), [text]);
}

export function label(text: string, step: Step = 1, tone?: Tone): HTMLElement {
  return el("span", cls("k-t", stepClass(step), toneClass(tone)), [text]);
}

export function body(text: string): HTMLElement {
  return el("p", "k-t k-s1 k-body", [text]);
}

export interface StatOpts {
  step?: Step;
  unit?: string;
  icon?: Mark;
  tone?: Tone;
  /** A word before it, on the same line, a step smaller. */
  name?: string;
}

const smaller = (s: Step): Step => (s > 1 ? ((s - 1) as Step) : 1);

/** A number: the display face, its unit a step smaller after it, its mark before it (T-7, T-8). */
export function stat(value: string | number, o: StatOpts = {}): HTMLElement {
  const s = o.step ?? 2;
  return el("span", cls("k-stat", stepClass(s), toneClass(o.tone)), [
    o.name ? el("span", cls("k-t", stepClass(smaller(s))), [o.name]) : null,
    o.icon ? mark(o.icon) : null,
    el("b", "k-d", [num(value)]),
    o.unit ? el("span", cls("k-d", stepClass(smaller(s))), [o.unit]) : null,
  ]);
}

export const HEADING: Part = {
  name: "heading",
  ja: "見出し",
  rules: ["T-1", "T-2", "T-3", "T-4"],
  css: "",
};

export const LABEL: Part = {
  name: "label",
  ja: "ラベル",
  rules: ["T-1", "T-3", "T-4"],
  css: "",
};

export const BODY: Part = {
  name: "body",
  ja: "本文（複数行）",
  rules: ["T-5"],
  css: `
.k-body { white-space: normal; line-height: var(--k-lead-many); max-width: var(--k-measure); text-box: none; }
`,
};

export const STAT: Part = {
  name: "stat",
  ja: "数字（単位・印つき）",
  rules: ["T-7", "T-8"],
  css: `
.k-stat { display: inline-flex; align-items: center; gap: var(--k-gap-in); }
`,
};
