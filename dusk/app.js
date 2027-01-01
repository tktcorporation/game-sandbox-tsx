import { rivals } from "./rivals.js";
import { capture, checkpoint, restore } from "./replay.js";
import { award, remember } from "./league.js";
import { unread } from "./history.js";
import { standings, begin, verify, inbox, account, trainOnline, cancel, deploy, hide, active } from "./net.js";
import { districts as bots } from "./districts.js";
import { campaign, badge } from "./campaign.js";
import { progression, recommend, trophy } from "./league.js";
import { goal, equip } from "./training.js";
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
import "./basecamp.css";

const $ = (q) => document.querySelector(q),
  ui = $("#ui"),
  overlay = $("#hud");
const db = load(),
  s = db.settings,
  audio = sound(s);
const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
document.body.prepend(renderer.domElement);
let glancing = false;
let stillFrame,
  repaint = false;
let scale = 1,
  frameCount = 0;
// CSS owns the screen rectangle. Adaptive quality changes only the drawing buffer.
let lastWidth, lastHeight, lastRatio;
function resize() {
  const { clientWidth: width, clientHeight: height } = renderer.domElement;
  if (!width || !height) return;
  const ratio = Math.min(devicePixelRatio, Math.sqrt(2400000 / (width * height)), [0.56, 0.8, 1.3][s.quality]) * scale;
  if (width !== lastWidth || height !== lastHeight || ratio !== lastRatio) {
    renderer.setDrawingBufferSize(width, height, ratio);
    lastWidth = width;
    lastHeight = height;
    lastRatio = ratio;
  }
  repaint = true;
}
new ResizeObserver(resize).observe(renderer.domElement);
addEventListener("resize", resize);
addEventListener("pageshow", resize);
document.addEventListener("fullscreenchange", resize);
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
let profile,
  offline = false,
  rosterRequest = 0,
  accountRequest = 0,
  buying = false;
