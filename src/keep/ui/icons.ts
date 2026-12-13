import { svg } from "./dom";
import { stepClass, type Step } from "./part";

/*
 * The library's marks, drawn in the colour of the text round them (currentColor) and at the size
 * of the step they stand in (T-8). The shapes are the screens' (view/versus.ts, view/troops.ts,
 * view/plan.ts), so a mark means the same thing everywhere.
 */

export type Mark =
  | "cup"
  | "shield"
  | "res"
  | "star"
  | "clock"
  | "rifle"
  | "heavy"
  | "charger"
  | "sniper"
  | "turret"
  | "drone"
  | "close"
  | "sword"
  | "hammer"
  | "plan"
  | "troop"
  | "next"
  | "core"
  | "mouse"
  | "from"
  | "erase";

/** A soldier's kind: its mark is drawn from KIND_SHAPES wherever it stands (the plan too). */
export type KindMark = "rifle" | "heavy" | "charger" | "sniper" | "turret" | "drone";

/**
 * Each kind's mark as one SVG path in the 20 by 20 box, filled even-odd: the library's marks and
 * the plan's canvas (view/plan.ts, as a Path2D) draw the same shape, so a kind reads the same in
 * the tray, the troops screen, the HUD and on the map (a strategic icon's one shape per type).
 */
export const KIND_SHAPES: Record<KindMark, string> = {
  rifle: "M16 10 A6 6 0 1 1 4 10 A6 6 0 1 1 16 10 Z",
  heavy: "M3 3 H17 V17 H3 Z",
  charger: "M10 2 L18 16 L2 16 Z",
  sniper: "M10 1 L16 10 L10 19 L4 10 Z",
  turret: "M3 17 V8 L10 3 L17 8 V17 Z",
  drone: "M10 2 a8 8 0 1 0 0.01 0 Z M10 7 a3 3 0 1 1 -0.01 0 Z",
};

function kindSvg(k: KindMark) {
  return `<path fill-rule="evenodd" d="${KIND_SHAPES[k]}"/>`;
}

const PATHS: Record<Mark, string> = {
  cup: `<path d="M5 2h10v4a5 5 0 0 1-4 4.9V14h3v4H6v-4h3v-3.1A5 5 0 0 1 5 6Z M5 4H2.6v1.4A3.2 3.2 0 0 0 5.8 8.6 M15 4h2.4v1.4a3.2 3.2 0 0 1-3.2 3.2"/>`,
  shield: `<path d="M10 1.5 17 4v5.5c0 4.2-3 7.4-7 9-4-1.6-7-4.8-7-9V4Z"/>`,
  res: `<path fill-rule="evenodd" d="M10 1 L18 5.5 V14.5 L10 19 L2 14.5 V5.5 Z M10 6.5 a3.5 3.5 0 1 0 0.01 0 Z"/>`,
  star: `<path d="M10 1.5l2.6 5.6 6.1.7-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6L1.3 7.8l6.1-.7Z"/>`,
  clock: `<path fill-rule="evenodd" d="M10 1a9 9 0 1 0 .01 0Z M9 4.5h2v5.1l3.4 2-1 1.7L9 10.7Z"/>`,
  rifle: kindSvg("rifle"),
  heavy: kindSvg("heavy"),
  charger: kindSvg("charger"),
  sniper: kindSvg("sniper"),
  turret: kindSvg("turret"),
  drone: kindSvg("drone"),
  sword: `<path d="M15 2h3v3L9 14l-3-3Z M3.6 10.6l1.4-1.4 5.8 5.8-1.4 1.4Z M2 16.6l3-3 1.4 1.4-3 3Z"/>`,
  hammer: `<path d="M3 6.5 8.5 2.5 11 5 9.5 6.5 17 14 15 16 7.5 8.5 6 10Z"/>`,
  plan: `<path fill-rule="evenodd" d="M3 4h14v12H3Z M8 7.4a1.6 1.6 0 1 0 .01 0Z M13 10.4a1.6 1.6 0 1 0 .01 0Z"/>`,
  troop: `<path d="M10 3a3 3 0 1 1-.01 0Z M4 17c0-6 12-6 12 0Z"/>`,
  next: `<path d="M2.5 4.5 4.5 2.5 12 10l-7.5 7.5-2-2L8 10Z M8.5 4.5l2-2L18 10l-7.5 7.5-2-2L14 10Z"/>`,
  core: `<path d="M10 1.5 18.5 10 10 18.5 1.5 10Z"/>`,
  mouse: `<path fill-rule="evenodd" d="M10 1.5c-3.3 0-5.5 2.4-5.5 5.5v6c0 3 2.2 5.5 5.5 5.5s5.5-2.5 5.5-5.5V7c0-3.1-2.2-5.5-5.5-5.5Z M9.2 4h1.6v4H9.2Z"/>`,
  from: `<path d="M10 2 18 16H2Z"/>`,
  erase: `<path fill-rule="evenodd" d="M12 2 18.5 8.5 10 17H5L1.5 13.5Z M7.4 7.6 3.6 11.4 5.9 13.7H8.6L11 11.2Z M11 17H18.5V18.6H11Z"/>`,
  close: `<path d="M4.3 2.2 10 7.9l5.7-5.7 2.1 2.1-5.7 5.7 5.7 5.7-2.1 2.1-5.7-5.7-5.7 5.7-2.1-2.1 5.7-5.7-5.7-5.7Z"/>`,
};

/** A mark at the size of the step round it, or of `step` (T-8). */
export function mark(m: Mark, label?: string, step?: Step): SVGElement {
  const a = label ? `role="img" aria-label="${label}"` : `aria-hidden="true"`;
  return svg(`<svg class="k-icon${step ? ` ${stepClass(step)}` : ""}" viewBox="0 0 20 20" ${a}>${PATHS[m]}</svg>`);
}
