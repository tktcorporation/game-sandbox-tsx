import { UI } from "../../ringfall/view/palette";
import type { Kind } from "../sim/kinds";
import { KINDS } from "../sim/kinds";
import type { Placed } from "../sim/layouts";
import { BOXES, CORE, ENTRIES, WORLD } from "../sim/map";
import { DUNES } from "../sim/terrain";
import { ink } from "../ui";

/*
 * The fort from above, for the menu (the layout to attack, with each soldier's mark and what it
 * sees) and for the map in a raid (M). Each kind's mark is its own shape, the same as its chip in
 * the HUD (the library's marks, src/keep/ui/icons.ts), so a layout reads without words. Draws only.
 */

/** The shape of each kind's mark, in a 2x2 square round the origin. */
function markPath(c: CanvasRenderingContext2D, kind: Kind, x: number, y: number, s: number) {
  c.beginPath();
  switch (kind) {
    case "rifle":
      c.arc(x, y, s * 0.8, 0, Math.PI * 2);
      break;
    case "heavy":
      c.rect(x - s, y - s, s * 2, s * 2);
      break;
    case "charger":
      c.moveTo(x, y - s * 1.1);
      c.lineTo(x + s, y + s * 0.8);
      c.lineTo(x - s, y + s * 0.8);
      c.closePath();
      break;
    case "sniper":
      c.moveTo(x, y - s * 1.15);
      c.lineTo(x + s * 0.8, y);
      c.lineTo(x, y + s * 1.15);
      c.lineTo(x - s * 0.8, y);
      c.closePath();
      break;
    case "turret":
      c.moveTo(x - s, y + s * 0.9);
      c.lineTo(x - s, y - s * 0.2);
      c.lineTo(x, y - s);
      c.lineTo(x + s, y - s * 0.2);
      c.lineTo(x + s, y + s * 0.9);
      c.closePath();
      break;
    case "drone":
      c.arc(x, y, s * 0.95, 0, Math.PI * 2);
      c.moveTo(x + s * 0.4, y);
      c.arc(x, y, s * 0.4, 0, Math.PI * 2, true);
      break;
  }
}

export interface PlanView {
  soldiers: (Placed & { down?: boolean })[];
  entry: number;
  /** Shows each soldier's sight as a faint wedge. */
  sight: boolean;
  player?: { x: number; z: number; yaw: number };
  /** The posts of the player's own defence: those empty as hollow rings, the chosen one ringed. */
  posts?: { x: number; z: number; empty: boolean }[];
  pick?: number;
  /** The player's own defence (P-7, C-1): its soldiers, their sight and its posts in the player's colour, the ways in the attackers'. */
  own?: boolean;
}

export interface PlanFrame {
  scale: number;
  px: (x: number) => number;
  pz: (z: number) => number;
}

