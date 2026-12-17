import { el, type Kid } from "../dom";
import { mark } from "../icons";
import { cls, type Part } from "../part";
import type { SetName } from "../tokens";

/*
 * What the game's screens need that a sample page does not: a part that redraws when its value
 * changes, a thing pinned to a point of the world (P-3), the mark of where a hit came from and the
 * edge of low health (P-5), the layer the whole game's screens stand on, a canvas the screen draws
 * on (the map, the plan), and the touch controls (P-4). A screen still writes no element and no
 * style of its own: it hands these parts its values.
 */

/** A part redrawn from a value, only when the value changed. The screen gives the parts to draw. */
export interface Live<T> {
  el: HTMLElement;
  set(v: T): void;
}
export function live<T>(build: (v: T) => Kid | readonly Kid[]): Live<T> {
  const e = el("span", "k-live");
  let last: string | undefined;
  return {
    el: e,
    set(v) {
      const k = JSON.stringify(v) ?? "";
      if (k === last) return;
      last = k;
      const r = build(v);
      const kids = (Array.isArray(r) ? r : [r]) as Kid[];
      e.replaceChildren(...kids.filter((x): x is Node | string | number => x !== null && x !== undefined && x !== false).map((x) => (typeof x === "number" ? String(x) : x)));
    },
  };
}

/** Shows or hides a part (a sheet, a screen, a group of the HUD). */
export function shown(e: HTMLElement, on: boolean): void {
  e.hidden = !on;
}

/** A thing at a point of the world: centred on it, hidden when the point is off the screen (P-3). */
export function pin(kids: readonly Kid[]): HTMLElement {
  return el("div", "k-pin", kids, { hidden: "" });
}
/** Puts a pin at a point of the screen, in CSS pixels, faded by `fade` (1 whole, 0 gone); null hides it. */
export function placePin(p: HTMLElement, at: { x: number; y: number } | null, fade = 1): void {
  p.hidden = !at || fade <= 0;
  if (!at) return;
  p.style.setProperty("--k-pin-x", `${Math.round(at.x)}px`);
  p.style.setProperty("--k-pin-y", `${Math.round(at.y)}px`);
  p.style.setProperty("--k-fade", String(Math.max(0, Math.min(1, fade))));
}

/** The mark of where a hit came from, turning round the screen's middle (P-5). */
export function hurtArc(): HTMLElement {
  const e = el("div", "k-hurt", [el("span", "k-hurt-mark k-s3", [mark("from")])], { "aria-hidden": "true" });
  setHurt(e, 0, 0);
  return e;
}
/** `angle` in radians, 0 ahead, turning clockwise; `strength` 0 to 1. */
export function setHurt(e: HTMLElement, angle: number, strength: number): void {
  e.style.setProperty("--k-turn", `${angle.toFixed(3)}rad`);
  e.style.setProperty("--k-fade", String(Math.max(0, Math.min(1, strength))));
}

/** The screen's edge in the loss colour while health is low (P-5); shown with state(e, "low"). */
export function edge(): HTMLElement {
  return el("div", "k-edge", [], { "aria-hidden": "true" });
}

/** The layer every game screen stands on, over the 3D world: only what is pressed takes the pointer. */
export function overlay(set: SetName, kids: readonly Kid[]): HTMLElement {
  return el("div", "k-root k-overlay", kids, { "data-ui": set });
}

/**
 * A canvas in the middle of its place, for a screen that draws (the map, the plan): the screen sizes it to the place.
 * `keys`: the picture is worked from the keyboard too (the defence plan), so Tab reaches it and its focus shows.
 */
export function picture(name: string, keys = false): { el: HTMLElement; canvas: HTMLCanvasElement } {
  const canvas = el("canvas", "k-picture-canvas", [], keys ? { "aria-label": name, tabindex: "0" } : { "aria-label": name });
  return { el: el("div", "k-picture", [canvas]), canvas };
}

/** A screen's body in two: the main part growing, the side a card's width (scout, defence). */
export function split(main: readonly Kid[], side: readonly Kid[]): HTMLElement {
  return el("div", "k-split", [el("div", "k-split-main", main), el("div", "k-split-side", side)]);
}

