/**
 * KEEP's attacks on other players' defences (docs/keep/design.md, 他の人の守りを攻める), checked on
 * the Worker's own handler over node:sqlite with migrations/ applied:
 *
 * - a defence is kept as sent, and one the game could not stand (a post twice, past the barracks'
 *   room, a level past the top) is refused;
 * - the opponent found is never the player, is among the nearest by trophies, and its defence is the
 *   snapshot as it stood when found: a change after that does not reach a report;
 * - a report needs an opponent found for that attacker, once; trophies move by the outcome, never
 *   below 0, and a taken core shields the defender from being found;
 * - the defender reads the attack with the attacker's name;
 * - without a database every route answers 202 `no-database`.
 *
 *   npx tsx scripts/keep-versus.ts
 */
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { handleApi, type ApiEnv } from "../worker/api";
import { handleKeep, publicId } from "../worker/keep";
import { BARRACKS } from "../src/keep/sim/kinds";
import { SPOTS } from "../src/keep/sim/spots";
import { parseDefence, rivalLayout, rivalStars, VERSUS, type Attacked, type Posted, type Rival } from "../src/keep/meta/versus";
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
// No AI players here: these are the rules among people (scripts/keep-bots.ts checks the bots).
const env: ApiEnv = { DB: new SqliteD1(new DatabaseSync(":memory:")), MIGRATIONS, KEEP_BOTS: [] };

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";
const D = "44444444-4444-4444-8444-444444444444";
// What other players see of each: the public id, never the secret sent as the bearer.
const [PA, PB, PC, PD] = await Promise.all([A, B, C, D].map(publicId));
let now = 1_800_000_000_000;

async function call(who: string, method: string, path: string, body?: unknown, e: ApiEnv = env) {
  const init: RequestInit = { method, headers: { authorization: `Bearer ${who}`, "content-type": "application/json" } };
  if (body !== undefined) init.body = JSON.stringify(body);
  const req = new Request(`https://keep.test/api/keep/${path}`, init);
  // The opponent is drawn at random among the nearest: the checks draw the nearest, so they read the same every run.
  const res = path === "match" && e.DB ? await handleKeep(req, e, now, () => 0) : await handleApi(req, e, now);
  return { status: res?.status ?? 0, body: (await res?.json()) as Record<string, unknown> };
}

const light: Posted[] = [
  { spot: SPOTS[0].id, kind: "rifle", level: 1 },
  { spot: SPOTS[1].id, kind: "rifle", level: 1 },
];
const heavy: Posted[] = [
  { spot: SPOTS[3].id, kind: "heavy", level: 5 },
  { spot: SPOTS[4].id, kind: "sniper", level: 5 },
  { spot: SPOTS[6].id, kind: "heavy", level: 4 },
];

// --- what a defence may be
check(parseDefence(light)?.length === 2, "parse: a plain defence was refused");
check(parseDefence([...light, light[0]]) === null, "parse: a post twice was taken");
check(parseDefence([{ ...light[0], level: 6 }]) === null, "parse: a level past the top was taken");
check(parseDefence([{ ...light[0], kind: "tank" }]) === null, "parse: an unknown kind was taken");
const crowd = SPOTS.slice(3, 3 + BARRACKS.slots / 2 + 1).map((s) => ({ spot: s.id, kind: "heavy" as const, level: 1 }));
check(parseDefence(crowd) === null, "parse: a defence past the barracks' room was taken");
check(rivalStars(light) === 1 && rivalStars(heavy) === 2, `stars: light ${rivalStars(light)}, heavy ${rivalStars(heavy)}`);

// --- without a database
{
  const r = await call(A, "POST", "match", {}, {});
  check(r.status === 202 && r.body.error === "no-database", `no database: match answered ${r.status} ${JSON.stringify(r.body)}`);
}
check((await call("not-a-uuid", "GET", "me")).status === 401, "auth: a bad id was let in");
check((await call(A, "GET", "match")).status === 405, "method: GET on match was let in");
check((await call(A, "POST", "match", {})).body.error === "unknown-player", "match: a player with no defence found an opponent");

