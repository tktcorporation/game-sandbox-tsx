import { coverage } from "./coverage.js";
import { beaten, prize, rank, trophy } from "./league.js";
import { board } from "./board.js";
import { cost } from "./raid.js";
import { total, problem } from "./base.js";
import "./tactical.css";

const routes = ["南　中央街路", "西　裏路地", "東　駐車場"];
const details = [
  "最短ルート。車両を盾に前進。",
  "塀を利用して接近。中継 A へ。",
  "階段で高所を確保。中継 B へ。",
];
const roles = {
  Sentinel: "巡回警備。左右に動いて照準をずらす。",
  Bastion: "重装警備。側面と背面が弱点。",
  Wisp: "空中索敵。14m以内の味方と位置を共有。",
  Hound: "高速追跡。攻撃の予兆が見えたら横へ回避。",
  Anchor: "固定砲台。正面に長射程。中継 B で停止。",
};
function observation(specs) {
  const count = [0, 0, 0];
  for (const spec of specs) count[spec.x < -10 ? 0 : spec.x > 10 ? 2 : 1]++;
  return "初期配置　" + ["西", "中央", "東"].map((a, i) => a + " " + count[i] + "機").join("　");
}
function reward(db, target) {
  if (target.practice) return "練習・報酬なし";
  if (beaten(db, target)) return target.id ? "突破済み　通常 CR" : "突破済み　再戦 CR 35%";
  return "初勝利　+" + prize(target) + " トロフィー ｜ 通常 CR";
}
function edition(v) {
  return Number.isSafeInteger(v) && v > 0 ? "版 " + v : "版情報なし";
}
const copy = (specs) => specs.map((s) => ({ ...s }));
const entrances = ["南口", "西口", "東口"];
const number = (i) => String(i + 1).padStart(2, "0");
const title = { Sentinel: "巡回", Bastion: "重装", Wisp: "索敵", Hound: "追跡", Anchor: "固定" };
const angle = (yaw) => ((Math.round((-yaw * 180) / Math.PI) % 360) + 360) % 360;
const marks = {
  Sentinel: "M3 8 12 3 21 8 19 17 12 21 5 17Z M7 11H17 M12 11V16",
  Bastion: "M2 4H22V15L12 21 2 15Z M7 4V13L12 16 17 13V4",
  Wisp: "M2 6 8 8 12 4 16 8 22 6 18 14 12 19 6 14Z M9 11 12 14 15 11",
  Hound: "M3 3 9 8 15 8 21 3 19 14 12 21 5 14Z M7 11 12 16 17 11",
  Anchor: "M5 16 5 9 12 5 19 9 19 16M2 20H22 M12 2V12 M9 12H15",
};
export function badge(type) {
  return `<svg class="tac-mark" aria-hidden="true" viewBox="0 0 24 24"><path d="${marks[type]}" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>`;
}

// Old snapshots have no persistent instance IDs. Only infer a move where
// a unique type can be paired; otherwise describe changed positions.
function changes(before, after) {
  let added = 0,
    removed = 0,
    moved = 0,
    turned = 0,
    patrol = 0,
    replaced = 0;
  for (const type of Object.keys(cost)) {
    const pending = before.filter((s) => s.type === type);
    const current = after.filter((s) => s.type === type);
    const unique = pending.length === 1 && current.length === 1;
    let fresh = 0;
    for (const s of current) {
      const i = pending.findIndex((b) => b.x === s.x && b.z === s.z);
      if (i < 0 && !unique) {
        fresh++;
        continue;
      }
      const [prev] = pending.splice(i < 0 ? 0 : i, 1);
      if (i < 0) moved++;
      if (angle(s.yaw) !== angle(prev.yaw)) turned++;
      if (s.patrol !== prev.patrol) patrol++;
    }
    const sameType = Math.min(pending.length, fresh);
    replaced += sameType;
    removed += pending.length - sameType;
    added += fresh - sameType;
  }
  return (
    [
      ["移動", moved],
      ["配置変更", replaced],
      ["向き変更", turned],
      ["巡回変更", patrol],
      ["追加", added],
      ["撤去", removed],
    ]
      .filter(([, n]) => n)
      .map(([name, n]) => name + " " + n + "機")
      .join("　") || "配置変更なし"
  );
}

