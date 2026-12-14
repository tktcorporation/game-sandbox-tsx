import { board } from "./board.js";
import { inbox } from "./net.js";
import "./history.css";

const escapeText = (value) =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const clock = (seconds) =>
  [Math.floor(seconds / 60), seconds % 60].map((n) => String(n).padStart(2, "0")).join(":");
const route = (r) => ["中央街路", "西路地", "東駐車場"][r.entry];
const outcome = (r, def) => (def ? (r.win ? "防衛失敗" : "防衛成功") : r.win ? "攻略成功" : "攻略失敗");
function details(panel, r, def = false) {
  const won = def ? !r.win : r.win;
  const grade = r.win ? (r.time <= 70 || (r.a && r.b) ? "S" : "A") : r.core > 0 || r.a || r.b ? "B" : "C";
  const cause = r.cause && !r.win ? " ／ " + escapeText(r.cause) : "";
  const first = r.events.find((e) => e.length === 3);
  const status = first ? "最初の撃破　" + clock(first[0]) + "　" + escapeText(first[1]) : "撃破なし";
  const progress = Math.round(100 * r.core);
  const metric = (label, value) => `<div><small>${label}</small><strong>${value}</strong></div>`;
  panel.innerHTML = `<section class="kr-data">
  <div class="kr-row"><div><small>${def ? "自拠点" : escapeText(r.name)}　／　${route(r)}${cause}</small>
   <h2 style="color:${won ? "var(--cyan)" : "var(--orange)"}">${outcome(r, def)}</h2></div>
   ${def ? "" : '<div class="kr-rank"><small>評価</small>' + grade + "</div>"}</div>
  <div class="kr-stats">${metric("攻略時間", clock(r.time))}${metric("撃破", r.kills)}${metric("命中率", r.accuracy + "%")}${def ? metric("生存", r.units.filter((u) => !u.dead).length) : metric("獲得 CR", "+" + r.reward)}</div>
  <div class="kr-row"><b>コア制圧　${progress}%</b><span>中継地点　<b class="${r.a ? "lit" : ""}">A</b>　<b class="${r.b ? "lit" : ""}">B</b></span></div>
  <div class="kr-bar"><i style="width:${progress}%"></i></div>
  <div class="kr-log"><section><small>戦闘経過</small>
   ${r.events.map(([s, label]) => `<div><time>${clock(s)}</time>${escapeText(label)}</div>`).join("")}
   <div><time>${clock(r.time)}</time>作戦終了</div></section>
   <section><small>防衛機　／　与ダメージ</small>
   ${r.units.map((u, i) => `<div class="kr-row"><span>${i + 1}　${escapeText(u.type)}</span><span class="${u.dead ? "lost" : ""}">${u.dead ? "撃破　" : ""}${Math.round(u.dealt)}</span></div>`).join("")}</section>
  </div>
 </section>
 <section class="kr-route"><div class="kr-map"></div><small>━　侵入経路　　 ${status}</small></section>`;
  return board(panel.querySelector(".kr-map"), r.specs, { path: r.path, entry: r.entry });
}
function shell(ui, title, label, buttons) {
  ui.innerHTML = `<div class="kr"><header><small>${label}</small><h1>${title}</h1></header><nav></nav><article></article><footer></footer></div>`;
  const root = ui.firstChild;
  for (const [name, cb, cls] of buttons) {
    const button = document.createElement("button");
    button.textContent = name;
    button.className = cls || "";
    button.onclick = () => cb();
    root.querySelector("footer").append(button);
  }
  return root;
}
export function result(ui, record, { retry, next, home }) {
  const root = shell(ui, "作戦結果", "RAID REPORT", [
    ["ホーム", home],
    ["次の相手", next],
    ["再挑戦", retry, "primary"],
  ]);
  const map = details(root.querySelector("article"), record);
  return () => map.destroy();
}
export function history(ui, db, { home, edit }) {
  const root = shell(ui, "攻防の記録", "ARCHIVE", [
    ["ホーム", home],
    ["防衛を編集", edit, "primary"],
  ]);
  const bar = root.querySelector("nav"),
    panel = root.querySelector("article");
  bar.innerHTML = '<button>攻略</button><button>防衛</button><select aria-label="戦闘を選択"></select>';
  const [attack, defend, select] = bar.children;
  let map,
    closed = false,
    def = false,
    received = [],
    notice = "防衛記録を取得中…";
  function draw() {
    map?.destroy();
    map = null;
    panel.innerHTML = "";
    const records = def ? received : db.records;
    const r = records[select.selectedIndex];
    if (r) map = details(panel, r, def);
    else panel.textContent = def ? notice : "攻略すると、ここで侵入経路や戦闘の経過を確認できます。";
  }
  function tab(value) {
    def = value;
    attack.classList.toggle("primary", !def);
    defend.classList.toggle("primary", def);
    const records = def ? received : db.records;
    select.hidden = !records.length;
    select.replaceChildren(
      ...records.map(
        (r, i) =>
          new Option(
            `${i ? "#" + (i + 1) : "最新"}　${outcome(r, def)}　${route(r)}　${clock(r.time)}`,
            String(i),
          ),
      ),
    );
    draw();
  }
  select.onchange = draw;
  attack.onclick = () => tab(false);
  defend.onclick = () => tab(true);
  tab(false);
  inbox()
    .then((rows) => {
      received = rows;
      notice = "防衛記録はまだありません。";
    })
    .catch(() => {
      notice = "防衛記録を取得できません。接続後にもう一度開いてください。";
    })
    .finally(() => {
      if (!closed && def) tab(true);
    });
  return () => {
    closed = true;
    map?.destroy();
  };
}
