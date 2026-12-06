import { CONQUEST, FRONT, SORTIE, type ValuableKind } from "./config";
import { attacking, battleFocus, meterOf } from "./battle";
import { dist2d } from "./geom";
import { CAMP, DEPOTS, EXTRACTS, NODES, POIS, nodeIndex, poiIndex, poiRegion, regionHere, type PoiId } from "./map";
import { capturable, frontNodes } from "./front";
import { rivalOf } from "./holds";
import { binHolds } from "./island";
import { sources, type Source } from "../meta/hideout";
import type { State } from "./state";

/*
 * The raid's objective as an ordered list of steps (`objectiveSteps()`): what to do now, what
 * finishes it, and where. The objective card, the beacon, the compass marker, the bot and the
 * sim gate all read this one list.
 */

/**
 * What the raid is out to do, as the sim sees it: a node to take by its core. With none given,
 * `objectiveSteps()` follows the front, the day's battle, or explore-and-extract.
 */
export type Task = { t: "capture"; node: number };

/** A point a step leads to: the beacon stands there and the compass points at it. */
export interface Spot {
  x: number;
  y: number;
  z: number;
}

/** One step: what to do, what finishes it, how far it has gone (when it counts), where (null for anywhere), and whether it is done. */
export interface Step {
  /** What sort of step: walk somewhere, start a core's capture, hold the core, do the task's deed there, explore, or get off. */
  kind: "go" | "start" | "hold" | "act" | "explore" | "extract";
  label: string;
  until: string;
  progress?: string;
  at: Spot | null;
  done: boolean;
  /** The prompt shown on reaching `at`. */
  near?: string;
}

/** An objective: its title and its steps, the current one being the first not done (`steps.length` once all are). */
export interface Objective {
  title: string;
  steps: Step[];
  current: number;
}

/** Metres from a step's spot at which "go there" counts as arrived. */
export const ARRIVE = 40;

const ground = (x: number, z: number, y = 0): Spot => ({ x, y, z });

/**
 * The nearest way home from where the player stands: a way off of the region they are in,
 * a depot on, or the camp's yard in the home region.
 */
export function nearestExit(s: State): Spot {
  const p = s.player.pos;
  const region = regionHere(p);
  const ways: Spot[] = [
    ...EXTRACTS.filter((x) => region.exits.includes(x.id)).map((x) => ground(x.x, x.z)),
    ...DEPOTS.filter((d, i) => s.depots[i] && regionHere(d).id === region.id).map((d) => ground(d.x, d.z, d.y)),
    ...(region.home ? [ground((CAMP.x0 + CAMP.x1) / 2, (CAMP.z0 + CAMP.z1) / 2, CAMP.y)] : []),
  ];
  return ways.reduce((a, b) => (dist2d(b, p) < dist2d(a, p) ? b : a));
}

/** The last step of every objective: off the island alive. */
const extractStep = (s: State): Step => ({
  kind: "extract",
  label: "生きて脱出する",
  until: "脱出地点・起動した中継ボックス・野営地のどれかで帰る",
  at: s.phase === "play" ? nearestExit(s) : null,
  done: s.outcome === "extracted",
});

/**
 * Assembles an objective: marks every step before a done one as done too, then sets `current`.
 * Not the raid's meta settle (`meta/profile.ts`).
 */
function buildObjective(title: string, steps: Step[]): Objective {
  for (let k = steps.length - 2; k >= 0; k--) if (steps[k + 1].done) steps[k].done = true;
  const current = steps.findIndex((st) => !st.done);
  return { title, steps, current: current < 0 ? steps.length : current };
}

/** The steps of taking node `i` by its core. */
function captureSteps(s: State, i: number, title: string): Objective {
  const n = NODES[i];
  const core = ground(n.core.x, n.core.z, n.core.y);
  const owned = s.nodes[i] === "own";
  const under = s.capture?.node === i;
  const c = under ? s.capture : null;
  const front = capturable(s, i);
  return buildObjective(title, [
    { kind: "go", label: `${n.name}へ向かう`, until: `核の ${ARRIVE} m 以内に着く`, at: core, done: owned || under || dist2d(s.player.pos, core) < ARRIVE },
    { kind: "start", label: "核 · 制圧を始める", until: front || owned ? "核に触れて使用キー（警報が鳴る）" : "前線の拠点ではない：敵に守られている", at: core, done: owned || under, near: "核 · 制圧を始める" },
    {
      kind: "hold",
      label: "核を守り抜く",
      until: `核の ${FRONT.radius} m 以内にとどまる・ロボットがいないこと`,
      progress: c ? `${Math.floor(c.t)}/${FRONT.capture} 秒${c.held ? "" : "（止まっている）"}` : `0/${FRONT.capture} 秒`,
      at: core,
      done: owned,
      near: `核の ${FRONT.radius} m 以内にとどまる`,
    },
    extractStep(s),
  ]);
}

