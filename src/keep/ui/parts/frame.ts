import { el, onPress, type Kid } from "../dom";
import type { SetName } from "../tokens";
import type { Part } from "../part";
import { close } from "./press";
import { heading } from "./text";
import { stack } from "./layout";

/*
 * What holds a screen. The root carries a set's tokens; a screen is the whole window, its top band
 * the title and the ×, its body inside the edge (S-4); a sheet is a panel over the world. The test
 * ground is only the sample page's: the brightest and the darkest of the game's grounds under a
 * part over the world, where every word must still read (C-4).
 */

export function uiRoot(set: SetName, kids: readonly Kid[]): HTMLElement {
  return el("div", "k-root", kids, { "data-ui": set });
}

export interface ScreenOpts {
  title: string;
  /** Under the band, over the body: tabs. */
  under?: Kid;
  onClose?: () => void;
}

export function screen(o: ScreenOpts, kids: readonly Kid[]): HTMLElement {
  return el("section", "k-screen k-on-sheet", [
    el("header", "k-screen-band", [heading(o.title, 3), close(o.onClose)]),
    o.under ?? null,
    el("div", "k-screen-body", kids),
  ]);
}

export function sheet(title: string, kids: readonly Kid[], onClose?: () => void): HTMLElement {
  return el("section", "k-sheet k-on-sheet", [
    el("header", "k-screen-band", [heading(title, 3), close(onClose)]),
    stack(kids, "group"),
  ]);
}

/** Fills a row's width with a grid of cards, as many a row as fit their least width. */
export function cards(kids: readonly Kid[]): HTMLElement {
  return el("div", "k-cards", kids);
}

/** The screens a part is looked at on, in CSS pixels. */
export const DEVICES = {
  pc: { w: 1920, h: 1080, ja: "PC 1920×1080" },
  phone: { w: 844, h: 390, ja: "スマホ 844×390" },
} as const;
export type Device = keyof typeof DEVICES;

/** A device's screen at its own size, scaled to the width it is given: the sample page's frames. */
export function device(set: SetName, d: Device, kids: readonly Kid[]): HTMLElement {
  const { w, h } = DEVICES[d];
  const inner = el("div", "k-root k-device-screen", kids, { "data-ui": set });
  const outer = el("div", "k-device", [inner]);
  outer.style.setProperty("--k-device-w", `${w}px`);
  outer.style.setProperty("--k-device-h", `${h}px`);
  outer.style.setProperty("--k-device-ratio", `${w} / ${h}`);
  new ResizeObserver(([e]) => outer.style.setProperty("--k-zoom", String(e.contentRect.width / w))).observe(outer);
  return outer;
}

/** A page that scrolls, with a set's tokens: the sample page's own. */
export function page(set: SetName, kids: readonly Kid[]): HTMLElement {
  return el("main", "k-page k-on-sheet", kids, { "data-ui": set });
}

/** The sample page's ground (C-4). */
export function testGround(kids: readonly Kid[]): HTMLElement {
  return el("div", "k-test-ground", kids);
}

/** A press anywhere on a part that is not a button (a card chosen). */
export const pressable = (e: HTMLElement, f?: () => void) => (onPress(e, f), e);

export const SCREEN: Part = {
  name: "screen",
  ja: "画面（上の帯と中身）",
  rules: ["S-4", "C-3", "P-1"],
  css: `
.k-screen { position: absolute; inset: 0; display: flex; flex-direction: column; background: var(--k-sheet); }
.k-screen-band { display: flex; align-items: center; justify-content: space-between; gap: var(--k-gap-in); padding: var(--k-edge-top) var(--k-edge-right) var(--k-gap-group) var(--k-edge-left); }
.k-screen > .k-tabs { padding: 0 var(--k-edge-right) 0 var(--k-edge-left); border-bottom: var(--k-line) solid var(--k-line-colour); }
.k-screen-body { flex: 1; min-height: 0; overflow: auto; padding: var(--k-gap-group) var(--k-edge-right) var(--k-edge-bottom) var(--k-edge-left); }
`,
};

export const SHEET: Part = {
  name: "sheet",
  ja: "世界の上のパネル",
  rules: ["S-2", "S-3", "L-5", "C-3"],
  css: `
.k-sheet { display: flex; flex-direction: column; gap: var(--k-gap-group); background: var(--k-sheet); padding: var(--k-pad-y-3) var(--k-pad-x-3); border: var(--k-frame) solid var(--k-line-colour); border-radius: var(--k-radius); clip-path: var(--k-clip); max-width: var(--k-full); }
.k-sheet > .k-screen-band { padding: 0; }
`,
};

export const CARDS: Part = {
  name: "cards",
  ja: "カードの並び",
  rules: ["S-1", "T-5"],
  css: `
.k-cards { display: grid; gap: var(--k-gap-in); grid-template-columns: repeat(auto-fill, minmax(min(var(--k-full), var(--k-card-min)), 1fr)); }
`,
};

export const DEVICE: Part = {
  name: "device",
  ja: "端末の枠（見本ページだけ）",
  rules: ["U-2"],
  css: `
.k-device { position: relative; width: var(--k-full); aspect-ratio: var(--k-device-ratio); overflow: hidden; border: var(--k-line) solid var(--k-line-colour); }
.k-device-screen { position: absolute; top: 0; left: 0; width: var(--k-device-w); height: var(--k-device-h); transform: scale(var(--k-zoom)); transform-origin: top left; }
`,
};

export const PAGE: Part = {
  name: "page",
  ja: "見本ページの地",
  rules: ["S-4", "C-3"],
  css: `
.k-page { min-height: var(--k-window); background: var(--k-sheet); padding: var(--k-edge-top) var(--k-edge-right) var(--k-edge-bottom) var(--k-edge-left); }
body:has(> .k-page) { margin: 0; }
.k-columns { display: grid; gap: var(--k-gap-group); grid-template-columns: repeat(auto-fit, minmax(0, 1fr)); }
`,
};

export function columns(kids: readonly Kid[]): HTMLElement {
  return el("div", "k-columns", kids);
}

export const TEST_GROUND: Part = {
  name: "test-ground",
  ja: "試す地面（見本ページだけ）",
  rules: ["C-4"],
  css: `
.k-test-ground { position: absolute; inset: 0; background: var(--k-ground); }
`,
};

