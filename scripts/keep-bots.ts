/**
 * KEEP's AI players (docs/keep/design.md, 人が少ないうちの相手; src/keep/meta/bots.ts), checked on
 * the Worker's own handler over node:sqlite with migrations/ applied:
 *
 * - every bot's defence is one a player could place, and each bot is told apart (`bot`) and listed in keep_bots;
 * - with no people about, 相手を探す finds a bot, the nearest by trophies, and its attack is reported as anyone's;
 * - bots only top the nearest people up: with `VERSUS.near` people about, none is found;
 * - the bots' attacks while away are reckoned at the next look and once: none at the first look,
 *   at most `BOT.max`, none while shielded, none past the hours away, none with `VERSUS.near` people about;
 * - a bot taken off the list is taken out of the database with its matches and attacks, people's rows left as they were;
 * - with no server the browser finds the bots itself (`localRival()`): each in turn from the first, as the server stands its defence.
 *
 *   npx tsx scripts/keep-bots.ts
 */
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { handleKeep, publicId } from "../worker/keep";
import { ensureSchema } from "../worker/schema";
import { BOT, botDefence, botId, BOTS, botWins, localRival, type Bot } from "../src/keep/meta/bots";
import { BARRACKS, KINDS } from "../src/keep/sim/kinds";
import { SPOTS } from "../src/keep/sim/spots";
import { parseDefence, parseName, VERSUS, type Attacked, type Posted, type Rival } from "../src/keep/meta/versus";
import { SqliteD1 } from "./sqlite-d1";

const errors: string[] = [];
const check = (ok: boolean, what: string) => {
  if (!ok) errors.push(what);
};

const dir = new URL("../migrations/", import.meta.url);
const MIGRATIONS = readdirSync(dir)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((name) => ({ name, sql: readFileSync(new URL(name, dir), "utf8") }));

const HOUR = 3_600_000;
const light: Posted[] = [
  { spot: SPOTS[0].id, kind: "rifle", level: 1 },
  { spot: SPOTS[1].id, kind: "rifle", level: 1 },
];

// --- the bots as written
{
  const ids = new Set(BOTS.map((b) => botId(b.n)));
  check(ids.size === BOTS.length, "list: two bots share an id");
  for (const b of BOTS) {
    const d = botDefence(b);
    const room = d.reduce((n, s) => n + KINDS[s.kind].slots, 0);
    check(d.length > 0 && parseDefence(d)?.length === d.length && room <= BARRACKS.slots, `defence: ${b.name}'s is not one a player could place (${d.length} soldiers, ${room} room)`);
    check(parseName(b.name) === b.name, `name: ${b.name} is not a name the server keeps`);
    check(/^00000000-b070-4000-8000-[0-9a-f]{12}$/.test(botId(b.n)), `id: ${botId(b.n)} is no bot's id`);
  }
  check(BOTS.some((b) => b.trophies === 0), "list: no bot for a new player (0 trophies)");
  check(botWins(9, 9) === 0.5 && botWins(80, 0) === 0.85 && botWins(0, 80) === 0.15, "odds: an even fight is not even, or the odds pass 15% to 85%");
}

/** A fresh database, its handler with `bots`, a clock and fixed draws. */
async function world(bots: readonly Bot[] = BOTS) {
  const db = new SqliteD1(new DatabaseSync(":memory:"));
  await ensureSchema(db, MIGRATIONS);
  const w = {
    db,
    now: 1_800_000_000_000,
    bots,
    pick: (_n: number) => 0,
    draws: [] as number[],
    async call(who: string, method: string, path: string, body?: unknown) {
      const init: RequestInit = { method, headers: { authorization: `Bearer ${who}`, "content-type": "application/json" } };
      if (body !== undefined) init.body = JSON.stringify(body);
      const res = await handleKeep(new Request(`https://keep.test/api/keep/${path}`, init), { DB: w.db, KEEP_BOTS: w.bots }, w.now, w.pick, () => (w.draws.length ? w.draws.shift()! : 0.99));
      return { status: res.status, body: (await res.json()) as Record<string, unknown> };
    },
  };
  return w;
}
const player = (i: number) => `${i.toString(16).padStart(8, "0")}-1111-4111-8111-111111111111`;

