/**
 * The warehouse's levels (docs/ringfall/warehouse.md): its room and cost a level, that every
 * level can be built from the valuables the base holds (`Profile.res`, which take no room), and
 * where its cost stands among the other modules'.
 *
 *   npx tsx scripts/ringfall-stash-cap.ts
 */
import { finishBuild } from "../src/ringfall/meta/building";
import { HIDEOUT, HIDEOUT_EFFECT, META, VALUABLES, type ValuableKind } from "../src/ringfall/sim/config";
import { stashCap } from "../src/ringfall/meta/hideout";
import { addRes, build, newProfile, type Profile } from "../src/ringfall/meta/profile";
import { capMeter, nextHandFor, warehouseFullNote } from "../src/ringfall/view/hub";
import { PHRASE } from "../src/ringfall/view/copy";

function raiseCost(fromLv: number): { items: string; cash: number } | null {
  const level = HIDEOUT.storage.levels[fromLv];
  if (!level) return null;
  const items = level.items.map(([k, n]) => `${VALUABLES[k].label}×${n}`).join("、");
  return { items, cash: level.cash };
}

const give = (prof: Profile, items: [ValuableKind, number][]): Profile => ({ ...prof, res: addRes(prof.res, items.flatMap(([k, n]) => Array.from({ length: n }, () => k))) });

console.log("| 倉庫 Lv | 上限 | 効果 | 次レベルへのコスト |");
console.log("| --- | --- | --- | --- |");
for (let lv = 0; lv <= HIDEOUT.storage.levels.length; lv++) {
  const next = raiseCost(lv);
  console.log(`| ${lv} | ${META.stash + HIDEOUT_EFFECT.storage[lv]!} | +${HIDEOUT_EFFECT.storage[lv]} | ${next ? `${next.items} + ${next.cash}` : "（上限）"} |`);
}

let p = { ...newProfile(), cash: 50_000 };
for (let lv = 0; lv < HIDEOUT.storage.levels.length; lv++) {
  const need = HIDEOUT.storage.levels[lv]!;
  p = give(p, need.items);
  const started = build(p, "storage");
  const next = started && finishBuild(started, Infinity);
  if (!next || next.hideout.storage !== lv + 1) {
    console.error(`build failed at Lv${lv + 1}`);
    process.exit(1);
  }
  p = next;
  if (stashCap(p.hideout) !== META.stash + HIDEOUT_EFFECT.storage[lv + 1]!) {
    console.error(`cap mismatch at Lv${lv + 1}`);
    process.exit(1);
  }
}
const caps = Array.from({ length: HIDEOUT.storage.levels.length + 1 }, (_, lv) => META.stash + HIDEOUT_EFFECT.storage[lv]!);
console.log(`\n建設チェック: 倉庫 Lv0→${HIDEOUT.storage.levels.length} まで建てられ、上限は ${caps.join(" / ")}。OK`);

/** Rough total cost (cash + sell value of items) so late levels sit above other hideout tops. */
const levelWorth = (items: [ValuableKind, number][], cash: number) =>
  cash + items.reduce((n, [k, c]) => n + VALUABLES[k].value * c, 0);
console.log("\nコスト帯（クレジット + 回収品の売値。貪欲法が安い順に建てる目安）:");
for (const m of ["infirmary", "storage", "pouch"] as const) {
  for (let l = 0; l < HIDEOUT[m].levels.length; l++) {
    const lv = HIDEOUT[m].levels[l]!;
    console.log(`  ${HIDEOUT[m].name} Lv${l + 1}: ${levelWorth(lv.items, lv.cash)}`);
  }
}

// next-hand tips at the shelves when storage can be built (a node held so 核 · 制圧 teach is done).
const tipBase = {
  ...newProfile(),
  cash: HIDEOUT.storage.levels[0]!.cash,
  poiState: { ...newProfile().poiState, supply: { state: "own" as const } },
};
const funded = give(tipBase, HIDEOUT.storage.levels[0]!.items);
const hand = nextHandFor(funded);
if (hand !== PHRASE.nextWorkshopRaise) {
  console.error(`next-hand: expected ${PHRASE.nextWorkshopRaise}, got ${hand}`);
  process.exit(1);
}
console.log(`次の一手チェック: 倉庫 Lv1 が作れるとき「${PHRASE.nextWorkshopRaise}」。OK`);

const emptyMeter = capMeter(0, META.stash, warehouseFullNote(newProfile()));
if (!emptyMeter.includes("cap-meter") || emptyMeter.includes(" full") || emptyMeter.includes("cap-note")) {
  console.error(`cap-meter empty: unexpected ${emptyMeter}`);
  process.exit(1);
}
const fullMeter = capMeter(META.stash, META.stash, PHRASE.warehouseFullSell);
if (!fullMeter.includes("cap-meter full") || !fullMeter.includes("cap-note") || !fullMeter.includes(PHRASE.warehouseFullSell)) {
  console.error(`cap-meter full: unexpected ${fullMeter}`);
  process.exit(1);
}
console.log("容量バーチェック: 空は通常色、満杯は hot + 案内。OK");
