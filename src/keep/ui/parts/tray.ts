import { el } from "../dom";
import { mark, type Mark } from "../icons";
import { chip } from "./show";
import { cls, type Part } from "../part";
import type { Kid } from "../dom";

/*
 * The layout editor (P-7, after Clash of Clans' Layout Editor): the plan fills the screen, and what
 * can be put on it waits in the item slots along the bottom. A slot is dragged onto the plan and let
 * go where it should stand; what stands on the plan is dragged to move it; the bar's right end holds
 * the editor's own tools (Clash of Clans' 消去モード, which sends what is pressed back to the slots).
 * A slot pressed without a drag is held, and a press on the plan then puts it there: the same thing
 * for a mouse or a hand that does not drag.
 */

export interface TrayItem {
  mark: Mark;
  name: string;
  /** The room it takes (the barracks' slots), at the slot's top right. */
  cost: number;
  /** Cannot be put anywhere now (no room left). */
  out?: boolean;
}
export interface TrayHands {
  /** A slot pressed and let go without a drag, or chosen from the keys (`keys`: the plan is then next). */
  tap(i: number, keys?: boolean): void;
  /** A slot being dragged, the pointer at (x, y) on the page (client pixels). */
  drag(i: number, x: number, y: number): void;
  /** A slot let go at (x, y) on the page. */
  drop(i: number, x: number, y: number): void;
}
export interface Tray {
  el: HTMLElement;
  /** The slots and the one held (pressed, waiting for a press on the plan). */
  set(items: readonly TrayItem[], held: number | null): void;
  /** What is carried across the screen by a drag from the plan (its mark at the pointer), or nothing. */
  carry(m: Mark | null, x?: number, y?: number): void;
}

/** A drag starts once the pointer has moved this far (CSS pixels): a finger's wobble is still a press. */
const SLOP = 6;

