import { UI } from "../../ringfall/view/palette";
import { KINDS, type Kind } from "../sim/kinds";
import { RIVAL, rivalStars, type Attacked, type Rival } from "../meta/versus";
import { kindIcon } from "./plan";

/*
 * Other players on the screens (docs/keep/design.md, 他の人の守りを攻める): the trophies' cup, the
 * opponent's card at the head of the attack tab (another player's green, their name, trophies, how
 * hard and who stands), and the attacks on the player's own defence under the defence tab.
 */

/** The trophies' mark: a cup. */
export function cupIcon(size = 16, colour: string = UI.hot): string {
  return `<svg viewBox="0 0 20 20" width="${size}" height="${size}" aria-hidden="true"><path fill="${colour}" d="M5 2h10v4a5 5 0 0 1-4 4.9V14h3v4H6v-4h3v-3.1A5 5 0 0 1 5 6Z"/><path fill="none" stroke="${colour}" stroke-width="1.8" d="M5 4H2.6v1.4A3.2 3.2 0 0 0 5.8 8.6M15 4h2.4v1.4a3.2 3.2 0 0 1-3.2 3.2"/></svg>`;
}

/** A shield, for a defence no one can find for a while. */
export function shieldIcon(size = 16, colour: string = UI.ownBright): string {
  return `<svg viewBox="0 0 20 20" width="${size}" height="${size}" aria-hidden="true"><path fill="${colour}" d="M10 1.5 17 4v5.5c0 4.2-3 7.4-7 9-4-1.6-7-4.8-7-9V4Z"/></svg>`;
}

/** "+30" or "−10", with a true minus. */
export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "±0");

const kindsOf = (r: Rival) => {
  const n = new Map<Kind, number>();
  for (const s of r.soldiers) n.set(s.kind, (n.get(s.kind) ?? 0) + 1);
  return [...n].sort((a, b) => KINDS[b[0]].hp - KINDS[a[0]].hp);
};

export type RivalView = { state: "wait" } | { state: "none" } | { state: "ready"; rival: Rival };

/** The opponent's row: the card (a radio among the layouts) and 次の相手 beside it. */
export function rivalHtml(v: RivalView): string {
  const next = `<button type="button" class="next" aria-label="次の相手"${v.state === "wait" ? " disabled" : ""}><svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path fill="none" stroke="${UI.paper}" stroke-width="2.4" stroke-linejoin="round" d="M4 4l6 6-6 6M10 4l6 6-6 6"/></svg></button>`;
  if (v.state !== "ready") {
    const body = v.state === "wait" ? `<span class="head"><b class="dots"><i></i><i></i><i></i></b></span>` : `<span class="head"><b>—</b>${cupIcon(14, UI.slate)}</span>`;
    return `<div class="card rival-card ${v.state}" aria-disabled="true">${body}</div>${next}`;
  }
  const r = v.rival;
  const stars = rivalStars(r.soldiers);
  return (
    `<button type="button" class="card rival-card" role="radio" data-id="${RIVAL}${r.id}">` +
    `<span class="head"><b>${escape(r.name)}</b><span class="chip cups">${cupIcon(13)}<b>${r.trophies}</b></span><span class="stars">${"★".repeat(stars)}<i>${"★".repeat(3 - stars)}</i></span></span>` +
    `<span class="kinds">${kindsOf(r).map(([k, n]) => `<span class="chip">${kindIcon(k)}<b>${n}</b></span>`).join("")}</span>` +
    `</button>${next}`
  );
}

const ago = (ms: number) => {
  const m = Math.max(0, Math.floor(ms / 60_000));
  return m < 1 ? "いま" : m < 60 ? `${m}分前` : m < 1440 ? `${Math.floor(m / 60)}時間前` : `${Math.floor(m / 1440)}日前`;
};

/** The attacks on the player's own defence, newest first, and the shield while it lasts. */
export function attackedHtml(list: readonly Attacked[], shield: number, now: number): string {
  if (!list.length && shield <= now) return "";
  const head = `<div class="log-head">${shieldIcon(16, UI.slate)}<b>攻められた記録</b>${shield > now ? `<span class="chip shield">${shieldIcon(13)}<b>${Math.ceil((shield - now) / 60_000)}分</b></span>` : ""}</div>`;
  const rows = list
    .map(
      (a) =>
        `<li class="${a.won ? "taken" : "held"}">${a.won ? `<i class="core-mark"></i>` : shieldIcon(14)}<b>${escape(a.by)}</b>` +
        `<span>${a.downs}/${a.total}</span><span class="chip cups">${cupIcon(12)}<b>${signed(a.delta)}</b></span><time>${ago(now - a.at)}</time></li>`,
    )
    .join("");
  return `<div class="attacked">${head}<ol>${rows}</ol></div>`;
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
