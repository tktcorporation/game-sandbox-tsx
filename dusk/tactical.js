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
export function tactical(
  ui,
  {
    edit,
    db,
    target,
    targets = [],
    entry = 0,
    home,
    choose,
    start,
    preview,
    store,
    draft,
    unpublish,
    ladder,
    report,
    publicLevels,
  },
) {
  const path = edit && report?.path?.length ? report.path : undefined;
  const old = path && coverage(report.specs, path);
  const progress = rank(db);
  const owned = (layout) => layout.map((s) => ({ ...s, level: db.levels[s.type] }));
  const specs = edit ? owned(target?.test ? target.specs : db.draft || db.specs) : target.specs;
  const same = (layout) => JSON.stringify(specs) === JSON.stringify(owned(layout));
  const dirty = () => !same(db.draft || db.specs);
  let publishing = false;
  ui.innerHTML = `<section class="tac">
  <div class="tac-map"></div>
  ${path ? '<div class="tac-compare"></div>' : ""}
  <header><button data-cmd="home">‹　ホーム</button><span>KEEP　 /　夕凪町</span>${!edit && ladder ? `<button data-cmd="league">${trophy}${progress.total}　攻略リーグ　›</button>` : "<small>80 × 80 M</small>"}</header>
  <aside>
   <div class="tac-scroll">
    <small>${edit ? "DEFENSE　/　01" : "RAID　/　01"}</small>
    <h2>${edit ? "防衛配置" : "拠点偵察"}</h2>
    ${
      edit
        ? `<div class="tac-version"></div>

     <div class="tac-bar"><b>防衛コスト</b><strong></strong></div><div class="tac-budget"></div>
     <div class="tac-types">${Object.keys(cost)
       .map(
         (type) =>
           `<button data-add="${type}">＋ ${type}<span>Lv.${db.levels[type]}　${cost[type]} pt</span></button>`,
       )
       .join("")}</div>`
        : `<label>攻略対象<select aria-label="攻略対象"></select></label>
     <div class="tac-match">${target.id ? "対人　" + edition(target.version) : "AI 防衛拠点"}<span>${target.id && !target.practice ? "順位試験中" : "順位対象外"}</span></div>
     <div class="tac-prize">${target.practice ? "" : trophy}${reward(db, target)}</div>
     <div class="tac-hint"></div>
     <div class="tac-meta">PULSE ／ FLUX　照準アシスト　${["オフ", "標準", "強"][db.settings?.assist ?? 2]}</div>
     <p><b>CORE</b>　半径4mを7秒間制圧。範囲内の地上機を排除しよう。</p>
     <p><b>A</b>　全回復・補給　 <b>B</b>　固定機と波動を停止<br>中継制圧ごとに 7 → 5 → 3.5 秒へ短縮。<br>コアの波動をジャンプでかわすと制圧が加速。</p>`
    }
    <div class="tac-unit"></div>
    <p class="tac-tip">ドラッグで回転　右ドラッグで移動<br>ホイール・ピンチで拡大縮小</p>
   </div>
   <footer>
    <div class="tac-msg" aria-live="polite"></div>
    ${
      edit
        ? `<div class="tac-row tac-revisions">
      <button data-cmd="undo">一手戻す</button>
      <button data-cmd="restore"></button>
      ${draft ? '<button data-cmd="draft">下書き保存</button>' : ""}
    </div><div class="tac-explain">${unpublish ? '<button data-cmd="hide">公開を停止</button>' : ""}公開時は対人強化のレベルを適用。下書きは端末のみ。</div>`
        : ""
    }
    <small>${edit ? "模擬戦の侵入口" : "侵入口"}</small>
    <div class="tac-row">${routes.map((r, i) => `<button data-entry="${i}">${r}</button>`).join("")}</div>
    <div class="tac-detail"></div>
    <div class="tac-row tac-final">${
      edit
        ? `<button data-cmd="play">模擬戦</button><button class="primary" data-cmd="save">公開する</button>`
        : `<button data-cmd="look">現地を見る</button><button class="primary" data-cmd="play">出撃　›</button>`
    }</div>
   </footer>
  </aside></section>`;
  const root = ui.querySelector(".tac"),
    find = (q) => root.querySelector(q);
  if (!edit) {
    const menu = find("select");
    find(".tac-hint").textContent = target.hint || observation(specs);
    targets.forEach((t, i) => {
      const opt = new Option((t.id ? "PLAYER" : "AI") + "　" + t.name + (beaten(db, t) ? "　済" : ""), i);
      menu.add(opt);
      opt.selected = t === target || (!!t.id && target.id === t.id) || (!t.id && t.name === target.name);
    });
    menu.onchange = () => choose(targets[menu.selectedIndex], entry);
  }
  function setEntry(i) {
    entry = i;
    for (const el of root.querySelectorAll("[data-entry]"))
      el.setAttribute("aria-pressed", +el.dataset.entry === entry);
    find(".tac-detail").textContent = details[entry];
  }
  function pick(i) {
    if (!edit) return choose(target, i);
    setEntry(i);
    view.setEntry(i);
  }
  function message(msg = "") {
    find(".tac-msg").textContent = msg;
    if (msg && view.selected >= 0) revealSelection();
  }
  function revealSelection() {
    const scroll = find(".tac-scroll");
    const overflow = find(".tac-unit").getBoundingClientRect().bottom - scroll.getBoundingClientRect().bottom;
    if (overflow > 0) scroll.scrollTop += overflow + 10;
  }
  function revision() {
    const pending = db.version && db.synced !== db.version;
    const state = db.hidden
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
    find(".tac-version").textContent = state + "　/　" + local;
    if (unpublish) find('[data-cmd="hide"]').hidden = !db.version || pending || !!db.hidden || publishing;
    const restore = find('[data-cmd="restore"]');
    restore.textContent = !db.version ? "初期配置に戻す" : pending ? "送信待ち版に戻す" : "公開版に戻す";
    restore.disabled = publishing || same(db.specs);
    if (draft) find('[data-cmd="draft"]').disabled = publishing;
    find('[data-cmd="save"]').disabled = publishing || specs.length === 0;
  }
  function change(msg = "") {
    message(msg);
    if (edit) {
      revision();
      if (path) {
        const after = coverage(
          publicLevels ? specs.map((s) => ({ ...s, level: publicLevels[s.type] })) : specs,
          path,
        );
        const sight = (r) => (r.first === null ? "なし" : r.first + "秒");
        find(".tac-compare").textContent =
          "金線は侵入経路　｜　当時 → 編集中（地上・初期位置で推定）　初視認 " +
          sight(old) +
          " → " +
          sight(after) +
          "　見通せる割合 " +
          old.share +
          "% → " +
          after.share +
          "%";
      }
      find(".tac-bar strong").textContent = total(specs) + " / 20";
      find(".tac-budget").style.setProperty("--fill", total(specs) * 5 + "%");
    }
    const s = specs[view.selected],
      box = find(".tac-unit");
    if (!s) {
      box.innerHTML = edit
        ? "機体名をドラッグして移動。選択後、地面をクリックしても配置できます。<br>コアから8m以内は合計8ptまで。"
        : "敵の機体名を選ぶと攻撃範囲と特性を確認できます。";
      return;
    }
    const angle = ((Math.round((-s.yaw * 180) / Math.PI) % 360) + 360) % 360;
    box.innerHTML = `<b>${s.type}　Lv.${s.level}${edit && publicLevels ? "（対人 Lv." + publicLevels[s.type] + "）" : ""}　 /　${cost[s.type]} pt</b><br>${roles[s.type]}
   ${edit ? `<div class="tac-row"><button data-cmd="rotate">方向 ${angle}° ↻</button>${s.type === "Anchor" ? "" : `<button data-cmd="patrol">巡回 ${s.patrol}m</button>`}<button data-cmd="remove">撤去</button></div>` : ""}`;
    revealSelection();
  }
  const view = board(find(".tac-map"), specs, { edit, change, entry, onEntry: pick, path });
  setEntry(entry);
  change();
  function leave(event) {
    if (event.key !== "Escape" || event.defaultPrevented || !root.isConnected || !dirty()) return;
    event.preventDefault();
    if (confirm("保存していない配置を破棄しますか？")) home();
  }
  if (edit && home) addEventListener("keydown", leave, true);
  root.onclick = async (ev) => {
    const b = ev.target.closest("button");
    if (!b) return;
    const { cmd, add, entry: index } = b.dataset;
    if (index != null) return pick(+index);
    if (add) return view.add(add, db.levels[add]);
    if (cmd === "home") {
      if (edit && dirty() && !confirm("保存していない配置を破棄しますか？")) return;

      return home();
    }
    if (cmd === "league") return ladder();
    if (cmd === "look") return preview(target, entry);
    if (cmd === "undo") return view.undo();
    if (cmd === "play") {
      return start(edit ? { name: "模擬戦", test: true, specs: copy(specs) } : target, entry);
    }
    if (cmd === "restore") {
      view.checkpoint();
      specs.splice(0, specs.length, ...owned(db.specs));
      view.select(-1);
      message("編集画面に読み込みました。一手戻すで取り消せます。");
      return;
    }
    if (cmd === "draft") {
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
    if (cmd === "hide") {
      publishing = true;
      revision();
      try {
        await unpublish();
        message("新しい侵入を停止しました。進行中の試合は続きます。");
      } catch {
        message("停止を確認できません。通信状態をご確認ください。");
      } finally {
        publishing = false;
        revision();
      }
      return;
    }
    if (cmd === "save") {
      const error = problem(specs);
      if (error) return message(error);
      publishing = true;
      revision();
      message("公開中…");
      try {
        message(await store(copy(specs)));
      } catch {
        message("公開できませんでした。再試行してください。");
      } finally {
        publishing = false;
        revision();
      }
      return;
    }
    const s = specs[view.selected];
    if (!s || !edit) return;
    view.checkpoint();
    if (cmd === "remove") {
      specs.splice(view.selected, 1);
      return view.select(-1);
    }
    if (cmd === "rotate") s.yaw = (s.yaw - Math.PI / 4) % (2 * Math.PI);
    if (cmd === "patrol") s.patrol = (s.patrol + 2) % 8;
    view.refresh();
    change();
  };
  return () => {
    removeEventListener("keydown", leave, true);
    view.destroy();
    root.remove();
  };
}