export function tactical(
  ui,
  {
    edit,
    db,
    target,
    targets = [],
    entry = 0,
    home,
    back,
    choose,
    start,
    preview,
    store,
    draft,
    unpublish,
    ladder,
    report,
    publicLevels,
    session = {},
    onEntered,
    sound,
  },
) {
  const owned = (list) => list.map((s) => ({ ...s, level: db.levels[s.type] }));
  if (edit) session.report = report ?? session.report;
  const record = edit && session.report;
  const path = record?.path?.length ? record.path : undefined;
  const old = path && coverage(record.specs, path);
  const specs = edit
    ? owned(session.local ?? (target?.test ? target.specs : db.draft || db.specs))
    : target.specs;
  const same = (layout) => JSON.stringify(specs) === JSON.stringify(owned(layout));
  const dirty = () => edit && !same(db.draft || db.specs);
  const publicSpec = (s) => ({ ...s, level: publicLevels?.[s.type] ?? s.level });
  const progress = rank(db);
  const control = (cmd, text) => `<button data-cmd="${cmd}">${text}</button>`;
  let publishing = false,
    launched = false,
    view,
    closeAction,
    destroyed = false;
  ui.innerHTML = `<section class="tac ${edit ? "is-edit" : "is-scout"}">
    <header>
      ${back ? control("back", "‹　戻る") : ""}
      ${control("home", "ホーム")}
      <h2>${edit ? "防衛配置" : "拠点偵察"}</h2>
      <span class="tac-town">夕凪町　 /　80 × 80 m</span>
      ${edit ? '<span class="tac-version"></span>' : ladder ? control("league", trophy + progress.total + "　攻略リーグ　›") : ""}
    </header>
    <div class="tac-field">
      ${path ? '<div class="tac-compare"></div>' : ""}
      <div class="tac-map"></div>
      <div class="tac-msg" role="status"></div>
    </div>
    <aside>
      <div class="tac-scroll">
        ${
          edit
            ? `
          <div class="tac-bar"><b>防衛コスト</b><strong></strong></div>
          <div class="tac-budget"></div>
          <div class="tac-limit"></div>
          <div class="tac-types">${Object.keys(cost)
            .map(
              (type) =>
                `<button data-add="${type}" aria-label="${type}を追加　${cost[type]}ポイント">${badge(type)}
            <span>${title[type]}</span><b>＋${cost[type]}</b></button>`,
            )
            .join("")}</div>`
            : `<div class="tac-match"><b>${target.id ? "対人" : "AI"}</b><span>${target.id && !target.practice ? "正式戦　順位対象" : "順位対象外"}</span></div>
          <select aria-label="攻略対象"></select>
          <div class="tac-prize">${target.practice ? "" : trophy}${reward(db, target)}</div>
          <div class="tac-hint"></div>
          <p class="tac-goal"><b>コアを奪取</b>　地上機を排除し、半径4mを7秒間制圧。</p>
          <details><summary>中継地点と装備</summary>
          <p><b>A</b>　全回復・補給<br><b>B</b>　固定機と波動を停止</p>
          中継の制圧で7秒から5秒、両方で3.5秒に短縮。波動をジャンプでかわすと制圧が加速。
          <p>PULSE ／ FLUX　照準アシスト ${["オフ", "標準", "強"][db.settings?.assist ?? 2]}</p></details>`
        }
        <div class="tac-caption">${edit ? "配置中" : "防衛機"}<span>機体を選択</span></div>
        <div class="tac-roster"></div>
        <div class="tac-unit"></div>
        <details class="tac-tip"><summary>地図の操作</summary>
         ドラッグで回転、右ドラッグで移動。ホイール・ピンチで拡大縮小。
         ${edit ? "機体をドラッグ、または選択後に地面をタップ。機体一覧から方向キーで移動し、Enterで確定。Escで取消、Ctrl＋Zで一手戻す。" : ""}
        </details>
        ${edit ? `<div class="tac-tools">${control("restore", "")}${unpublish ? control("hide", "公開を停止") : ""}</div>` : ""}
      </div>
      ${edit ? `<div class="tac-revisions">${control("undo", "一手戻す")}${draft ? control("draft", "下書き保存") : ""}</div>` : ""}
    </aside>
    <footer>
      <div class="tac-entry" aria-label="侵入口">${[1, 0, 2].map((i) => `<button data-entry="${i}">${entrances[i]}<small>${routes[i].slice(2)}</small></button>`).join("")}</div>
      <div class="tac-detail"></div>
      <div class="tac-final">${edit ? control("play", "") + control("save", "公開内容を見る") : control("look", "現地を見る") + control("play", "出撃　›")}</div>
    </footer>
    <dialog aria-labelledby="tac-question">
      <h3 id="tac-question"></h3><p></p>
      <div>${control("cancel", "戻る")}${control("confirm", "")}</div>
    </dialog>
  </section>`;
  const root = ui.querySelector(".tac"),
    find = (q) => root.querySelector(q);
  const cmd = (name) => find('[data-cmd="' + name + '"]');
  const dialog = find("dialog"),
    scroll = find(".tac-scroll");
  if (!edit) {
    find(".tac-hint").textContent = target.hint || observation(specs);
    const menu = find("select");
    const list = targets.length ? targets : [target];
    list.forEach((t, i) => {
      const option = new Option(
        (t.id ? "PLAYER　" : "AI　") + t.name + (t.practice ? "　練習" : beaten(db, t) ? "　済" : ""),
        i,
      );
      menu.add(option);
      option.selected = t === target || (!!t.id && target.id === t.id) || (!t.id && t.name === target.name);
    });
    menu.onchange = () => choose(list[menu.selectedIndex], entry);
  }

  function message(msg = "") {
    find(".tac-msg").textContent = msg;
  }
  function ask(title, body, label, action) {
    dialog.querySelector("h3").textContent = title;
    dialog.querySelector("p").textContent = body;
    cmd("confirm").textContent = label;
    closeAction = action;
    dialog.showModal();
    cmd("cancel").focus();
  }
  function leave(exit) {
    if (!dirty()) return exit?.();
    ask("編集中の変更を破棄しますか？", "保存済みの下書きと公開版は残ります。", "変更を破棄", () => {
      delete session.local;
      delete session.undo;
      delete session.selected;
      exit?.();
    });
  }
  function pick(i) {
    entry = i;
    if (edit) session.entry = i;
    onEntered?.(i);
    for (const el of root.querySelectorAll("[data-entry]"))
      el.setAttribute("aria-pressed", Number(el.dataset.entry) === i);
    find(".tac-detail").textContent = details[i];
    if (edit) cmd("play").textContent = entrances[i] + "で試す";
    view.setEntry(i);
  }
  function revision() {
    const pending = db.version && db.synced !== db.version;
    const status = db.hidden
      ? "公開停止中"
      : !db.version
        ? "未公開"
        : (pending ? "送信待ち" : "公開中") + "　" + edition(db.version);
    const local =
      dirty() || db.unsaved
        ? "編集中・未保存"
        : db.draft
          ? "下書き保存済み"
          : db.version
            ? "変更なし"
            : "初期配置";
    find(".tac-version").textContent = status + "　/　" + local;
    if (unpublish) cmd("hide").hidden = !db.version || pending || !!db.hidden || publishing;
    cmd("restore").textContent = !db.version
      ? "初期配置に戻す"
      : pending
        ? "送信待ち版に戻す"
        : "公開版に戻す";
    cmd("restore").disabled = publishing || same(db.specs);
    if (draft) cmd("draft").disabled = publishing;
    cmd("save").disabled = publishing || !specs.length;
  }
  function estimate(layout, candidate = false) {
    if (!edit) return;
    const inside = layout.filter((s) => Math.hypot(s.x, s.z + 30) <= 8);
    find(".tac-limit").textContent = "コア周囲 8m　" + total(inside) + " / 8 pt";
    find(".tac-bar strong").textContent = total(layout) + " / 20";
    find(".tac-budget").style.setProperty("--fill", total(layout) * 5 + "%");
    if (!path) return;
    const samples = [];
    const after = coverage(layout.map(publicSpec), path, samples);
    view.setVisibility(samples);
    const sight = (r) => (r.first === null ? "なし" : r.first + "秒");
    find(".tac-compare").textContent =
      `金線＝侵入経路　水色の点線＝見通し　／　当時 → ${candidate ? "仮配置" : "編集中"}　初視認 ${sight(old)} → ${sight(after)}　見通し ${old.share}% → ${after.share}%（地上・初期位置の推定）`;
  }
  function previewPosition(s, i, error) {
    if (!edit) return;
    estimate(s ? specs.map((u, n) => (i === n ? s : u)) : specs, !!s);
    message(error || (s ? `仮配置　${s.type}　${s.x} m ／ ${s.z} m` : ""));
  }
  function change(msg = "") {
    if (!view || destroyed) return;
    const focus = document.activeElement?.dataset;
    const focusedUnit = focus?.unit,
      focusedCmd = focus?.cmd;
    message(msg);
    if (edit) {
      session.local = copy(specs);
      revision();
      estimate(specs);
    }
    find(".tac-roster").innerHTML = specs
      .map(
        (s, i) => `
      <button data-unit="${i}" aria-pressed="${view.selected === i}">
       <small>${number(i)}</small>${badge(s.type)} ${s.type}<span>Lv.${s.level}</span>
      </button>`,
      )
      .join("");
    const s = specs[view.selected];
    const unit = find(".tac-unit");
    if (!s) {
      unit.innerHTML = edit
        ? "機体を選び、移動先をタップ。<br>ドラッグでも移動できます。"
        : "機体を選ぶと向きと攻撃範囲を確認できます。";
    } else {
      unit.innerHTML = `<b>${number(view.selected)}　${s.type}　/　${cost[s.type]} pt</b>
        <div>${roles[s.type]}</div>${
          edit
            ? `
        <div class="tac-actions">${control("rotate", "方向 " + angle(s.yaw) + "° ↻")}
          ${s.type === "Anchor" ? "" : control("patrol", "巡回 " + s.patrol + "m")}${control("remove", "撤去")}</div>
        <div class="tac-level">端末 Lv.${s.level}　／　対人 Lv.${publicSpec(s).level}</div>`
            : ""
        }`;
    }
    if (focusedUnit != null) find('[data-unit="' + focusedUnit + '"]')?.focus({ preventScroll: true });
    if (focusedCmd) cmd(focusedCmd)?.focus({ preventScroll: true });
    if (s) {
      const delta = unit.getBoundingClientRect().bottom - scroll.getBoundingClientRect().bottom;
      if (delta > 0) scroll.scrollTop += delta + 8;
    }
  }
  view = board(find(".tac-map"), specs, {
    edit,
    session,
    reducedMotion: !!db.settings?.reduced,
    change,
    entry,
    onEntry: pick,
    path,
    onPreview: previewPosition,
    onPlace: () => sound?.("land"),
  });
  pick(edit ? (session.entry ?? entry) : entry);
  change();
  if (session.scroll != null) scroll.scrollTop = session.scroll;
  if (session.focus) cmd(session.focus)?.focus({ preventScroll: true });
  async function publish(hide) {
    if (publishing) return;
    publishing = true;
    revision();
    message(hide ? "公開停止を確認中…" : "公開中…");
    try {
      const result = hide ? await unpublish() : await store(copy(specs));
      if (destroyed) return;
      message(hide ? "新しい侵入を停止しました。進行中の試合は続きます。" : result);
      if (!hide && db.version === db.synced && db.version) sound?.("publish");
    } catch {
      if (!destroyed)
        message(
          hide ? "停止を確認できません。通信をご確認ください。" : "公開できません。再試行してください。",
        );
    } finally {
      publishing = false;
      if (!destroyed) revision();
    }
  }
  function escape(e) {
    if (e.defaultPrevented || !root.isConnected) return;
    if (e.key === "Escape") {
      e.preventDefault();
      if (e.repeat) return;
      if (dialog.open) return dialog.close();
      if (view.cancelMove?.()) return;
      if (view.selected >= 0) return view.select(-1);
      return leave(back || home);
    }
    if (dialog.open || !edit) return;
    if ((e.ctrlKey || e.metaKey) && e.code === "KeyZ") {
      e.preventDefault();
      if (!e.repeat) {
        view.cancelMove?.();
        view.undo();
      }
    }
  }
  addEventListener("keydown", escape, true);
  root.onclick = (ev) => {
    const b = ev.target.closest("button");
    if (!b || b.disabled) return;
    const { cmd: action, add, entry: index, unit } = b.dataset;
    if (action === "cancel") return dialog.close();
    if (action === "confirm") {
      dialog.close();
      return closeAction?.();
    }
    if (!action && index == null && unit == null && !add) return;
    view.cancelMove?.();
    if (index != null) return pick(+index);
    if (add) return view.add(add, db.levels[add]);
    if (unit != null) {
      if (edit && ev.detail === 0 && view.beginMove) return view.beginMove(+unit);
      return view.select(+unit, { focus: true });
    }
    if (action === "home") return leave(home);
    if (action === "back") return leave(back);
    if (action === "league") return ladder();
    if (action === "look") return preview(target, entry);
    if (action === "undo") return view.undo();
    if (action === "play") {
      if (launched) return;
      launched = true;
      start(edit ? { name: "模擬戦", test: true, specs: copy(specs) } : target, entry);
      if (root.isConnected) launched = false;
      return;
    }
    if (action === "restore") {
      view.checkpoint();
      specs.splice(0, specs.length, ...owned(db.specs));
      view.select(-1);
      return message("編集画面に読み込みました。一手戻すで取り消せます。");
    }
    if (action === "draft") {
      const error = problem(specs);
      if (error) return message(error);
      try {
        message(draft(copy(specs)));
        revision();
      } catch {
        message("端末に下書きを保存できませんでした");
      }
      return;
    }
    if (action === "hide")
      return ask(
        "公開を停止しますか？",
        "新しい侵入の受付を止めます。進行中の試合は続きます。",
        "公開を停止",
        () => publish(true),
      );
    if (action === "save") {
      const error = problem(specs);
      if (error) return message(error);
      const summary = changes(db.specs, specs);
      const levels = [...new Set(specs.map((s) => s.type + " Lv." + publicSpec(s).level))].join("　");
      return ask(
        "この配置を公開しますか？",
        summary +
          "\n防衛コスト　" +
          total(specs) +
          " / 20\n\n対人レベルを適用\n" +
          levels +
          "\n\n通信できない場合は、端末に保存して復帰後に再送します。",
        "公開する",
        () => publish(false),
      );
    }
    const s = specs[view.selected];
    if (!s || !edit) return;
    view.checkpoint();
    if (action === "remove") {
      specs.splice(view.selected, 1);
      return view.select(-1);
    }
    if (action === "rotate") s.yaw = (s.yaw - Math.PI / 4) % (2 * Math.PI);
    if (action === "patrol") s.patrol = (s.patrol + 2) % 8;
    view.refresh();
    change();
  };
  return () => {
    destroyed = true;
    session.scroll = scroll.scrollTop;
    session.focus = document.activeElement?.dataset?.cmd;
    removeEventListener("keydown", escape, true);
    view.destroy();
    root.remove();
  };
}