export interface TouchPadOpts {
  /** Shown in the camp only: the use button. */
  use: string;
}
const tb = (id: string, act: string, text: string, kind = "") =>
  el("button", cls("k-touch-button", kind), [el("span", "k-d k-s1", [text])], { type: "button", id, "data-act": act, "aria-label": text });

/** Ringfall's touch controls (src/ringfall/touch.ts reads these ids), laid out by P-4. */
export function touchPad(o: TouchPadOpts = { use: "使う" }): HTMLElement {
  return el(
    "div",
    "k-touch",
    [
      el("div", "k-touch-zone k-touch-move", [], { id: "t-zone-move" }),
      el("div", "k-touch-zone k-touch-look", [], { id: "t-zone-look" }),
      el("div", "k-stick", [el("i", "k-stick-ring"), el("i", "k-stick-knob", [], { id: "t-stick-knob" })], { id: "t-stick-base" }),
      tb("t-fire", "fire", "撃つ", "k-touch-main k-touch-raid"),
      tb("t-jump", "Space", "跳ぶ", "k-touch-raid"),
      tb("t-crouch", "crouch", "伏せる", "k-touch-raid"),
      tb("t-ads", "ads", "覗く", "k-touch-raid"),
      tb("t-reload", "KeyR", "装填", "k-touch-raid"),
      tb("t-map", "map", "地図", "k-touch-raid"),
      tb("t-pause", "Escape", "止める", "k-touch-raid"),
      tb("t-use", "KeyE", o.use, "k-touch-main k-touch-camp"),
    ],
    { id: "touch", hidden: "" },
  );
}
/** A touch button held down (覗く stays down while aiming). */
export function setDown(b: HTMLElement, on: boolean): void {
  b.classList.toggle("down", on);
}

export const LIVE: Part = {
  name: "live",
  ja: "値で描き直す部品",
  rules: ["P-2"],
  css: `
.k-live { display: contents; }
[hidden] { display: none !important; }
`,
};

export const PIN: Part = {
  name: "pin",
  ja: "世界の一点に付くもの",
  rules: ["P-3"],
  css: `
.k-pin { position: absolute; left: var(--k-pin-x, 0); top: var(--k-pin-y, 0); width: 0; height: 0; display: flex; align-items: center; justify-content: center; opacity: var(--k-fade); pointer-events: none; }
.k-pin[hidden] { display: none; }
`,
};

export const HURT: Part = {
  name: "hurt",
  ja: "撃たれた向き",
  rules: ["P-5", "C-1"],
  css: `
.k-hurt { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: none; opacity: var(--k-fade); }
.k-hurt-mark { color: var(--k-loss); transform: rotate(var(--k-turn)) translateY(var(--k-hurt-reach)); }
`,
};

export const EDGE: Part = {
  name: "edge",
  ja: "体力が少ないときの縁",
  rules: ["P-5", "L-2"],
  css: `
.k-edge { position: absolute; inset: 0; pointer-events: none; visibility: hidden; box-shadow: inset 0 0 0 var(--k-hurt-edge) var(--k-loss); }
.k-edge[data-k-low] { visibility: visible; }
`,
};

export const OVERLAY: Part = {
  name: "overlay",
  ja: "ゲームの画面を載せる層",
  rules: ["P-1", "U-1"],
  css: `
.k-overlay { position: fixed; inset: 0; pointer-events: none; }
.k-overlay button, .k-overlay .k-sheet, .k-overlay .k-screen, .k-overlay .k-touch, .k-overlay canvas { pointer-events: auto; }
`,
};

export const PICTURE: Part = {
  name: "picture",
  ja: "画面が描く絵（地図・配置図）",
  rules: ["S-3"],
  css: `
.k-picture { position: relative; flex: 1; display: flex; align-items: center; justify-content: center; min-width: 0; min-height: 0; background: var(--k-inset); border-radius: var(--k-radius); clip-path: var(--k-clip); overflow: hidden; }
.k-picture-canvas { display: block; flex: none; }
.k-picture-canvas:focus { outline: none; }
.k-picture-canvas:focus-visible { outline: var(--k-line-strong) solid var(--k-highlight); outline-offset: calc(-1 * var(--k-line-strong)); }
`,
};

