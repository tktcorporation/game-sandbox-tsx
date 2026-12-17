import { el, type Kid } from "../dom";
import type { Part } from "../part";

/*
 * Where things stand. Over the world, a thing stands at one of nine anchors inside the screen's
 * edge (P-1, S-4); inside a sheet, things stand in stacks and rows with the gap inside a group or
 * between groups (S-1, S-3), and nowhere else.
 */

export type Place = "top-left" | "top" | "top-right" | "left" | "centre" | "right" | "bottom-left" | "bottom" | "bottom-right";
export type Gap = "in" | "group";

export function anchor(place: Place, kids: readonly Kid[]): HTMLElement {
  return el("div", `k-anchor k-at-${place}`, kids);
}

export function stack(kids: readonly Kid[], gap: Gap = "in", align: "start" | "centre" | "end" | "stretch" = "stretch"): HTMLElement {
  return el("div", `k-stack k-gap-${gap} k-align-${align}`, kids);
}

export function row(kids: readonly Kid[], gap: Gap = "in", spread: "start" | "end" | "between" | "centre" = "start"): HTMLElement {
  return el("div", `k-row k-gap-${gap} k-spread-${spread}`, kids);
}

/** Fills what is left of a row or a stack. */
export function grow(kids: readonly Kid[]): HTMLElement {
  return el("div", "k-grow", kids);
}

export const ANCHOR: Part = {
  name: "anchor",
  ja: "世界の上の9か所",
  rules: ["P-1", "S-4"],
  css: `
.k-anchor { position: absolute; display: flex; flex-direction: column; gap: var(--k-gap-in); }
.k-at-top-left { top: var(--k-edge-top); left: var(--k-edge-left); align-items: flex-start; }
.k-at-top { top: var(--k-edge-top); left: 0; right: 0; align-items: center; }
.k-at-top-right { top: var(--k-edge-top); right: var(--k-edge-right); align-items: flex-end; }
.k-at-left { top: 0; bottom: 0; left: var(--k-edge-left); justify-content: center; align-items: flex-start; }
.k-at-centre { inset: 0; justify-content: center; align-items: center; pointer-events: none; }
.k-at-centre .k-sheet, .k-at-centre button { pointer-events: auto; }
.k-at-right { top: 0; bottom: 0; right: var(--k-edge-right); justify-content: center; align-items: flex-end; }
.k-at-bottom-left { bottom: var(--k-edge-bottom); left: var(--k-edge-left); align-items: flex-start; }
.k-at-bottom { bottom: var(--k-edge-bottom); left: 0; right: 0; align-items: center; }
.k-at-bottom-right { bottom: var(--k-edge-bottom); right: var(--k-edge-right); align-items: flex-end; }
`,
};

export const STACK: Part = {
  name: "stack",
  ja: "縦に並べる",
  rules: ["S-1", "S-3"],
  css: `
.k-stack { display: flex; flex-direction: column; min-width: 0; }
.k-gap-in { gap: var(--k-gap-in); }
.k-gap-group { gap: var(--k-gap-group); }
.k-align-start { align-items: flex-start; }
.k-align-centre { align-items: center; }
.k-align-end { align-items: flex-end; }
.k-align-stretch { align-items: stretch; }
.k-grow { flex: 1; min-width: 0; min-height: 0; }
`,
};

export const ROW: Part = {
  name: "row",
  ja: "横に並べる",
  rules: ["S-1", "S-3"],
  css: `
.k-row { display: flex; flex-direction: row; align-items: center; min-width: 0; }
.k-spread-start { justify-content: flex-start; }
.k-spread-end { justify-content: flex-end; }
.k-spread-between { justify-content: space-between; }
.k-spread-centre { justify-content: center; }
`,
};
