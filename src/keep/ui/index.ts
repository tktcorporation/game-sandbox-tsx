/*
 * KEEP's parts library (docs/keep/ui/README.md). A screen builds itself only from what this file
 * exports; the parts' styles and the two sets' tokens are put on the page once by `mountUi()`.
 * PARTS is the list docs/keep/ui/parts.md mirrors, one row a part, and `npm run lint:keep` checks
 * both.
 */
import type { Part } from "./part";
import { FONT_LINK, tokenCss } from "./tokens";
import { BASE } from "./parts/base";
import { ANCHOR, ROW, STACK } from "./parts/layout";
import { BODY, HEADING, LABEL, STAT } from "./parts/text";
import { BUTTON, CLOSE, KEY, TABS } from "./parts/press";
import { BAR, CARD, CHIP, PIPS, PLATE } from "./parts/show";
import { CROSSHAIR, DAMAGE, HEAD_TAG, OVER } from "./parts/world";
import { CARDS, DEVICE, PAGE, SCREEN, SHEET, TEST_GROUND } from "./parts/frame";

export const PARTS: readonly Part[] = [
  BASE,
  ANCHOR,
  STACK,
  ROW,
  HEADING,
  LABEL,
  BODY,
  STAT,
  BUTTON,
  KEY,
  CLOSE,
  TABS,
  PLATE,
  BAR,
  PIPS,
  CHIP,
  CARD,
  OVER,
  DAMAGE,
  HEAD_TAG,
  CROSSHAIR,
  SCREEN,
  SHEET,
  CARDS,
  TEST_GROUND,
  DEVICE,
  PAGE,
];

/** The whole stylesheet: both sets' tokens, then every part's styles. */
export function uiCss(): string {
  return [tokenCss(), ...PARTS.map((p) => `/* ${p.name} */\n${p.css.trim()}`)].join("\n\n");
}

/** Puts the stylesheet and the sets' fonts (T-1) on the page once. */
export function mountUi(doc: Document = document): void {
  if (doc.getElementById("k-ui")) return;
  const f = doc.createElement("link");
  f.rel = "stylesheet";
  f.href = FONT_LINK;
  doc.head.append(f);
  const s = doc.createElement("style");
  s.id = "k-ui";
  s.textContent = uiCss();
  doc.head.append(s);
}

export { SETS, SET_LABEL, FONT_LINK, type SetName } from "./tokens";
export type { Step, Tone } from "./part";
export type { Mark } from "./icons";
export { mark } from "./icons";
export { anchor, stack, row, grow, type Place } from "./parts/layout";
export { heading, label, body, stat } from "./parts/text";
export { button, key, close, tabs, type ButtonOpts } from "./parts/press";
export { plate, bar, pips, chip, troopCard, opponentCard, type TroopCardData, type OpponentCardData } from "./parts/show";
export { over, damage, headTag, crosshair } from "./parts/world";
export { uiRoot, screen, sheet, cards, testGround, pressable, device, page, columns, DEVICES, type Device } from "./parts/frame";