async function loadAccount() {
  const id = ++accountRequest;
  try {
    const value = await account();
    if (id === accountRequest) {
      profile = value;
      return value;
    }
  } catch {
    if (id === accountRequest && !buying) profile = null;
  }
}
async function purchase(key, level) {
  if (buying) throw Error("購入処理中");
  buying = true;
  ++accountRequest;
  try {
    const value = await trainOnline(key, level, crypto.randomUUID());
    ++accountRequest;
    profile = value;
    return value;
  } catch (error) {
    const refreshed = await loadAccount();
    if (refreshed?.training[key] === level) return refreshed;
    throw error;
  } finally {
    buying = false;
    // A different machine may be on the stand now. Release its pending state
    // without dragging the player back to the one they bought.
    if (mode === "units" && ui.querySelector("[data-await-wallet]")) refreshStand?.();
  }
}
let loading = false, rosterTime;
function refresh() {
  loading = true;
  const id = ++rosterRequest;
  rosterReady = opponents()
    .then((rows) => {
      if (id !== rosterRequest) return;
      offline = false;
      targets = rows
        .filter((r) => {
          const validId = r.cpu ? /^cpu:ai-\d+$/.test(r.id) : /^[a-f0-9]{64}$/.test(r.id);
          return validId && r.specs.length && !problem(r.specs);
        })
        .map((r) => (r.cpu ? r : { ...r, name: "区画 " + r.id.slice(0, 6) }));
    })
    .catch(() => {
      if (id !== rosterRequest) return;
      offline = true;
      targets = bots;
    })
    .finally(() => {
      if (id === rosterRequest) {
        loading = false;
        rosterTime = Date.now();
      }
    });
  return rosterReady;
}
let returnToEditor;
function logs(defense = false, session = {}, rows) {
  show("history");
  const restoreLog = () => logs(true, session);
  dispose = history(ui, db, {
    home,
    defense,
    session,
    rows,
    arrival: !!rows,
    edit(i, record, index) {
      const unit = record?.specs?.[index];
      const selected =
        unit && record.version && record.version === db.version
          ? (db.draft || db.specs).findIndex((u) => u.x === unit.x && u.z === unit.z && u.type === unit.type)
          : -1;
      edit(i, record, { selected, camera: session.cameraState, back: restoreLog });
    },
    practice(r) {
      returnToEditor = restoreLog;
      start({ test: true, archive: true, rules: r.rules, name: "防衛記録の模擬戦", specs: r.specs }, r.entry);
    },
  });
}
// A slate is a snapshot. Network completions can offer an update but never
// change the opponent underneath the current pointer or a return from training.
function browse(session = {}, leave = home) {
  show("candidates", leave);
  world.portrait(featured);
  const restoreList = () => browse(session, leave);
  session.targets ??= targets;
  session.offline ??= offline;
  if (session.offline && !session.targets.some((t) => t.id && !t.practice))
    session.preferred ??= recommend(db, bots, session.previous);
  dispose = rivals(
    ui,
    db,
    session.targets,
    profile,
    {
      home,
      leave,
      session,
      play: (cue) => audio.play(cue),
      ladder: () => ladder(restoreList),
      offline: session.offline,
      loading,
      start: (t) => start(t, 0, restoreList),
      train: (t) => (t.id ? onlineSchool(undefined, restoreList, restoreList) : grow(undefined, restoreList, restoreList)),
      async refresh(seen) {
        const root = ui.firstElementChild;
        const revision = session.revision;
        const status = root.querySelector(".match-status");
        status.textContent = "対戦相手を確認中…";
        await Promise.all([refresh(), loadAccount()]);
        if (!root.isConnected || root.inert) return;
        if (revision !== session.revision) {
          status.textContent = offline ? "通信失敗・選択を維持しました" : "選択を維持しました。再検索できます";
          root.querySelector("[data-refresh]").disabled = false;
          return;
        }
        browse({ seen, exclude: session.exclude }, leave);
      },
    },
    session.seen,
  );
  // The base glance covers the garage, so the world needn't draw under it.
  glancing = !!ui.querySelector(".match-glance");
  if (loading) {
    const status = ui.querySelector(".match-status");
    rosterReady.then(() => {
      if (status?.isConnected && !status.closest("[inert]") && !loading)
        status.textContent = offline
          ? "通信失敗・端末の拠点を表示中"
          : targets.some((t) => t.id)
            ? "再検索できます"
            : "";
    });
  }
}
let rosterReady = Promise.resolve();
function onlineSchool(courseKey, leave = home, go = () => browse()) {
  if (!profile)
    return notice("公開残高を取得できません。", [
      [
        "再確認",
        async () => {
          const root = ui.firstElementChild;
          await loadAccount();
          if (root.isConnected) onlineSchool(courseKey, leave, go);
        },
      ],
      ["戻る", leave],
    ]);
  show("onlineSchool", leave);
  world.portrait(featured);
  workshop(ui, profile, {
    demonstrate: world.training,
    courseKey,
    home,
    go,
    units: (key) => units("Sentinel", true, () => onlineSchool(key, leave, go)),
    level: () => feedback("level"),
    switchWallet: (key) => grow(key, leave, go),
    purchase,
  });
}
function notice(message, choices) {
  // Keep the exact district mounted from selection through begin/deploy.
  // Only the new prompt owns focus. Replacing it invalidates stale replies.
  const street = ui.querySelector(":scope > .match");
  if (street) {
    if (mode === "notice") ui.firstElementChild.remove();
    street.inert = true;
    for (const a of street.getAnimations({ subtree: true })) if (!a.animationName && !a.transitionProperty) a.cancel();
    controls.clear();
    back = null;
    mode = ui.dataset.mode = "notice";
  } else show("notice", null);
  ui.insertAdjacentHTML("afterbegin", '<section class="suspend"><div><p></p></div></section>');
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
  // A session saved before deployments were recorded has no marker; one with progress resumes as before.
  if (!session.deployed && !session.progress) return ready(session);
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
let verifying;
async function submit(payload) {
  if (verifying) return;
  const saved = save(db);
  const session = db.active;
  if (!session) return home();
  verifying = session.raid;
  notice(
    saved ? "戦績を確認中。獲得額は未確定です。" : "端末に保存できません。送信中は画面を閉じないでください。",
    saved ? [["ホームへ", home]] : [],
  );
  const waiting = ui.firstElementChild;
  let receipt;
  try {
    receipt = await verify(payload);
  } catch (err) {
    verifying = null;
    if (!waiting.isConnected) {
      if (mode === "home") home();
      return;
    }
    const stale = /\((404|409|422)\)/.test(err.message);
    const choices = [
      ["再送", () => submit(payload), "resend"],
      ["ホーム", home],
    ];
    if (stale)
      choices.push([
        session.deployed ? "降参する" : "無効試合を閉じる",
        async () => {
          let closed;
          try {
            closed = await cancel(session.raid);
          } catch {}
          if (closed?.record) return settled(session, closed, ui.firstElementChild);
          delete db.pending;
          delete db.active;
          save(db);
          home();
        },
      ]);
    return notice(
      stale
        ? "試合を確定できません。版・期限または入力記録をご確認ください。"
        : saved
          ? "結果を端末に保存しました。通信復帰後に再送できます。"
          : "端末に保存できません。画面を閉じる前に再送してください。",
      choices,
    );
  }
  verifying = null;
  settled(session, receipt, waiting);
}
// A settled raid, by its own report or by a surrender: the receipt is the server's record.
function settled(session, receipt, waiting) {
  const t = session.target,
    r = receipt.record;
  if (db.active?.raid !== session.raid) return;
  award(db, t, r.win);
  const gain = receipt.trophy;
  const current = progression(receipt.trophies ?? gain);
  const journey = Number.isFinite(receipt.trophies) ? {
    ...current, gain, first: gain === 10, repeat: gain === 3,
    unlocked: progression(current.total - gain).tier < current.tier ? current.league : null,
  } : null;
  remember(db, t);
  db.recent = [t.id, ...(db.recent || []).filter((id) => id !== t.id)].slice(0, 3);
  const record = { ...r, journey, name: t.name, cpu: !!t.cpu, version: t.version, verified: true };
  db.records.unshift(record);
  db.records.length = Math.min(20, db.records.length);
  delete db.pending;
  delete db.active;
  save(db);
  // A retry may have been credited before this page loaded. Never add it twice.
  const wallet = loadAccount();
  targets = targets.map((row) => (row.id === t.id ? { ...row, practice: true } : row));
  refresh();
  if (!waiting.isConnected) {
    if (mode === "home") home();
    return;
  }
  audio.play(r.win ? "win" : "loss");
  const again = { ...t, practice: true };
  const receiptView = {};
  const finalFrame = stillFrame;
  const showReceipt = () => {
    stillFrame = finalFrame;
    show("result");
    dispose = result(ui, record, {
      session: receiptView,
      retry: () => start(again, r.entry),
      async next() {
        const source = ui.firstElementChild;
        if (loading) source.querySelector(".kr-next small").textContent = "対戦相手を検索中…";
        await rosterReady;
        if (source.isConnected) browse({ exclude: t.id, previous: t }, showReceipt);
      },
      home,
      records: db.records,
      workshop: async () => {
        const source = ui.firstElementChild;
        await wallet;
        if (source.isConnected) onlineSchool(goal(profile)?.key, showReceipt);
      },
      nextName: "別の守りを探す",
    });
    const train = ui.querySelector(".kr-workshop");
    wallet.then(() => {
      if (!train?.isConnected) return;
      const next = goal(profile);
      if (next) train.textContent = next.label + "　›";
    });
    ui.querySelector(".kr header small").textContent =
      "結果確定　攻略 " +
      (receipt.delta >= 0 ? "+" : "") +
      receipt.delta +
      "　／　公開 CR +" +
      receipt.reward;
  };
  showReceipt();
}
// Capture the launch gesture before the first network round trip. The
// camera stays inactive until the server accepts deployment.
function depart(name, leave) {
  notice(name + "　出撃中…", leave ? [["取り消す", leave]] : []);
  const strip = ui.firstElementChild;
  strip.className = "departure";
  strip.querySelector("p").role = "status";
  back = leave;
  if (!attemptedFullscreen && canExpand() && !document.fullscreenElement) expand();
  controls.lock(() => back?.());
  return strip;
}
function releaseDeparture() {
  controls.clear();
  if (document.pointerLockElement) document.exitPointerLock();
}

async function prepare(t, i, restoreList) {
  if (db.active)
    return notice(
      verifying ? "戦績を確認中です。確定後に公開拠点へ出撃できます。" : "前の試合が未完了です。",
      [
        ["候補へ戻る", restoreList],
        ...(verifying ? [] : [["未完了の試合を見る", pending]]),
        ["ホーム", home],
      ],
    );
  const key = crypto.randomUUID();
  let abandoned = false;
  const leave = () => {
    abandoned = true;
    releaseDeparture();
    restoreList();
  };
  const strip = depart(t.name, leave);
  let session;
  try {
    session = await begin(t, i, key);
  } catch {
    try {
      if ((await active())?.raid === key) await cancel(key);
    } catch {}
    if (abandoned || !strip.isConnected) return;
    releaseDeparture();
    return notice("拠点の更新、再戦制限、または通信状態により出撃できません。", [
      [
        "候補を更新",
        async () => {
          const prompt = ui.firstElementChild;
          await refresh();
          if (prompt.isConnected) browse();
        },
        "renew",
      ],
      ["ホーム", home],
    ]);
  }
  if (abandoned || !strip.isConnected || document.hidden) {
    if (!abandoned && strip.isConnected) leave();
    await cancel(key).catch(() => {});
    return;
  }
  db.active = { ...session, target: t, entry: i, localStart: Date.now() };
  if (!save(db)) {
    delete db.active;
    releaseDeparture();
    await cancel(key).catch(() => {});
    if (abandoned || !strip.isConnected) return;
    return notice("端末に記録できません。空き容量をご確認ください。", [["ホーム", home]]);
  }
  // No second gesture or dialog between begin and deploy. Cancellation
  // stops being free when the deployment request goes out.
  strip.querySelector("button").remove();
  await deployAndLaunch(db.active, strip);
}
// Until a unit is deployed the raid can be called off for free; from deployment on, leaving is a loss.
function ready(session) {
  const withdraw = async () => {
    notice("出撃を取り消しています…", []);
    let closed;
    try {
      closed = await cancel(session.raid);
      if (!closed?.record) {
        delete db.active;
        save(db);
      }
    } catch {}
    if (closed?.record) return settled(session, closed, ui.firstElementChild);
    home();
  };
  notice(session.target.name + "　中断した出撃を再開しますか？", [
    ["侵入開始", () => deployAndLaunch(session), "deploy"],
    ["戻る", withdraw],
  ]);
  back = withdraw;
}
async function deployAndLaunch(session, waiting = depart(session.target.name)) {
  // Escape or lost focus after commitment pauses the raid at frame zero.
  let pauseOnStart = false;
  back = () => { pauseOnStart = true; };
  let opened;
  try {
    opened = await deploy(session.raid);
  } catch (err) {
    if (!waiting.isConnected) return;
    releaseDeparture();
    if (/\((404|409)\)/.test(err.message)) {
      // Never deployed and no longer open on the server (expired or gone): nothing to record.
      delete db.active;
      save(db);
      return notice("この出撃は期限切れです。", [["ホーム", home]]);
    }
    return notice("通信できません。", [
      ["再試行", () => deployAndLaunch(session), "deploy"],
      ["ホーム", home],
    ]);
  }
  if (!waiting.isConnected || db.active?.raid !== session.raid) return;
  if (opened.record) {
    releaseDeparture();
    return settled(session, opened, waiting);
  }
  session.deployed = opened.deployed;
  session.localStart = Date.now();
  save(db);
  launch(session.target, session.entry, session.training);
  if (pauseOnStart || document.hidden || rotationGuide.open) pause();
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
  const previous = { specs: db.specs, hidden: db.hidden, draft: db.draft, version: db.version };
  db.specs = structuredClone(specs);
  delete db.hidden;
  delete db.draft;
  db.version = Math.max(db.version + 1, Date.now());
  if (!save(db)) {
    Object.assign(db, previous);
    return "端末への保存に失敗しました。公開内容は変わっていません";
  }
  await sync();
  return db.synced === db.version ? "公開用の機体レベルで公開しました" : "端末に保存済み　通信復帰時に再送";
}
addEventListener("online", () => {
  sync();
  refresh();
  const status = ui.querySelector(".match-status");
  if (status) status.textContent = "再接続・再検索できます";
});
function show(next, goBack = home) {
  if (mode === "home" && next !== "home") originButton = document.activeElement.id || "attack";
  if (["home", "candidates", "workshop", "onlineSchool", "units"].includes(next)) stillFrame = undefined;
  ui.dataset.from = mode;
  mode = next;
  glancing = false;
  ui.dataset.mode = next;
  back = goBack;
  refreshStand = undefined;
  if (dispose) dispose();
  dispose = null;
  controls.clear();
  if (next !== "start" && document.pointerLockElement) document.exitPointerLock();
  ui.hidden = false;
  ui.replaceChildren();
  overlay.hidden = true;
  repaint = true;
  if (next !== "pause" && next !== "options" && next !== "raid" && meter) {
    meter.destroy();
    meter = null;
  }
}
const paths = {
  globe: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2c-6 5-6 15 0 20 6-5 6-15 0-20M4 6.5Q12 10 20 6.5M4 17.5Q12 14 20 17.5",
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
const funds = () => '<span class="funds">' + icon("credit") + db.credits.toLocaleString() + " CR</span>";
let refreshStand;
let featured = "Sentinel",
  returning = false,
  originButton = "attack";
const motion = matchMedia("(prefers-reduced-motion: reduce)");
function motionSetting() {
  const still = !!s.reduced || motion.matches;
  ui.classList.toggle("still", still);
  if (still) {
    for (const a of ui.querySelector(".match")?.getAnimations({ subtree: true }) || []) a.cancel();
  }
  repaint = true;
}
motion.addEventListener("change", motionSetting);
motionSetting();
const modelNames = Object.keys(cost);
const serial = (type) => "0" + (modelNames.indexOf(type) + 1);
function home() {
  show("home", null);
  world.portrait(featured);

  const formation = db.draft ?? db.specs;
  const btn = (id, title) => '<button id="' + id + '">' + icon(id) + title + "</button>";
  ui.innerHTML = `<section class="lobby basecamp" aria-label="夕凪町の拠点">
    <div class="street-mist" aria-hidden="true"></div>
    <header>
      <button id="leagues" aria-label="世界ランキング">
        <span class="emblem">${trophy}</span>
        <span class="division">${badge(profile?.trophies)}</span>
      </button>
      <button id="public-funds" class="balance" hidden><span>公開</span><span class="funds">${icon("credit")}<b></b></span></button>
      <div class="balance"><span>端末</span>${funds()}</div>
      <button id="options" aria-label="設定">${icon("options")}</button>
    </header>
    <div class="baseLine">
      <button class="post"><span>${icon("defense")}夕凪町 <small>第 01 整備所</small></span>
        <span class="status" role="status"></span>
      </button>
    </div>
    <button id="arrival" hidden></button>
    <button id="street" tabindex="-1" aria-label="街路からグローバルマッチへ"></button>
    <button id="service" aria-label="${featured} を整備"></button>
    <div class="serial">
      <button data-turn="-1" aria-label="前の機体">‹</button>
      <button data-machine></button>
      <button data-turn="1" aria-label="次の機体">›</button>
    </div>
    <nav>${btn("defense","防衛配置")}${btn("units","機体整備")}${btn("grow","個人訓練")}${btn("history","攻防記録")}</nav>
    <div class="deploy">
      <div class="rating" hidden></div>
      <div class="signal" role="status">対戦相手を確認中…</div>
      <button id="attack" class="primary">${icon("globe")}<span>グローバルマッチ</span>${icon("arrow")}</button>
    </div>
  </section>`;
  const lobby = ui.firstElementChild;
  $("#public-funds").onclick = () => onlineSchool();
  const attack = $("#attack");
  const signalText = $(".signal");
  let searching = false, place;
  function reportPool() {
    if (!lobby.isConnected || searching) return;
    signalText.textContent = loading ? "対戦相手を検索中…" : offline ? "オフライン ・ 端末に記録"
      : "レートに近い相手とランダムマッチ";
    $(".division").innerHTML = badge(profile?.trophies, place);
    const wallet = $("#public-funds");
    wallet.hidden = !Number.isFinite(profile?.credits);
    if (!wallet.hidden) wallet.querySelector("b").textContent = profile.credits.toLocaleString() + " CR";
    const rating = $(".rating");
    rating.hidden = !Number.isFinite(profile?.attack);
    if (!rating.hidden) {
      rating.textContent = "攻略レート " + profile.attack + "　防衛 " + profile.defense;
      if (!loading && !offline && goal(profile)) signalText.textContent = goal(profile).label;
    }
  }
  function stop() {
    searching = false;
    back = null;
    lobby.classList.remove("finding");
    attack.querySelector("span").textContent = "グローバルマッチ";
    reportPool();
  }
  async function find() {
    if (searching) return stop();
    if (rosterTime !== undefined && Date.now() - rosterTime < 60000) return browse();
    searching = true;
    back = stop;
    lobby.classList.add("finding");
    audio.play("search");
    $(".rating").hidden = true;
    attack.querySelector("span").textContent = "検索を中止";
    signalText.textContent = "対戦相手を検索中…";
    if (!loading) {
      loadAccount();
      refresh();
    }
    while (lobby.isConnected && searching && loading) await rosterReady;
    if (lobby.isConnected && searching) browse();
  }

  const machine = $("[data-machine]");
  const identify = () => {
    machine.innerHTML = `<small>${roles[featured][0]}　/　${serial(featured)}</small><b>${featured}</b>`;
    $("#service").setAttribute("aria-label",featured + " を整備");
  };
  identify();
  for (const b of lobby.querySelectorAll("[data-turn]")) b.onclick = () => {
    featured = modelNames[(modelNames.indexOf(featured) + Number(b.dataset.turn) + modelNames.length) % modelNames.length];
    world.portrait(featured);
    identify();
    repaint = true;
  };
  if (returning) {
    const source = document.getElementById(originButton);
    (source && !source.hidden ? source : $("#attack")).focus({ preventScroll: true });
  }
  returning = true;
  $("#grow").onclick = () => (profile && !offline ? onlineSchool(goal(profile)?.key) : grow());
  $("#leagues").onclick = () => ladder();
  $("#street").onclick = $("#attack").onclick = find;
  if (db.active) {
    const resume = document.createElement("button");
    resume.id = "pending";
    resume.textContent = verifying ? "戦績を確認中…" : db.pending ? "戦績を再送" : "未完了の出撃";
    resume.disabled = !!verifying;
    resume.className = "quick";
    resume.onclick = pending;
    $(".baseLine").append(resume);
  }
  const historyButton = $("#history"),
    signal = $("#arrival");
  inbox()
    .then((rows) => {
      const n = unread(rows);
      if (!n || !historyButton.isConnected) return;
      historyButton.dataset.count = n;
      signal.hidden = false;
      signal.textContent =
        ["南口", "西口", "東口"][rows[0].entry] +
        "から侵入　" +
        (rows[0].win ? "防衛失敗" : "防衛成功") +
        "　新着 " +
        n +
        " ›";
      signal.onclick = () => logs(true, {}, rows);
      world.react("notice");
    })
    .catch(() => {});
  $(".post").onclick = $("#defense").onclick = () => edit();
  const service = $("#service");
  for (const button of [service, machine, $("#units")]) {
    button.onpointerenter = button.onfocus = () => world.react("focus");
    button.onpointerdown = () => world.react("press");
    button.onblur = button.onpointerleave = button.onpointercancel = () => world.react("cancel");
    button.onclick = () => units(featured, !!profile && !offline);
  }
  $("#options").onclick = () => options(home);
  $("#history").onclick = () => logs(!!historyButton.dataset.count);
  const status = ui.querySelector(".baseLine .status");
  status.textContent = db.unsaved
    ? "保存失敗"
    : db.queue.length
      ? "戦績の送信待ち"
      : db.draft
        ? "防衛配置　下書きあり"
        : db.hidden
          ? "防衛配置　公開停止中"
          : db.version
            ? db.synced === db.version
              ? "防衛配置　公開中"
              : "防衛配置　公開待ち"
            : "未公開 ・ " + formation.length + "機の防衛を設定　›";
  loadAccount().then(async (account) => {
    reportPool();
    if (!account?.trophies || !lobby.isConnected) return;
    const current = await standings().catch(() => null);
    if (current?.trophies === account.trophies && profile === account) {
      place = current.rank;
      reportPool();
    }
  });
  refresh();
  rosterReady.then(reportPool);
  const network = () => rosterReady.then(reportPool);
  addEventListener("online", network);
  dispose = () => removeEventListener("online", network);
}
async function options(returnTo) {
  const from = ui.firstElementChild;
  const module = await import("./options.js");
  if (!from?.isConnected || ui.hidden) return;
  show("options", returnTo);
  dispose = module.options(ui, db, returnTo, resize, motionSetting);
}
const roles = {
  Sentinel: ["巡回警備", "素早く撃ち、横に動きながら間合いを詰める。"],
  Bastion: ["重装防衛", "正面装甲で味方をかばい、前進する。旋回は遅い。"],
  Wisp: ["空中索敵", "視野290度。旋回しながら周囲14mの味方を呼ぶ。"],
  Hound: ["高速追跡", "16m先の走行音を追い、近距離で飛びかかる。"],
  Anchor: ["固定監視", "正面92度を監視。発見から最短0.46秒で発射。"],
};
function units(type = "Sentinel", online = false, leave = home, message = "") {
  const levels = online ? onlineLevels() : db.levels;
  const balance = online ? profile.credits : db.credits;
  const switchType = mode === "units";
  show("units", leave);
  featured = type;
  world.portrait(type);
  world.react("confirm");
  const lv = levels[type],
    price = 100 * lv,
    max = lv >= 3;
  ui.innerHTML = `<section class="hangar">
    <header class="head"><button id="home">‹　${leave === home ? "ホーム" : "訓練へ"}</button>
    <span class="funds">${icon("credit")}${online ? "公開" : "端末"}　${balance} CR</span></header>
    <div class="bench">
    <div class="tag">機体整備　/　${online ? "公開防衛" : "模擬戦"}</div>
    <h1>${type}<sup> // ${serial(type)}</sup></h1>
    <b>${roles[type][0]}　・　配置コスト ${cost[type]}</b><p>${roles[type][1]}</p>
    <nav>${modelNames.map((k) => `<button aria-pressed="${type === k}" data-k="${k}"><i>${serial(k)}</i>${k}<strong>Lv. ${levels[k]}</strong></button>`).join("")}</nav>
    <article>
    <div class="specs">${max ? "最大レベル" : `Lv. ${lv} → ${lv + 1}　 耐久 +4　索敵 +1m　出力 +1`}</div>
    <p>${online ? "次の公開で反映" : "端末の模擬戦用"}${max ? "" : `　／　${online ? "公開" : "端末"} CR ${balance} ${balance >= price ? "→ " + (balance - price) : "・不足 " + (price - balance)}`}</p>
    <button class="primary" id="level" ${max || balance < price || (online && buying) ? "disabled" : ""}>${max ? "最大レベル" : online && buying ? "確認中…" : price + " CR で強化"} ${icon("grow")}</button>
    <output role="status">${message}</output></article></div>
    <div class="turn"><div class="grab"></div><div><button aria-label="左に回す">↶</button><button aria-label="拡大切替">拡大</button><button aria-label="右に回す">↷</button></div></div></section>`;
  $("#home").onclick = leave;
  const grab = $(".grab");
  grab.onpointerdown = (e) => {
    if (e.isPrimary) grab.setPointerCapture(e.pointerId);
  };
  grab.onpointermove = (e) => {
    if (grab.hasPointerCapture(e.pointerId)) {
      world.turn(e.movementX * 0.014);
      repaint = true;
    }
  };
  const [left, zoom, right] = ui.querySelectorAll(".turn button");
  left.onclick = () => {
    world.turn(-Math.PI / 5);
    repaint = true;
  };
  right.onclick = () => {
    world.turn(Math.PI / 5);
    repaint = true;
  };
  let enlarged = false;
  world.zoom(0);
  zoom.onclick = () => {
    enlarged = !enlarged;
    repaint = true;
    world.zoom(+enlarged);
    zoom.textContent = enlarged ? "全身" : "拡大";
  };
  ui.querySelectorAll("[data-k]").forEach((b) => {
    b.onclick = () => units(b.dataset.k, online, leave);
    b.onkeydown = (e) => {
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 }[e.key];
      if (!step) return;
      e.preventDefault();
      units(
        modelNames[(modelNames.indexOf(b.dataset.k) + step + modelNames.length) % modelNames.length],
        online,
        leave,
      );
    };
  });
  if (switchType || document.activeElement === document.body)
    $("[data-k][aria-pressed=true]").focus({ preventScroll: true });
  const button = $("#level");
  if (online && buying) {
    button.dataset.awaitWallet = "";
    refreshStand = () => units(type, true, leave);
  }
  button.onclick = async () => {
    if (online) {
      button.disabled = true;
      button.textContent = "購入を確認中…";
      try {
        await purchase(type, lv);
      } catch {
        if (button.isConnected) {
          button.textContent = "購入未確認　残高を再照会";
          button.disabled = false;
          button.onclick = async () => {
            button.disabled = true;
            await loadAccount();
            if (!button.isConnected) return;
            if (profile) units(type, true, leave);
            else browse();
          };
        }
        return;
      }
      if (!button.isConnected) return;
    } else if (!upgrade(db, type)) return;
    feedback("level");
    units(
      type,
      online,
      leave,
      db.unsaved && !online ? "端末への保存失敗" : type + "　Lv. " + (lv + 1) + " に強化しました",
    );
  };
}
function grow(courseKey, leave = home, go = () => browse()) {
  show("workshop", leave);
  world.portrait(featured);
  workshop(ui, db, {
    demonstrate: world.training,
    courseKey,
    home,
    go,
    units: (key) => units(featured, false, () => grow(key, leave, go)),
    level: () => feedback("level"),
    switchWallet: profile ? (key) => onlineSchool(key, leave, go) : null,
  });
}
function ladder(leave = home) {
  show("league", leave);
  world.portrait(featured);
  const restoreBoard = () => ladder(leave);
  campaign(ui, {
    leave, returning: leave !== home,
    play: async () => {
      const root = ui.firstElementChild;
      await rosterReady;
      if (root.isConnected) browse({}, restoreBoard);
    },
    workshop: () => profile && !offline
      ? onlineSchool(goal(profile)?.key, restoreBoard)
      : grow(undefined, restoreBoard),
  });
}
function onlineLevels() {
  return Object.fromEntries(Object.keys(cost).map((type) => [type, 1 + (profile?.training[type] || 0)]));
}
function edit(_entry = 0, report, session = {}) {
  show("board", session.back);
  returnToEditor = () => edit(0, report, session);
  dispose = tactical(ui, {
    edit: true,
    publicLevels: onlineLevels(),
    report,
    db,
    target: bots[0],
    targets: bots,
    entry: 0,
    home,
    session,
    sound: feedback,
    back: session.back,
    start,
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
function start(t, i, restoreList = home) {
  if (t.id && !t.practice) return prepare(t, i, restoreList);
  launch(t.practice ? { ...t, test: true } : t, i, t.practice ? profile?.training : db.training);
}
const touchScreen = matchMedia("(pointer: coarse)");
let attemptedFullscreen = false;
function canExpand() {
  return touchScreen.matches && document.fullscreenEnabled && !!document.documentElement.requestFullscreen;
}
async function expand(button) {
  attemptedFullscreen = true;
  try {
    await document.documentElement.requestFullscreen({ navigationUI: "hide" });
  } catch {
    // Embedded browsers may deny fullscreen. Keep the whole available viewport playable.
    if (button?.isConnected) button.textContent = "全画面にできませんでした・再試行";
  }
}
function launch(t, i, training, progress) {
  // Use the launch gesture once. Respect an explicit exit on subsequent raids.
  if (!attemptedFullscreen && canExpand() && !document.fullscreenElement) expand();
  show("start");
  entry = i;
  target = structuredClone(t);
  // Older persisted online sessions predate explicit rules in begin.
  const rules = target.id && !target.test ? (db.active.rules ?? 2) : (target.test && !target.practice ? (target.rules ?? 3) : 9);
  game = window.game = progress
    ? restore(target.specs, entry, progress, training, rules)
    : raid(target.specs, entry, !target.id && !!target.key?.startsWith("ai-"), rules, target.test && !target.archive);
  equip(game.p, training);
  game.keys = controls.keys;
  game.p.shake = s.shake;
  game.firstAssist = !db.records.length && !target.test && !!s.assist;
  stillFrame = undefined;
  world.raid(game);
  meter = hud(overlay, game, controls, pause, s);
  resume();
}
function resume() {
  dispose?.();
  dispose = null;
  game.p.shake = s.shake;
  controls.clear();
  mode = "raid";
  ui.dataset.mode = "raid";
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
  stillFrame = game;
  show("pause", resume);
  ui.innerHTML =
    '<section class="suspend"><div><h2>一時停止</h2><p>WASD 移動　Shift ダッシュ　C スライド<br>Space ジャンプ　Q 加速　E 長押しで治療<br>左 射撃　右 ADS　1 / 2 装備　R 充填</p><button class="primary" id="resume">再開</button><button id="opts">設定</button><button id="exit">撤退する</button></div></section>';
  if (touchScreen.matches) {
    $(".suspend p").remove();
    if (canExpand()) {
      const toggle = document.createElement("button");
      toggle.id = "fullscreen";
      const label = () => {
        toggle.textContent = document.fullscreenElement ? "全画面を解除" : "全画面で表示";
      };
      label();
      toggle.onclick = async () => {
        if (toggle.disabled) return;
        toggle.disabled = true;
        try {
          if (document.fullscreenElement) await document.exitFullscreen();
          else await expand(toggle);
        } catch {
          label();
        } finally {
          toggle.disabled = false;
        }
      };
      $("#resume").after(toggle);
      document.addEventListener("fullscreenchange", label);
      dispose = () => document.removeEventListener("fullscreenchange", label);
    }
  }
  $("#resume").focus();
  $("#resume").onclick = resume;
  $("#opts").onclick = () => options(pause);
  $("#exit").onclick = () => {
    game.end = "撤退";
    end();
  };
}
function end() {
  // Preserve the actual final camera even when the raid ends on its first tick.
  stillFrame = game;
  repaint = true;
  if (target.id && !target.test) {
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
  const opponent = target;
  const origin = entry;

  const editor = returnToEditor;
  const last = game;
  const resultView = {};
  const showResult = () => {
    stillFrame = last;
    show("result", opponent.test && !opponent.practice ? editor : home);
    dispose = result(
      ui,
      {
        ...record,
        name: opponent.name,
        cause: last.end,
        test: opponent.test,
        archive: opponent.archive,
        practice: opponent.practice,
      },
      {
        session: resultView,
        retry: () => start(opponent, origin),
        next: () => browse({ exclude: opponent.id || opponent.key, previous: opponent }, showResult),
        home,
        scout: editor,
        records: db.records,
        workshop: opponent.practice
          ? () => onlineSchool(undefined, showResult)
          : () => grow(undefined, showResult),
        nextName: "別の守りを探す",
      },
    );
  };
  showResult();
}
function feedback(kind) {
  if (document.hidden) return;
  audio.play(kind);
  if (s.haptic && navigator.vibrate && ["publish", "level", "land"].includes(kind))
    navigator.vibrate(kind === "land" ? 12 : 22);
}
function emit(kind, data) {
  world.emit(kind, data);
  meter.emit(kind, data);
  audio.play(kind, data, game.p, game.boxes);
}
// Touch generates a click for the original button after implicit pointer capture.
// Require release over that same command, even when a new panel has replaced it.
let pressed;
for (const name of ["blur", "resize"])
  addEventListener(name, () => {
    if (pressed) pressed.cancelled = true;
  });
ui.addEventListener("pointercancel", () => {
  if (pressed) pressed.cancelled = true;
});
ui.addEventListener(
  "pointerup",
  (e) => {
    if (
      pressed &&
      e.pointerId === pressed.id &&
      document.elementFromPoint(e.clientX, e.clientY)?.closest("button") !== pressed.button
    )
      pressed.cancelled = true;
  },
  true,
);
document.addEventListener(
  "click",
  (e) => {
    const button = e.target.closest("button");
    const down = pressed;
    pressed = null;
    if (e.detail && down && button && ui.contains(button) && (down.button !== button || down.cancelled)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    audio.start();
    if (button && ui.contains(button) && !button.matches("[data-next]"))
      audio.play(
        button.matches("#home,[data-back],[data-cmd=back],[data-cmd=home],[data-action=home]") ? "back" : "click",
      );
  },
  true,
);
let lastHover = -Infinity;
for (const event of ["pointerover", "focusin"])
  ui.addEventListener(event, (e) => {
    const b = e.target.closest("button:enabled");
    if (!b || b.contains(e.relatedTarget) || performance.now() - lastHover < 80 || document.hidden) return;
    lastHover = performance.now();
    audio.play("hover");
  });
ui.addEventListener(
  "pointerdown",
  (e) => {
    if (!e.isPrimary) {
      if (pressed) pressed.cancelled = true;
      return;
    }
    const button = e.target.closest("button:enabled");
    pressed = button ? { button, id: e.pointerId } : null;
    if (!pressed) return;
    audio.start();
    audio.play("press");
  },
  true,
);
addEventListener(
  "keydown",
  (e) => {
    if (mode !== "raid" && e.repeat && ["Escape", "Enter", "Space"].includes(e.code)) e.preventDefault();
  },
  true,
);
addEventListener("keydown", (e) => {
  if (e.defaultPrevented || mode === "raid" || (e.target.matches("input,select") && e.key !== "Escape"))
    return;
  if (e.key === "Escape" && back) {
    e.preventDefault();
    audio.play("back");
    back();
    return;
  }
  const axis = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
  if (!axis) return;
  e.preventDefault();
  const scope = ui.querySelector("dialog[open]") || ui;
  const items = [...scope.querySelectorAll("button:not(:disabled),input,select,a,summary")].filter(
    (b) => b.offsetWidth && !b.closest("[inert]"),
  );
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
addEventListener("duskportrait", () => {
  if (mode === "raid") pause();
  else controls.clear();
});
home();
sync();
const rotationGuide = $("#rotate");
const frames = (window.framesDusk = []);
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.25, Math.max(0, (now - prev) / 1000));
  prev = now;
  if (rotationGuide.open) return;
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
    if (game.end) {
      end();
      world.render(game.t, 0, game);
      repaint = false;
      return;
    }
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
  } else if (repaint && stillFrame && ["pause", "notice", "result"].includes(mode)) {
    world.render(stillFrame.t, 0, stillFrame);
    repaint = false;
  } else if (
    ["home", "units", "candidates", "workshop", "onlineSchool", "league"].includes(mode) &&
    !(mode === "candidates" && glancing) &&
    (repaint || now - lastFrame > (ui.classList.contains("still") ? 250 : 32))
  ) {
    repaint = false;
    world.stage(
      mode === "workshop" || mode === "onlineSchool" ? "units" : mode === "league" ? "home" : mode,
      ui.classList.contains("still"),
    );
    world.render(now / 1000, Math.min(0.1, (now - lastFrame) / 1000), null);
    lastFrame = now;
  }
});
