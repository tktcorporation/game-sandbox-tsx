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
import { BADGE, BAR, CARD, CHIP, LIST, PIPS, PLATE, STARS } from "./parts/show";
import { EDGE, HURT, LIVE, OVERLAY, PICTURE, PIN, SPLIT, TOUCH } from "./parts/play";
import { CROSSHAIR, DAMAGE, HEAD_TAG, OVER } from "./parts/world";
import { CARDS, DEVICE, PAGE, SCREEN, SHEET, TEST_GROUND } from "./parts/frame";
import { TRAY } from "./parts/tray";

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
  STARS,
  BADGE,
  LIST,
  CARD,
  OVER,
  DAMAGE,
  HEAD_TAG,
  CROSSHAIR,
  PIN,
  HURT,
  EDGE,
  LIVE,
  OVERLAY,
  PICTURE,
  SPLIT,
  TRAY,
  TOUCH,
  SCREEN,
  SHEET,
  CARDS,
  TEST_GROUND,
  DEVICE,
  PAGE,
];

/** The whole stylesheet: the set's tokens, then every part's styles. */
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
export { mark, KIND_SHAPES } from "./icons";
export { anchor, stack, row, grow, type Place } from "./parts/layout";
export { heading, label, body, stat } from "./parts/text";
export { button, key, close, tabs, directional, nearestThatWay, type ButtonOpts } from "./parts/press";
export { plate, bar, setBar, pips, chip, stars, badge, list, signed, troopCard, opponentCard, type TroopCardData, type OpponentCardData } from "./parts/show";
export { over, damage, headTag, crosshair, type HitKind } from "./parts/world";
export { live, shown, pin, placePin, hurtArc, setHurt, edge, overlay, picture, split, touchPad, setDown, type Live } from "./parts/play";
export { tray, editor, type Tray, type TrayItem, type TrayHands } from "./parts/tray";
export { MEANING as ink } from "./tokens";
export { state, type State, type Kid } from "./dom";
export { uiRoot, screen, sheet, cards, testGround, pressable, device, page, columns, DEVICES, type Device } from "./parts/frame";
