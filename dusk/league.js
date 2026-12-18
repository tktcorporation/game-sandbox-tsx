import { districts, originals } from "./districts.js";

export const leagues = [
  { name: "ブロンズ", at: 0, prize: 10, color: "#e69b6a" },
  { name: "シルバー", at: 20, prize: 15, color: "#c8deed" },
  { name: "ゴールド", at: 50, prize: 20, color: "#ffd471" },
  { name: "プラチナ", at: 90, prize: 25, color: "#70efdf" },
];
export const trophy =
  '<svg class="cup" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h12v5c0 5-3 8-6 8S6 13 6 8zM6 5H2q0 7 6 7m10-7h4q0 7-6 7m-4 4v5m-5 0h10"/><path d="m12 6 2.1 3-2.1 3-2.1-3z" fill="currentColor" stroke="none"/></svg>';
const id = (t) => (t?.test ? null : t?.id ? "player-" + t.id : t?.key);
export function beaten(db, t) {
  return !!db.victories?.[id(t)];
}
export function prize(t) {
  return t.id ? 10 : leagues[t.tier]?.prize || 0;
}
export function rank(db) {
  const total = Object.values(db.victories || {}).reduce((s, n) => s + n, 0);
  return progression(total);
}
export function progression(total) {
  const tier = leagues.findLastIndex((l) => total >= l.at);
  const next = leagues[tier + 1];
  return {
    total,
    tier,
    league: leagues[tier].name,
    nextAt: next?.at ?? null,
    nextLeague: next?.name ?? null,
  };
}
export function restoreCareer(old) {
  const victories = {};
  if (old.victories) {
    for (const [key, value] of Object.entries(old.victories)) {
      if (
        (key.startsWith("player-") || districts.some((t) => t.key === key)) &&
        Number.isInteger(value) &&
        value > 0 &&
        value <= 25
      )
        victories[key] = value;
    }
  } else {
    for (const row of old.records) {
      if (!row?.win || row.test) continue;
      const target = [...districts, ...originals].find(
        (t) => t.name === row.name && JSON.stringify(t.specs) === JSON.stringify(row.specs),
      );
      if (target) victories[target.key] = prize(target);
    }
  }
  return victories;
}
export function award(db, t, win) {
  const key = id(t);
  if (!key) return;
  const before = rank(db),
    repeat = beaten(db, t);
  const gain = win && !repeat ? prize(t) : 0;
  if (gain) db.victories[key] = gain;
  const after = rank(db);
  return {
    ...after,
    gain,
    first: gain > 0,
    repeat,
    unlocked: after.tier > before.tier ? after.league : null,
  };
}
export function available(db, t) {
  return t.test || !!t.id || t.tier <= rank(db).tier || beaten(db, t);
}
// Rotate instead of dropping the player back at the first district after every visit.
export function recommend(db, targets, previous) {
  const last = previous ? id(previous) : db.lastTarget;
  const pos = targets.findIndex((t) => id(t) === last);
  const ordered = targets.slice(pos + 1).concat(targets.slice(0, pos + 1));
  const choices = ordered.filter((t) => available(db, t) && id(t) !== last);
  const fresh = choices.filter((t) => !beaten(db, t));
  const top = rank(db).tier;
  return fresh.find((t) => t.tier === top) || fresh[0] || choices[0] || targets[0];
}
export function remember(db, t) {
  if (id(t)) db.lastTarget = id(t);
}