// --- with no people about
{
  const w = await world();
  const A = player(1);
  await w.call(A, "PUT", "defence", { name: "新人", soldiers: light });
  const n = w.db.db.prepare("SELECT COUNT(*) AS n FROM keep_bots").get() as { n: number };
  check(n.n === BOTS.length, `seed: keep_bots holds ${n.n}, not ${BOTS.length}`);
  const r = await w.call(A, "POST", "match", {});
  const rival = r.body.rival as Rival;
  const nearest = [...BOTS].sort((a, b) => a.trophies - b.trophies)[0];
  check(r.status === 200 && rival?.bot === true && rival.id === botId(nearest.n), `match: a new player alone found ${JSON.stringify(r.body).slice(0, 200)}`);
  check(JSON.stringify(rival?.soldiers) === JSON.stringify(botDefence(nearest)), "match: the bot's defence is not as written");
  // Every draw of the list is a bot near the player.
  for (let i = 0; i < VERSUS.near; i++) {
    w.pick = () => i;
    const x = (await w.call(A, "POST", "match", {})).body.rival as Rival;
    check(!!x?.bot, `match: draw ${i} found no bot`);
  }
  // Attacking a bot is reported as on anyone: the attacker gains, the bot's core taken shields it.
  w.pick = () => 0;
  const m = (await w.call(A, "POST", "match", {})).body.rival as Rival;
  const rep = await w.call(A, "POST", "attacks", { defender: m.id, won: true, downs: 2, total: m.soldiers.length });
  check(rep.status === 200 && rep.body.trophies === VERSUS.win, `report: on a bot answered ${JSON.stringify(rep.body)}`);
  const again = (await w.call(A, "POST", "match", {})).body.rival as Rival;
  check(again?.id !== m.id, "report: a bot just attacked (shielded) was found again");
}

// --- bots top people up, and step back as people come
{
  const w = await world();
  const A = player(1);
  await w.call(A, "PUT", "defence", { name: "攻め手", soldiers: light });
  for (let i = 2; i <= 4; i++) await w.call(player(i), "PUT", "defence", { name: `人${i}`, soldiers: light });
  const people = await Promise.all([2, 3, 4].map((i) => publicId(player(i))));
  w.pick = () => 0;
  check(people.includes(((await w.call(A, "POST", "match", {})).body.rival as Rival)?.id), "fill: with three people about, the first drawn is not one of them");
  w.pick = (n) => n - 1;
  const last = (await w.call(A, "POST", "match", {})).body.rival as Rival;
  check(!!last?.bot, "fill: with three people about, the list was not topped up with bots");
  for (let i = 5; i < 5 + VERSUS.near; i++) await w.call(player(i), "PUT", "defence", { name: `人${i}`, soldiers: light });
  for (let i = 0; i < VERSUS.near; i++) {
    w.pick = () => i;
    check(!((await w.call(A, "POST", "match", {})).body.rival as Rival)?.bot, `fill: with ${VERSUS.near} people about, draw ${i} found a bot`);
  }
}