// --- defences kept
for (const [who, name, soldiers] of [
  [A, "攻め手", light],
  [B, "守り手", heavy],
  [C, "遠い人", light],
] as const) {
  const r = await call(who, "PUT", "defence", { name, soldiers });
  check(r.status === 200, `defence: ${name}'s answered ${r.status} ${JSON.stringify(r.body)}`);
}
check((await call(D, "PUT", "defence", { name: "", soldiers: light })).status === 400, "defence: an empty name was taken");
check((await call(D, "PUT", "defence", { name: "x", soldiers: crowd })).status === 400, "defence: one past the barracks' room was taken");
// C far off by trophies, so B is the nearest to A.
(env.DB as SqliteD1).db.prepare("UPDATE keep_players SET trophies = 500 WHERE id = ?").run(PC);

// --- the opponent found
const found = await call(A, "POST", "match", {}, env);
const rival = found.body.rival as Rival;
check(found.status === 200 && rival?.id === PB, `match: found ${JSON.stringify(found.body)}`);
check(JSON.stringify(rival?.soldiers) === JSON.stringify(heavy), "match: the defence found is not the one kept");
check(rivalLayout(rival).soldiers.length === 3 && rivalLayout(rival).soldiers[0].level === 5, "match: the layout to attack lost a soldier or its level");
const skipped = await call(A, "POST", "match", { skip: PB });
check((skipped.body.rival as Rival)?.id === PC, `match: 次の相手 found ${JSON.stringify(skipped.body)}`);
for (let i = 0; i < 5; i++) check(((await call(A, "POST", "match", {})).body.rival as Rival)?.id !== PA, "match: found the player");

// B changes their defence after being found: the attack plays what was found (the client keeps it).
await call(B, "PUT", "defence", { name: "守り手", soldiers: light });

// --- the report
check((await call(A, "POST", "attacks", { defender: PD, won: true, downs: 1, total: 2 })).status === 409, "report: an opponent never found was taken");
check((await call(A, "POST", "attacks", { defender: PB, won: true, downs: 3, total: 2 })).status === 400, "report: more downs than soldiers was taken");
now += 60_000;
const rep = await call(A, "POST", "attacks", { defender: PB, won: true, downs: 2, total: 2 });
check(rep.status === 200 && rep.body.trophies === VERSUS.win && rep.body.delta === VERSUS.win, `report: answered ${JSON.stringify(rep.body)}`);
check((await call(A, "POST", "attacks", { defender: PB, won: true, downs: 2, total: 2 })).status === 409, "report: the same opponent was reported twice");
const b = await call(B, "GET", "me");
const log = b.body.attacked as Attacked[];
check(b.body.trophies === 0, `trophies: the defender has ${b.body.trophies}, not 0 (never below)`);
check(log?.length === 1 && log[0].by === "攻め手" && log[0].won && log[0].delta === -VERSUS.lost, `log: the defender read ${JSON.stringify(log)}`);
check((b.body.shield as number) > now, "shield: a taken core gave no shield");
// B shielded and A's recent target: A finds C; D (no defence kept) finds no one but A, B shielded.
const after = await call(A, "POST", "match", {});
check((after.body.rival as Rival)?.id === PC, `shield: after the core was taken A found ${JSON.stringify(after.body)}`);
await call(D, "PUT", "defence", { name: "新人", soldiers: light });
for (let i = 0; i < 6; i++) {
  const r = await call(D, "POST", "match", {});
  check((r.body.rival as Rival)?.id !== PB, "shield: a shielded defence was found");
}
// A failed attack on C: A loses VERSUS.lose, C wins VERSUS.held, no shield.
await call(A, "POST", "match", { skip: PB });
const lost = await call(A, "POST", "attacks", { defender: PC, won: false, downs: 0, total: 2 });
check(lost.body.trophies === VERSUS.win - VERSUS.lose, `report: a lost attack left ${lost.body.trophies}`);
const c = await call(C, "GET", "me");
check(c.body.trophies === 500 + VERSUS.held && c.body.shield === 0, `report: the defender who held has ${JSON.stringify(c.body)}`);
// An hour on, the shield is gone and B is found again.
now += VERSUS.shieldMs + 1;
const again = (await call(D, "POST", "match", { skip: PC })).body.rival as Rival;
check(again?.id === PB, `shield: an hour on, D (0 trophies) found ${again?.id}, not B (0 trophies)`);
// A report past matchMs is refused.
await call(D, "POST", "match", { skip: PC });
now += VERSUS.matchMs + 1;
check((await call(D, "POST", "attacks", { defender: PB, won: true, downs: 1, total: 2 })).status === 409, "report: one past the match's time was taken");

