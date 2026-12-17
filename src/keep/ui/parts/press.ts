import { el, onPress } from "../dom";
import { mark, type Mark } from "../icons";
import { cls, num, stepClass, type Part, type Step } from "../part";

/*
 * What is pressed. A button is the display face on a fill with the set's corner and thickness
 * (L-4, L-5); the act's colour is C-2's; the key that presses it on a keyboard stands at its end.
 */

export type ButtonKind = "act" | "plain" | "danger";

export interface ButtonOpts {
  kind?: ButtonKind;
  step?: Step;
  icon?: Mark;
  /** The keyboard's key, shown at the button's end. */
  key?: string;
  disabled?: boolean;
  /** A number on the button, after the word: a cost. */
  cost?: { icon: Mark; value: string | number };
  /** One of a row of choices, this one chosen (a kind put on a post). */
  chosen?: boolean;
  onPress?: (ev: MouseEvent) => void;
  /** The element's id, for the page's scripts that press it (scripts/keep-shots*.mjs). */
  id?: string;
}

export function key(k: string): HTMLElement {
  return el("kbd", "k-key k-t k-s1", [k]);
}

export function button(text: string, o: ButtonOpts = {}): HTMLButtonElement {
  const b = el(
    "button",
    cls("k-button", `k-button-${o.kind ?? "plain"}`, stepClass(o.step ?? 2)),
    [
      o.icon ? mark(o.icon) : null,
      el("span", "k-d", [text]),
      o.cost ? el("span", "k-cost", [mark(o.cost.icon), el("span", "k-d", [num(o.cost.value)])]) : null,
      o.key ? key(o.key) : null,
    ],
    { type: "button" },
  );
  if (o.disabled) b.disabled = true;
  if (o.id) b.id = o.id;
  if (o.chosen !== undefined) b.setAttribute("aria-pressed", String(o.chosen));
  onPress(b, o.onPress);
  return b;
}

/*
 * A game controller's way round a screen (P-9): the arrows (a pad's d-pad) move the focus to the
 * nearest thing that way, Enter or Space (its A) presses it, and the screen's Esc (its B) goes back.
 * No other key is given a job. After the web's spatial navigation (the CSS Spatial Navigation draft,
 * Chrome's guide): edges, not centres, decide what lies that way; a candidate overlapping the focus
 * across the move wins by the smallest gap, else gap + 2 × the offset across. A thing that moves
 * among its own parts on the arrows (the plan's posts) takes them first and leaves the rest to this.
 */
const FOCUSABLE = 'button:not(:disabled), [tabindex="0"]';
const shown = (e: Element) => (e as HTMLElement).checkVisibility?.() ?? (e as HTMLElement).offsetParent !== null;
/** The nearest of `list` from `from` toward (dx, dy), by their boxes on the page; null with none that way. */
export function nearestThatWay(from: DOMRect, list: readonly { box: DOMRect }[], dx: number, dy: number): number | null {
  let best: number | null = null, bd = Infinity;
  list.forEach(({ box }, i) => {
    const gap = dx > 0 ? box.left - from.right : dx < 0 ? from.left - box.right : dy > 0 ? box.top - from.bottom : from.top - box.bottom;
    // Ahead by the edges (a hair's overlap allowed for controls side by side) and by the middles,
    // so two points level with each other (the plan's posts, boxes of no size) are not each other's next.
    const ahead = dx ? (box.left + box.width / 2 - (from.left + from.width / 2)) * dx : (box.top + box.height / 2 - (from.top + from.height / 2)) * dy;
    if (gap < -1 || ahead <= 0) return;
    const across = dx ? Math.abs(box.top + box.height / 2 - (from.top + from.height / 2)) : Math.abs(box.left + box.width / 2 - (from.left + from.width / 2));
    const overlap = dx ? box.top < from.bottom && box.bottom > from.top : box.left < from.right && box.right > from.left;
    const d = (overlap ? 0 : 1e6) + Math.max(0, gap) + (overlap ? across / 1e3 : 2 * across);
    if (d < bd) [best, bd] = [i, d];
  });
  return best;
}
const WAYS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
/** Moves the focus round `root` on the arrows while `root` is shown (one call a screen). */
export function directional(root: HTMLElement): void {
  document.addEventListener("keydown", (e) => {
    const way = WAYS[e.code];
    if (!way || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !shown(root)) return;
    const all = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(shown);
    if (!all.length) return;
    const now = document.activeElement as HTMLElement | null;
    e.preventDefault();
    // Nothing chosen yet: the first press shows where the focus is, as a pad's menu always has one.
    if (!now || !all.includes(now)) return void all[0].focus();
    const others = all.filter((x) => x !== now).map((x) => ({ x, box: x.getBoundingClientRect() }));
    const i = nearestThatWay(now.getBoundingClientRect(), others, way[0], way[1]);
    if (i === null) return;
    others[i].x.focus();
    others[i].x.scrollIntoView({ block: "nearest", inline: "nearest" });
  });
}

