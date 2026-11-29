/**
 * Results growth (倉庫へ届いた): what a 制圧 seizes is valuables, which are counts at the base
 * (`Profile.res`) and take no stash room, so all of it arrives however full the stash is, and
 * none of it waits for 倉庫の整理.
 *
 * Run: `npx tsx scripts/ringfall-stash-growth.ts`; ends with "stash growth ok".
 */
import { META, VALUABLES, type ValuableKind } from "../src/ringfall/sim/config";
import { rivalHold } from "../src/ringfall/sim/holds";
import { POIS, poiIndex, type PoiId } from "../src/ringfall/sim/map";
import { takeNode } from "../src/ringfall/sim/front";
import { newRun, starterKit } from "../src/ringfall/sim/state";
import { emptyHideout, stashCap } from "../src/ringfall/meta/hideout";
import { newProfile, settle, stashUsed, type Gear, type Profile } from "../src/ringfall/meta/profile";
import { LOCAL_AID, type Parcel } from "../src/ringfall/meta/parcels";

const errors: string[] = [];
const check = (ok: boolean, what: string) => {
  if (!ok) errors.push(what);
};

const fillStash = (p: Profile, free: number): Profile => {
  const cap = stashCap(p.hideout);
  const used = stashUsed(p);
  const need = Math.max(0, cap - free - used);
  const extra: Gear[] = Array.from({ length: need }, () => ({ t: "heal", kind: "cell" as const }));
  return { ...p, stash: [...p.stash, ...extra] };
};

const rivalIsland = (p: Profile, rival: PoiId): Profile => {
  const poiState = { ...p.poiState };
  poiState[rival] = { state: rivalHold("Z3P9TR") };
  // Neighbour player ground so the node is on the front (supply next to camp).
  if (rival !== "supply") poiState.supply = { state: "own" };
  return { ...p, poiState, parcels: [] };
};

const withParcel = (p: Profile, poi: PoiId, kind: Parcel["kind"] = "parts"): Profile => ({
  ...p,
  parcels: [{ id: 41, poi, kind, from: { code: LOCAL_AID, name: "となり" }, at: 0 }],
});

/** Settle a short raid that captures rival `poi` (and optional haul). */
function settleCapture(p0: Profile, poi: PoiId, haul: ValuableKind[] = []) {
  const p = withParcel(rivalIsland(p0, poi), poi, "parts");
  // A second parcel kind so 1-slot tests can compete.
  p.parcels = [
    ...p.parcels,
    { id: 42, poi, kind: "circuit", from: { code: LOCAL_AID, name: "となり" }, at: 1 },
  ];
  const s = newRun(p.seed, starterKit(), "reservoir", {
    island: Object.fromEntries(POIS.map((o) => [o.id, p.poiState[o.id]?.state ?? "foe"])),
    depots: p.depots,
  });
  // Hold at raid start must still show rival for seizeRivalLoot.
  const i = poiIndex(poi);
  check(s.hold?.[i] !== undefined && String(s.hold[i]).startsWith("rival:"), `setup: ${poi} not rival at start`);
  takeNode(s, i);
  s.outcome = "extracted";
  for (const k of haul) s.player.haul.push(k);
  return settle(p, s);
}

const total = (p: Profile) => (Object.keys(VALUABLES) as ValuableKind[]).reduce((n, k) => n + p.res[k], 0);

// --- A full stash: everything seized arrives, nothing waits, nothing is sold.
for (const free of [0, 1, 10]) {
  const p = fillStash(newProfile(9 + free), free);
  check(stashCap(p.hideout) - stashUsed(p) === free, `${free} free: the stash has ${stashCap(p.hideout) - stashUsed(p)} free`);
  const settled = settleCapture(p, "supply", ["parts"]);
  const seized = settled.seized?.flatMap((q) => q.kinds) ?? [];
  check(seized.includes("parts") && seized.includes("circuit"), `${free} free: seized ${seized.join()} without both 島の守り`);
  check(total(settled.profile) - total(p) === seized.length + 1, `${free} free: the counts grew by ${total(settled.profile) - total(p)}, not the ${seized.length} seized and the 1 carried`);
  // Only the gear the raid carried home (its issued heals) waits for room; no valuable does.
  check(settled.soldFor === 0 && !settled.pending.some((i) => (i as { t: string }).t === "valuable") && !settled.profile.stash.some((i) => (i as { t: string }).t === "valuable"), `${free} free: a valuable in the stash or waiting for it, sold for ${settled.soldFor}`);
  check(!settled.profile.parcels.some((q) => q.poi === "supply" && (q.id === 41 || q.id === 42)), `${free} free: the 島の守り seized still stand at the holding`);
  console.log(`${free} free: seized [${seized}], counts ${JSON.stringify(settled.profile.res)}`);
}

console.log(`stash cap base ${META.stash}, hideout empty ${stashCap(emptyHideout())}`);
if (errors.length) {
  for (const e of errors) console.error(`FAIL ${e}`);
  process.exit(1);
}
console.log("stash growth ok");
