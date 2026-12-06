/**
 * Gate 2 for RINGFALL: bots of three skills play the whole run headless, starting in
 * each region in turn. Fails if any run does not finish, or if an invariant breaks (NaN,
 * a body inside a box, an enemy outside the world). Prints the tables kept in
 * docs/ringfall/balance.md, one per region.
 *
 *   npm run sim:ringfall -- [runsPerSkillAndRegion] [region]
 *
 * After the tables, the hideout's pacing replays them through the meta, and the island campaign
 * plays a month per skill on one profile with the island carried (scripts/ringfall-campaign.ts).
 *
 * With a region id after the count, only that region's table is played. The tables' raids
 * are played in one worker process per core, and the campaign's months in a worker each beside
 * them; RINGFALL_SIM_JOBS or `--jobs N` sets how many workers play the tables (1 plays
 * everything in this process, in turn). With neither set, workers follow physical cores
 * (scripts/ringfall-parallelism.ts), not logical threads.
 *
 * Opt-in (default unchanged — fixed N, same seeds and table lines):
 *   --stop / RINGFALL_SIM_STOP=1 — sequential stopping per region×skill (docs/ringfall/balance.md)
 *   --compare / RINGFALL_SIM_COMPARE=1 — CRN A/B with optional --patch PATH=VALUE
 */
import "./ringfall-terrain-store";
import { BUILD, FRONT, ROOT, STRENGTH, ALLY, BAG, DEPOT, ELITE, HOME, ENEMIES, HEALS, NOISE, PACK, PARTY, PLATE, PLAYER, RAIDERS, REINFORCE, SEARCH, SHIP_WAVES, SIGHT, STAGGER, TACTICAL, TICK, VALUABLES, VAULT, WEAPONS, WORLD } from "../src/ringfall/sim/config";
import { engageSquad, makeNoise } from "../src/ringfall/sim/awareness";
import { spawnEnemy } from "../src/ringfall/sim/enemies";
import { COVERS } from "../src/ringfall/sim/cover";
import { ENEMIES as KINDS, type EnemyKind, type Rarity } from "../src/ringfall/sim/config";
import { NET_EDGE, NODES, FRONT_LINKS, nodeIndex, TIER, type NodeId, BOXES, CAMP, DECKS, DEPOTS, depotIndex, ENTRIES, entryOf, EXTRA_BINS, EXTRACTS, inCamp, PACKS, PARTY_STOPS, POIS, poiIndex, poiRegion, REGIONS, regionHere, regionOf, ROAMERS, STOPS, type PoiId, type RegionId, type Squad } from "../src/ringfall/sim/map";
import { campSpotAt, newCamp, outOfCamp, stepCamp, walkOut } from "../src/ringfall/sim/camp";
import { inArea, POI_AT } from "../src/ringfall/sim/areas";
import { findPath } from "../src/ringfall/sim/nav";
import { fieldTo, fieldsBuilt, onMainGround, routeLength } from "../src/ringfall/sim/hunt";
import { collide, dist2d, groundAt, inWorld, los, solidAt } from "../src/ringfall/sim/geom";
import { baseLevel, checkBetweenApart, checkTerrainIndex, CONTROL_RING, floorLevel, highGround, landAt, LEVEL, offLowGround, offshore, steepAt, surfaceAt, terrainHeight } from "../src/ringfall/sim/terrain";
import { SKILLS } from "../src/ringfall/sim/bot";
import { callLeft, cellOf, decodeSeen, encodeSeen, starterKit, idleInput, newRun, type Enemy, type GameEvent, type State } from "../src/ringfall/sim/state";
import { step } from "../src/ringfall/sim/step";
import { hurtPlayer } from "../src/ringfall/sim/player";
import { hurtAlly, placeAlly } from "../src/ringfall/sim/ally";
import { haulAndSentWorth } from "../src/ringfall/sim/results";
import { SHIP_SQUAD, bagLoad, bagUsed, makeRoom, useTarget } from "../src/ringfall/sim/world";
import { bodyCenter, damageEnemy, eyePos, fireRay, magSize, robotGear, weakPoint } from "../src/ringfall/sim/combat";
import { lookAngles } from "../src/ringfall/sim/geom";
import { forward } from "../src/ringfall/sim/state";
import { factoryAt, finishBuild } from "../src/ringfall/meta/building";
import { awayAttackSteps } from "../src/ringfall/meta/away-attacks";
import { ammoShort, buyAmmo, fillAmmo, settleSortie, shortfall, build, buildBuying, buildFactory, buy, canBuild, emptyLoadout, fitsStart, healRoom, isStarter, issuedHeals, FIRST_ENTRY, newProfile, parseProfile, bestFitValuables, price, sell, sellPrice, sellRes, addRes, settle, shortPrice, buyPrice, stashUsed, takeKit, wares, withStarters, type Gear, type Item, type Profile } from "../src/ringfall/meta/profile";
import { rivalHold } from "../src/ringfall/sim/holds";
import { emptyHideout, hideoutDone, maxLevel, MODULES, poisWith, sources, stashCap } from "../src/ringfall/meta/hideout";
import { BIN_VALUABLES, CONQUEST, CORE, COUNTER, FACTORY, MOMENTUM, FACTORY_TOP, HIDEOUT, VAULT, type ValuableKind } from "../src/ringfall/sim/config";
import { blankIsland, islandHolds, applyRaid, holds, playerNodes, type RaidDay } from "../src/ringfall/meta/island";
import { ROUTE_SHORES } from "../src/ringfall/meta/neighbours";
import { binHolds, garrison, isVaultGuard } from "../src/ringfall/sim/island";
import { kill } from "../src/ringfall/sim/combat";
import { AMMO, META } from "../src/ringfall/sim/config";
import { fireRange } from "../src/ringfall/sim/awareness";
import { nextSeed } from "../src/ringfall/meta/profile";
import { raidDay, unfreeable } from "../src/ringfall/meta/island";
import { MOD, MOD_KINDS, MOD_START, MODS, type ModKind } from "../src/ringfall/sim/config";
import { CLIMB } from "../src/ringfall/sim/config";
import { binMod, robotMod } from "../src/ringfall/sim/mods";
import { Bot } from "../src/ringfall/sim/bot";
import { searchFor } from "../src/ringfall/sim/world";
import { healTime, tacticalCooldown } from "../src/ringfall/sim/player";
import { helpTime, reviveTime } from "../src/ringfall/sim/ally";
import { shoot } from "../src/ringfall/sim/combat";
import { analyse, factoryNeeded, recallLoadout, wanted } from "../src/ringfall/meta/profile";
import { raidClock, strengthFor } from "../src/ringfall/sim/state";
import { pacing, type Pool } from "./ringfall-pacing";
import { movementLines } from "./ringfall-movement";
import { duelLines } from "./ringfall-duel";
import { checkSupport } from "./ringfall-support";
import { checkSortie } from "./ringfall-sortie";
import { checkDefenceLayout } from "./ringfall-defence-layout";
import { checkAwayFight } from "./ringfall-away-fight";
import { checkSortieSettle } from "./ringfall-sortie-settle";
import { checkJump } from "./ringfall-jump";
import { checkScatterApart, MOBILES, OUTPOST_SITES, SCATTER_AREAS, scatterPrints } from "../src/ringfall/sim/map";
import { capturable, enemyNodes, frontNodes, garrisonOf, momentum, NEIGHBOURS, siegeWaves, takeNode, useCore, type NodeHold } from "../src/ringfall/sim/front";
import { departNow, factoryMax, factoryRarity, finishBattle, heldUnlocks, nodePoint } from "../src/ringfall/sim/battle";
import { departDepots, shopRarity } from "../src/ringfall/meta/island";
import { rootingLeft, rootLeft, rootsLeft, settleRoots } from "../src/ringfall/meta/rooting";
import { BIN_GEAR } from "../src/ringfall/sim/config";
import { currentStep, huntSpot, objectiveSteps } from "../src/ringfall/sim/objective";
import { beatOf, mobileWalk, placeMobile } from "../src/ringfall/sim/factions";
import { interceptSpot } from "../src/ringfall/sim/awareness";
import { campaignLines, campaigns, DAYS } from "./ringfall-campaign";
import { playTable, summarize, type RaidResult, type TableResult } from "./ringfall-table";
import type { RaidJob } from "./ringfall-table-worker";
import { parseSimFlags } from "./ringfall-sim-flags";
import { playTablesStopping, stopReportLines } from "./ringfall-stop-play";
import { compareReportLines, runCompare } from "./ringfall-compare";
import { fork, type ChildProcess } from "node:child_process";
import { writeFileSync } from "node:fs";
import { setPriority } from "node:os";
import { fileURLToPath } from "node:url";
import { defaultSimJobs } from "./ringfall-parallelism";

const flags = parseSimFlags(process.argv.slice(2));
const runs = flags.runs;
const only = flags.only;
const jobsOpt = flags.jobsOpt;
/**
 * The regions whose raids take longest to play, longest first: the reservoir's (about 20 s of a
 * core each), the machine city's (about 13 s), the harbor's (about 7 s), then the launch
 * site's. Others go last.
 */
const LONGEST_FIRST: RegionId[] = ["reservoir", "city", "harbor", "launch"];

/**
 * The tables (region × skill) are independent and each raid is fixed by its seed, so with
 * more than one job their raids are played in worker processes, started here so they run
 * while the checks below do. Raids rather than whole tables go to the workers: a table of
 * long raids would otherwise keep one worker busy long after the others ran out of work.
 * The results are printed in table order, the same as when played in turn.
 *
 * Sequential stopping (`--stop`) and CRN compare (`--compare`) skip this eager queue: stopping
 * schedules batches as CIs allow, and compare plays one region×skill pair after the checks.
 */
const jobs = Math.max(1, Number(jobsOpt ?? process.env.RINGFALL_SIM_JOBS ?? defaultSimJobs()) || 1);
/*
 * The island campaign does not use the tables' raids, and each skill's month is a chain of raids
 * played one after another, the longest single piece of the gate. With workers, its months start
 * now, beside the tables, and the tables' workers run at a lower priority: the months get the
 * cores they need and the tables' raids, short pieces, fill the rest. The campaign table is
 * still printed last.
 */
const months = jobs > 1 && runs > 0 && !only && !flags.compare && !flags.stop ? campaigns(DAYS, SKILLS.length) : null;
// A month that fails is reported where its table is printed, not when it fails.
months?.catch(() => {});
const TABLES = REGIONS.filter((r) => !only || r.id === only).flatMap((r) => SKILLS.map((k) => ({ region: r.id, skill: k.name })));
const tableIndex = (region: RegionId, skill: string) => TABLES.findIndex((t) => t.region === region && t.skill === skill);
const tables: (() => Promise<TableResult>)[] =
  flags.compare || flags.stop
    ? []
    : jobs === 1
      ? TABLES.map((t) => async () => playTable(t.region, t.skill, runs))
      : playInWorkers(Math.min(jobs, TABLES.length * Math.max(runs, 1)));

function playInWorkers(n: number): (() => Promise<TableResult>)[] {
  const raids = TABLES.map(() => Array.from({ length: runs }, () => Promise.withResolvers<RaidResult>()));
  // The longest raids first, so the last to finish are short ones and no worker is left
  // playing alone at the end: the regions by the length of their raids (`LONGEST_FIRST`),
  // raid by raid across each region's tables.
  const queue: RaidJob[] = [];
  const regions = [...new Set(TABLES.map((t) => t.region))];
  const rank = (r: RegionId) => (LONGEST_FIRST.includes(r) ? LONGEST_FIRST.indexOf(r) : LONGEST_FIRST.length);
  regions.sort((a, b) => rank(a) - rank(b));
  for (const region of regions)
    for (let r = 0; r < runs; r++) TABLES.forEach((t, i) => t.region === region && queue.push({ i, r, region: t.region, skill: t.skill }));
  let next = 0;
  const workers: ChildProcess[] = [];
  // A worker only notices the gate has gone once its raid is played, which takes a minute;
  // a gate that exits early (a failed check) stops them now.
  process.on("exit", () => {
    for (const w of workers) w.kill();
  });
  // A worker that dies with raids unplayed fails the gate at once: its raids would never come.
  const crash = (why: string) => {
    console.error(`sim worker failed: ${why}`);
    process.exit(1);
  };
  for (let k = 0; k < n; k++) {
    const w = fork(fileURLToPath(new URL("./ringfall-table-worker.ts", import.meta.url)), { serialization: "advanced" });
    workers.push(w);
    if (months && w.pid !== undefined) {
      try {
        setPriority(w.pid, 10);
      } catch {
        // Without the lower priority the tables only share the cores evenly with the months.
      }
    }
    let playing: RaidJob | null = null;
    const give = () => {
      if (next < queue.length) w.send((playing = queue[next++]) satisfies RaidJob);
      else w.disconnect();
    };
    w.on("message", (m: { i: number; r: number; result: RaidResult }) => {
      raids[m.i][m.r].resolve(m.result);
      playing = null;
      give();
    });
    w.on("error", (err) => crash(String(err)));
    w.on("exit", (code, signal) => {
      if (playing) crash(`it exited (${signal ?? `code ${code}`}) while playing ${playing.region} ${playing.skill}#${playing.r}`);
    });
    give();
  }
  return TABLES.map((t, i) => async () => summarize(t.region, t.skill, await Promise.all(raids[i].map((d) => d.promise))));
}

/** The POIs' places in `POIS`, for scenarios that set up a run's state by hand. */
const SUPPLY = poiIndex("supply");
const QUARRY = poiIndex("quarry");
const RELAY = poiIndex("relay");
const PAD = poiIndex("pad");

/** Static layout check: every authored point must be standable, not inside a wall. */
function checkLayout(): string[] {
  const bad: string[] = [];
  // Without a height a point stands on the ground its area was built to (a yard's, a crater's rim).
  const point = (what: string, x: number, z: number, y = baseLevel(x, z)) => {
    const g = groundAt(x, z, 0.3, y + 0.3);
    if (Math.abs(g - y) > 0.3) bad.push(`${what} at ${x},${z} expects floor ${y}, finds ${g.toFixed(2)}`);
    for (const h of [0.3, 1.0, 1.6]) if (solidAt(x, g + h, z)) bad.push(`${what} at ${x},${z} is inside a box (height ${h})`);
  };
  // Robots stand exactly where they are placed (walkers), and patrols run over open ground.
  const squad = (what: string, sq: Squad) => {
    for (const m of sq.members) if (m.kind !== "drone") point(`${what} ${m.kind}`, m.x, m.z, m.y);
    for (const w of sq.patrol ?? []) if (sq.members.some((m) => m.kind !== "drone")) point(`${what} patrol`, w.x, w.z);
  };
  POIS.forEach((p, i) => {
    point(`POI ${i} entry`, p.entry.x, p.entry.z);
    p.bins.forEach((b) => point(`POI ${i} bin`, b.x, b.z, b.y));
    // Each thing of its stock goes into one of its plain bins, never the vault.
    for (const k of p.stock) if (!p.bins[k.bin] || p.bins[k.bin].vault) bad.push(`POI ${i} stock: bin ${k.bin} is no plain bin`);
    p.squads.forEach((sq) => squad(`POI ${i} ${sq.name}`, sq));
    if (p.carePackage) point(`POI ${i} care package`, p.carePackage.x, p.carePackage.z);
  });
  EXTRA_BINS.forEach((b) => point("extra bin", b.x, b.z, b.y));
  for (const e of ENTRIES) point(`entry ${e.id}`, e.x, e.z);
  for (const d of DEPOTS) {
    point(`depot ${d.poi}`, d.x, d.z, d.y);
    // A raid started there begins `DEPOT.back` behind it.
    point(`depot ${d.poi} start`, +(d.x - Math.sin(d.yaw) * DEPOT.back).toFixed(2), +(d.z + Math.cos(d.yaw) * DEPOT.back).toFixed(2), d.y);
  }
  ROAMERS.forEach((sq) => squad(`roamer ${sq.name}`, sq));
  // Each walk (`MOBILES`) runs from node to node over the main ground of its region: its nodes stand
  // on the floor, every point of its walk is on the ground a walker's field covers, and no step of it
  // is longer than a few cells (each leg found a way). A beat's squad stands in its POI's garrison.
  for (const m of MOBILES) {
    for (const [x, z] of m.nodes) {
      // A node lies on the open ground between the areas, not on an area's pressed floor: on the ground as it lies.
      point(`walk ${m.name} node`, x, z, terrainHeight(x, z));
      if (regionHere({ x, z }).id !== m.region) bad.push(`walk ${m.name}: node ${x},${z} lies in ${regionHere({ x, z }).id}, not ${m.region}`);
    }
    const walk = mobileWalk(m);
    walk.forEach((q, i) => {
      if (!onMainGround(q.x, q.z)) bad.push(`walk ${m.name}: point ${q.x.toFixed(0)},${q.z.toFixed(0)} is off the main ground`);
      const next = walk[(i + 1) % walk.length];
      if (dist2d(q, next) > 14) bad.push(`walk ${m.name}: a step of ${dist2d(q, next).toFixed(0)} m from ${q.x.toFixed(0)},${q.z.toFixed(0)} (no way between its nodes)`);
    });
    if (m.from && !POIS[poiIndex(m.from.poi)].squads.some((sq) => sq.name === m.from!.squad && !isVaultGuard(sq))) bad.push(`walk ${m.name}: ${m.from.poi} has no squad ${m.from.squad} to walk it (or it is the vault guard)`);
    if (!m.from && !m.members?.length) bad.push(`walk ${m.name}: no members`);
  }
  // Every outpost's guards stand on its floor (they are among ROAMERS).
  for (const o of OUTPOST_SITES) if (!ROAMERS.some((sq) => sq.name === o.guard)) bad.push(`outpost ${o.id}: no guard squad ${o.guard}`);
  // Hunting parties stand at their stops on the ground their field covers; drone packs fly their
  // loops over the land, never across a POI's own ground.
  for (const r of REGIONS)
    for (const q of PARTY_STOPS[r.id]) {
      point(`party stop ${q.name}`, q.x, q.z);
      if (!onMainGround(q.x, q.z) || regionHere(q).id !== r.id) bad.push(`party stop ${q.name} is off the walkable ground or nearer another region's POIs`);
    }
  for (const sq of PACKS) {
    const loop = sq.patrol ?? [];
    if (loop.length < 2 || sq.members.some((m) => m.kind !== "drone")) bad.push(`pack ${sq.name}: not a loop of drones`);
    loop.forEach((a, i) => {
      const b = loop[(i + 1) % loop.length];
      if (!inWorld(a.x, a.z, 5) || offshore(a.x, a.z) > -5) bad.push(`pack ${sq.name} waypoint ${a.x},${a.z} is off the land`);
      for (const poi of POIS) {
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const t = Math.max(0, Math.min(1, ((poi.x - a.x) * dx + (poi.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
        if (Math.hypot(a.x + dx * t - poi.x, a.z + dz * t - poi.z) < poi.trigger) bad.push(`pack ${sq.name} flies over ${poi.name} between ${a.x},${a.z} and ${b.x},${b.z}`);
      }
    });
  }
  // An extract is used standing on whatever is highest there (the pad, a rock top), as the game checks it.
  for (const x of EXTRACTS) point(`extract ${x.id}`, x.x, x.z, groundAt(x.x, x.z, 0.4, 99));
  // The camp: where the player wakes, the gate from both sides, and somewhere to stand in reach of each station and the truck.
  point("camp wake", CAMP.wake.x, CAMP.wake.z, CAMP.y);
  const gx = (CAMP.gate.x0 + CAMP.gate.x1) / 2;
  point("camp gate inside", gx, CAMP.gate.z + 2, CAMP.y);
  point("camp gate outside", gx, CAMP.gate.z - 3, terrainHeight(gx, CAMP.gate.z - 3));
  for (const c of CAMP.spots) {
    let found = false;
    for (let a = 0; a < Math.PI * 2 && !found; a += Math.PI / 16)
      for (const d of [c.reach - 0.3, c.reach - 0.8]) {
        const x = c.x + Math.sin(a) * d;
        const z = c.z + Math.cos(a) * d;
        const g = groundAt(x, z, 0.4, CAMP.y + 0.3);
        if (Math.abs(g - CAMP.y) < 0.05 && !collide({ x, y: g, z }, 0.45) && campSpotAt({ x, z })?.id === c.id) found = true;
      }
    if (!found) bad.push(`camp ${c.id}: no place to stand in its reach`);
  }
  return bad;
}

const layout = checkLayout();
if (layout.length) {
  console.error(layout.join("\n"));
  process.exit(1);
}
console.log(`layout ok: ${BOXES.length} boxes`);

// Each region's ground between and scattered cover come from that region alone: what is added to
// one region leaves every other region's cover as it was. The prints show which regions' cover moved.
for (const err of [checkBetweenApart(REGIONS.map((r) => ({ id: r.id, bounds: SCATTER_AREAS.find((a) => a.region === r.id)!, plant: r.label }))), checkScatterApart()]) {
  if (err) {
    console.error(err);
    process.exit(1);
  }
}
console.log(`cover apart by region: ${scatterPrints().join(", ")}`);

/** A wipe clears everything in the air; a projectile still in flight must not follow the player to the entry. */
function checkWipeClearsAir(): string | null {
  const s = newRun(5);
  s.enemies = [];
  // No teammate to pick the player up.
  s.ally.active = false;
  const p = s.player;
  // The landing pad, kept open for the titan, with nothing between the player and the projectiles.
  const x = POIS[PAD].x;
  const z = POIS[PAD].z;
  const g = terrainHeight(x, z);
  p.pos = { x, y: g, z };
  p.onGround = true;
  p.hp = 1;
  p.shield = 0;
  p.selfRevive = 0;
  s.orbs.push({ id: 900, pos: { x, y: g + 1.1, z: z + 0.3 }, vel: { x: 0, y: 0, z: -1 }, r: 0.4, dmg: 10, life: 5, homing: false });
  s.orbs.push({ id: 901, pos: { x, y: g + 3, z: z + 20 }, vel: { x: 0, y: 0, z: -5 }, r: 0.4, dmg: 10, life: 5, homing: true });
  s.waves.push({ x, z: z + 30, y: g, r: 3, hit: false });
  step(s, idleInput(), false);
  if (s.stats.wipes !== 1) return `wipe scenario: expected a wipe, got ${s.stats.wipes}`;
  if (s.orbs.length || s.waves.length) return `wipe scenario: ${s.orbs.length} orbs and ${s.waves.length} shockwaves survived the wipe`;
  return null;
}
/** The arc finishing the titan also takes its squad's drones; none of them may be killed twice. */
function checkArcOnTitan(): string | null {
  const s = newRun(5);
  s.phase = "play";
  const boss = s.enemies.filter((e) => e.poi === PAD);
  s.enemies = boss;
  const p = s.player;
  const pad = POIS[PAD];
  const g = terrainHeight(pad.x, pad.z);
  p.pos = { x: pad.x, y: g, z: pad.z + 6 };
  p.onGround = true;
  p.yaw = 0; // facing north, at the titan
  const titan = boss.find((e) => e.kind === "titan")!;
  titan.hp = 1;
  titan.shield = 0;
  // Its drones stand behind it, so the arc reaches the titan first.
  boss.filter((e) => e.kind === "drone").forEach((d, i) => {
    d.pos = { x: pad.x + (i ? 3 : -3), y: g + 3.4, z: pad.z - 18 };
    d.hp = 10; // low enough that a second hit from the arc would kill it again
    d.shield = 0;
  });
  const inp = idleInput();
  inp.tactical = true;
  step(s, inp, false);
  const kills = s.events.filter((e): e is Extract<GameEvent, { t: "kill" }> => e.t === "kill").map((e) => e.id);
  if (new Set(kills).size !== kills.length || s.stats.kills !== boss.length) return `arc scenario: kills ${JSON.stringify(kills)}, stats ${s.stats.kills} of ${boss.length}`;
  return null;
}
/** A kill with a gold weapon leaves its magazine full, the round that killed included. */
function checkGoldReload(): string | null {
  const s = newRun(5);
  s.phase = "play";
  const p = s.player;
  const pad = POIS[PAD];
  const g = terrainHeight(pad.x, pad.z);
  p.pos = { x: pad.x, y: g, z: pad.z + 6 };
  p.onGround = true;
  p.yaw = 0;
  p.pitch = 0;
  const target = s.enemies.find((e) => e.kind === "drone" && e.poi === PAD)!;
  s.enemies = [target];
  target.pos = { x: pad.x, y: g + 1.6, z: pad.z - 4 };
  target.hp = 1;
  target.shield = 0;
  const w = { kind: "lance" as const, rarity: 3 as const, mag: 4 };
  p.weapons = [w, null];
  p.slot = 0;
  const inp = idleInput();
  inp.fire = true;
  step(s, inp, false);
  if (s.stats.kills !== 1) return `gold reload scenario: expected a kill, got ${s.stats.kills}`;
  if (w.mag !== magSize(w)) return `gold reload scenario: magazine ${w.mag} of ${magSize(w)} after a kill`;
  return null;
}
/**
 * Rounds (docs/ringfall/ammo.md): a raid carries the issued ones and the base's up to a kind's cap,
 * a refill buys the base's up to it, a reload takes from what is carried and cannot start with none,
 * what is left comes home alive and is lost with a wipe, and a save keeps the count.
 */
function checkAmmo(): string | null {
  const p0 = newProfile();
  const bare = takeKit(p0, emptyLoadout());
  if (JSON.stringify(bare.kit.ammo) !== JSON.stringify(AMMO.issued)) return `ammo scenario: a profile with none took ${JSON.stringify(bare.kit.ammo)}`;
  const rich = { ...p0, cash: 100_000 };
  const filled = fillAmmo(rich, "light");
  if (!filled || filled.ammo.light !== AMMO.kinds.light.cap - AMMO.issued.light || ammoShort(filled, "light").n !== 0) return `ammo scenario: a refill left ${filled?.ammo.light}`;
  if (filled.cash !== rich.cash - (AMMO.kinds.light.cap - AMMO.issued.light) * AMMO.kinds.light.price) return "ammo scenario: a refill cost the wrong price";
  const packed = buyAmmo(filled, "light")!;
  const t = takeKit(packed, emptyLoadout());
  if (t.kit.ammo.light !== AMMO.kinds.light.cap || t.profile.ammo.light !== AMMO.kinds.light.pack) return `ammo scenario: a raid took ${t.kit.ammo.light} and left ${t.profile.ammo.light}`;
  if (fillAmmo({ ...p0, cash: 0 }, "heavy")) return "ammo scenario: a refill with no cash bought rounds";
  // Reloads take from what is carried.
  const s = newRun(5, t.kit);
  s.phase = "play";
  s.enemies = [];
  const pl = s.player;
  const w = { kind: "pike" as const, rarity: 0 as const, mag: 0 };
  pl.weapons = [w, null];
  pl.slot = 0;
  pl.ammo.light = 5;
  const inp = idleInput();
  inp.reload = true;
  for (let i = 0; i < 300; i++) step(s, i === 0 ? inp : idleInput(), false);
  if (w.mag !== 5 || pl.ammo.light !== 0) return `ammo scenario: a reload with 5 rounds left a magazine of ${w.mag} and ${pl.ammo.light} carried`;
  w.mag = 0;
  step(s, inp, false);
  if (pl.reload > 0) return "ammo scenario: a reload started with no rounds carried";
  // Home alive with what is left; nothing with a wipe.
  pl.ammo.heavy = 7;
  s.outcome = "extracted";
  const home = settle(t.profile, s).profile;
  if (home.ammo.heavy !== 7 || home.ammo.light !== AMMO.kinds.light.pack) return `ammo scenario: home alive with ${JSON.stringify(home.ammo)}`;
  s.outcome = "dead";
  const lost = settle(t.profile, s).profile;
  if (lost.ammo.heavy !== 0) return `ammo scenario: a wipe brought ${lost.ammo.heavy} heavy rounds home`;
  // A sortie set out on from a core settles only what it won: the rounds carried go back with the player to the raid.
  s.outcome = "extracted";
  const sortieHome = settleSortie(t.profile, s).profile;
  if (sortieHome.ammo.heavy !== 0 || sortieHome.ammo.light !== AMMO.kinds.light.pack) return `ammo scenario: a sortie banked ${JSON.stringify(sortieHome.ammo)}`;
  const again = parseProfile(JSON.parse(JSON.stringify(home)));
  if (JSON.stringify(again?.ammo) !== JSON.stringify(home.ammo)) return "ammo scenario: a save did not keep the rounds";
  if (JSON.stringify(parseProfile(JSON.parse(JSON.stringify({ ...home, v: 60 })))?.ammo) !== JSON.stringify({ light: 0, heavy: 0, shell: 0 })) return "ammo scenario: a v60 save loaded with rounds";
  return null;
}
/** The arc deals its damage as it is: facing bonuses (ambush, back) belong to weapon hits. */
function checkArcIgnoresFacing(): string | null {
  const s = newRun(5);
  s.phase = "play";
  const p = s.player;
  const pad = POIS[PAD];
  const g = terrainHeight(pad.x, pad.z);
  p.pos = { x: pad.x, y: g, z: pad.z + 6 };
  p.onGround = true;
  p.yaw = 0;
  const grunt = s.enemies.find((e) => e.kind === "grunt")!;
  s.enemies = [grunt];
  grunt.pos = { x: pad.x, y: g, z: pad.z - 4 };
  grunt.aware = "idle";
  const before = grunt.hp + grunt.shield;
  const inp = idleInput();
  inp.tactical = true;
  step(s, inp, false);
  const dealt = before - (grunt.hp + grunt.shield);
  if (Math.abs(dealt - TACTICAL.dmg) > 1e-6) return `arc facing scenario: an arc on an unaware grunt dealt ${dealt}, expected ${TACTICAL.dmg}`;
  return null;
}
/** A wipe ends the raid at once. */
function checkDeathEndsRaid(): string | null {
  const s = padRun();
  const p = s.player;
  p.haul = ["core", "circuit"];
  p.hp = 1;
  p.shield = 0;
  p.selfRevive = 0;
  hurtAlly(s, 999);
  hurtPlayer(s, 10, p.pos.x, p.pos.z);
  if (s.phase !== "done" || s.outcome !== "dead") return `death scenario: phase ${s.phase}, outcome ${s.outcome}`;
  return null;
}
/** Bleeding out while holding fire and jump ends the raid with nothing after "done" in that tick. */
function checkBleedoutWipe(): string | null {
  const s = padRun();
  const p = s.player;
  hurtAlly(s, 999);
  p.downed = TICK;
  p.awaitAlly = true;
  const press = idleInput();
  press.fire = true;
  press.jump = true;
  step(s, press, false);
  const end = s.events.findIndex((e) => e.t === "done");
  if (end < 0 || end !== s.events.length - 1 || s.outcome !== "dead") return `bleedout scenario: events ${s.events.map((e) => e.t).join(",")}`;
  return null;
}
/** Reinforcements beam in out of sight, at a distance, and come looking for the player. */
function checkReinforce(): string | null {
  const s = newRun(5);
  s.phase = "play";
  const p = s.player;
  const at = POIS[QUARRY].entry;
  p.pos = { x: at.x, y: groundAt(at.x, at.z, 0.4, 20), z: at.z };
  p.onGround = true;
  s.reinforceT = TICK;
  const before = s.enemies.length;
  step(s, idleInput(), false);
  const fresh = s.enemies.slice(before);
  const ev = s.events.find((e) => e.t === "reinforce");
  if (!ev || !fresh.length) return `reinforce scenario: ${fresh.length} robots, event ${!!ev}`;
  const eye = { x: p.pos.x, y: p.pos.y + 1.5, z: p.pos.z };
  const seen = fresh.filter((e) => los(eye, { x: e.pos.x, y: e.pos.y + ENEMIES[e.kind].bodyY, z: e.pos.z }));
  if (seen.length) return `reinforce scenario: ${seen.map((e) => e.kind).join(",")} beamed in where the player can see`;
  // Distances are walks along the ground (round cliffs, up ramps), as the squad goes.
  const walk = (e: { pos: { x: number; z: number } }) => routeLength(fieldTo(p.pos.x, p.pos.z)!, e.pos.x, e.pos.z);
  const d = walk(fresh[0]);
  if (d < REINFORCE.dist[0] - 5 || d > REINFORCE.dist[1] + 5 || fresh.some((e) => e.aware !== "alert" || !e.goal)) return `reinforce scenario: ${d.toFixed(0)} m away, not hunting`;
  // They keep closing in while the player moves on, instead of giving up at the first guess.
  p.iframes = 999;
  p.pos.x += 8;
  ticks(s, 30);
  const left = s.enemies.filter((e) => fresh.includes(e));
  const closest = Math.min(...left.map(walk));
  if (!(closest < d - 20)) return `reinforce scenario: still ${closest.toFixed(0)} m away after 30 s (spawned ${d.toFixed(0)} m away)`;
  return null;
}
/** Hunting two targets at once (the player and the teammate) builds each field once, not every tick. */
function checkFieldsReused(): string | null {
  const before = fieldsBuilt;
  for (let t = 0; t < 120; t++) {
    fieldTo(...inArea("supply", 0, -170));
    fieldTo(...inArea("supply", -12, -148));
  }
  const built = fieldsBuilt - before;
  return built > 2 ? `field cache scenario: ${built} fields built for 2 targets` : null;
}
/** A target running across the lakebed costs a field every few metres, not one per 2 m cell it enters. */
function checkFieldsFollowRunner(): string | null {
  const before = fieldsBuilt;
  for (let t = 0; t <= 40 * 60; t++) fieldTo(...inArea("heart", -20 + t * (40 / (40 * 60)), -15));
  const built = fieldsBuilt - before;
  return built > 8 ? `field cache scenario: ${built} fields built for a target running 40 m` : null;
}
/**
 * Hunting parties: a raid starts with `PARTY.count` in each region, each out of the player's sight
 * (or past `PARTY.seen`) and `PARTY.away` from them, at stops no other party has; every stop of a region is a walk from
 * every other; left alone, each walks from stop to stop and lingers at each, never held up on the
 * way; and one wiped out is replaced after `PARTY.respawn` seconds, beamed in by the same rule.
 */
function checkParties(): string | null {
  const hidden = (s: State, members: Enemy[]) => {
    const p = s.player.pos;
    const eye = { x: p.x, y: p.y + 1.5, z: p.z };
    return members.every((e) => dist2d(e.pos, p) >= PARTY.away - 4 && (dist2d(e.pos, p) > PARTY.seen || !los(eye, { x: e.pos.x, y: e.pos.y + KINDS[e.kind].bodyY, z: e.pos.z })));
  };
  const members = (s: State, squad: number) => s.enemies.filter((e) => e.squad === squad);
  for (const e of ENTRIES)
    for (const seed of [11, 222]) {
      const s = newRun(seed, starterKit(), e.region, { entry: e.id });
      for (const r of REGIONS) {
        const mine = s.parties.filter((q) => q.region === r.id);
        if (mine.length !== PARTY.count[r.id] || mine.some((q) => q.squad < 0)) return `party scenario: a raid at ${e.id} (seed ${seed}) started with ${mine.filter((q) => q.squad >= 0).length} parties in ${r.id}`;
        if (new Set(mine.map((q) => s.squads[q.squad].party!.stop)).size !== mine.length) return `party scenario: two parties of ${r.id} start at the same stop (seed ${seed})`;
        if (!mine.every((q) => hidden(s, members(s, q.squad)))) return `party scenario: a raid at ${e.id} (seed ${seed}) placed a party in sight or within ${PARTY.away} m`;
      }
    }
  for (const r of REGIONS)
    for (const to of PARTY_STOPS[r.id]) {
      const f = fieldTo(to.x, to.z);
      const cut = PARTY_STOPS[r.id].find((q) => !f || !Number.isFinite(routeLength(f, q.x, q.z)));
      if (cut) return `party scenario: no way on foot from ${cut.name} to ${to.name}`;
    }
  // Left alone (the player in the other region), each party goes round its stops.
  for (const seed of [3, 17])
    for (const r of REGIONS) {
      const s = newRun(seed, starterKit(), REGIONS.find((q) => q.id !== r.id)!.id);
      s.player.iframes = 1e9;
      s.reinforceT = 1e9;
      s.parties = s.parties.filter((q) => q.region === r.id);
      s.enemies = s.enemies.filter((e) => s.parties.some((q) => q.squad === e.squad));
      const arrivals = new Map<number, number>();
      const at = new Map<number, number>();
      const going = new Map(s.parties.map((q) => [q.squad, s.squads[q.squad].party!.stop]));
      for (let i = 0; i < 600 / TICK; i++) {
        step(s, idleInput(), false);
        for (const q of s.parties) {
          const trip = s.squads[q.squad].party!;
          if (trip.linger > 0 && at.get(q.squad) !== trip.stop) {
            at.set(q.squad, trip.stop);
            arrivals.set(q.squad, (arrivals.get(q.squad) ?? 0) + 1);
          }
          // Making for another stop before it lingered at the one it was going to: held up on the way.
          if (trip.stop !== going.get(q.squad) && at.get(q.squad) !== going.get(q.squad)) {
            const lead = s.enemies.find((e) => e.squad === q.squad)!;
            return `party scenario: a party of ${r.id} (seed ${seed}) was held up at ${lead.pos.x.toFixed(0)},${lead.pos.z.toFixed(0)} on its way to ${PARTY_STOPS[r.id][going.get(q.squad)!].name}`;
          }
          going.set(q.squad, trip.stop);
        }
      }
      for (const q of s.parties) if ((arrivals.get(q.squad) ?? 0) < 2) return `party scenario: a party of ${r.id} (seed ${seed}) reached ${arrivals.get(q.squad) ?? 0} stops in 600 s`;
    }
  // Wiped out, a party comes back after a while, out of sight and away from the player.
  const s = newRun(5);
  s.reinforceT = 1e9;
  s.player.iframes = 1e9;
  const slot = s.parties[0];
  const gone = slot.squad;
  s.enemies = s.enemies.filter((e) => e.squad !== gone);
  step(s, idleInput(), false);
  if (slot.squad !== -1 || slot.wait < PARTY.respawn[0] - 1 || slot.wait > PARTY.respawn[1]) return `party scenario: a wiped-out party left its slot at squad ${slot.squad}, ${slot.wait.toFixed(0)} s to wait`;
  ticks(s, slot.wait + 0.5);
  if (slot.squad < 0 || slot.squad === gone) return "party scenario: a wiped-out party was not replaced";
  const fresh = members(s, slot.squad);
  if (!fresh.length || !hidden(s, fresh) || !fresh.every((e) => e.mode === "spawning" || e.aware === "idle")) return "party scenario: a party's replacement beamed in where the player can see, or close by";
  return null;
}

/**
 * A drone pack notices the player from further than other drones: a pack drone `PACK.sight` - 5 m
 * off, facing the player across open ground, fights within a few seconds; a plain drone there
 * does not notice them.
 */
function checkPacks(): string | null {
  const notices = (pack: boolean) => {
    const s = padRun();
    s.ally.active = false;
    const p = s.player;
    const d = PACK.sight - 5;
    // Somewhere on the reservoir's open ground with a clear view to a drone hovering `d` m off.
    for (const [cx, cz] of [[-180, 190], [150, 170], [-60, 300], [200, 300]])
      for (let a = 0; a < 2 * Math.PI; a += Math.PI / 8) {
        const x = cx + Math.cos(a) * d;
        const z = cz + Math.sin(a) * d;
        const g = groundAt(cx, cz, 0.4, 99);
        if (steepAt(cx, cz) || g > terrainHeight(cx, cz) + 0.3) continue;
        const squad = s.squads.length;
        s.squads.push({ name: "test", poi: -1, patrol: [], leg: 0, engaged: false, roam: false, sinceSeen: 0, last: { x: 0, z: 0 }, pack, sight: pack ? PACK.sight : undefined });
        const yaw = Math.atan2(cx - x, -(cz - z));
        const e = spawnEnemy(s, "drone", x, z, -1, squad, { face: yaw });
        if (!los({ x: cx, y: g + 1.5, z: cz }, { x: e.pos.x, y: e.pos.y, z: e.pos.z }) || dist2d(e.pos, { x: cx, z: cz }) < d - 1) {
          s.enemies = [];
          s.squads.pop();
          continue;
        }
        p.pos = { x: cx, y: g, z: cz };
        p.onGround = true;
        p.iframes = 1e9;
        for (let i = 0; i < 6 / TICK; i++) {
          step(s, idleInput(), false);
          s.player.pos = { x: cx, y: g, z: cz };
          e.pos.x = x;
          e.pos.z = z;
          e.yaw = yaw;
        }
        return s.squads[squad].engaged;
      }
    return null;
  };
  const pack = notices(true);
  if (pack === null) return "pack scenario: no open ground with a view to test from";
  if (!pack) return `pack scenario: a pack drone ${PACK.sight - 5} m off did not notice the player in 6 s`;
  if (notices(false)) return `pack scenario: a plain drone noticed the player ${PACK.sight - 5} m off`;
  return null;
}

/** Places on the island a player waits in: the POI entries and the districts between them. */
const WAIT_SPOTS: [string, number, number][] = [
  ...POIS.map((p): [string, number, number] => [p.name, p.entry.x, p.entry.z]),
  ...STOPS.map((q): [string, number, number] => [q.name, q.x, q.z]),
];

/** Walking into the lakebed's walls for 10 s gets the player nowhere: a cliff is climbed by no one. */
function checkCliffsStop(): string | null {
  for (const [hx, hz, yaw] of [[-20, -20, -Math.PI / 2], [20, -30, Math.PI / 2], [0, -60, 0], [-10, 30, -Math.PI * 0.75]]) {
    const [x, z] = inArea("heart", hx, hz);
    const s = newRun(1);
    s.phase = "play";
    s.enemies = [];
    s.parties = [];
    s.reinforceT = 1e9;
    const p = s.player;
    p.pos = { x, y: groundAt(x, z, 0.4, 0), z };
    p.onGround = true;
    p.yaw = yaw;
    for (let t = 0; t < 600; t++) step(s, { ...idleInput(), moveZ: 1, sprint: true }, false);
    // The lakebed's mud banks rise over its floor, and a roof sticking out of one is climbed (`CLIMB`): what counts is that it never left the lakebed, nor stands higher than a roof over its ground.
    if (surfaceAt(p.pos.x, p.pos.z) !== "湖底" || p.pos.y > terrainHeight(p.pos.x, p.pos.z) + 5) return `cliff scenario: walking from ${x},${z} climbed to ${p.pos.y.toFixed(1)} m at ${p.pos.x.toFixed(0)},${p.pos.z.toFixed(0)} (${surfaceAt(p.pos.x, p.pos.z)})`;
  }
  return null;
}
/**
 * The control centre's ring (`CONTROL_RING`): the sand leaning on its tables (`against` in
 * LANDFORMS) leaves every face of the tables that are not climbed (all but the second and the fifth)
 * higher than `CLIMB.reach` and a margin over the ground at its foot, so a climb never takes them.
 */
function checkControlRing(): string | null {
  const [cx, cz] = POI_AT.control;
  const level = (x: number, z: number) => {
    const h = terrainHeight(cx + x, cz + z);
    return [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([a, b]) => Math.abs(terrainHeight(cx + x + a, cz + z + b) - h) < 1) ? h : NaN;
  };
  const near = (line: readonly (readonly [number, number])[], x: number, z: number) => {
    let d = Infinity;
    for (let k = 0; k + 1 < line.length; k++) {
      const [ax, az] = line[k], [bx, bz] = line[k + 1];
      const l2 = (bx - ax) ** 2 + (bz - az) ** 2;
      const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l2)) : 0;
      d = Math.min(d, Math.hypot(x - ax - t * (bx - ax), z - az - t * (bz - az)));
    }
    return d;
  };
  // A face is out of reach if a climb from the top of a jump (feet `jump² / 2g` over the sand) does
  // not reach it, with half a metre to spare.
  const reach = CLIMB.reach + PLAYER.jump ** 2 / (2 * WORLD.gravity) + 0.5;
  for (const [k, r] of CONTROL_RING.entries()) {
    if (k === 1 || k === 4) continue;
    const xs = r.line.map((p) => p[0]), zs = r.line.map((p) => p[1]);
    for (let x = Math.round(Math.min(...xs) - r.half - r.rough); x <= Math.max(...xs) + r.half + r.rough; x++)
      for (let z = Math.round(Math.min(...zs) - r.half - r.rough); z <= Math.max(...zs) + r.half + r.rough; z++) {
        const top = level(x, z);
        if (!(top > LEVEL.plateau + r.up - 0.5) || near(r.line, x, z) > r.half + r.rough) continue;
        for (let a = -3; a <= 3; a++)
          for (let b = -3; b <= 3; b++) {
            const g = a * a + b * b <= 9 ? level(x + a, z + b) : NaN;
            if (g < LEVEL.plateau + 7 && top - g < reach) return `control ring: table ${k + 1}'s face at ${x},${z} stands ${(top - g).toFixed(1)} m over the sand at its foot, within a climb`;
          }
      }
  }
  return null;
}
/**
 * No pit on the high ground next to walkable ground: a hollow with steep ground rising on
 * every side, which a body that drops off an edge into it can never leave.
 */
function checkNoPits(): string | null {
  const R = 1.5;
  const pits: string[] = [];
  for (let x = WORLD.x0 + 4; x < WORLD.x1 - 4; x += 1)
    for (let z = WORLD.z0 + 4; z < WORLD.z1 - 4; z += 1) {
      if (!offLowGround(x, z) || offshore(x, z) > 0) continue;
      const h = terrainHeight(x, z);
      // Higher on every side by more than a step: no way out on foot.
      let walled = true;
      for (let a = 0; a < 8 && walled; a++) {
        const n = terrainHeight(x + Math.cos((a * Math.PI) / 4) * R, z + Math.sin((a * Math.PI) / 4) * R);
        walled = n > h + WORLD.stepUp;
      }
      if (!walled) continue;
      // Only a pit something can fall into: walkable ground above it within a few metres.
      let above = false;
      for (let a = 0; a < 16 && !above; a++)
        for (const r of [3, 5, 7]) {
          const nx = x + Math.cos((a * Math.PI) / 8) * r;
          const nz = z + Math.sin((a * Math.PI) / 8) * r;
          if (!offLowGround(nx, nz) && terrainHeight(nx, nz) > h + 1) above = true;
        }
      if (above) pits.push(`${x.toFixed(0)},${z.toFixed(0)} at ${h.toFixed(1)} m`);
    }
  return pits.length ? `pit scenario: ${pits.length} pits a fall can trap a body in, e.g. ${pits.slice(0, 5).join("; ")}` : null;
}
/** Every POI, way in, way off and patrol route can be walked to from the reservoir's first way in, robots' way: no climbing, no drops. */
function checkWalkableIsland(): string | null {
  const from = entryOf(regionOf("reservoir").entries[0]);
  const f = fieldTo(from.x, from.z);
  if (!f) return "walk scenario: the first way in is not on open ground";
  const places: [string, number, number][] = [
    ...WAIT_SPOTS,
    ...ENTRIES.map((e): [string, number, number] => [e.name, e.x, e.z]),
    ...EXTRACTS.map((x): [string, number, number] => [x.id, x.x, x.z]),
    ...ROAMERS.flatMap((sq) => (sq.patrol ?? []).map((w): [string, number, number] => [sq.name, w.x, w.z])),
  ];
  const cut = places.filter(([, x, z]) => !Number.isFinite(routeLength(f, x, z)));
  return cut.length ? `walk scenario: no way on foot to ${cut.map(([n, x, z]) => `${n} (${x},${z})`).join(", ")}` : null;
}

/**
 * Wherever the player waits, reinforcements find a hidden spot a walk away, and every one of
 * their walkers reaches the fight: within a grunt's sight (`SIGHT`), in sight (its body or, over low cover, its head), or behind cover it took to fight from,
 * even after a drone found the player first.
 */
function checkReinforceEverywhere(): string | null {
  for (const [name, x, z] of WAIT_SPOTS)
    for (let seed = 1; seed <= 3; seed++) {
      const s = newRun(seed);
      s.phase = "play";
      // Only the reinforcements: the island's own robots would fight and shove the player off the spot.
      s.enemies = [];
      s.parties = [];
      // Where the wave lands is drawn afresh from the seed, not from what placing the island's robots left of it.
      s.rng = seed;
      const p = s.player;
      p.pos = { x, y: groundAt(x, z, 0.4, terrainHeight(x, z) + 2), z };
      p.onGround = true;
      s.reinforceT = TICK;
      const before = s.enemies.length;
      step(s, idleInput(), false);
      const walkers = s.enemies.slice(before).filter((e) => e.kind !== "drone");
      if (!walkers.length) return `reinforce everywhere: none beamed in at ${name} (seed ${seed})`;
      for (let t = 0; t < 60 * 60 && s.phase === "play"; t++) {
        p.iframes = 99;
        p.hp = PLAYER.hp;
        step(s, idleInput(), false);
      }
      const eye = { x: p.pos.x, y: p.pos.y + 1.5, z: p.pos.z };
      const out = s.enemies.filter((e) => walkers.includes(e) && !(e.aware === "engaged" && e.cover) && Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) > SIGHT.grunt.range && !los(eye, bodyCenter(e)) && !los(eye, weakPoint(e)));
      if (out.length) return `reinforce everywhere: at ${name} (seed ${seed}) ${out.map((e) => `${e.kind} ${Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z).toFixed(0)} m`).join(", ")} still out of the fight after 60 s`;
    }
  return null;
}
/** Reinforcements beam in where the player cannot see any of them, a hovering drone included. */
function checkReinforceHidden(): string | null {
  for (let seed = 1; seed <= 10; seed++)
    for (const poi of POIS) {
      const s = newRun(seed);
      s.phase = "play";
      const p = s.player;
      p.pos = { x: poi.entry.x, y: groundAt(poi.entry.x, poi.entry.z, 0.4, 20), z: poi.entry.z };
      p.onGround = true;
      s.reinforceT = TICK;
      const before = s.enemies.length;
      step(s, idleInput(), false);
      const eye = { x: p.pos.x, y: p.pos.y + 1.5, z: p.pos.z };
      const seen = s.enemies.slice(before).find((e) => los(eye, { x: e.pos.x, y: e.pos.y + ENEMIES[e.kind].bodyY, z: e.pos.z }));
      if (seen) return `reinforce scenario: a ${seen.kind} beamed in in sight of ${poi.name} (seed ${seed})`;
    }
  return null;
}
/** Every bin holds a valuable, and walking over it adds its worth to the haul. */
function checkValuableBin(): string | null {
  const s = padRun();
  const p = s.player;
  s.bins = [{ id: 9001, x: p.pos.x + 1, y: p.pos.y, z: p.pos.z, poi: RELAY, open: false, top: false, vault: false, outside: false }];
  const press = idleInput();
  press.interact = true;
  step(s, press, false);
  // Searching takes its time: not open just short of it, open (and bagged) after.
  ticks(s, SEARCH.time - 0.2);
  if (s.bins[0].open) return "search scenario: the bin opened before the search time";
  ticks(s, 3);
  if (p.haul.length !== 1 || !BIN_VALUABLES.some((t) => t.some(([k]) => k === p.haul[0]))) return `valuable scenario: haul ${p.haul.join()}, bin open ${s.bins[0].open}`;
  return null;
}
/** Walking away from a bin breaks the search off; it starts over on the next press. */
function checkSearchBreaks(): string | null {
  const s = padRun();
  const p = s.player;
  s.bins = [{ id: 9001, x: p.pos.x + 1, y: p.pos.y, z: p.pos.z, poi: RELAY, open: false, top: false, vault: false, outside: false }];
  const press = idleInput();
  press.interact = true;
  step(s, press, false);
  ticks(s, 1);
  p.pos.x += 6;
  ticks(s, SEARCH.time + 1);
  if (s.bins[0].open || p.search) return `search scenario: open ${s.bins[0].open}, still searching ${!!p.search} after walking away`;
  return null;
}
/** A full bag takes nothing more; with the use key, cheaper items make way for a better one. */
function checkBagSwap(): string | null {
  const s = padRun();
  const p = s.player;
  p.haul = Array.from({ length: BAG.slots }, () => "parts" as const);
  s.loot.push({ id: 9002, kind: "valuable", valuable: "core", rarity: 3, pos: { ...p.pos }, vel: { x: 0, y: 0, z: 0 }, age: 1 });
  ticks(s, 0.5);
  if (bagUsed(p.haul) > BAG.slots || p.haul.includes("core")) return `bag scenario: a full bag took the core (${p.haul.join(",")})`;
  const press = idleInput();
  press.interact = true;
  step(s, press, false);
  if (!p.haul.includes("core") || bagUsed(p.haul) > BAG.slots || haulAndSentWorth(s) !== VALUABLES.core.value + (BAG.slots - VALUABLES.core.size) * VALUABLES.parts.value) return `bag scenario: after the swap ${p.haul.join(",")}`;
  return null;
}
/** A swap throws out the cheapest set that makes room, not just the cheapest items for their size. */
function checkBagSwapCheapest(): string | null {
  const out = makeRoom(["circuit", "circuit", "core", "core", "core", "core"], "core");
  if (out?.join() !== "0,1") return `bag scenario: to fit a core into two circuits and four cores it drops ${out?.join() ?? "nothing"}, not the two circuits`;
  return null;
}
/** The reinforcements' wave `RAIDERS.wave` is the raiders, a tougher elite squad; the wave after it is plain again. */
function checkRaiders(): string | null {
  const s = padRun();
  const wave = () => {
    s.reinforceT = TICK;
    const before = s.enemies.length;
    s.events = [];
    step(s, idleInput(), false);
    return s.enemies.slice(before);
  };
  s.reinforceN = RAIDERS.wave;
  const fresh = wave();
  if (!s.events.some((e) => e.t === "raiders") || fresh.length !== RAIDERS.kinds.length || fresh.some((e) => !e.elite || e.hp + e.shield <= enemyMaxPlain(e.kind))) return `raider scenario: ${fresh.length} robots, elite ${fresh.map((e) => e.elite).join(",")}`;
  if (s.reinforceN !== RAIDERS.wave + 1) return "raider scenario: the raiders' wave did not count as a reinforcement";
  const next = wave();
  if (!s.events.some((e) => e.t === "reinforce") || next.some((e) => e.elite)) return `raider scenario: the wave after the raiders is ${next.map((e) => (e.elite ? "elite " : "") + e.kind).join(",")}`;
  return null;
}
const enemyMaxPlain = (k: keyof typeof ENEMIES) => ENEMIES[k].hp + ENEMIES[k].shield;
/** Reads the phase afresh, past the narrowing of an earlier check. */
const phaseOf = (s: State): State["phase"] => s.phase;
/**
 * Every region has one way off, a craft: standing in its spot calls it, nothing leaves before it
 * lands, robots beam in round it on ground a walker stands on while it comes, and the raid ends by it.
 */
