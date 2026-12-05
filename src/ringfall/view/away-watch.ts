/*
 * The AI players' attacks while away as they are fought (island-net.ts `awayAhead()`): a sheet over the
 * camp or the raid's end with a row for each attack (who, where, a bar filling as it is fought, then
 * its stars and whether the holding held) and the one being fought played on a small map of the
 * holding as its track comes in. Reads what it is told; changes nothing.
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
  private map = Object.assign(new IslandMap(this.canvas), { plain: true, locks: false, unlocks: false });
  private scene: MapScene | null = null;
  private node = "";
  private track: Replay | undefined;
  /** Whether anything has been fought since `begin()`, so `show()` has something to show. */
  private any = false;

  constructor() {
    document.getElementById("away-watch-title")!.textContent = TERM.attackRecord;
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
    this.node = a.fight.node;
    this.track = undefined;
    const core = node?.core;
    if (core) this.map.frame = { x0: core.x - REACH, z0: core.z - REACH, x1: core.x + REACH, z1: core.z + REACH };
    this.draw();
  }

  /** How far attack `k` has gone: its bar, and its track so far. */
  now(k: number, x: AwayFightNow) {
    const li = this.row(k);
    li?.classList.remove("wait");
    li?.style.setProperty("--p", x.share.toFixed(3));
    if (x.replay) this.draw(x.replay);
  }

  /** How attack `k` ended: its stars, whether the holding held, its whole track. */
  done(k: number, out: AwayFightOut) {
    const li = this.row(k);
    if (!li) return;
    li.classList.remove("live", "wait");
    li.classList.add("done", out.captured ? "taken" : "held");
    li.style.setProperty("--p", "1");
    const end = li.querySelector(".aw-end")!;
    end.innerHTML = `<span class="stars">${"★".repeat(out.stars)}${"☆".repeat(3 - out.stars)}</span>${out.captured ? crossIcon() : coreIcon(SIDE.own)}`;
    if (out.replay) this.draw(out.replay);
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
