/**
 * A sortie to a neighbour's holding (docs/ringfall/holdings-raid.md, `Start.sortie`):
 *
 * - **start**: the raid starts at the holding's depot, in its region, with that depot on; no way in is learned.
 * - **alone**: only the owner's defence stands (their factory's kinds and the 島の守り grunts), round the core,
 *   as robots of that owner; no beat, walk, pack, roamer, party, reinforcement or raider.
 * - **bins**: only the holding's own bins and floor loot are there.
 * - **core**: the holding's core is capturable (it is not on the player's front); no siege comes to it;
 *   taking it with the defence gone gives ★2 territory in `State.attack`.
 * - **time**: the sortie ends alive when its time runs out (`sortieUp`), and when the player walks off (`sortieLeft`).
 * - **back**: once the core is taken, the time left is cut to `SORTIE.after`, and the use key at that core ends it
 *   at once (`sortieBack`), but not while a robot fighting the player is near (`DEPOT.safe`).
 * - **none**: a raid without `sortie` has none of it (the gate's raids play as before).
 *
 * `checkSortie()` gives the sim gate's error, or null; run this file alone
 * (`npx tsx scripts/ringfall-sortie.ts`) for each part's lines.
 */
import { DEFENCE_AID, defenceKinds } from "../src/ringfall/sim/island";
import { DEPOTS, depotIndex, NODES, nodeIndex, POIS, poiIndex, poiRegion, type NodeId } from "../src/ringfall/sim/map";
import { capturable, useCore } from "../src/ringfall/sim/front";
import { DEPOT, FRONT, SORTIE, TICK } from "../src/ringfall/sim/config";
import { useTarget } from "../src/ringfall/sim/world";
import { idleInput, newRun, starterKit, type State } from "../src/ringfall/sim/state";
import { parseReplay, REPLAY } from "../src/ringfall/sim/replay-data";
import { step } from "../src/ringfall/sim/step";
import { objectiveSteps } from "../src/ringfall/sim/objective";
import { dist2d } from "../src/ringfall/sim/geom";
import { islandOp, NODE_IDS } from "../worker/island";
import { holdingsOf, parseView } from "../src/ringfall/meta/island-sync";
import { sortieStart, sortieTargets } from "../src/ringfall/meta/sortie";
import { DEFENCE_SPOT_TABLE } from "../src/ringfall/meta/defence-spots-table";
import type { DefenceLayout } from "../src/ringfall/meta/defence-layout";
import type { Neighbour } from "../src/ringfall/meta/neighbours";
import type { PoiHold } from "../src/ringfall/sim/holds";

const OWNER = "ai-TEST1";
const TARGET: NodeId = "waterworks";

const sortie = (id: NodeId = TARGET, factory = 2, aid = 2): State =>
  newRun(31, starterKit(), "reservoir", { sortie: { id, owner: OWNER, factory, aid, N: 30, M: 10 } });

/** Steps `s` idle for up to `limit` seconds (or until `done`), the player kept alive where it stands; the events seen. */
function run(s: State, limit: number, hold = true, done: () => boolean = () => false): string[] {
  const seen: string[] = [];
  const spot = { ...s.player.pos };
  for (let i = 0; i < limit / TICK && s.phase === "play"; i++) {
    step(s, idleInput(), false);
    for (const e of s.events) seen.push(e.t);
    if (hold) s.player.pos = { ...spot };
    s.player.hp = 1e7;
    if (done()) break;
  }
  return seen;
}