function checkCrafts(): string | null {
  for (const r of REGIONS) {
    if (r.exits.length !== 1) return `crafts: ${r.id} has ${r.exits.length} ways off, not one craft`;
    const x = EXTRACTS.find((e) => e.id === r.exits[0])!;
    const s = padRun();
    s.ally.active = false;
    const p = s.player;
    p.pos = { x: x.x, y: groundAt(x.x, x.z, 0.4, 99), z: x.z };
    p.iframes = 999;
    holdSpot(s, x.call - 1);
    const waves = s.enemies.filter((e) => s.squads[e.squad]?.name === SHIP_SQUAD);
    if (callLeft(s, x.id) <= 0 || s.phase === "done" || waves.length < 2) return `crafts: ${x.id} with ${callLeft(s, x.id).toFixed(1)} s left, phase ${s.phase}, ${waves.length} robots beamed in`;
    const at = x.waves ?? x;
    const stranded = waves.filter((e) => ENEMIES[e.kind].fly === 0 && (highGround(e.pos.x, e.pos.z) || Math.hypot(e.pos.x - at.x, e.pos.z - at.z) > 40));
    if (stranded.length) return `crafts: ${x.id}'s robots beamed in off its ground at ${stranded.map((e) => `${e.pos.x.toFixed(0)},${e.pos.z.toFixed(0)}`).join(" ")}`;
    holdSpot(s, 1 + x.hold + 0.2);
    if (phaseOf(s) !== "done" || s.extractedAt !== x.id) return `crafts: did not leave by ${x.id} (${callLeft(s, x.id).toFixed(1)}, ${s.phase})`;
  }
  return null;
}
/** Standing at the dropship calls it; robots beam in while it comes, and it lands after its call time. */
function checkShipCall(): string | null {
  const s = padRun();
  const ship = EXTRACTS.find((x) => x.id === "ship")!;
  const p = s.player;
  p.pos = { x: ship.x, y: groundAt(ship.x, ship.z, 0.4, 20), z: ship.z };
  p.iframes = 999; // the waves must not end the scenario
  holdSpot(s, ship.call! - 1);
  const waves = s.enemies.filter((e) => s.squads[e.squad]?.name === SHIP_SQUAD).length;
  if (callLeft(s, "ship") <= 0 || s.phase === "done" || waves < 2) return `ship scenario: ${callLeft(s, "ship").toFixed(1)} s left, phase ${s.phase}, ${waves} robots beamed in`;
  holdSpot(s, 1 + ship.hold + 0.2);
  if (phaseOf(s) !== "done" || s.extractedAt !== "ship") return `ship scenario: did not leave after landing (${callLeft(s, "ship").toFixed(1)}, ${s.phase})`;
  return null;
}
/**
 * Standing on the harbor's quay calls the boat; robots beam in round the quay, on ground a
 * walker stands on, while it comes up the channel; it is there after its call time, and the
 * raid ends by it. Calling it calls nothing else.
 */
function checkBoatCall(): string | null {
  const s = padRun();
  // The teammate stays out of it: the robots counted are the ones the waves brought, not the ones it left standing.
  s.ally.active = false;
  const boat = EXTRACTS.find((x) => x.id === "boat")!;
  const p = s.player;
  // No teammate: it would shoot the waves down before they can be counted.
  s.ally.active = false;
  p.pos = { x: boat.x, y: groundAt(boat.x, boat.z, 0.4, 20), z: boat.z };
  p.iframes = 999;
  holdSpot(s, boat.call! - 1);
  const waves = s.enemies.filter((e) => s.squads[e.squad]?.name === SHIP_SQUAD);
  if (callLeft(s, "boat") <= 0 || callLeft(s, "ship") >= 0 || s.phase === "done" || waves.length < 2) return `boat scenario: ${callLeft(s, "boat").toFixed(1)} s left, ship ${callLeft(s, "ship")}, phase ${s.phase}, ${waves.length} robots beamed in`;
  const stranded = waves.filter((e) => ENEMIES[e.kind].fly === 0 && (highGround(e.pos.x, e.pos.z) || Math.hypot(e.pos.x - boat.x, e.pos.z - boat.z) > 40));
  if (stranded.length) return `boat scenario: robots beamed in off the quay at ${stranded.map((e) => `${e.pos.x.toFixed(0)},${e.pos.z.toFixed(0)}`).join(" ")}`;
  holdSpot(s, 1 + boat.hold + 0.2);
  if (phaseOf(s) !== "done" || s.extractedAt !== "boat") return `boat scenario: did not leave by boat (${callLeft(s, "boat").toFixed(1)}, ${s.phase})`;
  return null;
}
/**
 * Two pickups called in one raid each get their own waves: robots left at the quay from the
 * boat's call do not use up the dropship's.
 */
function checkSecondPickup(): string | null {
  const s = padRun();
  // The teammate stays out of it, as in checkBoatCall: the count is of what the waves brought.
  s.ally.active = false;
  const boat = EXTRACTS.find((x) => x.id === "boat")!;
  const ship = EXTRACTS.find((x) => x.id === "ship")!;
  const p = s.player;
  p.iframes = 999;
  // No teammate: it would shoot the waves down before they can be counted.
  s.ally.active = false;
  p.pos = { x: boat.x, y: groundAt(boat.x, boat.z, 0.4, 20), z: boat.z };
  ticks(s, boat.call! - 1);
  const left = s.enemies.filter((e) => s.squads[e.squad]?.name === SHIP_SQUAD).length;
  p.pos = { x: ship.x, y: groundAt(ship.x, ship.z, 0.4, 20), z: ship.z };
  ticks(s, ship.call! - 1);
  const at = ship.waves ?? ship;
  const there = s.enemies.filter((e) => s.squads[e.squad]?.name === SHIP_SQUAD && Math.hypot(e.pos.x - at.x, e.pos.z - at.z) < 40).length;
  if (left < 2 || there < 2) return `second pickup: ${left} robots left at the quay, ${there} beamed in at the pad`;
  return null;
}
/**
 * The ways in: a raid starts on the ground at the way in it was given, in that way's region
 * (the reservoir's first when none is given, or when the way named is another region's), with
 * the teammate beside the player; and standing still there for 15 s, no squad fights it.
 */
/**
 * The camp: walking from where the player wakes to the gate leaves it there, with no shot fired
 * whatever is pressed; a raid begun where the player walked out has no fight in its first
 * seconds, and stepping straight back in does not end it. Back in the yard after time away,
 * the raid ends alive with the bag, settled as an extraction, but not while a robot fights the
 * player within `DEPOT.safe`. A robot set on a player in the yard from outside never walks in.
 */
function checkCamp(): string | null {
  const camp = newCamp(5);
  const p = camp.player;
  if (!inCamp(p.pos) || !camp.ally.active || camp.enemies.length || dist2d(camp.ally.pos, p.pos) > 4) return `camp: wakes at ${p.pos.x.toFixed(1)},${p.pos.z.toFixed(1)} with ${camp.enemies.length} robots, teammate ${camp.ally.active}`;
  const gate = { x: (CAMP.gate.x0 + CAMP.gate.x1) / 2, z: CAMP.gate.z - 6 };
  let left = -1;
  for (let i = 0; i < 40 / TICK && left < 0; i++) {
    const inp = { ...idleInput(), moveZ: 1, fire: true, ads: true, tactical: true, ult: true };
    // Turn toward the middle of the yard first, then out through the gate.
    const to = p.pos.z > CAMP.gate.z + 4 && Math.abs(p.pos.x - gate.x) > 1 ? { x: gate.x, z: CAMP.gate.z + 3 } : gate;
    p.yaw = Math.atan2(to.x - p.pos.x, -(to.z - p.pos.z));
    stepCamp(camp, inp, false);
    if (outOfCamp(camp)) left = i;
  }
  if (left < 0) return `camp: walking to the gate never left the yard (stuck at ${p.pos.x.toFixed(1)},${p.pos.z.toFixed(1)})`;
  if (p.pos.x < CAMP.gate.x0 || p.pos.x > CAMP.gate.x1) return `camp: left the yard at ${p.pos.x.toFixed(1)},${p.pos.z.toFixed(1)}, not through the gate`;
  if (camp.stats.shots > 0 || camp.time !== 0) return `camp: ${camp.stats.shots} shots fired, the clock at ${camp.time}`;
  const inside = { x: gate.x, y: CAMP.y, z: CAMP.gate.z + 5 };
  const stand = (s: State) => {
    s.player.pos = { ...inside };
    s.player.vel = { x: 0, y: 0, z: 0 };
    s.player.onGround = true;
  };
  for (const seed of [11, 777]) {
    const s = newRun(seed, starterKit(), "reservoir", { entry: FIRST_ENTRY });
    walkOut(s, camp);
    if (dist2d(s.player.pos, p.pos) > 0.01 || dist2d(s.ally.pos, camp.ally.pos) > 0.01 || !s.ally.active) return "camp: walking out did not carry the player and the teammate over where they stood";
    // A step back through the gate at once is not a return.
    const back = structuredClone(s);
    ticks(back, 1);
    stand(back);
    ticks(back, 2);
    if (back.phase !== "play") return `camp: stepping back into the yard a second after walking out ended the raid (${back.outcome})`;
    ticks(s, 15);
    if (s.squads.some((sq) => sq.engaged) || s.player.hp < PLAYER.hp) return `camp: a raid walked out of the gate (seed ${seed}) was in a fight within 15 s`;
    // Back in with a full bag and no fight: home alive, the bag kept.
    s.player.haul = ["circuit", "parts"];
    stand(s);
    ticks(s, 0.5);
    if (s.phase !== "done" || s.outcome !== "extracted" || !s.home || s.player.haul.length !== 2) return `camp: walking back into the yard left phase ${s.phase}, outcome ${s.outcome}, home ${s.home}`;
    const settled = settle(newProfile(), s);
    if (settled.profile.extracted !== 1 || settled.home.filter((i) => i.t === "valuable").length !== 2) return `camp: a raid ended in the yard settled ${settled.profile.extracted} extractions and ${settled.home.length} items home`;
  }
  // Back in the yard with a grunt fighting the player close by: the raid goes on until it is gone.
  const f = newRun(3, starterKit(), "reservoir", { entry: FIRST_ENTRY });
  f.ally.active = false;
  f.away = HOME.away;
  stand(f);
  const squad = f.squads.length;
  f.squads.push({ name: "test", poi: -1, patrol: [], leg: 0, engaged: false, roam: false, sinceSeen: 0, last: { x: inside.x, z: inside.z } });
  const g = spawnEnemy(f, "grunt", inside.x, CAMP.gate.z - 25, -1, squad, { face: Math.PI });
  engageSquad(f, squad, g);
  for (let i = 0; i < 6 / TICK && f.phase === "play"; i++) {
    step(f, idleInput(), false);
    stand(f);
    f.player.hp = PLAYER.hp;
    if (inCamp(g.pos)) return `camp: a grunt walked into the yard (${g.pos.x.toFixed(1)},${g.pos.z.toFixed(1)})`;
  }
  if (f.phase !== "play" || f.home) return `camp: back in the yard with a grunt fighting ${dist2d(g.pos, inside).toFixed(0)} m off, the raid ended (${f.outcome})`;
  f.enemies = [];
  ticks(f, 0.5);
  if (f.phase !== "done" || !f.home) return "camp: back in the yard with the fight over, the raid did not end";
  return null;
}

function checkEntries(): string | null {
  const dflt = newRun(3);
  const first = entryOf(regionOf("reservoir").entries[0]);
  if (dflt.region !== "reservoir" || dist2d(dflt.player.pos, first) > 1) return "entry scenario: a raid with no region given did not start at the reservoir's first way in";
  const other = newRun(3, starterKit(), "reservoir", { entry: regionOf("harbor").entries[1] });
  if (other.region !== "reservoir" || dist2d(other.player.pos, first) > 1) return "entry scenario: a reservoir raid given a harbor way in did not start at the reservoir's first";
  for (const e of ENTRIES) {
    if (!regionOf(e.region).entries.includes(e.id) || regionHere(e).id !== e.region) return `entry scenario: ${e.id} is not in its region's list or lies nearer another region's POIs`;
    for (const seed of [11, 222, 777, 4242]) {
      const s = newRun(seed, starterKit(), e.region, { entry: e.id });
      const p = s.player;
      if (s.region !== e.region || s.phase !== "play" || !p.onGround || dist2d(p.pos, e) > 1 || Math.abs(p.pos.y - terrainHeight(e.x, e.z)) > 0.5 || !s.ally.active || dist2d(s.ally.pos, p.pos) > 4)
        return `entry scenario: a raid at ${e.id} starts at ${p.pos.x.toFixed(1)},${p.pos.y.toFixed(1)},${p.pos.z.toFixed(1)}, teammate ${s.ally.active ? dist2d(s.ally.pos, p.pos).toFixed(1) : "inactive"}`;
      ticks(s, 15);
      if (s.squads.some((sq) => sq.engaged) || s.player.hp < PLAYER.hp) return `entry scenario: a raid started at ${e.id} (seed ${seed}) was in a fight within 15 s`;
    }
  }
  return null;
}
/**
 * The ways in are learned by walking to them: a fresh profile knows only the reservoir's first;
 * a raid marks the start's own way in and each one walked to on its ground (once, with an event),
 * but not one passed high above it; a raid that gets off alive teaches what it walked to, a wipe
 * forgets it; a start at a depot has walked to none; and a save from before ways in were learned
 * knows them all, while a save's start is moved to one it may choose.
 */
function checkKnownEntries(): string | null {
  const fresh = newProfile();
  if (FIRST_ENTRY !== "beach" || fresh.v !== SAVE_V || fresh.entries.join() !== "beach") return `known entries: a fresh profile knows ${fresh.entries.join()}`;
  const far = entryOf("checkpoint");
  const at = (s: State, dx: number, lift: number) => {
    const x = far.x + dx;
    s.player.pos = { x, y: groundAt(x, far.z, PLAYER.radius, 99) + lift, z: far.z };
    s.player.vel = { x: 0, y: 0, z: 0 };
  };
  const s = newRun(5, starterKit(), "reservoir", { entry: "beach" });
  if (s.found.join() !== "beach") return `known entries: a raid from the beach starts having walked to ${s.found.join()}`;
  const high = newRun(5, starterKit(), "reservoir", { entry: "beach" });
  at(high, 4, 20);
  step(high, idleInput(), false);
  if (high.found.includes("checkpoint")) return "known entries: passing 20 m above a way in found it";
  at(s, 12, 0);
  step(s, idleInput(), false);
  if (s.found.includes("checkpoint")) return "known entries: a way in 12 m off was found";
  at(s, 6, 0);
  step(s, idleInput(), false);
  if (s.found.join() !== "beach,checkpoint" || !s.events.some((e) => e.t === "entryFound" && e.id === "checkpoint")) return `known entries: walking to the checkpoint left found ${s.found.join()}`;
  step(s, idleInput(), false);
  if (s.events.some((e) => e.t === "entryFound")) return "known entries: a way in already found was found again";
  s.outcome = "extracted";
  const won = settle(fresh, s);
  if (won.profile.entries.join() !== "beach,checkpoint" || won.learned.join() !== "checkpoint") return `known entries: getting off alive left ${won.profile.entries.join()}, learned ${won.learned.join()}`;
  if (settle(won.profile, s).learned.length) return "known entries: a way in already known was learned again";
  s.outcome = "dead";
  const lost = settle(fresh, s);
  if (lost.profile.entries.join() !== "beach" || lost.learned.length) return `known entries: a wipe kept ${lost.profile.entries.join()}`;
  const fromDepot = newRun(5, starterKit(), "reservoir", { depots: ["supply"], from: "supply" });
  if (fromDepot.found.length) return `known entries: a start at a depot had walked to ${fromDepot.found.join()}`;
  const save = (p: object) => parseProfile(JSON.parse(JSON.stringify(p)));
  if (save(won.profile)?.entries.join() !== "beach,checkpoint") return "known entries: the known ways in do not survive a save";
  const v10 = save({ ...fresh, v: 10, entries: undefined, region: "harbor", entry: "quay" });
  if (v10?.v !== SAVE_V || v10.entries.length !== ENTRIES.length || v10.region !== "harbor" || v10.entry !== "quay") return `known entries: a v10 save loaded as ${JSON.stringify(v10 && { v: v10.v, entries: v10.entries, region: v10.region, entry: v10.entry })}`;
  // A harbor start with no harbor way in known moves to the reservoir; with a harbor depot on that opens a start (the yard's, joined to the camp by the supply depot, the quarry and the lodge) it stays.
  const shut = save({ ...fresh, region: "harbor", entry: "quay", entries: ["beach", "nowhere"] });
  if (shut?.region !== "reservoir" || shut.entry !== "beach" || shut.entries.join() !== "beach") return `known entries: a harbor start with no harbor way in loaded as ${shut?.region} / ${shut?.entry}`;
  const depot = save({ ...fresh, region: "harbor", entry: "jetty", entries: ["jetty"], depots: ["yard"], poiState: { ...fresh.poiState, supply: { state: "own" }, quarry: { state: "own" }, lodge: { state: "own" }, yard: { state: "own" } } });
  const shutDepot = save({ ...fresh, region: "harbor", entry: "jetty", entries: ["jetty"], depots: ["wreck"], poiState: { ...fresh.poiState, wreck: { state: "own" } } });
  if (shutDepot?.region !== "reservoir") return "known entries: a harbor start through a depot that opens no start loaded in the harbor";
  if (depot?.region !== "harbor" || depot.entry !== "jetty" || depot.entries.join() !== "beach,jetty") return `known entries: a harbor start through a depot loaded as ${depot?.region} / ${depot?.entry} / ${depot?.entries.join()}`;
  return null;
}
/** Length of a bot path on foot (nav.ts) from a to b, or Infinity when there is none. */
function navLength(ax: number, az: number, bx: number, bz: number): number {
  const pts = findPath(ax, az, bx, bz);
  if (!pts) return Infinity;
  let len = 0;
  let prev = { x: ax, z: az };
  for (const q of pts) {
    len += Math.hypot(q.x - prev.x, q.z - prev.z);
    prev = q;
  }
  return len;
}
/**
 * The ways between the regions are walked end to end: the bot's paths and the routed robots'
 * field cross the gorge on the railway bridge and the dried strait on its two spans (each a short
 * way; round would be hundreds of metres, or none) and climb over the pass; and a player walking
 * the railway bridge stays on its deck.
 */
