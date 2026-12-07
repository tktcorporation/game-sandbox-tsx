import { UI } from "../../ringfall/view/palette";
import { KINDS, type Kind } from "../sim/kinds";
import { cannotUpgrade, KIND_ORDER, kindAt, UPGRADE, upgradeCost, type Profile } from "../meta/profile";
import { kindIcon } from "./plan";

/*
 * The barracks' cards (docs/keep/design.md, 育てる): a card a kind, its level as pips, what the
 * next level gives as was → now, what it costs and takes, and the button. The kind being raised
 * shows its bar and the time left in place of the cost; while it trains the other buttons are out.
 */

/** 資材's mark: a hexagonal nut. */
export function resIcon(size = 16): string {
  return `<svg viewBox="0 0 20 20" width="${size}" height="${size}" aria-hidden="true"><path fill="${UI.hot}" fill-rule="evenodd" d="M10 1 L18 5.5 V14.5 L10 19 L2 14.5 V5.5 Z M10 6.5 a3.5 3.5 0 1 0 0.01 0 Z"/></svg>`;
}

/** "4分12秒", "2時間5分": minutes and seconds under an hour, hours and minutes past it. */
export function timeLeft(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  if (s >= 3600) return `${Math.floor(s / 3600)}時間${Math.floor((s % 3600) / 60)}分`;
  return `${Math.floor(s / 60)}分${String(s % 60).padStart(2, "0")}秒`;
}

const span = (minutes: number) => (minutes >= 60 ? `${minutes / 60}時間` : `${minutes}分`);

function gauge(label: string, was: number, now: number | null): string {
  return `<span class="g"><i>${label}</i><b>${was}</b>${now === null ? "" : `<em>→ ${now}</em>`}</span>`;
}

const drawn = new WeakMap<HTMLElement, string>();

/** Draws every kind's card into `host`; a press on a card's button calls `up(kind)`. */
export function renderTroops(host: HTMLElement, p: Profile, now: number, up: (k: Kind) => void) {
  if (host.childElementCount !== KIND_ORDER.length) {
    host.innerHTML = "";
    for (const k of KIND_ORDER) {
      const card = document.createElement("div");
      card.className = "troop";
      card.dataset.kind = k;
      host.appendChild(card);
      card.addEventListener("click", (e) => {
        if ((e.target as HTMLElement).closest("button")) up(k);
      });
    }
  }
  for (const card of Array.from(host.children) as HTMLElement[]) {
    const k = card.dataset.kind as Kind;
    const lv = p.levels[k];
    const training = p.up?.kind === k ? p.up : null;
    const next = training ? training.to : lv + 1;
    const top = lv >= UPGRADE.max;
    const a = kindAt(k, lv), b = top ? null : kindAt(k, next);
    const why = cannotUpgrade(p, k);
    const pips = Array.from({ length: UPGRADE.max }, (_, i) => `<i class="${i < lv ? "on" : training && i === lv ? "rising" : ""}"></i>`).join("");
    let foot: string;
    if (training) {
      const f = Math.min(1, (now - training.from) / (training.done - training.from));
      foot = `<span class="busy"><span class="bar"><i style="width:${(f * 100).toFixed(1)}%"></i></span><b>${timeLeft(training.done - now)}</b></span>`;
    } else if (top) {
      foot = "";
    } else {
      const cost = upgradeCost(k, next);
      foot =
        `<span class="cost"><span class="chip res${why === "short" ? " short" : ""}">${resIcon(14)}<b>${p.res}</b>/${cost}</span><span class="chip">${span(UPGRADE.minutes[next])}</span></span>` +
        `<button type="button"${why ? " disabled" : ""}>Lv${next}へ</button>`;
    }
    card.classList.toggle("top", top);
    card.classList.toggle("training", !!training);
    const html =
      `<span class="head">${kindIcon(k)}<b>${KINDS[k].name}</b><span class="lv">Lv${lv}</span><span class="pips">${pips}</span></span>` +
      `<span class="gauges">${gauge("体力", a.hp, b && b.hp)}${a.dmg ? gauge("火力", a.dmg, b && b.dmg) : ""}</span>` +
      foot;
    // Only a card that changed is redrawn, so a press is not lost to a redraw under it.
    if (drawn.get(card) !== html) {
      drawn.set(card, html);
      card.innerHTML = html;
    }
  }
}
