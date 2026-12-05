/*
 * Early multiplayer surface: the island a new profile starts with, the AI players' attacks on the
 * holdings while away (meta/away-attacks.ts, glossary.md 決定 B), league label, howto cards.
 * Run: `npx tsx scripts/ringfall-early-mp.ts`
 */
import assert from "node:assert/strict";
import { AWAY, awayAttacks } from "../src/ringfall/meta/away-attacks";
import type { AwayFight } from "../src/ringfall/meta/away-fight";
import { addAttacks } from "../src/ringfall/meta/attacks";
import { parseIsland, playerNodes } from "../src/ringfall/meta/island";
import { rivalOf } from "../src/ringfall/sim/holds";
import { newProfile, parseProfile } from "../src/ringfall/meta/profile";
import { leagueOf, LEAGUE, TROPHY } from "../src/ringfall/meta/trophies";
import { MP_HOWTO_CARDS, TERM, trophyHead } from "../src/ringfall/view/copy";
import { ROUTE_SHORES } from "../src/ringfall/meta/neighbours";
import { DAY_MS, utcDay } from "../src/ringfall/meta/outer-guard";

const salt = 7;
const p = newProfile(salt);
assert.ok(Object.values(p.poiState).every((x) => !rivalOf(x.state)), "no other player's node on a new island");

// Starter ownership belongs only to newly created profiles, not to missing save data.
const firstShore = ROUTE_SHORES[0]!;
const secondShore = ROUTE_SHORES[1]!;
assert.ok(ROUTE_SHORES.every((id) => p.poiState[id].state === "own"), "new profile still owns all four shores");
const legacy = parseProfile({ ...p, v: 12, poiState: undefined });
assert.ok(legacy);
assert.ok(ROUTE_SHORES.every((id) => legacy.poiState[id].state === "foe"), "pre-island saves gain no shores");
const noIsland = parseIsland(undefined);
assert.ok(ROUTE_SHORES.every((id) => noIsland[id].state === "foe"), "missing entire island gains no shores");
const partial = parseProfile({ ...p, poiState: { [firstShore]: { state: "own" }, [secondShore]: { state: "foe" } } });
assert.ok(partial);
assert.equal(partial.poiState[firstShore].state, "own", "explicit ownership survives");
assert.ok(ROUTE_SHORES.filter((id) => id !== firstShore).every((id) => partial.poiState[id].state === "foe"),
  "explicit enemy and omitted starter shores both stay enemy");
assert.deepEqual(parseProfile(JSON.parse(JSON.stringify(p)))?.poiState, p.poiState, "full current save unchanged");