function checkConnections(): string | null {
  // Each deck end to end along its length, from 14 m off one end to 14 m off the other.
  for (const deck of DECKS) {
    const alongZ = deck.z1 - deck.z0 > deck.x1 - deck.x0;
    const [mx, mz] = [(deck.x0 + deck.x1) / 2, (deck.z0 + deck.z1) / 2];
    const [ax, az, bx, bz] = alongZ ? [mx, deck.z1 + 14, mx, deck.z0 - 14] : [deck.x0 - 14, mz, deck.x1 + 14, mz];
    const span = Math.hypot(bx - ax, bz - az);
    const at = `the deck at ${mx.toFixed(0)},${mz.toFixed(0)}`;
    const bridgeNav = navLength(ax, az, bx, bz);
    if (!(bridgeNav < span * 1.3)) return `connection scenario: the bot's way over ${at} is ${bridgeNav.toFixed(0)} m for ${span.toFixed(0)} m`;
    const bridgeField = routeLength(fieldTo(bx, bz)!, ax, az);
    if (!(bridgeField < span * 1.3)) return `connection scenario: robots' way over ${at} is ${bridgeField.toFixed(0)} m for ${span.toFixed(0)} m`;
  }
  // The pass: from the landing pad over the saddle to the harbor town, on foot both ways.
  const pad = POIS[PAD];
  const [tx, tz] = inArea("town", 20, -306);
  const town = { x: tx, z: tz };
  const passNav = navLength(pad.x, pad.z, town.x, town.z);
  const passField = routeLength(fieldTo(town.x, town.z)!, pad.x, pad.z);
  if (!Number.isFinite(passNav) || !Number.isFinite(passField)) return `connection scenario: no way on foot from the landing pad to the harbor (bot ${passNav}, robots ${passField})`;
  // Walking the railway bridge: north along its middle, the deck under the feet the whole way.
  const deck = DECKS[0];
  const mid = (deck.x0 + deck.x1) / 2;
  const [south, north] = [deck.z1 + 14, deck.z0 - 14];
  const s = padRun();
  const p = s.player;
  p.pos = { x: mid, y: groundAt(mid, south, 0.4, deck.y + 1), z: south };
  p.yaw = 0;
  let low = Infinity;
  for (let t = 0; t < 12 * 60 && p.pos.z > north; t++) {
    step(s, { ...idleInput(), moveZ: 1, noClimb: true }, false);
    if (p.pos.z < deck.z1 && p.pos.z > deck.z0) low = Math.min(low, p.pos.y);
  }
  if (p.pos.z > north || low < deck.y - 0.5) return `connection scenario: walking the bridge ended at ${p.pos.x.toFixed(1)},${p.pos.y.toFixed(1)},${p.pos.z.toFixed(1)}, lowest ${low.toFixed(1)} m over the gorge`;
  return null;
}
/** A run on the open landing pad with no robots, the player and the teammate standing there. */
function padRun(): State {
  const s = newRun(5);
  s.enemies = [];
  s.phase = "play";
  // Marked cleared already, so the empty island does not clear them now (which stands the teammate up).
  s.cleared = POIS.map(() => true);
  s.visited = POIS.map(() => true);
  s.reinforceT = 1e9;
  s.parties = [];
    const p = s.player;
  p.pos = { x: POIS[PAD].x, y: 0, z: POIS[PAD].z };
  p.pos.y = groundAt(p.pos.x, p.pos.z, 0.4, terrainHeight(p.pos.x, p.pos.z) + 2);
  p.onGround = true;
  placeAlly(s);
  return s;
}
const ticks = (s: State, seconds: number, inp = idleInput()) => {
  for (let i = 0; i < seconds / TICK; i++) step(s, inp, false);
};
/** Ticks with the player holding where it stands: a lunging charger's shove does not carry it out of a pickup. */
const holdSpot = (s: State, seconds: number) => {
  const spot = { ...s.player.pos };
  for (let i = 0; i < seconds / TICK && s.phase !== "done"; i++) {
    step(s, idleInput(), false);
    s.player.pos = { ...spot };
  }
};
/** Out of self-revives, the player waits downed and the teammate walks over and picks them up. */
function checkAllyRescue(): string | null {
  const s = padRun();
  const p = s.player;
  s.ally.pos.x += 10;
  p.selfRevive = 0;
  p.hp = 1;
  p.shield = 0;
  hurtPlayer(s, 10, p.pos.x, p.pos.z);
  if (!p.awaitAlly || p.downed <= 0) return "ally rescue scenario: the player did not wait for the teammate";
  ticks(s, 10);
  if (s.stats.wipes || p.downed > 0 || s.stats.allyRescues !== 1) return `ally rescue scenario: wipes ${s.stats.wipes}, downed ${p.downed.toFixed(1)}, rescues ${s.stats.allyRescues}`;
  return null;
}
/** The teammate going down while the player waits for it ends in a wipe. */
function checkAllyDownWipes(): string | null {
  const s = padRun();
  const p = s.player;
  p.selfRevive = 0;
  p.hp = 1;
  p.shield = 0;
  hurtPlayer(s, 10, p.pos.x, p.pos.z);
  hurtAlly(s, 999);
  if (s.stats.wipes !== 1 || s.outcome !== "dead") return `ally down scenario: wipes ${s.stats.wipes}, outcome ${s.outcome}`;
  return null;
}
/** One press of the use key beside a downed teammate, then standing still, picks it up. */
function checkHelpAlly(): string | null {
  const s = padRun();
  hurtAlly(s, 999);
  const press = idleInput();
  press.interact = true;
  step(s, press, false);
  ticks(s, ALLY.helpTime + 0.2);
  if (s.ally.down > 0 || s.stats.allyHelped !== 1) return `help scenario: teammate still down (${s.ally.down.toFixed(1)} s left)`;
  return null;
}
/** A downed teammate left alone stands up by itself, with health, after ALLY.selfUp seconds. */
function checkAllySelfUp(): string | null {
  const s = padRun();
  hurtAlly(s, 999);
  let up = 0;
  for (let i = 0; i < (ALLY.selfUp + 0.5) / TICK; i++) {
    step(s, idleInput(), false);
    up += s.events.filter((e) => e.t === "allyUp").length;
  }
  if (s.ally.down > 0 || s.ally.hp <= 0 || up !== 1) return `self-up scenario: down ${s.ally.down.toFixed(1)}, hp ${s.ally.hp}, ${up} allyUp events`;
  return null;
}
/** A road patrol hears gunfire from 2.5 times further, but a bin search only from its own radius. */
function checkRoamersHearOnlyGunfire(): string | null {
  const heard = (gunfire: boolean, radius: number) => {
    const s = newRun(5);
    s.phase = "play";
    const sq = s.squads.findIndex((q) => q.roam);
    const e = s.enemies.find((m) => m.squad === sq)!;
    const x = e.pos.x + 15;
    makeNoise(s, x, e.pos.z, radius, gunfire);
    return e.aware !== "idle";
  };
  if (heard(false, SEARCH.noise)) return `roam noise scenario: a search ${SEARCH.noise} m loud alerted a patrol 15 m away`;
  if (!heard(true, NOISE.pike)) return `roam noise scenario: a PIKE shot did not alert a patrol 15 m away`;
  return null;
}
/** A reinforcement due during the titan fight waits at 0 (the HUD never counts below it) and comes when the fight ends. */
function checkReinforceWaitsForTitan(): string | null {
  const s = newRun(5);
  s.phase = "play";
  s.reinforceT = 0.5;
  const titan = s.enemies.find((e) => e.kind === "titan")!;
  titan.aware = "engaged";
  for (let t = 0; t < 120; t++) {
    step(s, idleInput(), false);
    titan.aware = "engaged";
    if (s.reinforceT < 0) return `titan reinforce scenario: countdown at ${s.reinforceT.toFixed(2)}`;
    if (s.events.some((ev) => ev.t === "reinforce")) return "titan reinforce scenario: a wave beamed in during the titan fight";
  }
  return null;
}
/** A stomp's wave passes under a teammate standing above it, and hits one on the ground. */
function checkStompHeight(): string | null {
  const hit = (y: number) => {
    const s = padRun();
    const a = s.ally;
    const g = s.player.pos.y;
    a.pos = { x: s.player.pos.x + 20, y: g + y, z: s.player.pos.z };
    s.waves.push({ x: a.pos.x - 6, z: a.pos.z, y: g, r: 5.9, hit: true });
    const hp = a.hp + a.shield;
    step(s, idleInput(), false);
    return hp - (a.hp + a.shield);
  };
  const high = hit(2.4);
  const low = hit(0);
  if (high > 0 || low <= 0) return `stomp scenario: ${high} damage up high, ${low} on the ground`;
  return null;
}
/** A shot from behind meets the body before the weak point on its far side: no critical hit. */
function checkWeakPointBehindBody(): string | null {
  const s = newRun(5);
  s.phase = "play";
  const drone = s.enemies.find((e) => e.kind === "drone")!;
  s.enemies = [drone];
  const p = s.player;
  p.onGround = true;
  const eye = eyePos(s);
  drone.pos = { x: eye.x, y: eye.y, z: eye.z - 10 };
  drone.yaw = 0; // faces away from the player, toward -z
  drone.aware = "engaged";
  const a = lookAngles(eye, weakPoint(drone));
  fireRay(s, { kind: "pike", rarity: 0, mag: -1 }, forward(a.yaw, a.pitch));
  if (s.stats.hits !== 1 || s.stats.crits !== 0) return `weak point scenario: ${s.stats.hits} hits, ${s.stats.crits} crits through the body`;
  return null;
}
/** With a bin at the player's feet and the teammate down 3 m away, the use key picks the teammate up and leaves the bin shut. */
function checkHelpBeforeLoot(): string | null {
  const s = padRun();
  const p = s.player;
  s.bins.push({ id: 9999, x: p.pos.x + 0.3, y: p.pos.y, z: p.pos.z, poi: SUPPLY, open: false, top: false, vault: false, outside: false });
  hurtAlly(s, 999);
  s.ally.pos = { x: p.pos.x + 3, y: p.pos.y, z: p.pos.z };
  const press = idleInput();
  press.interact = true;
  step(s, press, false);
  const bin = s.bins.find((b) => b.id === 9999)!;
  if (bin.open || s.ally.helped <= 0) return `help-before-loot scenario: bin open ${bin.open}, help ${s.ally.helped.toFixed(2)}`;
  return null;
}
/** The teammate's finishing hit on the titan credits it with the drones that fall with the titan, too. */
function checkAllyTitanKill(): string | null {
  const s = newRun(5);
  s.phase = "play";
  s.enemies = s.enemies.filter((e) => e.poi === PAD);
  const titan = s.enemies.find((e) => e.kind === "titan")!;
  const count = s.enemies.length;
  titan.hp = 1;
  titan.shield = 0;
  damageEnemy(s, titan, 10, false, bodyCenter(titan), "none", "ally");
  const kills = s.events.filter((e): e is Extract<GameEvent, { t: "kill" }> => e.t === "kill");
  if (s.stats.allyKills !== count || kills.some((k) => !k.ally)) return `ally titan scenario: ${s.stats.allyKills} of ${count} kills credited to the teammate`;
  return null;
}
/** The teammate never opens fire on robots that have not noticed anyone. */
/**
 * The ult's leap goes well up, glides a long way on held input, lands on low ground with
 * the teammate beside the player, and spends the charge.
 */
function checkLeap(): string | null {
  const s = padRun();
  const p = s.player;
  p.yaw = Math.PI; // off the dam's crest, out over the lakebed
  const from = { ...p.pos };
  p.ult = 1;
  step(s, { ...idleInput(), ult: true }, false);
  if (!p.leap?.carry) return `leap scenario: no leap with the teammate (leap ${JSON.stringify(p.leap)})`;
  if (p.ult !== 0) return "leap scenario: the charge was not spent";
  let top = p.pos.y;
  let t = 0;
  for (; t < 20 * 60 && p.leap; t++) {
    step(s, { ...idleInput(), moveZ: 1 }, false);
    top = Math.max(top, p.pos.y);
  }
  if (p.leap) return "leap scenario: still in the air after 20 s";
  const went = Math.hypot(p.pos.x - from.x, p.pos.z - from.z);
  if (top - from.y < 20) return `leap scenario: rose only ${(top - from.y).toFixed(1)} m`;
  if (went < 40) return `leap scenario: glided only ${went.toFixed(1)} m`;
  if (highGround(p.pos.x, p.pos.z)) return `leap scenario: landed on high ground at ${p.pos.x.toFixed(0)},${p.pos.z.toFixed(0)}`;
  const mate = Math.hypot(s.ally.pos.x - p.pos.x, s.ally.pos.z - p.pos.z);
  if (mate > 4 || Math.abs(s.ally.pos.y - p.pos.y) > 1) return `leap scenario: the teammate landed ${mate.toFixed(1)} m away`;
  return null;
}
/** A teammate on the ground below a roof the player leaps from stays behind: no carrying through floors. */
function checkLeapLeavesAllyBelow(): string | null {
  const [wx, wz] = inArea("supply", 38, -36);
  const roof = BOXES.find((b) => {
    const x = (b.x0 + b.x1) / 2;
    const z = (b.z0 + b.z1) / 2;
    const t = terrainHeight(x, z);
    return Math.hypot(x - wx, z - wz) < 15 && b.h - t > 4 && b.x1 - b.x0 > 4 && b.z1 - b.z0 > 4;
  });
  if (!roof) return `leap scenario: no warehouse roof near ${wx},${wz}`;
  const s = padRun();
  const p = s.player;
  const x = (roof.x0 + roof.x1) / 2;
  const z = (roof.z0 + roof.z1) / 2;
  p.pos = { x, y: roof.h, z };
  p.onGround = true;
  const ax = roof.x1 + 2;
  s.ally.pos = { x: ax, y: groundAt(ax, z, 0.4, terrainHeight(ax, z) + 1), z };
  p.ult = 1;
  step(s, { ...idleInput(), ult: true }, false);
  if (!p.leap) return `leap scenario: no leap from the roof at ${x.toFixed(0)},${z.toFixed(0)} (${s.events.map((e) => e.t).join(",")})`;
  if (p.leap.carry) return "leap scenario: the teammate on the ground was carried from the roof";
  return null;
}
/** Downed in the air, the player stops gliding and falls; a carried teammate falls free and lands too. */
function checkLeapDowned(): string | null {
  const s = padRun();
  const p = s.player;
  p.yaw = Math.PI;
  p.ult = 1;
  step(s, { ...idleInput(), ult: true }, false);
  ticks(s, 1.5, { ...idleInput(), moveZ: 1 });
  if (!p.leap?.carry) return "leap downed scenario: not leaping with the teammate";
  p.hp = 1;
  p.shield = 0;
  hurtPlayer(s, 10, p.pos.x, p.pos.z);
  if (p.downed <= 0 || p.leap) return `leap downed scenario: downed ${p.downed.toFixed(1)}, still leaping ${!!p.leap}`;
  // The same fall with and without a held direction: a downed body cannot steer.
  // (Compared where it lands: on the ground a downed player may crawl.)
  const free = structuredClone(s);
  for (let t = 0; t < 8 * 60 && !p.onGround; t++) step(s, { ...idleInput(), moveX: 1, moveZ: -1 }, false);
  for (let t = 0; t < 8 * 60 && !free.player.onGround; t++) step(free, idleInput(), false);
  const drift = Math.hypot(p.pos.x - free.player.pos.x, p.pos.z - free.player.pos.z);
  if (drift > 0.5) return `leap downed scenario: holding a direction moved the downed player ${drift.toFixed(1)} m`;
  if (!p.onGround) return `leap downed scenario: still in the air at ${p.pos.y.toFixed(1)}`;
  const g = groundAt(s.ally.pos.x, s.ally.pos.z, 0.4, s.ally.pos.y);
  if (s.ally.pos.y - g > 0.1) return `leap downed scenario: the teammate hangs ${(s.ally.pos.y - g).toFixed(1)} m in the air`;
  return null;
}
/** A carried teammate downed in the air lets go: it falls, and its stand-up timer runs. */
function checkLeapAllyDowned(): string | null {
  const s = padRun();
  const p = s.player;
  p.yaw = Math.PI;
  p.ult = 1;
  step(s, { ...idleInput(), ult: true }, false);
  ticks(s, 1.5, { ...idleInput(), moveZ: 1 });
  if (!p.leap?.carry) return "leap ally-downed scenario: not leaping with the teammate";
  hurtAlly(s, 9999);
  const down0 = s.ally.down;
  ticks(s, 1, { ...idleInput(), moveZ: 1 });
  if (p.leap?.carry) return "leap ally-downed scenario: the downed teammate is still carried";
  if (!(s.ally.down < down0 - 0.5)) return `leap ally-downed scenario: its stand-up timer did not run (${down0.toFixed(1)} -> ${s.ally.down.toFixed(1)})`;
  if (Math.hypot(s.ally.pos.x - p.pos.x, s.ally.pos.z - p.pos.z) < 5) return "leap ally-downed scenario: the downed teammate still flies along";
  return null;
}
/** The ult and an item pressed together: the leap goes and no item starts with it. */
function checkLeapWithItem(): string | null {
  const s = padRun();
  const p = s.player;
  p.shield = 0;
  p.heals.cell = 2;
  p.ult = 1;
  step(s, { ...idleInput(), ult: true, heal: true }, false);
  if (!p.leap) return "leap-with-item scenario: no leap";
  if (p.healing || s.events.some((e) => e.t === "healStart")) return "leap-with-item scenario: an item started with the leap";
  return null;
}
/** The clocks run on through the glide: the gun's and the arc's cooldowns are spent on landing, and a reload under way is called off at launch. */
function checkLeapClocks(): string | null {
  const s = padRun();
  const p = s.player;
  p.yaw = Math.PI;
  const w = p.weapons[p.slot];
  if (!w) return "leap clocks scenario: no weapon in hand";
  w.mag = 0;
  p.cooldown = 1.2;
  p.tactical = 4;
  p.reload = 1;
  p.ult = 1;
  step(s, { ...idleInput(), ult: true }, false);
  if (!p.leap) return "leap clocks scenario: no leap";
  if (p.reload > 0) return "leap clocks scenario: the reload went on into the leap";
  let flew = 0;
  for (; flew < 20 * 60 && p.leap; flew++) step(s, { ...idleInput(), moveZ: 1 }, false);
  if (flew * TICK < 4.2) return `leap clocks scenario: the glide lasted only ${(flew * TICK).toFixed(1)} s`;
  if (p.cooldown > 0 || p.tactical > 0) return `leap clocks scenario: cooldowns left on landing: gun ${p.cooldown.toFixed(2)} s, arc ${p.tactical.toFixed(2)} s`;
  if (w.mag !== 0) return "leap clocks scenario: the called-off reload still filled the magazine";
  return null;
}
/** A teammate left behind by the leap catches up with the player after the landing. */
function checkLeapAllyCatchesUp(): string | null {
  const s = padRun();
  const p = s.player;
  p.yaw = Math.PI;
  // Too far to be carried: walk the player 25 m south first, leaving the teammate posted.
  s.ally.pos = { ...s.ally.pos, x: s.ally.pos.x + 22 };
  s.ally.pos.y = groundAt(s.ally.pos.x, s.ally.pos.z, 0.4, s.ally.pos.y + 1);
  p.ult = 1;
  step(s, { ...idleInput(), ult: true }, false);
  if (!p.leap || p.leap.carry) return `leap catch-up scenario: leap ${JSON.stringify(p.leap)}`;
  for (let t = 0; t < 20 * 60 && p.leap; t++) step(s, { ...idleInput(), moveZ: 1 }, false);
  ticks(s, 20);
  const gap = Math.hypot(s.ally.pos.x - p.pos.x, s.ally.pos.z - p.pos.z);
  if (gap > 12) return `leap catch-up scenario: the teammate is still ${gap.toFixed(0)} m away 20 s after the landing`;
  return null;
}
/** Gliding toward high ground from below its cliffs still comes down on low ground. */
function checkLeapOffHighGround(): string | null {
  for (const [hx, hz, yaw] of [[-20, -20, -Math.PI / 2], [20, -30, Math.PI / 2], [0, -60, 0], [-10, 30, Math.PI * 0.75]]) {
    const [x, z] = inArea("heart", hx, hz);
    const s = padRun();
    const p = s.player;
    p.pos = { x, y: groundAt(x, z, 0.4, terrainHeight(x, z) + 2), z };
    p.yaw = yaw;
    p.ult = 1;
    step(s, { ...idleInput(), ult: true }, false);
    for (let t = 0; t < 20 * 60 && p.leap; t++) step(s, { ...idleInput(), moveZ: 1 }, false);
    if (p.leap) return `leap scenario: from ${x},${z} still in the air`;
    if (highGround(p.pos.x, p.pos.z)) return `leap scenario: from ${x},${z} landed on high ground at ${p.pos.x.toFixed(0)},${p.pos.z.toFixed(0)}`;
  }
  return null;
}
/** Under a roof the ult does nothing and keeps its charge. */
function checkLeapUnderRoof(): string | null {
  const roof = BOXES.find((b) => {
    const x = (b.x0 + b.x1) / 2;
    const z = (b.z0 + b.z1) / 2;
    const t = terrainHeight(x, z);
    return b.x1 - b.x0 > 4 && b.z1 - b.z0 > 4 && b.y0 - t > 2.5 && b.y0 - t < 6 && !solidAt(x, t + 1, z) && groundAt(x, z, 0.4, t + 0.2) < t + 0.5;
  });
  if (!roof) return "leap scenario: no roof to stand under";
  const s = padRun();
  const p = s.player;
  const x = (roof.x0 + roof.x1) / 2;
  const z = (roof.z0 + roof.z1) / 2;
  p.pos = { x, y: groundAt(x, z, 0.4, terrainHeight(x, z) + 0.2), z };
  p.ult = 1;
  step(s, { ...idleInput(), ult: true }, false);
  if (p.leap || p.ult < 1 || !s.events.some((e) => e.t === "leapBlocked")) return `leap scenario: under the roof at ${x.toFixed(0)},${z.toFixed(0)} leap ${!!p.leap}, charge ${p.ult}`;
  return null;
}
function checkAllyHoldsFire(): string | null {
  const s = newRun(5);
  s.phase = "play";
  const grunt = s.enemies.find((e) => e.kind === "grunt" && e.pos.y < terrainHeight(e.pos.x, e.pos.z) + 0.5)!;
  s.enemies = [grunt];
  const p = s.player;
  // Behind the grunt, out of its sight cone, with the teammate beside.
  p.pos = { x: grunt.pos.x - Math.sin(grunt.face) * 25, y: 0, z: grunt.pos.z + Math.cos(grunt.face) * 25 };
  p.pos.y = groundAt(p.pos.x, p.pos.z, 0.4, 20);
  p.onGround = true;
  placeAlly(s);
  let shots = 0;
  for (let i = 0; i < 180; i++) {
    step(s, idleInput(), false);
    shots += s.events.filter((e) => e.t === "allyShot").length;
  }
  if (shots) return `hold fire scenario: the teammate fired ${shots} shots at an idle robot`;
  return null;
}
/**
 * The shelves remember the last loadout (`Profile.lastKit`): a raid's kit is picked again while the
 * stash holds things like it, the starter weapons when none of its weapons is left, armour goes with
 * the starter weapons, and a save before v20 has none while a v20 one keeps it (well-formed parts only).
 */
function checkLoadout(): string | null {
  const p: Profile = { ...newProfile(), stash: [{ t: "weapon", kind: "pike", rarity: 2 }, { t: "weapon", kind: "lance", rarity: 1 }, { t: "armor", tier: 2 }, { t: "heal", kind: "cell" }, { t: "heal", kind: "cell" }, { t: "weapon", kind: "pike", rarity: 0 }, { t: "armor", tier: 2 }, ...withStarters([])] };
  const starters = (q: Profile, l: { weapons: number[] }) => l.weapons.length === 2 && l.weapons.every((n) => isStarter(q.stash[n]));
  const taken = takeKit(p, { weapons: [0, 1], armor: 2, heals: { cell: 2, battery: 0, syringe: 0, medkit: 0 } });
  const last = taken.profile.lastKit;
  if (JSON.stringify(last) !== JSON.stringify({ weapons: [{ kind: "pike", rarity: 2 }, { kind: "lance", rarity: 1 }], armor: 2, heals: { cell: 2, battery: 0, syringe: 0, medkit: 0 } })) return `loadout scenario: the kit remembered is ${JSON.stringify(last)}`;
  // The stash after the raid holds the common PIKE, the starters and the spare armour: the epic PIKE and the LANCE are gone, so the starters are picked.
  const again = recallLoadout(taken.profile);
  const st = taken.profile.stash;
  if (!starters(taken.profile, again) || st[again.armor ?? -1]?.t !== "armor" || again.heals.cell !== 0) return `loadout scenario: after the raid the shelves picked ${JSON.stringify(again)} from ${JSON.stringify(st)}`;
  // Brought home: all picked again.
  const home: Profile = { ...taken.profile, stash: [...st, { t: "weapon", kind: "lance", rarity: 1 }, { t: "weapon", kind: "pike", rarity: 2 }, { t: "heal", kind: "cell" }] };
  const back = recallLoadout(home);
  const names = back.weapons.map((n) => { const i = home.stash[n]; return i.t === "weapon" ? `${i.kind}${i.rarity}` : "?"; }).join();
  if (names !== "pike2,lance1" || back.heals.cell !== 1) return `loadout scenario: with the kit home the shelves picked ${names}, ${back.heals.cell} cells`;
  // A starter and a stash weapon: remembered as such, and picked again as such (not the common PIKE for the starter one);
  // the LANCE is gone after the raid, so the other starter takes its slot and two weapons go out again.
  const mixed = takeKit(p, { ...emptyLoadout(), weapons: [p.stash.findIndex((i) => isStarter(i) && i.t === "weapon" && i.kind === "pike"), 1] });
  const re = recallLoadout(mixed.profile);
  const reNames = re.weapons.map((n) => { const i = mixed.profile.stash[n]; return i.t === "weapon" ? `${i.kind}${i.rarity}${i.starter ? "*" : ""}` : "?"; }).join();
  if (!mixed.profile.lastKit?.weapons[0]?.starter || reNames !== "pike0*,talon0*") return `loadout scenario: a starter PIKE and the LANCE (gone) were picked again as ${reNames}`;
  // One of two stash weapons left: it is picked, and a starter fills the other slot.
  const one: Profile = { ...taken.profile, stash: [...st, { t: "weapon", kind: "lance", rarity: 1 }] };
  const oneNames = recallLoadout(one).weapons.map((n) => { const i = one.stash[n]; return i.t === "weapon" ? `${i.kind}${i.rarity}${i.starter ? "*" : ""}` : "?"; }).join();
  if (oneNames !== "lance1,pike0*") return `loadout scenario: with only the LANCE of the kit home the shelves picked ${oneNames}`;
  // No weapon picked: the starter weapons go, armour too, and they stay in the stash.
  const plain = takeKit(p, { ...emptyLoadout(), armor: 2 });
  if (!plain.kit.weapons.every((w) => w.starter) || plain.kit.weapons.length !== 2 || plain.kit.armor !== 2 || plain.profile.stash.filter(isStarter).length !== 2) return `loadout scenario: the starter weapons with armour came out as ${JSON.stringify(plain.kit)}`;
  if (!starters(newProfile(), recallLoadout(newProfile()))) return "loadout scenario: a new profile's shelves do not pick the starter weapons";
  // Saves: before v20 none; v20 keeps it, cleaned.
  const v19 = parseProfile(JSON.parse(JSON.stringify({ ...taken.profile, v: 19 })));
  if (!v19 || v19.v !== SAVE_V || v19.lastKit !== null) return `loadout scenario: a v19 save loaded with ${JSON.stringify(v19?.lastKit)}`;
  const v20 = parseProfile(JSON.parse(JSON.stringify(taken.profile)));
  if (JSON.stringify(v20?.lastKit) !== JSON.stringify(last)) return `loadout scenario: a v20 save loaded with ${JSON.stringify(v20?.lastKit)}`;
  const junk = parseProfile(JSON.parse(JSON.stringify({ ...taken.profile, lastKit: { weapons: [{ kind: "nope", rarity: 0 }, { kind: "pike", rarity: 9 }, { kind: "talon", rarity: 3, loan: true }], armor: 7, heals: { cell: 99, medkit: -1 } } })));
  if (JSON.stringify(junk?.lastKit) !== JSON.stringify({ weapons: [{ kind: "talon", rarity: 3 }], armor: 0, heals: { cell: HEALS.cell.max, battery: 0, syringe: 0, medkit: 0 } })) return `loadout scenario: a save with bad picks loaded as ${JSON.stringify(junk?.lastKit)}`;
  // A v22 save went out with weapons lent when it picked none: it gains the starter weapons, and its shelves pick them.
  const { stash: oldStash } = taken.profile;
  const v22 = parseProfile(JSON.parse(JSON.stringify({ ...taken.profile, v: 22, stash: oldStash.filter((i) => !isStarter(i)), lastKit: { weapons: [], armor: 2, heals: { cell: 0, battery: 0, syringe: 0, medkit: 0 } } })));
  if (!v22 || v22.v !== SAVE_V || v22.stash.filter(isStarter).length !== 2 || !starters(v22, recallLoadout(v22))) return `loadout scenario: a v22 save loaded with ${JSON.stringify(v22?.stash)}`;
  // The factory's materials count among the valuables still wanted, and claim stash room before what nothing needs.
  const fac = factoryNeeded(newProfile());
  if (fac.parts !== FACTORY.levels.reduce((n, l) => n + (l.cost?.items.find(([k]) => k === "parts")?.[1] ?? 0), 0) || !(wanted(newProfile()).circuit >= fac.circuit)) return `loadout scenario: the factory wants ${JSON.stringify(fac)}`;
  return null;
}

/**
 * The stash: a raid takes its kit out, getting off brings it and the haul home, a wipe keeps only the
 * pouch, and the starter weapons are always in the stash: never lost, never sold, taking no room.
 */
function checkSettle(): string | null {
  let p = bareProfile();
  const start = p.stash.length;
  const own = (q: Profile, kind: string) => q.stash.findIndex((i) => i.t === "weapon" && i.kind === kind && !isStarter(i));
  if (p.stash.filter(isStarter).map((i) => (i.t === "weapon" ? `${i.kind}${i.rarity}` : "?")).join() !== "pike0,talon0") return `starter scenario: a new profile's starters are ${JSON.stringify(p.stash.filter(isStarter))}`;
  // Two stash weapons and a cell in; the cell is used up, a rare PIKE is picked up instead of the HORNET.
  const taken = takeKit(p, { weapons: [own(p, "pike"), own(p, "hornet")], armor: null, heals: { cell: 1, battery: 0, syringe: 0, medkit: 0 } });
  if (taken.kit.weapons.some((w) => w.starter) || taken.kit.heals.cell - issuedHeals(p).cell !== 1) return `settle scenario: the stash kit came out wrong (${JSON.stringify(taken.kit)})`;
  if (taken.profile.stash.length !== start - 3) return `settle scenario: taking the kit left ${taken.profile.stash.length} things in the stash, not ${start - 3}`;
  const s = newRun(5, taken.kit);
  if (s.player.weapons.map((w) => w?.kind).join() !== "pike,hornet") return `settle scenario: the raid started with ${s.player.weapons.map((w) => w?.kind).join()}`;
  s.player.heals = { cell: 0, battery: 0, syringe: 1, medkit: 0 };
  s.player.weapons[1] = { kind: "pike", rarity: 1, mag: -1 };
  s.player.armor = 2;
  s.player.haul = ["core", "circuit", "parts", "parts"];
  s.outcome = "extracted";
  const won = settle(taken.profile, s);
  const kinds = won.home.map((i) => i.t).sort().join();
  if (kinds !== "armor,heal,valuable,valuable,valuable,valuable,weapon,weapon") return `settle scenario: getting off brought home ${kinds}`;
  // The gear goes into the stash; the valuables onto the base's counts, taking no room.
  if (won.profile.stash.length !== taken.profile.stash.length + 4 || JSON.stringify(won.profile.res) !== JSON.stringify({ parts: 2, circuit: 1, core: 1 }) || won.profile.extracted !== 1 || won.profile.raids !== 1) return `settle scenario: the stash (${won.profile.stash.length - taken.profile.stash.length} more) or the counts (${JSON.stringify(won.profile.res)}) did not take what came home`;
  // Manual 目標 (目標にする / 地図で見る) lasts one sortie: settle clears it on return (alive or wipe).
  // The raid's own State.goal is fixed at start, so guidance during that sortie is unchanged.
  const hunting = { ...taken.profile, goal: "core" as const };
  if (settle(hunting, s).profile.goal !== null) return "goal scenario: settling alive left the hunt target set";
  // A wipe: the kit is gone, and of the haul only the best that fits the pouch comes back.
  s.outcome = "dead";
  const lost = settle(taken.profile, s);
  if (settle(hunting, s).profile.goal !== null) return "goal scenario: settling a wipe left the hunt target set";
  if (lost.home.map((i) => (i.t === "valuable" ? i.kind : i.t)).join() !== "core") return `settle scenario: a wipe kept ${JSON.stringify(lost.home)}, not the core`;
  if (bestFitValuables(["parts", "parts", "circuit"]).join() !== "parts,circuit" || bestFitValuables(["parts", "core", "parts"]).join() !== "core") return "pouch scenario: the pouch did not keep the most valuable fit";
  // No weapon picked: the starter weapons go and stay in the stash; getting off brings home every heal left, the issued ones too.
  const free = takeKit(p, { weapons: [], armor: null, heals: { cell: 0, battery: 0, syringe: 0, medkit: 0 } });
  if (!free.kit.weapons.every((w) => w.starter) || free.kit.weapons.map((w) => w.kind).join() !== "pike,talon" || free.profile.stash.length !== start) return `starter scenario: the starter kit came out as ${JSON.stringify(free.kit)}, leaving ${free.profile.stash.length} things in the stash`;
  if (JSON.stringify(free.kit.heals) !== JSON.stringify(issuedHeals(p)) || JSON.stringify(starterKit().weapons) !== JSON.stringify(free.kit.weapons) || JSON.stringify(starterKit().heals) !== JSON.stringify(free.kit.heals)) return `starter scenario: the starter kit ${JSON.stringify(free.kit)} is not starterKit() ${JSON.stringify(starterKit())}`;
  const f = newRun(6, free.kit);
  f.outcome = "extracted";
  f.player.heals = { cell: 0, battery: 0, syringe: 3, medkit: 0 };
  const back = settle(free.profile, f);
  if (back.home.map((i) => (i.t === "heal" ? i.kind : i.t)).join() !== "syringe,syringe,syringe") return `starter scenario: getting off with the starters brought home ${JSON.stringify(back.home)}, not the three syringes left`;
  if (back.profile.stash.filter(isStarter).length !== 2) return "starter scenario: the starter weapons are not in the stash after getting off";
  // A wipe with a starter swapped on the island for a found gun: the starters are in the stash, and picked, for the next raid.
  const w = newRun(6, free.kit);
  w.player.weapons[0] = { kind: "lance", rarity: 2, mag: -1 };
  w.outcome = "dead";
  const wiped = settle(free.profile, w).profile;
  const next = recallLoadout(wiped);
  if (wiped.stash.filter(isStarter).length !== 2 || next.weapons.length !== 2 || !next.weapons.every((n) => isStarter(wiped.stash[n]))) return `starter scenario: after a wipe the stash holds ${JSON.stringify(wiped.stash.filter(isStarter))} and the shelves pick ${JSON.stringify(next.weapons)}`;
  // Not for sale, no room taken, no allowance: and a save with one missing or doubled has exactly the two again.
  const pin = p.stash.findIndex(isStarter);
  if (sell(p, pin) !== p || stashUsed(p) !== start - 2) return "starter scenario: a starter weapon was sold, costs a depot's allowance or takes stash room";
  const odd = parseProfile(JSON.parse(JSON.stringify({ ...p, stash: [p.stash[0], p.stash[0], { t: "weapon", kind: "lance", rarity: 3, starter: true }, ...p.stash.slice(2)] })));
  const pins = odd?.stash.filter(isStarter).map((i) => (i.t === "weapon" ? `${i.kind}${i.rarity}` : "?")).sort().join();
  if (pins !== "pike0,talon0" || odd?.stash.some((i) => i.t === "weapon" && i.kind === "lance")) return `starter scenario: a save with a doubled starter and a forged one loaded as ${JSON.stringify(odd?.stash)}`;
  // Trading and a full stash.
  const cash = p.cash;
  const bought = buy(p, wares(p)[0]);
  if (!bought || bought.cash !== cash - price(wares(p)[0]) || bought.stash.length !== start + 1) return "trader scenario: buying did not take the price and add the item";
  if (sell(bought, bought.stash.length - 1).cash >= cash) return "trader scenario: selling paid back at least the price";
  // A stash full of other things still holds the starter weapons, which take no room.
  p = { ...p, stash: [...Array.from({ length: META.stash }, (): Gear => ({ t: "heal", kind: "cell" })), ...withStarters([])] };
  if (buy(p, wares(p)[0])) return "trader scenario: bought into a full stash";
  const full = settle(p, f);
  // Overflow waits for 倉庫の整理 (pending); cash does not rise from a silent sale.
  if (stashUsed(full.profile) !== META.stash || full.profile.stash.filter(isStarter).length !== 2 || full.pending.length !== full.home.length || full.profile.pending.length !== full.home.length || full.soldFor !== 0 || full.profile.cash !== p.cash + full.income + (full.spoils ?? 0)) return "full stash scenario: what did not fit was not left pending";
  // Armour from the stash, swapped on the island for a better one, is left on the ground, not lost.
  const worn = padRun();
  worn.player.armor = 1;
  worn.loot = [];
  worn.loot.push({ id: 9100, kind: "armor", rarity: 2, pos: { ...worn.player.pos }, vel: { x: 0, y: 0, z: 0 }, age: 1 });
  step(worn, idleInput(), false);
  if (worn.player.armor !== 2 || !worn.loot.some((l) => l.kind === "armor" && l.rarity === 1 && dist2d(l.pos, worn.player.pos) < 2)) return `armor scenario: after the upgrade the player wears ${worn.player.armor} and the old armour ${worn.loot.some((l) => l.kind === "armor") ? "lies there" : "is gone"}`;
  // ...and it can be put back on with the use key, leaving the better one there, without a fresh shield.
  ticks(worn, 1);
  worn.player.shield = 10;
  const press = idleInput();
  press.interact = true;
  step(worn, press, false);
  step(worn, idleInput(), false);
  if (worn.player.armor !== 1 || worn.player.shield > 10 || !worn.loot.some((l) => l.kind === "armor" && l.rarity === 2 && l.worn)) return `armor scenario: putting the old armour back on left the player in ${worn.player.armor} with shield ${worn.player.shield}`;
  worn.outcome = "extracted";
  if (!settle(bareProfile(), worn).home.some((i) => i.t === "armor" && i.tier === 1)) return "armor scenario: the armour put back on did not come home";
  // One slot left, and a common and an epic weapon come home: the epic is kept.
  const one = { ...p, stash: p.stash.slice(1) };
  f.player.heals.syringe = 2;
  f.player.weapons = [{ kind: "pike", rarity: 0, mag: -1 }, { kind: "lance", rarity: 2, mag: -1 }];
  const kept = settle(one, f).profile.stash.filter((i) => !isStarter(i)).at(-1);
  if (kept?.t !== "weapon" || kept.rarity !== 2) return `full stash scenario: the last slot went to ${JSON.stringify(kept)}, not the epic LANCE`;
  if (parseProfile(JSON.parse(JSON.stringify(won.profile)))?.stash.length !== won.profile.stash.length || parseProfile({ v: 2 }) !== null) return "storage scenario: a saved profile does not load back";
  return null;
}

/**
 * The depots: walking up switches one on; its use key sends a full bag home or, with the bag
 * empty and no fight on, leaves the raid there after a wait that a fight or a step away breaks
 * off; it never takes a press meant for loot. What was sent home survives a wipe, the depots
 * and the explored map are kept, and a later raid starts on the ground at a depot already on.
 */