// --- the bots' attacks while away
{
  const w = await world();
  const A = player(1);
  await w.call(A, "PUT", "defence", { name: "留守", soldiers: light });
  const seen = async () => (await w.call(A, "GET", "me")).body;
  w.draws = Array(60).fill(0);
  check(((await seen()).attacked as Attacked[]).length === 0, "away: the first look met attacks");
  // Ten hours away, every draw 0: an attack each hour (0 < perHour) that takes the core (0 < odds),
  // the next one an hour on as the shield ends, until BOT.max.
  const start = w.now;
  w.now += 10 * HOUR + 60_000;
  w.draws = Array(60).fill(0);
  const back = await seen();
  const log = back.attacked as Attacked[];
  const first = [...BOTS].sort((a, b) => a.trophies - b.trophies)[0].name;
  check(log.length === BOT.max && log.every((a) => a.bot === true && a.won) && log.some((a) => a.by === first), `away: ten hours, all drawn, met ${JSON.stringify(log)}`);
  check(log.every((a) => a.at >= start && a.at < w.now), "away: an attack outside the hours away");
  const ats = log.map((a) => a.at).sort((a, b) => a - b);
  check(ats.every((at, i) => i === 0 || at - ats[i - 1] >= VERSUS.shieldMs), "away: a bot attacked through the shield a core taken gave");
  check(back.trophies === 0, `away: a core taken ${BOT.max} times left ${back.trophies} trophies`);
  // The same look again reckons nothing more.
  w.draws = Array(60).fill(0);
  check(((await seen()).attacked as Attacked[]).length === BOT.max, "away: a second look at once reckoned again");
  // Thirty hours on, the defence holds every time (the fourth draw of five, 0.99, is past the odds): BOT.max more.
  w.now += 30 * HOUR;
  w.draws = Array(200)
    .fill(0)
    .map((_, i) => (i % 5 === 3 ? 0.99 : 0));
  const later = await seen();
  const held = (later.attacked as Attacked[]).filter((a) => !a.won);
  check(held.length === BOT.max, `away: thirty hours, held every time, met ${held.length} held, not ${BOT.max}`);
  check(later.trophies === BOT.max * VERSUS.held, `away: held ${BOT.max} times, trophies ${later.trophies}`);
  const count = (later.attacked as Attacked[]).length;
  // No draw under perHour: no attack.
  w.now += 5 * HOUR;
  w.draws = Array(60).fill(0.99);
  check(((await seen()).attacked as Attacked[]).length === count, "away: an attack came with every draw past perHour");
  // Shielded the whole time away: no attack.
  w.db.db.prepare("UPDATE keep_players SET shield_until = ? WHERE id = ?").run(w.now + 10 * HOUR, await publicId(A));
  w.now += 5 * HOUR;
  w.draws = Array(60).fill(0);
  check(((await seen()).attacked as Attacked[]).length === count, "away: a bot attacked a shielded defence");
  w.db.db.prepare("UPDATE keep_players SET shield_until = 0 WHERE id = ?").run(await publicId(A));
  // A player with no defence placed is attacked by no one.
  const E = player(99);
  await w.call(E, "PUT", "defence", { name: "空", soldiers: [] });
  await w.call(E, "GET", "me");
  w.now += 5 * HOUR;
  w.draws = Array(60).fill(0);
  check(((await w.call(E, "GET", "me")).body.attacked as Attacked[]).length === 0, "away: an empty defence was attacked");
  // With VERSUS.near people about, the bots step back.
  for (let i = 2; i < 2 + VERSUS.near; i++) await w.call(player(i), "PUT", "defence", { name: `人${i}`, soldiers: light });
  w.now += 5 * HOUR;
  w.draws = Array(60).fill(0);
  check(((await seen()).attacked as Attacked[]).length === count, `away: with ${VERSUS.near} people about, bots attacked`);
}

// --- two looks at once reckon an hour once
{
  const w = await world();
  const A = player(1);
  await w.call(A, "PUT", "defence", { name: "同時", soldiers: light });
  await w.call(A, "GET", "me");
  w.now += 6 * HOUR;
  w.draws = Array(200).fill(0);
  const [a, b] = await Promise.all([w.call(A, "GET", "me"), w.call(A, "GET", "me")]);
  const n = (w.db.db.prepare("SELECT COUNT(*) AS n FROM keep_attacks WHERE defender = ?").get(await publicId(A)) as { n: number }).n;
  check(a.status === 200 && b.status === 200 && n === BOT.max, `race: two looks at once left ${n} attacks, not ${BOT.max}`);
}

// --- the bots' attacks come after one already on the record, which the page may have shown
{
  const w = await world();
  const [A, B] = [player(1), player(2)];
  await w.call(A, "PUT", "defence", { name: "見た後", soldiers: light });
  await w.call(B, "PUT", "defence", { name: "人の攻め", soldiers: light });
  await w.call(A, "GET", "me");
  w.now += HOUR / 2;
  const m = (await w.call(B, "POST", "match", {})).body.rival as Rival;
  await w.call(B, "POST", "attacks", { defender: m.id, won: false, downs: 0, total: m.soldiers.length });
  const human = w.now;
  w.now += 10 * HOUR;
  w.draws = Array(200).fill(0);
  const got = (await w.call(A, "GET", "me")).body.attacked as Attacked[];
  const bots = got.filter((a) => a.bot);
  check(m.id === (await publicId(A)) && bots.length === BOT.max && bots.every((a) => a.at > human), `order: bots' attacks at ${bots.map((a) => a.at - human).join(", ")} ms from a person's already seen`);
}

