/**
 * The meta of sorties to neighbours' holdings (docs/ringfall/holdings-raid.md, meta/sortie.ts):
 *
 * - **targets**: a new profile's islands next door (the game's own) list their holdings, each
 *   one's owner marked AI, with the defence and the trophy odds.
 * - **win**: a sortie that takes the core and ends alive scores ★★★ (+N trophies), brings the
 *   holding's 島の守り home, records the holding as taken, and leaves the player's own island,
 *   depots, ways in and explored map as they were.
 * - **regrow**: a holding taken is no target for `SORTIE_META.regrow` days, then is again.
 * - **lose**: a sortie wiped with the defence untouched scores 0★ (−M) and records nothing.
 * - **saves**: a v48 save loads as v49 with nothing taken; `raided` survives a round trip.
 * - **daily**: the day's first ★3 pays 今日の箱 once; a second the same day counts but pays none; the next day starts again.
 * - **road**: each trophy milestone pays once, by the best trophies; a v62 save starts past the ones it already holds.
 *
 * `checkSortieSettle()` gives the sim gate's error, or null; run alone with
 * `npx tsx scripts/ringfall-sortie-settle.ts`.
 */
import { islandDay } from "../src/ringfall/meta/days";
import { NODES, nodeIndex } from "../src/ringfall/sim/map";
import { FRONT, TICK } from "../src/ringfall/sim/config";
import { useCore } from "../src/ringfall/sim/front";
import { idleInput, newRun, starterKit, type State } from "../src/ringfall/sim/state";
import { step } from "../src/ringfall/sim/step";
import { withAi } from "../src/ringfall/meta/ai-islands";
import { newProfile, parseProfile, settle, type Profile } from "../src/ringfall/meta/profile";
import { SORTIE_META, sortieStart, sortieTargets, type SortieTarget } from "../src/ringfall/meta/sortie";
import { TROPHY } from "../src/ringfall/meta/trophies";
import { DAILY_STARS, addDailyStars } from "../src/ringfall/meta/daily-stars";
import { TROPHY_ROAD, climbRoad, markBest, roadAt } from "../src/ringfall/meta/trophy-road";

const SALT = 4242;
const NOW = Date.UTC(2026, 10, 27, 3);

const targets = (p: Profile, day = islandDay(p)): SortieTarget[] => sortieTargets(withAi([], SALT, day, NOW), SALT, day, p.trophies ?? TROPHY.start, p.raided);

/** A sortie to `t` played out: the defence cleared, the core taken if `take`, then idle until it ends (or wiped if `wipe`). */
function play(t: SortieTarget, take: boolean, wipe = false): State {
  const s = newRun(77, starterKit(), "reservoir", { sortie: sortieStart(t) });
  const node = nodeIndex(t.id);
  if (wipe) {
    s.player.hp = 0;
    s.player.shield = 0;
    s.player.selfRevive = 0;
    s.ally.active = false;
    s.phase = "done";
    s.outcome = "dead";
    return s;
  }
  s.enemies = [];
  if (take) {
    const c = NODES[node].core;
    s.player.pos = { x: c.x + 2, y: c.y, z: c.z };
    useCore(s, node);
  }
  const spot = { ...s.player.pos };
  for (let i = 0; i < 400 / TICK && s.phase === "play"; i++) {
    step(s, idleInput(), false);
    s.player.pos = { ...spot };
    s.player.hp = 1e7;
  }
  return s;
}