function checkDepots(): string | null {
  const PADD = depotIndex("pad");
  const d = DEPOTS[PADD];
  const press = idleInput();
  press.interact = true;
  const stand = (s: State, x = d.x, z = d.z) => {
    s.player.pos = { x, y: groundAt(x, z, PLAYER.radius, d.y + 0.3), z };
    s.player.onGround = true;
  };
  if (newRun(5).depots.some(Boolean) || newRun(5).sent.length) return "depot scenario: a raid started the usual way has a depot on or something sent";
  if (DEPOTS.length !== POIS.length || POIS.some((p) => depotIndex(p.id) < 0)) return "depot scenario: not one depot per POI";

  // Walking up the road to the supply depot's switches it on, once, and not from further off.
  const SUP = depotIndex("supply");
  const sup = DEPOTS[SUP];
  const walk = padRun();
  const back = { x: sup.x - Math.sin(sup.yaw) * 12, z: sup.z + Math.cos(sup.yaw) * 12 };
  stand(walk, back.x, back.z);
  walk.player.yaw = sup.yaw;
  walk.player.pitch = 0;
  let on = 0;
  let early = false;
  const fwd = idleInput();
  fwd.moveZ = 1;
  fwd.noClimb = true;
  for (let i = 0; i < 4 / TICK && dist2d(walk.player.pos, sup) > 1; i++) {
    step(walk, fwd, false);
    on += walk.events.filter((e) => e.t === "depotOn" && e.poi === "supply").length;
    if (walk.depots[SUP] && dist2d(walk.player.pos, sup) > DEPOT.radius + 0.5) early = true;
  }
  if (!walk.depots[SUP] || on !== 1 || early || walk.depots.filter(Boolean).length !== 1) return `depot scenario: walking up left it ${walk.depots[SUP] ? "on" : "off"} after ${on} depotOn events (early ${early}), ${walk.depots.filter(Boolean).length} on`;
  if (cellOf(walk.player.pos.x, walk.player.pos.z) < 0 || !walk.seen[cellOf(walk.player.pos.x, walk.player.pos.z)] || !walk.seen[cellOf(back.x, back.z)]) return "depot scenario: the cells walked through were not marked explored";
  if (walk.seen.filter(Boolean).length > (2 * DEPOT.sight + 1) ** 2 * 3) return `depot scenario: a short walk explored ${walk.seen.filter(Boolean).length} cells`;
  if (decodeSeen(encodeSeen(walk.seen)).join() !== walk.seen.join() || decodeSeen("zz").some(Boolean)) return "depot scenario: the explored map does not survive saving";

  // With a bag, the use key sends it home: the bag is empty and the raid's worth unchanged.
  const s = padRun();
  s.depots[PADD] = true;
  stand(s);
  s.player.haul = ["core", "circuit", "parts"];
  const worth = haulAndSentWorth(s);
  step(s, press, false);
  const sentEv = s.events.find((e): e is Extract<GameEvent, { t: "deposit" }> => e.t === "deposit");
  if (s.player.haul.length || s.sent.join() !== "core,circuit,parts" || haulAndSentWorth(s) !== worth || sentEv?.n !== 3 || sentEv.value !== worth || s.leaving) return `depot scenario: sending the bag left haul ${s.player.haul.join()}, sent ${s.sent.join()}, worth ${haulAndSentWorth(s)} of ${worth}`;
  // ...and it comes home after a wipe, with the depot and the explored map kept for later raids.
  s.outcome = "dead";
  const old = { ...bareProfile(), depots: ["supply" as const] };
  const after = settle(old, s);
  const home = after.home.filter((i) => i.t === "valuable").map((i) => (i.t === "valuable" ? i.kind : "")).sort().join();
  if (home !== "circuit,core,parts") return `depot scenario: a wipe brought home ${home}, not what was sent`;
  if (after.profile.depots.join() !== "supply,pad" || after.profile.seen !== encodeSeen(s.seen) || !decodeSeen(after.profile.seen).some(Boolean)) return `depot scenario: the profile kept depots ${after.profile.depots.join()} and ${decodeSeen(after.profile.seen).filter(Boolean).length} explored cells`;

  // With the bag empty, the use key leaves the raid there, after DEPOT.leave seconds standing still.
  const go = padRun();
  go.depots[PADD] = true;
  stand(go);
  step(go, press, false);
  if (!go.leaving || !go.events.some((e) => e.t === "leaveStart")) return "depot scenario: an empty bag at a depot did not start leaving";
  ticks(go, DEPOT.leave - 0.5);
  if (phaseOf(go) !== "play") return "depot scenario: left before the wait was over";
  ticks(go, 1);
  if (phaseOf(go) !== "done" || go.outcome !== "extracted" || go.leftAt !== "pad" || go.extractedAt !== null) return `depot scenario: after the wait phase ${go.phase}, outcome ${go.outcome}, left at ${go.leftAt}`;

  // A squad engaging breaks the wait off, and while one fights the depot takes no press.
  const fight = padRun();
  fight.depots[PADD] = true;
  stand(fight);
  fight.player.iframes = 999;
  step(fight, press, false);
  ticks(fight, 1);
  const squad = fight.squads.length;
  fight.squads.push({ name: "test", poi: -1, patrol: [], leg: 0, engaged: false, roam: false, sinceSeen: 0, last: { x: d.x, z: d.z } });
  const near = spawnEnemy(fight, "grunt", d.x + DEPOT.safe - 15, d.z, -1, squad);
  engageSquad(fight, squad, near);
  step(fight, idleInput(), false);
  if (fight.leaving || !fight.events.some((e) => e.t === "leaveCancel")) return "depot scenario: a robot fighting nearby did not break off leaving";
  if (useTarget(fight)) return `depot scenario: the depot was offered with a robot fighting nearby (${useTarget(fight)?.kind})`;
  // A fight left behind (the titan never stands down) does not shut the depots once it is outrun.
  near.pos = { x: d.x + DEPOT.safe + 15, y: near.pos.y, z: d.z };
  if (useTarget(fight)?.kind !== "depot") return "depot scenario: the depot was not offered with the only fighting robot far off";
  // 倉庫が満杯の切り上げ: haul may stay in the bag while leaving (does not cancel).
  const fill = padRun();
  fill.depots[PADD] = true;
  stand(fill);
  step(fill, press, false);
  ticks(fill, 1);
  fill.player.haul.push("parts");
  step(fill, idleInput(), false);
  if (!fill.leaving || fill.player.haul.join() !== "parts") return "depot scenario: filling the bag while leaving should keep leaving with the haul";
  // Sending what was picked up at the depot breaks leaving off and deposits.
  const send = padRun();
  send.depots[PADD] = true;
  stand(send);
  step(send, press, false);
  ticks(send, 1);
  send.player.haul.push("parts");
  step(send, press, false);
  if (send.leaving || send.sent.join() !== "parts") return "depot scenario: sending what was picked up while leaving did not break off leaving";
  // Walking away breaks it off too.
  const away = padRun();
  away.depots[PADD] = true;
  stand(away);
  step(away, press, false);
  ticks(away, 1);
  stand(away, d.x + Math.cos(d.yaw) * (PLAYER.interactRange + 2.5), d.z + Math.sin(d.yaw) * (PLAYER.interactRange + 2.5));
  step(away, idleInput(), false);
  if (away.leaving || !away.events.some((e) => e.t === "leaveCancel")) return "depot scenario: walking away did not break off leaving";

  // A bin or a weapon within reach takes the press before the depot does.
  // Same cell as the player: USE.prefer.bin/weapon beats depot when distances match (a bin 1 m
  // off loses to a depot underfoot — prefer is soft metres, not a hard order).
  const loot = padRun();
  loot.depots[PADD] = true;
  stand(loot);
  const p = loot.player;
  loot.bins.push({ id: 9300, x: p.pos.x, y: p.pos.y, z: p.pos.z, poi: PAD, open: false, top: false, vault: false, outside: false });
  if (useTarget(loot)?.kind !== "bin") return `depot scenario: with a bin in reach the press went to ${useTarget(loot)?.kind}`;
  loot.bins.pop();
  loot.loot.push({ id: 9301, kind: "weapon", rarity: 1, weapon: { kind: "pike", rarity: 1, mag: -1 }, pos: { ...p.pos }, vel: { x: 0, y: 0, z: 0 }, age: 1 });
  if (useTarget(loot)?.kind !== "weapon") return `depot scenario: with a weapon in reach the press went to ${useTarget(loot)?.kind}`;

  // A raid started from a depot already on begins at it, on the ground, in its region, with the teammate.
  const wreck = DEPOTS[depotIndex("wreck")];
  const from = newRun(5, starterKit(), "reservoir", { depots: ["pad", "wreck"], from: "wreck" });
  ticks(from, 1);
  const fp = from.player;
  if (from.region !== "harbor" || phaseOf(from) !== "play" || dist2d(fp.pos, wreck) > PLAYER.interactRange + 1 || useTarget(from)?.kind !== "depot" || Math.abs(fp.pos.y - wreck.y) > 0.5 || !from.ally.active || dist2d(from.ally.pos, fp.pos) > 4 || !from.depots[depotIndex("pad")] || !from.depots[depotIndex("wreck")])
    return `depot scenario: starting from the wreck's depot gave region ${from.region}, phase ${from.phase}, player at ${fp.pos.x.toFixed(1)},${fp.pos.y.toFixed(1)},${fp.pos.z.toFixed(1)}, teammate ${from.ally.active ? dist2d(from.ally.pos, fp.pos).toFixed(1) : "inactive"}`;
  // ...but not from one that is not on: that raid starts at its region's way in as usual.
  const off = newRun(5, starterKit(), "reservoir", { depots: ["pad"], from: "wreck" });
  if (off.region !== "reservoir" || dist2d(off.player.pos, entryOf(regionOf("reservoir").entries[0])) > 1) return `depot scenario: starting from a depot that is off began in ${off.region} at ${off.player.pos.x.toFixed(0)},${off.player.pos.z.toFixed(0)}`;

  // A raid started from any depot is not seen at once: standing still there for 15 s, no squad fights.
  const every = DEPOTS.map((x) => x.poi);
  for (const x of DEPOTS)
    for (const seed of [11, 222, 777, 4242]) {
      const q = newRun(seed, starterKit(), "reservoir", { depots: every, from: x.poi });
      ticks(q, 15);
      if (q.squads.some((sq) => sq.engaged) || q.player.hp < PLAYER.hp) return `depot scenario: a raid started from the ${x.poi} depot (seed ${seed}) was in a fight within 15 s`;
    }

  // Saves from before the depots load with none on and nothing explored; unknown depots are dropped.
  const { depots: _d, seen: _s, ...v5 } = bareProfile();
  const loaded = parseProfile(JSON.parse(JSON.stringify({ ...v5, v: 5 })));
  if (loaded?.v !== SAVE_V || loaded.depots.length || loaded.seen !== "") return `depot scenario: a v5 save loaded as ${JSON.stringify(loaded && { v: loaded.v, depots: loaded.depots, seen: loaded.seen })}`;
  const kept = parseProfile(JSON.parse(JSON.stringify({ ...after.profile, depots: ["pad", "nowhere", "pad"] })));
  if (kept?.depots.join() !== "pad" || kept.seen !== after.profile.seen) return `depot scenario: a v7 save loaded depots ${kept?.depots.join()}`;
  // A v6 save's explored map was drawn over the world before it widened: it is dropped, the depots stay.
  const v6 = parseProfile(JSON.parse(JSON.stringify({ ...after.profile, v: 6 })));
  if (v6?.v !== SAVE_V || v6.seen !== "" || v6.depots.join() !== after.profile.depots.join()) return `depot scenario: a v6 save loaded as ${JSON.stringify(v6 && { v: v6.v, depots: v6.depots, seen: v6.seen.length })}`;
  // A v9 save dropped from the air over a smaller world: it starts at its region's first way in, its explored map dropped.
  if (!after.profile.seen) return "depot scenario: the raid explored nothing to save";
  // A v11 save's explored map was drawn over the narrower world: it is dropped, the rest stays.
  const v11 = parseProfile(JSON.parse(JSON.stringify({ ...after.profile, v: 11 })));
  if (v11?.v !== SAVE_V || v11.seen !== "" || v11.depots.join() !== after.profile.depots.join() || v11.entries.join() !== after.profile.entries.join()) return `depot scenario: a v11 save loaded as ${JSON.stringify(v11 && { v: v11.v, seen: v11.seen.length, entries: v11.entries })}`;
  // A v24 save's explored map was drawn over the world before it widened west: it is dropped, the rest stays.
  const v24 = parseProfile(JSON.parse(JSON.stringify({ ...after.profile, v: 24 })));
  if (v24?.v !== SAVE_V || v24.seen !== "" || v24.depots.join() !== after.profile.depots.join() || v24.entries.join() !== after.profile.entries.join()) return `depot scenario: a v24 save loaded as ${JSON.stringify(v24 && { v: v24.v, seen: v24.seen.length, entries: v24.entries })}`;
  const v9 = parseProfile(JSON.parse(JSON.stringify({ ...after.profile, v: 9, entry: undefined, region: "harbor" })));
  if (v9?.v !== SAVE_V || v9.seen !== "" || v9.entry !== regionOf("harbor").entries[0] || v9.depots.join() !== after.profile.depots.join()) return `depot scenario: a v9 save loaded as ${JSON.stringify(v9 && { v: v9.v, entry: v9.entry, seen: v9.seen.length })}`;
  return null;
}

/**
 * A start from a depot (`DEPOT`): only from one that is on and that a node held opens a start
 * from, and with the same loadout as a start at a way in (the depots' allowance is gone, v59).
 */
function checkDepotBudget(): string | null {
  const base: Profile = {
    ...bareProfile(3),
    poiState: { ...bareProfile(3).poiState, yard: { state: "own" }, supply: { state: "own" }, quarry: { state: "own" }, lodge: { state: "own" } },
    depots: ["yard", "supply"],
    stash: [{ t: "weapon", kind: "pike", rarity: 3 }, { t: "weapon", kind: "hornet", rarity: 2 }, { t: "armor", tier: 3 }, ...withStarters([])],
  };
  const full = { ...emptyLoadout(), weapons: [0, 1], armor: 2 };
  const fromDepot = takeKit(base, full, "yard");
  const fromWay = takeKit(base, full, null);
  if (!fromDepot || !fromWay || JSON.stringify(fromDepot.kit) !== JSON.stringify(fromWay.kit) || fromDepot.kit.weapons.length !== 2 || fromDepot.kit.armor !== 3) return "depot start: the best of the stash did not go along from a depot as from a way in";
  if (!fitsStart(base, "yard") || !fitsStart(base, null) || fitsStart(base, "wreck") || takeKit(base, full, "wreck") !== null) return "depot start: a start from a depot that is not on was allowed, or one that is on refused";
  if (fitsStart({ ...base, poiState: bareProfile(3).poiState }, "yard")) return "depot start: a depot whose node is not held opened a start";
  const old = parseProfile(JSON.parse(JSON.stringify({ ...base, v: 58, depotSent: { yard: 2000, supply: 0 } })));
  if (!old || old.v !== SAVE_V || "depotSent" in old || old.depots.join() !== "yard,supply") return `depot start: a v58 save with a depot's record loaded as ${JSON.stringify(old && [old.v, old.depots, "depotSent" in old])}`;
  return null;
}

/** The hideout: building takes exactly its items and credits, each module's benefit is real, the top levels are the last. */
function checkHideout(): string | null {
  const give = (p: Profile, list: [ValuableKind, number][]): Profile => ({ ...p, res: addRes(p.res, list.flatMap(([k, n]) => Array.from({ length: n }, () => k))) });
  // Every level asks only for kinds some POI holds, and only for modules that exist.
  for (const m of MODULES)
    for (const l of HIDEOUT[m].levels) {
      for (const [k] of l.items) if (!poisWith(k).length) return `hideout scenario: ${m} needs ${k}, which no POI holds`;
    }
  // Cores lie only at the deep POIs (and with the titan): no POI of a tier under `CORE.tier` is a source of them.
  const shallow = poisWith("core").filter((id) => id !== "pad" && (TIER[id as NodeId] ?? 0) < CORE.tier);
  if (shallow.length || !poisWith("core").length || !poisWith("parts").length) return `hideout scenario: cores come from ${poisWith("core").join(",")}, of them shallow ${shallow.join(",")}`;
  // The trader sells every valuable from the start: credits stand in for a part a level still lacks.
  const sold = wares(bareProfile(1)).flatMap((i) => (i.t === "valuable" ? [i.kind] : []));
  if (Object.keys(VALUABLES).some((k) => !sold.includes(k as keyof typeof VALUABLES))) return `hideout scenario: the trader sells only ${sold.join(",")}`;
  if (sources("core")[0]?.share === undefined) return "hideout scenario: the core has no source";
  // A raid hunting cores is pointed at a deep POI whose bins are still shut, not only at the titan.
  const hunt = newRun(21, starterKit(), "harbor", { goal: "core", goalHave: 0, goalNeed: 1 });
  const spot = huntSpot(hunt);
  if (!spot || !POIS.some((o) => o.name === spot.place && (TIER[o.id as NodeId] ?? 0) >= CORE.tier)) return `hideout scenario: a hunt for cores in the harbor points at ${spot?.place ?? "nothing"}`;
  // Once that POI's vault and top bins are open it holds no more cores, though its plain bins are shut: the hunt moves on.
  const spent = POIS.findIndex((o) => o.name === spot.place);
  for (const b of hunt.bins) if (b.poi === spent && binHolds(b, "core")) b.open = true;
  if (!hunt.bins.some((b) => b.poi === spent && !b.open)) return "hideout scenario: the hunted POI has no plain bin to leave shut";
  const moved = huntSpot(hunt);
  if (moved?.place === spot.place) return `hideout scenario: a hunt for cores still points at ${spot.place} with its vault and top bins open`;
  // A core out of a top bin lies on the ground with no POI named (`from` -1): the hunt still reads it as its POI's while it lies there.
  const topRun = newRun(22, starterKit(), "harbor", { goal: "core", goalHave: 0, goalNeed: 1 });
  const topBin = topRun.bins.find((b) => b.top && binHolds(b, "core"));
  if (!topBin) return "hideout scenario: no top bin holds a core";
  const topPoi = POIS[topBin.poi];
  topRun.player.pos = { x: topPoi.x, y: topRun.player.pos.y, z: topPoi.z };
  for (const b of topRun.bins) if (b.poi === topBin.poi && binHolds(b, "core")) b.open = true;
  if (huntSpot(topRun)?.place === topPoi.name) return `hideout scenario: a hunt for cores points at ${topPoi.name} with nothing of it left`;
  topRun.loot.push({ id: topRun.nextId++, kind: "valuable", valuable: "core", rarity: VALUABLES.core.rarity, from: -1, pos: { x: topBin.x + 2, y: topBin.y, z: topBin.z }, vel: { x: 0, y: 0, z: 0 }, age: 1 });
  if (huntSpot(topRun)?.place !== topPoi.name) return `hideout scenario: a core lying by ${topPoi.name}'s top bin is not hunted (${huntSpot(topRun)?.place ?? "nothing"})`;
  // The infirmary's first level: a part short it cannot be built; with them it takes exactly its valuables and credits, from the base's counts.
  const first = HIDEOUT.infirmary.levels[0];
  const lacking = first.items.map(([k, n]): [ValuableKind, number] => [k, k === "parts" ? n - 1 : n]);
  let p = { ...bareProfile(), cash: 5000 };
  p = give(p, lacking);
  if (canBuild(p, "infirmary") || build(p, "infirmary")) return "hideout scenario: the infirmary was built a part short";
  p = give(p, [["parts", 1], ["circuit", 2]]);
  const before = p.stash.length;
  const built = done(build(p, "infirmary"));
  if (!built || built.hideout.infirmary !== 1 || built.cash !== p.cash - first.cash || built.stash.length !== before || built.res.parts !== 0 || built.res.circuit !== 2)
    return `hideout scenario: building the infirmary took ${p.cash - (built?.cash ?? p.cash)} credits and left ${JSON.stringify(built?.res)}`;
  // The level is also built buying what it lacks: a part short, the trader's price for a part goes with the level's credits and the base's own parts; with nothing lacking, or the credits short of both, it is not.
  const partShort = give({ ...bareProfile(), cash: 5000 }, lacking);
  const part = buyPrice({ t: "valuable", kind: "parts" });
  const bought = done(buildBuying(partShort, "infirmary"));
  if (shortPrice(partShort, "infirmary") !== part || bought?.hideout.infirmary !== 1 || bought.cash !== 5000 - part - first.cash || bought.res.parts !== 0)
    return `hideout scenario: a part short, buying built Lv${bought?.hideout.infirmary} for ${5000 - (bought?.cash ?? 5000)} credits (a part is ${part})`;
  if (buildBuying(p, "infirmary") || shortPrice(p, "infirmary") !== 0 || buildBuying({ ...partShort, cash: first.cash + part - 1 }, "infirmary") || build(partShort, "infirmary"))
    return "hideout scenario: a level was bought with nothing lacking, or a credit short, or built a part short";
  // The valuables are bought and sold as counts: a full stash does not stop a buy, and a sale pays the worth.
  const packed = { ...bareProfile(), cash: 5000, stash: Array.from({ length: META.stash }, (): Gear => ({ t: "heal", kind: "cell" })) };
  const more = buy(packed, { t: "valuable", kind: "core" });
  if (!more || more.res.core !== 1 || more.stash.length !== packed.stash.length || sellRes(more, "core").cash !== more.cash + VALUABLES.core.value || sellRes(more, "core").res.core !== 0 || sellRes(packed, "core") !== packed)
    return `hideout scenario: buying a core into a full stash gave ${JSON.stringify(more?.res)}, or selling it paid ${more ? sellRes(more, "core").cash - more.cash : 0}`;
  // A module's level waits only for its own level before it: the second level is built on the first alone.
  const second = HIDEOUT.storage.levels[1];
  const up = done(build(give({ ...bareProfile(), cash: second.cash, hideout: { ...emptyHideout(), storage: 1 } }, second.items), "storage"));
  if (up?.hideout.storage !== 2 || MODULES.some((m) => m !== "storage" && up.hideout[m] !== 0)) return `hideout scenario: the storage's second level on the first alone left ${JSON.stringify(up?.hideout)}`;
  // Every module's top level asks for cores, so the rarest valuable keeps a use.
  for (const m of MODULES) if (!HIDEOUT[m].levels.at(-1)!.items.some(([k]) => k === "core")) return `hideout scenario: ${m}'s top level asks for no core`;
  // The starter heals and the infirmary's are issued to every kit, starter weapons or not; what is left comes home.
  const sick = { ...bareProfile(), hideout: { ...emptyHideout(), infirmary: 2 } };
  const startKit = takeKit(sick, { weapons: [], armor: null, heals: { cell: 0, battery: 0, syringe: 0, medkit: 0 } }).kit;
  const ownKit = takeKit(sick, { weapons: [sick.stash.findIndex((i) => i.t === "weapon" && !isStarter(i))], armor: null, heals: { cell: 0, battery: 0, syringe: 0, medkit: 0 } }).kit;
  if (startKit.heals.syringe !== META.starter.heals.syringe + 1 || startKit.heals.cell !== META.starter.heals.cell + 2 || JSON.stringify(ownKit.heals) !== JSON.stringify(startKit.heals) || ownKit.weapons.some((w) => w.starter))
    return `hideout scenario: the infirmary's heals came out as ${JSON.stringify(startKit.heals)} (starters) and ${JSON.stringify(ownKit.heals)} (own)`;
  // The loadout's heal picks stop where the issued heals leave no room: every pick is taken from the stash.
  const stocked: Profile = { ...sick, stash: [{ t: "weapon", kind: "pike", rarity: 0 }, ...Array.from({ length: HEALS.cell.max }, (): Gear => ({ t: "heal", kind: "cell" }))] };
  for (const weapons of [[], [0]]) {
    const load = { weapons, armor: null, heals: { cell: 0, battery: 0, syringe: 0, medkit: 0 } };
    const room = healRoom(stocked, "cell");
    const kit = takeKit(stocked, { ...load, heals: { ...load.heals, cell: room } }).kit;
    const issued = issuedHeals(stocked).cell;
    if (kit.heals.cell - issued !== room || kit.heals.cell > HEALS.cell.max || room !== HEALS.cell.max - issued)
      return `hideout scenario: the loadout let ${room} cells be picked, the kit took ${kit.heals.cell - issued} and was issued ${issued}`;
  }
  const healed = newRun(13, ownKit);
  healed.outcome = "extracted";
  const healsHome = settle(sick, healed).home.filter((i) => i.t === "heal").length;
  if (healsHome !== Object.values(ownKit.heals).reduce((n, k) => n + k, 0)) return `hideout scenario: of the infirmary's issued heals, ${healsHome} came home unused`;
  // The nodes held open the trader's gear (`UNLOCKS`): none common, the supply depot rare, a tier-1
  // node epic, a tier-2 legendary, and losing the node takes it away.
  const shelf = (held: NodeId[]) => {
    const p = { ...bareProfile(), poiState: Object.fromEntries(POIS.map((o) => [o.id, { state: held.includes(o.id as NodeId) ? "own" : "foe" }])) as Profile["poiState"] };
    return Math.max(...wares(p).map((i) => (i.t === "weapon" ? i.rarity : i.t === "armor" ? i.tier : 0)));
  };
  for (const [held, want] of [[[], 0], [["supply"], 1], [["supply", "quarry"], 2], [["supply", "relay"], 2], [["supply", "relay", "smelter"], 3], [["supply", "quarry", "yard"], 3], [["wreck"], 0], [[], 0]] as [NodeId[], number][])
    if (shelf(held) !== want) return `hideout scenario: holding ${held.join(",") || "nothing"} the trader sells gear up to ${shelf(held)}, expected ${want}`;
  if (META.shopRarity !== 0) return "hideout scenario: the trader sells better than common holding no node";
  // The storage holds more, and buying fills it.
  const roomy = { ...bareProfile(), cash: 9999, hideout: { ...emptyHideout(), storage: 1 }, stash: Array.from({ length: META.stash }, (): Gear => ({ t: "heal", kind: "cell" })) };
  if (stashCap(roomy.hideout) !== META.stash + 10 || !buy(roomy, wares(roomy)[0])) return "hideout scenario: the storage did not make room";
  // The pouch keeps more through a wipe.
  const wipe = newRun(14);
  wipe.outcome = "dead";
  wipe.player.haul = ["circuit", "circuit", "circuit", "circuit", "parts"];
  const keptN = (lv: number) => settle({ ...bareProfile(), hideout: { ...emptyHideout(), pouch: lv } }, wipe).home.length;
  if (keptN(0) !== META.pouch || keptN(1) !== META.pouch + 1 || keptN(2) !== META.pouch + 2) return `hideout scenario: a wipe kept ${keptN(0)}, ${keptN(1)}, ${keptN(2)} circuits by pouch level`;
  // A plain bin holds what its POI's tier gives, a vault's cores only at a deep POI.
  for (const [id, core] of [["supply", false], ["smelter", true]] as [PoiId, boolean][]) {
    const open = padRun();
    const at = poiIndex(id);
    const tier = Math.min(TIER[id as NodeId], BIN_VALUABLES.length - 1);
    const b = open.bins.find((o) => o.poi === at && o.vault);
    const plain = open.bins.find((o) => o.poi === at && !o.vault && !o.outside);
    if (!b || !plain) return `hideout scenario: ${id} has no vault or no plain bin`;
    for (const bin of [b, plain]) {
      open.loot = [];
      open.player.search = { bin: open.bins.indexOf(bin), t: 99 };
      open.player.pos = { x: bin.x, y: bin.y, z: bin.z };
      step(open, idleInput(), false);
      const got = open.loot.flatMap((l) => (l.kind === "valuable" && l.valuable ? [l.valuable] : []));
      if (bin.vault ? got.includes("core") !== core : got.length !== 1 || !BIN_VALUABLES[tier].some(([k]) => k === got[0])) return `hideout scenario: ${id}'s ${bin.vault ? "vault" : "bin"} (tier ${tier}) held ${got.join(",")}`;
    }
  }
  // The top bins: cores among what those of a deep POI hold, none from a shallow one's.
  for (const deepTop of [true, false]) {
    const open = padRun();
    const tops = open.bins.filter((o) => o.top && (TIER[POIS[o.poi].id as NodeId] ?? 0) >= CORE.tier === deepTop);
    if (!tops.length) return `hideout scenario: no top bin at a ${deepTop ? "deep" : "shallow"} POI`;
    const got: string[] = [];
    for (let i = 0; i < 40; i++) {
      const bin = tops[i % tops.length];
      bin.open = false;
      open.loot = [];
      open.player.search = { bin: open.bins.indexOf(bin), t: 99 };
      open.player.pos = { x: bin.x, y: bin.y, z: bin.z };
      step(open, idleInput(), false);
      got.push(...open.loot.flatMap((l) => (l.kind === "valuable" && l.valuable ? [l.valuable] : [])));
    }
    if (got.includes("core") !== deepTop || got.length !== 40) return `hideout scenario: 40 top bins at ${deepTop ? "deep" : "shallow"} POIs held ${got.filter((k) => k === "core").length} cores of ${got.length}`;
  }
  const seeded = bareProfile(4321);
  const after = settle(seeded, newRun(seeded.seed)).profile;
  if (after.seed === seeded.seed) return "hideout scenario: the next raid's seed did not move on";
  // Every module at its top level is the hideout done; nothing is built past it.
  const full = Object.fromEntries(MODULES.map((m) => [m, maxLevel(m)])) as Profile["hideout"];
  const top = { ...bareProfile(), cash: 99999, hideout: full };
  if (!hideoutDone(full) || hideoutDone({ ...full, pouch: maxLevel("pouch") - 1 }) || MODULES.some((m) => build(give(top, HIDEOUT[m].levels.at(-1)!.items), m))) return "hideout scenario: a module was built past its top level";
  // A v20 save loses the generator and the escape craft and keeps the levels of the modules that still exist, with the 作業台's paid back (v56); its intro quest to build the generator counts as the infirmary's.
  const v20 = parseProfile(JSON.parse(JSON.stringify({ ...bareProfile(), v: 20, hideout: { generator: 3, infirmary: 2, workbench: 1, storage: 3, radio: 0, pouch: 1, craft: 4 }, escaped: { raids: 31, extracted: 25, time: 3600 }, quests: { progress: {}, done: ["grunts", "power", "craft", "navigator"] } })));
  if (!v20 || v20.v !== SAVE_V || JSON.stringify(v20.hideout) !== JSON.stringify({ infirmary: 2, storage: 3, pouch: 1 }) || v20.cash !== bareProfile().cash + 1280 || "escaped" in v20 || "quests" in v20 || "board" in v20 || "taken" in v20 || "records" in v20)
    return `storage scenario: a v20 save loaded as ${JSON.stringify(v20 && { v: v20.v, hideout: v20.hideout, quests: (v20 as { quests?: unknown }).quests })}`;
  // Saves: a v4 profile keeps its stash, its valuables as counts of the kinds they became, and starts with an empty hideout; a v5 one keeps its hideout.
  const v4 = { v: 4, cash: 900, stash: [{ t: "valuable", kind: "gyro" }, { t: "weapon", kind: "pike", rarity: 2 }, { t: "key", poi: "yard" }], raids: 9, extracted: 7, quests: { progress: {}, done: ["grunts"] }, region: "harbor" };
  const m4 = parseProfile(JSON.parse(JSON.stringify(v4)));
  if (!m4 || m4.v !== SAVE_V || stashUsed(m4) !== 1 || m4.res.circuit !== 1 || m4.cash !== 900 + 320 || m4.raids !== 9 || MODULES.some((m) => m4.hideout[m] !== 0) || m4.region !== "harbor") return `storage scenario: a v4 save loaded as ${JSON.stringify(m4)}`;
  const m5 = parseProfile(JSON.parse(JSON.stringify(top)));
  if (!m5 || !hideoutDone(m5.hideout) || m5.seed !== top.seed) return "storage scenario: a saved hideout did not load";
  // A full stash: gear that comes home waits for room, the valuables do not.
  const tight = { ...bareProfile(), stash: Array.from({ length: META.stash }, (): Gear => ({ t: "heal", kind: "cell" })) };
  const back = newRun(16);
  back.outcome = "extracted";
  back.player.weapons = [{ kind: "lance", rarity: 2, mag: -1 }, null];
  back.player.haul = ["core"];
  const home = settle(tight, back);
  if (home.profile.res.core !== 1 || !home.pending.some((i) => i.t === "weapon") || stashUsed(home.profile) !== stashUsed(tight)) return `full stash scenario: the core counted ${home.profile.res.core}, ${home.pending.length} waiting, the stash ${home.profile.stash.length}`;
  return null;
}

/** A vault opens to anyone, after its longer search, and holds a POI's best. */
function checkVault(): string | null {
  const s = padRun();
  const p = s.player;
  s.bins = [{ id: 9001, x: p.pos.x + 1, y: p.pos.y, z: p.pos.z, poi: QUARRY, open: false, top: false, vault: true, outside: false }];
  const press = idleInput();
  press.interact = true;
  step(s, press, false);
  ticks(s, SEARCH.vaultTime - 0.3);
  if (s.bins[0].open) return "vault scenario: the vault opened before its search time";
  ticks(s, 1);
  if (!s.bins[0].open || !s.stats.vaults.includes(QUARRY)) return "vault scenario: the vault did not open";
  const rare = s.loot.some((l) => l.kind === "weapon" && l.rarity >= 2) && s.loot.some((l) => l.kind === "armor" && l.rarity === 3);
  if (!rare && !p.haul.length) return "vault scenario: the vault held no better loot than a bin";
  if (POIS.some((poi) => poi.bins.filter((b) => b.vault).length !== 1)) return "vault scenario: a POI does not have exactly one vault";
  // A save that held keys loads without them, each paid back.
  const base = newProfile(4);
  const keyed = parseProfile(JSON.parse(JSON.stringify({ ...base, v: 57, stash: [...base.stash, { t: "key", poi: "relay" }, { t: "key", poi: "quarry" }], lastKit: { weapons: [], armor: 0, keys: ["relay"], heals: { cell: 0, battery: 0, syringe: 0, medkit: 0 } } })));
  if (!keyed || keyed.v !== SAVE_V || keyed.stash.some((i) => (i as { t: string }).t === "key") || keyed.cash !== base.cash + 640 || (keyed.lastKit && "keys" in keyed.lastKit)) return `vault scenario: a v57 save with two keys loaded with ${keyed && keyed.cash - base.cash} credits back`;
  return null;
}

/**
 * The island's state (docs/ringfall/island-v2.md): one settled raid is one day; a node whose core
 * the raid captured is the player's (its depot on) however the raid ended, clearing alone takes
 * nothing, the titan's pad is never the player's, and a node stays the player's however long it
 * goes unvisited. With a battle, each node is as the battle ended: one the enemy took back is
 * the enemy's. A raid's garrison follows: full while the enemy holds a POI, nobody once it is the player's.
 */
function checkIsland(): string | null {
  const PADD = poiIndex("pad");
  const raid = (seed: number, o: { alive: boolean; cleared?: number[]; visited?: number[] }, island?: Profile["poiState"]) => {
    const s = newRun(seed, starterKit(), "reservoir", island ? { island: holds({ poiState: island }) } : {});
    s.outcome = o.alive ? "extracted" : "dead";
    s.stats.cleared = [...(o.cleared ?? [])];
    // A POI cleared in these days is one whose core was captured too: clearing alone takes nothing.
    s.stats.captured = (o.cleared ?? []).filter((i) => !POIS[i].boss).map((i) => POIS[i].id as NodeId);
    for (const i of o.visited ?? []) s.visited[i] = true;
    return s;
  };
  let p = newProfile();
  // 2026-11-26: sea-route shores start own; every other POI is foe.
  const startOwn = new Set(ROUTE_SHORES as readonly string[]);
  if (
    POIS.some((o) => {
      const st = p.poiState[o.id].state;
      if (startOwn.has(o.id)) return st !== "own";
      return st !== "foe";
    })
  )
    return `island scenario: a new profile starts with ${JSON.stringify(p.poiState)}`;
  // A wipe after capturing is a day too, and the node it took stays the player's.
  const wiped = settle(p, raid(11, { alive: false, cleared: [SUPPLY], visited: [SUPPLY] }));
  if (wiped.gained.join() !== "supply" || wiped.front.gained.join() !== "supply" || wiped.profile.poiState.supply.state !== "own") return `island scenario: a wipe after capturing the supply depot left ${JSON.stringify({ gained: wiped.gained, supply: wiped.profile.poiState.supply })}`;
  // Clearing a POI of its robots without capturing its core takes nothing.
  const unclaimed = raid(11, { alive: true, visited: [SUPPLY] });
  unclaimed.stats.cleared = [SUPPLY];
  if (settle(p, unclaimed).profile.poiState.supply.state !== "foe") return "island scenario: clearing the supply depot without its core took it";
  // Getting off after clearing the supply depot and the titan's pad takes the depot only.
  const won = settle(p, raid(11, { alive: true, cleared: [SUPPLY, PADD], visited: [SUPPLY, PADD] }));
  p = won.profile;
  if (won.gained.join() !== "supply" || p.poiState.supply.state !== "own" || p.poiState.pad.state !== "foe" || !p.depots.includes("supply")) return `island scenario: clearing the supply depot and the pad and getting off took ${won.gained.join()} with depots ${p.depots.join()}`;
  // Days pass without a visit: the depot stays the player's.
  let q = p;
  for (let d = 1; d <= 6; d++) q = settle(q, raid(20 + d, { alive: true, visited: [QUARRY] }, q.poiState)).profile;
  if (q.poiState.supply.state !== "own" ) return `island scenario: six days unvisited left the supply depot ${q.poiState.supply.state} on day ${q.day}`;
  // With a battle, the nodes are as it ended: the enemy took the supply depot back, the player's squads took the quarry.
  const fought = raid(70, { alive: true }, p.poiState);
  fought.battle = { end: 0, now: 0, t: 0, squads: [], nextId: 1, made: [0, 0, 0], meter: NODES.map(() => null), factory: 0, rarity: 1, start: [...fought.nodes], taken: [], done: true, landings: [], departs: [], threat: NODES.map(() => false), rally: -1, counters: [], left: null };
  fought.nodes[nodeIndex("supply")] = "foe";
  fought.nodes[nodeIndex("quarry")] = "own";
  const day = settle(p, fought);
  // Overnight the nodes stay as the battle ended: no night raids take them back.
  if (day.profile.poiState.supply.state !== "foe" || day.profile.poiState.quarry.state !== "own" || day.raid.lost.join() !== "supply" || day.raid.gained.join() !== "quarry" || day.after.gained.length || day.after.lost.length) return `island scenario: a battle that ended with the supply depot the enemy's and the quarry the player's left ${JSON.stringify({ front: day.front, supply: day.profile.poiState.supply, quarry: day.profile.poiState.quarry })}`;
  // The enemy's strength follows the nodes it holds.
  if (newRun(77).strength !== STRENGTH.play || strengthFor(NODES.length) !== STRENGTH.play) return `island scenario: a raid with every node the enemy's plays at strength ${newRun(77).strength}, not ${STRENGTH.play}`;
  for (let k = 1; k <= NODES.length; k++) if (strengthFor(k) < strengthFor(k - 1)) return "island scenario: the enemy's strength falls as the player holds more nodes";
  // The garrisons: held in full and as with no island given, freed empty.
  // all-foe fixtures use blankIsland() — newIsland() now starts with the four sea-route shores own.
  const count = (s: State, i: number) => s.enemies.filter((e) => e.poi === i).length;
  const plain = newRun(77);
  const allHeld = newRun(77, starterKit(), "reservoir", { island: holds({ poiState: blankIsland() }) });
  // (An island all the enemy's plays at the lowest strength, the tables' raid at `STRENGTH.play`: the garrisons are the same.)
  if (allHeld.strength !== strengthFor(0) || POIS.some((_, i) => count(plain, i) !== count(allHeld, i))) return "island scenario: a raid with every POI held stands other garrisons than the raid with no island given";
  const mixed = { ...blankIsland(), quarry: { state: "own" as const }, pad: { state: "own" as const } };
  const m = newRun(77, starterKit(), "reservoir", { island: holds({ poiState: mixed }) });
  if (m.strength !== strengthFor(1)) return `island scenario: a raid with one node the player's plays at strength ${m.strength}`;
  // A POI's squads that walk a beat (`MOBILES`) are out on it, not counted among the POI's own.
  const posted = (i: number, list: Squad[]) => list.filter((sq) => !beatOf(POIS[i].id, sq.name)).reduce((n, sq) => n + sq.members.length, 0);
  const full = (i: number) => posted(i, POIS[i].squads);
  if (count(m, QUARRY) !== 0 || !m.cleared[QUARRY] || !m.depots[depotIndex("quarry")]) return `island scenario: a freed quarry stands ${count(m, QUARRY)} robots, cleared ${m.cleared[QUARRY]}, depot ${m.depots[depotIndex("quarry")]}`;
  if (count(m, PADD) !== full(PADD) || m.hold[PADD] !== "foe") return "island scenario: the titan's pad was freed";
  for (const i of POIS.map((_, k) => k).filter((k) => k !== QUARRY && k !== PADD)) if (count(m, i) !== full(i)) return `island scenario: a held ${POIS[i].id} stands ${count(m, i)} robots, not ${full(i)}`;
  // A freed POI is not cleared again in the raid.
  m.reinforceT = 1e9;
  ticks(m, 1);
  if (m.stats.cleared.includes(QUARRY)) return "island scenario: a freed POI counted as cleared in the raid";
  // Saves: a v12 one has every POI the enemy's; one before v22 moves its
  // POIs own and thin to the player and the rest to the enemy, the pad the enemy's, and drops the network and the outposts.
  const v12 = parseProfile(JSON.parse(JSON.stringify({ ...newProfile(), v: 12, raids: 6, day: undefined, poiState: undefined })));
  if (
    !v12 ||
    v12.v !== SAVE_V ||
    // An old save with no island gains no shores (scripts/ringfall-early-mp.ts): every POI the enemy's.
    POIS.some((o) => v12.poiState[o.id].state !== "foe")
  )
    return `island scenario: a v12 save loaded with ${JSON.stringify(v12?.poiState)}`;
  // Legacy v21 strings: "freed" → own, "held" → foe, "thin" → own; pad forced foe.
  const v21 = { ...p, v: 21, network: 4, pressure: 1.2, outposts: { pumps: "rogue", substation: "freed" }, scores: [{ day: 1, score: [1, 2, 0], won: false }], poiState: { ...blankIsland(), supply: { state: "freed", lastVisit: 1, since: 0 }, quarry: { state: "thin", lastVisit: 1, since: 2 }, relay: { state: "held", lastVisit: 0, since: 0 }, pad: { state: "freed", lastVisit: 2, since: 0 } } };
  const back = parseProfile(JSON.parse(JSON.stringify(v21)));
  if (!back || back.v !== SAVE_V || playerNodes(back).join() !== "supply,quarry" || back.poiState.pad.state !== "foe" || "network" in back || "pressure" in back || "outposts" in back || "scores" in back) return `island scenario: a v21 save loaded as ${JSON.stringify(back && { v: back.v, day: back.day, poiState: back.poiState, extra: ["network", "pressure", "outposts", "scores"].filter((k) => k in back) })}`;
  // v32 with legacy "held"/"freed" normalizes to "foe"/"own" and re-saves as the new words; another player's node on the player's own island is the enemy's since v51.
  const v32raw = {
    ...newProfile(),
    v: 32,
    poiState: {
      ...Object.fromEntries(POIS.map((o) => [o.id, { state: "held" }])),
      supply: { state: "freed" },
      quarry: { state: "held" },
      relay: { state: "rival:Z3P9TR" },
    },
  };
  const v33 = parseProfile(JSON.parse(JSON.stringify(v32raw)));
  if (!v33 || v33.v !== SAVE_V || v33.poiState.supply.state !== "own" || v33.poiState.quarry.state !== "foe" || v33.poiState.relay.state !== "foe" || POIS.filter((o) => !["supply", "quarry", "relay"].includes(o.id)).some((o) => v33.poiState[o.id].state !== "foe"))
    return `island scenario: a v32 held/freed save loaded as ${JSON.stringify(v33 && { v: v33.v, supply: v33.poiState.supply, quarry: v33.poiState.quarry, relay: v33.poiState.relay })}`;
  const roundTrip = parseProfile(JSON.parse(JSON.stringify(v33)));
  if (!roundTrip || roundTrip.v !== SAVE_V || JSON.stringify(roundTrip.poiState) !== JSON.stringify(v33.poiState)) return "island scenario: a migrated own/foe profile did not round-trip";
  return null;
}

