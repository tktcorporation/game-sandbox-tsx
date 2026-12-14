import "./style.css";
import { music } from "./music";
import * as T from "three";
import { scene, drawRaid, animateCourt, cam, renderer, overview, gem, posts, coreZ } from "./fort";
import { deploy, Battle, controls, mute, muted, tone } from "./battle";
import { icon, insignia } from "./icons";
import { KINDS, type Kind } from "../keep/sim/kinds";
import {
  KIND_ORDER,
  parseProfile,
  finishUpgrade,
  startUpgrade,
  upgradeCost,
  UPGRADE,
  place,
  slotsUsed,
  cannotPlace,
  PAY,
} from "../keep/meta/profile";
import { me, findRival, reportAttack, readMe, sendDefence } from "../keep/net";
import { postDefence, rivalStars, type Rival } from "../keep/meta/versus";
import { localRival } from "../keep/meta/bots";

const stage = document.querySelector("#stage")!,
  ui = document.createElement("div"),
  canvas = renderer.domElement;
ui.id = "ui";
const cover = document.createElement("div");
cover.id = "cover";
cover.innerHTML = Array.from(
  { length: 30 },
  (_, i) => `<i style="left:${(i * 37) % 100}%;top:${(i * 73) % 100}%;animation-delay:-${i * 0.72}s"></i>`,
).join("");
stage.append(canvas, cover, ui);
const esc = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const button = (id: string, label: string, style = "", title = "") =>
  `<button class="${style}" data-id="${id}" ${title ? 'aria-label="' + title + '" title="' + title + '"' : ""}>${label}</button>`;
const panel = (title: string, body: string, actions = button("home", "戻る")) =>
  `<div class="shade"><section class="panel"><h2>${title}</h2>${body}<div class="row">${actions}</div></section></div>`;
const names = ["正門", "西門", "東門"],
  roles = ["左右に移動", "高い耐久力", "接近して突進", "空中を移動", "遠距離から攻撃", "定位置で連射"];
const roster = ["シロ", "ヤマブキ", "アカネ", "ツバメ", "アオイ", "モス"];
const portrait = (i: number) =>
  `<i class="portrait" style="background-position:${(i % 3) * 50}% ${Math.floor(i / 3) * 100}%"></i>`;
const saveKey = "keep.profile";
function load() {
  try {
    return parseProfile(JSON.parse(localStorage.getItem(saveKey) ?? "null"));
  } catch {
    return parseProfile(null);
  }
}
let profile = finishUpgrade(load(), Date.now()),
  info: Awaited<ReturnType<typeof readMe>> = null;
let mode = "home",
  choice: Kind | null = "rifle",
  entry = 0,
  online = false,
  rival: Rival,
  battle: Battle,
  notice = "",
  result = "",
  request = 0;
