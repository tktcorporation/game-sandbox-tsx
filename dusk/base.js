import { award, remember, restoreCareer } from "./league.js";
import { valid } from "./map.js";
import { cost, presets } from "./raid.js";
export const total = (specs) => specs.reduce((n, e) => n + cost[e.type], 0);
export function problem(specs) {
  if (!Array.isArray(specs) || specs.length > 10 || total(specs) > 20) return "防衛コストは20までです";
  let inner = 0;
  const counts = {};
  for (const e of specs) {
    if (
      !Object.hasOwn(cost, e.type) ||
      !Number.isFinite(e.yaw) ||
      !Number.isInteger(e.level) ||
      e.level < 1 ||
      e.level > 3 ||
      !Number.isFinite(e.patrol) ||
      e.patrol < 0 ||
      e.patrol > 6
    )
      return "機体の設定を確認してください";
    counts[e.type] = (counts[e.type] || 0) + 1;
    if (counts[e.type] > (e.type === "Anchor" ? 2 : 3)) return "同型は3機、Anchorは2基までです";
    if (!valid(e.x, e.z, 0.81) || Math.max(Math.abs(e.x), Math.abs(e.z)) > 38 || e.z > 21)
      return "建物・侵入口から離してください";
    if (specs.some((f) => e !== f && Math.hypot(f.x - e.x, f.z - e.z) < 2))
      return "機体同士は2m以上離してください";
    if (Math.hypot(e.x, e.z + 30) <= 8) inner += cost[e.type];
  }
  return inner > 8 ? "コアから8m以内はコスト8までです" : "";
}
const key = "keep.dusk.1";
export function load() {
  const levels = Object.fromEntries(Object.keys(cost).map((k) => [k, 1]));
  const base = {
    levels,
    training: {},
    victories: {},
    credits: 300,
    rating: 1000,
    records: [],
    version: 0,
    queue: [],
    specs: presets[0].map((s) => ({ ...s })),
    settings: {
      sens: 1,
      aim: 0.65,
      assist: 2,
      fov: 104,
      shake: 0.7,
      quality: 2,
      invert: false,
      music: 0.32,
      ambient: 0.45,
      sfx: 0.7,
      ui: 0.5,
      bind: {},
    },
  };
  try {
    const old = JSON.parse(localStorage.getItem(key));
    if (old && !problem(old.specs) && Array.isArray(old.records))
      return {
        ...base,
        ...old,
        victories: restoreCareer(old),
        settings: { ...base.settings, ...old.settings },
      };
  } catch {
    base.unsaved = true;
  }
  return base;
}
export function save(db) {
  try {
    db.unsaved = false;
    localStorage.setItem(key, JSON.stringify(db));
    return true;
  } catch {
    db.unsaved = true;
    return false;
  }
}
export function upgrade(db, type) {
  const level = db.levels[type],
    price = level * 100;
  if (level >= 3 || db.credits < price) return false;
  db.credits -= price;
  db.levels[type]++;
  // Changes to a published layout always require an explicit publish.
  const layout = db.draft ?? (db.version ? structuredClone(db.specs) : db.specs);
  layout.filter((s) => s.type === type).forEach((s) => (s.level = db.levels[type]));
  if (db.version) db.draft = layout;
  save(db);
  return true;
}
export function settle(db, g, target) {
  if (g.record) return g.record;
  const { entry, p, t, a, b, core, path, events } = g,
    win = g.end === "win";
  const journey = award(db, target, win);
  remember(db, target);
  const earned = target.test
    ? 0
    : Math.round(
        (win ? 100 + Math.max(0, (g.limit ?? 150) - t) * 0.5 : 0) +
          20 * (+a + +b) +
          10 * Math.min(4, p.kills || 0) +
          25 * +g.reached,
      );
  // Clearing the same defense is still useful practice, but the next
  // undefeated base offers a better return on both wins and losses.
  const reward = journey?.repeat ? Math.round(earned * 0.35) : earned;
  const record = {
    id: crypto.randomUUID(),
    entry,
    win,
    time: Math.round(t),
    ...(g.rules >= 4 ? { rules: g.rules, front: g.front, limit: g.limit } : {}),
    ...(g.drill ? { drill: true } : {}),
    kills: p.kills || 0,
    accuracy: Math.round((100 * (p.hits || 0)) / (p.shots || 1)),
    reward,
    path,
    events,
    units: g.enemies.slice(0, target.specs.length).map((e) => ({ type: e.type, dead: e.hp <= 0, dealt: e.dealt })),
    specs: target.specs,
    a,
    b,
    core,
  };
  g.record = journey ? { ...record, journey } : record;
  db.records.unshift({
    ...g.record,
    test: !!target.test,
    practice: !!target.practice,
    name: target.name,
    cause: g.end,
  });
  db.records.length = Math.min(20, db.records.length);
  if (!target.test) {
    db.credits += reward;
    if (target.id) {
      db.rating = Math.max(0, db.rating + (win ? 12 : -7));
      db.queue.push({ id: target.id, version: target.version, record });
    }
  }
  save(db);
  return g.record;
}
