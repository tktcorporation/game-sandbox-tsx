import { problem, total } from "./base.js";
import { districts } from "./districts.js";
import { available, beaten, rank } from "./league.js";
import { cost, sites } from "./raid.js";

const lanes = ["西", "中央", "東"];
const names = { Sentinel: "歩哨", Bastion: "重装機", Wisp: "偵察機", Hound: "追跡機", Anchor: "固定設備" };
const types = Object.keys(names);
const lane = (e) => (e.x < -11 ? 0 : e.x > 11 ? 2 : 1);
const near = (e) => Math.hypot(e.x - sites[2].x, e.z - sites[2].z) <= 8;
const key = (t) => t.id || t.key;
const valid = (specs) =>
  Array.isArray(specs) &&
  specs.length &&
  specs.every((e) => e && Object.hasOwn(cost, e.type)) &&
  !problem(specs);

// The three groups carry equal weight, regardless of their number of bins.
function profile(specs) {
  const budget = total(specs);
  const share = (test) => total(specs.filter(test)) / budget;
  return [
    lanes.map((_, i) => share((e) => lane(e) === i)),
    [share(near)],
    types.map((type) => specs.filter((e) => e.type === type).length / specs.length),
  ];
}
function difference(a, b) {
  return (
    a.reduce(
      (sum, group, i) => sum + group.reduce((d, v, j) => d + Math.abs(v - b[i][j]), 0) / group.length,
      0,
    ) / a.length
  );
}
function hint(row, previous) {
  const { specs } = row.target;
  if (previous && row.delta > 0) {
    const labels = [...lanes, "コア周辺", ...Object.values(names)];
    const before = previous.flat();
    const changes = row.shape.flat().map((v, i) => v - before[i]);
    const index = changes.indexOf(Math.max(...changes));
    if (changes[index] > 0.001) return "前回より" + labels[index] + "の比重が高い";
    if (changes[3] < 0) return "前回よりコア周辺の比重が低い";
  }
  const zone = row.shape[0].indexOf(Math.max(...row.shape[0]));
  const group = specs.filter((e) => lane(e) === zone);
  const main = group.reduce((a, b) => (cost[a.type] >= cost[b.type] ? a : b));
  const count = group.filter((e) => e.type === main.type).length;
  return lanes[zone] + "に" + names[main.type] + "が" + count + (main.type === "Anchor" ? "基" : "機");
}

// The server normally returns one public version per other author. Discard stale
// snapshots before checking visibility so an older version cannot reappear.
function candidates(db, targets) {
  const rows = new Map();
  for (const t of targets) {
    if (!t || t.test || !key(t)) continue;
    if (t.id && (!Number.isSafeInteger(t.version) || t.version < 1)) continue;
    const old = rows.get(key(t));
    if (!old || old.version < t.version) rows.set(key(t), t);
  }
  return [...rows.values()].filter(
    (t) =>
      !t.self &&
      t.public !== false &&
      t.published !== false &&
      !t.private &&
      (!t.id ||
        (t.id !== db.id && t.id !== db.publicId && (!db.recent?.includes(t.id) || t.practice === false))) &&
      (t.mapVersion ?? t.terrainVersion ?? 1) === 1 &&
      available(db, t) &&
      valid(t.specs),
  );
}

