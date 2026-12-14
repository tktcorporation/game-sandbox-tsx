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

// Suggestions depend on this raid's evidence and deployment. Initial positions
// indicate coverage before movement rather than a reconstruction of line of sight.
function advice(r, def, first) {
  const top = r.units.reduce((best, u) => (u.dealt > (best?.dealt || 0) ? u : best), null);
  const topIndex = r.units.indexOf(top);
  const damage = top ? `${top.type} #${topIndex + 1} が${Math.round(top.dealt)}ダメージ。` : "";
  if (def) {
    if (r.b && r.units.some((u) => u.type === "Anchor"))
      return "Bが制圧され、固定設備が停止。東駐車場からBへの進路を巡回させよう。";
    if (first) {
      const location = r.specs[first[2]];
      const lane = location.x < -8 ? "西側" : location.x > 8 ? "東側" : "中央";
      return `${first[0]}秒で${first[1].split(" ")[0]} #${first[2] + 1}を喪失。${lane}の配置に別の機体の視野を重ねよう。`;
    }
    return damage + `${route(r)}から${r.time}秒の侵入。経路に近い位置へ巡回範囲を寄せてみよう。`;
  }
  if (r.cause === "コア波動" && !r.b)
    return "コア波動で作戦終了。東駐車場からBに寄れば、波動とAnchorの両方を停止できる。";
  if (r.time >= 145 && !r.win) return `${r.time}秒経過。中央街路の車を右から回り、コアへの最短経路を試そう。`;
  if (!r.b && r.units.some((u) => u.type === "Anchor" && u.dealt > 0))
    return damage + "東駐車場からBを制圧すると、Anchorとコア波動を停止できる。";
  if (!r.a && !r.win && top) return damage + "西路地のAで体力を戻し、回復キットを補給してから広場へ。";
  if (r.win && (r.a || r.b) && r.entry !== 0)
    return `${r.time}秒で奪取。次は中央街路から中継地点を飛ばし、7秒の直接制圧を試そう。`;
  const lanes = [0, 1, 2].map((entry) => ({
    entry,
    count: r.specs.filter((s) => s.z > -20 && (s.x < -10 ? 1 : s.x > 10 ? 2 : 0) === entry).length,
  }));
  const other = lanes.filter((lane) => lane.entry !== r.entry).sort((a, b) => a.count - b.count)[0];
  const goal = ["中央街路からコアへ直行", "西路地からAを確保", "東駐車場の屋上からBへ降下"][other.entry];
  return (
    (damage || `${r.time}秒で作戦終了。`) +
    `次は${goal}。この通りの広場手前には${other.count}機が配置されている。`
  );
}

function playback(panel, r) {
  const boardView = board(panel.querySelector(".kr-map"), r.specs, {
    path: r.path,
    entry: r.entry,
    events: r.events,
    time: r.time,
  });
  const play = panel.querySelector(".kr-play");
  const cursor = panel.querySelector(".kr-seek");
  const time = panel.querySelector("output");
  const marks = [...panel.querySelectorAll("[data-second]")];
  let frame = 0,
    last = 0,
    position = r.time;
  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    play.textContent = "再生 ×4";
  }
  function seek(value) {
    position = Math.min(value, r.time);
    cursor.value = position;
    time.textContent = clock(Math.floor(position));
    boardView.seek(position);
    marks.forEach((node) => node.classList.toggle("kr-future", Number(node.dataset.second) > position));
    if (position >= r.time) stop();
  }
  function advance(now) {
    if (now - last >= 80) {
      seek(position + (now - last) / 250);
      last = now;
    }
    if (position < r.time) frame = requestAnimationFrame(advance);
  }
  play.onclick = () => {
    if (frame) return stop();
    if (position >= r.time) seek(0);
    last = performance.now();
    play.textContent = "一時停止";
    frame = requestAnimationFrame(advance);
  };
  cursor.oninput = () => {
    stop();
    seek(Number(cursor.value));
  };
  for (const mark of marks)
    mark.onclick = () => {
      stop();
      seek(Number(mark.dataset.second));
    };
  if (!r.time || !r.path.length) {
    play.disabled = cursor.disabled = true;
    for (const mark of marks) mark.disabled = true;
  }
  return {
    destroy() {
      stop();
      boardView.destroy();
    },
  };
}

function details(panel, r, def = false) {
  const won = def ? !r.win : r.win;
  const grade = r.win ? (r.time <= 70 || (r.a && r.b) ? "S" : "A") : r.core > 0 || r.a || r.b ? "B" : "C";
  const cause = r.cause && !r.win ? " ／ " + escapeText(r.cause) : "";
  const first = r.events.find((e) => e.length === 3 && e[1].endsWith(" 撃破"));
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
  <aside class="kr-call"><small>${def ? "次の配置" : "次の一手"}</small>${escapeText(advice(r, def, first))}</aside>
  <div class="kr-log"><section><small>戦闘経過</small>
   ${r.events.map(([s, label]) => `<button data-second="${s}"><time>${clock(s)}</time>${escapeText(label)}</button>`).join("")}
   <button data-second="${r.time}"><time>${clock(r.time)}</time>作戦終了</button></section>
   <section><small>防衛機　／　与ダメージ</small>
   ${r.units.map((u, i) => `<div class="kr-row"><span>${i + 1}　${escapeText(u.type)}</span><span class="${u.dead ? "lost" : ""}">${u.dead ? "撃破　" : ""}${Math.round(u.dealt)}</span></div>`).join("")}</section>
  </div>
 </section>
 <section class="kr-route"><div class="kr-map"></div><small>━　侵入経路　　 ${status}</small>
 <div class="kr-transport"><button class="kr-play">再生 ×4</button>
 <input aria-label="侵入経路の再生位置" class="kr-seek" type="range" min="0" max="${r.time}" value="${r.time}" step="0.5">
 <output>${clock(r.time)}</output></div></section>`;
  return playback(panel, r);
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
export function result(ui, record, { retry, next, home, scout }) {
  const root = shell(ui, "作戦結果", "RAID REPORT", [
    ["ホーム", home],
    ["次の相手", next],
    ...(scout ? [[record.test ? "配置を見直す" : "侵入口を変える", scout, "kr-scout"]] : []),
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