/** Draws the fort into a canvas `w` by `h` CSS pixels; returns how to place a point on it. */
export function drawPlan(cv: HTMLCanvasElement, w: number, h: number, v: PlanView): PlanFrame {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const scale = Math.min(w / (WORLD.x1 - WORLD.x0), h / (WORLD.z1 - WORLD.z0));
  const cw = (WORLD.x1 - WORLD.x0) * scale, ch = (WORLD.z1 - WORLD.z0) * scale;
  cv.width = Math.round(cw * dpr);
  cv.height = Math.round(ch * dpr);
  cv.style.width = `${cw}px`;
  cv.style.height = `${ch}px`;
  const c = cv.getContext("2d")!;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const px = (x: number) => (x - WORLD.x0) * scale;
  const pz = (z: number) => (z - WORLD.z0) * scale;
  c.fillStyle = UI.board;
  c.fillRect(0, 0, cw, ch);
  // The dunes as two contour lines each, the inner one about half their height.
  c.strokeStyle = UI.parchDim;
  c.lineWidth = 1;
  for (const d of DUNES)
    for (const [q, a] of [[0.85, 0.35], [0.45, 0.6]] as const) {
      c.globalAlpha = a;
      c.beginPath();
      for (let k = 0; k <= 48; k++) {
        const t = (k / 48) * Math.PI * 2;
        const u = Math.cos(t) * d.rx * q, v = Math.sin(t) * (Math.sin(t) < 0 ? d.rz[0] : d.rz[1]) * q;
        const x = d.x + u * Math.cos(d.a) - v * Math.sin(d.a), z = d.z + u * Math.sin(d.a) + v * Math.cos(d.a);
        if (k) c.lineTo(px(x), pz(z));
        else c.moveTo(px(x), pz(z));
      }
      c.stroke();
    }
  c.globalAlpha = 1;
  for (const b of [...BOXES].sort((p, q) => p.h - q.h)) {
    if (b.kind === "core") continue;
    // rock is the edge of the world; built things grow lighter with height up to two storeys
    const t = Math.min(1, b.h / 10);
    c.fillStyle = b.kind === "rock" ? UI.parchDim : `rgb(${70 + 120 * t} ${74 + 120 * t} ${86 + 112 * t})`;
    c.fillRect(px(b.x0), pz(b.z0), Math.max(1, (b.x1 - b.x0) * scale), Math.max(1, (b.z1 - b.z0) * scale));
  }
  const s = Math.max(3.5, scale * 1.6);
  if (v.sight) {
    // What each soldier sees from its post: a wedge out to its sight, faint.
    c.fillStyle = `${v.own ? ink.mine : UI.alert}1c`;
    for (const p of v.soldiers) {
      if (p.down) continue;
      const k = KINDS[p.kind];
      const r = Math.min(k.sight, 60) * scale;
      const a = p.yaw - Math.PI / 2;
      c.beginPath();
      c.moveTo(px(p.x), pz(p.z));
      if (k.cone >= Math.PI - 0.01) c.arc(px(p.x), pz(p.z), r, 0, Math.PI * 2);
      else c.arc(px(p.x), pz(p.z), r, a - k.cone, a + k.cone);
      c.closePath();
      c.fill();
    }
  }
  // The core.
  c.fillStyle = UI.ring;
  c.beginPath();
  c.arc(px(CORE.x), pz(CORE.z), s * 1.4, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = UI.white;
  c.lineWidth = 1.5;
  c.stroke();
  // The posts: the chosen one ringed under its soldier, empty ones hollow.
  if (v.posts) {
    v.posts.forEach((q, i) => {
      if (i === v.pick) {
        c.beginPath();
        c.arc(px(q.x), pz(q.z), s * 2.4, 0, Math.PI * 2);
        c.fillStyle = `${UI.hot}40`;
        c.fill();
        c.lineWidth = 2.5;
        c.strokeStyle = UI.hot;
        c.stroke();
      }
      if (!q.empty) return;
      // An empty post is a press waiting (P-7): a ring in the player's colour with a plus in it.
      const r = s * 1.5, x = px(q.x), y = pz(q.z);
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fillStyle = `${UI.night}c0`;
      c.fill();
      c.lineWidth = 1.5;
      c.strokeStyle = v.own ? ink.mine : UI.mist;
      c.stroke();
      c.beginPath();
      c.moveTo(x - r * 0.55, y);
      c.lineTo(x + r * 0.55, y);
      c.moveTo(x, y - r * 0.55);
      c.lineTo(x, y + r * 0.55);
      c.stroke();
    });
  }
  // The soldiers: their mark, a tick the way they face, the level as dots.
  for (const p of v.soldiers) {
    const x = px(p.x), y = pz(p.z);
    c.strokeStyle = UI.night;
    c.lineWidth = 2.5;
    if (!p.down) {
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + Math.sin(p.yaw) * s * 2.6, y - Math.cos(p.yaw) * s * 2.6);
      c.strokeStyle = v.own ? ink.mine : UI.foeBright;
      c.lineWidth = 1.5;
      c.stroke();
    }
    markPath(c, p.kind, x, y, s);
    c.fillStyle = p.down ? UI.slateDim : v.own ? ink.mine : p.y > 2 ? UI.amber : UI.foeBright;
    c.fill("evenodd");
    c.strokeStyle = UI.night;
    c.lineWidth = 1.2;
    c.stroke();
  }
  // The ways in: rings, the chosen one filled.
  ENTRIES.forEach((e, i) => {
    c.beginPath();
    c.arc(px(e.x), pz(e.z), s * 2, 0, Math.PI * 2);
    c.lineWidth = 3;
    // On the player's own defence the ways in are where the attackers come from.
    c.strokeStyle = v.own ? ink.enemy : UI.ownBright;
    c.stroke();
    if (i === v.entry && !v.own) {
      c.fillStyle = UI.ownBright;
      c.fill();
    }
  });
  if (v.player) {
    const { x, z, yaw } = v.player;
    c.fillStyle = UI.hot;
    c.beginPath();
    c.moveTo(px(x) + Math.sin(yaw) * s * 2.2, pz(z) - Math.cos(yaw) * s * 2.2);
    c.lineTo(px(x) + Math.sin(yaw + 2.5) * s * 1.4, pz(z) - Math.cos(yaw + 2.5) * s * 1.4);
    c.lineTo(px(x) + Math.sin(yaw - 2.5) * s * 1.4, pz(z) - Math.cos(yaw - 2.5) * s * 1.4);
    c.closePath();
    c.fill();
    c.strokeStyle = UI.night;
    c.lineWidth = 1.5;
    c.stroke();
  }
  return { scale, px, pz };
}