function parts(): { name: string; err: string | null; line: string }[] {
  const out: { name: string; err: string | null; line: string }[] = [];
  const p0 = newProfile(9);
  const list = targets(p0);
  {
    const owners = new Set(list.map((t) => t.owner));
    const err = !list.length
      ? "no holding to attack"
      : list.some((t) => !t.ai || !t.owner.startsWith("ai-") || !t.ownerName.includes("AI"))
        ? "a holding not marked AI"
        : list.some((t) => t.win <= 0 || t.lose <= 0)
          ? "a holding with no trophy odds"
          : null;
    out.push({ name: "targets", err, line: `${list.length} holdings of ${owners.size} islands; first ${list[0]?.title} (工場 ${list[0]?.factory}, 守り +${list[0]?.guard}, +${list[0]?.win}/−${list[0]?.lose})` });
  }
  const t = list[0]!;
  {
    const s = play(t, true);
    const r = settle(p0, s);
    const p1 = r.profile;
    const trop = (p1.trophies ?? 0) - (p0.trophies ?? 0);
    const island = JSON.stringify(p0.poiState) === JSON.stringify(p1.poiState);
    const err =
      s.outcome !== "extracted"
        ? `outcome ${s.outcome}`
        : r.trophies?.stars !== 3
          ? `stars ${r.trophies?.stars}`
          : trop !== t.win
            ? `trophies ${trop >= 0 ? "+" : ""}${trop}, not +${t.win}`
            : !island
              ? "the player's island changed"
              : p1.depots.includes(t.id) && !p0.depots.includes(t.id) && p0.poiState[t.id]?.state !== "own"
                ? "the holding's depot came on at home"
                : p1.entries.join() !== p0.entries.join()
                  ? "ways in changed"
                  : p1.seen !== p0.seen
                    ? "the explored map changed"
                    : p1.retaken.length
                      ? `retaken ${p1.retaken.join()}`
                      : !p1.raided.some((x) => x.owner === t.owner && x.id === t.id)
                        ? "the holding is not recorded"
                        : p1.stash.length <= p0.stash.length
                          ? "nothing came home"
                          : p1.since !== p0.since || islandDay(p1) !== islandDay(p0)
                            ? "the sortie moved the island's day"
                            : null;
    out.push({ name: "win", err, line: `★${r.trophies?.stars} trophies +${trop}, stash ${p0.stash.length}→${p1.stash.length}, day ${islandDay(p0)}→${islandDay(p1)}` });

    // regrow
    const gone = targets(p1).some((x) => x.owner === t.owner && x.id === t.id);
    const back = targets(p1, islandDay(p0) + SORTIE_META.regrow).some((x) => x.owner === t.owner && x.id === t.id);
    out.push({ name: "regrow", err: gone ? "the holding taken is still a target" : !back ? `not a target again after ${SORTIE_META.regrow} days` : null, line: `gone the next day, back on day ${islandDay(p0) + SORTIE_META.regrow}` });

    // saves
    const round = parseProfile(JSON.parse(JSON.stringify(p1)));
    const old = parseProfile({ ...JSON.parse(JSON.stringify(p0)), v: 48, raided: undefined });
    const err2 = !round || round.v !== p1.v || round.raided.length !== p1.raided.length ? "raided lost on a round trip" : !old || old.v !== p1.v || old.raided.length ? "a v48 save does not load clean" : null;
    out.push({ name: "saves", err: err2, line: `v${round?.v}, raided ${round?.raided.length}` });
  }
  // home: the player's own 島の守り at the same POI stays home when the neighbour's holding is taken.
  {
    const home = { ...p0, parcels: [{ id: 901, poi: t.id, kind: "circuit" as const, from: { code: "", name: "" }, at: 0 }] };
    const s = play(t, true);
    // Something left at the neighbour's depot in the sortie.
    s.leftParcels = [{ poi: t.id, kind: "circuit" }];
    const r = settle(home, s);
    const kept = r.profile.parcels.some((q) => q.id === 901);
    const added = r.profile.parcels.filter((q) => q.id !== 901).length;
    const err = !kept ? "the player's own 島の守り at that POI was seized" : added ? `${added} 島の守り added at home from the neighbour's depot` : null;
    out.push({ name: "home", err, line: `home parcel at ${t.id} ${kept ? "kept" : "gone"}, ${added} added` });
  }
  {
    const s = play(t, false, true);
    const r = settle(p0, s);
    const trop = (r.profile.trophies ?? 0) - (p0.trophies ?? 0);
    const err = r.trophies?.stars !== 0 ? `stars ${r.trophies?.stars}` : trop !== -t.lose ? `trophies ${trop}, not −${t.lose}` : r.profile.raided.length ? "a lost sortie recorded a holding" : null;
    out.push({ name: "lose", err, line: `★0 trophies ${trop}` });
  }
  // daily + road: 今日の星 counts a day's stars and pays its box once; the trophy road pays each milestone once.
  {
    const s = play(t, true);
    const r1 = settle(p0, s);
    const r2 = settle(r1.profile, play(t, true));
    const box = DAILY_STARS.reward;
    const tomorrow = addDailyStars(r2.profile.daily, 3, Date.now() + 86_400_000);
    const err =
      !r1.daily?.box || r1.daily.stars !== 3
        ? `first ★3 of the day paid no box (${JSON.stringify(r1.daily)})`
        : r1.profile.res.parts < p0.res.parts + (box.res.parts ?? 0)
          ? "the box's parts did not come"
          : r2.daily?.box
            ? "a second box the same day"
            : r2.profile.daily.stars !== 6
              ? `stars ${r2.profile.daily.stars}, not 6`
              : !tomorrow.box || tomorrow.daily.stars !== 3
                ? "the next day did not start again"
                : null;
    out.push({ name: "daily", err, line: `★${r1.daily?.stars}→${r2.profile.daily.stars}, box ${r1.daily?.box ? "once" : "none"}, next day ${tomorrow.box ? "again" : "none"}` });

    const climb = climbRoad(roadAt(TROPHY.start), 1350);
    const again = climbRoad(climb.road, 1250);
    // A peak reached outside a settle (a defence won) and lost again before it is still paid then.
    const peak = climbRoad(markBest(roadAt(1090), 1120), 1090);
    const old = parseProfile({ ...JSON.parse(JSON.stringify(p0)), v: 62, trophies: 1720, road: undefined, daily: undefined });
    const won = (r1.profile.trophies ?? 0) >= TROPHY_ROAD[0].at;
    const err2 =
      climb.paid.map((m) => m.at).join() !== "1100,1200,1300"
        ? `1000→1350 paid ${climb.paid.map((m) => m.at).join()}`
        : again.paid.length || again.road.best !== 1350
          ? "falling back paid again or lowered the best"
          : peak.paid.map((m) => m.at).join() !== "1100"
            ? `a peak of 1120 between settles, back at 1090, paid ${peak.paid.map((m) => m.at).join() || "nothing"}`
          : !old || old.road.claimed !== TROPHY_ROAD.filter((m) => m.at <= 1720).length || old.daily.stars
            ? "a v62 save is paid the milestones it already passed"
            : won && !r1.road?.length
              ? "trophies passed a milestone and nothing was paid"
              : TROPHY_ROAD.filter((m) => m.reward.res.core).map((m) => m.at).join() !== "1200,1600,2000,2600,3400"
                ? "the league floors' cores moved"
                : null;
    out.push({ name: "road", err: err2, line: `1000→1350 paid ${climb.paid.length}, v62 at 1720 starts at ${old?.road.claimed}/${TROPHY_ROAD.length}` });
  }
  void FRONT;
  return out;
}

export function checkSortieSettle(): string | null {
  for (const p of parts()) if (p.err) return `sortie settle ${p.name}: ${p.err}`;
  return null;
}

if (process.argv[1]?.endsWith("ringfall-sortie-settle.ts")) {
  let bad = 0;
  for (const p of parts()) {
    console.log(`${p.err ? "FAIL" : "ok  "} ${p.name.padEnd(8)} ${p.line}${p.err ? ` — ${p.err}` : ""}`);
    if (p.err) bad++;
  }
  process.exit(bad ? 1 : 0);
}
