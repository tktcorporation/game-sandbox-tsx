/**
 * Dusk's UI tokens, written once (docs/dusk/ui/README.md). The stylesheet's `:root` block
 * (dusk/shell.css, between `tokens:start` and `tokens:end`) is written from here by
 * `npm run lint:dusk -- --write`; change a value here, never there.
 *
 * Each token names the rule it comes from (docs/dusk/ui/rules.md). The first set is taken from the
 * screens as they stood (C-1, T-1): the colours and sizes used most, one name each.
 */

/** Colours by what they mean (C-1). */
export const COLOURS = {
  act: { value: "#ff562e", rule: "C-2", ja: "押す主操作・相手（朱）" },
  ally: { value: "#69efff", rule: "C-2", ja: "味方・選択・フォーカス（水色）" },
  prize: { value: "#ffd176", rule: "C-2", ja: "報酬・メダル・注意（金）" },
  danger: { value: "#ff6038", rule: "C-2", ja: "失敗・危険" },
  ground: { value: "#08111e", rule: "C-3", ja: "画面の地" },
  panel: { value: "#152336", rule: "C-3", ja: "板・ボタンの地" },
  "panel-hover": { value: "#314359", rule: "C-3", ja: "板・ボタンの地（触れた時）" },
  ink: { value: "#fffaf0", rule: "C-4", ja: "字" },
  quiet: { value: "#b2c6d3", rule: "C-4", ja: "控えめな字" },
  line: { value: "#a4cbe133", rule: "C-5", ja: "区切りの線" },
};

/** The type scale (T-1): px, smallest first. */
export const TYPE = [
  { name: "small", px: 12, ja: "注記・単位" },
  { name: "body", px: 14, ja: "本文・ボタン" },
  { name: "head", px: 18, ja: "見出し" },
  { name: "title", px: 24, ja: "画面の題" },
];

/** The weights the page uses (T-2). */
export const WEIGHTS = [400, 700, 800];

/** Names the screens used before the tokens, kept pointing at a token until the screens move. */
export const ALIASES = { orange: "act", cyan: "ally", navy: "ground", ink: "ink" };

/** Every custom property the block defines, as [name, value]. */
export function tokens() {
  return [
    ...Object.entries(COLOURS).map(([k, t]) => [`--d-${k}`, t.value]),
    ...TYPE.map((t) => [`--d-type-${t.name}`, `${t.px}px`]),
    ...Object.entries(ALIASES).map(([k, t]) => [`--${k}`, `var(--d-${t})`]),
  ];
}