// The id an opponent is shown as is no key: as a bearer it names another player, not them.
{
  const r = await call(PB, "PUT", "defence", { name: "なりすまし", soldiers: light });
  const kept = (env.DB as SqliteD1).db.prepare("SELECT name FROM keep_players WHERE id = ?").get(PB) as { name: string } | undefined;
  check(r.status === 200 && kept?.name === "守り手", `public id: sent as the bearer it changed B (${kept?.name})`);
  const ids = ((env.DB as SqliteD1).db.prepare("SELECT id FROM keep_players").all() as { id: string }[]).map((x) => x.id);
  check(![A, B, C, D].some((x) => ids.includes(x)), "public id: a secret id is kept in the table");
}

// Two reports of one match at once: one is taken, the other changes nothing.
{
  now += VERSUS.shieldMs + 1;
  await call(A, "PUT", "defence", { name: "攻め手", soldiers: light });
  (env.DB as SqliteD1).db.prepare("UPDATE keep_players SET trophies = 100 WHERE id IN (?, ?)").run(PA, PC);
  const m = (await call(A, "POST", "match", { skip: PB })).body.rival as Rival;
  const before = (await call(A, "GET", "me")).body.trophies as number;
  // Both reach the database before either's batch runs, as two requests in flight do.
  const db = env.DB as SqliteD1;
  const waiting: (() => void)[] = [];
  // Only a report's batch is held (it opens on the attacker's trophies); the bots' own (worker/keep.ts ensureBots()) passes.
  const report = (st: Parameters<SqliteD1["batch"]>[0]) => String((st[0] as unknown as { sql: string }).sql).startsWith("UPDATE keep_players SET trophies");
  const hold = (st: Parameters<SqliteD1["batch"]>[0]) => new Promise<void>((go) => (waiting.push(go), waiting.length === 2 && waiting.forEach((g) => g()))).then(() => db.batch(st));
  const gate: ApiEnv = { ...env, DB: Object.assign(Object.create(db), { batch: (st: Parameters<SqliteD1["batch"]>[0]) => (report(st) ? hold(st) : db.batch(st)) }) };
  const both = await Promise.all([0, 1].map(() => call(A, "POST", "attacks", { defender: m?.id, won: true, downs: 1, total: 2 }, gate)));
  const after = (await call(A, "GET", "me")).body.trophies as number;
  check(both.filter((r) => r.status === 200).length === 1 && both.some((r) => r.status === 409), `race: two reports of one match answered ${both.map((r) => r.status)}`);
  check(after === before + VERSUS.win, `race: the attacker went ${before} → ${after}, not +${VERSUS.win} once`);
}

// A draw past the nearest is held to those found.
{
  const r = await handleKeep(new Request("https://keep.test/api/keep/match", { method: "POST", headers: { authorization: `Bearer ${D}` }, body: "{}" }), env, now, () => 99);
  check(r.status === 200 && !!((await r.json()) as { rival?: Rival }).rival, "pick: a draw past the list found no one");
}

console.log(`keep versus: ${errors.length ? errors.length + " wrong" : "すべて規則どおり"}`);
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