// --- a look whose writes fail leaves its hours to the next look
{
  const w = await world();
  const A = player(1);
  await w.call(A, "PUT", "defence", { name: "落ちる", soldiers: light });
  await w.call(A, "GET", "me");
  w.now += 6 * HOUR;
  const db = w.db;
  let fail = true;
  const writes = (st: Parameters<SqliteD1["batch"]>[0]) => st.some((x) => String((x as unknown as { sql: string }).sql).startsWith("INSERT INTO keep_attacks"));
  w.db = Object.assign(Object.create(db), { batch: (st: Parameters<SqliteD1["batch"]>[0]) => (fail && writes(st) ? ((fail = false), Promise.reject(new Error("down"))) : db.batch(st)) });
  w.draws = Array(200).fill(0);
  const broken = await w.call(A, "GET", "me");
  w.draws = Array(200).fill(0);
  await w.call(A, "GET", "me");
  const n = (db.db.prepare("SELECT COUNT(*) AS n FROM keep_attacks WHERE defender = ?").get(await publicId(A)) as { n: number }).n;
  check(broken.status === 503 && n === BOT.max, `retry: after a failed look (${broken.status}) the next left ${n} attacks, not ${BOT.max}`);
}

// --- taken off the list
{
  const w = await world();
  const A = player(1);
  await w.call(A, "PUT", "defence", { name: "残る人", soldiers: light });
  await w.call(A, "GET", "me");
  w.now += 3 * HOUR;
  w.draws = Array(60).fill(0);
  await w.call(A, "GET", "me");
  const m = (await w.call(A, "POST", "match", {})).body.rival as Rival;
  await w.call(A, "POST", "attacks", { defender: m.id, won: false, downs: 0, total: m.soldiers.length });
  const before = w.db.db.prepare("SELECT trophies FROM keep_players WHERE id = ?").get(await publicId(A)) as { trophies: number };
  // A new deploy is a new isolate: the same database behind a new handle, the list rewritten.
  const renamed = BOTS.map((b) => (b.n === 1 ? { ...b, name: "改名した番兵" } : b));
  const again = { ...w, db: new SqliteD1(w.db.db), bots: renamed };
  w.db = again.db;
  w.bots = renamed;
  await w.call(A, "GET", "me");
  const one = w.db.db.prepare("SELECT name, trophies FROM keep_players WHERE id = ?").get(botId(1)) as { name: string; trophies: number };
  check(one?.name === "改名した番兵", `rename: the bot is named ${one?.name}`);
  w.db = new SqliteD1(w.db.db);
  w.bots = [];
  await w.call(A, "GET", "me");
  const left = (sql: string) => (w.db.db.prepare(sql).get() as { n: number }).n;
  check(left("SELECT COUNT(*) AS n FROM keep_bots") === 0 && left("SELECT COUNT(*) AS n FROM keep_players WHERE id LIKE '00000000-b070-%'") === 0, "remove: bots left in the tables");
  check(left("SELECT COUNT(*) AS n FROM keep_attacks WHERE attacker LIKE '00000000-b070-%' OR defender LIKE '00000000-b070-%'") === 0, "remove: the bots' attacks left");
  check(left("SELECT COUNT(*) AS n FROM keep_matches WHERE defender LIKE '00000000-b070-%'") === 0, "remove: matches with bots left");
  const after = w.db.db.prepare("SELECT trophies FROM keep_players WHERE id = ?").get(await publicId(A)) as { trophies: number };
  check(after?.trophies === before.trophies, `remove: a person's trophies went ${before.trophies} → ${after?.trophies}`);
  check(((await w.call(A, "POST", "match", {})).body.error as string) === "no-rival", "remove: a bot was still found");
}

// With no server, 相手を探す finds the bots in the browser: the first, then each after the one skipped, round again.
{
  const first = localRival();
  check(first !== "none" && first.id === botId(BOTS[0].n) && first.bot === true, `local: the first opponent is ${JSON.stringify(first)}`);
  let r = first, n = 0;
  const met = new Set<string>();
  do {
    if (r === "none") break;
    met.add(r.id);
    check(JSON.stringify(r.soldiers) === JSON.stringify(botDefence(BOTS.find((b) => botId(b.n) === r.id)!)), `local: ${r.name}'s defence is not the server's`);
    r = localRival(r.id);
  } while (r !== "none" && r.id !== first.id && ++n < 100);
  check(met.size === BOTS.length, `local: 次へ went through ${met.size} of ${BOTS.length} bots`);
}

console.log(`keep bots: ${errors.length ? errors.length + " wrong" : "すべて規則どおり"}`);
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