/** The item slots along the bottom of the editor; `id` names them for the page's scripts (slot-0, …). */
export function tray(hands: TrayHands, id = "slot"): Tray {
  const box = el("div", "k-tray", [], { role: "toolbar" });
  // What a drag carries, under the finger: on the page itself, so no sheet's clip cuts it.
  const ghost = el("div", "k-tray-ghost", [], { hidden: "", "aria-hidden": "true" });
  document.body.append(ghost);
  let built = "";
  let ghostMark: Mark | null = null;
  const carry = (m: Mark | null, x = 0, y = 0) => {
    ghost.hidden = !m;
    if (!m) return void (ghostMark = null);
    if (m !== ghostMark) ghost.replaceChildren(mark(m)), (ghostMark = m);
    // Outside the screen, it takes the screen's set of tokens (its sizes and colours) with it.
    const set = box.closest("[data-ui]")?.getAttribute("data-ui");
    if (set) ghost.setAttribute("data-ui", set);
    ghost.style.setProperty("--k-at-x", `${Math.round(x)}px`);
    ghost.style.setProperty("--k-at-y", `${Math.round(y)}px`);
  };
  const slot = (it: TrayItem, i: number) => {
    const b = el("button", cls("k-button", "k-button-plain", "k-tray-item"), [mark(it.mark, undefined, 3), el("span", "k-t k-s1", [it.name]), chip("troop", it.cost)], {
      type: "button",
      "aria-label": `${it.name} 枠${it.cost}`,
      id: `${id}-${i}`,
    });
    if (it.out) b.disabled = true;
    let from: { x: number; y: number } | null = null;
    let dragging = false;
    b.addEventListener("pointerdown", (e) => {
      if (b.disabled) return;
      from = { x: e.clientX, y: e.clientY };
      dragging = false;
      b.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    b.addEventListener("pointermove", (e) => {
      if (!from) return;
      const dx = e.clientX - from.x;
      const dy = e.clientY - from.y;
      if (!dragging && Math.hypot(dx, dy) < SLOP) return;
      // A finger swiping along a bar that runs past the screen moves the bar (the browser pans it
      // and cancels this press); only a pull up lifts the soldier out, as in Clash of Clans.
      if (!dragging && e.pointerType !== "mouse" && box.hasAttribute("data-scroll") && Math.abs(dx) > Math.abs(dy)) return;
      dragging = true;
      carry(it.mark, e.clientX, e.clientY);
      hands.drag(i, e.clientX, e.clientY);
    });
    b.addEventListener("pointerup", (e) => {
      if (!from) return;
      from = null;
      carry(null);
      if (dragging) hands.drop(i, e.clientX, e.clientY);
      else hands.tap(i);
    });
    // Enter or Space on a focused slot: a click with no pointer behind it (detail 0) holds it, as a
    // press does. A pointer's own click is left to pointerup, which already told a press from a drag.
    b.addEventListener("click", (e) => {
      if (e.detail === 0 && !b.disabled) hands.tap(i, true);
    });
    b.addEventListener("pointercancel", () => {
      if (!from) return;
      from = null;
      carry(null);
      if (dragging) hands.drop(i, -1, -1);
    });
    return b;
  };
  // A bar with more slots than the screen holds runs sideways: its slots then let a finger pan it.
  const fit = () => {
    const port = box.parentElement;
    box.toggleAttribute("data-scroll", !!port && port.scrollWidth > port.clientWidth + 1);
  };
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(fit).observe(box);
  return {
    el: box,
    set(items, held) {
      // The slots are kept while what they show is the same, so a screen redrawn on a timer does
      // not take a slot away under a drag.
      const key = JSON.stringify(items);
      if (key !== built) {
        built = key;
        box.replaceChildren(...items.map(slot));
      }
      [...box.children].forEach((b, i) => b.setAttribute("aria-pressed", String(i === held)));
      fit();
    },
    carry,
  };
}

/** The editor's screen: the plan over the bar, the bar's item slots on the left and its tools on the right. */
export function editor(plan: Kid, slots: Kid, tools: readonly Kid[]): HTMLElement {
  return el("div", "k-editor", [el("div", "k-editor-plan", [plan]), el("div", "k-editor-bar", [el("div", "k-editor-slots", [slots]), el("div", "k-editor-tools", tools)])]);
}

export const TRAY: Part = {
  name: "tray",
  ja: "配置の編集：地図と下の置ける物の列",
  rules: ["P-7", "P-4", "L-5", "C-3", "S-3", "T-2"],
  css: `
.k-editor { display: flex; flex-direction: column; gap: var(--k-gap-group); height: var(--k-full); min-height: 0; }
.k-editor-plan { flex: 1; min-height: 0; display: flex; }
.k-editor-plan canvas { touch-action: none; }
.k-editor-bar { flex: none; display: flex; align-items: flex-end; gap: var(--k-gap-group); }
.k-editor-slots { flex: 1; min-width: 0; overflow-x: auto; }
.k-editor-tools { flex: none; display: flex; align-items: flex-end; gap: var(--k-gap-in); }
.k-tray { display: grid; grid-auto-flow: column; grid-auto-columns: var(--k-slot-fit); gap: var(--k-gap-in); }
.k-tray .k-tray-item,
.k-tray .k-tray-item:active:not(:disabled),
.k-tray .k-tray-item:disabled { position: relative; width: auto; height: auto; aspect-ratio: var(--k-square); padding: 0; flex-direction: column; gap: 0; }
.k-tray .k-tray-item { touch-action: none; }
.k-tray[data-scroll] .k-tray-item { touch-action: pan-x; }
.k-tray .k-tray-item:active:not(:disabled) { box-shadow: none; }
.k-tray-ghost { position: fixed; left: var(--k-at-x, 0); top: var(--k-at-y, 0); transform: translate(var(--k-half-back), var(--k-half-back)); width: var(--k-touch); height: var(--k-touch); display: flex; align-items: center; justify-content: center; background: var(--k-highlight); color: var(--k-outline); border-radius: var(--k-radius); clip-path: var(--k-clip); pointer-events: none; z-index: 10; }
.k-tray-ghost[hidden] { display: none; }
@media (orientation: portrait) {
  .k-editor-bar { flex-direction: column; align-items: stretch; }
  .k-editor-tools { justify-content: space-between; }
  .k-tray { grid-auto-columns: var(--k-share); }
}
`,
};
