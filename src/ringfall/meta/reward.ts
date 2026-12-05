/*
 * 報酬（今日の星の箱、トロフィーの道の節目）: クレジットと貴重品の数。倉庫の枠を使わない
 * （貴重品は数として持つ、`Profile.res`）ので、受け取りで倉庫があふれることはない。
 */
import { VALUABLES, type ValuableKind } from "../sim/config";

export interface Reward {
  cash: number;
  res: Partial<Record<ValuableKind, number>>;
}

/** `p` with `r` paid in: the credits and each valuable's count. */
export function payReward<P extends { cash: number; res: Record<ValuableKind, number> }>(p: P, r: Reward): P {
  const res = { ...p.res };
  for (const k of Object.keys(VALUABLES) as ValuableKind[]) res[k] += Math.max(0, Math.floor(r.res[k] ?? 0));
  return { ...p, cash: p.cash + Math.max(0, Math.floor(r.cash)), res };
}

/** Several rewards as one. */
export function sumRewards(rs: readonly Reward[]): Reward {
  const res: Partial<Record<ValuableKind, number>> = {};
  let cash = 0;
  for (const r of rs) {
    cash += r.cash;
    for (const k of Object.keys(r.res) as ValuableKind[]) res[k] = (res[k] ?? 0) + (r.res[k] ?? 0);
  }
  return { cash, res };
}
