import { spring } from "./move.js";
import { locations, options, nearestPost } from "./junctions.js";
import { advancing, holdTime } from "./front.js";
import { currentLink, linkRules, linkSeconds } from "./link.js";
import * as T from "three";
import { gear, lineClear, counterTarget } from "./combat.js";
import { profiles, rush, callDelay } from "./ai.js";
import { sites, locked, hunt, objectiveText } from "./raid.js";
import { tuning } from "./sim.js";
import { mods } from "./mods.js";
import { forms } from "./forms.js";
import { cell, heart, open } from "./parts.js";
import { grounds, parts as partGlyphs, robots as robotGlyphs } from "./ui/glyphs.js";
import "./hud.css";

function touch(root, { keys, look, press, release }, pause) {
  const area = document.createElement("div");
  area.className = "keep-touch";
  root.append(area);
  const pointers = new Map();
  const size = CSS.supports("height", "1dvh") ? "clamp(36px, min(11vw, 10dvh), 57px)" : "clamp(36px, min(11vw, 10vh), 57px)";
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
  const aim = area.querySelector('[data-code="Aim"]');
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
      pointers.clear();
      move(0, 0);
      area.querySelectorAll(".on").forEach((btn) => btn.classList.remove("on"));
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
      press(code);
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
          release(ptr.code);
          ptr.btn.classList.remove("on");
        }
        pointers.delete(e.pointerId);
      };
  return () => aim.classList.toggle("on", !!keys.Aim);
}

// Show the tradeoff on the street, without revealing the enemy roster.
const relayBenefit = (i, game) => i === 0 ? "回復・補給" : game.pulseUsed ? "砲台停止" : "波動・砲台停止";
const cyan = "#65f7ff",
  white = "#fffdf4",
  danger = "#ff6146",
  navy = "#051125c9",
  mendGreen = "#4dff9a";