/**
 * The enemy's strength (docs/ringfall/island-v2.md): the gate's level is today's island exactly,
 * with every node the enemy's; a raid's level follows the nodes the enemy holds
 * (`STRENGTH.byShare`), and each level's times and numbers apply in `newRun()`.
 */
function checkStrength(): string | null {
  const play = STRENGTH.levels[STRENGTH.play];
  const regionPacks = (r: RegionId) => PACKS.filter((q) => regionHere(q.patrol![0]).id === r).length;
  if (play.reinforce.first !== REINFORCE.first || play.reinforce.every !== REINFORCE.every || REGIONS.some((r) => play.parties[r.id] !== PARTY.count[r.id] || play.packs[r.id] !== regionPacks(r.id)))
    return `strength scenario: level ${STRENGTH.play}, which the gate plays, is not the island's own numbers`;
  for (let n = 1; n < STRENGTH.levels.length; n++) {
    const l = STRENGTH.levels[n];
    const was = STRENGTH.levels[n - 1];
    if (l.reinforce.first > was.reinforce.first || l.reinforce.every > was.reinforce.every || REGIONS.some((r) => l.parties[r.id] < was.parties[r.id] || l.packs[r.id] < was.packs[r.id])) return `strength scenario: level ${n} is easier than level ${n - 1}`;
  }
  // The island with the player holding the first `k` nodes of the row out from the camp.
  const ROW_OUT: NodeId[] = ["supply", "quarry", "relay", "station", "waterworks", "lodge", "yard", "smelter", "cannery", "coldstore", "wreck", "carpark", "highrise", "terminal", "powerplant", "robotworks", "control", "assembly", "launchpad", "fuel", "radar"];
  if (ROW_OUT.length !== NODES.length) return `strength scenario: the row out from the camp names ${ROW_OUT.length} nodes of ${NODES.length}`;
  // blankIsland base: k=0 is every node the enemy's (newIsland() would already own the route shores).
  const island = (k: number) => holds({ poiState: { ...blankIsland(), ...Object.fromEntries(ROW_OUT.slice(0, k).map((id) => [id, { state: "own" as const }])) } });
  for (let k = 0; k <= NODES.length; k++) {
    const n = strengthFor(k);
    const l = STRENGTH.levels[n];
    for (const seed of [5, 91]) {
      const s = newRun(seed, starterKit(), "reservoir", { island: island(k) });
      if (s.strength !== n || enemyNodes(s.nodes) !== NODES.length - k) return `strength scenario: with ${k} nodes the player's, a raid plays at ${s.strength}, not ${n}`;
      if (s.reinforceT !== l.reinforce.first) return `strength scenario: a raid at level ${n} waits ${s.reinforceT} s, not ${l.reinforce.first}`;
      for (const r of REGIONS) if (s.parties.filter((q) => q.region === r.id).length !== l.parties[r.id]) return `strength scenario: a raid at level ${n} has ${s.parties.filter((q) => q.region === r.id).length} parties in ${r.id}, not ${l.parties[r.id]}`;
      const packs = s.squads.filter((q) => q.pack);
      for (const r of REGIONS) {
        const mine = packs.filter((q) => regionHere(q.patrol[0]).id === r.id).length;
        if (mine !== Math.min(l.packs[r.id], regionPacks(r.id))) return `strength scenario: a raid at level ${n} flies ${mine} packs in ${r.id}, not ${l.packs[r.id]}`;
      }
      // Plates are the garrisons' (by their node's tier) and the raiders': a roaming squad or a pack wears none.
      const plain = s.enemies.filter((e) => e.poi < 0 && !e.elite && (s.squads[e.squad]?.roam || s.squads[e.squad]?.pack));
      if (plain.some((e) => e.plate > 0)) return `strength scenario: a roaming robot wears a plate at level ${n} (seed ${seed})`;
      if (s.enemies.some((e) => e.poi >= 0 && e.plate > 0 && e.plate !== Math.max(TIER[POIS[e.poi].id as NodeId] ?? 0, 1))) return `strength scenario: a garrison's robot wears a plate not of its node's tier at level ${n} (seed ${seed})`;
    }
  }
  // A raid whose start names no island is the tables' raid (`STRENGTH.play`); an island all the enemy's is the quiet one.
  const plainRun = newRun(321);
  const quietRun = newRun(321, starterKit(), "reservoir", { island: island(0) });
  if (plainRun.strength !== STRENGTH.play || quietRun.strength !== strengthFor(0) || strengthFor(0) >= strengthFor(NODES.length)) return `strength scenario: a raid with no island plays at ${plainRun.strength}, one with every node the enemy's at ${quietRun.strength}, one with every node the player's at ${strengthFor(NODES.length)}`;
  return null;
}

/**
 * Old quest/board/taken/records and events fields on a save are ignored; the keys of old saves are paid back.
 * Profile is v42 (pending + goal; contested coastal hubs / fortify / camp vehicle / map table were never Profile fields).
 */
function checkSaveCompat(): string | null {
  // One slot left: the dearer of two guns from the same raid takes it and the other waits; the valuables are counted whatever the room.
  const tight = { ...newProfile(), stash: Array.from({ length: META.stash - 1 }, () => ({ t: "heal" as const, kind: "cell" as const })) };
  const ts = newRun(10, starterKit(), "harbor");
  ts.outcome = "extracted";
  ts.player.weapons = [{ kind: "pike", rarity: 1, mag: -1 }, { kind: "pike", rarity: 3, mag: -1 }];
  ts.player.heals = { cell: 0, battery: 0, syringe: 0, medkit: 0 };
  ts.player.haul = ["parts", "core"];
  const tr = settle(tight, ts);
  const last = tr.profile.stash.at(-1);
  if (last?.t !== "weapon" || last.rarity !== 3 || !tr.pending.some((i) => i.t === "weapon" && i.rarity === 1) || tr.soldFor !== 0 || tr.profile.res.core !== 1 || tr.profile.res.parts !== 1)
    return `stash scenario: with one slot left the stash kept ${JSON.stringify(last)}, pending ${JSON.stringify(tr.pending)}, counts ${JSON.stringify(tr.profile.res)}`;
  const v1 = parseProfile({ v: 1, cash: 10, stash: [], raids: 2, extracted: 1 });
  if (!v1 || v1.v !== SAVE_V || "quests" in v1 || v1.region !== "reservoir" || v1.pending.length || v1.goal !== null) return "storage scenario: a v1 save does not load";
  // The keys of a v2 or v3 save are gone, each paid back.
  const v2 = parseProfile({ v: 2, cash: 10, stash: [{ t: "key", poi: 2 }, { t: "key", poi: 9 }], raids: 1, extracted: 1, quests: { progress: {}, done: [] } });
  if (!v2 || v2.v !== SAVE_V || stashUsed(v2) !== 0 || v2.cash !== 10 + 640) return `storage scenario: a v2 save's two keys loaded as ${JSON.stringify(v2?.stash)} and ${v2?.cash} credits`;
  // A v3 save drops into the reservoir; the landing choice is kept.
  const v3 = parseProfile({ v: 3, cash: 10, stash: [{ t: "key", poi: "wreck" }], raids: 1, extracted: 1, quests: { progress: {}, done: [] } });
  if (!v3 || v3.v !== SAVE_V || stashUsed(v3) !== 0 || v3.region !== "reservoir") return `storage scenario: a v3 save loaded as ${JSON.stringify(v3)}`;
  if (parseProfile(JSON.parse(JSON.stringify({ ...newProfile(), region: "harbor", entries: ["beach", "outskirts"] })))?.region !== "harbor") return "storage scenario: the landing choice did not survive a save";
  // Old quest board fields on a v13 save are dropped; Profile is v42 without quests/board/taken/records.
  const v13 = parseProfile(JSON.parse(JSON.stringify({ ...newProfile(), v: 13, board: { day: 3, contracts: [{ t: "fetch", id: "x" }] }, taken: "x", records: ["tether"], stash: [{ t: "weapon", kind: "talon", rarity: 3 }, { t: "key", poi: "yard" }], quests: { progress: { drones: 2, heavies: 1, parts: 0 }, done: ["grunts", "drones", "quarry", "relay", "power"] } })));
  if (!v13 || v13.v !== SAVE_V || stashUsed(v13) !== 1 || "quests" in v13 || "board" in v13 || "taken" in v13 || "records" in v13)
    return `save compat: a v13 save with old quest/board fields loaded as ${JSON.stringify(v13 && { v: v13.v, stash: stashUsed(v13), keys: Object.keys(v13) })}`;
  // Old island-events field on a v34 save is dropped; Profile is v42 without events (map table / camp vehicle / fortify were never Profile fields).
  const v34 = parseProfile(JSON.parse(JSON.stringify({ ...newProfile(), v: 34, events: [{ t: "storm" }, { t: "crews" }] })));
  if (!v34 || v34.v !== SAVE_V || "events" in v34)
    return `save compat: a v34 save with events loaded as ${JSON.stringify(v34 && { v: v34.v, hasEvents: "events" in v34 })}`;
  // v39 has no island-news archive; v40+ keeps `news` (最新 10 件); v41 marks contested coastal hubs; v42 adds pending/goal.
  const v39 = parseProfile(JSON.parse(JSON.stringify({ ...newProfile(), v: 39 })));
  if (!v39 || v39.v !== SAVE_V || v39.news.length !== 0 || v39.pending.length || v39.goal !== null) return `save compat: a v39 save loaded news as ${JSON.stringify(v39?.news)}`;
  const v40 = parseProfile(JSON.parse(JSON.stringify({ ...newProfile(), v: 40, news: ["x"] })));
  if (!v40 || v40.v !== SAVE_V || v40.news.join() !== "x") return `save compat: a v40 save loaded as v${v40?.v} news=${JSON.stringify(v40?.news)}`;
  const withNews = parseProfile(JSON.parse(JSON.stringify({ ...newProfile(), news: ["a", "b", "c", "", 3, ...Array.from({ length: 12 }, (_, i) => `n${i}`)] })));
  if (!withNews || withNews.news.length !== 10 || withNews.news[0] !== "a" || withNews.news[9] !== "n6")
    return `save compat: news archive loaded as ${JSON.stringify(withNews?.news)}`;
  // Cap excess on load joins pending (not dropped); a v42 save keeps pending and goal.
  const over = parseProfile({
    v: 41,
    cash: 10,
    stash: [...Array.from({ length: META.stash + 3 }, () => ({ t: "heal", kind: "cell" }))],
    raids: 0,
    extracted: 0,
  });
  if (!over || over.v !== SAVE_V || stashUsed(over) !== META.stash || over.pending.length !== 3)
    return `save compat: stash over cap loaded as used=${over && stashUsed(over)} pending=${over?.pending.length}`;
  const v42 = parseProfile(JSON.parse(JSON.stringify({ ...newProfile(), v: 42, pending: [{ t: "armor", tier: 2 }], goal: "core" })));
  if (!v42 || v42.pending.length !== 1 || v42.pending[0]?.t !== "armor" || v42.goal !== "core")
    return `save compat: v42 pending/goal loaded as pending=${JSON.stringify(v42?.pending)} goal=${v42?.goal}`;
  // v60: the eight kinds of valuable are three, and counts: those in an older save's stash, or waiting for it, are counted as the kinds they became, its goal too; a current save keeps its counts.
  const v59 = parseProfile(JSON.parse(JSON.stringify({ ...newProfile(), v: 59, res: undefined, stash: [{ t: "valuable", kind: "fuse" }, { t: "valuable", kind: "wire" }, { t: "valuable", kind: "parts" }, { t: "valuable", kind: "drive" }, { t: "valuable", kind: "reactor" }, { t: "valuable", kind: "nothing" }, { t: "armor", tier: 1 }], pending: [{ t: "valuable", kind: "gyro" }, { t: "valuable", kind: "core" }], goal: "board" })));
  if (!v59 || v59.v !== SAVE_V || JSON.stringify(v59.res) !== JSON.stringify({ parts: 3, circuit: 2, core: 2 }) || stashUsed(v59) !== 1 || v59.pending.length || v59.goal !== "circuit")
    return `save compat: a v59 save's valuables loaded as ${JSON.stringify(v59?.res)}, ${v59 && stashUsed(v59)} in the stash, ${v59?.pending.length} waiting, goal ${v59?.goal}`;
  const v60 = parseProfile(JSON.parse(JSON.stringify({ ...newProfile(), res: { parts: 4, circuit: -1, core: 2.5, fuse: 9 } })));
  if (!v60 || JSON.stringify(v60.res) !== JSON.stringify({ parts: 4, circuit: 0, core: 0 })) return `save compat: a v60 save's counts loaded as ${JSON.stringify(v60?.res)}`;
  // v45: outerGuard (作り順③). v44 and older start empty.
  if (!newProfile().outerGuard || newProfile().outerGuard.lost !== 0 || newProfile().outerGuard.island)
    return `save compat: new profile outerGuard is ${JSON.stringify(newProfile().outerGuard)}`;
  const v44 = parseProfile(JSON.parse(JSON.stringify({ ...newProfile(), v: 44 })));
  if (!v44 || v44.v !== SAVE_V || v44.outerGuard.lost !== 0 || v44.outerGuard.island)
    return `save compat: v44 outerGuard loaded as ${JSON.stringify(v44 && { v: v44.v, outerGuard: v44.outerGuard })}`;
  return null;
}

/**
 * Open level ground in the reservoir: from `left` metres to the -x side of (x, z) to `right`
 * metres to the +x side, and `dist` metres toward -z, clear of boxes (out to `clearRight` on the
 * +x side), for a fight in the open.
 */
function openSpot(dist: number, left: number, right: number, clearRight = right): { x: number; z: number } | null {
  const [lx, lz] = inArea("supply", 0, -174);
  const land = { x: lx, z: lz };
  for (let ring = 0; ring < 400; ring += 4)
    for (let a = 0; a < 2 * Math.PI; a += 4 / Math.max(ring, 8)) {
      const x = land.x + Math.cos(a) * ring;
      const z = land.z + Math.sin(a) * ring;
      if (!inWorld(x, z, 5) || offLowGround(x, z)) continue;
      const g = terrainHeight(x, z);
      let ok = !BOXES.some((b) => b.x1 > x - left && b.x0 < x + clearRight && b.z1 > z - dist - 2 && b.z0 < z + 2 && b.y0 < g + 3);
      for (let dx = -left; dx <= right && ok; dx += 1)
        for (let dz = -2; dz <= dist + 2 && ok; dz += 1) if (Math.abs(terrainHeight(x + dx, z - dz) - g) > 0.5) ok = false;
      if (ok) return { x, z };
    }
  return null;
}

/**
 * The player alone at (x, z), facing -z, and an engaged squad of `kinds` standing `dist`
 * metres away toward -z, facing the player. No teammate.
 */
function standoff(at: { x: number; z: number }, dist: number, kinds: EnemyKind[]) {
  const s = padRun();
  const p = s.player;
  s.ally.active = false;
  p.pos = { x: at.x, y: 0, z: at.z };
  p.pos.y = groundAt(at.x, at.z, 0.4, terrainHeight(at.x, at.z) + 2);
  p.vel = { x: 0, y: 0, z: 0 };
  p.yaw = 0;
  p.pitch = 0;
  p.onGround = true;
  const squad = s.squads.length;
  s.squads.push({ name: "test", poi: -1, patrol: [], leg: 0, engaged: false, roam: false, sinceSeen: 0, last: { x: at.x, z: at.z } });
  const foes = kinds.map((k, i) => spawnEnemy(s, k, at.x + (i - (kinds.length - 1) / 2) * 2.5, at.z - dist, -1, squad, { face: Math.PI }));
  engageSquad(s, squad, foes[0]);
  // Every foe faces the player and has seen them: the usual fight, not an ambush.
  for (const e of foes) {
    e.blind = 0;
    e.sawAt = { x: p.pos.x, z: p.pos.z };
  }
  return { s, foes, squad };
}

/**
 * A fast bolt aimed through the player hits even when its positions before and after a
 * tick fall on either side of the player.
 */
function checkBoltNoTunnel(): string | null {
  const at = openSpot(16, 2, 9);
  if (!at) return "bolt scenario: no open ground for the test";
  const speed = ENEMIES.grunt.orbSpeed;
  const perTick = speed * TICK;
  // Start so that after 5 ticks the bolt is half a tick short of the player, and after 6 half a tick past.
  const back = perTick * 5.5;
  // Straight through the middle, and grazing: 0.55 m to the side, inside the 0.58 m reach of bolt and body.
  for (const side of [0, 0.55]) {
    const t = standoff(at, 15, ["grunt"]).s;
    t.enemies = [];
    const q = t.player;
    t.orbs.push({ id: t.nextId++, pos: { x: q.pos.x + side, y: q.pos.y + 1.2, z: q.pos.z - back }, vel: { x: 0, y: 0, z: speed }, r: ENEMIES.grunt.orbR, dmg: 10, life: 5, homing: false });
    let hit = false;
    for (let i = 0; i < 10; i++) {
      step(t, idleInput(), false);
      if (t.events.some((e) => e.t === "hurt")) hit = true;
    }
    if (!hit) return `bolt scenario: a grunt bolt ${side ? "grazing" : "straight through"} the player passed without hitting`;
  }
  // The teammate just in front of the player, both within one tick of the bolt's travel: the bolt
  // reaches the teammate first and stops there, whatever order the bodies are tested in.
  const t = standoff(at, 15, ["grunt"]).s;
  t.enemies = [];
  const q = t.player;
  t.ally.active = true;
  t.ally.down = 0;
  t.ally.pos = { x: q.pos.x, y: q.pos.y, z: q.pos.z - 0.6 };
  t.orbs.push({ id: t.nextId++, pos: { x: q.pos.x, y: q.pos.y + 1.2, z: q.pos.z - perTick + 0.05 }, vel: { x: 0, y: 0, z: speed }, r: ENEMIES.grunt.orbR, dmg: 10, life: 5, homing: false });
  step(t, idleInput(), false);
  const playerHit = t.events.some((e) => e.t === "hurt");
  const allyHit = t.events.some((e) => e.t === "allyHurt");
  if (playerHit || !allyHit) return `bolt scenario: a bolt went past the teammate in front and ${playerHit ? "hit" : "missed"} the player behind`;
  // Overlapping bodies: the bolt passes through the teammate's middle and grazes the player's edge.
  // It enters the teammate first even though it comes closest to the player's axis first.
  const u = standoff(at, 15, ["grunt"]).s;
  u.enemies = [];
  const w = u.player;
  u.ally.active = true;
  u.ally.down = 0;
  const allyAt = () => ({ x: w.pos.x - 0.5, y: w.pos.y, z: w.pos.z + 0.1 });
  u.ally.pos = allyAt();
  u.orbs.push({ id: u.nextId++, pos: { x: w.pos.x - 0.5, y: w.pos.y + 1.2, z: w.pos.z - 0.75 }, vel: { x: 0, y: 0, z: speed }, r: ENEMIES.grunt.orbR, dmg: 10, life: 5, homing: false });
  step(u, idleInput(), false);
  if (u.events.some((e) => e.t === "hurt") || !u.events.some((e) => e.t === "allyHurt")) return "bolt scenario: a bolt hit the player it only grazed instead of the teammate it entered first";
  // A steep bolt that goes through the player and into the ground within one tick still hits.
  const v = standoff(at, 15, ["grunt"]).s;
  v.enemies = [];
  const g = v.player;
  const down = { x: 0, y: -96, z: 36 };
  v.orbs.push({ id: v.nextId++, pos: { x: g.pos.x, y: g.pos.y + 1.3, z: g.pos.z - 0.65 }, vel: down, r: ENEMIES.grunt.orbR, dmg: 10, life: 5, homing: false });
  step(v, idleInput(), false);
  if (!v.events.some((e) => e.t === "hurt")) return "bolt scenario: a bolt that went through the player into the ground in one tick did no damage";
  return null;
}

/** A pickup's waves find their way like reinforcements: they beam in behind cover and must get round it. */
function checkPickupWavesRouted(): string | null {
  const s = padRun();
  const ship = EXTRACTS.find((x) => x.id === "ship")!;
  const p = s.player;
  p.pos = { x: ship.x, y: groundAt(ship.x, ship.z, 0.4, 20), z: ship.z };
  p.iframes = 999;
  holdSpot(s, SHIP_WAVES.first + 0.2);
  const wave = s.enemies.find((e) => s.squads[e.squad]?.name === SHIP_SQUAD);
  if (!wave) return "pickup-wave scenario: no wave came";
  return s.squads[wave.squad].routed ? null : "pickup-wave scenario: a pickup's wave squad walks straight at the pickup instead of finding its way";
}

/** A pickup's later waves fight once its squad is fighting: they do not stand by as "alert" robots. */
function checkLaterWaveFights(): string | null {
  const s = padRun();
  const ship = EXTRACTS.find((x) => x.id === "ship")!;
  const p = s.player;
  p.pos = { x: ship.x, y: groundAt(ship.x, ship.z, 0.4, 20), z: ship.z };
  p.iframes = 999;
  holdSpot(s, SHIP_WAVES.first + 0.2);
  const first = s.enemies.find((e) => s.squads[e.squad]?.name === SHIP_SQUAD);
  if (!first) return "later-wave scenario: no first wave";
  // No teammate: its fire could bring the first wave down before the next one joins it.
  s.ally.active = false;
  engageSquad(s, first.squad, first);
  holdSpot(s, SHIP_WAVES.every + 0.2);
  const idle = s.enemies.filter((e) => e.squad === first.squad && e.aware !== "engaged");
  if (s.enemies.filter((e) => e.squad === first.squad).length < 3) return "later-wave scenario: the second wave did not come";
  return idle.length ? `later-wave scenario: ${idle.length} robots of a later wave joined a fighting squad without fighting` : null;
}

/**
 * A clear line of `dist` metres over the walkable ground: the player's spot and a squad's spot
 * that far away, both on open level ground with nothing between the player's chest and a grunt's eye.
 */
function longLine(dist: number): { p: { x: number; z: number }; g: { x: number; z: number } } | null {
  const ok = (x: number, z: number) => inWorld(x, z, 5) && onMainGround(x, z) && !offLowGround(x, z) && !steepAt(x, z) && !solidAt(x, terrainHeight(x, z) + 0.4, z) && !solidAt(x, terrainHeight(x, z) + 1.2, z);
  for (let x = WORLD.x0 + 20; x < WORLD.x1 - 20; x += 23)
    for (let z = WORLD.z0 + 20; z < WORLD.z1 - 20; z += 23) {
      if (!ok(x, z)) continue;
      for (let a = 0; a < 2 * Math.PI; a += Math.PI / 6) {
        const gx = x + Math.sin(a) * dist;
        const gz = z - Math.cos(a) * dist;
        // A second grunt stands 2.5 m to the side of the first, where checkReturnFire() puts it
        // (its bearing to the player is a + π).
        const sx = -Math.cos(a) * 2.5;
        const sz = -Math.sin(a) * 2.5;
        if (!ok(gx, gz) || !ok(gx + sx, gz + sz) || Math.abs(terrainHeight(gx, gz) - terrainHeight(x, z)) > 3) continue;
        // Clear from the player's knees to their head to each grunt's legs and eyes: open ground
        // between, not a line that only grazes over a crest at one height.
        const seen = [0.5, 1.1, 1.6].every((py) =>
          [[gx, gz], [gx + sx, gz + sz]].every(([qx, qz]) =>
            [1.0, KINDS.grunt.weakY].every((qy) => los({ x, y: terrainHeight(x, z) + py, z }, { x: qx, y: terrainHeight(qx, qz) + qy, z: qz })),
          ),
        );
        if (!seen) continue;
        return { p: { x, z }, g: { x: gx, z: gz } };
      }
    }
  return null;
}

/**
 * Shots from beyond a robot's sight are answered (see RETURN): a squad of two grunts minding
 * their posts 90 m or 130 m off, side-on to the player, with a clear line between, is hit once
 * and fires back within 4 s. At 130 m a squad that is not shot does not notice the player at all.
 */
function checkReturnFire(): string | null {
  for (const dist of [90, 130]) {
    const line = longLine(dist);
    if (!line) return `return-fire scenario: no clear line of ${dist} m for the test`;
    for (const hit of [true, false]) {
      if (!hit && dist < 130) continue;
      const s = padRun();
      s.ally.active = false;
      const p = s.player;
      p.pos = { x: line.p.x, y: groundAt(line.p.x, line.p.z, 0.4, terrainHeight(line.p.x, line.p.z) + 2), z: line.p.z };
      p.vel = { x: 0, y: 0, z: 0 };
      p.onGround = true;
      const squad = s.squads.length;
      s.squads.push({ name: "test", poi: -1, patrol: [], leg: 0, engaged: false, roam: false, sinceSeen: 0, last: { ...line.g } });
      const toPlayer = Math.atan2(line.p.x - line.g.x, -(line.p.z - line.g.z));
      const sx = Math.cos(toPlayer) * 2.5;
      const sz = Math.sin(toPlayer) * 2.5;
      const foes = [spawnEnemy(s, "grunt", line.g.x, line.g.z, -1, squad, { face: toPlayer + Math.PI / 2 }), spawnEnemy(s, "grunt", line.g.x + sx, line.g.z + sz, -1, squad, { face: toPlayer + Math.PI / 2 })];
      if (hit) damageEnemy(s, foes[0], 30, false, bodyCenter(foes[0]), "ambush", "player", 0);
      let fired = 0;
      for (let i = 0; i < (hit ? 4 : 8) / TICK && s.phase === "play"; i++) {
        p.iframes = 1;
        step(s, idleInput(), false);
        fired += s.events.filter((e) => e.t === "enemyFire" && foes.some((f) => f.id === e.id)).length;
      }
      if (hit && !fired) return `return-fire scenario: a grunt squad shot from ${dist} m did not fire back within 4 s (${foes.map((f) => `${f.aware} ${f.mode} ${dist2d(f.pos, p.pos).toFixed(0)} m`).join(", ")})`;
      if (!hit && foes.some((f) => f.aware !== "idle")) return `return-fire scenario: a grunt squad ${dist} m off noticed a player who did not shoot it (${foes.map((f) => f.aware).join(", ")})`;
    }
  }
  return null;
}

/**
 * A grunt's burst at 15 m in the open finds a player who sidesteps through the glow and the
 * shots: two of its three shots on average over bursts with different draws of its spread, so
 * the check holds whatever the rest of the world spent of the random stream first.
 */
function checkSidestepHit(): string | null {
  const at = openSpot(16, 2, 9);
  if (!at) return "sidestep scenario: no open ground for the test";
  const BURSTS = 12;
  let hits = 0;
  for (let k = 0; k < BURSTS; k++) {
    const { s, foes } = standoff(at, 15, ["grunt"]);
    s.rng = 1000 + k * 7919;
    const g = foes[0];
    g.mode = "telegraph";
    g.timer = KINDS.grunt.telegraph;
    g.cooldown = 99;
    const strafe = idleInput();
    strafe.moveX = 1;
    for (let i = 0; i < 1.6 / TICK; i++) {
      step(s, strafe, false);
      hits += s.events.filter((e) => e.t === "hurt").length;
      s.player.iframes = 0;
    }
  }
  if (hits < 2 * BURSTS) return `sidestep scenario: a player strafing in the open at 15 m took ${(hits / BURSTS).toFixed(2)} of a grunt's 3 shots on average`;
  return null;
}

/** The same burst stops on a wall: a player crouched behind cover takes nothing. */
function checkWallStops(): string | null {
  for (const c of COVERS) {
    // The box is on the far side of the cover point: its face's normal is the tangent turned a quarter.
    for (const sgn of [1, -1]) {
      const nx = -c.tz * sgn;
      const nz = c.tx * sgn;
      const gx = c.x - nx * 15;
      const gz = c.z - nz * 15;
      const g0 = terrainHeight(c.x, c.z);
      // The player stands where the spot is: not on the ground beneath an upper floor's spot, nor up on a crate beside it.
      if (Math.abs(c.y - g0) > 0.5 || Math.abs(groundAt(c.x, c.z, 0.4, g0 + 2) - g0) > 0.3 || offLowGround(c.x, c.z) || offLowGround(gx, gz) || Math.abs(terrainHeight(gx, gz) - g0) > 0.8 || solidAt(gx, terrainHeight(gx, gz) + 1, gz)) continue;
      // The spot's own box stands between it and the grunt (not some other cover further out).
      if (!solidAt(c.x - nx * 1.2, g0 + 1, c.z - nz * 1.2)) continue;
      const s = padRun();
      s.ally.active = false;
      const p = s.player;
      p.pos = { x: c.x, y: groundAt(c.x, c.z, 0.4, g0 + 2), z: c.z };
      p.onGround = true;
      p.crouch = true;
      const squad = s.squads.length;
      s.squads.push({ name: "test", poi: -1, patrol: [], leg: 0, engaged: false, roam: false, sinceSeen: 0, last: { x: c.x, z: c.z } });
      const g = spawnEnemy(s, "grunt", gx, gz, -1, squad, { face: Math.atan2(c.x - gx, -(c.z - gz)) });
      if (los({ x: g.pos.x, y: g.pos.y + 1.8, z: g.pos.z }, { x: p.pos.x, y: p.pos.y + 0.9, z: p.pos.z })) continue;
      // A step out along the face would put the player in the grunt's sight: only the cover is in the way.
      const out = (k: number) => los({ x: g.pos.x, y: g.pos.y + 1.8, z: g.pos.z }, { x: p.pos.x + c.tx * k, y: p.pos.y + 1.1, z: p.pos.z + c.tz * k });
      if (!out(4) && !out(-4)) continue;
      engageSquad(s, squad, g);
      // It saw the player stand up a moment ago and aims where it saw them.
      const aim = lookAngles({ x: g.pos.x, y: g.pos.y + KINDS.grunt.weakY - 0.1, z: g.pos.z }, { x: p.pos.x, y: p.pos.y + 1.1, z: p.pos.z });
      g.aimYaw = aim.yaw;
      g.aimPitch = aim.pitch;
      g.mode = "fire";
      g.timer = 0;
      g.shotsLeft = 3;
      const hold = idleInput();
      hold.crouch = true;
      let hurt = 0;
      // Held where it stands: grunts strafe through a burst, and a step out round the cover is a fair shot, not one through the wall.
      const at = { ...g.pos };
      for (let i = 0; i < 1.2 / TICK; i++) {
        step(s, hold, true);
        g.pos = { ...at };
        hurt += s.events.filter((e) => e.t === "hurt").length;
      }
      if (hurt) return `wall scenario: a player crouched behind cover took ${hurt} shots through it`;
      return null;
    }
  }
  return "wall scenario: no cover to test with";
}

/** A player standing still in front of an engaged 3-grunt squad ends up with a grunt at their side. */
function checkPinch(): string | null {
  const at = openSpot(19, 4, 4);
  if (!at) return "pinch scenario: no open ground for the test";
  const { s, foes } = standoff(at, 18, ["grunt", "grunt", "grunt"]);
  const p = s.player;
  const lead = foes[0];
  let widest = 0;
  for (let i = 0; i < 14 / TICK; i++) {
    p.iframes = 1; // stands there whatever comes
    step(s, idleInput(), false);
    const la = Math.atan2(lead.pos.x - p.pos.x, lead.pos.z - p.pos.z);
    for (const e of foes.slice(1)) {
      if (!s.enemies.includes(e)) continue;
      const off = Math.abs(Math.atan2(Math.sin(Math.atan2(e.pos.x - p.pos.x, e.pos.z - p.pos.z) - la), Math.cos(Math.atan2(e.pos.x - p.pos.x, e.pos.z - p.pos.z) - la)));
      widest = Math.max(widest, off);
    }
  }
  if (widest < 60 * (Math.PI / 180)) return `pinch scenario: after 14 s standing still, the widest grunt was ${(widest * 180 / Math.PI).toFixed(0)} deg off the front grunt`;
  return null;
}

/**
 * The walks (`MOBILES`): each region's, walked alone and all of one faction for 240 s with the
 * player away in the other region, keep going along their loops (each leader passes 20 points of
 * its walk or more), and none is held up for good.
 */
function checkPatrols(): string | null {
  for (const region of REGIONS) {
    const s = padRun();
    s.ally.active = false;
    s.squads = [];
    const away = REGIONS.find((r) => r.id !== region.id)!;
    const far = POIS[poiIndex(away.pois[0])];
    s.player.pos = { x: far.entry.x, y: groundAt(far.entry.x, far.entry.z, 0.4, terrainHeight(far.entry.x, far.entry.z) + 2), z: far.entry.z };
    const kindsOf = (m: (typeof MOBILES)[number]): EnemyKind[] => m.members ?? POIS[poiIndex(m.from!.poi)].squads.find((sq) => sq.name === m.from!.squad)!.members.map((q) => q.kind);
    const mine = MOBILES.filter((m) => m.region === region.id);
    for (const m of mine) placeMobile(s, { ...m, faction: "net" }, kindsOf(m), (st, kind, x, z, squad, face) => void spawnEnemy(st, kind, x, z, -1, squad, { face }));
    const legs = s.squads.map(() => 0);
    const last = s.squads.map((q) => q.leg);
    for (let i = 0; i < 240 / TICK; i++) {
      s.player.iframes = 1;
      step(s, idleInput(), false);
      s.squads.forEach((q, n) => {
        if (q.leg !== last[n]) legs[n]++;
        last[n] = q.leg;
      });
    }
    const slow = s.squads.map((q, n) => ({ q, n })).filter(({ n }) => legs[n] < 20);
    if (slow.length) return `patrols: in ${region.id}, ${slow.map(({ q, n }) => `${q.name} passed ${legs[n]} points (leader at ${s.enemies.find((e) => e.squad === n)?.pos.x.toFixed(0)},${s.enemies.find((e) => e.squad === n)?.pos.z.toFixed(0)}, ${s.enemies.find((e) => e.squad === n)?.aware})`).join("; ")} in 240 s`;
  }
  return null;
}

/**
 * The factions (see FACTION and TERRITORY):
 * - a network squad and a rogue squad 30 m apart on open ground, the player far off, find each
 *   other, both take damage, at least one robot falls within 40 s, and the player hears it (a
 *   fight marked among the contacts);
 * - a POI's garrison takes no part: a rogue squad set down beside one does not fight it;
 * - the rogues grow as the network weakens: more rogue robots at network 0 than at 2, and at 2
 *   than at 5, in each region; a rogue-held outpost's guards are rogues.
 */
function checkFactions(): string | null {
  const at = openSpot(24, 18, 18);
  if (!at) return "factions: no open ground for the test";
  const s = padRun();
  s.ally.active = false;
  const sides = [false, true].map((rogue) => {
    const squad = s.squads.length;
    s.squads.push({ name: "test", poi: -1, patrol: [], leg: 0, engaged: false, roam: false, sinceSeen: 0, last: { x: 0, z: 0 }, rogue: rogue || undefined });
    const x = at.x + (rogue ? 15 : -15);
    return ["grunt", "grunt"].map((k, i) => spawnEnemy(s, k as EnemyKind, x, at.z - 14 + i * 3, -1, squad, { face: rogue ? -Math.PI / 2 : Math.PI / 2, rogue }));
  });
  const full = sides.map((side) => side.reduce((n, e) => n + e.hp + e.shield, 0));
  let fell = 0;
  let found = -1;
  for (let i = 0; i < 40 / TICK && s.phase === "play"; i++) {
    step(s, idleInput(), false);
    fell += s.events.filter((e) => e.t === "fall").length;
    if (found < 0 && s.squads.some((q) => q.name === "test" && q.foe !== undefined)) found = s.time;
  }
  const left = sides.map((side) => side.filter((e) => s.enemies.includes(e)).reduce((n, e) => n + e.hp + e.shield, 0));
  if (found < 0) return `factions: a network and a rogue squad 30 m apart in the open never found each other`;
  if (left.some((l, k) => l >= full[k])) return `factions: one side took no damage (left ${left.map(Math.round).join(" / ")} of ${full.join(" / ")})`;
  if (!fell) return `factions: no robot fell in 40 s of a fight between the factions (left ${left.map(Math.round).join(" / ")})`;
  if (!s.contacts.some((c) => c.fight)) return `factions: the player ${dist2d(s.player.pos, at).toFixed(0)} m off did not hear the fight`;
  // A POI's garrison holds its post: a rogue squad beside it, in plain view, is not fought.
  const g = padRun();
  g.ally.active = false;
  const poi = POIS[SUPPLY];
  g.enemies = [];
  const sq = poi.squads[0];
  const gi = g.squads.length;
  g.squads.push({ name: sq.name, poi: SUPPLY, patrol: [], leg: 0, engaged: false, roam: false, sinceSeen: 0, last: { x: 0, z: 0 } });
  const posted = sq.members.map((m) => spawnEnemy(g, m.kind, m.x, m.z, SUPPLY, gi, { floor: m.y, face: m.face }));
  const ri = g.squads.length;
  g.squads.push({ name: "test", poi: -1, patrol: [], leg: 0, engaged: false, roam: false, sinceSeen: 0, last: { x: 0, z: 0 }, rogue: true });
  spawnEnemy(g, "grunt", posted[0].pos.x + 8, posted[0].pos.z, -1, ri, { rogue: true, face: -Math.PI / 2 });
  ticks(g, 8);
  if (g.squads[gi].foe !== undefined || g.squads[ri].foe !== undefined || g.events.some((e) => e.t === "fall")) return "factions: a POI's garrison fought a rogue squad beside it";
  // Fewer rogues walk as the enemy grows stronger (the player holding none, six, or all of the nodes).
  const weakened = (k: number) => holds({ poiState: { ...blankIsland(), ...Object.fromEntries(NODES.slice(0, k).map((n) => [n.id, { state: "own" as const }])) } });
  for (const region of REGIONS) {
    const rogues = [0, 6, NODES.length].map((k) => newRun(9, starterKit(), region.id, { island: weakened(k) }).enemies.filter((e) => e.rogue && regionHere(e.pos).id === region.id).length);
    if (!(rogues[0] >= rogues[1] && rogues[1] >= rogues[2] && rogues[0] > rogues[2])) return `factions: rogues in ${region.id} with the enemy at its weakest / middling / strongest are ${rogues.join(" / ")}, not fewer as it strengthens`;
  }
  // The rogues hold no ground: every outpost's guards are the enemy's.
  const r2 = newRun(9);
  for (const o of OUTPOST_SITES) if (r2.enemies.some((e) => r2.squads[e.squad]?.name === o.guard && e.rogue)) return `factions: ${o.name}'s guards are rogues`;
  return null;
}