const troops = () => postDefence(profile.defence, profile.levels);
let sending = Promise.resolve();
function save(sync = true) {
  try {
    localStorage.setItem(saveKey, JSON.stringify(profile));
  } catch {
    notice = "保存できませんでした";
  }
  if (sync) {
    const snapshot = troops();
    sending = sending.then(async () => {
      await sendDefence(snapshot);
      info = await readMe();
      const n = document.querySelector("#cups");
      if (n) n.textContent = String(info?.trophies ?? 0);
      if (mode === "log") draw();
    });
  }
}
const touch = matchMedia("(pointer:coarse)").matches || navigator.maxTouchPoints > 0;
function resize() {
  const w = innerWidth,
    h = innerHeight,
    aspect = w / h,
    edit = mode === "edit",
    scout = mode === "scout";
  const size = Math.max(edit ? 57 : scout ? 55 : 51, (edit ? 49 : 60) / aspect);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5, Math.sqrt(1800000 / (w * h))));
  renderer.setSize(w, h);
  cam.aspect = aspect;
  cam.fov = aspect < 1 ? 88 : 72;
  cam.updateProjectionMatrix();
  overview.position.set(edit ? 0 : 8, 85, edit ? 8 : 32);
  overview.lookAt(0, edit ? -2 : 1, 0);
  overview.updateMatrixWorld();
  Object.assign(overview, { left: (-size * aspect) / 2, right: (size * aspect) / 2, top: size / 2, bottom: -size / 2 });
  overview.updateProjectionMatrix();
  if (edit || scout) draw();
}
function show(next: string) {
  mode = next;
  notice = "";
  if (mode === "edit") deploy(troops());
  if (mode === "home" || mode === "pause") fingers.clear();
  if (mode === "scout") deploy(rival.soldiers, true);
  resize();
  draw();
}
function draw() {
  const focus = (document.activeElement as HTMLElement)?.dataset.id;
  ui.className = mode;
  cover.hidden = ["fight", "pause", "scout", "edit"].includes(mode);
  canvas.style.visibility = cover.hidden ? "visible" : "hidden";

  if (mode !== "fight") ui.style.boxShadow = "";
  const money = `<div class="badge" title="資材">${icon("box")}${profile.res.toLocaleString()}</div>`;
  const back = button("home", "戻る");
  let html = "";
  if (mode === "home") {
    html = `<header class="top"><div class="player">${icon("crest")}<div><small>KEEPER</small>${esc(me.name)}</div></div>
 <div class="row"><div class="badge" title="トロフィー">${icon("cup")}<span id="cups">${info?.trophies ?? 0}</span></div>${money}${button("sound", icon(muted ? "off" : "sound"), "round", muted ? "音をオン" : "音をオフ")}${button("help", icon("help"), "round", "遊び方")}</div></header>
 <main><h1>${insignia}</h1><div class="sub">夕凪二丁目 <span>YŪNAGI / 02</span></div>
 <nav>${button("attack", icon("raid") + "砦を攻める" + icon("arrow"), "attack gold")}
 ${button("army", icon("army") + "守備隊<small>UNITS</small>", "menu")}${button("edit", icon("map") + "防衛配置<small>DEPLOY</small>", "menu")}${button("log", icon("log") + "防衛記録<small>LOG</small>", "menu")}</nav></main>
 <aside><span class="signal"></span> 18:42 <i></i> 雨上がり</aside>`;
  } else if (mode === "edit") {
    html = `<div class="top"><div class="bar">配置　${slotsUsed(profile.defence)} / 16 枠</div>${button("home", "完了", "gold")}</div>`;
    for (const { x, z, id } of posts) {
      const p = new T.Vector3(x, 0, z).project(overview),
        k = profile.defence[id];
      html += `<button class="point ${k ? "full" : ""}" data-id="at${id}" style="left:${50 + p.x * 50}%;top:${50 - p.y * 50}%" aria-label="持ち場 ${posts.findIndex((p) => p.id === id) + 1} ${k ? KINDS[k].name : "空き"}">${k ? KINDS[k].name[0] : "＋"}</button>`;
    }
    html += `<div class="picker row">${[...KIND_ORDER, null].map((k) => button("pick" + (k ?? ""), k ? portrait(KIND_ORDER.indexOf(k)) + KINDS[k].name + "<small>" + KINDS[k].slots + " 枠</small>" : "外す", k === choice ? "picked" : "")).join("")}</div>`;
  } else if (mode === "army") {
    const up = profile.up;
    html = panel(
      "守備隊　" + icon("box") + " " + profile.res,
      `<p>${up ? KINDS[up.kind].name + ' 強化中　残り <strong id="clock"></strong>' : "兵種を選んで強化すると、耐久力と攻撃力が上がります。"}</p><div class="grid">${KIND_ORDER.map(
        (k, i) => {
          const level = profile.levels[k];
          return button(
            "up" + k,
            portrait(i) +
              "<b>" +
              roster[i] +
              "</b>" +
              KINDS[k].name +
              " Lv." +
              level +
              "<small>" +
              roles[i] +
              "</small><strong>" +
              (level >= 5 ? "最大" : icon("box") + " " + upgradeCost(k, level + 1)) +
              "</strong>",
          );
        },
      ).join("")}</div>`,
      back + button("edit", "配置を編集", "gold"),
    );
  } else if (mode === "help") {
    html = panel(
      "遊び方",
      "<p>「防衛配置」で兵種と持ち場を順に選び、自分の核を守ろう。守りは対戦相手の攻撃に自動で応戦します。</p><p>「砦を攻める」で相手の砦へ。奥の青い核の近くにいる守備兵を倒し、オレンジの輪の中に10秒間立つと勝利。集めた資材で兵士を強化できます。</p><p>" +
        instructions() +
        "</p>",
    );
  } else if (mode === "log") {
    html = panel(
      "防衛記録",
      !info
        ? "<p>サーバー未接続です。AIの砦を攻められます。</p>"
        : (info.shield > Date.now() ? "<p>保護中　残り " + Math.ceil((info.shield - Date.now()) / 60000) + " 分</p>" : "") +
            (info.attacked
              .map(
                (a) =>
                  `<p>${esc(a.by)} ${a.bot ? "AI" : ""}　<strong>${a.won ? "陥落" : "防衛成功"}</strong>　${a.delta > 0 ? "+" : ""}${a.delta} 🏆<br><small>${new Date(a.at).toLocaleString("ja-JP")}</small></p>`,
              )
              .join("") || "<p>まだ攻撃を受けていません。</p>"),
    );
  } else if (mode === "search") html = panel("相手を探しています…", "");
  else if (mode === "scout") {
    const [gx, gz] = [
      [0, 18],
      [-18, 2],
      [18, 2],
    ][entry];
    const pin = new T.Vector3(gx, 1, gz).project(overview);
    const markers = rival.soldiers
      .map((soldier) => {
        const site = posts.find((p) => p.id === soldier.spot)!;
        const v = new T.Vector3(site.x, 1, site.z).project(overview);
        return `<span class="marker" style="left:${50 + v.x * 50}%;top:${50 - v.y * 50}%" aria-label="${KINDS[soldier.kind].name}">${KINDS[soldier.kind].name[0]}</span>`;
      })
      .join("");
    html = `${markers}<div class="gate" style="top:${50 - pin.y * 50}%;left:${50 + pin.x * 50}%">${names[entry]}</div><div class="top"><div class="bar">${esc(rival.name)} ${rival.bot ? "AI" : ""}　<strong>${"★".repeat(rivalStars(rival.soldiers))}</strong><br><small>守備兵 ${rival.soldiers.length} 体　${online ? "対戦" : "オフライン"}</small></div>${back}</div>
 <div class="orders">入口を選択　 /　核を10秒間占領　　${touch ? "左で移動、右で視点操作" : "WASD 移動　マウス 視点・射撃"}</div><div class="row foot">${button("next", "次の相手")}${names.map((n, i) => button("gate" + i, n, i === entry ? "picked" : "")).join("")}${button("go", "出撃", "gold")}</div>`;
  } else if (mode === "fight") {
    html = `<div class="top"><div class="bar" id="goal"></div>${button("pause", "Ⅱ", "round", "一時停止")}</div><div id="aim"></div><div id="occupation"><i></i></div><div id="cross"></div><div class="bottom"><div class="bar" id="health"></div>${button("ward", "シールド", "ward")}${button("reload", "", "bar", "リロード")}</div>${touch ? '<div id="pad"><i></i></div><button class="shoot">射撃</button>' : ""}`;
  } else if (mode === "pause")
    html = panel("一時停止", "<p>" + instructions() + "</p>", button("leave", "撤退") + button("resume", "続ける", "gold"));
  else if (mode === "result") html = result;
  ui.innerHTML = html;
  if (notice) {
    const tip = document.createElement("div");
    tip.className = "bar";
    tip.style.cssText =
      "position:absolute;top:14%;left:50%;transform:translateX(-50%);white-space:nowrap;pointer-events:none";
    tip.textContent = notice;
    ui.append(tip);
  }
  if (focus && mode !== "fight") {
    const next =
      ui.querySelector<HTMLElement>(`[data-id="${focus}"]`) ?? ui.querySelector<HTMLElement>("button.gold,button");
    next?.focus({ preventScroll: true });
  }
}
function instructions() {
  return touch
    ? "左のパッドで移動、右側をスワイプして視点移動。射撃を長押し。「シールド」で2.5秒間ダメージを防ぎます。"
    : "WASD で移動、マウスで視点移動、左クリックで連射。Shift で走り、R で再装填。E でシールドを発動し、2.5秒間無敵。Esc で一時停止。";
}
async function search(skip?: string) {
  show("search");
  const id = ++request;
  const found = await Promise.race([findRival(skip), new Promise<null>((r) => setTimeout(() => r(null), 3500))]);
  if (mode !== "search" || id !== request) return;
  online = !!found && found !== "none";
  const match = found && found !== "none" ? found : localRival(skip);
  if (match === "none") return show("home");
  rival = match;
  entry = 0;
  show("scout");
}
function end(win: boolean) {
  const earned = battle.loot + (win ? PAY.core[rivalStars(rival.soldiers)] : 0);
  profile.res += earned;
  save(false);
  battle.clear();
  result = panel(
    win ? "核を奪取！" : "攻略失敗",
    `<p>${esc(rival.name)}　撃破 ${battle.downs} / ${rival.soldiers.length}</p><h2>${icon("box")} +${earned}</h2><p id="score">${online ? "集計中…" : "オフライン戦"}</p>`,
    button("home", "ホームに戻る", "gold"),
  );
  show("result");
  if (win) ui.classList.add("victory");
  document.exitPointerLock?.();
  tone(win ? 470 : 190, 0.6, win ? 960 : 60);
  if (online) {
    const finished = battle;
    reportAttack(rival.id, win, battle.downs, rival.soldiers.length).then((n) => {
      const score = document.querySelector("#score");
      if (score && finished === battle)
        score.textContent = n === null ? "対戦結果を送信できませんでした" : "トロフィー　" + n;
      if (n !== null && info) info.trophies = n;
      const cups = document.querySelector("#cups");
      if (cups && n !== null) cups.textContent = String(n);
    });
  }
}
function pause() {
  if (mode !== "fight") return;
  controls.keys.clear();
  controls.fire = false;
  controls.x = controls.y = 0;
  show("pause");
  document.exitPointerLock?.();
}
function act(id: string) {
  if (id === "sound") mute();
  music(!muted);
  tone(570, 0.1, 855);
  notice = "";
  switch (id) {
    case "log":
      show("log");
      void readMe().then((data) => {
        if (data) {
          info = data;
          if (mode === "log") draw();
        }
      });
      return;
    case "attack":
      return void search();
    case "next":
      return void search(rival.id);
    case "go":
      battle = new Battle(rival.soldiers, entry);
    // fall through to acquire the pointer during the button gesture
    case "resume":
      show("fight");
      if (!touch) canvas.requestPointerLock?.()?.catch(() => {});
      return;
    case "pause":
      return pause();
    case "leave":
      return end(false);
    case "ward":
      battle.protect();
      return;
    case "sound":
      break;
    case "reload":
      if (battle.ammo < 30 && battle.reload <= 0) battle.reload = 1.25;
      return;
    default:
      if (id.startsWith("gate")) entry = Number(id.slice(4));
      else if (id.startsWith("pick")) choice = (id.slice(4) as Kind) || null;
      else if (id.startsWith("at")) {
        const spot = id.slice(2),
          err = cannotPlace(profile, spot, choice);
        if (err) notice = err === "room" ? "配置枠の空きが足りません" : "ここには配置できません";
        else {
          profile = place(profile, spot, choice);
          deploy(troops());
          save();
        }
      } else if (id.startsWith("up")) {
        const k = id.slice(2) as Kind,
          to = profile.levels[k] + 1,
          cost = upgradeCost(k, to);
        if (profile.up || to > 5 || profile.res < cost)
          notice = profile.up ? "強化中です" : to > 5 ? "最大レベルです" : "資材が " + (cost - profile.res) + " 足りません";
        else {
          ui.innerHTML = panel(
            KINDS[k].name + " を強化",
            `<p>Lv.${to - 1} → Lv.${to}　資材 ${cost}　${UPGRADE.minutes[to]} 分</p>`,
            button("army", "戻る") + button("buy" + k, "強化する", "gold"),
          );
          return;
        }
      } else if (id.startsWith("buy")) {
        profile = startUpgrade(profile, id.slice(3) as Kind, Date.now());
        save(false);
      } else return show(id);
  }
  draw();
}
ui.onclick = (e) => {
  const id = (e.target as HTMLElement).closest("button")?.dataset.id;
  if (id) act(id);
};
function nav(key: string) {
  if (mode === "fight") {
    if (key === "Escape") pause();
    return;
  }
  if (key === "Escape") {
    if (mode === "pause") act("resume");
    else if (mode !== "home") act("home");
    return;
  }
  const buttons = Array.from(ui.querySelectorAll("button"));
  const current = buttons.find((b) => b === document.activeElement);
  if (!current) {
    (mode === "pause"
      ? buttons.at(-1)
      : mode === "home"
        ? ui.querySelector<HTMLButtonElement>(".attack")
        : buttons[0]
    )?.focus();
    return;
  }
  if (key === "Enter" || key === " ") {
    current.click();
    return;
  }
  const rect = current.getBoundingClientRect();
  let best = Infinity,
    target = current;
  for (const b of buttons) {
    const r = b.getBoundingClientRect(),
      x = r.left - rect.left + (r.width - rect.width) / 2,
      y = r.top - rect.top + (r.height - rect.height) / 2;
    const [d, v] = key === "ArrowLeft" ? [-x, y] : key === "ArrowRight" ? [x, y] : key === "ArrowUp" ? [-y, x] : [y, x];
    const score = d + Math.abs(v) * 2 + (v * v) / d;
    if (d > 2 && score < best) {
      target = b;
      best = score;
    }
  }
  target.focus();
}
window.onkeydown = (e) => {
  if (mode === "fight") {
    controls.keys.add(e.code);
    if (e.code === "KeyE" && !e.repeat) battle.protect();
  }
  if (["Escape", "Enter", " ", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
    e.preventDefault();
    if (!e.repeat || e.key.startsWith("Arrow")) nav(e.key);
  }
};
window.onkeyup = (e) => controls.keys.delete(e.code);
window.onblur = pause;
document.onpointerlockchange = () => {
  if (!document.pointerLockElement && !touch) pause();
};
const fingers = new Map<number, { x: number; y: number; action: string }>();
window.onpointerdown = (e) => {
  if (mode !== "fight") return;
  const t = e.target as HTMLElement;
  const action = t.closest("#pad") ? "move" : t.closest(".shoot") ? "fire" : t === canvas ? "look" : "";
  if (!action) return;
  if (e.button === 2) {
    battle.protect();
    return;
  }
  if (e.pointerType !== "mouse") t.setPointerCapture(e.pointerId);
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, action });
  if (action === "fire" || (action === "look" && e.pointerType === "mouse")) controls.fire = true;
};
canvas.oncontextmenu = (e) => e.preventDefault();
window.onpointermove = (e) => {
  if (mode !== "fight") return;
  const f = fingers.get(e.pointerId);
  if (document.pointerLockElement) battle.look(e.movementX * 0.0024, e.movementY * 0.0024);
  else if (f?.action === "look") {
    battle.look((e.clientX - f.x) * 0.005, (e.clientY - f.y) * 0.005);
    f.x = e.clientX;
    f.y = e.clientY;
  } else if (f?.action === "move") {
    controls.x = T.MathUtils.clamp((e.clientX - f.x) / 32, -1, 1);
    controls.y = T.MathUtils.clamp((e.clientY - f.y) / 32, -1, 1);
    ui.querySelector<HTMLElement>("#pad i")!.style.transform = `translate(${controls.x * 26}px,${controls.y * 26}px)`;
  }
};
window.onpointerup = window.onpointercancel = (e: PointerEvent) => {
  const f = fingers.get(e.pointerId);
  fingers.delete(e.pointerId);
  if (f?.action === "move") {
    controls.x = controls.y = 0;
    ui.querySelector("#pad i")?.removeAttribute("style");
  }
  if (f?.action === "fire" || e.pointerType === "mouse") controls.fire = false;
};
window.onresize = resize;
let previous = performance.now(),
  padState: boolean[] = [];