/**
 * A sortie's steps (docs/ringfall/holdings-raid.md): take the holding's core, then leave by its
 * depot. Time running out ends it as it stands, so the last step is the depot, not a way off.
 */
function sortieSteps(s: State): Objective {
  const q = s.sortie!;
  const o = captureSteps(s, q.node, `${NODES[q.node].name}を攻める`);
  // Once the core is taken, the way back is at that core (`backInReach()` in world.ts), or the clock's end.
  const c = NODES[q.node].core;
  o.steps[o.steps.length - 1] = {
    kind: "extract",
    label: "核ですぐ戻る",
    until: `制圧した核で戻る（${SORTIE.after} 秒たつとそのまま戻る）`,
    at: s.phase === "play" ? ground(c.x, c.z, c.y) : null,
    done: s.outcome === "extracted",
  };
  return buildObjective(o.title, o.steps);
}

/** The steps of holding node `i`, the player's, against the squads coming to take it (sim/battle.ts). */
function defendSteps(s: State, i: number): Objective {
  const n = NODES[i];
  const core = ground(n.core.x, n.core.z, n.core.y);
  const m = s.battle ? meterOf(s.battle, i) : null;
  const near = s.enemies.filter((e) => e.battle && dist2d(e.pos, n.core) < CONQUEST.zone * 2).length;
  const coming = !!s.battle && s.battle.squads.some((q) => q.side !== 0 && attacking(q, i));
  const owned = s.nodes[i] === "own";
  return buildObjective(`陣取り戦：${n.name}を守る`, [
    { kind: "go", label: `${n.name}へ向かう`, until: `核の ${ARRIVE} m 以内に着く`, at: core, done: !owned || !coming || dist2d(s.player.pos, core) < ARRIVE },
    {
      kind: "act",
      label: "攻めてくる部隊を追い払う",
      until: `核の ${CONQUEST.zone} m 以内に立ち、近づくロボットを倒す`,
      progress: !owned ? "取られた" : m ? `${m.side === 3 ? "他のプレイヤーが" : "敵が"}制圧中 ${Math.round(m.share * 100)}%` : near ? `敵 ${near} 体` : undefined,
      at: core,
      done: !owned || !coming,
      near: `核の ${CONQUEST.zone} m 以内で守る`,
    },
    extractStep(s),
  ]);
}

/**
 * The raid's objective now: a capture under way comes first, then the task the raid was given,
 * then in the day's battle the node it most wants the player at (one of theirs being taken, or
 * one their own robots are taking, `battleFocus()`), then the last node taken (its way out), and
 * with none of those the nearest node on the front in the region the player is in (its capture),
 * or else to explore and get off.
 */
export function objectiveSteps(s: State, task: Task | null = null): Objective {
  if (s.sortie) return sortieSteps(s);
  if (s.capture && s.nodes[s.capture.node] !== "own") return captureSteps(s, s.capture.node, `${NODES[s.capture.node].name}の制圧`);
  if (task) return captureSteps(s, task.node, `${NODES[task.node].name}を攻める`);
  const focus = s.phase === "play" ? battleFocus(s) : null;
  if (focus?.kind === "defend") return defendSteps(s, focus.node);
  // 陣取り戦は用語として残す（2026-11-24 決定）。
  if (focus?.kind === "attack") return captureSteps(s, focus.node, `陣取り戦：自軍と${NODES[focus.node].name}を取る`);
  const last = s.stats.captured[s.stats.captured.length - 1];
  if (last) return captureSteps(s, NODES.findIndex((n) => n.id === last), `${NODES.find((n) => n.id === last)?.name}の制圧`);
  const front = frontNodes(s.nodes, s.rooting);
  const region = regionHere(s.player.pos).id;
  const near = NODES.map((n, i) => ({ n, i }))
    .filter(({ n, i }) => front[i] && n.region === region)
    .sort((a, b) => dist2d(a.n.core, s.player.pos) - dist2d(b.n.core, s.player.pos))[0];
  // TKT-204 案 D: rival-held front hubs use 攻める (same verb as camp / depart), not 前線： alone.
  if (near) {
    const title = rivalOf(s.nodes[near.i]) !== null ? `${near.n.name}を攻める` : `前線：${near.n.name}`;
    return captureSteps(s, near.i, title);
  }
  return buildObjective("探索して脱出する", [
    { kind: "explore", label: "島を探索する", until: "回収品を 1 つ持つ", at: null, done: s.player.haul.length > 0 || s.sent.length > 0 },
    extractStep(s),
  ]);
}

/** The current step, or null once every step is done. */
export const currentStep = (o: Objective): Step | null => o.steps[o.current] ?? null;

/**
 * Whether a valuable on the ground came out of a bin of POI `pi`: by its `from`, or, for a bin outside
 * its POI's ground (a top bin, whose drops name no POI), by lying beside one of that POI's open bins
 * that may hold its kind.
 */
