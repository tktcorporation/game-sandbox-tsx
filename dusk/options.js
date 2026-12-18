import { save } from "./base.js";
import "./options.css";

const keys = {
  KeyW: "前進",
  KeyS: "後退",
  KeyA: "左移動",
  KeyD: "右移動",
  ShiftLeft: "スプリント",
  Space: "ジャンプ・乗り越え",
  KeyC: "しゃがみ・スライド",
  ControlLeft: "しゃがみ・スライド ②",
  KeyQ: "加速",
  KeyE: "回復（長押し）",
  KeyR: "再充填",
  Digit1: "パルス",
  Digit2: "チャージ",
  ControlRight: "しゃがみ・スライド ③",
  ShiftRight: "スプリント ②",
};
const names = {
  Space: "Space",
  ControlLeft: "Ctrl 左",
  ControlRight: "Ctrl 右",
  ShiftLeft: "Shift 左",
  ShiftRight: "Shift 右",
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
};
const keyName = (code) => names[code] || code.replace(/^(Key|Digit)/, "");
const allowed =
  /^(Key[A-Z]|Digit[0-9]|Numpad[0-9]|Arrow(Up|Down|Left|Right)|Space|Shift(Left|Right)|Control(Left|Right)|Comma|Period|Slash|Minus|Equal|BracketLeft|BracketRight)$/;