/**
 * A squad out on the roads that hears the player running makes for where they are heading, not
 * for the sound: the player runs along open ground and fires once, a roaming pair of grunts 40 m
 * to the side (facing away) hears it, and its goal lies 12 m or more ahead of the spot the shot
 * came from along the player's way. The pair sees the runner on the way and fights from where it
 * stands, so 8 s on its leader stands past the shot's spot by a few metres, as many as the raid's
 * random numbers give: over ten draws it stands past it in seven at least.
 */
function checkIntercept(): string | null {
  // Clear of boxes from the strip out to where the pair stands, so nothing but the robots' own sight decides where they stop.
  const at = openSpot(60, 4, 4, 44);
  if (!at) return "intercept: no open ground for the test";
  const side = [40].find((dx) => onMainGround(at.x + dx, at.z - 4) && !steepAt(at.x + dx, at.z - 4));
  if (side === undefined) return "intercept: no ground beside the open strip for the pair";
  const trial = (rng?: number) => {
    const s = padRun();
    if (rng !== undefined) s.rng = rng;
    s.ally.active = false;
    const p = s.player;
    p.pos = { x: at.x, y: groundAt(at.x, at.z, 0.4, terrainHeight(at.x, at.z) + 2), z: at.z };
    p.yaw = 0;
    p.onGround = true;
    const squad = s.squads.length;
    s.squads.push({ name: "test", poi: -1, patrol: [], leg: 0, engaged: false, roam: true, sinceSeen: 0, last: { x: 0, z: 0 } });
    const away = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    const pair = [spawnEnemy(s, "grunt", at.x + side, at.z - 4, -1, squad, { face: away }), spawnEnemy(s, "grunt", at.x + side, at.z - 1, -1, squad, { face: away })];
    const run = { ...idleInput(), moveZ: 1, noClimb: true };
    ticks(s, 1.5, run);
    const heard = { x: p.pos.x, z: p.pos.z };
    makeNoise(s, heard.x, heard.z, NOISE.talon, true);
    const goal = pair[0].goal ? { ...pair[0].goal } : null;
    const aware = pair[0].aware;
    ticks(s, 8, run);
    const ahead = (q: { x: number; z: number }) => -(q.z - heard.z);
    return { s, squad, heard, aware, goal: goal ? ahead(goal) : NaN, lead: ahead(pair[0].pos) };
  };
  const first = trial();
  if (Number.isNaN(first.goal) || first.aware !== "alert") return `intercept: the roaming pair did not hear the shot 40 m off (${first.aware})`;
  if (first.goal < 12) return `intercept: the pair heard a running player and made for ${first.goal.toFixed(1)} m ahead of the shot, not where they were heading`;
  const leads = [101, 202, 303, 404, 505, 606, 707, 808, 909, 1010].map((r) => trial(r).lead);
  if (leads.filter((d) => d > 0).length < 7) return `intercept: 8 s on, the pair's leader stands ${leads.map((d) => d.toFixed(1)).join(" / ")} m ahead of the shot along the player's way over ten draws`;
  const { s, squad, heard } = first;
  // A squad posted at a POI looks at the sound itself.
  const posted = { ...s.squads[squad], roam: false };
  s.squads.push(posted);
  const still = interceptSpot(s, s.squads.length - 1, heard.x, heard.z);
  if (dist2d(still, heard) > 0.01) return "intercept: a squad without a walk made for somewhere other than the sound";
  return null;
}

/**
 * A squad of three or more splits at once (see SPLIT): three grunts 18 m off a player standing in
 * the open have members on both sides of the line from their front member to the player, each
 * 30 degrees or more off it, within 8 s, in eight of thirty draws of the random numbers at least.
 */
function checkSplit(): string | null {
  const at = openSpot(19, 8, 8);
  if (!at) return "split: no open ground for the test";
  // Over thirty draws of the raid's random numbers (every robot on the island draws on them each tick), a squad
  // goes round both sides within 8 s in about two in five: the gate holds it to eight at least.
  const both: number[] = [];
  for (const rng of Array.from({ length: 30 }, (_, i) => 1234 + i * 977)) {
    const { s, foes } = standoff(at, 18, ["grunt", "grunt", "grunt"]);
    s.rng = rng;
    const p = s.player;
    const lead = foes[0];
    const sides = new Set<number>();
    for (let i = 0; i < 8 / TICK; i++) {
      p.iframes = 1;
      step(s, idleInput(), false);
      const la = Math.atan2(lead.pos.x - p.pos.x, lead.pos.z - p.pos.z);
      for (const e of foes.slice(1)) {
        if (!s.enemies.includes(e)) continue;
        const a = Math.atan2(e.pos.x - p.pos.x, e.pos.z - p.pos.z) - la;
        const off = Math.atan2(Math.sin(a), Math.cos(a));
        if (Math.abs(off) >= 30 * (Math.PI / 180)) sides.add(Math.sign(off));
      }
    }
    both.push(sides.size);
  }
  if (both.filter((n) => n >= 2).length < 8) return `split: within 8 s three grunts went round on ${both.join("/")} side(s) of the player`;
  return null;
}

/**
 * Hit and run does not shake a squad off: three grunts trade fire with the player for 2 s, the
 * player sprints by a real path to a spot 20-30 m away that breaks every grunt's sight within
 * its first 6 m, waits 3 s and does it again from there. In most of the first scenarios found
 * round the POIs the squad is still fighting 12 s later and has found the player again.
 */
function checkPursuit(): string | null {
  const flat = (x: number, z: number) => inWorld(x, z, 5) && !offLowGround(x, z) && !steepAt(x, z) && !solidAt(x, terrainHeight(x, z) + 1, z) && !solidAt(x, terrainHeight(x, z) + 0.3, z);
  const chestAt = (x: number, z: number) => ({ x, y: terrainHeight(x, z) + 1.2, z });
  // A spot 20-30 m away by a path of at most 50 m, out of every robot's sight after the path's first 6 m.
  const hideSpot = (s: State) => {
    const p = s.player;
    const eyes = s.enemies.map((f) => ({ x: f.pos.x, y: f.pos.y + KINDS.grunt.weakY, z: f.pos.z }));
    const seen = (x: number, z: number) => eyes.some((e) => los(e, chestAt(x, z)));
    let best: { pts: { x: number; z: number }[]; len: number } | null = null;
    for (let r = 20; r <= 30; r += 2)
      for (let b = 0; b < 2 * Math.PI; b += Math.PI / 12) {
        const x = p.pos.x + Math.cos(b) * r;
        const z = p.pos.z + Math.sin(b) * r;
        if (!flat(x, z) || Math.abs(terrainHeight(x, z) - p.pos.y) > 4 || seen(x, z) || s.enemies.some((f) => dist2d(f.pos, { x, z }) < 20)) continue;
        const path = findPath(p.pos.x, p.pos.z, x, z);
        if (!path) continue;
        const pts = [{ x: p.pos.x, z: p.pos.z }, ...path, { x, z }];
        let len = 0;
        let late = false;
        for (let i = 1; i < pts.length && !late; i++) {
          const d = dist2d(pts[i - 1], pts[i]);
          for (let u = 0; u < d && !late; u++) late = len + u > 6 && seen(pts[i - 1].x + ((pts[i].x - pts[i - 1].x) * u) / d, pts[i - 1].z + ((pts[i].z - pts[i - 1].z) * u) / d);
          len += d;
        }
        if (!late && len <= 50 && (!best || len < best.len)) best = { pts, len };
      }
    return best;
  };
  let tried = 0;
  let caught = 0;
  const log: string[] = [];
  for (let pi = 0; pi < POIS.length && tried < 4; pi++) {
    if (POIS[pi].boss) continue;
    for (const r0 of [20, 28, 38, 48])
      for (let a = 0; a < 2 * Math.PI && tried < 4; a += Math.PI / 9) {
        const p0 = { x: POIS[pi].x + Math.cos(a) * r0, z: POIS[pi].z + Math.sin(a) * r0 };
        if (!flat(p0.x, p0.z)) continue;
        const ux = Math.cos(a);
        const uz = Math.sin(a);
        const at = [-1, 0, 1].map((k) => ({ x: p0.x + ux * 18 - uz * k * 2.5, z: p0.z + uz * 18 + ux * k * 2.5 }));
        if (!at.every((f) => flat(f.x, f.z) && los({ x: f.x, y: terrainHeight(f.x, f.z) + KINDS.grunt.weakY, z: f.z }, chestAt(p0.x, p0.z)))) continue;
        const s = padRun();
        const p = s.player;
        s.ally.active = false;
        const hold = (q: { x: number; z: number }) => {
          p.pos = { x: q.x, y: groundAt(q.x, q.z, 0.4, terrainHeight(q.x, q.z) + 2), z: q.z };
          p.vel = { x: 0, y: 0, z: 0 };
        };
        hold(p0);
        const squad = s.squads.length;
        s.squads.push({ name: "test", poi: -1, patrol: [], leg: 0, engaged: false, roam: false, sinceSeen: 0, last: { ...p0 } });
        const foes = at.map((f) => spawnEnemy(s, "grunt", f.x, f.z, -1, squad, { face: Math.atan2(-ux, uz) }));
        engageSquad(s, squad, foes[0]);
        for (const e of foes) {
          e.blind = 0;
          e.sawAt = { ...p0 };
        }
        // The player does not go down: it is the squad's moves being measured.
        const tick = (q?: { x: number; z: number }) => {
          p.hp = 1e4;
          p.shield = 0;
          step(s, idleInput(), false);
          if (q) hold(q);
        };
        const run = (pts: { x: number; z: number }[]) => {
          for (let i = 1; i < pts.length; i++) {
            const d = dist2d(pts[i - 1], pts[i]);
            if (d < 1e-3) continue;
            const n = Math.ceil(d / (PLAYER.sprint * TICK));
            for (let k = 1; k <= n; k++) {
              tick({ x: pts[i - 1].x + ((pts[i].x - pts[i - 1].x) * k) / n, z: pts[i - 1].z + ((pts[i].z - pts[i - 1].z) * k) / n });
              p.vel = { x: ((pts[i].x - pts[i - 1].x) / d) * PLAYER.sprint, y: 0, z: ((pts[i].z - pts[i - 1].z) / d) * PLAYER.sprint };
            }
          }
        };
        for (let i = 0; i < 2 / TICK; i++) tick(p0);
        const first = hideSpot(s);
        if (!first) continue;
        run(first.pts);
        const mid = { x: p.pos.x, z: p.pos.z };
        for (let i = 0; i < 3 / TICK; i++) tick(mid);
        const again = hideSpot(s);
        if (!again) continue;
        run(again.pts);
        if (s.squads[squad].sinceSeen < 0.5) continue; // still in sight on arrival: not hidden
        tried++;
        const hide = { x: p.pos.x, z: p.pos.z };
        let found = false;
        for (let i = 0; i < 12 / TICK; i++) {
          tick(hide);
          found ||= s.squads[squad].sinceSeen === 0;
        }
        if (found && s.squads[squad].engaged) caught++;
        log.push(`${POIS[pi].id} at ${r0} m, ${Math.round((a * 180) / Math.PI)} deg: ${found ? "found" : "not found"}`);
      }
  }
  if (tried < 4) return `pursuit scenario: only ${tried} scenarios with a way to hide`;
  if (caught < 3) return `pursuit scenario: a squad hit and run from twice found the player again in ${caught} of ${tried} (${log.join("; ")})`;
  return null;
}

/** Healing is heard: a robot 7 m away looking the other way comes to look. */
function checkHealHeard(): string | null {
  const s = padRun();
  const p = s.player;
  s.ally.active = false;
  p.shield = 0;
  const squad = s.squads.length;
  s.squads.push({ name: "test", poi: -1, patrol: [], leg: 0, engaged: false, roam: false, sinceSeen: 0, last: { x: 0, z: 0 } });
  const g = spawnEnemy(s, "grunt", p.pos.x, p.pos.z + 7, -1, squad, { face: Math.PI });
  if (los({ x: g.pos.x, y: g.pos.y + 1.8, z: g.pos.z }, { x: p.pos.x, y: p.pos.y + 1.2, z: p.pos.z }) === false) return "heal scenario: a wall between the robot and the player";
  const press = idleInput();
  press.heal = true;
  step(s, press, false);
  ticks(s, 0.2);
  if (!p.healing && s.events.every((e) => e.t !== "healDone")) return "heal scenario: no heal started";
  if (g.aware === "idle") return "heal scenario: a robot 7 m away did not hear the player heal";
  return null;
}

/** Position decides: the same TALON weak-point shot drops an unaware grunt or one shot from behind, and only dents one facing the player. */
function checkPositionMatters(): string | null {
  const shot = (aware: boolean, behind: boolean) => {
    const s = newRun(5);
    s.phase = "play";
    s.enemies = [];
    const squad = s.squads.length;
    s.squads.push({ name: "test", poi: -1, patrol: [], leg: 0, engaged: false, roam: false, sinceSeen: 0, last: { x: 0, z: 0 } });
    const p = s.player;
    p.onGround = true;
    const eye = eyePos(s);
    const g = spawnEnemy(s, "grunt", eye.x, eye.z - 25, -1, squad, { face: behind ? 0 : Math.PI });
    g.pos.y = eye.y - KINDS.grunt.weakY;
    if (aware) {
      g.aware = "engaged";
      s.squads[squad].engaged = true;
      // It has seen the player itself: an engaged robot that has not is an ambush too.
      g.blind = 0;
      g.sawAt = { x: p.pos.x, z: p.pos.z };
    }
    const a = lookAngles(eye, weakPoint(g));
    fireRay(s, { kind: "talon", rarity: 0, mag: -1 }, forward(a.yaw, a.pitch));
    return s.enemies.includes(g) ? (g.hp + g.shield) / enemyMaxPlain("grunt") : 0;
  };
  const ambush = shot(false, false);
  const front = shot(true, false);
  const back = shot(true, true);
  if (ambush > 0 || back > 0 || front < 0.3) return `position scenario: a TALON weak-point shot leaves a grunt at ${Math.round(ambush * 100)}% unaware, ${Math.round(back * 100)}% from behind, ${Math.round(front * 100)}% from the front`;
  return null;
}

/**
 * Time to kill with a PIKE, every round on the body of a robot that faces the player (the usual
 * fight), at 12 m and at 30 m: with the starter common one a grunt falls in 1.5-2.5 s of fire
 * and a heavy in 3-4 s; a plate one step past the gun stretches a grunt to 5.5-8 s, and a gun that
 * pierces it brings that back (a raider with an epic one in 2.3-3.5 s). The kill says where the shot came from.
 */
function checkTimeToKill(): string | null {
  const at = openSpot(31, 3, 3);
  if (!at) return "ttk scenario: no open ground for the test";
  const cases: [string, EnemyKind, (e: Enemy) => void, number, number, Rarity][] = [
    ["grunt", "grunt", () => {}, 1.5, 2.5, 0],
    ["heavy", "heavy", () => {}, 3, 4, 0],
    ["plate-1 grunt", "grunt", (e) => (e.plate = 1), 5.5, 8, 0],
    ["plate-1 grunt", "grunt", (e) => (e.plate = 1), 1.5, 2.5, 1],
    ["plate-2 grunt", "grunt", (e) => (e.plate = 2), 5.5, 8, 1],
    ["plate-3 heavy", "heavy", (e) => (e.plate = 3), 3, 4, 3],
    ["raider", "grunt", (e) => { e.elite = true; e.plate = RAIDERS.plate; e.hp *= ELITE.hp; e.shield *= ELITE.hp; }, 2.3, 3.5, 2],
  ];
  for (const dist of [12, 30])
    for (const [name, kind, dress, lo, hi, rarity] of cases) {
      const { s, foes } = standoff(at, dist, [kind]);
      const e = foes[0];
      dress(e);
      const gun = { kind: "pike" as const, rarity, mag: -1 };
      let n = 0;
      while (s.enemies.includes(e) && n < 400) {
        s.events = [];
        const a = lookAngles(eyePos(s), bodyCenter(e));
        fireRay(s, gun, forward(a.yaw, a.pitch));
        n++;
      }
      const t = (n - 1) * WEAPONS.pike.interval;
      if (t < lo || t > hi) return `ttk scenario: a ${RARITY.names[rarity]} PIKE took ${n} body rounds (${t.toFixed(1)} s of fire) to kill a ${name} facing the player at ${dist} m (want ${lo}-${hi} s)`;
      const k = s.events.find((x) => x.t === "kill");
      if (!k || k.t !== "kill" || Math.hypot(k.fromX - s.player.pos.x, k.fromZ - s.player.pos.z) > 0.01) return "ttk scenario: the kill does not say where the shot came from";
    }
  // A sniper's opener on the weak point drops a grunt or a drone that has not noticed, and only opens a fight with a heavy or a raider.
  for (const [kind, elite, dies] of [["grunt", false, true], ["drone", false, true], ["heavy", false, false], ["grunt", true, false]] as [EnemyKind, boolean, boolean][]) {
    const s = newRun(5);
    s.phase = "play";
    s.enemies = [];
    const squad = s.squads.length;
    s.squads.push({ name: "test", poi: -1, patrol: [], leg: 0, engaged: false, roam: false, sinceSeen: 0, last: { x: 0, z: 0 } });
    s.player.onGround = true;
    const eye = eyePos(s);
    const e = spawnEnemy(s, kind, eye.x, eye.z - 25, -1, squad, { face: Math.PI, elite, plate: elite ? RAIDERS.plate : 0 });
    e.pos.y = eye.y - KINDS[kind].weakY; // level with the eye: a fresh run's player is still up in the drop
    const a = lookAngles(eye, weakPoint(e));
    fireRay(s, { kind: "talon", rarity: 0, mag: -1 }, forward(a.yaw, a.pitch));
    if (s.enemies.includes(e) === dies) return `ttk scenario: a TALON weak-point shot on an unaware ${elite ? "raider" : kind} ${dies ? "left it standing" : "killed it outright"}`;
  }
  return null;
}

/**
 * Hits rock a robot, and enough of them in a short time stagger it: a grunt in its wind-up
 * that takes a burst reels back, its burst is lost, and it cannot be staggered again at once.
 * One hit alone does not stagger it.
 */
function checkStagger(): string | null {
  const at = openSpot(16, 2, 2);
  if (!at) return "stagger scenario: no open ground for the test";
  const { s, foes } = standoff(at, 15, ["grunt"]);
  const g = foes[0];
  s.player.iframes = 99;
  // No shield, so the stagger can only come from the damage adding up (a shield breaking staggers too, checked below).
  g.shield = 0;
  g.mode = "telegraph";
  g.timer = KINDS.grunt.telegraph;
  g.cooldown = 99;
  const gun = { kind: "pike" as const, rarity: 0 as Rarity, mag: -1 };
  const fire = (n: number) => {
    for (let i = 0; i < n; i++) {
      const a = lookAngles(eyePos(s), bodyCenter(g));
      fireRay(s, gun, forward(a.yaw, a.pitch));
    }
  };
  s.events = [];
  fire(1);
  if (g.mode !== "telegraph") return `stagger scenario: one round put a grunt in ${g.mode}`;
  // A burst's worth within the window: enough to pass its share.
  const need = Math.ceil((STAGGER.share.grunt * enemyMaxPlain("grunt")) / (WEAPONS.pike.dmg * 0.75)) + 1;
  fire(need);
  const st = s.events.find((e) => e.t === "stagger");
  if (g.mode !== "staggered" || !st || st.t !== "stagger" || !st.interrupted) return `stagger scenario: ${need + 1} quick rounds left a winding-up grunt in ${g.mode}${st ? "" : " with no stagger event"}`;
  for (let i = 0; i < (KINDS.grunt.telegraph + 0.3) / TICK; i++) {
    step(s, idleInput(), false);
    if (s.events.some((e) => e.t === "enemyFire")) return "stagger scenario: a grunt staggered out of its wind-up still fired its burst";
  }
  // Back on its feet, it shrugs off another stagger's worth of rounds for a while.
  if (g.mode === "staggered") return "stagger scenario: a grunt was still staggered after its wind-up's time";
  s.events = [];
  g.hp = KINDS.grunt.hp; // alive through another stagger's worth of rounds
  fire(need);
  if (!s.enemies.includes(g)) return "stagger scenario: the grunt died before the repeat could be checked";
  if (s.events.some((e) => e.t === "stagger")) return "stagger scenario: a grunt was staggered again straight after a stagger";
  // A shield breaking staggers it briefly, even on a hit too light to stagger it otherwise.
  {
    const { s, foes } = standoff(at, 15, ["grunt"]);
    const h = foes[0];
    s.player.iframes = 99;
    h.shield = 1;
    s.events = [];
    const a = lookAngles(eyePos(s), bodyCenter(h));
    fireRay(s, gun, forward(a.yaw, a.pitch));
    if (h.mode !== "staggered" || Math.abs(h.timer - STAGGER.shieldBreak) > 1e-6) return `stagger scenario: breaking a grunt's shield left it in ${h.mode}`;
  }
  // A shield breaking under a wind-up or a burst does not cost that attack.
  for (const mode of ["telegraph", "fire"] as const) {
    const { s, foes } = standoff(at, 15, ["grunt"]);
    const h = foes[0];
    s.player.iframes = 99;
    h.mode = mode;
    h.timer = 1;
    h.shield = 1;
    const a = lookAngles(eyePos(s), bodyCenter(h));
    fireRay(s, gun, forward(a.yaw, a.pitch));
    if (h.mode !== mode) return `stagger scenario: breaking a grunt's shield in its ${mode} left it in ${h.mode}`;
  }
  // A stagger out of a wind-up or a burst never brings the next one sooner: the attack's cooldown is still owed.
  for (const mode of ["telegraph", "fire"] as const) {
    const { s, foes } = standoff(at, 15, ["grunt"]);
    const h = foes[0];
    s.player.iframes = 99;
    h.mode = mode;
    h.cooldown = 0;
    h.shield = 0;
    // Damage already adding up to its share: the next round staggers it.
    h.stagger = STAGGER.share.grunt * enemyMaxPlain("grunt");
    const a = lookAngles(eyePos(s), bodyCenter(h));
    fireRay(s, gun, forward(a.yaw, a.pitch));
    if (h.mode !== "staggered" || h.cooldown < KINDS.grunt.cooldown * 0.8 - 1e-6) return `stagger scenario: a grunt staggered out of its ${mode} owes ${h.cooldown.toFixed(2)} s of cooldown`;
  }
  return null;
}

/** Robots keep moving through their wind-up: a grunt sidesteps across the player's view; a heavy plants its feet. */
function checkWindupMoves(): string | null {
  const at = openSpot(16, 5, 5);
  if (!at) return "wind-up scenario: no open ground for the test";
  for (const kind of ["grunt", "heavy"] as EnemyKind[]) {
    const { s, foes } = standoff(at, 15, [kind]);
    const e = foes[0];
    s.player.iframes = 99;
    e.mode = "telegraph";
    e.timer = KINDS[kind].telegraph;
    e.cooldown = 99;
    const x0 = e.pos.x;
    let telegraphT = 0;
    while (e.mode === "telegraph" && telegraphT < 2) {
      s.player.iframes = 99;
      step(s, idleInput(), false);
      telegraphT += TICK;
    }
    const moved = Math.abs(e.pos.x - x0);
    // Half a metre: about a body width, enough to carry it off a crosshair left where it stood.
    if (kind === "heavy" ? moved > 0.05 : moved < 0.5) return `wind-up scenario: a ${kind} moved ${moved.toFixed(2)} m sideways through its ${KINDS[kind].telegraph} s wind-up`;
  }
  return null;
}

/** Aim pull helps an aimed shot standing still, and not hip fire on the move. */
function checkPullWhenAiming(): string | null {
  const at = openSpot(21, 2, 2);
  if (!at) return "pull scenario: no open ground for the test";
  const turned = (ads: boolean, move: boolean) => {
    const { s, foes } = standoff(at, 20, ["grunt"]);
    foes[0].mode = "stunned";
    foes[0].timer = 99;
    const p = s.player;
    p.yaw = 0.12; // a little off the robot
    const inp = idleInput();
    inp.ads = ads;
    inp.fire = !ads;
    inp.moveX = move ? 1 : 0;
    const before = p.yaw;
    for (let i = 0; i < 0.5 / TICK; i++) {
      p.cooldown = 1; // the trigger is held, but no shot needs to land for the test
      step(s, inp, false);
    }
    return Math.abs(before) - Math.abs(p.yaw);
  };
  const aimed = turned(true, false);
  const hip = turned(false, true);
  if (aimed < 0.03 || hip > 0.01) return `pull scenario: aiming down sights still pulled ${aimed.toFixed(3)} rad, hip fire on the move ${hip.toFixed(3)} rad`;
  return null;
}

/**
 * Armour plates: a body hit from a weapon below the plate's tier is cut to
 * `PLATE.mult[plate - rarity]`; weak-point hits, weapons that pierce the plate and the
 * arc pass in full, and the hit event says `blocked` exactly when a plate took part.
 * Raiders wear tier-2 plates, and each POI's vault guard a VAULT.guardPlate one.
 */
function checkPlates(): string | null {
  const at = openSpot(10, 3, 3);
  if (!at) return "plate scenario: no open ground for the test";
  const { s, foes } = standoff(at, 8, ["grunt", "grunt"]);
  const [plated, bare] = foes;
  plated.plate = 2;
  const hit = (e: Enemy, raw: number, crit: boolean, rarity?: Rarity) => {
    e.hp = ENEMIES[e.kind].hp;
    e.shield = ENEMIES[e.kind].shield;
    s.events = [];
    damageEnemy(s, e, raw, crit, bodyCenter(e), "none", "player", rarity);
    const ev = s.events.find((x): x is Extract<GameEvent, { t: "hit" }> => x.t === "hit" && x.id === e.id);
    return { dealt: ENEMIES[e.kind].hp + ENEMIES[e.kind].shield - (e.hp + e.shield), blocked: ev?.blocked };
  };
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
  const raw = 20;
  const cases: [string, ReturnType<typeof hit>, number, boolean][] = [
    ["common body hit on plate 2", hit(plated, raw, false, 0), raw * PLATE.mult[2], true],
    ["rare body hit on plate 2", hit(plated, raw, false, 1), raw * PLATE.mult[1], true],
    ["common body hit on no plate", hit(bare, raw, false, 0), raw, false],
    ["common weak-point hit on plate 2", hit(plated, raw, true, 0), raw, false],
    ["epic body hit on plate 2", hit(plated, raw, false, 2), raw, false],
    ["legend body hit on plate 2", hit(plated, raw, false, 3), raw, false],
    ["damage with no weapon on plate 2", hit(plated, raw, false), raw, false],
  ];
  for (const [what, got, want, blocked] of cases)
    if (!near(got.dealt, want) || got.blocked !== blocked) return `plate scenario: ${what} dealt ${got.dealt} (blocked ${got.blocked}), expected ${want} (blocked ${blocked})`;

  // A real shot carries its weapon's rarity, and the teammate's counts as ALLY.rarity.
  const shoot = (rarity: Rarity) => {
    plated.hp = ENEMIES.grunt.hp;
    plated.shield = ENEMIES.grunt.shield;
    s.events = [];
    const eye = eyePos(s);
    const c = bodyCenter(plated);
    const d = Math.hypot(c.x - eye.x, c.y - eye.y, c.z - eye.z);
    fireRay(s, { kind: "pike", rarity, mag: 1 }, { x: (c.x - eye.x) / d, y: (c.y - eye.y) / d, z: (c.z - eye.z) / d });
    return s.events.find((x): x is Extract<GameEvent, { t: "hit" }> => x.t === "hit" && x.id === plated.id);
  };
  const common = shoot(0);
  const epic = shoot(2);
  if (!common || common.crit || !common.blocked) return `plate scenario: a common rifle's body shot on plate 2 ${common ? `was ${common.crit ? "a crit" : "not blocked"}` : "missed"}`;
  if (!epic || epic.blocked) return `plate scenario: an epic rifle's body shot on plate 2 ${epic ? "was blocked" : "missed"}`;
  const ally = hit(plated, raw, false, ALLY.rarity);
  if (!near(ally.dealt, raw * PLATE.mult[2 - ALLY.rarity]) || !ally.blocked) return `plate scenario: the teammate's body hit on plate 2 dealt ${ally.dealt}`;

  // The arc tactical is not a weapon: a plated grunt takes its damage in full.
  const r = newRun(5);
  r.phase = "play";
  const pad = POIS[PAD];
  const g = terrainHeight(pad.x, pad.z);
  r.player.pos = { x: pad.x, y: g, z: pad.z + 6 };
  r.player.onGround = true;
  r.player.yaw = 0;
  const grunt = r.enemies.find((e) => e.kind === "grunt")!;
  r.enemies = [grunt];
  grunt.pos = { x: pad.x, y: g, z: pad.z - 4 };
  grunt.aware = "engaged";
  grunt.plate = 3;
  const before = grunt.hp + grunt.shield;
  const inp = idleInput();
  inp.tactical = true;
  step(r, inp, false);
  const arc = before - (grunt.hp + grunt.shield);
  if (!near(arc, TACTICAL.dmg)) return `plate scenario: an arc on a plate-3 grunt dealt ${arc}, expected ${TACTICAL.dmg}`;

  // Who wears plates: the raiders, and the grunt nearest each POI's vault bin (the pad's is the titan's).
  const raid = padRun();
  raid.reinforceN = RAIDERS.wave;
  raid.reinforceT = TICK;
  const was = raid.enemies.length;
  step(raid, idleInput(), false);
  const raiders = raid.enemies.slice(was);
  if (raiders.length === 0 || raiders.some((e) => e.plate !== RAIDERS.plate)) return `plate scenario: raiders wear plates ${raiders.map((e) => e.plate).join(",")}, expected ${RAIDERS.plate}`;
  // A garrison wears its node's tier of plate: every plated robot of it at that tier (the vault
  // guard at least `VAULT.guardPlate`), only grunts and heavies, the supply depot's guard alone.
  const run = newRun(5);
  const share: number[] = [0, 0, 0, 0];
  const count: number[] = [0, 0, 0, 0];
  for (const [i, poi] of POIS.entries()) {
    const vault = poi.bins.find((b) => b.vault);
    if (!vault || poi.id === "pad") continue;
    const guards = poi.squads.flatMap((sq) => sq.members).filter((m) => m.kind === "grunt");
    const guard = guards.reduce((a, b) => (Math.hypot(b.x - vault.x, b.z - vault.z) < Math.hypot(a.x - vault.x, a.z - vault.z) ? b : a));
    if (guard.plate !== VAULT.guardPlate) return `plate scenario: ${poi.id}'s vault guard wears plate ${guard.plate ?? 0}, expected ${VAULT.guardPlate}`;
    const tier = TIER[poi.id as NodeId];
    const want = Math.max(tier, VAULT.guardPlate);
    const live = run.enemies.filter((e) => e.poi === i && e.plate > 0);
    if (live.some((e) => e.plate !== (tier || want) || (e.kind !== "grunt" && e.kind !== "heavy"))) return `plate scenario: ${poi.id} (tier ${tier}) spawns plates ${live.map((e) => `${e.kind}${e.plate}`).join(",")}`;
    if (tier === 0 && live.length !== 1) return `plate scenario: the tier-0 ${poi.id} spawns ${live.length} plated robots, expected its vault guard alone`;
    const plain = run.enemies.filter((e) => e.poi === i && (e.kind === "grunt" || e.kind === "heavy"));
    share[tier] += live.length;
    count[tier] += plain.length;
  }
  for (const t of [1, 2, 3]) if (count[t] && share[t] / count[t] < PLATE.garrison[t] * 0.6) return `plate scenario: ${share[t]} of the ${count[t]} grunts and heavies of tier-${t} garrisons wear plates`;
  // Which robots wear one is the seed's and the robot's, never the raid's random numbers: the same raid twice plates alike.
  if (JSON.stringify(newRun(5).enemies.map((e) => e.plate)) !== JSON.stringify(run.enemies.map((e) => e.plate))) return "plate scenario: the same raid plated its robots differently";

  // A piercing hit that takes a plated robot's shield breaks the plate off; a blocked one never does.
  const pl = foes[0];
  pl.plate = pl.wore = 2;
  pl.hp = ENEMIES.grunt.hp;
  pl.shield = 1;
  s.events = [];
  damageEnemy(s, pl, 5, false, bodyCenter(pl), "none", "player", 1);
  if (pl.plate !== 2) return "plate scenario: a blocked hit broke a plate";
  pl.shield = 1;
  s.events = [];
  damageEnemy(s, pl, 5, false, bodyCenter(pl), "none", "player", 2);
  if (pl.plate !== 0 || pl.wore !== 2 || !s.events.some((e) => e.t === "plateBreak")) return `plate scenario: an epic hit through the shield of a plate-2 grunt left plate ${pl.plate}`;

  // Guns from robots: a plated robot or a raider drops one of its plate's rarity by the raid's seed
  // and the robot alone; a plain robot none; about `PLATE.drop` of plated robots.
  const gs = newRun(9);
  let platedN = 0;
  let dropped = 0;
  for (const e of gs.enemies) {
    const g = robotGear(gs, e);
    if (JSON.stringify(g) !== JSON.stringify(robotGear(gs, e))) return "plate scenario: a robot's gun is not the same when asked twice";
    if (e.kind === "titan") {
      if (g?.rarity !== 3) return "plate scenario: the titan does not drop a legendary gun";
      continue;
    }
    if (e.wore === 0 && !e.elite && g) return `plate scenario: an unplated ${e.kind} drops a gun`;
    if (e.wore > 0) {
      platedN++;
      if (g) {
        dropped++;
        if (g.rarity !== e.wore) return `plate scenario: a plate-${e.wore} ${e.kind} drops a rarity-${g.rarity} gun`;
      }
    }
  }
  if (platedN < 20 || dropped / platedN > PLATE.drop * 2.5 || dropped === 0) return `plate scenario: ${dropped} of ${platedN} plated robots drop a gun`;
  return null;
}


/**
 * What holding a node opens (`UNLOCKS`, docs/ringfall/island-v2.md): starts from the depots of the
 * nodes on the player's ground (`startNodes()`), the factory's extra squads, the north shore, the
 * factory's arms; and plain bins hold gear seldom, common or rare only, by their own hash.
 */
function checkUnlocks(): string | null {
  const holding = (ids: NodeId[]): Profile => ({ ...newProfile(2), depots: ["supply", "quarry", "yard"], poiState: Object.fromEntries(POIS.map((o) => [o.id, { state: ids.includes(o.id as NodeId) ? "own" : "foe" }])) as Profile["poiState"] });
  // Every node on the ground opens a start from its depot (docs/ringfall/rooting.md); one cut off from the camp opens none until the ground reaches it.
  if (departDepots(holding(["supply", "quarry"])).join() !== "supply,quarry") return `unlocks: holding the supply depot and the quarry, starts from ${departDepots(holding(["supply", "quarry"])).join()}`;
  if (departDepots(holding(["supply", "quarry", "yard"])).join() !== "supply,quarry") return "unlocks: the yard cut off from the camp opened a start from its depot";
  if (departDepots(holding(["supply", "quarry", "lodge", "yard"])).join() !== "supply,quarry,yard") return "unlocks: the yard joined to the camp by the lodge does not open a start from its depot";
  if (departDepots(holding(["quarry"])).length) return "unlocks: a depot on at a node lost, or cut off from the camp, still opens a start";
  if (takeKit(holding(["supply", "quarry", "yard"]), emptyLoadout(), "yard") !== null || !takeKit(holding(["supply", "quarry"]), emptyLoadout(), "quarry")) return "unlocks: a start from the yard cut off was allowed, or the quarry's on the ground refused";
  if (shopRarity(holding(["supply", "quarry", "yard"])) !== 3) return "unlocks: holding the yard does not put legendary gear on the shelf";
  const nodes = (ids: NodeId[]) => NODES.map((n) => (ids.includes(n.id) ? "own" : "foe")) as State["nodes"];
  for (const [ids, extra] of [[[], 0], [["quarry"], 1], [["quarry", "smelter"], 2], [["supply", "relay", "yard", "wreck"], 0]] as [NodeId[], number][])
    if (factoryMax({ nodes: nodes(ids) }, 2) !== FACTORY.levels[2].max + extra) return `unlocks: holding ${ids.join(",")} the factory keeps ${factoryMax({ nodes: nodes(ids) }, 2)} squads out`;
  if (heldUnlocks(nodes(["wreck"]), "shore").join() !== "wreck" || heldUnlocks(nodes(["relay"]), "scout").join() !== "relay") return "unlocks: the wreck does not watch the shore or the relay the sky";
  if (factoryRarity(nodes([])) !== PLATE.robots || factoryRarity(nodes(["supply", "quarry"])) !== 2 || factoryRarity(nodes(["supply", "yard"])) !== 3) return "unlocks: the factory's robots are not armed as the trader's shelf";
  // Plain bins: gear only now and then, never past rare, the same for the same raid.
  const open = (seed: number) => {
    const r = padRun();
    r.seed = seed;
    const out: string[] = [];
    for (const b of r.bins.filter((x) => !x.vault)) {
      r.loot = [];
      r.player.search = { bin: r.bins.indexOf(b), t: 99 };
      r.player.pos = { x: b.x, y: b.y, z: b.z };
      step(r, idleInput(), false);
      // What the POI's stock puts in this bin for sure is authored, not drawn: it is left out.
      const own = b.outside ? -1 : r.bins.filter((o) => o.poi === b.poi && !o.outside).indexOf(b);
      const sure = POIS[b.poi].stock.filter((k) => k.bin === own).flatMap((k) => [...(k.weapon ? [`weapon${k.weapon[1]}`] : []), ...(k.armor !== undefined ? [`armor${k.armor}`] : [])]);
      for (const l of r.loot) {
        if (l.kind !== "weapon" && l.kind !== "armor") continue;
        const at = sure.indexOf(`${l.kind}${l.rarity}`);
        if (at >= 0) sure.splice(at, 1);
        else out.push(`${b.id}:${l.kind}${l.rarity}`);
      }
    }
    return { out, bins: r.bins.filter((x) => !x.vault).length };
  };
  const a = open(77);
  if (a.out.join() !== open(77).out.join()) return "unlocks: the same raid's bins held different gear";
  if (a.out.some((x) => !/(weapon|armor)[01]$/.test(x))) return `unlocks: plain bins held ${a.out.filter((x) => !/(weapon|armor)[01]$/.test(x)).join(",")}`;
  const guns = a.out.filter((x) => x.includes("weapon")).length;
  if (guns === 0 || guns / a.bins > BIN_GEAR.weapon * 2.5) return `unlocks: ${guns} guns from ${a.bins} plain bins`;
  return null;
}

/**
 * Tools and the routes they opened are gone (v58): a save that held routes opened or tools in its
 * stash loads without them, each tool paid back at its price.
 */
function checkTools(): string | null {
  const p = newProfile(7);
  const old = parseProfile(JSON.parse(JSON.stringify({ ...p, v: 57, routes: ["tunnel", "dam"], stash: [...p.stash, { t: "tool", kind: "cutter" }, { t: "tool", kind: "charge" }] })));
  if (!old || old.v !== SAVE_V || "routes" in old) return `tool scenario: a v57 save with routes open loaded as ${JSON.stringify(old && [old.v, "routes" in old])}`;
  if (old.stash.some((i) => (i as { t: string }).t === "tool") || old.cash !== p.cash + 1600) return `tool scenario: a v57 save's two tools loaded as ${old.stash.length - p.stash.length} more items and ${old.cash - p.cash} credits`;
  return null;
}