function parts(): { name: string; err: string | null; line: string }[] {
  const out: { name: string; err: string | null; line: string }[] = [];
  const poi = poiIndex(TARGET);
  const node = nodeIndex(TARGET);
  const depot = DEPOTS[depotIndex(TARGET)];

  // start
  {
    const s = sortie();
    const d = dist2d(s.player.pos, depot);
    const err =
      s.region !== poiRegion(TARGET).id
        ? `region ${s.region}, not the holding's ${poiRegion(TARGET).id}`
        : d > DEPOT.back + 1
          ? `starts ${d.toFixed(1)} m from the holding's depot`
          : !s.depots[depotIndex(TARGET)]
            ? "the holding's depot is off"
            : s.found.length
              ? `learns ways in ${s.found.join(",")}`
              : !s.sortie || s.sortie.node !== node
                ? "no sortie on the state"
                : null;
    out.push({ name: "start", err, line: `${d.toFixed(1)} m from the depot, region ${s.region}` });
  }

  // alone
  {
    const s = sortie(TARGET, 2, 5);
    const want = defenceKinds(2).length + DEFENCE_AID;
    const core = NODES[node].core;
    const far = s.enemies.filter((e) => dist2d(e.pos, core) > 12);
    const notRival = s.enemies.filter((e) => e.rival !== OWNER);
    const timers = [s.reinforceT].filter((t) => Number.isFinite(t));
    const err =
      s.enemies.length !== want
        ? `${s.enemies.length} robots stand, not the owner's ${want}`
        : far.length
          ? `${far.length} robots stand off the core`
          : notRival.length
            ? `${notRival.length} robots are not the owner's`
            : s.parties.length
              ? `${s.parties.length} hunting parties`
              : timers.length
                ? "reinforcement or raider clocks run"
                : null;
    // A minute on: nothing more has come.
    const before = s.enemies.length;
    const seen = run(s, 60);
    const clears = seen.filter((t) => t === "poiClear" || t === "titanDown").length;
    const later =
      s.enemies.length > before
        ? `${s.enemies.length - before} more robots came in a minute`
        : clears || s.stats.cleared.length
          ? `${clears} clear events, ${s.stats.cleared.length} POIs counted cleared with the defence standing`
          : null;
    out.push({ name: "alone", err: err ?? later, line: `${s.enemies.length} robots (${defenceKinds(2).join("+")} +${DEFENCE_AID} grunts), parties ${s.parties.length}` });
  }

  // bins
  {
    const s = sortie();
    const elsewhere = s.bins.filter((b) => b.poi !== poi);
    const own = POIS[poi].bins.length;
    const err = elsewhere.length ? `${elsewhere.length} bins of other POIs` : s.bins.length !== own ? `${s.bins.length} bins, not the holding's ${own}` : null;
    out.push({ name: "bins", err, line: `${s.bins.length} bins, ${s.loot.length} floor loot` });
  }

  // core
  {
    const s = sortie();
    const ok = capturable(s, node);
    const others = NODES.filter((_, i) => i !== node && capturable(s, i)).length;
    // The defence gone, the player on the core: the capture fills with no siege.
    s.enemies = [];
    const core = NODES[node].core;
    s.player.pos = { x: core.x + 2, y: core.y, z: core.z };
    useCore(s, node);
    const seen = run(s, FRONT.capture + 10, true, () => s.nodes[node] === "own");
    const siege = seen.filter((t) => t === "siegeWarn" || t === "siegeLand").length;
    const title = objectiveSteps(s).title;
    const err = !ok
      ? "the holding's core is not capturable"
      : others
        ? `${others} other cores capturable`
        : s.nodes[node] !== "own"
          ? "the core was not taken"
          : siege
            ? `${siege} siege events`
            : !s.stats.captured.includes(TARGET)
              ? "the capture is not counted"
              : !title.includes("攻める")
                ? `objective "${title}"`
                : // (The capture begun here is started outside a tick, so only its end is marked.)
                  !s.replay?.marks.some((m) => m.k === "taken")
                  ? `the record's marks ${s.replay?.marks.map((m) => m.k).join(",") ?? "none"}`
                  : null;
    out.push({ name: "core", err, line: `taken at ${Math.round(s.time)} s, siege events ${siege}, objective "${title}"` });
  }

  // back: the core taken, the clock cut to a minute, and the use key there goes back at once (not under fire)
  {
    const s = sortie();
    const foe = sortie().enemies[0];
    s.enemies = [];
    const core = NODES[node].core;
    s.player.pos = { x: core.x + 2, y: core.y, z: core.z };
    useCore(s, node);
    run(s, FRONT.capture + 10, true, () => s.nodes[node] === "own");
    const left = s.sortie!.end - s.time;
    // A robot fighting the player near: no way back offered, and the use key does nothing.
    foe.aware = "engaged";
    foe.pos = { x: core.x + 12, y: core.y, z: core.z };
    s.enemies = [foe];
    const underFire = useTarget(s)?.kind === "back";
    step(s, { ...idleInput(), interact: true }, false);
    const stayed = s.phase === "play";
    s.enemies = [];
    const offered = useTarget(s)?.kind === "back";
    step(s, { ...idleInput(), interact: true }, false);
    const seen = s.events.map((e) => e.t);
    const err =
      s.nodes[node] !== "own"
        ? "the core was not taken"
        : left > SORTIE.after + TICK
          ? `${Math.round(left)} s left after the capture, not ${SORTIE.after}`
          : underFire || !stayed
            ? "went back with a robot fighting the player near"
            : !offered
              ? "no way back at the core taken"
              : s.phase !== "done" || s.outcome !== "extracted" || !seen.includes("sortieBack")
                ? `the use key at the core: phase ${s.phase} outcome ${s.outcome}`
                : null;
    out.push({ name: "back", err, line: `${Math.round(left)} s left once the core is taken, back at once by the use key at ${Math.round(s.time)} s` });
  }

  // time
  {
    const s = sortie();
    s.enemies = [];
    const seen = run(s, SORTIE.time + 5);
    const t = Math.round(s.time);
    const err = s.phase !== "done" || s.outcome !== "extracted" ? `phase ${s.phase} outcome ${s.outcome} at ${t} s` : !seen.includes("sortieUp") ? "no sortieUp" : Math.abs(t - SORTIE.time) > 1 ? `ended at ${t} s` : null;
    out.push({ name: "time", err, line: `ended at ${t} s, ${s.outcome}` });

    // The record of the whole sortie: a point every few seconds to its end, the end marked, small enough to send.
    const rec = s.replay;
    const size = JSON.stringify(rec ?? {}).length;
    const points = rec ? rec.path.length / 2 : 0;
    const want = Math.min(REPLAY.points, Math.floor(SORTIE.time / REPLAY.every) + 1);
    const err3 = !rec
      ? "no record"
      : rec.node !== TARGET
        ? `the record's node ${rec.node}`
        : Math.abs(points - want) > 1
          ? `${points} points, not ${want}`
          : rec.marks.at(-1)?.k !== "end"
            ? "the end is not marked"
            : size > 2400
              ? `${size} characters`
              : JSON.stringify(parseReplay(JSON.parse(JSON.stringify(rec)), [TARGET])) !== JSON.stringify(rec)
                ? "the record does not read back"
                : null;
    out.push({ name: "record", err: err3, line: `${points} points, ${rec?.marks.length ?? 0} marks, ${size} characters` });

    const w = sortie();
    w.enemies = [];
    const core = NODES[node].core;
    // Out past the leave line, away from the core.
    const dx = depot.x - core.x;
    const dz = depot.z - core.z;
    const l = Math.hypot(dx, dz) || 1;
    const r = w.sortie!.leave + 5;
    const x = core.x + (dx / l) * r;
    const z = core.z + (dz / l) * r;
    const inside = { ...w.player.pos };
    w.player.pos = { x, y: w.player.pos.y, z };
    // A moment out of its ground does not end it (`SORTIE.grace`), and coming back in calls the count off.
    run(w, 2);
    const stayed = w.phase === "play" && w.sortie!.out > 0;
    w.player.pos = { ...inside };
    run(w, 1);
    const reset = w.phase === "play" && w.sortie!.out === 0;
    w.player.pos = { x, y: w.player.pos.y, z };
    const left = run(w, SORTIE.grace + 1);
    const err2 = !stayed ? "a step out of its ground ended it at once" : !reset ? "coming back in did not call the count off" : w.outcome !== "extracted" || !left.includes("sortieLeft") ? `walking off: outcome ${w.outcome}` : null;
    out.push({ name: "leave", err: err2, line: `leave line ${Math.round(w.sortie!.leave)} m from the core, ${SORTIE.grace} s out of it to end` });
  }

  // owner: the owner's layout goes to their island, comes back in its view, and the sortie stands it (defence-layout.md 作る順 2)
  {
    const id: NodeId = "powerplant";
    const owner = { id: "0f8fad5b-d9cb-469f-a165-70867728950e", name: "ねこ" };
    const code = "K7M2QX";
    const t0 = Date.UTC(2026, 10, 1);
    const st = islandOp(null, { t: "claim", player: owner, code }, t0).state!;
    const layout: DefenceLayout = ["turret", "grunt", null, null, null, "heavy"];
    const holds: PoiHold[] = NODE_IDS.map((n) => (n === id ? "own" : "foe"));
    islandOp(st, { t: "report", player: owner, holds, retaken: [], factory: 6, day: 3 }, t0);
    islandOp(st, { t: "layout", player: owner, layouts: { [id]: layout } }, t0);
    const view = parseView(JSON.parse(JSON.stringify(islandOp(st, { t: "view" }, t0 + 5 * 86_400_000).body)));
    const n: Neighbour = { code, name: owner.name, held: 1, total: NODES.length, day: 3, slot: 1, trophies: 1000, factory: 6 };
    const target = view ? sortieTargets([n], 0, 3, 1000, [], { [code]: holdingsOf(view) }).find((t) => t.id === id) : undefined;
    const s = target ? newRun(5, starterKit(), poiRegion(id).id, { sortie: sortieStart(target) }) : null;
    const plain = target ? newRun(5, starterKit(), poiRegion(id).id, { sortie: { ...sortieStart(target), layout: undefined } }) : null;
    const spot = DEFENCE_SPOT_TABLE[id]?.[0];
    const turret = s?.enemies.find((e) => e.post);
    const off = turret && spot ? dist2d(turret.pos, spot) : NaN;
    const err = !view
      ? "the island's view does not read"
      : view.nodes.find((x) => x.id === id)?.layout?.join() !== layout.join()
        ? "the view does not carry the owner's layout"
        : !target?.layout
          ? "the 攻める list lost the owner's layout"
          : !turret
            ? "no turret stands where the owner put one"
            : !(off < 3)
              ? `the turret stands ${off.toFixed(1)} m from its place`
              : plain?.enemies.some((e) => e.post)
                ? "a turret stands with no layout"
                : null;
    out.push({ name: "owner", err, line: `${id}: layout ${target?.layout?.map((p) => p ?? "-").join(",") ?? "-"}, turret ${Number.isFinite(off) ? off.toFixed(1) : "-"} m from its place` });
  }

  // none
  {
    const s = newRun(31, starterKit(), "reservoir");
    const err = s.sortie !== null ? "a plain raid has a sortie" : s.replay !== null ? "a plain raid keeps a record" : s.enemies.length < 40 ? `a plain raid stands ${s.enemies.length} robots` : null;
    out.push({ name: "none", err, line: `plain raid: ${s.enemies.length} robots, ${s.bins.length} bins` });
  }
  return out;
}

export function checkSortie(): string | null {
  for (const p of parts()) if (p.err) return `sortie ${p.name}: ${p.err}`;
  return null;
}

if (process.argv[1]?.endsWith("ringfall-sortie.ts")) {
  let bad = 0;
  for (const p of parts()) {
    console.log(`${p.err ? "FAIL" : "ok  "} ${p.name.padEnd(6)} ${p.line}${p.err ? ` — ${p.err}` : ""}`);
    if (p.err) bad++;
  }
  process.exit(bad ? 1 : 0);
}