// Away attacks: the first look starts the clock and brings nothing. The rules round the attacks are checked
// with a stand-in for the bot's fight (meta/away-fight.ts), which is played for real once below.
const fake: AwayFight = (o) => {
  const captured = o.seed % 4 !== 0;
  return { captured, stars: captured ? (2 + (o.seed % 2)) as 2 | 3 : ((o.seed >>> 3) % 2) as 0 | 1 };
};
const away = (q: Parameters<typeof awayAttacks>[0] & typeof p, now: number, held?: Parameters<typeof awayAttacks>[4]) => awayAttacks(q, salt, now, [], held, fake);
const T0 = Date.UTC(2026, 10, 1);
const first = away(p, T0);
assert.equal(first.news.length, 0, "the first look brought attacks");
assert.equal(first.profile.attackedAt, T0);
// A month away (reckoned over the last AWAY.catchUp hours): attacks come, at most lossCap lost a UTC day.
let q = first.profile;
let taken = 0;
let held = 0;
for (let d = 1; d <= 30; d++) {
  const r = away(q, T0 + d * DAY_MS);
  const lost = r.news.filter((e) => e.t === "taken");
  const days = new Set(lost.map((e) => utcDay(e.at)));
  assert.equal(days.size, lost.length, `two holdings lost on one day (day ${d})`);
  for (const e of lost) assert.equal(r.profile.poiState[e.node as keyof typeof r.profile.poiState]?.state, "foe", "a holding taken did not go back to the robots");
  assert.ok(r.news.every((e) => e.at > q.attackedAt && e.at <= T0 + d * DAY_MS), "an attack outside the hours reckoned");
  if (lost.length) assert.ok((r.profile.trophies ?? 0) < (q.trophies ?? TROPHY.start), "a holding taken cost no trophies");
  assert.ok(r.news.every((e) => e.stars !== undefined && e.seq === e.at), "an attack's line is not a sortie's (stars, seq its time)");
  assert.equal(r.news.filter((e) => e.t === "taken" ? !e.won : !!e.won !== !!e.stars).length, 0, "a line's cost does not follow its stars");
  taken += lost.length;
  held += r.news.length - lost.length;
  q = r.profile;
}
assert.ok(taken > 0 && held > 0, `a month brought taken ${taken}, held ${held}`);
// A holding taken carries off what it had made (拠点の収入).
{
  let q2 = { ...first.profile, stores: { at: {}, since: T0 } };
  q2 = { ...q2, stores: { at: Object.fromEntries(Object.entries(q2.poiState).filter(([, x]) => x.state === "own").map(([id]) => [id, 0])), since: T0 } };
  let stolen = 0;
  for (let d = 1; d <= 30 && !stolen; d++) {
    const r = away(q2, T0 + d * DAY_MS);
    stolen = r.stolen;
    q2 = r.profile;
  }
  assert.ok(stolen > 0, "a holding taken carried off nothing it had made");
}
// The bot's fight, for real: same profile, same hours, the same attacks, each with its track, and kept as records.
{
  const real = awayAttacks(first.profile, salt, T0 + 3 * DAY_MS);
  assert.ok(real.news.length > 0, "three days brought no attack to play");
  assert.ok(real.news.every((e) => e.replay && e.replay.node === e.node && e.replay.path.length > 0), "an attack played without its track");
  assert.deepEqual(awayAttacks(first.profile, salt, T0 + 3 * DAY_MS).news, real.news, "the same attack played twice ended differently");
  const kept = addAttacks([], real.news, real.credits);
  assert.equal(kept.length, real.news.length, "an attack missing from 攻められた記録");
  assert.ok(kept.every((a, i) => a.stars === real.news[i]!.stars && a.taken === (real.news[i]!.t === "taken")), "a record does not say how the attack ended");
}
// Nothing held: nothing to attack.
const bare = { ...first.profile, poiState: parseIsland(undefined) };
assert.equal(playerNodes(bare).length, 0);
assert.equal(away(bare, T0 + 2 * DAY_MS).news.length, 0, "an attack on an island holding nothing");
// A holding taken in a raid since the hours began is not among those attacked in them.
{
  const before = playerNodes(first.profile);
  const won = { ...first.profile, poiState: { ...first.profile.poiState, quarry: { state: "own" as const } } };
  assert.ok(!before.includes("quarry"));
  const all = away(won, T0 + 30 * DAY_MS);
  const r = away(won, T0 + 30 * DAY_MS, before);
  assert.ok(all.news.some((e) => e.node === "quarry"), "the check proves nothing: no attack picked the new holding");
  assert.ok(r.news.every((e) => e.node !== "quarry"), "an attack before the raid took a node the raid captured");
}
// v50 saves: other players' nodes on the player's island go back to the robots.
const v50 = parseProfile({ ...p, v: 50, poiState: { ...p.poiState, fuel: { state: "rival:ai-ABC123" } } });
assert.equal(v50?.poiState.fuel.state, "foe", "a v50 save kept another player's node on the player's island");

assert.equal(leagueOf(TROPHY.start).name, "銅");
assert.equal(leagueOf(0).name, "見習い");
assert.equal(leagueOf(3400).name, "伝説");
assert.equal(LEAGUE.length, 7);
assert.equal(trophyHead(TROPHY.start), `${TERM.trophy} · 銅`);

assert.equal(MP_HOWTO_CARDS[0]!.title, TERM.otherPlayers);
assert.equal(MP_HOWTO_CARDS[1]!.title, TERM.attack);
assert.ok(MP_HOWTO_CARDS[0]!.body.includes("地図"));

console.log("early-mp ok", trophyHead(TROPHY.start), `away: a month took ${taken}, held ${held} (chance ${AWAY.chance}/h)`);