// A base chosen in the league opens whatever its rating: the league lists every public base, and the
// rating band only draws the recommended three. Both the league's check and the candidate list use this.
export function chosen(db, target) {
  return picks({ ...db, attack: undefined }, [target])[0];
}
export function picks(db, targets, seen = []) {
  const records = (db.records || []).filter((r) => !r.test && !r.practice);
  const previous = valid(records[0]?.specs) ? profile(records[0].specs) : null;
  const reset = records.length >= 3 && records.slice(0, 3).every((r) => r.win === false);
  const tier = rank(db).tier;
  // Cost is a fallback for missing ratings, never an adjustment to a measured gap.
  const baseline = previous ? total(records[0].specs) : total(districts[3 * tier].specs);
  const history = seen.slice(-6);
  const pool = candidates(db, targets)
    .map((target) => {
      const shape = profile(target.specs);
      const age = history.lastIndexOf(key(target));
      const priority = target.id ? (target.practice ? 2 : 0) : beaten(db, target) ? 3 : 1;
      return {
        target,
        gap:
          target.id &&
          !target.cpu &&
          !target.practice &&
          Number.isFinite(db.attack) &&
          Number.isFinite(target.rating)
            ? target.rating - db.attack
            : null,
        shape,
        budget: total(target.specs),
        delta: previous ? difference(shape, previous) : 0,
        order: priority + (age < 0 ? 0 : age < history.length - 3 ? 4 : 8),
      };
    })
    .filter((r) => r.gap === null || (r.gap >= -200 && r.gap <= 250));
  const slots = [];
  function assign(i, row, label) {
    if (!row) return;
    slots[i] = { target: row.target, label, hint: hint(row, i === 2 ? previous : null) };
    pool.splice(pool.indexOf(row), 1);
  }

  // Prefer an unseen slate. Within that slate reserve the scarce challenge
  // slot before widening the peer band. Above +200 only challenge fits.
  // Keep opponents within ±150 available for the contrasting layout slot.
  pool.sort((a, b) => a.order - b.order);
  const cutoff = pool[Math.min(pool.length, 3) - 1]?.order;
  function rated(min, max, compare) {
    return pool
      .filter((r) => r.order <= cutoff && r.gap !== null && r.gap >= min && r.gap <= max)
      .sort((a, b) => a.order - b.order || compare(a, b))[0];
  }
  if (reset) {
    const easier = rated(-150, -50, (a, b) => Math.abs(a.gap + 100) - Math.abs(b.gap + 100));
    const training = pool
      .filter((r) => !r.target.id)
      .sort((a, b) => a.target.tier - b.target.tier || a.order - b.order || a.budget - b.budget)[0];
    assign(0, easier || training, "立て直し");
  }
  const closest = (a, b) => Math.abs(a.gap) - Math.abs(b.gap);
  const keepVariety = (a, b) => Number(Math.abs(a.gap) <= 150) - Number(Math.abs(b.gap) <= 150);
  if (!slots[0]) assign(0, rated(-100, 100, closest), "同格");
  assign(
    1,
    rated(
      101,
      250,
      (a, b) =>
        Number(a.gap <= 200) - Number(b.gap <= 200) ||
        keepVariety(a, b) ||
        a.delta - b.delta ||
        a.gap - b.gap,
    ),
    "挑戦",
  );
  if (!slots[0])
    assign(
      0,
      rated(-200, 200, (a, b) => keepVariety(a, b) || closest(a, b)),
      "近いレート",
    );
  const different = rated(-150, 150, (a, b) => b.delta - a.delta || closest(a, b));
  if (different) assign(2, different, different.delta ? "別の守り方" : "別の拠点");

  // Fill missing slots with other nearby players, then unlocked AI. Do not
  // mislabel a close opponent as higher-rated when no challenge is available.
  const choices = pool.filter((r) => r.gap === null || Math.abs(r.gap) <= 200);
  choices.sort((a, b) => a.order - b.order || Math.abs(a.budget - baseline) - Math.abs(b.budget - baseline));
  const last = choices[2 - slots.filter(Boolean).length];
  if (!slots[2] && last) {
    const alternate = choices
      .filter((r) => r.order === last.order && (r.gap === null || Math.abs(r.gap) <= 150))
      .reduce(
        (best, r) => (!best || r.delta > best.delta || (r.delta === best.delta && r === last) ? r : best),
        null,
      );
    if (alternate) {
      assign(2, alternate, alternate.delta ? "別の守り方" : "別の拠点");
      choices.splice(choices.indexOf(alternate), 1);
    }
  }
  if (!slots[0]) assign(0, choices.shift(), "おすすめ");
  choices.sort((a, b) => a.order - b.order || b.budget - a.budget);
  if (!slots[1]) {
    const other = choices.shift();
    assign(1, other, other?.gap === null ? "挑戦" : "近いレート");
  }
  if (!slots[2]) assign(2, choices.shift(), "別の拠点");
  return slots.filter(Boolean);
}

// One search yields an ordered, immutable set of opponents. Exhaust eligible
// owners before offering districts. A practice rematch is always deliberate.
export function rotation(db, targets, seen = [], exclude, random = Math.random) {
  const allowed = candidates(db, targets).filter((t) => key(t) !== exclude);
  const pool = allowed.filter((t) => !t.practice);
  // Everything left is on cooldown, so the cooldown must not empty the practice offer too.
  if (!pool.length) {
    const open = { ...db, recent: [] };
    return picks(
      open,
      candidates(open, targets).filter((t) => t.cpu && t.practice && key(t) !== exclude),
      seen,
    );
  }
  const queue = [];
  const used = new Set();
  for (const publicBase of [true, false]) {
    if (!publicBase && queue.length >= 3) break;
    const group = pool.filter((t) => !!t.id === publicBase);
    while (true) {
      const batch = picks(
        db,
        group.filter((t) => !used.has(key(t))),
        seen,
      );
      if (!batch.length) break;
      for (const row of batch) {
        if (!publicBase && queue.length === 3) break;
        queue.push(row);
        used.add(key(row.target));
      }
      if (!publicBase) break;
    }
  }
  // Weight each eligible author four times as much as a reserve. Draw
  // without replacement and keep this exact order until explicit refresh.
  const online = queue.filter((row) => row.target.id);
  const drawn = [];
  while (online.length) {
    const weights = online.map(({ target }) => {
      const gap = Math.abs((target.rating ?? db.attack) - db.attack);
      const weight = target.cpu ? 1 : gap > 150 ? 2 : 4;
      return seen.includes(target.id) && online.some((row) => !seen.includes(row.target.id)) ? 0 : weight;
    });
    let draw = random() * weights.reduce((a, b) => a + b, 0);
    const i = weights.findIndex((w) => (draw -= w) < 0);
    drawn.push(...online.splice(i, 1));
  }
  return drawn.concat(queue.filter((row) => !row.target.id));
}
