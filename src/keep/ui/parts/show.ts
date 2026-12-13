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
/**
 * `n` lit of `of`. `add` more stand outlined after them: what a choice would take (Clash of Clans'
 * army capacity as a troop is added), the pips past `of` not drawn and the row marked as over.
 */
export function pips(n: number, of: number, add = 0): HTMLElement {
  return el(
    "span",
    cls("k-pips", n + add > of && "k-pips-over"),
    Array.from({ length: of }, (_, i) => el("i", cls("k-pip", i < n && "k-pip-on", i >= n && i < n + add && "k-pip-next"))),
    { role: "img", "aria-label": add ? `${n} + ${add} / ${of}` : `${n} / ${of}` },
  );
}

/** A mark and a count; `off` greys it, as a kind with none left standing. */
export function chip(icon: Mark, count: string | number, tone?: Tone, off = false): HTMLElement {
  return el("span", cls("k-chip", "k-s1", off ? "k-off" : toneClass(tone)), [mark(icon), el("b", "k-d", [num(count)])]);
}

/** Stars won of three, the unlit ones quiet. */
export function stars(n: number, of = 3, step: Step = 2): HTMLElement {
  return el(
    "span",
    cls("k-stars", stepClass(step)),
    Array.from({ length: of }, (_, i) => el("span", i < n ? "k-star-on" : "k-off", [mark("star")])),
    { role: "img", "aria-label": `${n} / ${of}` },
  );
}

/** A word in a frame beside a name: AI, for a player the game runs. */
export function badge(text: string): HTMLElement {
  return el("span", "k-badge k-t k-s1", [text]);
}

/** Lines one under another, a line between them (an attack a line). */
export function list(rows: readonly HTMLElement[]): HTMLElement {
  return el("ol", "k-list", rows.map((r) => el("li", "k-list-row", [r])));
}

/** Sets a bar's share, and its colour when the meaning changed (health low, the core blocked). */
export function setBar(b: HTMLElement, share: number, tone?: Tone): void {
  const fill = b.firstElementChild as HTMLElement;
  fill.style.setProperty("--k-share", String(Math.max(0, Math.min(1, share))));
  b.setAttribute("aria-valuenow", String(share));
  if (tone) fill.className = cls("k-bar-fill", `k-fill-${tone}`);
}

export interface TroopCardData {
  kind: Mark;
  name: string;
  level: number;
  max: number;
  /** Each number the next level raises, as was → now; `now` null at the top level. */
  gauges: readonly { name: string; was: number; now: number | null }[];
  /** What the next level takes, or the time left while it trains. */
  cost?: { value: number; time: string; have?: number; short?: boolean };
  training?: { share: number; left: string };
  press?: ButtonOpts & { text: string };
}

export function troopCard(d: TroopCardData): HTMLElement {
  return el("article", "k-card k-on-inset", [
    stack(
      [
        row([el("span", "k-tone-enemy", [mark(d.kind, d.name, 3)]), stack([row([heading(d.name, 2), stat(`Lv${d.level}`, { step: 1 })], "in", "between"), pips(d.level, d.max)])], "in", "start"),
        stack(
          d.gauges.map((g) =>
            row([label(g.name), row([stat(g.was, { step: 1 }), g.now === null ? null : stat(`→ ${g.now}`, { step: 1, tone: "gain" })])], "in", "between"),
          ),
        ),
        d.training
          ? stack([bar(d.training.share, "gain"), row([label("訓練中"), stat(d.training.left, { step: 1, icon: "clock" })], "in", "between")])
          : d.cost
            ? row(
                [
                  d.cost.have === undefined
                    ? stat(d.cost.value, { step: 1, icon: "res" })
                    : row([stat(d.cost.have, { step: 1, icon: "res", tone: d.cost.short ? "loss" : undefined }), label(`/ ${num(d.cost.value)}`)]),
                  stat(d.cost.time, { step: 1, icon: "clock" }),
                ],
                "in",
                "between",
              )
            : label("最大の段"),
        d.press ? button(d.press.text, { step: 2, ...d.press }) : null,
      ],
      "group",
    ),
  ]);
}

export interface OpponentCardData {
  name: string;
  /** A player the game runs. */
  bot?: boolean;
  /** How hard the defence is, of three. */
  hard?: number;
  trophies: number;
  /** The trophies a core taken moves, and those a fight lost moves. */
  /** Absent without a server, where no trophies move. */
  win?: number;
  lose?: number;
  kinds: readonly { kind: Mark; count: number }[];
}

export function opponentCard(d: OpponentCardData): HTMLElement {
  return el("article", "k-card k-on-inset", [
    stack(
      [
        row([row([heading(d.name, 3, "theirs"), d.bot ? badge("AI") : null]), stat(d.trophies, { step: 2, icon: "cup" })], "in", "between"),
        d.hard === undefined ? null : stars(d.hard, 3, 1),
        row(d.kinds.map((k) => chip(k.kind, k.count, "enemy"))),
        d.win === undefined || d.lose === undefined
          ? null
          : row(
              [
                stack([label("核を取る"), stat(signed(d.win), { step: 2, icon: "cup", tone: "gain" })]),
                stack([label("負ける"), stat(signed(d.lose), { step: 2, icon: "cup", tone: "loss" })], "in", "end"),
              ],
              "group",
              "between",
            ),
      ],
      "group",
    ),
  ]);
}

/** "+30" or "−10", with a true minus (T-7). */
export const signed = (n: number) => (n > 0 ? `+${num(n)}` : n < 0 ? `−${num(-n)}` : "±0");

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
.k-pip-next { border-color: var(--k-highlight); }
.k-pips-over .k-pip { border-color: var(--k-c-loss); }
`,
};

export const CHIP: Part = {
  name: "chip",
  ja: "印と数",
  rules: ["T-7", "T-8", "C-1"],
  css: `
.k-chip { display: inline-flex; align-items: center; gap: var(--k-line-strong); }
.k-off, .k-off .k-d { color: var(--k-quiet); }
`,
};

export const STARS: Part = {
  name: "stars",
  ja: "星（三つのうちいくつ）",
  rules: ["T-8", "C-2"],
  css: `
.k-stars { display: inline-flex; gap: var(--k-line-strong); }
.k-star-on { color: var(--k-highlight); }
`,
};

export const BADGE: Part = {
  name: "badge",
  ja: "名前の横の枠つきの語（AI）",
  rules: ["L-1", "L-2", "T-4"],
  css: `
.k-badge { display: inline-flex; align-items: center; padding: var(--k-pad-y-1); border: var(--k-line) solid currentColor; border-radius: var(--k-radius); }
`,
};

export const LIST: Part = {
  name: "list",
  ja: "一行ずつの並び（記録）",
  rules: ["L-1", "L-2", "S-1"],
  css: `
.k-list { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; }
.k-list-row { padding: var(--k-gap-in) 0; border-top: var(--k-line) solid var(--k-line-colour); }
.k-list-row:first-child { border-top: 0; }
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