const fromBinOf = (s: State, l: State["loot"][number], pi: number, kind: ValuableKind): boolean =>
  l.kind === "valuable" &&
  l.valuable === kind &&
  (l.from === pi || s.bins.some((b) => b.poi === pi && b.outside && b.open && binHolds(b, kind) && dist2d(l.pos, b) < SPILL_NEAR));

/** How far from its bin a spilled valuable may lie and still be read as that bin's (m). */
const SPILL_NEAR = 6;

/** Whether this raid can still take `kind` at `id` (unopened bins that may hold it, living タイタン, or that loot on the ground). */
function poiStillYields(s: State, id: PoiId, kind: ValuableKind, ranked: Source[]): boolean {
  const pi = poiIndex(id);
  const poi = POIS[pi];
  if (!poi) return false;
  for (const src of ranked.filter((r) => r.poi === id)) {
    if (src.from === "robot" && src.where === "タイタン") {
      if (s.enemies.some((e) => e.kind === "titan")) return true;
      if (s.loot.some((l) => l.kind === "valuable" && l.valuable === kind && dist2d(l.pos, poi) < 80)) return true;
    }
    if (src.from === "bin") {
      if (s.bins.some((b) => b.poi === pi && !b.open && binHolds(b, kind))) return true;
      if (s.loot.some((l) => fromBinOf(s, l, pi, kind))) return true;
    }
  }
  return false;
}

/**
 * Where the hunt target (目標) stands for the compass / landing line: the nearest POI that still
 * yields it (タイタン at 発着場, or a bin POI). The label is the likeliest open source at that POI
 * (タイタン over the POI's own bin name). Null when there is no goal, it is already met (stash +
 * bag + depot send), or no placed source left. Capture / defend leave this unused so the
 * objective step keeps the mark.
 */
export function huntSpot(s: State): { x: number; y: number; z: number; label: string; place: string; region: string } | null {
  const kind = s.goal as ValuableKind | null;
  if (!kind || s.goalNeed <= 0) return null;
  const have = s.goalHave + s.player.haul.filter((k) => k === kind).length + s.sent.filter((k) => k === kind).length;
  if (have >= s.goalNeed) return null;
  const p = s.player.pos;
  const ranked = sources(kind).filter((src) => src.poi);
  const pois = [...new Set(ranked.map((src) => src.poi!))].filter((id) => poiStillYields(s, id, kind, ranked));
  let bestId: (typeof pois)[number] | null = null;
  let bestD = Infinity;
  for (const id of pois) {
    const poi = POIS[poiIndex(id)];
    if (!poi) continue;
    const d = dist2d(p, poi);
    if (d < bestD) {
      bestD = d;
      bestId = id;
    }
  }
  if (!bestId) return null;
  const pi = poiIndex(bestId);
  const poi = POIS[pi]!;
  const atBest = ranked.filter((r) => r.poi === bestId);
  const titanLive = s.enemies.find((e) => e.kind === "titan");
  const nearDrop = (l: (typeof s.loot)[number]) => l.kind === "valuable" && l.valuable === kind && dist2d(l.pos, poi) < 80;
  const fromBin = (l: (typeof s.loot)[number]) => fromBinOf(s, l, pi, kind);
  const binOpen = s.bins.some((b) => b.poi === pi && !b.open && binHolds(b, kind));
  const binLoot = s.loot.some(fromBin);
  const titanLoot = s.loot.some(nearDrop);
  // Prefer a still-open source at this POI (タイタン while alive, else bins / ground loot).
  const src =
    (titanLive && atBest.find((r) => r.from === "robot" && r.where === "タイタン")) ||
    ((binOpen || binLoot) && atBest.find((r) => r.from === "bin")) ||
    (titanLoot && atBest.find((r) => r.from === "robot" && r.where === "タイタン")) ||
    atBest[0]!;
  let x = poi.x;
  let y = 0;
  let z = poi.z;
  if (src.from === "robot" && src.where === "タイタン") {
    if (titanLive) {
      x = titanLive.pos.x;
      y = titanLive.pos.y;
      z = titanLive.pos.z;
    } else {
      const drop = s.loot.filter(nearDrop).sort((a, b) => dist2d(p, a.pos) - dist2d(p, b.pos))[0];
      if (drop) {
        x = drop.pos.x;
        y = drop.pos.y;
        z = drop.pos.z;
      }
    }
  } else {
    const drop = s.loot.filter(fromBin).sort((a, b) => dist2d(p, a.pos) - dist2d(p, b.pos))[0];
    if (drop) {
      x = drop.pos.x;
      y = drop.pos.y;
      z = drop.pos.z;
    }
  }
  return { x, y, z, label: src.where, place: poi.name, region: src.region || poiRegion(bestId).name };
}

/**
 * Whether the compass must follow the objective card (核の制圧 / 守り) instead of the hunt.
 */
export function compassUrgent(s: State): boolean {
  if (s.capture && s.nodes[s.capture.node] !== "own") return true;
  return battleFocus(s)?.kind === "defend";
}
