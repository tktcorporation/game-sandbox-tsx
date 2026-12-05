import { CAMP, type CampSpot, type StationId } from "../sim/map";
import type { State } from "../sim/state";
import { tipIsDefence } from "./hub";
import { TERM, trophyHead } from "./copy";
import { cachedLeague } from "../island-net";
import { periodOf } from "../meta/leagues";
import type { World } from "./world";
import type { DailyStars } from "../meta/daily-stars";
import { campStars } from "./goals";

/*
 * The camp's overlay (DOM): each station's name floating over it with its mark when it has
 * something to act on, the use key's prompt for the station in reach, and the credits in a
 * corner. It reads the camp's state and never changes it. Walking out of the gate opens the
 * departure (main.ts); stations only open their panels.
 */

const $ = (id: string) => document.getElementById(id)!;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** How far past a station's `reach` an arriving player still sees its name. */
const LABEL_ARRIVE = 1.35;
/** Pixels kept between two stations' names. */
const LABEL_GAP = 4;

export class CampView {
  private labels = new Map<CampSpot["id"], HTMLElement>();

  constructor() {
    const root = $("camp-labels");
    for (const c of CAMP.spots) {
      const el = document.createElement("div");
      el.className = "camp-label";
      el.innerHTML = `<b>${esc(c.name)}</b><span></span>`;
      root.appendChild(el);
      this.labels.set(c.id, el);
    }
    // CoC-style: trophies + league sit with credits in the camp head from day 1.
    $("camp-head").querySelector(".camp-trop small")!.textContent = TERM.trophy;
    $("camp-head").querySelector(".camp-stars small")!.textContent = TERM.dailyStars;
  }

  /** The use button's own label in a raid, given back when the camp is left. */
  private useLabel = $("t-use").querySelector("b")!.textContent ?? "";

  show(on: boolean) {
    $("camp").hidden = !on;
    if (!on) {
      $("t-use").querySelector("b")!.textContent = this.useLabel;
      $("t-use").hidden = true;
      const cycle = $("t-cycle");
      if (cycle) cycle.hidden = true;
    }
  }

  /**
   * `near`: the spot in reach; `marks`: each station's mark ("" for none); `touch`: the prompt
   * names the use button, not the key.
   */
  /**
   * `today`: the day's line and the island's row (`Hub.today()`); `panel`: a panel or the
   * departure's check is up, so the day's line steps aside.
   */
  frame(s: State, world: World, w: number, h: number, o: { near: CampSpot | null; marks: Record<StationId, string>; cash: string; trophies: number; touch: boolean; today: { head: string; row: string }; panel: boolean; tip?: string; daily?: DailyStars }) {
    const eye = { x: s.player.pos.x, z: s.player.pos.z };
    const shown: { el: HTMLElement; x: number; y: number; d: number }[] = [];
    for (const c of CAMP.spots) {
      const el = this.labels.get(c.id)!;
      const d = Math.hypot(c.x - eye.x, c.z - eye.z);
      const at = world.project({ x: c.x, y: c.y + c.top, z: c.z }, w, h);
      const mark = o.marks[c.id];
      // Only in reach / arriving, or marked and a short walk away — otherwise the yard fills with labels.
      const far = Math.max(c.reach * LABEL_ARRIVE, mark ? 12 : 0);
      if (at.behind || d > far || at.x < -60 || at.x > w + 60 || at.y < -30 || at.y > h + 30) {
        el.style.display = "none";
        continue;
      }
      el.style.display = "flex";
      const sub = el.querySelector("span")!;
      if (sub.textContent !== mark) sub.textContent = mark;
      el.classList.toggle("marked", !!mark);
      el.classList.toggle("near", o.near?.id === c.id);
      shown.push({ el, x: at.x, y: at.y, d });
    }
    // Names that would cover one another: the nearer station keeps its place, a farther one is lifted clear above it.
    shown.sort((a, b) => a.d - b.d);
    // A panel or the departure covers the yard: its head would show through the panel's plate.
    $("camp").classList.toggle("covered", o.panel);
    const covers = [$("camp-head").getBoundingClientRect()];
    const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
    for (const q of shown) {
      const lw = q.el.offsetWidth;
      const lh = q.el.offsetHeight;
      let y = q.y;
      for (let moved = true, n = 0; moved && n < 8; n++) {
        moved = false;
        for (const r of placed)
          if (q.x - lw / 2 < r.x1 + LABEL_GAP && q.x + lw / 2 > r.x0 - LABEL_GAP && y - lh < r.y1 + LABEL_GAP && y > r.y0 - LABEL_GAP) {
            y = r.y0 - LABEL_GAP;
            moved = true;
          }
      }
      placed.push({ x0: q.x - lw / 2, x1: q.x + lw / 2, y0: y - lh, y1: y });
      q.el.style.left = `${q.x.toFixed(0)}px`;
      q.el.style.top = `${y.toFixed(0)}px`;
      // A name that would sit under the day's line is not shown: it would show through them.
      const under = covers.some((r) => q.x - lw / 2 < r.right && q.x + lw / 2 > r.left && y - lh < r.bottom && y > r.top);
      if (under) q.el.style.display = "none";
    }
    $("camp-cash").textContent = o.cash;
    $("camp-trop").textContent = Math.max(0, Math.round(o.trophies)).toLocaleString("ja-JP");
    // League band beside the trophy label (開始 1000 → 銅).
    $("camp-head").querySelector(".camp-trop small")!.textContent = trophyHead(o.trophies, cachedLeague(periodOf(Date.now()).n));
    const stars = campStars(o.daily);
    const starsEl = $("camp-stars");
    if (starsEl.dataset.html !== stars) {
      starsEl.dataset.html = stars;
      starsEl.innerHTML = stars;
    }
    $("camp-hint").textContent = o.today.head;
    const row = $("camp-row");
    if (row.dataset.html !== o.today.row) {
      row.dataset.html = o.today.row;
      row.innerHTML = o.today.row;
    }
    const key = o.touch ? "" : "<kbd>E</kbd>";
    let prompt = "";
    if (o.near) prompt = `${key}${esc(o.near.name)}`;
    // No station in reach: a short next-step tip (first day / next hand), not a second card.
    else if (!o.panel && o.tip) {
      // One beat when the tip is an attack hand (攻める) — juice only.
      const beat = tipIsDefence(o.tip) ? " tip-beat" : "";
      prompt = `<span class="tip${beat}">${esc(o.tip)}</span>`;
    }
    $("camp-prompt").innerHTML = prompt;
    const use = $("t-use");
    use.hidden = !o.near;
    if (o.near) use.querySelector("b")!.textContent = o.near.name;
  }
}
