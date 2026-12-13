import { el, onPress } from "../dom";
import { mark, type Mark } from "../icons";
import { cls, num, type Part } from "../part";

/*
 * The ring of choices that opens on a post of a plan (P-7, after Kingdom Rush's build spots): the
 * post is pressed on the plan, and what may stand there opens round it, each a press of P-4's size
 * with its mark, its name and the room it takes. Choosing the post and choosing what stands on it
 * happen in one place, so the two steps read from the screen. Remove, when the post has someone, is
 * the slot at the bottom, in the danger colour. The ring stays inside the plan.
 */

export interface RingChoice {
  mark: Mark;
  name: string;
  /** The room it takes (the barracks' slots). */
  cost: number;
  /** Cannot stand here: no room, or not on this post. */
  out?: boolean;
  /** What stands on the post now. */
  chosen?: boolean;
  onPress: () => void;
}
export interface RingOpts {
  choices: readonly RingChoice[];
  /** 外す, when the post has someone. */
  remove?: { name: string; onPress: () => void } | null;
  /** The element's id prefix, for the page's scripts (ring-0, ring-1, …, ring-remove). */
  id?: string;
}
export interface Ring {
  el: HTMLElement;
  /** Opens the ring on a point of the picture's canvas (CSS pixels), or closes it with null. */
  show(at: { x: number; y: number } | null, o?: RingOpts): void;
}

/** Seven slots round the circle; the bottom one is remove's, the choices go on from its left, clockwise. */
const SLOTS = 7;
const slot = (j: number) => {
  const a = Math.PI / 2 + (j * Math.PI * 2) / SLOTS;
  return { cos: Math.cos(a).toFixed(4), sin: Math.sin(a).toFixed(4) };
};

function item(kids: readonly (Node | null)[], j: number, o: { danger?: boolean; out?: boolean; chosen?: boolean; label: string; id?: string; onPress: () => void }) {
  const b = el("button", cls("k-button", o.danger ? "k-button-danger" : "k-button-plain", "k-ring-item"), kids, { type: "button", "aria-label": o.label });
  const s = slot(j);
  b.style.setProperty("--k-ring-cos", s.cos);
  b.style.setProperty("--k-ring-sin", s.sin);
  if (o.out) b.disabled = true;
  if (o.chosen !== undefined) b.setAttribute("aria-pressed", String(o.chosen));
  if (o.id) b.id = o.id;
  onPress(b, (ev) => {
    ev.stopPropagation();
    o.onPress();
  });
  return b;
}

/** A ring on a picture (the plan): it stands in the picture's place, over its canvas. */
export function ring(pic: { el: HTMLElement; canvas: HTMLCanvasElement }): Ring {
  const r = el("div", "k-ring", [], { hidden: "", role: "menu" });
  pic.el.append(r);
  // The buttons are kept while what they show is the same, so a screen redrawn on a timer does not
  // take a button away under a press or a focus; a press calls the latest choices' handlers.
  let cur: RingOpts | null = null;
  let built = "";
  return {
    el: r,
    show(at, o) {
      r.hidden = !at || !o;
      cur = at && o ? o : null;
      if (!at || !o) {
        built = "";
        return r.replaceChildren();
      }
      const id = o.id ?? "ring";
      const key = JSON.stringify([id, o.choices.map((c) => [c.mark, c.name, c.cost, !!c.out, !!c.chosen]), o.remove?.name ?? null]);
      if (key !== built) {
        built = key;
        const items = [
          ...o.choices.map((c, i) =>
            item(
              [mark(c.mark), el("span", "k-d k-s1", [c.name]), el("span", "k-ring-cost k-d k-s1", [num(c.cost)])],
              i + 1,
              { out: c.out, chosen: c.chosen ?? false, label: `${c.name} 枠${c.cost}`, id: `${id}-${i}`, onPress: () => cur?.choices[i]?.onPress() },
            ),
          ),
        ];
        if (o.remove) items.push(item([el("span", "k-d k-s1", [o.remove.name])], 0, { danger: true, label: o.remove.name, id: `${id}-remove`, onPress: () => cur?.remove?.onPress() }));
        r.replaceChildren(...items);
      }
      // The canvas stands in the middle of its place; the ring's middle is kept a ring's reach inside it.
      const reach = r.offsetWidth / 2;
      const w = pic.el.clientWidth, h = pic.el.clientHeight;
      const x = Math.max(reach, Math.min(w - reach, pic.canvas.offsetLeft + at.x));
      const y = Math.max(reach, Math.min(h - reach, pic.canvas.offsetTop + at.y));
      r.style.setProperty("--k-ring-x", `${Math.round(x)}px`);
      r.style.setProperty("--k-ring-y", `${Math.round(y)}px`);
    },
  };
}

const AT = "translate(var(--k-half-back), var(--k-half-back)) translate(calc(var(--k-ring) * var(--k-ring-cos)), calc(var(--k-ring) * var(--k-ring-sin)))";

export const RING: Part = {
  name: "ring",
  ja: "置き場の上に開く選択肢の輪",
  rules: ["P-7", "P-4", "L-5", "C-3", "T-2"],
  css: `
.k-ring { position: absolute; left: var(--k-ring-x, 0); top: var(--k-ring-y, 0); width: var(--k-ring-size); height: var(--k-ring-size); transform: translate(var(--k-half-back), var(--k-half-back)); pointer-events: none; }
.k-ring[hidden] { display: none; }
.k-ring .k-ring-item,
.k-ring .k-ring-item:active:not(:disabled),
.k-ring .k-ring-item:disabled { position: absolute; left: var(--k-ring-out); top: var(--k-ring-out); width: var(--k-touch); height: var(--k-touch); padding: 0; flex-direction: column; gap: 0; pointer-events: auto; transform: ${AT}; }
.k-ring .k-ring-item:active:not(:disabled) { box-shadow: none; }
.k-ring-cost { position: absolute; top: 0; right: var(--k-gap-in); }
`,
};
