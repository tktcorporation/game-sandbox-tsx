import { rivals } from "./rivals.js";
import { capture, checkpoint, restore } from "./replay.js";
import { award, remember } from "./league.js";
import { unread } from "./history.js";
import { begin, verify, inbox, account, trainOnline, cancel, hide, active } from "./net.js";
import { districts as bots } from "./districts.js";
import { campaign } from "./campaign.js";
import { rank, recommend, available, trophy } from "./league.js";
import { equip } from "./training.js";
import { workshop } from "./workshop.js";
import { releaseTrigger } from "./combat.js";
import * as T from "three";
import { view } from "./view.js";
import { load, upgrade, save, settle, problem } from "./base.js";
import { publish, opponents, report } from "./net.js";
import { input } from "./input.js";
import { raid, cost } from "./raid.js";
import { tick, tuning } from "./sim.js";
import { tactical } from "./tactical.js";
import { history, result } from "./history.js";
import { sound } from "./sound.js";
import { hud } from "./hud.js";
import "./shell.css";

const $ = (q) => document.querySelector(q),
  ui = $("#ui"),
  overlay = $("#hud");
const db = load(),
  s = db.settings,
  audio = sound(s);
const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
document.body.prepend(renderer.domElement);
let scale = 1,
  frameCount = 0;
function resize() {
  const dpr = Math.min(devicePixelRatio, 1.5, Math.sqrt(2400000 / (innerWidth * innerHeight)));
  renderer.setPixelRatio(Math.min(dpr, [0.56, 0.8, 1.3][s.quality]) * scale);
  renderer.setSize(innerWidth, innerHeight);
}
addEventListener("resize", resize);
resize();
const world = view(renderer, s);
let mode = "boot",
  dispose,
  back,
  game,
  target,
  entry,
  meter,
  acc = 0,
  prev = performance.now(),
  lastFrame = 0;
