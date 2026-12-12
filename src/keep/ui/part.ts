/*
 * One part of the library: its name, the rules it follows (docs/keep/ui/rules.md) and its styles.
 * A part's styles take every value from a token (var(--k-…)), 0, 1, a keyword or a whole number
 * where CSS counts (flex, order, z-index, grid lines); `npm run lint:keep` checks it.
 */

export interface Part {
  /** The name in docs/keep/ui/parts.md. */
  name: string;
  /** What it is, in a few Japanese words, for parts.md. */
  ja: string;
  rules: readonly string[];
  css: string;
}

/** The four steps of text (T-2), and what each sets for the parts inside it. */
export type Step = 1 | 2 | 3 | 4;
export const STEPS: readonly Step[] = [1, 2, 3, 4];

/** What a colour means (C-1); a part with no tone takes its ground's ink. */
export type Tone = "mine" | "theirs" | "enemy" | "gain" | "loss" | "warn";
export const TONES: readonly Tone[] = ["mine", "theirs", "enemy", "gain", "loss", "warn"];

export const stepClass = (s: Step) => `k-s${s}`;
export const toneClass = (t: Tone | undefined) => (t ? `k-tone-${t}` : "");
export const cls = (...c: (string | false | undefined | null)[]) => c.filter(Boolean).join(" ");

/** T-7: a count with its thousands marked, as the measured screens show it ("1,280"). */
export const num = (v: string | number) => (typeof v === "number" ? v.toLocaleString("en-US") : v);
