/*
 * 守り, the factory's second tab (docs/ringfall/defence-layout.md), where its pieces stand: the owner lays out a holding's
 * defence. A chip for each holding that can be attacked (those not held shut), a small map of the
 * chosen one with its places as numbered rings, a row of the places (what each is and what stands
 * there), and the factory's pieces with how many are left to place. A press on a place picks it; a
 * press on a piece puts it there and moves on to the next empty place. Changes `Profile.layout`
 * through the hub; nothing else.
 */
import { CONTESTED_OUTER_IDS } from "../meta/contested-outer-table";
import { DEFENCE_PIECES, DEFENCE_SPOTS, defencePieces, isEmptyLayout, placePieces, type DefenceLayout, type DefencePiece } from "../meta/defence-layout";
import { DEFENCE_SPOT_TABLE } from "../meta/defence-spots-table";
import type { Profile } from "../meta/profile";
import { DEFENCE_AID } from "../sim/island";
import { NODES, nodeIndex, type NodeId } from "../sim/map";
import { ROBOT_NAME, SPOT_NAME, TERM } from "./copy";
import { coreIcon, crossIcon, lockIcon, robotIcon, SIDE, turretIcon } from "./icons";
import { IslandMap, islandScene } from "./map";
import { UI, alpha } from "./palette";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** Metres round the core the small map shows: the furthest place (a high floor) stands within 60. */
const REACH = 70;

const pieceName = (p: DefencePiece) => (p === "turret" ? TERM.turret : ROBOT_NAME[p]);
const pieceIcon = (p: DefencePiece, c: string = SIDE.own) => (p === "turret" ? turretIcon(c) : robotIcon(c));
const holdingName = (id: string) => NODES[nodeIndex(id as NodeId)]?.name ?? id;

export class DefencePanel {
  /** The holding shown, and the place picked on it. */
  private node: string | null = null;
  private spot = 0;

  constructor(
    private get: () => Profile,
    private put: (p: Profile) => void,
  ) {}

  /** The holdings the player holds that can be attacked, in the table's order. */
  private held(): string[] {
    const p = this.get();
    return CONTESTED_OUTER_IDS.filter((id) => p.poiState[id as NodeId]?.state === "own");
  }

  /** The holding shown: the one picked while it is still held, else the first held. */
  private shown(): string | null {
    const held = this.held();
    if (!this.node || !held.includes(this.node)) this.node = held[0] ?? null;
    return this.node;
  }

  /** The pieces holding `id` has (the factory's, and its 島の守り grunts), and the layout as they stand on it. */
  private pieces(id: string) {
    const p = this.get();
    const aid = p.parcels.filter((q) => q.poi === id).length;
    const all = defencePieces(p.factory, aid, DEFENCE_AID);
    const { placed, rest } = placePieces(p.layout[id], all);
    return { all, placed, rest };
  }

  /** Handles one of the section's buttons (`def-…`); true when the section is to be drawn again. */
  act(act: string, arg: string): boolean {
    if (act === "def-node") {
      if (!this.held().includes(arg)) return false;
      this.node = arg;
      this.spot = 0;
      return true;
    }
    const id = this.shown();
    if (!id) return false;
    if (act === "def-spot") {
      const i = Number(arg);
      if (!(i >= 0 && i < DEFENCE_SPOTS)) return false;
      this.spot = i;
      return true;
    }
    if (act === "def-put") {
      const { placed, rest } = this.pieces(id);
      const want = arg ? (arg as DefencePiece) : null;
      if (want && !DEFENCE_PIECES.includes(want)) return false;
      // The piece on the place goes back to the pieces; the one asked for must be left among them.
      const left = placed[this.spot] ? [...rest, placed[this.spot]!] : rest;
      if (want && !left.includes(want)) return false;
      const next: DefenceLayout = [...placed];
      next[this.spot] = want;
      this.save(id, next);
      // On to the next empty place, so a layout is laid by pressing pieces one after another.
      if (want) {
        const empty = next.findIndex((q, i) => !q && i > this.spot);
        const first = next.findIndex((q) => !q);
        this.spot = empty >= 0 ? empty : first >= 0 ? first : this.spot;
      }
      return true;
    }
    return false;
  }

  private save(id: string, layout: DefenceLayout) {
    const p = this.get();
    const all = { ...p.layout };
    if (isEmptyLayout(layout)) delete all[id];
    else all[id] = layout;
    this.put({ ...p, layout: all });
  }