export const SPLIT: Part = {
  name: "split",
  ja: "画面を絵と横の欄に分ける",
  rules: ["S-3", "T-5", "P-6", "P-8"],
  css: `
.k-split { display: flex; gap: var(--k-gap-group); height: var(--k-full); min-height: 0; }
.k-split-main { flex: 1; min-width: 0; min-height: 0; display: flex; }
.k-split-side { flex: none; width: min(var(--k-card-min), var(--k-side-max)); display: flex; flex-direction: column; gap: var(--k-gap-group); overflow: auto; }
.k-split-side > :last-child { position: sticky; bottom: 0; background: var(--k-sheet); }
@media (orientation: portrait) {
  .k-split { flex-direction: column; }
  .k-split-side { width: auto; max-height: var(--k-side-max); }
}
`,
};

export const TOUCH: Part = {
  name: "touch",
  ja: "スマホの操作",
  rules: ["P-4", "L-2", "L-5", "C-2"],
  css: `
.k-touch { position: absolute; inset: 0; touch-action: none; }
.k-touch[hidden] { display: none; }
.k-touch-zone { position: absolute; top: 0; bottom: 0; touch-action: none; }
.k-touch-move { left: 0; width: var(--k-zone-move); }
.k-touch-look { right: 0; width: var(--k-zone-look); }
.k-stick { display: none; position: absolute; width: 0; height: 0; pointer-events: none; }
.k-stick-ring { position: absolute; left: var(--k-stick-off); top: var(--k-stick-off); width: var(--k-stick); height: var(--k-stick); border: var(--k-line-strong) solid var(--k-world-text); background: var(--k-plate); border-radius: var(--k-radius); }
.k-stick-knob { position: absolute; left: 0; top: 0; width: var(--k-touch); height: var(--k-touch); background: var(--k-world-text); border-radius: var(--k-radius); transform: translate(var(--k-half-back), var(--k-half-back)); }
.k-touch-button {
  appearance: none;
  position: absolute;
  display: flex;
  align-items: center;
  justify-content: center;
  width: var(--k-touch);
  height: var(--k-touch);
  padding: 0;
  font: inherit;
  color: var(--k-world-text);
  background: var(--k-plate);
  border: var(--k-line-strong) solid var(--k-world-text);
  border-radius: var(--k-radius);
  clip-path: var(--k-clip);
  touch-action: none;
}
.k-touch-button.down { background: var(--k-world-text); color: var(--k-outline); }
.k-touch-main { width: var(--k-touch-main); height: var(--k-touch-main); background: var(--k-act); color: var(--k-act-ink); border-color: var(--k-act-depth); }
#t-jump { right: var(--k-edge-right); bottom: var(--k-edge-bottom); }
#t-fire { right: var(--k-edge-right); bottom: calc(var(--k-edge-bottom) + var(--k-touch) + var(--k-gap-group)); }
#t-crouch { right: calc(var(--k-edge-right) + var(--k-touch-main) + var(--k-gap-group)); bottom: var(--k-edge-bottom); }
#t-ads { right: calc(var(--k-edge-right) + var(--k-touch-main) + var(--k-gap-group)); bottom: calc(var(--k-edge-bottom) + var(--k-touch) + var(--k-gap-group)); }
#t-reload { right: calc(var(--k-edge-right) + var(--k-touch-main) + var(--k-gap-group)); bottom: calc(var(--k-edge-bottom) + var(--k-touch) + var(--k-touch) + var(--k-gap-group) + var(--k-gap-group)); }
#t-pause { right: var(--k-edge-right); top: var(--k-edge-top); }
#t-map { right: calc(var(--k-edge-right) + var(--k-touch) + var(--k-gap-in)); top: var(--k-edge-top); }
#t-use { right: var(--k-edge-right); bottom: calc(var(--k-edge-bottom) + var(--k-touch-main) + var(--k-gap-group)); }
.k-touch-camp, [data-k-camp] .k-touch-raid { display: none; }
[data-k-touch] .k-at-bottom { bottom: calc(var(--k-edge-bottom) + var(--k-touch-main) + var(--k-gap-group)); }
[data-k-touch]:not([data-k-camp]) .k-at-bottom-right { right: calc(var(--k-edge-right) + var(--k-touch-clear)); }
[data-k-camp] .k-touch-camp { display: flex; }
`,
};
