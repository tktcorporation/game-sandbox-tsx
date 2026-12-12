import { el, type Kid } from "../dom";
import { mark, type Mark } from "../icons";
import { cls, num, stepClass, toneClass, type Part, type Step, type Tone } from "../part";
import { button, type ButtonOpts } from "./press";
import { heading, label, stat } from "./text";
import { row, stack } from "./layout";

/*
 * What is shown. A plate puts things on a ground of their own: over the world, the set's black
 * (C-3); in a sheet, an inset. A bar and pips show how much of something; a chip is a mark and a
 * count. The cards are a kind of soldier and an opponent, built only from the parts above.
 */

export function plate(kids: readonly Kid[], on: "world" | "inset" = "inset"): HTMLElement {
  return el("div", cls("k-plate", on === "inset" ? "k-plate-inset k-on-inset" : "k-plate-world"), kids);
}

/** How much of something, 0 to 1. */
export function bar(share: number, tone: Tone = "mine", step: Step = 1): HTMLElement {
  const fill = el("i", cls("k-bar-fill", `k-fill-${tone}`));
  fill.style.setProperty("--k-share", String(Math.max(0, Math.min(1, share))));
  return el("div", cls("k-bar", stepClass(step)), [fill], { role: "meter", "aria-valuenow": String(share) });
}

/** A level as pips: `of` of them, `n` lit. */
export function pips(n: number, of: number): HTMLElement {
  return el(
    "span",
    "k-pips",
    Array.from({ length: of }, (_, i) => el("i", cls("k-pip", i < n && "k-pip-on"))),
    { role: "img", "aria-label": `${n} / ${of}` },
  );
}

export function chip(icon: Mark, count: string | number, tone?: Tone): HTMLElement {
  return el("span", cls("k-chip", "k-s1", toneClass(tone)), [mark(icon), el("b", "k-d", [num(count)])]);
}

export interface TroopCardData {
  kind: Mark;
  name: string;
  level: number;
  max: number;
  /** Each number the next level raises, as was → now; `now` null at the top level. */
  gauges: readonly { name: string; was: number; now: number | null }[];
  /** What the next level takes, or the time left while it trains. */
  cost?: { value: number; time: string };
  training?: { share: number; left: string };
  press?: ButtonOpts & { text: string };
}

export function troopCard(d: TroopCardData): HTMLElement {
  return el("article", "k-card k-on-inset", [
    stack(
      [
        row([mark(d.kind, d.name, 3), stack([heading(d.name, 2), pips(d.level, d.max)])], "in", "start"),
        stack(
          d.gauges.map((g) =>
            row([label(g.name), row([stat(g.was, { step: 1 }), g.now === null ? null : stat(`→ ${g.now}`, { step: 1, tone: "gain" })])], "in", "between"),
          ),
        ),
        d.training
          ? stack([bar(d.training.share, "gain"), row([label("訓練中"), stat(d.training.left, { step: 1, icon: "clock" })], "in", "between")])
          : d.cost
            ? row([stat(d.cost.value, { step: 1, icon: "res" }), stat(d.cost.time, { step: 1, icon: "clock" })], "in", "between")
            : null,
        d.press ? button(d.press.text, { step: 2, ...d.press }) : null,
      ],
      "group",
    ),
  ]);
}

export interface OpponentCardData {
  name: string;
  trophies: number;
  /** The trophies a core taken moves, and those a fight lost moves. */
  win: number;
  lose: number;
  kinds: readonly { kind: Mark; count: number }[];
}

export function opponentCard(d: OpponentCardData): HTMLElement {
  return el("article", "k-card k-on-inset", [
    stack(
      [
        row([heading(d.name, 3, "theirs"), stat(d.trophies, { step: 2, icon: "cup" })], "in", "between"),
        row(d.kinds.map((k) => chip(k.kind, k.count, "enemy"))),
        row(
          [
            stack([label("核を取る"), stat(`+${d.win}`, { step: 2, icon: "cup", tone: "gain" })]),
            stack([label("負ける"), stat(`−${d.lose}`, { step: 2, icon: "cup", tone: "loss" })], "in", "end"),
          ],
          "group",
          "between",
        ),
      ],
      "group",
    ),
  ]);
}

const fills = (["mine", "theirs", "enemy", "gain", "loss", "warn"] as const).map((t) => `.k-fill-${t} { background: var(--k-${t}); }`).join("\n");

export const PLATE: Part = {
  name: "plate",
  ja: "台（世界の上の黒・シートの中の一段）",
  rules: ["C-3", "L-5", "T-6"],
  css: `
.k-plate { padding: var(--k-pad-y-2) var(--k-pad-x-2); border-radius: var(--k-radius); clip-path: var(--k-clip); }
.k-plate-world { background: var(--k-plate); }
.k-plate-inset { background: var(--k-inset); }
`,
};

export const BAR: Part = {
  name: "bar",
  ja: "バー",
  rules: ["L-2", "L-6", "C-1"],
  css: `
.k-bar {
  position: relative;
  height: var(--k-cap);
  min-width: var(--k-bar-min);
  background: var(--k-track);
  border: var(--k-line) solid var(--k-outline);
  border-radius: var(--k-radius);
  overflow: hidden;
}
.k-bar-fill { position: absolute; inset: 0; transform-origin: left; transform: scaleX(var(--k-share)); }
${fills}
`,
};

export const PIPS: Part = {
  name: "pips",
  ja: "段（点）",
  rules: ["L-6", "C-2"],
  css: `
.k-pips { display: inline-flex; gap: var(--k-line-strong); }
.k-pip { display: block; width: var(--k-cap-1); height: var(--k-cap-1); background: var(--k-track); border: var(--k-line) solid var(--k-outline); border-radius: var(--k-radius); }
.k-pip-on { background: var(--k-highlight); }
`,
};

export const CHIP: Part = {
  name: "chip",
  ja: "印と数",
  rules: ["T-7", "T-8"],
  css: `
.k-chip { display: inline-flex; align-items: center; gap: var(--k-line-strong); }
`,
};

export const CARD: Part = {
  name: "card",
  ja: "カード（兵種・相手）",
  rules: ["S-2", "S-3", "L-5", "C-3"],
  css: `
.k-card { background: var(--k-inset); padding: var(--k-pad-y-3) var(--k-pad-x-2); border-radius: var(--k-radius); clip-path: var(--k-clip); min-width: 0; }
`,
};
