import { KINDS, type Kind } from "../sim/kinds";
import { cannotUpgrade, KIND_ORDER, kindAt, UPGRADE, upgradeCost, type Profile } from "../meta/profile";
import type { TroopCardData } from "../ui";

/*
 * The barracks' cards (docs/keep/design.md, 育てる): a kind each, its level, what the next level
 * gives as was → now, what it costs and takes, and the button. The kind being raised shows its bar
 * and the time left in place of the cost; while it trains the other buttons are out. This file
 * only says what each card holds: the card itself is the library's (troopCard, docs/keep/ui).
 */

/** "4分12秒", "2時間5分": minutes and seconds under an hour, hours and minutes past it. */
export function timeLeft(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  if (s >= 3600) return `${Math.floor(s / 3600)}時間${Math.floor((s % 3600) / 60)}分`;
  return `${Math.floor(s / 60)}分${String(s % 60).padStart(2, "0")}秒`;
}

const span = (minutes: number) => (minutes >= 60 ? `${minutes / 60}時間` : `${minutes}分`);

/** What kind `k`'s card holds now; its button's press is the screen's. */
export function troopData(p: Profile, k: Kind, now: number): TroopCardData {
  const lv = p.levels[k];
  const training = p.up?.kind === k ? p.up : null;
  const next = training ? training.to : lv + 1;
  const top = lv >= UPGRADE.max;
  const a = kindAt(k, lv), b = top ? null : kindAt(k, next);
  const why = cannotUpgrade(p, k);
  const gauges = [{ name: "体力", was: a.hp, now: b && b.hp }];
  if (a.dmg) gauges.push({ name: "火力", was: a.dmg, now: b && b.dmg });
  const d: TroopCardData = { kind: k, name: KINDS[k].name, level: lv, max: UPGRADE.max, gauges };
  if (training) {
    d.training = { share: Math.min(1, (now - training.from) / (training.done - training.from)), left: timeLeft(training.done - now) };
  } else if (!top) {
    d.cost = { value: upgradeCost(k, next), time: span(UPGRADE.minutes[next]), have: p.res, short: why === "short" };
    d.press = { text: `Lv${next}へ`, disabled: !!why };
  }
  return d;
}

export const TROOP_ORDER: readonly Kind[] = KIND_ORDER;
