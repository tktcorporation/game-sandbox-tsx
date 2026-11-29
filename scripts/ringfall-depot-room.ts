/**
 * 中継ボックス: the use key sends the whole bag home (the valuables take no room there) and stocks
 * the dearest of it as 島の守り; with the bag empty it leaves the raid.
 * Run: `npx tsx scripts/ringfall-depot-room.ts`
 */
import { DEPOT } from "../src/ringfall/sim/config";
import { newRun, starterKit, idleInput } from "../src/ringfall/sim/state";
import { DEPOTS, depotIndex } from "../src/ringfall/sim/map";
import { step } from "../src/ringfall/sim/step";
import { depotInReach } from "../src/ringfall/sim/world";

const errors: string[] = [];
const check = (ok: boolean, what: string) => {
  if (!ok) errors.push(what);
};

const PAD = depotIndex("pad");
const d = DEPOTS[PAD]!;

const s = newRun(9, starterKit(), "reservoir", { depots: ["pad"] });
s.depots[PAD] = true;
s.player.pos = { x: d.x, y: d.y, z: d.z };
s.player.haul = ["parts", "core", "circuit"];
s.player.haulAt = [-1, -1, -1];
s.phase = "play";
check(depotInReach(s) === PAD, "the depot is not in reach");
const use = idleInput();
use.interact = true;
step(s, use, false);
check(s.sent.join() === "parts,core,circuit" && s.player.haul.length === 0, `sent ${s.sent.join()}, ${s.player.haul.length} left in the bag`);
const dep = s.events.find((e) => e.t === "deposit");
check(!!dep && dep.t === "deposit" && dep.n === 3 && dep.value === 100 + 1200 + 350, `deposit event ${JSON.stringify(dep)}`);
check(s.leftParcels.length === 1 && s.leftParcels[0].kind === "core", `島の守り stocked ${JSON.stringify(s.leftParcels)}`);
// The key let go, then pressed again with the bag empty: the raid ends there after the wait.
step(s, idleInput(), false);
step(s, use, false);
check(!!s.leaving, "an empty bag did not start leaving");
for (let i = 0; i < Math.ceil(DEPOT.leave * 60) + 2 && s.phase === "play"; i++) step(s, idleInput(), false);
check(s.outcome === "extracted", `left with outcome ${s.outcome}`);

if (errors.length) {
  for (const e of errors) console.error(`FAIL ${e}`);
  process.exit(1);
}
console.log("depot ok");
