import * as T from "three";
import { gear, lineClear } from "./combat.js";
import { profiles } from "./ai.js";
import { sites } from "./raid.js";
import { tuning } from "./sim.js";
import "./hud.css";

function touch(root, { keys, look }, pause) {
  const area = document.createElement("div");
  area.className = "keep-touch";
  root.append(area);
  const pointers = new Map();
  const size = "clamp(36px, min(11vw, 10vh), 57px)";
  area.style.setProperty("--size", size);
  for (const [code, text, x, y] of [
    ["Fire", "射撃", 1.25, 2.6],
    ["Aim", "ADS", 2.7, 2.35],
    ["Space", "跳", 1, 1.1],
    ["KeyR", "充填", 2.15, 1.07],
    ["KeyQ", "加速", 3.3, 1.07],
    ["KeyC", "滑", 4.45, 1.07],
    ["KeyE", "回復", 1, 4.25],
    ["switch", "切替", 2.25, 4.15],
    ["pause", "II", 0.8, -0.8],
    ["pad", "", -1.8, 2.55],
  ]) {
    const btn = document.createElement("span");
    btn.dataset.code = code;
    btn.textContent = text;
    if (code === "Fire") btn.className = "fire";
    if (code === "pad") {
      btn.className = "pad";
      btn.append(document.createElement("i"));
    }
    btn.style.right = x < 0 ? "calc(100% + " + x + " * var(--size))" : "calc(" + x + " * var(--size))";
    btn.style.bottom = y < 0 ? "calc(100% + " + y + " * var(--size))" : "calc(" + y + " * var(--size))";
    area.append(btn);
  }
  const pad = area.querySelector("i");
  const move = (x, y) => {
    const d = Math.max(1, Math.hypot(x, y) / 32);
    pad.style.transform = "translate(" + x / d + "px," + y / d + "px)";
    keys.KeyW = y < -8;
    keys.KeyS = y > 8;
    keys.KeyA = x < -8;
    keys.KeyD = x > 8;
    keys.ShiftLeft = y < -28;
  };
  area.onpointerdown = (e) => {
    e.preventDefault();
    const btn = e.target;
    let code = btn.dataset.code;
    if (code === "pause") {
      pause();
      return;
    }
    if (code === "switch") code = root.dataset.slot === "2" ? "Digit1" : "Digit2";
    if (code === "Aim") {
      keys.Aim = !keys.Aim;
      btn.classList.toggle("on", keys.Aim);
      return;
    }
    area.setPointerCapture(e.pointerId);
    if (code) {
      keys[code] = true;
      btn.classList.add("on");
    } else if (e.clientX < innerWidth * 0.42) code = "pad";
    pointers.set(e.pointerId, { code, btn, x: e.clientX, y: e.clientY });
  };
  area.onpointermove = (e) => {
    const ptr = pointers.get(e.pointerId);
    if (!ptr) return;
    const dx = e.clientX - ptr.x,
      dy = e.clientY - ptr.y;
    if (ptr.code === "pad") move(dx, dy);
    else if (!ptr.code || ptr.code === "Fire") {
      look(dx * 2, dy * 2);
      ptr.x = e.clientX;
      ptr.y = e.clientY;
    }
  };
  area.onpointerup =
    area.onpointercancel =
    area.onlostpointercapture =
      (e) => {
        const ptr = pointers.get(e.pointerId);
        if (!ptr) return;
        if (ptr.code === "pad") move(0, 0);
        else if (ptr.code) {
          keys[ptr.code] = false;
          ptr.btn.classList.remove("on");
        }
        pointers.delete(e.pointerId);
      };
}

const cyan = "#65f7ff",
  white = "#fffdf4",
  danger = "#ff6146",
  navy = "#051125c9";