const clamp = (x, a, b) => Math.max(a, Math.min(x, b));
export function hud(el, game, controls, pause, settings = {}) {
  const canvas = document.createElement("canvas");
  canvas.className = "keep-overlay";
  const c = canvas.getContext("2d");
  el.replaceChildren(canvas);
  const mobile = matchMedia("(pointer:coarse)").matches;
  const syncTouch = mobile && touch(el, controls, pause);
  const { p, enemies } = game;
  function prompt(action) {
    if (mobile) return "";
    const binding = Object.keys(settings.bind || {}).find((key) => settings.bind[key] === action);
    const key = (binding || action).replace(/^(Key|Digit)/, "").replace("Control", "Ctrl");
    return "[ " + key + " ] ";
  }
  const point = new T.Vector3(),
    pop = [];
  let impact = -1,
    direction = 0,
    marker = -1,
    color = white,
    fracture = -1,
    kill = -1,
    evade = -1,
    reward = "",
    shielded = false,
    notice = "",
    banner = "",
    until = -1;
  const bearing = (e) => Math.atan2(e.x - p.x, p.z - e.z) + p.yaw;
  function emit(event, data) {
    const by = { ray: "split", lance: "lance", through: "lance", arc: "arc", stick: "blast", blast: "blast", chill: "frost", freeze: "frost", steal: "thief", crew: "thief" }[event];
    if (by) {
      // The steady ones glow; the ones that count, a blast or a freeze, flare.
      const loud = ["blast", "freeze", "steal", "through"].includes(event);
      lit[by] = Math.max(lit[by] ?? -9, game.t - (loud ? 0 : 0.2));
    }
    if (event === "hurt") {
      impact = game.t;
      shielded = p.shield > 0;
      direction = data.enemy ? bearing(data.enemy) - p.yaw : null;
    }
    if (event === "hit") {
      marker = game.t;
      color = data.plated ? "#93a5b2" : data.enemy.shield ? cyan : data.enemy.lost?.length ? "#ffae42" : white;
      // Accumulate a burst on one target; avoid a stack of duplicate floating labels.
      const prior = pop.at(-1);
      if (prior?.enemy === data.enemy && game.t - prior.time < 0.25) {
        prior.time = game.t;
        prior.damage += data.damage;
        prior.color = color;
      } else {
        pop.push({ enemy: data.enemy, damage: data.damage, time: game.t, color });
        if (pop.length > 2) pop.shift();
      }
    }
    if (event === "break") {
      color = cyan;
      fracture = game.t;
    }
    if (event === "sever") {
      color = "#ffae42";
      kill = marker = game.t;
    }
    if (event === "kill") {
      color = danger;
      kill = game.t;
      if (pop.length) pop.at(-1).color = danger;
    }
    if (event === "link") {
      color = "#ffdb79";
      marker = evade = game.t;
      reward = (data.index ? "連続リンク" : "リンク点火") + "  −" + data.seconds + "秒";
    }
    if (event === "counter") {
      color = "#ffdb79";
      evade = game.t;
      reward = "迎撃成功" + (data.restored ? "   SH +" + Math.round(data.restored) : "");
    }
    if (event === "evade") {
      evade = game.t;
      reward =
        "回避" +
        (data.restored ? "   SH +" + Math.round(data.restored) : "") +
        (data.refund ? "   加速 −" + data.refund.toFixed(1) + "s" : "");
    }
    if (event === "pulse") {
      if (data.damage) {
        impact = game.t;
        direction = null;
        shielded = p.shield > 0;
      }
      notice = "pulse";
      banner = data.damage
        ? "コア波動   −" + data.damage
        : data.bonus
          ? "波動回避   +" + Math.round(tuning.pulseBonus * 100) + "%"
          : "波動回避";
      until = game.t + 0.8;
    }
    if (event === "dispatch") {
      notice = event;
      banner = "中継警報　" + data.count + " 機が接近";
      until = game.t + 1.5;
    }
    if (event === "breach") {
      notice = event;
      banner = data.alarm ? "コア到達" : "コア到達   /   波動停止";
      until = game.t + 1.2;
    }
    if (["break", "kill", "capture", "regen"].includes(event) && !(game.drill && event === "break")) {
      notice = event;
      until = game.t + (event === "capture" ? 2 : 0.96);
      banner =
        event === "capture"
          ? data.post != null
            ? data.name + (data.effect === "通信遮断" ? " 制圧　次は応援なし・制圧7秒" : data.post === 4 ? " 突破　敵拠点へ" : data.post % 2 ? " 制圧　回復キット＋1" : " 制圧　シールド回復")
            : { 鍵: data.alarm ? "鍵を奪取　シールド回復・追跡機出動" : "鍵を奪取　シールド全回復", A: "A 制圧   /   全回復・補給", B: "B 制圧   /   " + relayBenefit(1, game), CORE: "コア奪取" }[data.name]
          : event === "kill"
            ? data.enemy.type.toUpperCase() + "  撃破"
            : event === "break"
              ? "シールド破壊"
              : "回復完了";
    }
  }
  // The robot's own shape beside its health: a limb pales as it wears and is gone once it is off.
  function figure(e, x, y) {
    const wear = (part) => {
      if (e.lost.includes(part)) return null;
      const left = e.parts[part] / e.wholes[part];
      return left > 0.99 ? white : left > 0.5 ? "#ffdf78" : "#ff9a3d";
    };
    const draw = (part, trace) => {
      const colour = wear(part);
      c.beginPath();
      trace();
      c.strokeStyle = navy;
      c.lineWidth = 6;
      c.stroke();
      c.strokeStyle = colour || danger;
      c.lineWidth = colour ? 3 : 1;
      c.setLineDash(colour ? [] : [2, 2]);
      c.stroke();
      c.setLineDash([]);
    };
    c.save();
    c.translate(x, y);
    c.lineCap = "round";
    const { guard, gun, head, legs } = e.wholes;
    if (e.type === "Hound") {
      rect(-10, -4, 20, 8, "#ffae42");
      draw("legs", () => {
        c.moveTo(-8, 7);
        c.lineTo(-10, 16);
        c.moveTo(-3, 7);
        c.lineTo(-3, 16);
      });
    } else if (e.mends) {
      c.beginPath();
      c.moveTo(-6, 0);
      c.lineTo(6, 0);
      c.moveTo(0, -6);
      c.lineTo(0, 6);
      c.strokeStyle = navy;
      c.lineWidth = 7;
      c.stroke();
      c.strokeStyle = mendGreen;
      c.lineWidth = 4;
      c.stroke();
    } else {
      rect(-4, -7, 8, 12, e.lost.length || !e.plated ? "#ffae42" : "#93a5b2");
      if (head) draw("head", () => c.arc(0, -13, 3, 0, 2 * Math.PI));
      // Its gun is on its right: the left of the figure when it faces the player.
      if (gun)
        draw("gun", () => {
          c.moveTo(-9, -6);
          c.lineTo(-10, 5);
        });
      if (legs)
        draw("legs", () => {
          c.moveTo(-3, 9);
          c.lineTo(-4, 18);
          c.moveTo(3, 9);
          c.lineTo(4, 18);
        });
      if (guard) draw("guard", () => c.rect(-9, -8, 18, 15));
    }
    // A limb on its way back: a ring closing round the figure.
    const mender = enemies.find((u) => u.hp > 0 && u.mending > 0 && u.patient === e);
    if (mender) {
      c.beginPath();
      c.arc(0, 2, 23, -Math.PI / 2, (2 * mender.mending - 0.5) * Math.PI);
      c.strokeStyle = mendGreen;
      c.lineWidth = 3;
      c.stroke();
    }
    c.restore();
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
  // A picture of the runs (dusk/ui/glyphs.js) on the overlay, its middle at x, y.
  const traced = new Map();
  function picture(glyph, x, y, size, col, accent = "#ffd07a") {
    c.save();
    c.translate(x - size / 2, y - size / 2);
    c.scale(size / 32, size / 32);
    c.lineCap = c.lineJoin = "round";
    for (const [d, mean] of glyph) {
      if (!traced.has(d)) traced.set(d, new Path2D(d));
      c.strokeStyle = mean === "mend" ? mendGreen : mean ? accent : col;
      c.lineWidth = mean === "mend" ? 4 : 2.4;
      c.stroke(traced.get(d));
    }
    c.restore();
  }
  // What a gate holds, hung over it: the part it gives, then the place and who stands there.
  const lit = {};
  const tint = (k) => "#" + forms[k].colour.toString(16).padStart(6, "0");
  function gateSign(gate, i, cam, X, Y, w) {
    if (gate.form) return formSign(gate, i, cam, X, Y, w);
    const colour = i ? cyan : "#ffcd57";
    point.set(gate.x, 3.05, gate.z).project(cam);
    const behind = point.z > 1 || point.z < -1;
    const half = 82,
      raw = X * (1 + point.x);
    if (behind || raw < half + 8 || raw > w - half - 8) {
      // Off the screen: only the part, at the edge it is past.
      const right = Math.sin(Math.atan2(gate.x - p.x, p.z - gate.z) + p.yaw) > 0,
        x = right ? w - 34 : 34;
      rect(x - 24, Y - 24 + i * 54, 48, 48, navy);
      rect(right ? x + 21 : x - 24, Y - 24 + i * 54, 3, 48, colour);
      picture(partGlyphs[gate.mod], x, Y + i * 54, 32, white, colour);
      return;
    }
    const y = clamp(Y * (1 - point.y), 150, Y * 2 - 150);
    rect(raw - half, y - 104, half * 2, 104, navy);
    rect(raw - half, y - 3, half * 2, 3, colour);
    picture(partGlyphs[gate.mod], raw - half + 27, y - 78, 38, white, colour);
    label(mods[gate.mod].name, raw - half + 52, y - 72, 15, white, "left");
    rect(raw - half + 10, y - 50, half * 2 - 20, 1, "#ffffff30");
    picture(grounds[gate.place], raw - half + 25, y - 27, 27, "#b2c6d3");
    const step = Math.min(26, 112 / gate.types.length);
    gate.types.forEach((type, k) => picture(robotGlyphs[type], raw - half + 58 + k * step, y - 27, Math.min(24, step), white));
  }
  // A gate that gives one part: its picture and name, no more. What it does plays inside the gate.
  function formSign({ form, x, z }, i, cam, X, Y, w) {
    const colour = tint(form);
    point.set(x, 3.3, z).project(cam);
    const raw = X * (1 + point.x);
    if (point.z > 1 || point.z < -1 || raw < 40 || raw > w - 40) {
      const right = Math.sin(Math.atan2(x - p.x, p.z - z) + p.yaw) > 0,
        at = right ? w - 38 : 38;
      rect(at - 28, Y - 28 + i * 62, 56, 56, navy);
      rect(right ? at + 25 : at - 28, Y - 28 + i * 62, 3, 56, colour);
      picture(partGlyphs[form], at, Y + i * 62, 40, white, colour);
      return;
    }
    const y = clamp(Y * (1 - point.y), 96, Y * 2 - 150);
    c.font = 'bold 17px Arial, "Noto Sans JP", sans-serif';
    const half = Math.max(52, c.measureText(forms[form].name).width / 2 + 14),
      mid = clamp(raw, half + 8, w - half - 8);
    rect(mid - half, y - 82, half * 2, 82, navy);
    rect(mid - half, y - 3, half * 2, 3, colour);
    picture(partGlyphs[form], mid, y - 55, 42, white, colour);
    label(forms[form].name, mid, y - 14, 17, white);
  }
  function update(cam) {
    const boxes = game.boxes;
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
    if (mobile) {
      el.dataset.slot = slot;
      syncTouch();
    }
    const elapsed = t - impact;
    if (elapsed < 0.55) {
      c.save();
      // A brief peripheral wash leaves the central half of the view clear.
      if (elapsed < 0.3) {
        c.scale(X, Y);
        const edge = c.createRadialGradient(1, 1, 0.64, 1, 1, 1.26);
        edge.addColorStop(0, "transparent");
        edge.addColorStop(1, shielded ? cyan : danger);
        c.globalAlpha = (shielded ? 0.22 : 0.36) * (1 - elapsed / 0.3) ** 2;
        rect(0, 0, 2, 2, edge);
        c.restore();
        c.save();
      }
      c.translate(X, Y);
      c.rotate(direction + p.yaw);
      c.globalAlpha = direction === null ? 0 : 1 - elapsed / 0.55;
      c.beginPath();
      c.arc(0, 0, 61, -1.97, -1.17);
      c.lineWidth = 6;
      c.strokeStyle = danger;
      c.stroke();
      c.restore();
    }
    if (!game.drill) {
    const seconds = Math.ceil(Math.max(0, (game.limit ?? tuning.time) - t));
    rect(X - 95, 14, 190, 38, navy);
    label(
      Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0"),
      X,
      41,
      24,
      seconds <= 30 ? danger : white,
    );
    if (game.rules >= 7) {
      label(locked(game) ? "解錠" : "解錠済", X - 70, 39, 15, locked(game) ? white : cyan);
      label("コア", X + 70, 39, 15, locked(game) ? white : cyan);
      rect(X - 95, 50, 95 * ((locked(game) ? 0 : 1) + (game.core || 0)), 3, cyan);
    } else if (advancing(game)) {
      label("前線", X - 70, 39, 15, cyan);
      label((game.front+1) + "/5", X + 70, 39, 16);
      rect(X - 95, 50, 190 * (game.front + game.progress[3+nearestPost(game)])/5, 3, cyan);
    } else {
    label("A", X - 70, 39, 17, game.a ? cyan : white);
    label("B", X + 70, 39, 17, game.b ? cyan : white);
    rect(X - 95, 50, 190 * (game.core || 0), 3, cyan);
    }
    }
    // The run's fights: done, under way with a mark a robot left, still to come.
    if (game.log && game.fights)
      for (let i = 0; i < game.fights; i++) {
        const x = X + (i - (game.fights - 1) / 2) * 58,
          here = i === game.wave;
        rect(x - 25, 16, 50, here ? 7 : 5, navy);
        rect(x - 24, 17, 48, here ? 5 : 3, i < game.wave ? cyan : here ? white : "#ffffff30");
        if (here) enemies.filter((e) => e.hp > 0).forEach((e, k, all) => rect(x + (k - (all.length - 1) / 2) * 11 - 3, 27, 6, 6, e.mends ? mendGreen : danger));
      }
    const outer = advancing(game);
    const sealed = locked(game);
    const occupied = [];
    if (game.rules >= 3 && game.zone !== 2 && (t >= until || h >= 520)) {
      const task = spring(p, boxes) ? "跳躍板　ジャンプで上段へ" : objectiveText(game);
      c.font = "700 14px sans-serif";
      const pad = 14 + c.measureText(task).width / 2;
      rect(X - pad, 55, pad * 2, 25, navy);
      label(task, X, 73, 14, sealed ? white : cyan);
      occupied.push({x:X, y:73});
    }
    const labelY = (x,y) => Math.abs(x - X) < 96 && Math.abs(y - Y) < 46 ? Y - 48 : y;
    for (const e of enemies) {
      if (
        e.hp <= 0 ||
        !(
          e.callAt > t || e.sentUntil > t ||
          e.warn > 0 ||
          e.flash > 0 ||
          e.state === "recover" ||
          e.state === "interrupted" ||
          game.blockers?.includes(e)
        )
      )
        continue;
      point.set(e.x, e.y + e.h + 0.25, e.z).project(cam);
      if (point.z > 0 && point.z < 1) {
        const x = X * (1 + point.x);
        const y = labelY(x, Y * (1 - point.y));
        occupied.push({ x, y });
        if (e.callAt > t || e.sentUntil > t) occupied.push({ x, y: y - 36 });
      }
    }
    const targets = game.rules >= 7
      ? hunt(game) ? [-2] : sealed ? [0, 1] : p.z > 32 ? [2] : [2, 0, 1]
      : outer ? options(game).map(n=>n+3) : [2, 0, 1];
    for (const i of targets) {
      if (game.zone === i || game.progress[i] >= 1) continue;
      const s = i === -2 ? { ...enemies.find(e=>e.carrier), name:"◆ 鍵の敵" } : outer ? locations(game)[i-3] : sites[i],
        dist = Math.round(Math.hypot(p.x - s.x, p.z - s.z));
      const angle = Math.atan2(Math.sin(bearing(s)), Math.cos(bearing(s)));
      point.set(s.x, 3.3, s.z).project(cam);
      const behind = point.z > 1 || point.z < -1;
      if (i !== 2 && behind && !sealed) continue;
      const margin = s.effect && !p.ads ? 100 : 62;
      const x = clamp(behind ? (angle > 0 ? w : 0) : X * (1 + point.x), margin, w - margin);
      let y = clamp(behind ? Y : Y * (1 - point.y) - 24, 96, h - 118);
      // Reserve the reticle, both damage-number lanes, and the notification band.
      if (Math.abs(x - X) < 136 && Math.abs(y - Y) < 82) y = Y - 86;
      const blocked = (row) =>
        (Math.abs(x - X) < 148 && Math.abs(row - Y + 128) < 29) ||
        (Math.abs(x - X) < 136 && Math.abs(row - Y) < 82) ||
        occupied.some((xy) => Math.abs(x - xy.x) < 105 && Math.abs(row - xy.y) < 28);
      const start = y;
      while (blocked(y) && y > 92) y -= 30;
      if (y < 82 || blocked(y)) {
        y = start;
        while (blocked(y) && y < h - 116) y += 30;
      }
      const benefit = outer && s.effect && !p.ads ? s.effect : i >= 0 && i < 2 && dist <= 30 && !p.ads && !p.hurt && x >= 90 && x <= w - 90
        ? i === 1 && !game.pulseUsed ? "波動停止" : relayBenefit(i, game)
        : "";
      const tag = [i === 2 && sealed ? "封鎖" : s.name, benefit, dist + "m"].filter(Boolean).join("  ");
      occupied.push({ x, y });
      c.font = "bold 14px sans-serif";
      const half = Math.max(45, Math.ceil(c.measureText(tag).width/2)+15);
      rect(x - half, y - 17, half * 2, 23, navy);
      label((x === margin ? "‹ " : "") + tag + (x === w - margin ? " ›" : ""), x, y, 14, i === -2 ? "#ffd07a" : outer || (i === 2 && !sealed) ? cyan : white);
    }
    // Robots standing one behind another would pile their figures up: the nearest keeps its own.
    const figures = [];
    const order = game.log ? [...enemies].sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)) : enemies;
    for (const e of order) {
      if (e.hp <= 0) continue;
      const block = game.blockers?.includes(e);
      const target = point.set(e.x, e.y + e.h * 0.78, e.z);
      if (!lineClear(cam.position, target, boxes)) continue;
      const sensor = counterTarget(e, cam.position, boxes);
      if (sensor) {
        point.copy(sensor).project(cam);
        if (point.z > 0 && point.z < 1) {
          const r = Math.max(
            6,
            (sensor.r * Y * cam.projectionMatrix.elements[5]) / cam.position.distanceTo(sensor),
          );
          c.save();
          c.translate(X * (1 + point.x), Y * (1 - point.y));
          for (let j = 0; j < 4; j++) {
            c.rotate(Math.PI / 2);
            c.beginPath();
            c.arc(0, 0, r, 0.27, 1.3);
            c.strokeStyle = navy;
            c.lineWidth = 4;
            c.stroke();
            c.strokeStyle = "#ffdf78";
            c.lineWidth = 2;
            c.stroke();
          }
          c.restore();
        }
      }
      point.set(e.x, e.y + e.h + 0.25, e.z);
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
      // An open cell has its own ring, below: no words over the one thing to look at.
      if (e.cell && open(e)) continue;
      const x = X * (1 + point.x);
      const y = labelY(x, Y * (1 - point.y));
      if (e.callAt > t && !e.warn) {
        const amber = "#ffd07a";
        label("通信中 ・ 撃破で阻止", x, y - 36, 14, amber);
        rect(x - 38, y - 29, 76, 4, navy);
        rect(x - 37, y - 28, 74 * (e.callAt - t) / callDelay, 2, amber);
      } else if (e.sentUntil > t) label("位置を送信", x, y - 26, 14, danger);
      if (e.callAt > t || e.warn > 0 || block || e.flash > 0 || e.state === "recover" || e.state === "interrupted") {
        label(
          (e.warn > 0 && (e.type === "Hound" || e.charge) && e.warn <= rush.lock
            ? "突進  "
            : block
              ? "妨害  "
              : e.warn
                ? sensor
                  ? "迎撃  "
                  : "!  "
                : e.state === "recover" || e.state === "interrupted"
                  ? "隙  "
                  : "") + e.type,
          x,
          y - 8,
          14,
          e.warn || block ? danger : e.state === "recover" || e.state === "interrupted" ? cyan : white,
        );
        rect(x - 31, y - 3, 62, 5, navy);
        if (e.shield) rect(x - 30, y + 1, (60 * e.shield) / (e.shieldFull || profiles[e.type][1]), 2, cyan);
        rect(x - 30, y - 2, (60 * e.hp) / (e.full || profiles[e.type][0] + 4 * ((e.level || 1) - 1)), 3, danger);
      }
      if (e.parts && !figures.some((f) => Math.abs(f.x - x) < 24 && Math.abs(f.y - y) < 40)) {
        figures.push({ x, y });
        figure(e, x + 52, y - 6);
      }
    }
    // An open cell: what to shoot, for as long as the ring takes to close.
    for (const e of enemies) {
      if (!(e.hp > 0 && e.cell && open(e))) continue;
      const v = heart(e);
      point.set(v.x, v.y, v.z).project(cam);
      if (point.z > 1 || point.z < 0) continue;
      const x = clamp(X * (1 + point.x), 40, w - 40),
        y = clamp(Y * (1 - point.y), 40, h - 40),
        r = clamp(620 / Math.hypot(v.x - p.x, v.z - p.z), 24, 90);
      for (const [colour, width] of [[navy, 8], ["#ffd07a", 4]]) {
        c.beginPath();
        c.arc(x, y, r, -Math.PI / 2, (2 * (e.frozen > t ? 1 : e.warn / cell.wind) - 0.5) * Math.PI);
        c.strokeStyle = colour;
        c.lineWidth = width;
        c.stroke();
      }
    }
    game.gates?.forEach((gate, i) => gateSign(gate, i, cam, X, Y, w));
    const z = game.zone,
      healing = p.heal > 0,
      stuck = game.blockers?.length;
    if (game.firstAssist && z < 0 && !p.reload && t < 4 && !p.shots && !p.ads && !healing && !p.hurt) {
      rect(X - 143, h * 0.72 - 18, 286, 28, navy);
      label("敵の近くで構えると照準が追います", X, h * 0.72, 14, cyan);
    }
    if (z >= 0 || healing || p.reload > 0) {
      const progress = healing
        ? p.heal / tuning.healTime
        : z >= 0
          ? game.progress[z]
          : 1 - p.reload / g.refill;
      const node = currentLink(game);
      const txt = healing
        ? "治療中"
        : z >= 0
          ? stuck
            ? "制圧停止  /  " + game.blockers[0].type
            : z >= 3 ? locations(game)[z - 3].name + " 制圧まで"
            : z === 2
              ? "コア奪取まで"
              : sites[z].name + "  " + relayBenefit(z, game)
          : "リロード";
      const y = w < h ? Y + 128 : h * 0.74;
      if (node && !healing) {
        const link = game.link;
        point.copy(node).project(cam);
        const arrow =
          Math.abs(point.x) > 0.89 || point.z > 1 || point.z < 0
            ? Math.sin(bearing(node)) < 0
              ? "◀ "
              : "▶ "
            : "";
        rect(X - 106, y - 49, 212, 28, navy);
        label(
          arrow +
            ((link.index ? "連続リンク" : "金の輪を撃つ") + "  −" + linkSeconds(game, link.index) + "秒"),
          X,
          y - 30,
          14,
          "#ffdf78",
        );
        if (link.index) rect(X - 106, y - 24, (212 * (link.expires - t)) / linkRules.window, 3, "#ffdf78");
      }
      rect(X - 106, y - 20, 212, 36, navy);
      const remaining = z >= 2 && !healing && !stuck
        ? (Math.ceil((1 - progress) * (z >= 3 ? holdTime(game) : tuning.capture[+game.a + +game.b]) * 10) / 10).toFixed(1) + "秒"
        : Math.floor(progress * 100) + "%";
      label(txt + "   " + remaining, X, y, 15, stuck ? danger : white);
      rect(X - 95, y + 8, 190, 5, navy);
      rect(X - 95, y + 8, 190 * progress, 5, stuck ? danger : cyan);
    }
    while (pop.length && t - pop[0].time > 0.46) pop.shift();
    for (const hit of pop) {
      const age = t - hit.time;
      const lane = hit === pop.at(-1) ? 1 : -1;
      c.globalAlpha = clamp((0.46 - age) * 5, 0, 1);
      label(hit.damage, X + 56 * lane, Y - 19 - 76 * age, 18 + 5 * Math.exp(-30 * age), hit.color);
    }
    if (game.pulseAt > t && game.zone === 2) {
      const remaining = game.pulseAt - t;
      c.globalAlpha = 1;
      rect(X - 147, Y - 148, 294, 29, navy);
      rect(X - 147, Y - 148, 4, 29, danger);
      label(
        "コア波動  " + remaining.toFixed(1) + "秒   " + prompt("Space") + "ジャンプで回避",
        X,
        Y - 128,
        15,
        remaining < 0.5 ? danger : white,
      );
    } else if (t < until) {
      c.globalAlpha = clamp((until - t) * 6, 0, 1);
      const finish = notice === "kill";
      const top = Y - 128 + (finish ? 7 * Math.exp(-18 * (t - kill)) : 0);
      rect(X - 98, top - 20, 196, 28, navy);
      rect(X - 98, top - 20, 3, 28, finish ? danger : cyan);
      label(banner, X, top, 15, finish ? white : cyan);
    }
    if (t - evade < 0.5 && t - impact > 0.3) {
      c.globalAlpha = 0.85 * (1 - ((t - evade) / 0.5) ** 2);
      label(reward, X, Y + 48, 13, cyan);
    }
    c.globalAlpha = 1;
    c.save();
    c.translate(X, Y);
    if (p.charge > 0) {
      c.beginPath();
      const radius = 28 - 10 * p.charge;
      c.arc(0, 0, radius, 0, Math.PI * 2);
      c.lineWidth = 3;
      c.strokeStyle = navy;
      c.stroke();
      c.beginPath();
      c.arc(0, 0, radius, -Math.PI / 2, Math.PI * (2 * p.charge - 0.5));
      c.lineWidth = 2;
      const threshold = gear[p.slot].minimum;
      c.strokeStyle = p.charge + 1e-8 >= threshold ? "#ffbb53" : cyan;
      c.stroke();
      c.save();
      c.rotate(2 * Math.PI * threshold);
      rect(-1.5, -radius - 4, 3, 8, "#ffbb53");
      c.restore();
    }
    const finish = t - kill < 0.31;
    const broken = t - fracture < 0.25;
    const spread = 7 + 5 * (p.kick || 0) + Math.min(5, Math.hypot(p.vx || 0, p.vz || 0));
    for (let i = 0; i < 4; i++) {
      if (p.ads < 0.5) {
        rect(spread - 1, -1.5, 8, 3, navy);
        rect(spread, -0.8, 6, 1.6, white);
      }
      if (p.charge > 0) {
        rect(34 - p.charge * 12, -1, 3 + p.charge * 4, 2, cyan);
      }
      if (t - marker < 0.17 || finish || broken) {
        c.save();
        c.rotate(Math.PI / 4);
        const age = t - marker;
        const start = 7 + 6 * Math.exp(-36 * age);
        c.globalAlpha = clamp((0.17 - age) * 18, 0, 1);
        rect(start - 1, -2.1, 11, 4.2, navy);
        rect(start, -1.3, 9, 2.6, color);
        if (finish) {
          const u = (t - kill) / 0.31;
          c.globalAlpha = 1 - u * u;
          rect(9 + u * 13, -1.8, 14 * (1 - u), 3.6, danger);
          rect(19 + u * 20, -1, 4, 2, white);
        } else if (broken) {
          const u = (t - fracture) / 0.25;
          c.globalAlpha = 1 - u;
          c.beginPath();
          c.arc(0, 0, 16 + u * 23, -0.42, 0.42);
          c.lineWidth = 2;
          c.strokeStyle = cyan;
          c.stroke();
        }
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
      prompt("KeyQ") +
        (p.cool ? p.cool.toFixed(1) + "s" : "加速") +
        "     " +
        prompt("KeyE") +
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
    // The parts on the gun, over its panel.
    (p.mods || []).forEach((k, i) => {
      rect(w - 185 + i * 56, y - 94, 48, 46, navy);
      picture(partGlyphs[k], w - 161 + i * 56, y - 71, 32, white);
    });
    // The run's parts now: each lights up when it does something, so what happened has a name.
    (p.forms || []).forEach((k, i) => {
      const fresh = i === p.forms.length - 1 ? clamp(1 - (t - (p.fitted ?? -9)) / 0.9, 0, 1) : 0,
        on = Math.max(fresh, clamp(1 - (t - (lit[k] ?? -9)) / 0.35, 0, 1)),
        colour = tint(k),
        // A kept part and three gates make four: the row grows inward from the panel's right end.
        x = w - 185 + (i - Math.max(0, p.forms.length - 3)) * 56,
        lift = 4 * on;
      rect(x, y - 94 - lift, 48, 46, navy);
      c.globalAlpha = 0.45 * on;
      rect(x, y - 94 - lift, 48, 46, colour);
      c.globalAlpha = 1;
      rect(x, y - 51 - lift, 48, 3, colour);
      picture(partGlyphs[k], x + 24, y - 73 - lift, 32 + 6 * on, white, on > 0.5 ? white : colour);
    });
    // Through a gate: the new place comes up out of the light.
    const since = t - (game.entered ?? -9);
    if (since < 0.45) {
      c.globalAlpha = (1 - since / 0.45) ** 2;
      rect(0, 0, w, h, white);
      c.globalAlpha = 1;
    }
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
