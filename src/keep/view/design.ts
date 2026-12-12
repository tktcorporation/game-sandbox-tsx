/**
 * KEEP's screens' tokens: the one place their values are written (docs/keep/ui/legacy.md).
 *
 * `npm run lint:keep -- --write` writes them into the stylesheet's `:root` block (src/keep/style.css)
 * and into the table in docs/keep/ui/legacy.md; `npm run lint:keep` (part of `npm run build`) fails when
 * either has drifted from this file, or when the stylesheet uses a value outside these.
 *
 * The colours are Ringfall's (`UI` in src/ringfall/view/palette.ts); here each screen meaning
 * (a role) names one of them, so a meaning has one colour on every KEEP screen.
 */
import { UI } from "../../ringfall/view/palette";

type Colour = keyof typeof UI;

/** The faces: a condensed sans for numbers, keys and short Latin labels; M PLUS 1p for Japanese. */
export const FONTS = {
  num: `"Saira Condensed", "M PLUS 1p", system-ui, sans-serif`,
  jp: `"M PLUS 1p", system-ui, sans-serif`,
} as const;

/** The weights keep/index.html loads: M PLUS 1p 500 and 800, Saira Condensed 600 and 800. */
export const WEIGHTS = [500, 600, 800] as const;

/** The type scale, in px. A size between two of these is one of them. */
export const TYPE = [11, 12, 13, 14, 16, 18, 20, 24, 30, 40, 54] as const;

/** Corners: square plates, a bar's or a pip's 2 px, a key cap's 3 px, round touch buttons and marks. */
export const RADII = ["0", "2px", "3px", "50%"] as const;

/** The spacing steps, in px, as `--s1`… on the page. */
export const SPACE = [4, 8, 12, 16, 24, 32] as const;

/** What each colour on a screen means. A role's colour is one of the palette's; its name is none of
 * the palette's, so `--warn` is a meaning and `--alert` a colour. */
export const ROLES = {
  /** The one press the screen is for (攻める, 対戦を探す, 続ける): hot yellow, ink text. */
  act: "hot",
  /** The hard shadow under the act button, and the battle's own colour (the core, a hit). */
  battle: "ring",
  /** Another player and what is theirs: an opponent, their base. */
  theirs: "rival",
  /** The player's own defence and soldiers. */
  mine: "ownBright",
  /** The defenders in the raid. */
  enemy: "foeBright",
  /** Something wrong right now: a soldier on the core, low health, short of 資材. */
  warn: "alert",
  /** What grows: a level's gain, trophies won, 資材 paid. */
  gain: "hot",
  /** What shrinks: trophies lost. */
  loss: "foeBright",
  /** Text on a plate. */
  text: "paper",
  /** Text that says less: a unit, a label, a time. */
  quiet: "mist",
  /** A part that cannot be pressed now. */
  off: "slateDim",
} as const satisfies Record<string, Colour>;

/** The plates everything sits on: ink, see-through, square. */
export const PLATES = {
  /** A chip, a tag over the world, the HUD's plates. */
  plate: ["ink", 0.78],
  /** A card, a tile, a sheet. */
  "plate-strong": ["ink", 0.9],
  /** The hairline round a panel and an outlined button's line. */
  line: ["white", 0.16],
  /** A see-through dark behind a screen over the world. */
  veil: ["deep", 0.82],
} as const satisfies Record<string, readonly [Colour, number]>;

/** The act button's hard shadow, as Ringfall's: offset down and right, never blurred. */
export const LIFT = { rest: 5, hover: 6, press: 2 } as const;

/** The accent bar along a plate's left edge, in px: a card's kind or side. */
export const BAR = 4;

/** The layers, lowest first: what a z-index may be. */
export const Z_MAX = 10;

const kebab = (k: string) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/** The custom properties the stylesheet's `:root` block holds, in its order. */
export function tokens(): [string, string][] {
  return [
    ...Object.entries(UI).map(([k, v]) => [`--${k}`, v] as [string, string]),
    ["--num", FONTS.num],
    ["--jp", FONTS.jp],
    ...SPACE.map((v, i) => [`--s${i + 1}`, `${v}px`] as [string, string]),
    ...Object.entries(ROLES).map(([k, v]) => [`--${kebab(k)}`, `var(--${v})`] as [string, string]),
    ...Object.entries(PLATES).map(([k, [c, a]]) => [`--${k}`, `rgb(from var(--${c}) r g b / ${a})`] as [string, string]),
    ["--lift", `${LIFT.rest}px`],
    ["--lift-hover", `${LIFT.hover}px`],
    ["--lift-press", `${LIFT.press}px`],
    ["--bar", `${BAR}px`],
  ];
}

/** The markdown table docs/keep/ui/legacy.md shows, written from the same values. */
export function tokenTable(): string {
  const role = (k: string, v: string) => `| \`--${kebab(k)}\` | \`--${v}\` | \`${UI[v as Colour]}\` |`;
  return [
    "| 役割 | 色 | 値 |",
    "| --- | --- | --- |",
    ...Object.entries(ROLES).map(([k, v]) => role(k, v)),
    "",
    "| 板 | 色 | 透け |",
    "| --- | --- | --- |",
    ...Object.entries(PLATES).map(([k, [c, a]]) => `| \`--${k}\` | \`--${c}\` | ${a} |`),
    "",
    "| 寸法 | 値 |",
    "| --- | --- |",
    `| 文字の大きさ (px) | ${TYPE.join(" / ")} |`,
    `| 太さ | ${WEIGHTS.join(" / ")} |`,
    `| 角 | ${RADII.join(" / ")} |`,
    `| 余白 \`--s1\`…\`--s${SPACE.length}\` (px) | ${SPACE.join(" / ")} |`,
    `| 主ボタンの影 \`--lift\` (px) | ${LIFT.rest}、乗ると ${LIFT.hover}、押すと ${LIFT.press} |`,
    `| 差し色の帯 \`--bar\` (px) | ${BAR} |`,
    `| 重なり (z-index) | 1〜${Z_MAX} |`,
  ].join("\n");
}
