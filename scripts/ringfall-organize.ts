/**
 * 倉庫の整理: sell / keep one-by-one until pending is empty; no silent sale.
 * Run: `npx tsx scripts/ringfall-organize.ts`
 */
import { META } from "../src/ringfall/sim/config";
import {
  keepPending,
  needsOrganize,
  newProfile,
  sellForOrganize,
  sellPending,
  settle,
  stashUsed,
  withStarters,
  type Gear,
  type Profile,
} from "../src/ringfall/meta/profile";
import { stashCap } from "../src/ringfall/meta/hideout";
import { newRun, starterKit } from "../src/ringfall/sim/state";
import { ITEM_SECTION, rows } from "../src/ringfall/view/hub";

const errors: string[] = [];
const check = (ok: boolean, what: string) => {
  if (!ok) errors.push(what);
};

// Full stash of heals (starters free); the raid brings home gear, which waits for room, and valuables, which need none.
let p: Profile = {
  ...newProfile(3),
  stash: [...Array.from({ length: META.stash }, (): Gear => ({ t: "heal", kind: "cell" })), ...withStarters([])],
};
const kit = starterKit();
kit.weapons = [{ kind: "pike", rarity: 0, mag: -1, starter: true }, { kind: "talon", rarity: 0, mag: -1, starter: true }];
kit.heals = { cell: 0, battery: 0, syringe: 0, medkit: 0 };
kit.armor = 0;
const s = newRun(3, kit);
s.outcome = "extracted";
s.player.weapons = [{ kind: "pike", rarity: 2, mag: -1 }, { kind: "lance", rarity: 1, mag: -1 }];
s.player.heals = { cell: 0, battery: 0, syringe: 0, medkit: 0 };
s.player.armor = 2;
s.player.haul = ["circuit", "parts", "parts"];
const settled = settle(p, s);
check(settled.pending.length === 3, `settle pending ${settled.pending.length} (want 3)`);
check(needsOrganize(settled.profile), "needsOrganize after settle");
check(settled.soldFor === 0, "soldFor 0");
check(settled.profile.res.parts === 2 && settled.profile.res.circuit === 1 && !settled.pending.some((i) => (i as { t: string }).t === "valuable"), `valuables waited for room: ${JSON.stringify(settled.profile.res)}`);

let cur = settled.profile;
const cash0 = cur.cash;
const sold = sellPending(cur, 0);
check(!!sold && sold.profile.pending.length === 2, `sellPending left ${sold?.profile.pending.length}`);
cur = sold!.profile;
check(cur.cash === cash0 + sold!.soldFor, "cash from sellPending");

const kept = keepPending(cur, 0);
check(!kept, "keepPending while full");

const healAt = cur.stash.findIndex((i) => i.t === "heal");
const freed = sellForOrganize(cur, healAt);
check(!!freed && stashUsed(freed.profile) === stashCap(freed.profile.hideout) - 1, "sellForOrganize frees a slot");
cur = freed!.profile;
const inStash = keepPending(cur, 0);
check(!!inStash && inStash.pending.length === 1, `keepPending after room left ${inStash?.pending.length}`);
cur = inStash!;

while (cur.pending.length) {
  const r = sellPending(cur, 0);
  check(!!r, "drain pending");
  cur = r!.profile;
}
check(!needsOrganize(cur), "done");

// Stacked rows: identical heals collapse; sell still removes one.
{
  const stacked = rows([
    { t: "heal", kind: "cell" },
    { t: "heal", kind: "cell" },
    { t: "valuable", kind: "circuit" },
    { t: "valuable", kind: "circuit" },
    { t: "valuable", kind: "parts" },
  ]);
  check(stacked.length === 3, `rows stack length ${stacked.length}`);
  check(stacked[0]!.index.length === 2 && stacked[0]!.item.t === "heal", "heals stacked");
  check(stacked[1]!.item.t === "valuable" && stacked[1]!.index.length === 2, "circuits stacked");
  check(stacked[2]!.item.t === "valuable" && stacked[2]!.index.length === 1, "parts alone");
  check(ITEM_SECTION.weapon === "武器" && ITEM_SECTION.valuable === "回収品", "section labels");
}

if (errors.length) {
  for (const e of errors) console.error(`FAIL ${e}`);
  process.exit(1);
}
console.log("organize ok");