function frame(t: number) {
  const dt = Math.min(0.1, (t - previous) / 1000);
  previous = t;
  const pad = navigator.getGamepads?.()[0];
  if (pad) {
    const keys = [
      "Enter",
      "Escape",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "Escape",
      "",
      "",
      "ArrowUp",
      "ArrowDown",
      "ArrowLeft",
      "ArrowRight",
    ];
    if (mode === "fight") {
      const axis = (i: number) => (Math.abs(pad.axes[i]) > 0.16 ? pad.axes[i] : 0);
      controls.x = axis(0);
      controls.y = axis(1);
      controls.fire = !!pad.buttons[7]?.pressed;
      if (pad.buttons[4]?.pressed && !padState[4]) battle.protect();
      battle.look(axis(2) * dt * 2.25, axis(3) * dt * 1.6);
    }
    pad.buttons.forEach((b, i) => {
      if (b.pressed && !padState[i] && keys[i]) nav(keys[i]);
      padState[i] = b.pressed;
    });
  }
  if (profile.up) {
    const left = Math.ceil((profile.up.done - Date.now()) / 1000);
    const clock = document.querySelector("#clock");
    if (clock) clock.textContent = Math.floor(left / 60) + "分 " + (left % 60) + "秒";
    if (left <= 0) {
      profile = finishUpgrade(profile, Date.now());
      save();
      if (mode === "army") draw();
    }
  }
  gem.rotation.y = t * 0.001;
  gem.position.y = 3 + Math.sin(t * 0.002) * 0.24;
  if (mode === "fight") {
    for (let i = 0; i < Math.ceil(dt * 60); i++) battle.step(dt / Math.ceil(dt * 60));
    const el = (id: string) => document.getElementById(id)!;
    const p = cam.position,
      d = Math.hypot(p.x, p.z - coreZ);
    el("goal").textContent = "核まで " + Math.round(d) + " m　撃破 " + battle.downs;
    if (el("health").dataset.hp !== String(battle.hp)) {
      el("health").dataset.hp = String(battle.hp);
      el("health").innerHTML =
        `<div class="status"><div>HP <b>${battle.hp} / 150</b></div><progress max="150" value="${battle.hp}"></progress></div>`;
    }
    ui.querySelector<HTMLElement>("[data-id=reload]")!.textContent = battle.reload > 0 ? "再装填中" : battle.ammo + " / 30";
    const ward = ui.querySelector<HTMLElement>(".ward")!;
    const wardLabel =
      battle.ward > 0
        ? "シールド　" + battle.ward.toFixed(1)
        : battle.cooldown > 0
          ? "シールド　" + Math.ceil(battle.cooldown) + "s"
          : touch
            ? "シールド"
            : "シールド　E";
    if (ward.textContent !== wardLabel) ward.textContent = wardLabel;
    ui.classList.toggle("protected", battle.ward > 0);
    const angle = Math.atan2(-p.x, p.z - coreZ) + battle.yaw;
    el("aim").textContent =
      d < 3.5
        ? battle.guarded
          ? "核の守備兵を倒せ"
          : "占領中　" + Math.floor(battle.capture * 100) + "%"
        : Math.cos(angle) > 0.94
          ? "◆ 核を奪え"
          : Math.sin(angle) > 0
            ? "核 →"
            : "← 核";
    const occupation = el("occupation");
    occupation.hidden = d >= 3.5 && battle.capture === 0;
    occupation.firstElementChild!.setAttribute("style", "transform:scaleX(" + battle.capture + ")");
    for (const hit of battle.hits) {
      const pt = hit.pos.project(cam);
      const num = document.createElement("b");
      num.className = "strike" + (hit.final ? " final" : "");
      num.textContent = hit.value + (hit.final ? " ✦" : "");
      num.style.left = 53 + pt.x * 50 + Math.random() * 3 + "%";
      num.style.top = 46 - pt.y * 50 + "%";
      ui.append(num);
      setTimeout(() => num.remove(), 630);
    }
    battle.hits.length = 0;
    el("cross").className = battle.hit > 0 ? "hit" : "";
    ui.style.boxShadow = battle.hurt > 0 ? "inset 0 0 75px #f42" : "";
    if (!battle.hp || battle.capture >= 1) {
      ui.style.boxShadow = "";
      end(battle.hp > 0);
    }
  }
  if (cover.hidden) animateCourt(t * 0.001, mode === "fight" || mode === "pause");
  if (cover.hidden) {
    if (mode === "fight" || mode === "pause") drawRaid(dt);
    else renderer.render(scene, overview);
  }
  requestAnimationFrame(frame);
}
show("home");
save();
requestAnimationFrame(frame);