  /** The section as HTML. */
  html(): string {
    // The factory's 守り tab heads it: no heading of its own.
    const head = "";
    const id = this.shown();
    const held = new Set(this.held());
    // Every holding that can be attacked: held ones to pick, the rest shut.
    const chips = CONTESTED_OUTER_IDS.map((n) =>
      held.has(n)
        ? `<button type="button" class="def-node${n === id ? " on" : ""}" data-act="def-node" data-arg="${n}">${coreIcon(SIDE.own)}${esc(holdingName(n))}</button>`
        : `<span class="def-node shut">${lockIcon()}${esc(holdingName(n))}</span>`,
    ).join("");
    if (!id) return `${head}<div class="def-nodes">${chips}</div>`;
    const { all, placed, rest } = this.pieces(id);
    const spots = DEFENCE_SPOT_TABLE[id] ?? [];
    const row = spots
      .map((s, i) => {
        const q = placed[i];
        return (
          `<button type="button" class="def-spot${i === this.spot ? " on" : ""}${q ? " full" : ""}" data-act="def-spot" data-arg="${i}">` +
          `<span class="n">${i + 1}</span><small>${SPOT_NAME[s.role]}</small>` +
          (q ? `<b>${pieceIcon(q)}${pieceName(q)}</b>` : `<b class="none">${TERM.emptySlot}</b>`) +
          `</button>`
        );
      })
      .join("");
    // The pieces by kind, each with how many are left to place of how many the holding has.
    const here = placed[this.spot];
    const kinds = DEFENCE_PIECES.filter((k) => all.includes(k));
    const palette = kinds
      .map((k) => {
        const left = rest.filter((q) => q === k).length;
        const total = all.filter((q) => q === k).length;
        const can = left > 0 && here !== k;
        return (
          `<button type="button" class="def-piece" data-act="def-put" data-arg="${k}" ${can ? "" : "disabled"}>` +
          `${pieceIcon(k, can ? SIDE.own : UI.slateDim)}<span>${pieceName(k)}</span><b>${left}<small>/${total}</small></b></button>`
        );
      })
      .join("");
    const off = `<button type="button" class="def-piece off" data-act="def-put" data-arg="" ${here ? "" : "disabled"}>${crossIcon()}<span>${TERM.unplace}</span></button>`;
    return (
      `${head}<div class="def-nodes">${chips}</div>` +
      `<div class="def-body"><canvas class="def-map" data-node="${id}"></canvas>` +
      `<div class="def-side"><div class="def-spots">${row}</div><div class="def-pieces">${palette}${off}</div></div></div>`
    );
  }

  /** Draws the small map of the holding shown under `root` (after the section's HTML is in place). */
  draw(root: ParentNode) {
    const id = this.shown();
    const canvas = root.querySelector<HTMLCanvasElement>("canvas.def-map");
    const core = id ? NODES[nodeIndex(id as NodeId)]?.core : null;
    if (!id || !canvas || !core) return;
    const map = Object.assign(new IslandMap(canvas), { plain: true, locks: false, unlocks: false });
    map.frame = { x0: core.x - REACH, z0: core.z - REACH, x1: core.x + REACH, z1: core.z + REACH };
    map.draw({ ...islandScene(this.get()), names: [] });
    const spots = DEFENCE_SPOT_TABLE[id] ?? [];
    const { placed } = this.pieces(id);
    const g = canvas.getContext("2d");
    if (!g) return;
    const dpr = canvas.width / Math.max(1, canvas.clientWidth);
    g.save();
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = `800 ${11 * dpr}px system-ui, sans-serif`;
    spots.forEach((s, i) => {
      const at = map.screenAt(s.x, s.z);
      if (!at) return;
      const x = at.x * dpr;
      const y = at.y * dpr;
      const r = 9 * dpr;
      const q = placed[i];
      // Where it watches: a short stroke out of the ring.
      const fx = Math.sin(s.face);
      const fy = -Math.cos(s.face);
      for (const [c, w] of [
        [alpha(UI.night, 0.9), 5],
        [q ? UI.ownLight : UI.paper, 2.5],
      ] as const) {
        g.strokeStyle = c;
        g.lineWidth = w * dpr;
        g.beginPath();
        g.moveTo(x + fx * r, y + fy * r);
        g.lineTo(x + fx * r * 2, y + fy * r * 2);
        g.stroke();
      }
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fillStyle = q ? UI.own : alpha(UI.night, 0.75);
      g.fill();
      g.lineWidth = (i === this.spot ? 3 : 2) * dpr;
      g.strokeStyle = i === this.spot ? UI.hot : q ? UI.ownLight : UI.paper;
      g.stroke();
      g.fillStyle = UI.paper;
      g.fillText(String(i + 1), x, y + 0.5 * dpr);
    });
    g.restore();
  }
}
