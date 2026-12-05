/*
 * The AI players' attacks while away as they are fought (island-net.ts `awayAhead()`): a sheet over the
 * camp or the raid's end with a row for each attack (who, where, a bar filling as it is fought, then
 * its stars and whether the holding held) and the one being fought played on a small map of the
 * holding as its track comes in. Once all are fought it stays until the player closes it (OK), and a row
 * pressed plays that attack's track on the map. Reads what it is told; changes nothing.
 */
import type { AwayAsk } from "../meta/away-attacks";
import type { AwayFightNow, AwayFightOut } from "../meta/away-fight";
import type { Profile } from "../meta/profile";
import { NODES, nodeIndex } from "../sim/map";
import type { Replay } from "../sim/replay-data";
import { drawTrack } from "./attacks";
import { TERM } from "./copy";
import { coreIcon, crossIcon, SIDE } from "./icons";
import { IslandMap, islandScene, type MapScene } from "./map";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
/** Metres round the holding's core the small map shows, as 攻められた記録's. */
const REACH = 150;

export class AwayWatch {
  private el = document.getElementById("away-watch")!;
  private list = document.getElementById("away-watch-list")!;
  private canvas = document.getElementById("away-watch-map") as HTMLCanvasElement;
  private ok = document.getElementById("away-watch-ok") as HTMLButtonElement;
  /** Each attack's holding and, once fought, its whole track: what a row pressed shows. */
  private rows = new Map<number, { node: string; replay?: Replay }>();
  private onClose: (() => void) | null = null;
  private map = Object.assign(new IslandMap(this.canvas), { plain: true, locks: false, unlocks: false });
  private scene: MapScene | null = null;
  private node = "";
  private track: Replay | undefined;
  /** Whether anything has been fought since `begin()`, so `show()` has something to show. */
  private any = false;

  constructor() {
    document.getElementById("away-watch-title")!.textContent = TERM.attackRecord;
    this.list.addEventListener("click", (e) => {
      const li = (e.target as HTMLElement).closest<HTMLElement>("li[data-k]");
      if (li) this.pick(Number(li.dataset.k));
    });
    this.ok.addEventListener("click", () => this.close());
  }

  get open() {
    return !this.el.hidden;
  }

  /** Clears the sheet for the attacks on `p`'s holdings; shows nothing yet. */
  begin(p: Profile) {
    this.scene = { ...islandScene(p), names: [] };
    this.list.innerHTML = "";
    this.node = "";
    this.track = undefined;
    this.any = false;
    this.rows.clear();
    this.onClose = null;
    this.el.classList.remove("over");
    this.ok.hidden = true;
  }

  /** Puts the sheet up, once an attack has set off. */
  show() {
    if (!this.any) return;
    this.el.hidden = false;
    this.draw(this.track);
  }

  hide() {
    this.el.hidden = true;
  }

  /**
   * All are fought: the sweep stops and OK comes up, and `close` runs once the player presses it, so what
   * came of each can be read. Runs `close` at once when the sheet never came up, or `auto` (a bot plays).
   */
  finish(close: () => void, auto = false) {
    if (this.el.hidden || auto) {
      this.hide();
      return close();
    }
    this.onClose = close;
    this.el.classList.add("over");
    this.ok.hidden = false;
    this.ok.focus();
  }

  private close() {
    const close = this.onClose;
    this.onClose = null;
    this.hide();
    close?.();
  }

  /** Attack `k` sets off: its row, with an empty bar, and the small map on its holding. */
  start(k: number, a: AwayAsk) {
    this.any = true;
    for (const li of this.list.querySelectorAll("li.live")) li.classList.remove("live");
    const node = NODES[nodeIndex(a.fight.node)];
    const li = document.createElement("li");
    // Waiting on its first moves (the bot's ways being built): a stripe runs along the empty bar.
    li.className = "live wait";
    li.dataset.k = String(k);
    li.innerHTML =
      `<span class="who">${esc(a.by.name)}</span><span class="where">${esc(node?.name ?? a.fight.node)}</span>` +
      `<span class="aw-bar"><i></i></span><span class="aw-end"></span>`;
    this.list.append(li);
    li.scrollIntoView({ block: "nearest" });
    this.rows.set(k, { node: a.fight.node });
    this.on(k);
    this.draw();
  }

  /** The small map on attack `k`'s holding, its row marked as the one shown. */
  private on(k: number) {
    for (const li of this.list.querySelectorAll("li.sel")) li.classList.remove("sel");
    this.row(k)?.classList.add("sel");
    const node = this.rows.get(k)?.node ?? "";
    this.node = node;
    this.track = undefined;
    const core = NODES[nodeIndex(node)]?.core;
    if (core) this.map.frame = { x0: core.x - REACH, z0: core.z - REACH, x1: core.x + REACH, z1: core.z + REACH };
  }

  /** A row pressed: its attack's track on the map, whole once it is fought. */
  private pick(k: number) {
    const r = this.rows.get(k);
    if (!r) return;
    this.on(k);
    this.draw(r.replay);
  }

  /** How far attack `k` has gone: its bar, and its track so far. */
  now(k: number, x: AwayFightNow) {
    const li = this.row(k);
    li?.classList.remove("wait");
    li?.style.setProperty("--p", x.share.toFixed(3));
    if (x.replay && li?.classList.contains("sel")) this.draw(x.replay);
  }

  /** How attack `k` ended: its stars, whether the holding held, its whole track. */
  done(k: number, out: AwayFightOut) {
    const li = this.row(k);
    if (!li) return;
    li.classList.remove("live", "wait");
    li.classList.add("done", out.captured ? "taken" : "held");
    li.style.setProperty("--p", "1");
    const r = this.rows.get(k);
    if (r) r.replay = out.replay;
    const end = li.querySelector(".aw-end")!;
    end.innerHTML = `<span class="stars">${"★".repeat(out.stars)}${"☆".repeat(3 - out.stars)}</span>${out.captured ? crossIcon() : coreIcon(SIDE.own)}`;
    if (out.replay && li.classList.contains("sel")) this.draw(out.replay);
  }

  private row(k: number) {
    return this.list.querySelector<HTMLElement>(`li[data-k="${k}"]`);
  }

  private draw(r?: Replay) {
    this.track = r;
    if (!this.scene || !this.node || this.el.hidden) return;
    this.map.draw(this.scene);
    if (r) drawTrack(this.canvas, this.map, r, Infinity);
  }
}
