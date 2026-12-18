import { boxes } from "./map.js";
import { raid, presets } from "./raid.js";

// Local graybox only. Divide the northeast shop into two wings with a
// three-metre passage between the north cross street and the core plaza.
export const alley = { id: "yunagi-shop", version: 1, x: 9, width: 3 };
const experiment = boxes.flatMap((b) => {
  if (b.kind !== "shop" || b.x <= 0 || b.z !== -19) return [{ ...b }];
  const left = b.x - b.w / 2,
    right = b.x + b.w / 2;
  return [
    [left, alley.x - alley.width / 2],
    [alley.x + alley.width / 2, right],
  ].map(([x0, x1]) => ({
    ...b,
    x: (x0 + x1) / 2,
    w: x1 - x0,
    wing: true,
  }));
});

export function alleyRaid(entry = 0) {
  const game = raid(presets[1], entry);
  // Collision, shooting, perception, navigation and the lab renderer all
  // consume the same private terrain. No publishing or persistent progress.
  game.boxes = experiment.map((b) => ({ ...b }));
  game.terrain = alley;
  return game;
}
