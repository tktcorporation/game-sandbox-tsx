import { UI } from "../../ringfall/view/palette";
import { KINDS, type Kind } from "../sim/kinds";
import { RIVAL, rivalStars, trophyMove, type Attacked, type Rival } from "../meta/versus";
import type { Layout } from "../sim/layouts";
import { kindIcon } from "./plan";

/*
 * Other players on the screens (docs/keep/design.md, 他の人の守りを攻める): the trophies' cup, the
 * target's card on the scouting screen (another player's green, their name, trophies, how hard and
 * who stands, or the AI's layout on 練習), and the attacks on the player's own defence on the battle menu.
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

const kindsOf = (r: { soldiers: readonly { kind: Kind }[] }) => {
  const n = new Map<Kind, number>();
  for (const s of r.soldiers) n.set(s.kind, (n.get(s.kind) ?? 0) + 1);
  return [...n].sort((a, b) => KINDS[b[0]].hp - KINDS[a[0]].hp);
};
const kindChips = (r: { soldiers: readonly { kind: Kind }[] }) => kindsOf(r).map(([k, n]) => `<span class="chip">${kindIcon(k)}<b>${n}</b></span>`).join("");
const starsHtml = (n: number) => `<span class="stars">${"★".repeat(n)}<i>${"★".repeat(3 - n)}</i></span>`;

/** One of the AI's layouts: its name, how hard, who stands. As a card on 練習, or the target on the scouting screen (`card` false: no card of its own). */
export function layoutHtml(l: Layout, card = true): string {
  const inner = `<span class="head"><b>${escape(l.name)}</b>${starsHtml(l.stars)}</span><span class="kinds">${kindChips(l)}</span>`;
  return card ? `<div class="card target-card" data-id="${l.id}">${inner}</div>` : inner;
}

export type RivalView = { state: "wait" } | { state: "none" } | { state: "ready"; rival: Rival };

/** The opponent found on 対戦, on the scouting screen: who, how hard, who stands, the trophies a core taken or not would move. */
export function rivalHtml(v: RivalView): string {
  if (v.state !== "ready") {
    const body = v.state === "wait" ? `<span class="head"><b class="dots"><i></i><i></i><i></i></b></span>` : `<span class="head"><b>—</b>${cupIcon(14, UI.slate)}</span>`;
    return `<div class="card rival-card ${v.state}" aria-disabled="true">${body}</div>`;
  }
  const r = v.rival;
  const won = trophyMove(true).attacker, lost = trophyMove(false).attacker;
  return (
    `<div class="card rival-card" data-id="${RIVAL}${r.id}">` +
    `<span class="head"><b>${escape(r.name)}</b>${r.bot ? AI : ""}<span class="chip cups">${cupIcon(13)}<b>${r.trophies}</b></span>${starsHtml(rivalStars(r.soldiers))}</span>` +
    `<span class="kinds">${kindChips(r)}</span>` +
    `<span class="stakes"><span class="stake win"><i class="core-mark"></i>${cupIcon(13)}<b>${signed(won)}</b></span><span class="stake lose">${shieldIcon(13)}${cupIcon(13)}<b>${signed(lost)}</b></span></span>` +
    `</div>`
  );
}

/** The mark of a player the game runs (src/keep/meta/bots.ts), told apart wherever one stands. */
const AI = `<span class="chip ai">AI</span>`;

const ago = (ms: number) => {
  const m = Math.max(0, Math.floor(ms / 60_000));
  return m < 1 ? "いま" : m < 60 ? `${m}分前` : m < 1440 ? `${Math.floor(m / 60)}時間前` : `${Math.floor(m / 1440)}日前`;
};

/** The attacks on the player's own defence, newest first, and the shield while it lasts. */
export function attackedHtml(list: readonly Attacked[], shield: number, now: number): string {
  if (!list.length && shield <= now) return "";
  const head = `<div class="tile-head">${shieldIcon(18, UI.slate)}<b>攻められた記録</b>${shield > now ? `<span class="chip shield">${shieldIcon(13)}<b>${Math.ceil((shield - now) / 60_000)}分</b></span>` : ""}</div>`;
  return `<div class="attacked">${head}<ol>${attackRows(list, now)}</ol></div>`;
}

/** One line an attack: the core taken (red) or held (blue), who, how many they downed, the trophies, when. */
const attackRows = (list: readonly Attacked[], now: number) =>
  list
    .map(
      (a) =>
        `<li class="${a.won ? "taken" : "held"}">${a.won ? `<i class="core-mark"></i>` : shieldIcon(14)}<b>${escape(a.by)}</b>${a.bot ? AI : ""}` +
        `<span>${a.downs}/${a.total}</span><span class="chip cups">${cupIcon(12)}<b>${signed(a.delta)}</b></span><time>${ago(now - a.at)}</time></li>`,
    )
    .join("");

/**
 * The attacks since the player last looked, as the camp opens on them (after Clash of Clans' defence
 * log on coming home): the cores taken and held as marks, the trophies they came to, then each line.
 */
export function newsHtml(list: readonly Attacked[], now: number): string {
  const taken = list.filter((a) => a.won).length;
  const delta = list.reduce((n, a) => n + a.delta, 0);
  const marks =
    `<span class="tally taken"><i class="core-mark"></i><b>${taken}</b></span>` +
    `<span class="tally held">${shieldIcon(16)}<b>${list.length - taken}</b></span>` +
    `<span class="chip cups${delta < 0 ? " down" : ""}">${cupIcon(14)}<b>${signed(delta)}</b></span>`;
  return `<div class="news-sum">${marks}</div><div class="attacked"><ol>${attackRows(list, now)}</ol></div>`;
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