const controls = input(renderer.domElement, () => mode === "raid" && game.p, pause, s);
let targets = bots;
let profile;
function refresh() {
  return opponents()
    .then((rows) => {
      targets = bots.concat(
        rows
          .filter((r) => /^[a-f0-9]{64}$/.test(r.id) && r.specs.length && !problem(r.specs))
          .map((r) => ({ ...r, name: "区画 " + r.id.slice(0, 6) })),
      );
    })
    .catch(() => {
      targets = bots;
    });
}
function logs(defense = false) {
  show("history");
  dispose = history(ui, db, {
    home,
    edit,
    defense,
    practice: (r) => start({ test: true, archive: true, name: "防衛記録の模擬戦", specs: r.specs }, r.entry),
  });
}
async function browse(seen = []) {
  show("candidates");
  const root = document.createElement("div");
  ui.append(root);
  root.innerHTML = '<section class="suspend"><div>公開拠点を確認中… <button>AI戦へ</button></div></section>';
  root.querySelector("button").onclick = () => choose();
  await Promise.all([
    refresh(),
    account()
      .then((x) => (profile = x))
      .catch(() => (profile = null)),
  ]);
  if (!root.isConnected) return;
  rivals(ui, db, targets, profile, { home, choose, train: onlineSchool, refresh: browse }, seen);
}
function onlineSchool() {
  if (!profile) return browse();
  show("onlineSchool");
  workshop(ui, profile, {
    home,
    go: () => browse(),
    units: () => units("Sentinel", true),
    level: () => audio.play("level"),
    purchase: (skill, level) => trainOnline(skill, level, crypto.randomUUID()),
  });
}
function notice(message, choices) {
  show("notice", null);
  ui.innerHTML = '<section class="suspend"><div><p></p></div></section>';
  ui.querySelector("p").textContent = message;
  for (const [text, fn, id] of choices) {
    const b = document.createElement("button");
    b.textContent = text;
    b.onclick = fn;
    if (id) {
      b.id = id;
      b.className = "primary";
    }
    ui.querySelector("div").append(b);
  }
}
function pending() {
  if (db.pending) return submit(db.pending);
  const session = db.active;
  if (!session) return home();
  notice("未完了の出撃があります。撤退すると防衛側に結果が届きます。", [
    ...(Date.now() - session.localStart < 900000
      ? [
          [
            "出撃を再開",
            () => launch(session.target, session.entry, session.training, session.progress),
            "continue",
          ],
        ]
      : []),
    [
      "撤退して記録",
      () =>
        submit(
          (db.pending = {
            raid: session.raid,
            tape: session.progress ?? { v: 1, ticks: 0, frames: [] },
            retreat: true,
          }),
        ),
      "withdraw",
    ],
    ["ホーム", home],
  ]);
}
async function submit(payload) {
  save(db);
  const session = db.active;
  if (!session) return home();
  notice("対戦を検証中　報酬は確定待ちです", []);
  let receipt;
  try {
    receipt = await verify(payload);
  } catch (err) {
    const stale = /\((404|409|422)\)/.test(err.message);
    const choices = [
      ["再送", () => submit(payload), "resend"],
      ["ホーム", home],
    ];
    if (stale)
      choices.push([
        "無効試合を閉じる",
        async () => {
          try {
            await cancel(session.raid);
          } catch {}
          delete db.pending;
          delete db.active;
          save(db);
          home();
        },
      ]);
    return notice(
      stale
        ? "試合を確定できません。版・期限または入力記録をご確認ください。"
        : "確定待ち　通信復帰後に再送できます。",
      choices,
    );
  }
  const t = session.target,
    r = receipt.record;
  if (db.active?.raid !== session.raid) return;
  const journey = award(db, t, r.win);
  remember(db, t);
  db.recent = [t.id, ...(db.recent || []).filter((id) => id !== t.id)].slice(0, 3);
  const record = { ...r, journey, name: t.name, version: t.version, verified: true };
  db.records.unshift(record);
  db.records.length = Math.min(20, db.records.length);
  delete db.pending;
  delete db.active;
  save(db);
  if (profile) profile.credits += receipt.reward;
  account()
    .then((x) => (profile = x))
    .catch(() => {});
  targets = targets.map((row) => (row.id === t.id ? { ...row, practice: true } : row));
  const again = { ...t, practice: true };
  show("result");
  dispose = result(ui, record, {
    retry: () => start(again, r.entry),
    next: () => browse(),
    home,
    scout: (i) => choose(again, i ?? r.entry),
    records: db.records,
    workshop: onlineSchool,
    nextName: "別の拠点を探す",
  });
  ui.querySelector(".kr header small").textContent =
    "対人戦　確定　攻略 " +
    (receipt.delta >= 0 ? "+" : "") +
    receipt.delta +
    "　／　対人 CR +" +
    receipt.reward;
}
async function prepare(t, i) {
  if (db.active) return pending();
  const key = crypto.randomUUID();
  notice("出撃する配置を固定しています…", []);
  let session;
  try {
    session = await begin(t, i, key);
  } catch {
    try {
      if ((await active())?.raid === key) await cancel(key);
    } catch {}
    return notice("拠点の更新、再戦制限、または通信状態により出撃できません。", [
      ["候補を更新", () => browse(), "renew"],
      ["AI戦へ", () => choose()],
    ]);
  }
  db.active = { ...session, target: t, entry: i, localStart: Date.now() };
  if (!save(db)) {
    delete db.active;
    await cancel(key).catch(() => {});
    return notice("端末に記録できません。空き容量をご確認ください。", [["ホーム", home]]);
  }
  notice(t.name + "　配置を固定しました。対人用の強化で出撃します。", [
    ["侵入開始", () => launch(t, i, session.training), "deploy"],
    [
      "戻る",
      async () => {
        try {
          await cancel(key);
          delete db.active;
          save(db);
        } catch {}
        home();
      },
    ],
  ]);
}
async function sync() {
  if (db.version && db.specs.length && db.synced !== db.version) {
    const v = db.version;
    try {
      await publish(db.specs, v);
      db.synced = v;
      save(db);
    } catch {}
  }
  for (const row of [...db.queue]) {
    try {
      await report(row, row.record);
      db.queue = db.queue.filter((q) => q !== row);
      save(db);
    } catch {
      break;
    }
  }
}
async function store(specs) {
  if (!specs.length) return "1機以上配置してください";
  if (problem(specs)) return problem(specs);
  db.specs = structuredClone(specs);
  delete db.hidden;
  delete db.draft;
  db.version = Math.max(db.version + 1, Date.now());
  if (!save(db)) return "端末への保存に失敗しました";
  await sync();
  return db.synced === db.version ? "対人用の機体レベルで公開しました" : "端末に保存済み　通信復帰時に再送";
}
addEventListener("online", () => {
  sync();
  refresh();
});
function show(next, goBack = home) {
  mode = next;
  back = goBack;
  if (dispose) dispose();
  dispose = null;
  controls.clear();
  if (document.pointerLockElement) document.exitPointerLock();
  ui.hidden = false;
  ui.replaceChildren();
  overlay.hidden = true;
  if (next !== "pause" && next !== "options" && next !== "raid" && meter) {
    meter.destroy();
    meter = null;
  }
}
const paths = {
  agency: "M3 5l9-3 9 3v12l-9 5-9-5z M8 7v10M16 7l-6 5 6 5",
  attack: "M12 2v5m0 10v5M2 12h5m10 0h5M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0 M11 12h2",
  defense: "M12 2 3 6v5q1 7 9 11 8-4 9-11V6L12 2zM12 6v11",
  units: "M4 7h16v12H4zM9 3h6m-3 0v4M1 11v5m22-5v5M8 12h2m4 0h2m-7 4h6",
  grow: "M12 21V4m-7 7 7-7 7 7M4 17v4h16v-4",
  history: "M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v6l4 2",
  arrow: "m5 5 7 7-7 7m8-14 7 7-7 7",
  pin: "M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0M9 10a3 3 0 1 0 6 0 3 3 0 1 0-6 0",
  credit: "M12 2 22 8v9l-10 5-10-5V8zM16 9l-4-2-5 3v5l5 2 4-2",
  options:
    "M9 2h6l.6 3 2.7 1 2.5 4-2 2 2 2-2.5 4-2.7 1-.6 3H9l-.6-3-2.7-1-2.5-4 2-2-2-2 2.5-4 2.7-1zM8.5 12a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0",
};
function icon(name) {
  return (
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="1.9" aria-hidden="true"><path d="' +
    paths[name] +
    '"/></svg>'
  );
}
const word =
  '<svg class="word" viewBox="0 0 372 88" role="img" aria-label="KEEP"><g fill="currentColor" transform="translate(14 2) skewX(-9)"><path d="M0 0H24V31L54 0H84L44 40L82 84H50L24 52V84H0Z"/><path id="e" d="M88 0H166V19H113V32H159V51H113V65H166V84H88Z"/><use href="#e" x="88"/><path fill-rule="evenodd" d="M264 0H334L349 15V46L334 61H289V84H264ZM289 19V42H320L325 37V24L320 19Z"/></g></svg>';
