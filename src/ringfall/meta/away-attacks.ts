/*
 * 留守のあいだの攻め（docs/ringfall/glossary.md 決定 B）: 自分の陣地を取りうるのは別プレイヤーだけ。
 * 本物の人の攻めはサーバーが届けるまで、AI プレイヤーが現実の時間で陣地を攻めてくる。
 *
 * 一時間ごとに一度、AI プレイヤーのどれかが攻めに来るかを引く（島の種と時刻のハッシュ。乱数は使わない）。
 * 来たら陣地の一つを選び、その陣地へのボットの攻めを頭の中だけで走らせる（meta/away-fight.ts）。守りは持ち主の
 * 置き方（`Profile.layout`）、工場のレベルとその陣地の島の守り。核を取られたら、陣地は持ち主の島でロボットの側に
 * 戻り（攻めた側の物にはならない）、その陣地の島の守りは攻め手の倉庫へ。星と道筋は攻められた記録に残る。
 * 取られたらその日は島全体が守られ（盾）、守りのあいだは攻めに来ない。一日に失うのは `OUTER_GUARD.lossCap` まで。
 */
import { nodeIndex, POIS, type NodeId } from "../sim/map";
import { FACTORY_TOP } from "../sim/config";
import { DEFENCE_AID } from "../sim/island";
import { aiIslands, type AiIsland } from "./ai-islands";
import type { IslandLogEntry } from "./island-sync";
import { playerNodes, type Island } from "./island";
import { aiLabel } from "./neighbours";
import { canLoseOuter, emptyOuterGuard, recordOuterLoss, type OuterGuard } from "./outer-guard";
import type { Parcel } from "./parcels";
import { clampTrophies, raidOdds, starGain, TROPHY } from "./trophies";
import { awayFight, type AwayFight, type AwayFightIn, type AwayFightOut } from "./away-fight";
import type { Layouts } from "./defence-layout";
import { accrue, emptyStores, type Stores } from "./income";
import { factoryAt, type Building, type FactoryRise } from "./building";

export const AWAY = {
  /** One draw an hour. */
  hour: 3_600_000,
  /** The chance an hour that one of the AI players attacks (about one attack every two-thirds of a day away). */
  chance: 0.06,
  /** A long absence is reckoned over its last this many hours only. */
  catchUp: 48,
  /** The attacker's factory: this many of the player's holdings make one level. */
  perLevel: 3,
} as const;

const hash = (...xs: number[]) => {
  let h = 2166136261;
  for (const x of xs) {
    h ^= x | 0;
    h = Math.imul(h, 16777619);
    h ^= h >>> 13;
  }
  return h >>> 0;
};
const unit = (...xs: number[]) => (hash(...xs) % 100_000) / 100_000;

type Seen = { poiState: Island; parcels: readonly Parcel[]; factory: number; building?: Building | null; factoryRose?: readonly FactoryRise[]; trophies: number; outerGuard: OuterGuard; attackedAt: number; stores: Stores; layout?: Layouts };

/** What the hours since the last look brought: the profile after them and the island's news of them. */
export interface AwayResult<P> {
  profile: P;
  news: IslandLogEntry[];
  /** Trophies lost to holdings taken (defences are paid by the caller with `defenceWin`). */
  lost: number;
  /** Credits waiting at the holdings taken, which the attackers carried off (拠点の収入). */
  stolen: number;
  /** What each line's attack carried off, by its seq (for 攻められた記録). */
  credits?: Record<number, number>;
}

/**
 * The AI players' attacks on the player's holdings between `p.attackedAt` and `now`, each played by `fight`.
 * `held`, when given, is the holdings as the reckoned hours began (a profile settled since may hold nodes it took
 * after them): an attack picks only among those still held. A line of the news is a sortie's (its stars, what it
 * cost, its track; `seq` its time, which no log line of the server's reaches), so 攻められた記録 keeps it.
 */
export function awayAttacks<P extends Seen>(p: P, salt: number, now: number, taken: readonly number[] = [], held?: readonly NodeId[], fight: AwayFight = awayFight): AwayResult<P> {
  const g = awayAttackSteps(p, salt, now, taken, held);
  for (let n = g.next(); ; ) {
    if (n.done) return n.value;
    n = g.next(fight(n.value.fight));
  }
}

/** An attack `awayAttackSteps()` asks to be fought: the fight, and who comes at which holding when. */
export interface AwayAsk {
  fight: AwayFightIn;
  at: number;
  by: { code: string; name: string };
}

/**
 * `awayAttacks()` one fight at a time: each attack is handed out (`yield`) and its outcome taken back, so the
 * fights may be played elsewhere (a worker, slices between frames) while the player watches them come in.
 */
