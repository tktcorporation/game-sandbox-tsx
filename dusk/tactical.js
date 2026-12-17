import {beaten,prize,rank,trophy} from "./league.js";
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
const drafts = new WeakMap();
const copy = (specs) => specs.map((s) => ({ ...s }));
export function tactical(
  ui,
  { edit, db, target, targets = [], entry = 0, home, choose, start, preview, store, ladder },
) {
  const progress=rank(db);
  const specs = edit ? copy(drafts.get(db) ?? db.specs) : target.specs;
  if (edit) for (const s of specs) s.level = db.levels[s.type];
  ui.innerHTML = `<section class="tac">
  <div class="tac-map"></div>
  <header><button data-cmd="home">‹　ホーム</button><span>KEEP　 /　夕凪町</span>${!edit&&ladder?`<button data-cmd="league">${trophy}${progress.total}　攻略リーグ　›</button>`:"<small>80 × 80 M</small>"}</header>
  <aside>
   <div class="tac-scroll">
    <small>${edit ? "DEFENSE　/　01" : "RAID　/　01"}</small>
    <h2>${edit ? "防衛配置" : "拠点偵察"}</h2>
    ${
      edit
        ? `<div class="tac-bar"><b>防衛コスト</b><strong></strong></div><div class="tac-budget"></div>
     <div class="tac-types">${Object.keys(cost)
       .map(
         (type) =>
           `<button data-add="${type}">＋ ${type}<span>Lv.${db.levels[type]}　${cost[type]} pt</span></button>`,
       )
       .join("")}</div>`
        : `<label>攻略対象<select aria-label="攻略対象"></select></label>
     ${ladder?`<div class="tac-prize">${trophy}${beaten(db,target)?"突破済み　再戦 CR 35%":"初勝利　+"+prize(target)+" トロフィー"}</div><div class="tac-hint"></div>`:""}
     <p><b>CORE</b>　半径4mを7秒間制圧。範囲内の地上機を排除しよう。</p>
     <p><b>A</b>　全回復・補給　 <b>B</b>　固定機と波動を停止<br>中継制圧ごとに 7 → 5 → 3.5 秒へ短縮。<br>コアの波動をジャンプでかわすと制圧が加速。</p>`
    }
    <div class="tac-unit"></div>
    <p class="tac-tip">ドラッグで回転　右ドラッグで移動<br>ホイール・ピンチで拡大縮小</p>
   </div>
   <footer>
    <div class="tac-msg" aria-live="polite"></div>
    <small>${edit ? "模擬戦の侵入口" : "侵入口"}</small>
    <div class="tac-row">${routes.map((r, i) => `<button data-entry="${i}">${r}</button>`).join("")}</div>
    <div class="tac-detail"></div>
    <div class="tac-row tac-final">${
      edit
        ? `<button data-cmd="undo">戻す</button><button data-cmd="play">模擬戦</button><button class="primary" data-cmd="save">保存</button>`
        : `<button data-cmd="look">現地を見る</button><button class="primary" data-cmd="play">出撃　›</button>`
    }</div>
   </footer>
  </aside></section>`;
  const root = ui.querySelector(".tac"),
    find = (q) => root.querySelector(q);
  if (!edit) {
    const menu = find("select");
    if(ladder)find(".tac-hint").textContent=target.hint||"プレイヤーが設計した防衛拠点";
    targets.forEach((t, i) => {
      const opt = new Option((t.id ? "PLAYER" : "AI") + "　" + t.name+(beaten(db,t)?"　済":""), i);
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
  }
  function change(msg = "") {
    message(msg);
    if (edit) {
      find("strong").textContent = total(specs) + " / 20";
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
    box.innerHTML = `<b>${s.type}　Lv.${s.level}　 /　${cost[s.type]} pt</b><br>${roles[s.type]}
   ${edit ? `<div class="tac-row"><button data-cmd="rotate">方向 ${angle}° ↻</button>${s.type === "Anchor" ? "" : `<button data-cmd="patrol">巡回 ${s.patrol}m</button>`}<button data-cmd="remove">撤去</button></div>` : ""}`;
    const scroll = find(".tac-scroll");
    const overflow = box.getBoundingClientRect().bottom - scroll.getBoundingClientRect().bottom;
    if (overflow > 0) scroll.scrollTop += overflow + 10;
  }
  const view = board(find(".tac-map"), specs, { edit, change, entry, onEntry: pick });
  setEntry(entry);
  change();
  root.onclick = async (ev) => {
    const b = ev.target.closest("button");
    if (!b) return;
    const { cmd, add, entry: index } = b.dataset;
    if (index != null) return pick(+index);
    if (add) return view.add(add, db.levels[add]);
    if (cmd === "home") {
      if (
        edit &&
        JSON.stringify(specs) !== JSON.stringify(db.specs) &&
        !confirm("保存していない配置を破棄しますか？")
      )
        return;
      if (edit) drafts.delete(db);
      return home();
    }
    if(cmd==="league")return ladder();
    if (cmd === "look") return preview(target, entry);
    if (cmd === "undo") return view.undo();
    if (cmd === "play") {
      if (edit) drafts.set(db, copy(specs));
      return start(edit ? { name: "模擬戦", test: true, specs: copy(specs) } : target, entry);
    }
    if (cmd === "save") {
      const error = problem(specs);
      if (error) return message(error);
      b.disabled = true;
      message("保存中…");
      drafts.delete(db);
      try {
        message(await store(copy(specs)));
      } catch {
        message("保存できませんでした。再試行してください。");
      } finally {
        b.disabled = false;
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
    view.destroy();
    root.remove();
  };
}