const funds = () => '<span class="funds">' + icon("credit") + db.credits.toLocaleString() + " CR</span>";
function home() {
  show("home", null);
  world.portrait();
  const progress = rank(db);
  const btn = (id, title) => '<button id="' + id + '">' + icon(id) + title + "</button>";
  ui.innerHTML =
    '<section class="lobby"><div class="top"><span class="system">' +
    icon("agency") +
    " YUNAGI  /  01</span>" +
    `<button id="leagues" aria-label="攻略リーグ　トロフィー${progress.total}">${trophy}${progress.total}<span>${progress.league}　攻略リーグ　›</span></button>` +
    funds() +
    '<button id="options" aria-label="設定">' +
    icon("options") +
    '</button></div><div class="rail">' +
    word +
    '<div class="tag">非同期拠点攻略 FPS</div><button id="attack" class="primary">' +
    icon("attack") +
    "攻略を開始" +
    icon("arrow") +
    "</button>" +
    btn("grow", "個人強化") +
    btn("defense", "防衛拠点を編集") +
    btn("units", "ユニット管理") +
    btn("history", "攻防の記録") +
    '</div><div class="baseLine"><span class="status">' +
    (db.unsaved ? "保存失敗" : db.queue.length ? "戦績の送信待ち" : "対人 RATING　" + db.rating) +
    '</span><span class="location">' +
    icon("pin") +
    "<span><b>夕凪町</b><small>18:42　/　雨上がり</small></span></span></div></section>";
  $("#grow").onclick = grow;
  $("#leagues").onclick = () => ladder();
  $("#attack").onclick = () => {
    if (db.active) return pending();
    if (targets.some((t) => t.id)) return browse();
    choose();
  };
  if (db.active) $("#attack").textContent = db.pending ? "戦績を再送" : "未完了の出撃";
  const historyButton = $("#history");
  inbox()
    .then((rows) => {
      const n = unread(rows);
      if (n && historyButton.isConnected) {
        historyButton.append("　新着 " + n);
        historyButton.onclick = () => logs(true);
      }
    })
    .catch(() => {});
  $("#defense").onclick = () => edit();
  $("#units").onclick = () => units();
  $("#options").onclick = () => options(home);
  $("#history").onclick = () => logs();
  const status = ui.querySelector(".baseLine .status");
  if (!db.unsaved && !db.queue.length) status.textContent = "AI戦　／　攻略リーグ";
  account()
    .then((a) => (profile = a))
    .catch(() => {});
  refresh().then(() => {
    if (!status.isConnected || db.unsaved || db.queue.length) return;
    const count = targets.filter((t) => t.id).length;
    if (count || db.version || db.recent || profile) {
      const open = document.createElement("button");
      open.className = "status";
      open.textContent = count ? "対人戦　" + count + " 拠点　›" : "対人戦・強化　›";
      open.onclick = () => browse();
      status.replaceWith(open);
    }
  });
}
async function options(returnTo) {
  const module = await import("./options.js");
  show("options", returnTo);
  dispose = module.options(ui, db, returnTo, resize);
}
function units(type = "Sentinel", online = false) {
  const levels = online ? onlineLevels() : db.levels;
  const balance = online ? profile.credits : db.credits;
  show("units");
  world.portrait(type);
  const lv = levels[type],
    price = 100 * lv;
  const roles = [
    "左右へ移動しながら街路を巡回する警備機。",
    "正面装甲で進路を守る重装機。側面には味方を配置しよう。",
    "視認した侵入者の位置を周囲14mの味方に共有する。",
    "走行音を追い、近距離で飛びかかる追跡機。",
    "向けた方向を監視する固定設備。中継Bを守ろう。",
  ];
  ui.innerHTML =
    '<section class="hangar"><div class="head"><button id="home">‹　ホーム</button>' +
    (online ? '<span class="funds">対人　' + balance + " CR</span>" : funds()) +
    "</div><h1>" +
    (online ? "対人防衛の強化" : "ユニット管理") +
    " </h1><nav>" +
    Object.keys(cost)
      .map(
        (k) =>
          '<button class="' +
          (type === k ? "active" : "") +
          '" data-k="' +
          k +
          '">' +
          k +
          "<strong>Lv. " +
          levels[k] +
          "</strong></button>",
      )
      .join("") +
    "</nav><article><p>" +
    (online ? "再公開した配置から反映されます。<br>" : "端末の模擬戦用。公開用は対人強化から。<br>") +
    roles[Object.keys(cost).indexOf(type)] +
    "</p><p>配置コスト　" +
    cost[type] +
    '<br>強化ごとに耐久 +4 ／ 索敵 +1m ／ 出力 +1</p><button class="primary" id="level" ' +
    (lv === 3 || balance < price ? "disabled" : "") +
    ">" +
    (lv === 3 ? "最大レベル" : balance < price ? "CR 不足　" + price + " CR" : "強化する　" + price + " CR") +
    "</button></article></section>";
  $("#home").onclick = home;
  ui.querySelectorAll("[data-k]").forEach((b) => (b.onclick = () => units(b.dataset.k, online)));
  $("#level").onclick = async () => {
    if (online) {
      const button = $("#level");
      button.disabled = true;
      try {
        profile = await trainOnline(type, lv, crypto.randomUUID());
        if (button.isConnected) {
          audio.play("level");
          units(type, true);
        }
      } catch {
        button.textContent = "購入未確認　残高を再確認してください";
      }
      return;
    }
    if (upgrade(db, type)) {
      audio.play("level");
      units(type);
      sync();
    }
  };
}
function grow() {
  show("workshop");
  workshop(ui, db, { home, go: () => choose(), units: () => units(), level: () => audio.play("level") });
}
function ladder() {
  show("league");
  campaign(ui, db, { home, choose, workshop: grow, targets });
}
function onlineLevels() {
  return Object.fromEntries(Object.keys(cost).map((type) => [type, 1 + (profile?.training[type] || 0)]));
}
function edit(i = 0, report) {
  choose(bots[0], i, true, report);
}
function choose(t = recommend(db, targets), i = 0, editing = false, report) {
  if (!editing && !available(db, t)) return ladder();
  show("board");
  dispose = tactical(ui, {
    edit: editing,
    publicLevels: onlineLevels(),
    report,
    db,
    target: t,
    targets: targets.filter((d) => available(db, d)),
    ladder,
    entry: i,
    home,
    choose,
    start,
    preview,
    store,
    async unpublish() {
      const v = db.version;
      await hide(v);
      if (db.version === v) {
        db.hidden = true;
        save(db);
      }
    },
    draft(specs) {
      db.draft = structuredClone(specs);
      return save(db) ? "下書きを端末に保存しました" : "保存に失敗しました";
    },
  });
}
function preview(t, i) {
  show("peek", () => choose(t, i));
  world.clear();
  entry = i;
  ui.innerHTML = '<div id="peek"><button>‹　偵察へ戻る</button><button class="primary">出撃</button></div>';
  $("#peek button").onclick = back;
  $("#peek .primary").onclick = () => start(t, i);
}
function start(t, i) {
  if (t.id && !t.practice) return prepare(t, i);
  launch(
    t.practice ? { ...t, test: true, name: t.name + "　練習" } : t,
    i,
    t.practice ? profile?.training : db.training,
  );
}
function launch(t, i, training, progress) {
  show("start");
  entry = i;
  target = structuredClone(t);
  game = window.game = progress
    ? restore(target.specs, entry, progress, training)
    : raid(target.specs, entry);
  equip(game.p, training);
  game.keys = controls.keys;
  game.p.shake = s.shake;
  game.firstAssist = !db.records.length && !target.test && !!s.assist;
  world.raid(game);
  meter = hud(overlay, game, controls, pause, s);
  resume();
}
function resume() {
  game.p.shake = s.shake;
  controls.clear();
  mode = "raid";
  acc = 0;
  prev = performance.now();
  ui.hidden = true;
  overlay.hidden = false;
  controls.lock();
}
function saveProgress() {
  if (mode !== "raid" || !db.active || !target.id || target.test || !game.tape || game.end) return;
  db.active.progress = game.tape;
  save(db);
}
addEventListener("pagehide", saveProgress);
function pause() {
  saveProgress();
  if (game) releaseTrigger(game.p);
  if (!game || game.end) return;
  show("pause", resume);
  ui.innerHTML =
    '<section class="suspend"><div><h2>一時停止</h2><p>WASD 移動　Shift ダッシュ　C スライド<br>Space ジャンプ　Q 加速　E 長押しで治療<br>左 射撃　右 ADS　1 / 2 装備　R 充填</p><button class="primary" id="resume">再開</button><button id="opts">設定</button><button id="exit">撤退する</button></div></section>';
  $("#resume").onclick = resume;
  $("#opts").onclick = () => options(pause);
  $("#exit").onclick = () => {
    game.end = "撤退";
    end();
  };
}
function end() {
  if (target.id && !target.test) {
    audio.play(game.end === "win" ? "win" : "loss");
    delete db.active.progress;
    return submit(
      (db.pending = {
        raid: db.active.raid,
        tape: game.tape ?? { v: 1, ticks: 0, frames: [] },
        retreat: game.end === "撤退",
      }),
    );
  }
  const record = settle(db, game, target);
  audio.play(record.win ? "win" : "loss");
  show("result");
  sync();
  const retry = () => start(target, entry);
  const rival = recommend(db, targets, target);
  const next = () => (targets.some((t) => t.id) ? browse() : choose(rival));
  const scout = target.archive
    ? () => edit(entry)
    : target.practice
      ? () => choose(target, entry)
      : target.test
        ? () => choose(target, entry, true)
        : (preferredEntry) => choose(target, Number.isInteger(preferredEntry) ? preferredEntry : entry);
  dispose = result(
    ui,
    { ...record, name: target.name, cause: game.end, test: target.test, practice: target.practice },
    {
      retry,
      next,
      home,
      scout,
      records: db.records,
      workshop: grow,
      nextName: targets.some((t) => t.id) ? "候補を比較" : rival.name,
    },
  );
}
function emit(kind, data) {
  world.emit(kind, data);
  meter.emit(kind, data);
  audio.play(kind, data, game.p, game.boxes);
}
document.addEventListener(
  "click",
  (e) => {
    audio.start();
    if (e.target.closest("button")) audio.play("click");
  },
  true,
);
document.addEventListener("mouseover", (e) => {
  if (e.target.closest("button")) audio.play("hover");
});
addEventListener("keydown", (e) => {
  if (e.defaultPrevented || mode === "raid" || (e.target.matches("input,select") && e.key !== "Escape"))
    return;
  if (e.key === "Escape" && back) {
    e.preventDefault();
    back();
    return;
  }
  const axis = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
  if (!axis) return;
  e.preventDefault();
  const items = [...ui.querySelectorAll("button:not(:disabled),input,select")].filter((b) => b.offsetWidth);
  const cur = document.activeElement;
  if (!items.includes(cur)) return items[0]?.focus();
  const pos = (b) => {
    const r = b.getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2];
  };
  const [x, y] = pos(cur),
    [dx, dy] = axis;
  let best = Infinity,
    pick;
  for (const b of items) {
    const [u, v] = pos(b),
      along = (u - x) * dx + (v - y) * dy,
      score = along + Math.abs((u - x) * dy - (v - y) * dx) * 2;
    if (along > 3 && score < best) {
      best = score;
      pick = b;
    }
  }
  pick?.focus();
});
home();
sync();
const frames = (window.framesDusk = []);
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.25, Math.max(0, (now - prev) / 1000));
  prev = now;
  audio.update(game?.p, now / 1000, mode);
  if (mode === "raid") {
    if (target.id && !target.test && Date.now() - db.active.localStart >= 900000) {
      game.end = "撤退";
      return end();
    }
    acc += dt;
    Object.assign(game.p, { assist: s.assist, aspect: innerWidth / innerHeight, fov: s.fov });
    const before = performance.now();
    while (acc >= tuning.step && !game.end) {
      const recording = target.id && !target.test;
      if (recording) capture(game, controls.keys);
      tick(game, controls.keys, emit);
      if (recording) checkpoint(game);
      controls.consumed();
      acc -= tuning.step;
    }
    const sim = performance.now() - before;
    if (game.end) return end();
    if (game.pulseAt > game.t) {
      const beat = Math.ceil((game.pulseAt - game.t) / 0.4);
      if (beat !== game.beat) {
        audio.play("pulseTick");
        game.beat = beat;
      }
    }
    if (frameCount++ % 90 === 0 && frames.length >= 90) {
      const avg = frames.slice(-90).reduce((v, f) => v + f[0], 0) / 90;
      const mobile = matchMedia("(pointer:coarse)").matches;
      const next = Math.min(
        1,
        Math.max(0.65, scale + (avg > (mobile ? 37 : 25) ? -0.1 : avg < (mobile ? 23 : 15) ? 0.05 : 0)),
      );
      if (next !== scale) {
        scale = next;
        resize();
      }
    }
    world.render(game.t, dt, game);
    meter.update(world.cam);
    frames.push([
      dt * 1000,
      sim,
      renderer.info.render.calls,
      renderer.info.render.triangles,
      renderer.info.memory.textures,
    ]);
    if (frames.length > 600) frames.shift();
  } else if (["home", "units", "peek"].includes(mode) && now - lastFrame > 32) {
    world.render(now / 1000, dt, null, mode === "peek" ? entry : null);
    lastFrame = now;
  }
});
