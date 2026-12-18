import { motion } from "./move.js";
import { tuning } from "./sim.js";

// Training changes timings only. Use the same numbers for the menu and
// the raid snapshot, keeping dash speed, treatment amount and shield cap fixed.
const timings = {
  dash: [motion.recharge, 4.75, 4.5],
  med: [tuning.healTime, 1.2, 1.05],
  shield: [4, 3.7, 3.4],
};
function course(key, name, description) {
  return {
    key,
    name,
    description,
    prices: [150, 350],
    effects: timings[key].map((s) => s.toFixed(2) + " 秒"),
  };
}
export const courses = [
  course("dash", "機動訓練", "加速を再使用できるまでの時間"),
  course("med", "応急処置", "治療に必要な長押し時間"),
  course("shield", "シールド制御", "被弾からシールド回復開始までの時間"),
];

function level(training, key) {
  const n = training?.[key];
  return n === 1 || n === 2 ? n : 0;
}

export function train(db, key) {
  const item = courses.find((c) => c.key === key);
  if (!item) return false;
  const current = level(db.training, key);
  const price = item.prices[current];
  if (!price || !Number.isFinite(db.credits) || db.credits < price) return false;
  db.training = { ...db.training, [key]: current + 1 };
  db.credits -= price;
  return true;
}

export function equip(p, training) {
  p.dashCooldown = timings.dash[level(training, "dash")];
  p.treatmentRate = tuning.healTime / timings.med[level(training, "med")];
  p.shieldLead = timings.shield[0] - timings.shield[level(training, "shield")];
}

// Choose the nearest attainable upgrade in this wallet only.
export function goal(wallet) {
  if (!Number.isFinite(wallet?.credits)) return;
  const choices = courses.map(c => {
    const n = level(wallet.training, c.key);
    const price = c.prices[n];
    if (!price) return;
    const left = price - wallet.credits;
    return {key:c.key, price, label:c.name + " Lv." + (n+1) +
      (left > 0 ? " まであと " + left + " CR" : " に強化可能")};
  });
  return choices.filter(Boolean).sort((a,b) => a.price-b.price)[0];
}
