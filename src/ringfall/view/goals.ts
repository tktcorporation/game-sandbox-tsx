/*
 * 今日の星とトロフィーの道の見た目（docs/ringfall/daily-stars.md）: 野営地の頭の星、答え合わせの行、
 * 信号所の道のカード。状態を読むだけで、受け取りは精算（`settle()`）がする。
 */
import { VALUABLES, type ValuableKind } from "../sim/config";
import { DAILY_STARS, dailyNow, type DailyStars } from "../meta/daily-stars";
import { TROPHY_ROAD, nextMilestone, type Road } from "../meta/trophy-road";
import type { Reward } from "../meta/reward";
import { TERM } from "./copy";
import { checkIcon } from "./icons";

const RARITY_CSS = ["var(--r0)", "var(--r1)", "var(--r2)", "var(--r3)"];
const num = (n: number) => Math.max(0, Math.round(n)).toLocaleString("ja-JP");

/** A reward as chips: the credits, then each valuable in its rarity's colour, counted. */
export function rewardChips(r: Reward): string {
  const cash = r.cash > 0 ? `<span class="chip rw-cash">クレジット<b>${num(r.cash)}</b></span>` : "";
  const res = (Object.keys(VALUABLES) as ValuableKind[])
    .filter((k) => (r.res[k] ?? 0) > 0)
    .map((k) => `<span class="chip" style="--c:${RARITY_CSS[VALUABLES[k].rarity]}">${VALUABLES[k].label}<b>${r.res[k]}</b></span>`)
    .join("");
  return `<span class="rw">${cash}${res}</span>`;
}

/** Today's stars as pips toward the goal, a tick once the box is paid. */
export function starPips(stars: number, paid: boolean): string {
  const k = Math.min(DAILY_STARS.goal, Math.max(0, stars));
  const pips = Array.from({ length: DAILY_STARS.goal }, (_, i) => `<i class="${i < k ? "on" : ""}">${i < k ? "★" : "☆"}</i>`).join("");
  return `<span class="pips${paid ? " paid" : ""}">${pips}${paid ? checkIcon() : ""}</span>`;
}

/** The camp head's stars as they stand now (a record of an earlier day shows none). */
export const campStars = (d: DailyStars | undefined): string => {
  const t = dailyNow(d);
  return starPips(t.stars, t.paid);
};

/** The results' line for today's stars: the pips, and the box when this raid filled them. */
export function dailyLine(d: { stars: number; goal: number; box?: Reward }): string {
  const box = d.box ? `<span class="goal-box">${TERM.dailyBox}</span>${rewardChips(d.box)}` : "";
  return `<p class="trop-line goal-line"><small>${TERM.dailyStars}</small>${starPips(d.stars, !!d.box || d.stars >= d.goal)}${box}</p>`;
}

/** The results' lines for the trophy road's milestones reached in this raid. */
export function roadLines(paid: readonly { at: number; reward: Reward }[]): string {
  return paid
    .map((m) => `<p class="trop-line goal-line"><small>${TERM.trophyRoad}</small><b class="road-at">${num(m.at)}</b>${rewardChips(m.reward)}</p>`)
    .join("");
}

/** How many milestones the signal station's card shows: the last one reached and the next ones. */
const SHOWN = 4;

/** The signal station's card: the bar from the last milestone to the next, and the milestones round it. */
export function roadCard(road: Road, trophies: number): string {
  const next = nextMilestone(road);
  const from = road.claimed > 0 ? TROPHY_ROAD[road.claimed - 1].at : TROPHY_ROAD[0].at - 100;
  const t = Math.max(road.best, trophies);
  const fill = next ? Math.max(0, Math.min(1, (t - from) / (next.at - from))) : 1;
  const start = Math.max(0, road.claimed - 1);
  const rows = TROPHY_ROAD.slice(start, start + SHOWN)
    .map((m, i) => {
      const done = start + i < road.claimed;
      return `<li class="road-row${done ? " done" : ""}${m === next ? " next" : ""}"><b class="road-at">${num(m.at)}</b>${rewardChips(m.reward)}${done ? checkIcon() : ""}</li>`;
    })
    .join("");
  const bar = `<div class="road-bar"><span class="road-fill" style="--f:${fill.toFixed(3)}"></span></div>`;
  const head = next ? `<b class="road-now">${num(t)}</b><small>/ ${num(next.at)}</small>` : `<b class="road-now">${num(t)}</b>`;
  return `<div class="mod open up-card road-card"><div class="mod-head"><strong>${TERM.trophyRoad}</strong><span class="road-head">${head}</span></div><div class="mod-body">${bar}<ol class="road-list">${rows}</ol></div></div>`;
}