export function* awayAttackSteps<P extends Seen>(p: P, salt: number, now: number, taken: readonly number[] = [], held?: readonly NodeId[]): Generator<AwayAsk, AwayResult<P>, AwayFightOut> {
  const news: IslandLogEntry[] = [];
  const first = Math.max(Math.floor(p.attackedAt / AWAY.hour) + 1, Math.floor(now / AWAY.hour) - AWAY.catchUp + 1);
  const last = Math.floor(now / AWAY.hour);
  // A fresh profile starts counting now: nothing came before the player was here.
  if (!p.attackedAt || last < first) return { profile: { ...p, attackedAt: p.attackedAt || now }, news, lost: 0, stolen: 0 };
  const islands = aiIslands(salt, taken);
  let poiState = p.poiState;
  let parcels = [...p.parcels];
  let guard = p.outerGuard ?? emptyOuterGuard();
  let trophies = p.trophies ?? TROPHY.start;
  let lost = 0;
  let stolen = 0;
  let stores = p.stores ?? emptyStores();
  let checked = now;
  const credits: Record<number, number> = {};
  for (let h = first; h <= last; h++) {
    if (!islands.length || unit(salt, h, 3) >= AWAY.chance) continue;
    const at = h * AWAY.hour + (hash(salt, h, 5) % AWAY.hour);
    // An attack not due yet waits for the next look: the clock stops just before its hour.
    if (at > now) {
      checked = h * AWAY.hour - 1;
      break;
    }
    // Under the island's shield nobody comes.
    if (!canLoseOuter(guard, at)) continue;
    const own = playerNodes({ poiState }).filter((id) => !POIS[nodeIndex(id)]?.boss && (!held || held.includes(id)));
    if (!own.length) continue;
    const node: NodeId = own[hash(salt, h, 7) % own.length]!;
    const a: AiIsland = islands[hash(salt, h, 11) % islands.length]!;
    const by = { code: a.code, name: aiLabel(a.name) };
    const attack = Math.min(FACTORY_TOP, Math.floor(own.length / AWAY.perLevel));
    const aid = Math.min(DEFENCE_AID, parcels.filter((q) => q.poi === node).length);
    const layout = p.layout?.[node];
    const r: AwayFightOut = yield { fight: { node, attack, factory: factoryAt({ factory: p.factory, building: p.building ?? null, factoryRose: p.factoryRose ?? [] }, at), aid, ...(layout ? { layout } : {}), seed: hash(salt, h, 17) }, at, by };
    // What it costs: as another player's sortie does (meta/island-sync.ts `applySync()`), the stars' share of N.
    const won = r.stars ? starGain(raidOdds(trophies, trophies).N, r.stars) : 0;
    lost += won;
    trophies = clampTrophies(trophies - won);
    const line = { seq: at, at, node, by, stars: r.stars, ...(won ? { won } : {}), ...(r.replay ? { replay: r.replay } : {}) };
    if (r.captured) {
      // What the holding made up to the attack goes with it.
      stores = accrue(stores, poiState, at);
      const gone = Math.floor(stores.at[node] ?? 0);
      stolen += gone;
      if (gone) credits[at] = gone;
      stores = { ...stores, at: { ...stores.at, [node]: 0 } };
      poiState = { ...poiState, [node]: { state: "foe" } };
      parcels = parcels.filter((q) => q.poi !== node);
      guard = recordOuterLoss(guard, at);
      news.push({ ...line, t: "taken" });
    } else news.push({ ...line, t: "wiped" });
  }
  return { profile: { ...p, poiState, parcels, outerGuard: guard, trophies, attackedAt: checked, stores }, news, lost, stolen, credits };
}

/**
 * The holdings a raid's battle lost to the enemy's squads, which go by AI players' names in the
 * raid (`BattleSquad.by`, 決定 B): told as those players' attacks, each costing trophies as one
 * while away does and counting toward the day's loss cap. The battle has already given the node
 * back to the robots; an owner not among `islands` (the raid's raiders) is left out.
 */
export function battleLosses<P extends Seen>(p: P, islands: readonly AiIsland[], lost: readonly { node: NodeId; by: string }[], now: number): AwayResult<P> {
  const news: IslandLogEntry[] = [];
  let trophies = p.trophies ?? TROPHY.start;
  let guard = p.outerGuard ?? emptyOuterGuard();
  let parcels = [...p.parcels];
  let n = 0;
  for (const l of lost) {
    const a = islands.find((x) => x.code === l.by);
    if (!a) continue;
    const { N } = raidOdds(trophies, trophies);
    n += N;
    trophies = clampTrophies(trophies - N);
    guard = recordOuterLoss(guard, now);
    parcels = parcels.filter((q) => q.poi !== l.node);
    news.push({ seq: 0, at: now, t: "taken", node: l.node, by: { code: a.code, name: aiLabel(a.name) } });
  }
  if (!news.length) return { profile: p, news, lost: 0, stolen: 0 };
  return { profile: { ...p, trophies, outerGuard: guard, parcels }, news, lost: n, stolen: 0 };
}