/** The ×, at a sheet's top right. */
export function close(onClose?: (ev: MouseEvent) => void): HTMLButtonElement {
  const b = el("button", "k-close k-button k-button-plain k-s2", [mark("close", "閉じる")], { type: "button" });
  onPress(b, onClose);
  return b;
}

/** A row of tabs, one chosen. */
export function tabs(items: readonly string[], chosen: number, onPick?: (i: number) => void): HTMLElement {
  return el(
    "div",
    "k-tabs",
    items.map((t, i) => {
      const b = el("button", cls("k-tab", "k-s2", i === chosen && "k-tab-on"), [el("span", "k-d", [t])], { type: "button", role: "tab" });
      b.setAttribute("aria-selected", String(i === chosen));
      onPress(b, onPick && (() => onPick(i)));
      return b;
    }),
    { role: "tablist" },
  );
}

export const BUTTON: Part = {
  name: "button",
  ja: "ボタン（主・ふつう・危ない・押せない）",
  rules: ["T-1", "L-2", "L-4", "L-5", "S-2", "C-2", "C-3", "C-4"],
  css: `
.k-button {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--k-gap-in);
  padding: var(--k-pad-y) var(--k-pad-x);
  border: var(--k-frame) solid var(--k-line-colour);
  border-radius: var(--k-radius);
  clip-path: var(--k-clip);
  cursor: pointer;
  font: inherit;
  --k-ink: var(--k-sheet-text);
  color: var(--k-ink);
}
.k-button-act { background: var(--k-act); --k-ink: var(--k-act-ink); box-shadow: 0 var(--k-depth) 0 var(--k-act-depth); }
.k-button-plain { background: var(--k-press); box-shadow: 0 var(--k-depth) 0 var(--k-press-depth); }
.k-button-danger { background: var(--k-danger); --k-ink: var(--k-danger-ink); box-shadow: 0 var(--k-depth) 0 var(--k-danger-depth); }
.k-button:active:not(:disabled) { transform: translateY(var(--k-depth)); box-shadow: none; }
.k-button:disabled { background: var(--k-press); --k-ink: var(--k-quiet); box-shadow: none; transform: translateY(var(--k-depth)); cursor: default; }
.k-button[aria-pressed="true"] { background: var(--k-highlight); --k-ink: var(--k-outline); box-shadow: 0 var(--k-depth) 0 var(--k-act-depth); }
.k-button:focus-visible { outline: var(--k-line-strong) solid var(--k-highlight); outline-offset: var(--k-line); }
.k-cost { display: inline-flex; align-items: center; gap: var(--k-gap-in); }
`,
};

export const KEY: Part = {
  name: "key",
  ja: "キーの印",
  rules: ["L-2", "T-7"],
  css: `
.k-key {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: var(--k-icon-1);
  padding: var(--k-pad-y-1);
  border: var(--k-line) solid currentColor;
  border-radius: var(--k-radius);
  color: inherit;
  -webkit-text-stroke: 0;
  text-shadow: none;
}
[data-k-touch] .k-key { display: none; }
`,
};

export const CLOSE: Part = {
  name: "close",
  ja: "閉じる（×）",
  rules: ["L-5", "S-2"],
  css: `
.k-close { padding: var(--k-pad-y); }
`,
};

export const TABS: Part = {
  name: "tabs",
  ja: "タブ",
  rules: ["L-2", "L-3", "C-3"],
  css: `
.k-tabs { display: flex; gap: var(--k-gap-in); }
.k-tab {
  appearance: none;
  font: inherit;
  cursor: pointer;
  padding: var(--k-pad-y) var(--k-pad-x);
  background: var(--k-tab-off);
  border: 0;
  border-bottom: var(--k-line-strong) solid transparent;
  border-radius: var(--k-radius) var(--k-radius) 0 0;
  --k-ink: var(--k-quiet);
  -webkit-text-stroke: 0;
}
.k-tab .k-d { -webkit-text-stroke: 0; text-shadow: none; }
.k-tab-on { background: var(--k-inset); --k-ink: var(--k-sheet-text); border-bottom-color: var(--k-highlight); }
.k-tab-on .k-d { -webkit-text-stroke: var(--k-stroke) var(--k-outline); text-shadow: 0 var(--k-drop) 0 var(--k-outline); }
`,
};
