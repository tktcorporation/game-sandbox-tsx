/*
 * 今日の星（docs/ringfall/daily-stars.md）: 攻めで取った星を日本の暦の日ごとに数え、その日に
 * `DAILY_STARS.goal` 個に届いた最初の一回だけ箱（`DAILY_STARS.reward`）が出る。数えるのは攻めの
 * 精算のとき（`settle()`）だけで、時計で動く処理は無い。日が替わった後の最初の精算や表示で 0 から数え直す。
 */
import { calendarDay } from "./days";
import type { Reward } from "./reward";

export const DAILY_STARS = {
  /** Stars a day for the box: one 3-star attack, or two partial ones. */
  goal: 3,
  /** The box: about half a day's 拠点の収入 and a few valuables. */
  reward: { cash: 400, res: { parts: 2, circuit: 1 } } satisfies Reward as Reward,
} as const;

/** Today's stars: the calendar day (Japan, `calendarDay()`), the stars counted on it and whether its box was paid. */
export interface DailyStars {
  day: number;
  stars: number;
  paid: boolean;
}

export const emptyDaily = (): DailyStars => ({ day: 0, stars: 0, paid: false });

/** `d` as it stands at `now`: a record of an earlier day counts nothing today. */
export function dailyNow(d: DailyStars | undefined, now = Date.now()): DailyStars {
  const day = calendarDay(now);
  return d && d.day === day ? d : { day, stars: 0, paid: false };
}

/**
 * `stars` won by an attack settled at `now` added to today's count; `box` is the reward when this
 * attack is the one that reaches the goal (at most once a day).
 */
export function addDailyStars(d: DailyStars | undefined, stars: number, now = Date.now()): { daily: DailyStars; box: Reward | null } {
  const today = dailyNow(d, now);
  const n = Math.max(0, Math.min(3, Math.floor(stars)));
  const next = { ...today, stars: today.stars + n };
  if (!today.paid && next.stars >= DAILY_STARS.goal) return { daily: { ...next, paid: true }, box: DAILY_STARS.reward };
  return { daily: next, box: null };
}

/** A saved record: well-formed or none. */
export function parseDaily(raw: unknown): DailyStars {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (!Number.isInteger(r.day) || !Number.isInteger(r.stars)) return emptyDaily();
  return { day: Math.max(0, r.day as number), stars: Math.max(0, r.stars as number), paid: r.paid === true };
}