/** The raid `s` without the robots out between the POIs (on walks, on the roads, at the outposts, the packs and the parties): its POIs' garrisons only. */
function withoutWalkers(s: State): State {
  s.enemies = s.enemies.filter((e) => e.poi >= 0);
  s.parties = [];
  return s;
}

/**
 * Mod parts: which bin or robot holds one is a hash of the seed, so a bot raid that picks none
 * up plays out as a raid without them; each part changes the number it claims; parts go on by
 * walking over them or by the use key; only a raid got off alive may analyse one.
 */
function checkMods(): string | null {
  /** How many times a raid's own odds of a part the scenario's raids are played at. */
  const RICH = 2.5;
  if (MOD_START.length !== 6 || MOD_KINDS.length < 18) return `mod scenario: ${MOD_START.length} kinds known from the start of ${MOD_KINDS.length}`;
  // The same raid with parts and without: the bot leaves the parts lying, and every random number and id is drawn alike.
  let dropped = 0;
  // Played one after the other: each raid starts with the hunters' fields empty, as a raid of the tables does.
  const play = (seed: number, region: RegionId, noMods: boolean) => {
    const s = newRun(seed, starterKit(), region, { noMods });
    // Parts more often than a raid lays them, so two raids are sure to show one.
    s.modOdds *= RICH;
    const bot = new Bot(SKILLS[2], 7);
    let prev = false;
    while (s.time < 420 && s.phase !== "done") {
      const inp = bot.input(s);
      step(s, inp, prev);
      prev = inp.crouch;
      dropped = Math.max(dropped, s.loot.filter((l) => l.kind === "mod").length);
    }
    return s;
  };
  for (const [seed, region] of [[71, "reservoir"], [233, "harbor"]] as const) {
    const a = play(seed, region, false);
    const b = play(seed, region, true);
    const look = (s: State) => JSON.stringify([s.time, s.rng, s.roamRng, s.crewRng, s.nextId, s.player.pos, s.player.hp, s.player.haul, s.stats, s.enemies.map((e) => [e.id, e.pos, e.hp]), s.loot.filter((l) => l.kind !== "mod")]);
    if (look(a) !== look(b)) return `mod scenario: a ${region} raid (seed ${seed}) with mod parts lying about played out unlike the same raid without them`;
    if (a.player.mods.length) return "mod scenario: the bot put a mod part on";
  }
  if (!dropped) return "mod scenario: no mod part turned up in two bot raids with parts laid thick";
  // Bins hold only known kinds, robots any; more of them the higher the raid's odds; the same for the same seed.
  let low = 0;
  let high = 0;
  const robotKinds = new Set<string>();
  for (let seed = 1; seed <= 40; seed++) {
    const s0 = newRun(seed, starterKit(), "reservoir", { known: ["leech", "hush"] });
    const s5 = newRun(seed, starterKit(), "reservoir", { known: ["leech", "hush"] });
    s5.modOdds *= RICH;
    for (const b of s0.bins) {
      const m = binMod(s0, b);
      if (m) low++;
      if (m && !["leech", "hush"].includes(m)) return `mod scenario: a bin holds ${m}, which the profile does not know`;
      if (b.vault && m) return "mod scenario: a vault holds a mod part";
      if (m !== binMod(newRun(seed, starterKit(), "reservoir", { known: ["leech", "hush"] }), b)) return "mod scenario: a bin's part is not fixed by the seed";
    }
    for (const b of s5.bins) if (binMod(s5, b)) high++;
    for (const e of s5.enemies) {
      const m = robotMod(s5, e);
      if (m) robotKinds.add(m);
    }
  }
  if (!(low > 0) || !(high > low * 1.8)) return `mod scenario: ${low} bins hold a part and ${high} with parts laid thick`;
  if (![...robotKinds].some((k) => !MOD_START.includes(k as ModKind))) return "mod scenario: robots never drop a kind the profile does not know";
  // Robots drop theirs where they fall, under an id of their own.
  {
    const s = newRun(9, starterKit(), "reservoir");
    s.modOdds *= RICH;
    const e = s.enemies.find((o) => robotMod(s, o));
    if (!e) return "mod scenario: no robot of a raid with parts laid thick carries a part";
    kill(s, e, false);
    const l = s.loot.find((o) => o.kind === "mod");
    if (!l || l.mod !== robotMod(s, e) || l.id >= 0) return "mod scenario: a robot carrying a part fell without dropping it";
    const plain = newRun(9, starterKit(), "reservoir", { noMods: true });
    kill(plain, plain.enemies.find((o) => o.id === e.id)!, false);
    if (plain.rng !== s.rng || plain.nextId !== s.nextId) return "mod scenario: a robot's part drew on the raid's numbers";
  }
  // Putting parts on: walking over one with a slot free, the use key swapping the oldest out, never two of a kind, never for the bot.
  {
    const s = padRun();
    s.ally.active = false;
    const p = s.player;
    const lay = (mod: ModKind, id: number) => s.loot.push({ id, kind: "mod", mod, rarity: 2, pos: { ...p.pos }, vel: { x: 0, y: 0, z: 0 }, age: 1 });
    lay("leech", -1);
    ticks(s, 0.1, { ...idleInput(), leaveMods: true });
    if (p.mods.length) return "mod scenario: an input that leaves parts put one on";
    ticks(s, 0.1);
    if (p.mods.join() !== "leech") return `mod scenario: walking over a part with slots free left ${p.mods.join()}`;
    lay("leech", -2);
    ticks(s, 0.1);
    if (p.mods.length !== 1 || !s.loot.some((l) => l.id === -2)) return "mod scenario: a second part of a kind worn went on";
    s.loot = s.loot.filter((l) => l.id !== -2);
    lay("grip", -3);
    lay("medic", -4);
    ticks(s, 0.1);
    if (p.mods.join() !== "leech,grip,medic") return `mod scenario: three parts went on as ${p.mods.join()}`;
    lay("probe", -5);
    ticks(s, 0.1);
    if (p.mods.length !== 3 || !s.loot.some((l) => l.id === -5)) return "mod scenario: a fourth part went on without the use key";
    const t = useTarget(s);
    if (t?.kind !== "mod") return `mod scenario: the use key at a part with every slot worn points at ${t?.kind}`;
    step(s, { ...idleInput(), interact: true }, false);
    if (p.mods.join() !== "grip,medic,probe" || !s.loot.some((l) => l.kind === "mod" && l.mod === "leech")) return `mod scenario: the use key swapped a part in as ${p.mods.join()}`;
  }
  // Each part changes the number it names.
  {
    const bare = { mods: [] as ModKind[] };
    const one = (k: ModKind) => ({ mods: [k] });
    if (searchFor(one("probe"), { top: false, vault: false }) >= searchFor(bare, { top: false, vault: false })) return "mod scenario: the probe does not shorten a search";
    if (healTime(one("medic"), "cell") >= healTime(bare, "cell")) return "mod scenario: the patch does not shorten a heal";
    if (tacticalCooldown(one("capacitor")) >= tacticalCooldown(bare)) return "mod scenario: the capacitor does not shorten the arc's wait";
    if (reviveTime(one("medlink")) >= reviveTime(bare) || helpTime(one("carrier")) >= helpTime(bare)) return "mod scenario: the link or the belt does not shorten a revive";
    // Reloading, regaining health and charging the ult, run in a raid.
    const timed = (mods: ModKind[], what: "reload" | "regen" | "ult" | "walk" | "recoil") => {
      const s = padRun();
      s.ally.active = false;
      const p = s.player;
      p.mods = mods;
      if (what === "reload") {
        p.weapons[0] = { kind: "pike", rarity: 0, mag: 0 };
        step(s, { ...idleInput(), reload: true }, false);
        return p.reload;
      }
      if (what === "regen") {
        p.hp = 10;
        p.sinceHurt = 99;
        ticks(s, 1);
        return p.hp;
      }
      if (what === "ult") {
        p.ult = 0;
        ticks(s, 2);
        return p.ult;
      }
      if (what === "recoil") {
        p.weapons[0] = { kind: "pike", rarity: 0, mag: -1 };
        shoot(s, p.weapons[0]!);
        return p.recoil;
      }
      ticks(s, 1.5, { ...idleInput(), moveX: 1 });
      return Math.hypot(p.vel.x, p.vel.z);
    };
    if (timed(["grip"], "reload") >= timed([], "reload")) return "mod scenario: the grip does not quicken a reload";
    if (timed(["mender"], "regen") <= timed([], "regen")) return "mod scenario: the mender does not quicken health coming back";
    if (timed(["surge"], "ult") <= timed([], "ult")) return "mod scenario: the surge does not quicken the ult's charge";
    if (timed(["stride"], "walk") <= timed([], "walk") + 0.1) return "mod scenario: the frame does not quicken walking";
    if (timed(["stock"], "recoil") >= timed([], "recoil")) return "mod scenario: the stock does not lessen the recoil";
    // Shots on a robot: the leech's shield, the piercer through a plate, the jolt's stagger, the back's damage.
    const at = openSpot(16, 2, 2);
    const far = openSpot(24, 2, 2);
    if (!at || !far) return "mod scenario: no open ground for the shots";
    const shot = (mods: ModKind[], how: "weak" | "plate" | "jolt" | "back" | "ambush-back" | "ambush-front") => {
      const { s, foes } = standoff(at, 12, ["grunt"]);
      const g = foes[0];
      const p = s.player;
      p.mods = mods;
      p.iframes = 99;
      p.shield = 0;
      g.shield = 0;
      g.hp = 1e6;
      if (how === "weak") {
        const a = lookAngles(eyePos(s), weakPoint(g));
        fireRay(s, { kind: "pike", rarity: 0, mag: -1 }, forward(a.yaw, a.pitch));
        return p.shield;
      }
      if (how === "plate") {
        g.plate = 2;
        damageEnemy(s, g, 100, false, bodyCenter(g), "front", "player", 0);
        return 1e6 - g.hp;
      }
      if (how === "jolt") {
        damageEnemy(s, g, 10, false, bodyCenter(g), "front", "player", 0);
        return g.stagger;
      }
      if (how === "ambush-back" || how === "ambush-front") {
        // An unaware robot, its back to the player or facing them.
        g.aware = "idle";
        g.yaw = lookAngles(g.pos, s.player.pos).yaw + (how === "ambush-back" ? Math.PI : 0);
        damageEnemy(s, g, 100, false, bodyCenter(g), "ambush", "player", 0);
        return 1e6 - g.hp;
      }
      damageEnemy(s, g, 100, false, bodyCenter(g), "back", "player", 0);
      return 1e6 - g.hp;
    };
    if (!(shot(["leech"], "weak") >= MODS.leech.value - 1e-9) || shot([], "weak") !== 0) return `mod scenario: a weak-point hit gave ${shot(["leech"], "weak")} shield with the coil and ${shot([], "weak")} without`;
    if (shot(["piercer"], "plate") <= shot([], "plate")) return "mod scenario: the piercer does not get more through a plate";
    if (shot(["jolt"], "jolt") <= shot([], "jolt")) return "mod scenario: the jolt does not build a stagger faster";
    if (shot(["stalker"], "back") <= shot([], "back")) return "mod scenario: the stalker does not add to a hit from behind";
    if (shot(["stalker"], "ambush-back") <= shot([], "ambush-back")) return "mod scenario: the stalker does not add to an ambush from behind";
    if (shot(["stalker"], "ambush-front") !== shot([], "ambush-front")) return "mod scenario: the stalker adds to an ambush from the front";
    // A drone watching the player fills its detection slower with the scrambler worn.
    const watched = (mods: ModKind[]) => {
      const { s, foes } = standoff(at, 14, ["drone"]);
      const d = foes[0];
      s.player.mods = mods;
      s.squads[d.squad].engaged = false;
      d.aware = "idle";
      d.detect = 0;
      ticks(s, 0.2);
      return d.detect;
    };
    if (!(watched([]) > 0) || watched(["scrambler"]) >= watched([])) return `mod scenario: a drone's detection filled ${watched(["scrambler"])} with the scrambler and ${watched([])} without`;
    // Crouched, the player is noticed from less far with the soles worn.
    const crouched = (mods: ModKind[]) => {
      // Further than the soles let it see, nearer than a crouch alone: 0.55 × 45 = 24.75 m; with the soles 19.8 m.
      const { s, foes } = standoff(far, 22, ["grunt"]);
      const g = foes[0];
      s.player.mods = mods;
      s.squads[g.squad].engaged = false;
      g.aware = "idle";
      g.detect = 0;
      ticks(s, 0.3, { ...idleInput(), crouch: true });
      return g.detect;
    };
    if (!(crouched([]) > 0) || crouched(["hush"]) !== 0) return `mod scenario: a crouched player at 22 m filled ${crouched([])} without the soles and ${crouched(["hush"])} with them`;
  }
  // Analysis: only a part worn out of a raid got off alive, only a kind not yet known, and its kind then turns up in bins.
  {
    const p = newProfile(4);
    const out = newRun(p.seed);
    out.player.mods = ["scrambler", "leech"];
    out.outcome = "extracted";
    const settled = settle(p, out);
    if (settled.analysable.join() !== "scrambler,leech") return `mod scenario: a raid got off alive may analyse ${settled.analysable.join()}`;
    if (analyse(settled.profile, settled, "leech")) return "mod scenario: a known kind was analysed again";
    const learnt = analyse(settled.profile, settled, "scrambler");
    if (!learnt?.known.includes("scrambler") || learnt.known.length !== MOD_START.length + 1) return `mod scenario: analysing the scrambler left ${learnt?.known.join()}`;
    if (analyse(settled.profile, settled, "stock")) return "mod scenario: a part not worn was analysed";
    const lost = newRun(p.seed);
    lost.player.mods = ["scrambler"];
    lost.outcome = "dead";
    const dead = settle(p, lost);
    if (dead.analysable.length || analyse(dead.profile, dead, "scrambler")) return "mod scenario: a wiped raid analysed a part";
    if (settle(p, out).profile.known.length !== MOD_START.length) return "mod scenario: settling learned a kind without analysis";
    const next = newRun(learnt.seed, starterKit(), "reservoir", { known: learnt.known });
    if (!next.known.includes("scrambler")) return "mod scenario: an analysed kind is not in the next raid's bins";
  }
  return null;
}

/**
 * The 強度 is gone (v57): a save that kept one, or the best each POI was freed at, loads without
 * them, and the mod kinds it knew load as before (the starting kinds for a save from before v17).
 */
function checkThreat(): string | null {
  const v16 = parseProfile(JSON.parse(JSON.stringify({ ...newProfile(), v: 16, known: undefined })));
  if (!v16 || v16.v !== SAVE_V || v16.known.join() !== MOD_START.join()) return `threat scenario: a v16 save loaded as ${JSON.stringify(v16 && [v16.v, v16.known])}`;
  const v16junk = parseProfile(JSON.parse(JSON.stringify({ ...newProfile(), v: 16, known: ["stock"] })));
  if (!v16junk || v16junk.known.includes("stock")) return "threat scenario: a v16 save kept fields it never had";
  const v56 = parseProfile(JSON.parse(JSON.stringify({ ...newProfile(), v: 56, known: [...MOD_START, "stock"], threat: 4, freedAt: { supply: 3 } })));
  if (!v56 || v56.v !== SAVE_V || "threat" in v56 || "freedAt" in v56 || !v56.known.includes("stock")) return `threat scenario: a v56 save with a 強度 loaded as ${JSON.stringify(v56 && [v56.v, Object.keys(v56).filter((k) => k === "threat" || k === "freedAt"), v56.known])}`;
  const weird = parseProfile(JSON.parse(JSON.stringify({ ...newProfile(), known: ["nope", "stock", "stock"] })));
  if (!weird || weird.known.filter((k) => k === "stock").length !== 1 || weird.known.includes("nope" as ModKind)) return "threat scenario: a save with junk in its known kinds loaded with it";
  return null;
}
/**
 * The front (docs/ringfall/island-v2.md): the six nodes and their seven links form one connected
 * graph from the camp, and each link is walkable from core to core; every core stands on open
 * ground the walkers reach. Only a node next to the player's ground can be captured; a capture
 * fills while the player holds the core's ground with no robot on it, takes the node (its depot
 * on, its garrison gone), and keeps robots off it; the objective's steps follow it step by step.
 * Overnight a captured node is the player's however the raid ended, and each node pays its income.
 */
function checkFront(): string | null {
  // The graph: every node reached from the camp, every link walkable on the ground.
  const camp = { x: CAMP.wake.x, z: CAMP.wake.z };
  const seen = new Set<string>(["camp"]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const [a, b] of FRONT_LINKS)
      for (const [x, y] of [[a, b], [b, a]])
        if (seen.has(x) && !seen.has(y)) {
          seen.add(y);
          grew = true;
        }
  }
  const lost = NODES.filter((n) => !seen.has(n.id));
  if (lost.length) return `front: ${lost.map((n) => n.id).join()} not linked to the camp`;
  if (NODES.length !== POIS.length - 1 || NODES.some((n) => (n.id as string) === "pad") || FRONT_LINKS.length !== 29 || NODES.length !== 21 || NODES.some((n) => TIER[n.id] === undefined)) return "front: the nodes are not the twenty-one freeable POIs on twenty-nine links";
  for (const n of NODES) {
    const c = n.core;
    // The core's own cell is closed to the walkers' grid; the ground round it is the main ground.
    if (Math.abs(groundAt(c.x + 1.4, c.z, PLAYER.radius, c.y + 1) - c.y) > 0.4 || [[3, 0], [-3, 0], [0, 3], [0, -3]].filter(([dx, dz]) => onMainGround(c.x + dx, c.z + dz)).length < 3 || solidAt(c.x + 1.4, c.y + 1, c.z)) return `front: ${n.id}'s core at ${c.x},${c.z} has no open ground beside it`;
    if (!solidAt(c.x, c.y + 2, c.z)) return `front: ${n.id}'s core is not a pillar`;
    if (regionHere(c).id !== n.region) return `front: ${n.id}'s core stands in the other region`;
  }
  for (const [a, b] of FRONT_LINKS) {
    const to = NODES[nodeIndex(b)].core;
    const from = a === "camp" ? camp : NODES[nodeIndex(a)].core;
    const f = fieldTo(to.x + 3, to.z);
    const d = f ? routeLength(f, from.x + (a === "camp" ? 0 : 3), from.z) : Infinity;
    if (!Number.isFinite(d)) return `front: no walk from ${a} to ${b}`;
    if (d > 3.5 * dist2d(from, to) + 150) return `front: the walk from ${a} to ${b} is ${Math.round(d)} m, far round for ${Math.round(dist2d(from, to))} m apart`;
  }
  // The front of a new island: the supply depot only; freeing it opens its neighbours.
  const fresh = newProfile(4);
  const holdsOf = (q: Profile) => islandHolds(q);
  const frontIds = (h: NodeHold[]) => NODES.filter((_, i) => frontNodes(h)[i]).map((n) => n.id).join();
  // An island all the enemy's has the supply depot alone on its front; a new one starts with the four shores (`ROUTE_SHORES`) the player's, and its front is the supply depot and their neighbours.
  const bare = { ...fresh, poiState: blankIsland() };
  if (frontIds(holdsOf(bare)) !== "supply") return `front: a bare island's front is ${frontIds(holdsOf(bare))}`;
  if (frontIds(holdsOf(fresh)) !== "supply,quarry,relay,smelter,terminal,powerplant,assembly,fuel") return `front: a new island's front is ${frontIds(holdsOf(fresh))}`;
  if (fresh.v !== SAVE_V) return `front: a new profile is v${fresh.v}`;
  // A capture in a raid, step by step.
  const SUP = nodeIndex("supply");
  const s = newRun(31);
  s.reinforceT = 1e9;
  s.parties = [];
    const ob = () => {
    const o = objectiveSteps(s);
    return { kind: currentStep(o)?.kind ?? "done", o };
  };
  if (ob().kind !== "go" || ob().o.steps.length !== 4 || ob().o.steps[0].at?.x !== NODES[SUP].core.x) return `front: a raid's first objective is ${JSON.stringify(ob().o)}`;
  // Not on the front: the relay tower's core refuses the use key.
  const RL = nodeIndex("relay");
  const core = NODES[SUP].core;
  const stand = (n: number) => (s.player.pos = { x: NODES[n].core.x + 1.4, y: NODES[n].core.y, z: NODES[n].core.z });
  const press = idleInput();
  press.interact = true;
  s.enemies = s.enemies.filter((e) => dist2d(e.pos, NODES[RL].core) > 60 && dist2d(e.pos, core) > 60);
  stand(RL);
  step(s, press, false);
  if (s.capture || !s.events.some((e) => e.t === "coreShielded")) return "front: a core off the front could be captured";
  stand(SUP);
  ticks(s, 0.2);
  if (ob().kind !== "start") return `front: by the supply depot's core the step is ${ob().kind}`;
  step(s, press, false);
  if (s.capture?.node !== SUP || !s.events.some((e) => e.t === "coreStart") || ob().kind !== "hold") return `front: the use key at the supply depot's core started ${JSON.stringify(s.capture)}, step ${ob().kind}`;
  // The supply depot's garrison makes for the core.
  const garrisonLeft = s.enemies.filter((e) => e.poi === SUPPLY);
  if (garrisonLeft.length && !garrisonLeft.every((e) => e.aware !== "idle")) return "front: the alarm did not send the garrison to the core";
  // A robot on the core's ground stops the meter.
  s.enemies = s.enemies.filter((e) => dist2d(e.pos, core) > 80);
  const g = spawnEnemy(s, "grunt", core.x - 5, core.z, -1, 0);
  g.mode = "stunned";
  g.timer = 99;
  holdSpot(s, 2);
  if (!s.capture || s.capture.t > 0.05 || s.capture.held) return `front: the meter ran with a robot on the core's ground (${s.capture?.t})`;
  s.enemies = s.enemies.filter((e) => e !== g);
  // Held: nothing else may come near meanwhile (the push is kept off for this scenario).
  s.capture.waves = 99;
  s.capture.coming = null;
  s.enemies = [];
  for (let i = 0; i < (FRONT.capture + 1) / TICK && s.nodes[SUP] !== "own"; i++) {
    step(s, idleInput(), false);
    stand(SUP);
  }
  if (s.nodes[SUP] !== "own" || s.stats.captured.join() !== "supply" || !s.depots[depotIndex("supply")] || !s.cleared[SUPPLY] || ob().kind !== "extract") return `front: holding the core left ${JSON.stringify({ node: s.nodes[SUP], captured: s.stats.captured, step: ob().kind })}`;
  if (!frontNodes(s.nodes)[nodeIndex("quarry")] || frontNodes(s.nodes)[SUP]) return "front: taking the supply depot did not move the front";
  // The core lays out its parts: walked over they stay, the use key takes one and the rest are gone.
  ticks(s, 1);
  const laid = s.loot.filter((l) => l.choice === SUP);
  if (laid.length !== MOD.core || new Set(laid.map((l) => l.mod)).size !== MOD.core) return `front: the supply depot's core laid out ${laid.map((l) => l.mod).join()}`;
  s.player.pos = { x: laid[0].pos.x, y: core.y, z: laid[0].pos.z };
  ticks(s, 0.5);
  if (s.player.mods.length) return "front: a core's part went on by walking over it";
  step(s, press, false);
  if (s.player.mods.join() !== laid[0].mod || s.loot.some((l) => l.choice === SUP)) return `front: the use key at a core's part left ${s.player.mods.join()} worn and ${s.loot.filter((l) => l.choice === SUP).length} lying`;
  stand(SUP);
  // No robot walks onto it: one sent at the core stops at the zone's edge.
  const w = spawnEnemy(s, "grunt", core.x, core.z + FRONT.zone + 6, -1, 0);
  w.aware = "alert";
  w.goal = { x: core.x, z: core.z };
  w.searchT = 60;
  ticks(s, 6);
  if (s.enemies.includes(w) && dist2d(w.pos, core) < FRONT.zone - 1) return `front: a robot walked onto a node the player took (${dist2d(w.pos, core).toFixed(1)} m from its core)`;
  s.outcome = "extracted";
  if (ob().kind !== "done") return "front: getting off did not finish the objective";
  // Overnight: the node is the player's whether the raid got off or was wiped; each node pays its income.
  const alive = settle(fresh, s);
  if (alive.gained.join() !== "supply" || alive.front.gained.join() !== "supply" || alive.income !== 0 || alive.profile.cash !== fresh.cash) return `front: overnight after the capture ${JSON.stringify({ gained: alive.gained, front: alive.front, income: alive.income })}`;
  s.outcome = "dead";
  const dead = settle(fresh, s);
  if (dead.gained.join() !== "supply" || dead.profile.poiState.supply.state !== "own" || dead.income !== 0) return `front: a wiped capture left ${dead.profile.poiState.supply.state}`;
  // 拠点の収入 is made by the clock (meta/income.ts, scripts/ringfall-income.ts), not paid at the settle.
  const own = { state: "own" as const };
  const three = { ...bare, poiState: { ...bare.poiState, supply: own, quarry: own, relay: own } };
  if (frontIds(holdsOf(three)) !== "smelter,station,waterworks,lodge,carpark,control".split(",").sort((a, b) => nodeIndex(a) - nodeIndex(b)).join()) return `front: with the reservoir's three nodes the front is ${frontIds(holdsOf(three))}`;
  // An outpost is no node: its guards stand and it takes no core.
  const r = newRun(9, starterKit(), "reservoir", { island: holds(three) });
  for (const o of OUTPOST_SITES) if (nodeIndex(o.id) >= 0 || (ROAMERS.some((sq) => sq.name === o.guard) && !r.squads.some((q) => q.name === o.guard))) return `front: the outpost ${o.id} is a node or stands no guards`;
  // The siege (FRONT.siege): every wave is announced by a beam before its squad steps out of it.
  const sieged = (q: State) => q.squads.filter((x) => x.name.endsWith("からの増援"));
  const hold = (q: State, at: { x: number; y: number; z: number }, seconds: number) => {
    for (let i = 0; i < seconds / TICK && q.capture; i++) {
      step(q, idleInput(), false);
      q.player.pos = { x: at.x + 1.4, y: at.y, z: at.z };
      q.player.hp = 100;
    }
  };
  const ps = newRun(44);
  ps.reinforceT = 1e9;
  ps.player.pos = { x: core.x + 1.4, y: core.y, z: core.z };
  ps.enemies = ps.enemies.filter((e) => dist2d(e.pos, core) > 150);
  useCore(ps, SUP);
  hold(ps, core, 1);
  const warned = ps.capture?.coming;
  if (!warned || warned.wave !== 1 || warned.of !== FRONT.siege.waves[0].length || sieged(ps).length) return `front: the supply depot's siege opened with ${JSON.stringify(warned)} and ${sieged(ps).length} squads out`;
  const out = dist2d(warned, core);
  if (out < FRONT.radius * 2 || out > FRONT.siege.dist[1] + 5) return `front: a wave's beam stood ${out.toFixed(0)} m from the core`;
  hold(ps, core, FRONT.siege.warn + 1);
  const first = sieged(ps);
  if (first.length !== 1 || !first[0].routed || ps.capture?.coming) return `front: the first wave sent ${first.map((q) => q.name).join()}`;
  const firstKinds = ps.enemies.filter((e) => ps.squads[e.squad] === first[0]).map((e) => e.kind).sort().join();
  if (firstKinds !== [...FRONT.siege.waves[0][0].kinds, ...FRONT.siege.extra[ps.strength]].sort().join()) return `front: the supply depot's wave is ${firstKinds}`;
  // The node taken, the wave that came for it leaves with the garrison and is gone.
  ps.capture!.t = FRONT.capture;
  hold(ps, core, 0.1);
  ticks(ps, FRONT.retreat + 1);
  if (ps.nodes[SUP] !== "own" || ps.enemies.some((e) => ps.squads[e.squad] === first[0])) return `front: after the supply depot was taken its wave left ${ps.enemies.filter((e) => ps.squads[e.squad] === first[0]).length} robots`;
  // A deeper node draws its tier's waves, each called as the meter passes its mark, the last in the node's plate.
  const deep = NODES.findIndex((n, i) => TIER[n.id] === 2 && NEIGHBOURS[i].some((k) => TIER[NODES[k].id] === 1));
  const gate = NEIGHBOURS[deep].filter((k) => TIER[NODES[k].id] === 1)[0];
  const island = { ...fresh, poiState: { ...fresh.poiState, supply: { state: "own" as const }, [NODES[gate].id]: { state: "own" as const } } };
  const dp = newRun(45, starterKit(), "reservoir", { island: holds(island) });
  if (!frontNodes(dp.nodes)[deep]) return `front: ${NODES[deep].id} is not on the front past ${NODES[gate].id}`;
  dp.reinforceT = 1e9;
  dp.parties = [];
  const dc = NODES[deep].core;
  dp.enemies = [];
  dp.player.pos = { x: dc.x + 1.4, y: dc.y, z: dc.z };
  dp.ally.pos = { ...dp.player.pos };
  useCore(dp, deep);
  const plan = siegeWaves(dp, deep);
  if (plan.length !== 3 || !plan[2].guard) return `front: a tier 2 node's siege is ${JSON.stringify(plan)}`;
  for (let k = 0; k < plan.length; k++) {
    // Up to the wave's mark, with nothing on the core's ground; the wave before has come down.
    for (let i = 0; i < 60 / TICK && dp.capture && !dp.capture.coming; i++) {
      dp.enemies = [];
      hold(dp, dc, TICK);
    }
    const w = dp.capture?.coming;
    if (!w || w.wave !== k + 1 || dp.capture!.t + 1e-6 < plan[k].at * FRONT.capture) return `front: wave ${k + 1} of ${NODES[deep].id} was called as ${JSON.stringify(w)} at ${dp.capture?.t.toFixed(1)} s`;
    if (k < plan.length - 1) {
      const before = sieged(dp).length;
      dp.capture!.t = Math.min(dp.capture!.t, plan[k + 1].at * FRONT.capture - 1);
      for (let i = 0; i < (FRONT.siege.warn + 1) / TICK && dp.capture?.coming; i++) {
        dp.capture.t = Math.min(dp.capture.t, plan[k + 1].at * FRONT.capture - 1);
        hold(dp, dc, TICK);
      }
      if (sieged(dp).length !== before + 1) return `front: wave ${k + 1} of ${NODES[deep].id} did not come down`;
    }
  }
  // The capture fills while the last wave is still announced: the wave is called off.
  const squadsBefore = dp.squads.length;
  dp.enemies = [];
  dp.capture!.t = FRONT.capture;
  hold(dp, dc, 0.1);
  ticks(dp, FRONT.siege.warn + 1);
  if (dp.nodes[deep] !== "own" || dp.squads.length !== squadsBefore) return `front: a capture that filled under an announced wave left ${dp.nodes[deep]} and ${dp.squads.length - squadsBefore} more squads`;
  // The guard wave wears the node's plate: called again in a fresh raid and let down.
  const gp = newRun(46, starterKit(), "reservoir", { island: holds(island) });
  gp.reinforceT = 1e9;
  gp.parties = [];
  gp.enemies = [];
  gp.player.pos = { x: dc.x + 1.4, y: dc.y, z: dc.z };
  gp.ally.pos = { ...gp.player.pos };
  useCore(gp, deep);
  gp.capture!.waves = plan.length - 1;
  gp.capture!.t = plan[plan.length - 1].at * FRONT.capture;
  for (let i = 0; i < (FRONT.siege.warn + 2) / TICK && !sieged(gp).length; i++) {
    gp.capture!.t = plan[plan.length - 1].at * FRONT.capture;
    hold(gp, dc, TICK);
  }
  const guard = gp.enemies.filter((e) => gp.squads[e.squad]?.name.endsWith("からの増援"));
  if (!guard.length || !guard.filter((e) => e.kind === "grunt" || e.kind === "heavy").every((e) => e.plate === 2)) return `front: the guard wave of ${NODES[deep].id} wears ${guard.map((e) => `${e.kind}:${e.plate}`).join()}`;
  return null;
}

/**
 * The push and pull (docs/ringfall/island-v2.md, 押し合い): the nodes built on the open ground are
 * walked to from the camp; a node the player takes in the battle draws the enemy's counter-attack,
 * landed and bound for it, which takes it back when nobody holds it. Nodes stay as the battle ended.
 */
/**
 * 根づく (docs/ringfall/rooting.md): with a real profile's island the front grows only from nodes
 * rooted and joined to the camp; a node taken roots after its tier's hours by the clock, opens no
 * start from its depot until then, and one taken in a raid grows no front in that raid.
 */
/** A level started and stood at once, as the camp finds it once its time is up (meta/building.ts). */
const done = (q: Profile | null): Profile | null => q && finishBuild(q, Infinity);

/** 時間のかかるレベル上げ (docs/ringfall/build-time.md): paid at the start, standing once its time is up, one at a time. */
function checkBuilding(): string | null {
  const T = 1_000_000;
  const give = (q: Profile, list: [ValuableKind, number][]): Profile => ({ ...q, res: addRes(q.res, list.flatMap(([k, n]) => Array.from({ length: n }, () => k))) });
  const rich = (lv = 0): Profile => give({ ...bareProfile(), cash: 1e6, hideout: { ...emptyHideout(), storage: lv } }, HIDEOUT.storage.levels.flatMap((l) => l.items));
  const p = rich();
  const started = build(p, "storage", T);
  if (!started || started.hideout.storage !== 0 || started.building?.what !== "storage" || started.building.level !== 1) return `building: starting the storage left ${JSON.stringify(started && { hideout: started.hideout, building: started.building })}`;
  const first = HIDEOUT.storage.levels[0];
  if (started.cash !== p.cash - first.cash) return "building: a build was not paid at its start";
  // Its effect waits for the level: the stash's room is the level before until it stands.
  if (stashCap(started.hideout) !== stashCap(p.hideout)) return "building: the stash grew before its level stood";
  // One at a time: nothing else starts, the factory included, and the same module not twice.
  if (build(started, "storage", T) || build(started, "pouch", T) || buildFactory(started, T) || buildBuying(started, "pouch", T) || canBuild(started, "pouch")) return "building: a second build started while one was building";
  // What comes next is read past the level building: the storage's second level.
  if (JSON.stringify(shortfall(started, "storage")?.items.map(([k, , n]) => [k, n])) !== JSON.stringify(HIDEOUT.storage.levels[1].items.filter(([k, n]) => started.res[k] < n))) return "building: the next level's needs were not read past the one building";
  const span = BUILD.hideout[0] * 60_000;
  if (finishBuild(started, T + span - 1) !== started) return "building: a build stood before its time";
  const stood = finishBuild(started, T + span);
  if (stood.hideout.storage !== 1 || stood.building !== null || stashCap(stood.hideout) !== stashCap({ ...p.hideout, storage: 1 })) return `building: a build at its time stood as ${JSON.stringify(stood.hideout)}`;
  // The factory too, and the longest build of each is under a day (the campaign's raid a day finds it stood).
  const fac = buildFactory(give({ ...bareProfile(), cash: 1e6 }, FACTORY.levels[1].cost!.items), T);
  if (!fac || fac.factory !== 0 || fac.building?.what !== "factory" || finishBuild(fac, T + BUILD.factory[0] * 60_000).factory !== 1) return "building: the factory's level did not build in its time";
  if (Math.max(...BUILD.hideout, ...BUILD.factory) > 24 * 60) return "building: a build takes more than a day";
  if (BUILD.hideout.length < Math.max(...MODULES.map(maxLevel)) || BUILD.factory.length < FACTORY_TOP) return "building: a level has no time";
  // A settle stands a build whose time is up before the raid's things come home.
  const home = settle(started, newRun(started.seed), undefined, T + span).profile;
  if (home.hideout.storage !== 1 || home.building) return "building: a settle did not stand a build whose time was up";
  // Saves: a build is kept; v64 builds none; a broken one is none.
  const back = parseProfile(JSON.parse(JSON.stringify(started)));
  if (!back || JSON.stringify(back.building) !== JSON.stringify(started.building)) return `building: a save lost its build (${JSON.stringify(back?.building)})`;
  const old = parseProfile(JSON.parse(JSON.stringify({ ...started, v: 64 })));
  if (!old || old.building !== null) return "building: a v64 save took a build";
  const bad = parseProfile(JSON.parse(JSON.stringify({ ...started, building: { what: "storage", level: 99, at: T, done: T + 1 } })));
  if (!bad || bad.building !== null) return "building: a save's build past the top level was kept";
  // The hours away: a factory level that stood while the player was away defends from when it stood, whether the camp has looked since or not.
  const H = 3_600_000;
  const A0 = Date.UTC(2026, 10, 1);
  const away: Profile = { ...newProfile(5), factory: 2, attackedAt: A0, building: { what: "factory", level: 3, at: A0, done: A0 + 20 * H } };
  const asked = (q: Profile) => {
    const out: [number, number][] = [];
    const g = awayAttackSteps(q, 2, A0 + 40 * H);
    for (let n = g.next(); !n.done; n = g.next({ captured: false, stars: 0 })) out.push([n.value.at, n.value.fight.factory]);
    return out;
  };
  const pending = asked(away);
  const looked = asked(finishBuild(away, A0 + 40 * H));
  if (!pending.some(([at]) => at < A0 + 20 * H) || !pending.some(([at]) => at >= A0 + 20 * H)) return "building: no away attack fell either side of the factory's level standing";
  if (pending.some(([at, f]) => f !== (at >= A0 + 20 * H ? 3 : 2))) return `building: away attacks fought at the wrong factory level (${JSON.stringify(pending)})`;
  if (JSON.stringify(looked) !== JSON.stringify(pending)) return "building: away attacks fought differently once the camp had stood the level";
  // Another build after it (the factory's next level started, or a module's level standing) keeps when the factory's level stood.
  const rose = finishBuild(away, A0 + 40 * H);
  const next: Profile = { ...rose, building: { what: "factory", level: 4, at: A0 + 40 * H, done: A0 + 400 * H } };
  const moduleStood = finishBuild({ ...rose, building: { what: "storage", level: 1, at: A0 + 30 * H, done: A0 + 35 * H } }, A0 + 40 * H);
  if (JSON.stringify(asked(next)) !== JSON.stringify(pending)) return `building: starting the factory's next level changed the fights before the last rose (${JSON.stringify(asked(next))})`;
  if (JSON.stringify(asked(moduleStood)) !== JSON.stringify(pending)) return "building: a module standing lost when the factory's level rose";
  const saved = parseProfile(JSON.parse(JSON.stringify(next)));
  if (factoryAt(back, T) !== back.factory || !saved || JSON.stringify(asked(saved)) !== JSON.stringify(pending)) return "building: a save lost when the factory's levels rose";
  return null;
}