export function options(ui, db, back, resize, motionSetting) {
  const s = db.settings;
  const slider = (id, label, min = 0, max = 1, step = 0.01) =>
    `<label><span>${label}</span><input type="range" aria-label="${label}" data-opt="${id}" min="${min}" max="${max}" step="${step}" value="${s[id]}"><output></output></label>`;
  ui.innerHTML = `<div class="ko">
  <header><div><small>SYSTEM</small><h1>設定</h1></div>
   <output role="status"></output><button class="primary">戻る</button></header>
  <div class="ko-grid">
   <section>
    <h2>操作・映像</h2>
    <label>照準アシスト<select data-opt="assist" aria-label="照準アシスト">${["オフ", "標準", "強"].map((q, i) => `<option value="${i}" ${s.assist === i ? "selected" : ""}>${q}</option>`).join("")}</select></label>
    <p>構えるか射撃すると、照準の近くに見えている敵を追います。大きく視点を動かすと手動操作を優先します。</p>
    ${slider("sens", "マウス感度", 0.1, 3, 0.05)}
    ${slider("aim", "ADS 感度", 0.1, 1.5, 0.05)}
    ${slider("fov", "水平視野角", 80, 120, 1)}
    ${slider("shake", "カメラ揺れ")}
    <label>メニューの動きを抑える<input data-opt="reduced" type="checkbox" ${s.reduced ? "checked" : ""}></label>
    <label>上下反転<input data-opt="invert" type="checkbox" ${s.invert ? "checked" : ""}></label>
    <label>描画品質<select data-opt="quality">${["低", "中", "高"].map((q, i) => `<option value="${i}" ${s.quality === i ? "selected" : ""}>${q}</option>`).join("")}</select></label>
    <h2>サウンド</h2>
    ${navigator.vibrate ? `<label>配置・強化時の振動<input data-opt="haptic" type="checkbox" ${s.haptic ? "checked" : ""}></label>` : ""}
    ${slider("music", "音楽")}${slider("ambient", "環境音")}${slider("sfx", "効果音")}${slider("ui", "操作音")}
   </section>
   <section>
    <h2>キー割り当て</h2>
    <p>変更する操作を選んでからキーを押すと、割り当てが入れ替わります。Esc でキャンセル。</p>
    <div class="ko-keys"></div>
    <button class="ko-reset">キーを初期設定に戻す</button>
   </section>
   <section>
    <h2>攻略ガイド</h2>
    <p>グローバルマッチは4分以内にコアを奪取。まず南街区の5地点を順に制圧します。建物を迂回するときは路面の矢印が目印です。</p>
    <p>制圧中に金の輪を撃つと2秒、続けて次の輪を撃つとさらに3秒短縮。制圧するとシールドが全回復し、車庫前と商店街では回復キットも補充されます。</p>
    <p>本拠地では中継1か所と本拠地の3機撃破、または両中継の制圧でコアを解放。防衛配置の模擬戦は本拠地から始まります。</p>
    <p>中継に初めて入ると周囲の機体が応援に向かいます。中継は3秒で制圧。1か所でコア奪取は5秒、両方で3.5秒。コア半径4m以内の地上機を排除して守ります。</p>
    <p><b>A</b>　HPとシールドを全回復し、弾と回復キットを補給。<br><b>B</b>　固定設備 Anchor とコア波動を停止。</p>
    <p>コア波動は予告から1.6秒後に一度だけ発生します。波動が届く瞬間にジャンプすると、妨害がない限り制圧率が12%上がります。範囲の外に出ても回避できます。</p>
    <p>コアで金の輪を撃つと0.5秒短縮。1.65秒以内に次の輪も撃つとさらに0.85秒短縮。射撃音に気づかれたくないときは静かに待てます。</p>
    <h2>戦闘操作</h2><p>敵の攻撃を加速かスライドで間一髪かわすと、シールドが最大10回復し、加速の待ち時間が最大2秒縮まります。</p>
    <p>マウスで視点移動。左ボタン長押しで連射・チャージ、右ボタン長押しで精密照準（ADS）。Esc で一時停止。</p>
    <p>フラックスは照準の輪が橙色になったら、離して早撃ちできます。満充填で最大威力を自動放出。残弾があれば射撃で再充填を中断できます。</p>
    <p>Hound の突進予告で路面に赤い線が出たら、横に加速するかジャンプ。突進後の隙が反撃のチャンスです。</p>
    <p>敵の予告中に金色の照準が現れたらセンサーを撃って迎撃。攻撃を止めてシールドを最大6回復します。次の一撃は迎撃できません。</p>
    <p>滑走中や加速後に精密照準で減速。加速の終わりにしゃがみ続けると滑走へ。</p>
    <p>走行中にしゃがむとスライド。一定時間被弾しないとシールドが回復します。HPの回復中は射撃とスプリントを止めてください。</p>
    <p>タッチ操作は左のパッドで移動し、上に大きく倒すとスプリント。右側の空いた場所をなぞって照準を合わせます。</p>
    <a href="./?range" target="_blank" rel="noopener">射撃テストを別タブで開く ↗</a>
   </section>
  </div>
 </div>`;
  const root = ui.firstChild,
    status = root.querySelector("header output");
  const persist = () => {
    status.textContent = save(db) ? "保存済み" : "端末に保存できません";
  };
  root.querySelector("header button").onclick = () => back();
  for (const elem of root.querySelectorAll("[data-opt]")) {
    const id = elem.dataset.opt;
    function display() {
      if (elem.type === "range")
        elem.nextElementSibling.textContent =
          id === "fov"
            ? s[id] + "°"
            : ["sens", "aim"].includes(id)
              ? s[id].toFixed(2) + "×"
              : Math.round(s[id] * 100) + "%";
    }
    display();
    elem.oninput = () => {
      s[id] = elem.type === "checkbox" ? elem.checked : Number(elem.value);
      display();
      if (id === "quality") resize();
      if (id === "reduced") motionSetting?.();
      persist();
    };
  }
  const controls = root.querySelector(".ko-keys");
  let listen = null;
  const assigned = (action) => Object.keys(s.bind).find((k) => s.bind[k] === action) || action;
  function refresh() {
    for (const button of controls.children) {
      const a = button.dataset.action;
      button.lastChild.textContent = listen === a ? "入力待ち" : keyName(assigned(a));
      button.classList.toggle("ko-wait", listen === a);
    }
  }
  for (const [a, label] of Object.entries(keys)) {
    const btn = document.createElement("button");
    btn.dataset.action = a;
    btn.append(label, document.createElement("kbd"));
    btn.onclick = () => {
      listen = listen === a ? null : a;
      refresh();
    };
    btn.onblur = () => {
      listen = null;
      refresh();
    };
    controls.append(btn);
  }
  refresh();
  root.querySelector(".ko-reset").onclick = () => {
    s.bind = {};
    listen = null;
    refresh();
    persist();
  };
  function capture(e) {
    if (!root.isConnected) return;
    if (!listen) {
      if (e.code === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        back();
      }
      return;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    if (e.code !== "Escape") {
      if (!allowed.test(e.code)) {
        status.textContent = "別のキーを選んでください";
        return;
      }
      const old = assigned(listen);
      s.bind[old] = s.bind[e.code] || e.code;
      s.bind[e.code] = listen;
      for (const key of Object.keys(s.bind)) if (s.bind[key] === key) delete s.bind[key];
      persist();
    } else status.textContent = "";
    listen = null;
    refresh();
  }
  window.addEventListener("keydown", capture, true);
  return () => window.removeEventListener("keydown", capture, true);
}