const clamp = (x, a, b) => Math.max(a, Math.min(x, b));
export function hud(el, game, controls, pause) {
  const canvas = document.createElement("canvas");
  canvas.className = "keep-overlay";
  const c = canvas.getContext("2d");
  el.replaceChildren(canvas);
  const mobile = matchMedia("(pointer:coarse)").matches;
  if (mobile) touch(el, controls, pause);
  const { p, enemies, boxes } = game;
  const point = new T.Vector3(),
    pop = [];
  let impact = -1,
    direction = 0,
    marker = -1,
    color = white,
    banner = "",
    until = -1;
  const bearing = (e) => Math.atan2(e.x - p.x, p.z - e.z) + p.yaw;
  function emit(event, data) {
    if (event === "hurt") {
      impact = game.t;
      direction = bearing(data.enemy) - p.yaw;
    }
    if (event === "hit") {
      marker = game.t;
      color = data.enemy.shield ? cyan : white;
      pop.push({ ...data, time: game.t, index: p.hits % 3, color });
    }
    if (event === "break") color = cyan;
    if (event === "kill") color = danger;
    if (["break", "kill", "capture", "regen"].includes(event)) {
      until = game.t + (event === "capture" ? 2 : 0.96);
      banner =
        event === "capture"
          ? { A: "A 制圧   /   全回復・補給", B: "B 制圧   /   Anchor 停止", CORE: "コア奪取" }[data.name]
          : event === "kill"
            ? data.enemy.type.toUpperCase() + "  撃破"
            : event === "break"
              ? "シールド破壊"
              : "回復完了";
    }
  }
  function label(str, x, y, size, col = white, align = "center") {
    c.textAlign = align;
    c.fillStyle = col;
    c.font = "bold " + size + 'px Arial, "Noto Sans JP", sans-serif';
    c.strokeStyle = "#07112095";
    c.lineWidth = 2.5;
    c.strokeText(str, x, y);
    c.fillText(str, x, y);
  }
  function rect(x, y, w, h, col) {
    c.fillStyle = col;
    c.fillRect(x, y, w, h);
  }
  function update(cam) {
    const scale = clamp(innerWidth / 1280, 0.68, 1.45);
    const dpr = Math.min(devicePixelRatio, 2);
    const w = innerWidth / scale,
      h = innerHeight / scale,
      X = w / 2,
      Y = h / 2;
    if (canvas.width !== Math.round(innerWidth * dpr) || canvas.height !== Math.round(innerHeight * dpr)) {
      canvas.width = Math.round(innerWidth * dpr);
      canvas.height = Math.round(innerHeight * dpr);
    }
    c.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    const t = game.t,
      slot = p.slot || 1,
      g = gear[slot];
    if (mobile) el.dataset.slot = slot;
    const elapsed = t - impact;
    if (elapsed < 0.55) {
      c.save();
      c.translate(X, Y);
      c.rotate(direction + p.yaw);
      c.globalAlpha = 1 - elapsed / 0.55;
      c.beginPath();
      c.arc(0, 0, 92, -1.97, -1.17);
      c.lineWidth = 6;
      c.strokeStyle = danger;
      c.stroke();
      c.restore();
    }
    const seconds = Math.ceil(Math.max(0, tuning.time - t));
    rect(X - 95, 14, 190, 38, navy);
    label(
      Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0"),
      X,
      41,
      24,
      seconds <= 30 ? danger : white,
    );
    label("A", X - 70, 39, 17, game.a ? cyan : white);
    label("B", X + 70, 39, 17, game.b ? cyan : white);
    rect(X - 95, 50, 190 * (game.core || 0), 3, cyan);
    const occupied = [];
    for (const e of enemies) {
      if (e.hp <= 0 || !(e.warn > 0 || e.flash > 0 || game.blockers?.includes(e))) continue;
      point.set(e.x, e.y + e.h + 0.25, e.z).project(cam);
      if (point.z > 0 && point.z < 1) occupied.push({ x: X * (1 + point.x), y: Y * (1 - point.y) });
    }
    for (const i of [2, 0, 1]) {
      if (game.zone === i || game.progress[i] >= 1) continue;
      const s = sites[i],
        dist = Math.round(Math.hypot(p.x - s.x, p.z - s.z));
      const angle = Math.atan2(Math.sin(bearing(s)), Math.cos(bearing(s)));
      point.set(s.x, 3.3, s.z).project(cam);
      const behind = point.z > 1 || point.z < -1;
      if (i !== 2 && behind) continue;
      const x = clamp(behind ? (angle > 0 ? w : 0) : X * (1 + point.x), 62, w - 62);
      let y = clamp(behind ? Y : Y * (1 - point.y) - 24, 96, h - 118);
      if (Math.abs(x - X) < 74 && Math.abs(y - Y) < 61) y = Y - (mobile ? 105 : 67);
      for (const xy of occupied) if (Math.abs(x - xy.x) < 105 && Math.abs(y - xy.y) < 28) y = xy.y - 30;
      occupied.push({ x, y });
      const tag = s.name + "  " + dist + "m";
      rect(x - 45, y - 17, 90, 23, navy);
      label((x === 62 ? "‹ " : "") + tag + (x === w - 62 ? " ›" : ""), x, y, 14, i === 2 ? cyan : white);
    }
    for (const e of enemies) {
      if (e.hp <= 0) continue;
      const block = game.blockers?.includes(e);
      const target = point.set(e.x, e.y + e.h * 0.78, e.z);
      if (!lineClear(cam.position, target, boxes)) continue;
      point.y = e.y + e.h + 0.25;
      point.project(cam);
      if (point.z > 1 || point.z < 0 || Math.abs(point.x) > 1 || Math.abs(point.y) > 1) {
        if (block || e.warn > 0) {
          c.save();
          c.translate(X, Y);
          c.rotate(bearing(e));
          c.beginPath();
          c.moveTo(0, -121);
          c.lineTo(8, -108);
          c.lineTo(-8, -108);
          c.closePath();
          c.fillStyle = danger;
          c.fill();
          c.restore();
        }
        continue;
      }
      const x = X * (1 + point.x),
        y = Y * (1 - point.y);
      if (e.warn > 0 || block || e.flash > 0) {
        label(
          (block ? "妨害  " : e.warn ? "!  " : "") + e.type,
          x,
          y - 8,
          14,
          e.warn || block ? danger : white,
        );
        rect(x - 31, y - 3, 62, 5, navy);
        if (e.shield) rect(x - 30, y + 1, (60 * e.shield) / profiles[e.type][1], 2, cyan);
        rect(x - 30, y - 2, (60 * e.hp) / (profiles[e.type][0] + 4 * ((e.level || 1) - 1)), 3, danger);
      }
    }
    const z = game.zone,
      healing = p.heal > 0,
      stuck = game.blockers?.length;
    if (z >= 0 || healing || p.reload > 0) {
      const progress = healing
        ? p.heal / tuning.healTime
        : z >= 0
          ? game.progress[z]
          : 1 - p.reload / g.refill;
      const txt = healing
        ? "治療中"
        : z >= 0
          ? stuck
            ? "制圧停止  /  " + game.blockers[0].type
            : sites[z].name + "  制圧中"
          : "リロード";
      const y = h * 0.74;
      label(txt + "   " + Math.floor(progress * 100) + "%", X, y, 15, stuck ? danger : white);
      rect(X - 95, y + 8, 190, 5, navy);
      rect(X - 95, y + 8, 190 * progress, 5, stuck ? danger : cyan);
    }
    while (pop.length && t - pop[0].time > 0.46) pop.shift();
    for (const hit of pop) {
      const age = t - hit.time;
      c.globalAlpha = clamp((0.46 - age) * 5, 0, 1);
      label(hit.damage, X + 36 + hit.index * 13, Y - 17 - 100 * age, 17, hit.color);
    }
    if (t < until) {
      c.globalAlpha = clamp((until - t) * 6, 0, 1);
      label(banner, X, Y - 108, 16, cyan);
    }
    c.globalAlpha = 1;
    c.save();
    c.translate(X, Y);
    if (p.charge > 0) {
      c.beginPath();
      c.arc(0, 0, 20, -Math.PI / 2, Math.PI * (2 * p.charge - 0.5));
      c.lineWidth = 2;
      c.strokeStyle = cyan;
      c.stroke();
    }
    const spread = 7 + 5 * (p.kick || 0) + Math.min(5, Math.hypot(p.vx || 0, p.vz || 0));
    for (let i = 0; i < 4; i++) {
      if (p.ads < 0.5) {
        rect(spread - 1, -1.5, 8, 3, navy);
        rect(spread, -0.8, 6, 1.6, white);
      }
      if (t - marker < 0.17) {
        c.save();
        c.rotate(Math.PI / 4);
        rect(7, -1.3, 9, 2.6, color);
        c.restore();
      }
      c.rotate(Math.PI / 2);
    }
    c.restore();
    c.beginPath();
    c.arc(X, Y, 2, 0, 2 * Math.PI);
    c.strokeStyle = navy;
    c.lineWidth = 2;
    c.stroke();
    c.fillStyle = white;
    c.fill();
    const y = mobile ? 129 : h - 34;
    rect(22, y - 40, 212, 64, navy);
    label(Math.ceil(p.hp) + " HP", 34, y - 16, 18, p.hp < 40 ? danger : white, "left");
    label(Math.ceil(p.shield) + " SH", 218, y - 16, 17, cyan, "right");
    rect(34, y - 8, 188, 7, "#506479");
    rect(34, y - 8, (188 * p.shield) / 75, 7, cyan);
    rect(34, y + 4, 188, 10, "#506479");
    rect(34, y + 4, (188 * p.hp) / 100, 10, white);
    label(
      (mobile ? "" : "[ Q ] ") +
        (p.cool ? p.cool.toFixed(1) + "s" : "加速") +
        "     " +
        (mobile ? "" : "[ E ] ") +
        "治療 ×" +
        p.med,
      32,
      mobile ? y + 46 : y - 51,
      15,
      white,
      "left",
    );
    rect(w - 185, y - 40, 163, 64, navy);
    label(slot === 1 ? "01   PULSE" : "02   FLUX", w - 173, y - 14, 15, cyan, "left");
    label(" / " + g.capacity, w - 36, y + 10, 15, white, "right");
    label(p.ammo ?? g.capacity, w - 70, y + 10, 30, p.ammo <= g.capacity * 0.2 ? danger : white, "right");
  }
  return {
    update,
    emit,
    destroy() {
      el.replaceChildren();
    },
  };
}