function checkRooting(): string | null {
  const ids = (h: NodeHold[], r?: readonly number[] | null) => NODES.filter((_, i) => frontNodes(h, r)[i]).map((n) => n.id).join();
  const none = NODES.map(() => 0);
  const fresh = newProfile(4);
  // A new island's shores are held but cut off from the camp: they grow no front, and the supply depot stands alone on it.
  if (ids(islandHolds(fresh), none) !== "supply") return `rooting: a new island's front is ${ids(islandHolds(fresh), none)}`;
  // The supply depot held joins the observatory and the waterworks to the camp: their neighbours open, the city's past the robot works do not.
  const sup: Profile = { ...fresh, poiState: { ...fresh.poiState, supply: { state: "own" } } };
  if (ids(islandHolds(sup), none) !== "quarry,relay,fuel") return `rooting: with the supply depot held the front is ${ids(islandHolds(sup), none)}`;
  // The supply depot still taking root: nothing past it.
  if (ids(islandHolds(sup), NODES.map((n) => (n.id === "supply" ? 1 : 0))) !== "") return "rooting: a node taking root grew the front";
  // In a raid: a node taken grows no front until the raid is over; with no `rooting` it does, as the gate's raids play.
  const T = Date.UTC(2026, 11, 1);
  const p0: Profile = { ...bareProfile(4), poiState: { ...blankIsland(), supply: { state: "own" } } };
  const s = newRun(31, starterKit(), "reservoir", { island: holds(p0), rooting: {} });
  const QU = nodeIndex("quarry");
  const LO = nodeIndex("lodge");
  if (!s.rooting || !frontNodes(s.nodes, s.rooting)[QU]) return "rooting: a rooted supply depot did not put the quarry on the front";
  takeNode(s, QU);
  if (frontNodes(s.nodes, s.rooting)[LO] || capturable(s, LO)) return "rooting: the quarry taken this raid put the lodge on the front";
  // Nor do the factory's squads go on from it: two at the quarry, one holds it and the other stays.
  const sb = newRun(31, starterKit(), "reservoir", { island: holds(p0), rooting: {}, battle: { factory: 0 } });
  takeNode(sb, QU);
  sb.reinforceT = 1e9;
  sb.player.pos = { x: 20, y: terrainHeight(20, 600), z: 600 };
  sb.ally.pos = { ...sb.player.pos };
  departNow(sb);
  const made = sb.battle!.squads.find((q) => q.side === 0);
  if (!made) return "rooting: the factory sent no squad";
  sb.battle!.squads = sb.battle!.squads.filter((q) => q.side !== 0);
  sb.friends = [];
  for (const id of [9001, 9002]) sb.battle!.squads.push({ ...made, id, squad: -1, from: QU, to: QU, d: 0, task: "hold", via: [], x: NODES[QU].core.x, z: NODES[QU].core.z });
  sb.battle!.made = [1e9, 1e9, 1e9];
  for (let k = 0; k < 1 / TICK; k++) step(sb, idleInput(), false);
  if (sb.battle!.squads.some((q) => q.id > 9000 && q.to !== QU)) return "rooting: the factory's squads went on from the quarry taken this raid";
  const gate = newRun(31, starterKit(), "reservoir", { island: holds(p0) });
  takeNode(gate, QU);
  if (gate.rooting || !frontNodes(gate.nodes, gate.rooting)[LO]) return "rooting: a raid with no rooting did not play as before";
  // The settle starts its clock; it roots after its tier's hours.
  s.outcome = "extracted";
  const done = settle(p0, s, undefined, T).profile;
  const hour = 3_600_000;
  if (done.roots.quarry !== T || rootLeft(done, "quarry", T + hour / 2) !== hour / 2 || rootLeft(done, "quarry", T + ROOT.hours[TIER.quarry] * hour) !== 0) return `rooting: the quarry's roots after the settle are ${JSON.stringify(done.roots)}`;
  if (ids(islandHolds(done), rootsLeft(done, T + hour / 2)).includes("lodge") || !ids(islandHolds(done), rootsLeft(done, T + 2 * hour)).includes("lodge")) return "rooting: the lodge's place on the front did not wait for the quarry's roots";
  if (rootingLeft(done, T + hour / 2).quarry !== hour / 2) return "rooting: a raid's start does not carry the time left";
  // A start from a depot waits for its node's roots; a forward base (`depart`) opens one while it takes root, once next to the ground.
  if (departDepots({ ...done, depots: ["supply", "quarry"] }, T + hour / 2).includes("quarry") || !departDepots({ ...done, depots: ["supply", "quarry"] }, T + 2 * hour).includes("quarry")) return "rooting: a depot opened a start before its node took root";
  const ctl: Profile = { ...done, poiState: { ...done.poiState, control: { state: "own" } }, depots: ["supply", "control"], roots: { ...done.roots, control: T + 1.5 * hour } };
  if (rootLeft(ctl, "control", T + 2 * hour) === 0) return "rooting: the control centre had taken root";
  if (departDepots(ctl, T + hour / 2).includes("control") || !departDepots(ctl, T + 2 * hour).includes("control")) return "rooting: the control centre, a forward base, did not open a start once the quarry next to it took root";
  const asm: Profile = { ...ctl, poiState: { ...ctl.poiState, assembly: { state: "own" } }, depots: ["supply", "control", "assembly"], roots: { ...ctl.roots, assembly: T + 1.5 * hour } };
  if (departDepots(asm, T + 2 * hour).includes("assembly")) return "rooting: the assembly building, no forward base, opened a start while it took root";
  if (!departDepots(asm, T + 10 * hour).includes("assembly")) return "rooting: the assembly building rooted and joined to the camp opened no start";
  // Saved and loaded, the times stay; a node lost drops its time; an older save's nodes are rooted.
  const back = parseProfile(JSON.parse(JSON.stringify(done)));
  if (back?.roots.quarry !== T) return "rooting: a save lost its roots";
  if (Object.keys(settleRoots(done.roots, done.poiState, { ...done.poiState, quarry: { state: "foe" } }, T)).length) return "rooting: a node lost kept its roots";
  // Lost and taken back in one raid: its time starts again at the settle.
  const p1: Profile = { ...p0, poiState: { ...p0.poiState, quarry: { state: "own" } }, roots: { quarry: T } };
  const again = NODES.map((n) => (n.id === "quarry" ? Infinity : 0));
  if (settleRoots({}, p1.poiState, p1.poiState, T + hour, again).quarry !== T + hour) return "rooting: a node lost and taken back in one raid kept its old roots";
  // A node taking root since before the raid roots during it, with the raid's clock: the front opens past it.
  const r1 = newRun(31, starterKit(), "reservoir", { island: holds(p1), rooting: rootingLeft(p1, T + hour - 2000) });
  if (frontNodes(r1.nodes, r1.rooting)[LO]) return "rooting: the quarry two seconds from its roots put the lodge on the front at once";
  r1.reinforceT = 1e9;
  for (let k = 0; k < 3 / TICK; k++) step(r1, idleInput(), false);
  if (!frontNodes(r1.nodes, r1.rooting)[LO]) return "rooting: the quarry's roots did not come during the raid";
  const old = parseProfile({ ...JSON.parse(JSON.stringify(done)), v: 63 });
  if (!old || Object.keys(old.roots).length) return "rooting: a v63 save loaded with nodes taking root";
  return null;
}

/** The profile's version (`Profile.v`): what a new profile is, and what every older save loads as. Raised here with each migration. */
const SAVE_V = 65;

/** A new profile on an island all the enemy's: a new island starts with the four shores (`ROUTE_SHORES`) the player's, which the scenarios about one node's taking leave out. */
const bareProfile = (seed?: number): Profile => ({ ...newProfile(seed), poiState: blankIsland() });

function checkPushPull(): string | null {
  const NEW: NodeId[] = ["station", "waterworks", "lodge", "cannery", "coldstore"];
  // Every new node's ground, from the camp's gate on foot.
  const camp = { x: CAMP.wake.x, z: CAMP.wake.z };
  for (const id of NEW) {
    const n = NODES[nodeIndex(id)];
    if (!n || TIER[id] < 1 || TIER[id] > 2) return `push-pull: ${id} is no node of tier 1 or 2`;
    const f = fieldTo(n.core.x + 3, n.core.z);
    if (!f || !Number.isFinite(routeLength(f, camp.x, camp.z))) return `push-pull: no walk from the camp to ${id}`;
    const p = POIS[poiIndex(id)];
    if (p.squads.length !== 2 || !p.bins.some((b) => b.vault) || depotIndex(id) < 0) return `push-pull: ${id} has ${p.squads.length} squads, a vault ${p.bins.some((b) => b.vault)}, a depot ${depotIndex(id) >= 0}`;
  }
  // The graph has a loop in each region: two ways from the supply depot to the quarry, and from the yard to the wreck.
  const ways = (a: NodeId, b: NodeId) => FRONT_LINKS.filter(([x, y]) => x === a || y === a).map(([x, y]) => (x === a ? y : x)).filter((k) => k !== b && FRONT_LINKS.some(([x, y]) => (x === k && y === b) || (y === k && x === b))).length;
  if (ways("supply", "quarry") < 1 || ways("yard", "wreck") < 1 || ways("smelter", "wreck") < 1) return "push-pull: the front has no loops";
  // A capture in the battle draws a counter-attack, landed and bound for the node.
  const p = bareProfile(8);
  const SUP = nodeIndex("supply");
  const r = newRun(21, starterKit(), "reservoir", { island: holds(p), battle: { factory: 0 } });
  r.reinforceT = 1e9;
  r.parties = [];
    r.enemies = r.enemies.filter((e) => dist2d(e.pos, NODES[SUP].core) > 150);
  r.player.pos = { x: NODES[SUP].core.x + 1.4, y: NODES[SUP].core.y, z: NODES[SUP].core.z };
  useCore(r, SUP);
  r.capture!.waves = 99;
  r.capture!.coming = null;
  r.capture!.t = FRONT.capture;
  ticks(r, 0.1);
  if (r.nodes[SUP] !== "own") return "push-pull: the supply depot was not taken";
  if (!r.battle!.counters.some((c) => c.node === SUP)) return "push-pull: taking the supply depot set no counter-attack";
  // The player walks off far away (to the camp's beach), so the counter-attack comes in numbers.
  r.player.pos = { x: 20, y: terrainHeight(20, 600), z: 600 };
  r.ally.pos = { ...r.player.pos };
  let landed = false;
  for (let k = 0; k < (COUNTER.delay + 4) / TICK && !landed; k++) {
    step(r, idleInput(), false);
    landed = r.events.some((e) => e.t === "counter" && e.node === SUP);
  }
  const q = r.battle!.squads.find((x) => x.counter);
  if (!landed || !q || (q.via.length ? q.via[q.via.length - 1] : q.to) !== SUP) return `push-pull: no counter-attack landed for the supply depot (${JSON.stringify(q && { to: q.to, via: q.via })})`;
  // Left bare, the node falls back; `finishBattle()` carries it on after the player leaves. Only
  // the counter-attack is out, and nothing more is made, so it alone decides the node.
  r.battle!.squads = r.battle!.squads.filter((x) => x.counter);
  r.battle!.made = [-1e9, -1e9, -1e9];
  r.battle!.end = r.battle!.now + CONQUEST.time;
  r.outcome = "extracted";
  r.phase = "done";
  finishBattle(r);
  const back = r.battle!.taken.find((t) => t.node === "supply" && t.side === 1);
  if (!back || r.nodes[SUP] === "own") return "push-pull: the counter-attack on a bare supply depot did not take it back";
  const day = raidDay(r);
  if (!day.battle?.turns || day.battle.turns.after < 1 || day.battle.left?.join() !== "supply" || day.battle.held.includes("supply")) return `push-pull: the battle day reads ${JSON.stringify(day.battle)}`;
  // Own cores are not use targets: the use key at a node of the player's does nothing (fortify removed).
  const fprof = { ...p, poiState: { ...p.poiState, supply: { state: "own" as const } } };
  const fr = newRun(31, starterKit(), "reservoir", { island: holds(fprof), battle: { factory: 0 } });
  fr.reinforceT = 1e9;
  fr.parties = [];
  fr.enemies = [];
  const fc = NODES[SUP].core;
  fr.player.pos = { x: fc.x + 1.4, y: fc.y, z: fc.z };
  fr.ally.pos = { ...fr.player.pos };
  const use = idleInput();
  use.interact = true;
  step(fr, use, false);
  if (fr.capture || fr.events.some((e) => e.t === "coreStart" || e.t === "coreTaken")) return `push-pull: the use key at an own node's core did something (${JSON.stringify({ capture: fr.capture, events: fr.events.map((e) => e.t) })})`;
  // Momentum: the first node of a raid is as ever; each after it cuts the enemy's clocks and pays when the raid gets off.
  const mr = newRun(33, starterKit(), "reservoir", { island: holds(p), battle: { factory: 0 } });
  mr.reinforceT = 100;
  takeNode(mr, SUP);
  if (momentum(mr) !== 0 || mr.reinforceT !== 100 || mr.events.some((e) => e.t === "momentum")) return `push-pull: a raid's first node left momentum ${momentum(mr)} and the reinforcements ${mr.reinforceT} s off`;
  takeNode(mr, nodeIndex("quarry"));
  if (momentum(mr) !== 1 || Math.abs(mr.reinforceT - 100 * MOMENTUM.clock) > 1e-6 || !mr.events.some((e) => e.t === "momentum" && e.level === 1)) return `push-pull: a second node left momentum ${momentum(mr)}, the reinforcements ${mr.reinforceT} s off`;
  mr.phase = "done";
  mr.outcome = "extracted";
  const paid = settle(p, mr);
  mr.outcome = "dead";
  const unpaid = settle(p, mr);
  if (paid.spoils !== MOMENTUM.spoils[0] || unpaid.spoils !== undefined || paid.profile.cash - unpaid.profile.cash < MOMENTUM.spoils[0]) return `push-pull: two nodes paid ${paid.spoils} alive and ${unpaid.spoils} wiped out`;
  // 島の解放 is gone: killing the titan never resets the island or raises 強度.
  {
    const free = (ids: readonly NodeId[]) => ({ ...blankIsland(), ...Object.fromEntries(ids.map((id) => [id, { state: "own" as const }])) });
    const held = NODES.map((n) => n.id).slice(0, 16);
    const endP: Profile = { ...p, day: 23, factory: 3, poiState: free(held) };
    const PAD = POIS.findIndex((o) => o.boss);
    // No battle: ticks stay light; pad clear is enough to mark RaidDay.titan.
    const nr = newRun(35, starterKit(), "reservoir", { island: holds(endP) });
    const nt = nr.enemies.find((e) => e.kind === "titan");
    if (!nt) return "titan: no titan stands on the pad";
    // Wipe the pad's garrison (titan + drones) so stepPoi can clear it.
    for (const e of [...nr.enemies.filter((o) => o.poi === PAD)]) damageEnemy(nr, e, 1e6, false, e.pos);
    ticks(nr, 0.5);
    // Events clear each tick; the pad clear is kept on State / stats.
    if (!nr.cleared[PAD] || !nr.stats.cleared.includes(PAD)) return "titan: the titan's fall did not clear the pad";
    nr.phase = "done";
    nr.outcome = "extracted";
    const after = settle(endP, nr);
    if ((after as { liberated?: unknown }).liberated) return "titan: settle still reports liberation";
    if (after.profile.factory !== 3 || playerNodes(after.profile).length === 0) return `titan: settle reset the island (factory ${after.profile.factory}, nodes ${playerNodes(after.profile).length})`;
    // A v42 save with cycle fields loads as v47 without them; island standings stay.
    const legacy = parseProfile(JSON.parse(JSON.stringify({ ...after.profile, v: 42, cycle: 3, cycleDay: 10, liberations: [20, 18] })));
    if (!legacy || legacy.v !== SAVE_V || "cycle" in legacy || "cycleDay" in legacy || "liberations" in legacy) return `titan: v42 liberation fields loaded as ${JSON.stringify(legacy && { v: legacy.v })}`;
  }
  const prof = { ...p, poiState: { ...p.poiState, quarry: { state: "own" as const } } };
  const quiet: RaidDay = { alive: true, cleared: [], captured: [], visited: [], titan: false, battle: { held: ["quarry"], start: ["quarry"], left: ["quarry"] } };
  const x = applyRaid(prof, quiet);
  const y = applyRaid(prof, quiet);
  if (JSON.stringify(x) !== JSON.stringify(y)) return "push-pull: the same day advanced twice came out differently";
  return null;
}


/**
 * The day's battle (sim/battle.ts): the player's own robots take a node whose garrison is gone
 * and never hit the player; the rogues' fight but take nothing; a squad goes into the world near
 * the player and back to numbers away from them with every member's health as it was; the enemy
 * makes squads; whoever holds each node as the battle ends holds it overnight; a raid without
 * one has none; and the same battle plays the same twice.
 */
function checkBattle(): string | null {
  if (newRun(5).battle) return "battle: a raid of the sim gate's tables has a battle";
  const p = bareProfile(8);
  const SUP = nodeIndex("supply");
  const isl = { ...holds(p), supply: "own" as const };
  const mk = (seed = 21, factory = 0) => {
    const r = newRun(seed, starterKit(), "reservoir", { island: isl, battle: { factory } });
    r.reinforceT = 1e9;
    r.parties = [];
        return r;
  };
  // The battle's clock runs with the raid's.
  const s = mk();
  ticks(s, 10);
  if (Math.round(s.battle!.now) !== 10) return `battle: after 10 s the battle's clock reads ${s.battle!.now}`;
  // Far from the player, the player's squad at a node whose garrison is gone takes it; one at a node with its garrison does not.
  const far = NODES.map((n, i) => ({ i, d: dist2d(n.core, s.player.pos) })).filter(({ i }) => s.nodes[i] !== "own" && NODES[i].region === "reservoir").sort((x, y) => y.d - x.d)[0].i;
  const sendSquad = (r: State, side: 0 | 1 | 2, to: number, units: { kind: EnemyKind; hp: number; shield: number }[], from = to, task: "attack" | "hold" = "attack") => {
    const at = nodePoint(to);
    const q = { id: r.battle!.nextId++, side, units, from, to, d: 1e9, task, squad: -1, x: at.x, z: at.z, via: [] as number[], ashore: 0 };
    r.battle!.squads.push(q);
    return q;
  };
  const grunt = () => ({ kind: "grunt" as EnemyKind, hp: KINDS.grunt.hp, shield: KINDS.grunt.shield });
  const free = mk();
  free.enemies = free.enemies.filter((e) => !garrisonOf(free, far, e.squad));
  sendSquad(free, 0, far, [grunt(), grunt()]);
  ticks(free, CONQUEST.capture + 3);
  if (free.nodes[far] !== "own" || !free.battle!.taken.some((t) => t.node === NODES[far].id && t.side === 0)) return `battle: the player's squad at ${NODES[far].id} with its garrison gone left it ${free.nodes[far]}`;
  const held = mk();
  if (!held.enemies.some((e) => garrisonOf(held, far, e.squad))) return `battle: ${NODES[far].id} stands no garrison`;
  sendSquad(held, 0, far, [{ kind: "grunt", hp: 1, shield: 0 }]);
  ticks(held, CONQUEST.capture + 3);
  if (held.nodes[far] === "own") return `battle: a squad took ${NODES[far].id} with its garrison standing`;
  // A rogue squad at a node whose garrison is gone fights there but takes nothing.
  const rog = mk();
  rog.enemies = rog.enemies.filter((e) => !garrisonOf(rog, far, e.squad));
  sendSquad(rog, 2, far, [grunt(), grunt()]);
  ticks(rog, CONQUEST.capture + 3);
  if (rog.nodes[far] !== "foe" || rog.battle!.taken.some((t) => t.side === 2)) return `battle: a rogue squad took ${NODES[far].id}`;
  // Nor does the player's squad take a node while a rogue squad stands there with it.
  const shared = mk();
  shared.enemies = shared.enemies.filter((e) => !garrisonOf(shared, far, e.squad));
  const tough = () => ({ kind: "heavy" as EnemyKind, hp: 1e6, shield: 0 });
  sendSquad(shared, 0, far, [tough()]);
  sendSquad(shared, 2, far, [tough()]);
  ticks(shared, CONQUEST.capture + 3);
  if (shared.nodes[far] === "own") return `battle: the player's squad took ${NODES[far].id} with a rogue squad standing there`;
  // Plates far from the player: a squad whose guns the plates turn still wears the garrison down to nothing.
  const plated = mk();
  plated.battle!.rarity = 0;
  for (const e of plated.enemies) if (garrisonOf(plated, far, e.squad)) e.plate = 3;
  sendSquad(plated, 0, far, [tough(), tough(), tough()]);
  ticks(plated, 900);
  if (plated.enemies.some((e) => garrisonOf(plated, far, e.squad))) return `battle: under-tier squads far from the player never brought down ${NODES[far].id}'s plated garrison`;
  // And the rogues' fire is the rogues' rarity, whatever the trader sells the player.
  const rogueHit = (rarity: Rarity) => {
    const r = mk();
    r.battle!.rarity = rarity;
    for (const e of r.enemies) if (garrisonOf(r, far, e.squad)) e.plate = 3;
    sendSquad(r, 2, far, [tough()]);
    ticks(r, 3);
    return r.enemies.filter((e) => garrisonOf(r, far, e.squad)).reduce((n, e) => n + e.hp + e.shield, 0);
  };
  if (rogueHit(0) !== rogueHit(3)) return "battle: a rogue squad's fire on plates went with the player's trader";
  // In the world and back: every member's health as it was.
  const lod = mk();
  lod.ally.active = false;
  const start = { ...lod.player.pos };
  const units = [{ kind: "grunt" as EnemyKind, hp: 77, shield: 12 }, { kind: "heavy" as EnemyKind, hp: 150, shield: 0 }];
  const q = sendSquad(lod, 0, far, units.map((u) => ({ ...u })), far, "hold");
  lod.enemies = lod.enemies.filter((e) => dist2d(e.pos, NODES[far].core) > 200);
  lod.player.pos = { x: q.x + 30, y: groundAt(q.x + 30, q.z, PLAYER.radius, 99), z: q.z };
  ticks(lod, 2);
  const inWorld = lod.friends.filter((e) => e.battle === q.id);
  if (q.squad < 0 || inWorld.length !== 2 || inWorld.some((e, k) => e.kind !== units[k].kind || e.hp !== units[k].hp || e.shield !== units[k].shield || !e.friend)) return `battle: the player's squad near the player is ${JSON.stringify(inWorld.map((e) => [e.kind, e.hp, e.shield]))}`;
  lod.player.pos = { ...start };
  ticks(lod, 2);
  if (q.squad >= 0 || lod.friends.length || JSON.stringify(q.units) !== JSON.stringify(units)) return `battle: back to numbers the squad is ${JSON.stringify(q.units)} (squad ${q.squad})`;
  // The network's squads too, among the robots.
  const net = sendSquad(lod, 1, far, units.map((u) => ({ ...u })), far, "hold");
  lod.player.pos = { x: net.x + 30, y: groundAt(net.x + 30, net.z, PLAYER.radius, 99), z: net.z };
  ticks(lod, 2);
  const theirs = lod.enemies.filter((e) => e.battle === net.id);
  if (net.squad < 0 || theirs.length !== 2 || theirs.some((e) => e.friend || e.rogue)) return "battle: the network's squad near the player is not among the robots";
  lod.player.pos = { ...start };
  ticks(lod, 2);
  if (net.squad >= 0 || lod.enemies.some((e) => e.battle === net.id)) return "battle: the network's squad stayed in the world away from the player";
  // A squad in the world come to its side's node holds it, and so no longer counts against the factory's limit.
  const live = mk();
  live.ally.active = false;
  const come = sendSquad(live, 0, SUP, [grunt()], SUP, "attack");
  live.player.pos = { x: come.x + 20, y: groundAt(come.x + 20, come.z, PLAYER.radius, 99), z: come.z };
  ticks(live, 2);
  if (come.squad < 0 || come.task !== "hold") return `battle: the player's squad in the world at its own node is ${come.task} (squad ${come.squad})`;
  // A squad whose robots all fell in the world fights no more once the raid ends.
  const gone = mk();
  gone.ally.active = false;
  const lost = sendSquad(gone, 0, far, [grunt()], far, "hold");
  gone.player.pos = { x: lost.x + 30, y: groundAt(lost.x + 30, lost.z, PLAYER.radius, 99), z: lost.z };
  ticks(gone, 2);
  if (lost.squad < 0) return "battle: the squad near the player stayed numbers";
  gone.friends = gone.friends.filter((e) => e.battle !== lost.id);
  finishBattle(gone);
  if (gone.battle!.squads.some((x) => x.id === lost.id)) return "battle: a squad whose robots all fell went on fighting after the raid";
  // The player's own robots' shots pass the player and the teammate.
  const shot = mk();
  const pl = shot.player;
  const chest = { x: pl.pos.x, y: pl.pos.y + 1.1, z: pl.pos.z };
  const before = pl.hp + pl.shield;
  shot.orbs.push({ id: 999_999, pos: { x: chest.x, y: chest.y, z: chest.z - 4 }, vel: { x: 0, y: 0, z: 120 }, r: 0.2, dmg: 60, life: 5, homing: false, by: -5, friend: true });
  shot.orbs.push({ id: 999_998, pos: { x: shot.ally.pos.x, y: shot.ally.pos.y + 1.1, z: shot.ally.pos.z - 4 }, vel: { x: 0, y: 0, z: 120 }, r: 0.2, dmg: 60, life: 5, homing: false, by: -5, friend: true });
  const allyBefore = shot.ally.hp + shot.ally.shield;
  ticks(shot, 0.2);
  if (pl.hp + pl.shield !== before || shot.ally.hp + shot.ally.shield !== allyBefore) return "battle: the player's own robots' shot hurt the player or the teammate";
  // The enemy makes squads at its nodes and sends them at the player's.
  const prod = mk();
  ticks(prod, CONQUEST.net.every[prod.strength] / 4);
  if (!prod.battle!.squads.some((x) => x.side === 1 && x.task === "attack")) return "battle: the enemy made no squad";
  // Overnight, each node is as the battle ended: the supply depot the enemy took back is the enemy's, the quarry the player's squads took is the player's.
  const both = { ...p, poiState: { ...p.poiState, supply: { state: "own" as const }, relay: { state: "own" as const } } };
  const r = newRun(both.seed, starterKit(), "reservoir", { island: holds(both), battle: { factory: 0 } });
  r.outcome = "extracted";
  r.nodes[SUP] = "foe";
  r.nodes[nodeIndex("quarry")] = "own";
  r.battle!.done = true;
  const settled = settle(both, r);
  if (playerNodes(settled.profile).join() !== "quarry,relay" || settled.raid.lost.join() !== "supply" || settled.raid.gained.join() !== "quarry") return `battle: overnight after a battle that ended with the quarry and the relay the player's left ${JSON.stringify({ nodes: playerNodes(settled.profile), raid: settled.raid, front: settled.front })}`;
  if (settled.income !== 0) return `battle: the settle paid ${settled.income} of 拠点の収入`;
  // Saves: v19 keeps the factory; before, the factory the camp starts with.
  const kept = parseProfile(JSON.parse(JSON.stringify({ ...settled.profile, factory: 3 })));
  if (!kept || kept.v !== SAVE_V || kept.factory !== 3) return `battle: a v22 save loaded as ${JSON.stringify(kept && { v: kept.v, factory: kept.factory })}`;
  const old = parseProfile(JSON.parse(JSON.stringify({ ...settled.profile, v: 18, factory: 3 })));
  if (!old || old.factory !== 0) return "battle: a v18 save took a factory";
  // The factory: built from the stash and the credits, its turrets at the nodes the player holds.
  const rich = { ...p, cash: 1e6, stash: [], res: addRes(p.res, FACTORY.levels.flatMap((l) => (l.cost?.items ?? []).flatMap(([k, n]) => Array.from({ length: n }, () => k)))) };
  let built: Profile | null = rich;
  for (let k = 0; k < FACTORY_TOP; k++) built = built && done(buildFactory(built));
  if (!built || built.factory !== FACTORY_TOP || JSON.stringify(built.res) !== JSON.stringify(p.res) || buildFactory(built)) return `battle: building the factory to its top left ${built?.factory}`;
  const top = mk(21, FACTORY_TOP);
  if (top.battle!.squads.filter((x) => x.task === "post" && x.to === SUP).length !== FACTORY.levels[FACTORY_TOP].turrets) return "battle: the factory's top level stood no turret at the supply depot";
  // The same battle twice: the same nodes taken.
  const play = () => {
    const r = mk(33, 2);
    r.battle!.end = 300;
    const bot = new Bot(SKILLS[2], 5);
    let pc = false;
    while (r.phase !== "done") {
      const inp = bot.input(r);
      step(r, inp, pc);
      pc = inp.crouch;
    }
    return JSON.stringify({ taken: r.battle!.taken, nodes: r.nodes, done: r.battle!.done, outcome: r.outcome, squads: r.battle!.squads.length });
  };
  const a = play();
  if (a !== play()) return "battle: the same battle played twice came out differently";
  return null;
}

// Every check runs, and every one that fails is printed: a gate left broken for a while shows all of what broke, not its first.
// `RINGFALL_SIM_CHECK=checkFront,checkIsland` runs only the checks named and stops after them: for mending one.
const onlyChecks = process.env.RINGFALL_SIM_CHECK?.split(",") ?? null;
const broken: string[] = [];
for (const check of [checkFront, checkRooting, checkBuilding, checkPushPull, checkBattle, checkSupport, checkSortie, checkDefenceLayout, checkAwayFight, checkSortieSettle, checkJump, checkFactions, checkIntercept, checkSplit, checkPatrols, checkMods, checkThreat, () => checkTerrainIndex(20_000), checkParties, checkPacks, checkTools, checkTimeToKill, checkStagger, checkWindupMoves, checkDepots, checkDepotBudget, checkPlates, checkUnlocks, checkHideout, checkBoltNoTunnel, checkPickupWavesRouted, checkLaterWaveFights, checkSidestepHit, checkReturnFire, checkWallStops, checkPinch, checkPursuit, checkHealHeard, checkPositionMatters, checkPullWhenAiming, checkVault, checkIsland, checkStrength, checkSaveCompat, checkLoadout, checkSettle, checkWipeClearsAir, checkArcOnTitan, checkGoldReload, checkAmmo, checkArcIgnoresFacing, checkDeathEndsRaid, checkBleedoutWipe, checkReinforce, checkReinforceHidden, checkSearchBreaks, checkBagSwap, checkBagSwapCheapest, checkRaiders, checkValuableBin, checkAllyRescue, checkAllyDownWipes, checkHelpAlly, checkAllyHoldsFire, checkCrafts, checkShipCall, checkBoatCall, checkSecondPickup, checkEntries, checkCamp, checkKnownEntries, checkConnections, checkAllySelfUp, checkStompHeight, checkFieldsReused, checkFieldsFollowRunner, checkCliffsStop, checkNoPits, checkControlRing, checkWalkableIsland, checkReinforceEverywhere, checkRoamersHearOnlyGunfire, checkReinforceWaitsForTitan, checkWeakPointBehindBody, checkHelpBeforeLoot, checkAllyTitanKill, checkLeap, checkLeapLeavesAllyBelow, checkLeapDowned, checkLeapAllyCatchesUp, checkLeapAllyDowned, checkLeapWithItem, checkLeapClocks, checkLeapOffHighGround, checkLeapUnderRoof]) {
  let err: string | null | undefined;
  if (onlyChecks && !onlyChecks.includes(check.name)) continue;
  try {
    err = check();
  } catch (e) {
    err = `${check.name || "check"} threw: ${e instanceof Error ? e.stack ?? e.message : String(e)}`;
  }
  if (err) broken.push(err);
}
if (broken.length) {
  console.error(broken.join("\n"));
  process.exit(1);
}
if (onlyChecks) {
  console.log(`checks ok: ${onlyChecks.join(", ")}`);
  process.exit(0);
}

// How the player moves: the quarry's ways up, the course times, the climbs and the ziplines.
const moved = movementLines();
if (moved.errors.length) {
  console.error(moved.errors.join("\n"));
  process.exit(1);
}
for (const l of moved.lines) console.log(l);

// One robot head-on: standing in the open trades about evenly with a grunt, and moving, going round or cover wins.
const duels = duelLines();
if (duels.errors.length) {
  console.error(duels.errors.join("\n"));
  process.exit(1);
}
for (const l of duels.lines) console.log(l);

let failed = false;

if (flags.compare) {
  console.log("compare mode (CRN): same raidSeed(r) on A then B; default config is unchanged after the run");
  const cpu0 = process.cpuUsage();
  const wall0 = Date.now();
  const rep = runCompare({
    region: flags.compareRegion,
    skill: flags.compareSkill,
    runs: flags.compareRuns,
    patches: flags.patches,
  });
  for (const l of compareReportLines(rep)) console.log(l);
  const cpu = process.cpuUsage(cpu0);
  console.log(
    `compare wall ${(Date.now() - wall0) / 1000}s, CPU ${((cpu.user + cpu.system) / 1e6).toFixed(1)}s (${flags.compareRuns}×2 raids)`,
  );
  if (!rep.seedsOk) {
    failed = true;
    console.error("compare: raidSeed(r) check failed — pairing is invalid");
  }
  if (rep.failures.length) {
    failed = true;
    console.error(`compare: ${rep.failures.length} raid(s) failed on an arm and were dropped from pairing`);
  }
} else if (flags.stop) {
  const head = ["skill    ", "alive", "time(med)", "cleared", "haul(med)", "downs", "acc", "crit", "leap", "crowd", "flank", "waves", "meet".padEnd(18), "c/min", "ally".padEnd(18), "exit"];
  console.log(
    `sequential stop: min ${flags.stopOpts.min}, max ${flags.stopOpts.max}, batch ${flags.stopOpts.batch}; alive abs±${flags.stopOpts.metrics[0]!.target.abs} rel ${flags.stopOpts.metrics[0]!.target.rel}`,
  );
  console.log("alive: share of raids that got off (the rest were wiped out)");
  console.log("time: minutes from the start to leaving; cleared: median POIs whose garrison was wiped out; haul: median over raids that got off");
  console.log("flank: share of hits from behind a robot or before it noticed or located the player (the titan, hit alike from every side, not counted)");
  console.log("waves: median reinforcement squads that beamed in during a raid");
  console.log("meet: medians of the seconds to the first squad engaging the player and of the longest stretch with no robot fighting them; squads that engaged per run / of them belonging to no POI");
  console.log("c/min: contacts per minute, squads that engaged the player over the minutes of every raid");
  console.log("ally: teammate's share of the damage, its downs, times it picked the player up (r) and was picked up (h), per run");
  console.log("exit: raids that left by each extraction point of the region (the bot's choice depends on skill)");
  console.log("crowd: median over runs of the most squads / robots fighting the player at once outside the titan fight");
  const wall0 = Date.now();
  const cpu0 = process.cpuUsage();
  const stopped = await playTablesStopping(TABLES, flags.stopOpts, jobs, LONGEST_FIRST);
  const pool: Pool = {};
  for (const region of REGIONS.filter((r) => !only || r.id === only)) {
    console.log("");
    console.log(`region: ${region.id} (${region.name})`);
    console.log(head.join(" "));
    for (const skill of SKILLS) {
      const s = stopped.find((x) => x.key.region === region.id && x.key.skill === skill.name);
      if (!s) continue;
      for (const l of s.result.lines) (l.err ? console.error : console.log)(l.text);
      for (const rec of s.result.records) ((pool[skill.name] ??= {})[region.id] ??= []).push(rec);
      if (s.result.failed) failed = true;
    }
  }
  console.log("");
  console.log("sequential stop report (95% CI half-width vs targets; alive=Wilson, means=Wald):");
  let used = 0;
  for (const s of stopped) {
    used += s.decision.n;
    for (const l of stopReportLines(s, flags.stopOpts.max)) console.log(l);
  }
  const fixed = TABLES.length * flags.stopOpts.max;
  const cpu = process.cpuUsage(cpu0);
  console.log(
    `stop summary: ${used}/${fixed} raids (${((100 * used) / Math.max(fixed, 1)).toFixed(0)}% of fixed max), wall ${((Date.now() - wall0) / 1000).toFixed(0)}s, parent CPU ${((cpu.user + cpu.system) / 1e6).toFixed(1)}s${jobs > 1 ? " (workers play the raids)" : ""}`,
  );
  if (process.env.RINGFALL_POOL) writeFileSync(process.env.RINGFALL_POOL, JSON.stringify(pool));
  if (runs > 0 && !only) {
    console.log("");
    console.log("hideout pacing: the meta played with these raids, greedy spending (scripts/ringfall-pacing.ts)");
    const { lines, unreached } = pacing(pool);
    for (const l of lines) console.log(l);
    if (unreached.length) {
      failed = true;
      console.error(`hideout pacing: never built within the cap: ${unreached.join(", ")}`);
    }
    console.log("");
    console.log("island campaign: a month on one profile per skill, the network carried (scripts/ringfall-campaign.ts)");
    const month = await campaigns(DAYS, 1);
    for (const l of campaignLines(month)) console.log(l);
    for (const e of month.flatMap((c) => c.errors)) {
      failed = true;
      console.error(e);
    }
  }
} else {
  const head = ["skill    ", "alive", "time(med)", "cleared", "haul(med)", "downs", "acc", "crit", "leap", "crowd", "flank", "waves", "meet".padEnd(18), "c/min", "ally".padEnd(18), "exit"];
  console.log(`${runs} runs per skill and region. alive: share of raids that got off (the rest were wiped out)`);
  console.log("time: minutes from the start to leaving; cleared: median POIs whose garrison was wiped out; haul: median over raids that got off");
  console.log("flank: share of hits from behind a robot or before it noticed or located the player (the titan, hit alike from every side, not counted)");
  console.log("waves: median reinforcement squads that beamed in during a raid");
  console.log("meet: medians of the seconds to the first squad engaging the player and of the longest stretch with no robot fighting them; squads that engaged per run / of them belonging to no POI");
  console.log("c/min: contacts per minute, squads that engaged the player over the minutes of every raid");
  console.log("ally: teammate's share of the damage, its downs, times it picked the player up (r) and was picked up (h), per run");
  console.log("exit: raids that left by each extraction point of the region (the bot's choice depends on skill)");
  console.log("crowd: median over runs of the most squads / robots fighting the player at once outside the titan fight");
  const pool: Pool = {};
  for (const region of REGIONS.filter((r) => !only || r.id === only)) {
    console.log("");
    console.log(`region: ${region.id} (${region.name})`);
    console.log(head.join(" "));
    for (const skill of SKILLS) {
      const t = await tables[tableIndex(region.id, skill.name)]!();
      for (const l of t.lines) (l.err ? console.error : console.log)(l.text);
      for (const rec of t.records) ((pool[skill.name] ??= {})[region.id] ??= []).push(rec);
      if (t.failed) failed = true;
    }
  }

  if (process.env.RINGFALL_POOL) writeFileSync(process.env.RINGFALL_POOL, JSON.stringify(pool));
  // The hideout's pacing, from the raids above (every region is needed to plan the drops).
  if (runs > 0 && !only) {
    console.log("");
    console.log("hideout pacing: the meta played with these raids, greedy spending (scripts/ringfall-pacing.ts)");
    const { lines, unreached } = pacing(pool);
    for (const l of lines) console.log(l);
    if (unreached.length) {
      failed = true;
      console.error(`hideout pacing: never built within the cap: ${unreached.join(", ")}`);
    }
  }
  // The island over a month: the network and the POIs carried from raid to raid, one profile per skill.
  if (runs > 0 && !only) {
    console.log("");
    console.log("island campaign: a month on one profile per skill, the network carried (scripts/ringfall-campaign.ts)");
    const month = await (months ?? campaigns(DAYS, 1));
    for (const l of campaignLines(month)) console.log(l);
    for (const e of month.flatMap((c) => c.errors)) {
      failed = true;
      console.error(e);
    }
  }
}
if (failed) {
  console.error("FAILED");
  process.exit(1);
}
