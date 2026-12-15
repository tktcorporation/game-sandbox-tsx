import { board } from "./board.js";
import { tuning } from "./sim.js";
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

// The archive retains the latest 20 raids overall. Compare only victories
// against this exact deployment so layout changes cannot manufacture a record.
function comparison(r, records, live = false) {
  if (!records || r.test || r.practice || !/^(初級|標準|上級|特級)　/.test(r.name)) return null;
  const snapshot = JSON.stringify(r.specs);
  const matches = records.filter(
    (item) => !item.practice && !item.test && item.name === r.name && JSON.stringify(item.specs) === snapshot,
  );
  if (!matches.length) return null;
  const fastest = (list) => Math.min(...list.filter((item) => item.win).map((item) => item.time));
  const best = fastest(matches);
  const before = fastest(matches.filter((item) => item.id !== r.id));
  let split = "";
  if (live && r.win) {
    if (!Number.isFinite(before)) split = "初突破";
    else if (r.time < before) split = `自己新　${before - r.time}秒短縮`;
    else split = r.time === before ? "ベストタイ" : `ベストまで ${r.time - before}秒`;
  }
  const lanes = [0, 1, 2].map((entry) => {
    const attempts = matches.filter((item) => item.entry === entry);
    const time = fastest(attempts);
    return {
      entry,
      clear: Number.isFinite(time),
      fresh: !attempts.length,
      label: Number.isFinite(time) ? clock(time) : attempts.length ? "未突破" : "未挑戦",
    };
  });
  const cleared = lanes.filter((lane) => lane.clear).length;
  const other = lanes.filter((lane) => lane.entry !== r.entry);
  // Choose a fresh route first, favouring the relay that addresses the last obstacle.
  const anchor = r.units.some((u) => u.type === "Anchor" && u.dealt > 0);
  const preferred = !r.b && (anchor || r.cause === "コア波動") ? 2 : !r.a && !r.win ? 1 : 0;
  const candidate =
    other.find((lane) => lane.fresh && lane.entry === preferred) ||
    other.find((lane) => lane.fresh) ||
    other.find((lane) => !lane.clear);
  const row = lanes
    .map(
      (lane) =>
        `<div class="${lane.entry === r.entry ? "kr-current" : ""}"><small>${route(lane)}</small><strong>${lane.label}</strong></div>`,
    )
    .join("");
  return {
    candidate,
    html: `<section class="kr-best" aria-label="同じAI拠点の記録">
      <div><small>自己ベスト</small><strong>${Number.isFinite(best) ? clock(best) : "—"}</strong></div>${row}
      <span><small>直近20戦中、この配置で${matches.length}戦　／　${cleared}経路突破</small><b>${split}</b></span>
    </section>`,
  };
}

function hint(r, def, first, pace) {
  if (!r.win || !pace?.candidate?.fresh) return advice(r, def, first);
  const goal = [
    "中央街路からコアに直行して、最短記録を狙おう。",
    "西路地のAで補給してから、広場へ回り込もう。",
    "東駐車場からBに降りて、コア波動を止めよう。",
  ];
  const lead = r.units.reduce((best, u) => (u.dealt > (best?.dealt || 0) ? u : best), null);
  const recap = lead ? `${lead.type}から${Math.round(lead.dealt)}ダメージ。` : "";
  return recap + "次は未挑戦の" + goal[pace.candidate.entry];
}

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

function playback(panel, r, session = {}) {
  const roster = [...panel.querySelectorAll(".kr-unit")];
  const unused = panel.querySelector(".kr-unused");
  const idle = roster.filter((btn) => btn.classList.contains("idle"));
  function highlight(index) {
    session.selected = index;
    for (const btn of roster) btn.setAttribute("aria-pressed", String(Number(btn.dataset.unit) === index));
    const title = panel.querySelector(".kr-selected");
    if (title)
      title.textContent = r.units[index] ? "#" + (index + 1) + "　" + r.units[index].type : "機体を選択";
  }
  const boardView = board(panel.querySelector(".kr-map"), r.specs, {
    path: r.path,
    entry: r.entry,
    events: r.events,
    time: r.time,
    cameraState: session.cameraState,
    onSelect: roster.length ? highlight : undefined,
  });
  function pick(i) {
    stop();
    const loss = r.events.find(([, label, n]) => n === i && label.endsWith(" 撃破"));
    if (loss && position >= loss[0]) seek(Math.max(0, loss[0] - 0.5));
    boardView.select(i, { focus: true });
    highlight(i);
    if (matchMedia("(max-width:740px)").matches)
      panel.querySelector(".kr-map").scrollIntoView({ block: "nearest" });
  }
  for (const btn of roster) btn.onclick = () => pick(Number(btn.dataset.unit));
  if (unused)
    unused.onclick = () => {
      const index = idle.indexOf(roster[session.selected]);
      pick(Number(idle[(index + 1) % idle.length].dataset.unit));
    };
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
    session.time = position = Math.min(value, r.time);
    cursor.value = position;
    time.textContent = clock(Math.floor(position));
    cursor.setAttribute("aria-valuetext", time.textContent + (Number(cursor.value) % 1 ? ".5" : ""));
    boardView.seek(position);
    marks.forEach((node) => node.classList.toggle("kr-future", Number(node.dataset.second) > position));
    for (const node of panel.querySelectorAll(".kr-context button"))
      node.setAttribute("aria-current", String(Number(node.dataset.second) === position));
    if (
      roster.length &&
      session.selected >= 0 &&
      r.events.some(([t, label, id]) => t <= position && id === session.selected && label.endsWith(" 撃破"))
    )
      highlight(-1);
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
      if (matchMedia("(max-width: 860px)").matches)
        panel.querySelector(".kr-map").scrollIntoView({ block: "center" });
    };
  if (Number.isFinite(session.time) || roster.length) seek(session.time ?? r.time);
  if (roster.length && r.units[session.selected]) {
    boardView.select(session.selected);
    highlight(session.selected);
  }
  if (!r.time || !r.path.length) {
    play.disabled = cursor.disabled = true;
    for (const mark of marks) mark.disabled = true;
  }
  return {
    capture() {
      session.cameraState = boardView.getCameraState?.();
      session.time = position;
    },
    destroy() {
      stop();
      this.capture();
      boardView.destroy();
    },
  };
}

// Render the settlement snapshot, never today's balance or the rival's profile.
function showJourney(root, journey) {
  const panel = document.createElement("section");
  panel.className = "kr-journey";
  panel.setAttribute("aria-label", "トロフィーとリーグ");
  panel.innerHTML = `<svg viewBox="0 0 40 44" aria-hidden="true">
    <path fill="none" stroke="currentColor" stroke-width="3" d="M11 7H3v4q0 10 13 11M29 7h8v4q0 10-13 11"/>
    <path fill="currentColor" d="M8 3h24l-1 10q-1 11-9 14v6l6 3H12l6-3v-6Q10 24 9 13ZM10 38h20v3H10Z"/>
    <path fill="#855a21" d="m20 7 5 7-5 7-5-7Z"/>
  </svg>
  <div><small>トロフィー</small><strong></strong></div>
  <div class="kr-league"><div><b></b><span></span></div><div class="kr-track"><i></i></div><small></small></div>`;
  const { gain, total, league, unlocked, nextLeague, nextAt } = journey;
  const pending = nextLeague && Number.isFinite(nextAt) && nextAt > total;
  panel.querySelector("strong").textContent = gain >= 0 ? "+" + gain : gain;
  panel.querySelector("b").textContent = league;
  panel.querySelector("span").textContent = "合計 " + total;
  panel.querySelector("i").style.width = pending ? Math.max(0, (100 * total) / nextAt) + "%" : "100%";
  panel.querySelector(".kr-league small").textContent = unlocked
    ? unlocked + "リーグ解放"
    : pending
      ? nextLeague + "まであと " + (nextAt - total)
      : "最高リーグ到達";
  if (unlocked) panel.classList.add("kr-unlocked");
  root.querySelector("header").append(panel);
}

function nextStep(record, nextName) {
  if (record.verified) return "次の相手から別の拠点を探そう。同じ拠点への再挑戦は練習になります。";
  const { first, repeat } = record.journey;
  const result = first ? "この拠点を初めて突破。" : repeat ? "同じ拠点を再び突破。" : "コアを奪取。";
  return (
    result +
    (nextName
      ? `次は「${nextName}」で防衛の薄い侵入口を探そう。`
      : "個人強化でCRを使って、次の攻略に備えよう。")
  );
}

function eventTitle(record, label, index, defense) {
  const actor = record.units[index];
  if (!actor) return label;
  const name = "#" + (index + 1) + " " + actor.type;
  if (label === "接触") return name + " 接触";
  if (!defense) return label;
  if (label.endsWith(" 撃破")) return name + " 損失";
  if (label.endsWith(" 被弾")) return name + " 命中";
  return label;
}

function reportBadge(record, defense) {
  if (record.practice) return '<span class="kr-source training">練習・順位対象外</span>';
  if (record.verified) return '<span class="kr-source verified">検証済み</span>';
  return defense ? '<span class="kr-source legacy">旧記録・未検証</span>' : "";
}
function details(panel, r, def = false, pace = null, suggestion = null, review = null, session = {}) {
  const header = panel.parentElement.querySelector("header");
  if (pace) header.insertAdjacentHTML("beforeend", pace.html);
  const won = def ? !r.win : r.win;
  const grade = r.win ? (r.time <= 70 || (r.a && r.b) ? "S" : "A") : r.core > 0 || r.a || r.b ? "B" : "C";
  const cause = r.cause && !r.win ? " ／ " + escapeText(r.cause) : "";
  const first = r.events.find((e) => e.length === 3 && e[1].endsWith(" 撃破"));
  const status = first ? "最初の撃破　" + clock(first[0]) + "　" + escapeText(first[1]) : "撃破なし";
  const progress = Math.round(100 * r.core);
  const metric = (label, value) => `<div><small>${label}</small><strong>${escapeText(value)}</strong></div>`;
  panel.innerHTML = `<section class="kr-data">
  <div class="kr-row"><div><small>${reportBadge(r, def)}${def ? "自拠点　" + escapeText(review.stamp) : escapeText(r.name) + '　<span class="kr-route-label">／　' + route(r) + "</span>"}${cause}</small>
   <h2 style="color:${won ? "var(--cyan)" : "var(--orange)"}">${outcome(r, def)}</h2></div>
   ${def ? "" : '<div class="kr-rank"><small>評価</small>' + grade + "</div>"}</div>
  <div class="kr-stats">${metric("攻略時間", clock(r.time))}${metric(def ? "機体損失" : "撃破", r.kills)}${metric(def ? "相手命中率" : "命中率", r.accuracy + "%")}${def ? metric("生存", r.units.filter((u) => !u.dead).length) : metric("獲得 CR", "+" + r.reward)}</div>
  <div class="kr-row"><b>コア制圧　${progress}%</b><span>中継地点　<b class="${r.a ? "lit" : ""}">A</b>　<b class="${r.b ? "lit" : ""}">B</b></span></div>
  <div class="kr-bar"><i style="width:${progress}%"></i></div>
  ${review?.summary || ""}
  <aside class="kr-call"><small>${def ? "侵入の傾向" : "次の一手"}</small>${escapeText(suggestion ?? hint(r, def, first, pace))}</aside>
  <div class="kr-log"><section><small>戦闘経過</small>
   ${r.events.map(([s, label, id]) => `<button data-second="${Number(s)}"><time>${clock(s)}</time>${escapeText(eventTitle(r, label, id, def))}</button>`).join("")}
   <button data-second="${Number(r.time)}"><time>${clock(r.time)}</time>作戦終了</button></section>
   <section><small>防衛機　／　与ダメージ</small>
   ${r.units.map((u, i) => (review ? review.unit(u, i) : `<div class="kr-row"><span>${i + 1}　${escapeText(u.type)}</span><span class="${u.dead ? "lost" : ""}">${u.dead ? "撃破　" : ""}${Math.round(u.dealt)}</span></div>`)).join("")}</section>
  </div>
 </section>
 <section class="kr-route"><div class="kr-map"></div><small>━　${def ? "推定経路（0.5秒間隔）　● 記録地点　／　当時の初期配置" : "侵入経路　　 " + status}</small>
 ${review?.context || ""}
 <div class="kr-transport"><button class="kr-play">再生 ×4</button>
 <input aria-label="侵入経路の再生位置" class="kr-seek" type="range" min="0" max="${Number(r.time)}" value="${Number(r.time)}" step="0.5">
 <output>${clock(r.time)}</output></div></section>`;
  if (def) {
    const data = panel.querySelector(".kr-data");
    const log = data.querySelector(".kr-log");
    const units = log.lastElementChild;
    units.className = "kr-roster";
    data.insertBefore(data.querySelector(".kr-call"), data.querySelector(".kr-stats"));
    data.insertBefore(units, data.querySelector(".kr-stats"));
    data.insertBefore(data.querySelector(".kr-focus"), data.querySelector(".kr-call"));
    data.insertBefore(data.querySelector(".kr-selected"), units);
    const extra = document.createElement("details");
    extra.innerHTML = "<summary>戦闘経過と詳細</summary>";
    data.append(extra);
    const stats = data.querySelector(".kr-stats");
    extra.append(stats, stats.nextElementSibling, data.querySelector(".kr-bar"), log);
    extra.open = !!session.expanded;
    extra.ontoggle = () => (session.expanded = extra.open);
  }
  return playback(panel, r, session);
}
function shell(ui, title, label, buttons) {
  ui.innerHTML = `<div class="kr"><header><div><small>${label}</small><h1>${title}</h1></div></header><nav></nav><article></article><footer></footer></div>`;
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
export function result(ui, record, { retry, next, home, scout, records, workshop, nextName }) {
  const journey = !record.test && !record.practice && record.journey;
  const pace = comparison(record, records, !journey);
  const changeEntry = () => (pace?.candidate ? scout(pace.candidate.entry) : scout());
  const { test, practice, verified, win, cause } = record;
  const reached = record.core > 0 || record.events.some(([, label]) => label === "コア到達");
  const primary =
    win && next && !test
      ? "next"
      : scout && !win && !reached && !test && cause !== "撤退"
        ? "scout"
        : "retry";
  const actions = [["ホーム", home]];
  if (workshop && journey) actions.push(["個人強化", workshop, "kr-workshop"]);
  const action = (key, name, cb) =>
    cb && actions.push([name, cb, "kr-" + key + (key === primary ? " primary" : "")]);
  if (primary !== "next") action("next", "次の相手", next);
  if (scout)
    action(
      "scout",
      practice ? "偵察へ戻る" : record.archive ? "記録に戻る" : test ? "配置を見直す" : "侵入口を変える",
      changeEntry,
    );
  action("retry", verified || practice ? "再挑戦・練習（報酬なし）" : "同じ入口で再挑戦", retry);
  if (primary === "next") action("next", "次の相手", next);
  const title = win ? "コア奪取" : cause === "撤退" ? "撤退" : cause === "時間切れ" ? "時間切れ" : "攻略失敗";
  const root = shell(
    ui,
    title,
    practice ? "練習結果" : test ? "模擬戦" : verified ? "対人戦　結果確定" : "AI 戦　／　作戦結果",
    actions,
  );
  root.classList.add("kr-result", win ? "kr-win" : "kr-loss");
  if (journey) {
    showJourney(root, journey);
    if (nextName && next) {
      const button = root.querySelector(".kr-next");
      button.setAttribute("aria-label", "次の相手");
      button.setAttribute("aria-description", nextName);
      const rival = document.createElement("small");
      rival.textContent = nextName;
      const label = document.createElement("span");
      label.textContent = "次の相手";
      button.replaceChildren(label, rival);
    }
  }
  const panel = root.querySelector("article");
  const nav = root.querySelector("nav");
  const review = document.createElement("button");
  review.className = "kr-review";
  nav.append(review);
  const firstHit = record.events.find(([, label]) => label.endsWith(" 被弾"));
  const reason = cause && !["時間切れ", "撤退", "機能停止"].includes(cause) ? cause + "　／　" : "";
  const insight = win
    ? "残り " + clock(Math.max(0, tuning.time - record.time)) + (journey?.first ? "　初突破" : "")
    : reason + (reached ? "コア制圧 " + Math.round(100 * record.core) + "%" : "経過 " + clock(record.time));
  const funds = test || practice ? "報酬なし" : (verified ? "対人" : "端末") + " CR　+" + record.reward;
  const reportState = {};
  let map;
  function expand(open) {
    root.classList.toggle("kr-expanded", open);
    review.setAttribute("aria-expanded", String(open));
    review.textContent = open ? "戦果に戻る" : "戦闘を振り返る";
    root.scrollTop = 0;
    if (!open) {
      map?.destroy();
      map = null;
      root.querySelector(".kr-best")?.remove();
      panel.innerHTML = `<div class="kr-data kr-brief">
      <small>${reportBadge(record, false)}${escapeText(record.name)}　／　${route(record)}</small>
      <strong>${escapeText(insight)}</strong>
      ${verified && !test && !practice ? "" : `<b>${escapeText(funds)}</b>`}
      </div>`;
      return;
    }
    map = details(
      panel,
      record,
      false,
      journey ? null : pace,
      journey && win ? nextStep(record, nextName) : null,
      null,
      reportState,
    );
    if (!win && firstHit) {
      const mark = panel.querySelector(`[data-second="${Number(firstHit[0])}"]`);
      const jump = document.createElement("button");
      jump.textContent = "初被弾　" + clock(firstHit[0]) + "　" + place(record, firstHit);
      jump.onclick = () => mark?.click();
      panel.querySelector(".kr-route").prepend(jump);
    }
  }
  review.onclick = () => expand(!map);
  function escape(event) {
    if (!map || event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    expand(false);
    review.focus();
  }
  expand(false);
  window.addEventListener("keydown", escape, true);
  return () => {
    window.removeEventListener("keydown", escape, true);
    map?.destroy();
  };
}
// D1 returns the latest 20 reports, newest first. IDs also disambiguate
// separate results with the same server timestamp. Legacy rows may lack one.
const readKey = "keep.dusk.read";
const archiveSelection = new WeakMap();
function seen() {
  try {
    const ids = JSON.parse(localStorage.getItem(readKey));
    if (Array.isArray(ids)) return new Set(ids);
  } catch {}
  return new Set();
}
export function unread(rows) {
  const ids = seen();
  return rows.filter((row) => row.id && !ids.has(row.id)).length;
}
function receipt(rows, seenIds) {
  const fresh = rows.filter((r) => r.id && !seenIds.has(r.id));
  const shown = fresh.length ? fresh : rows;
  const prefix = fresh.length ? "新しい攻撃" : "直近の攻撃";
  const total = (entry) => shown.filter((row) => row.entry === entry).length;
  return `<section class="kr-inbox" aria-label="防衛受信箱">
   <div><small>${prefix}</small><strong>${shown.length}件</strong></div>
   <div><small>中央</small><strong>${total(0)}件</strong></div>
   <div><small>西</small><strong>${total(1)}件</strong></div>
   <div><small>東</small><strong>${total(2)}件</strong></div>
   <div><small>コア奪取</small><strong>${shown.filter((r) => r.win).length}件</strong></div>
  </section>`;
}
function receivedAt(value) {
  if (!Number.isFinite(value) || !Number.isFinite(new Date(value).getTime())) return "";
  return new Date(value).toLocaleString("ja-JP", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
function zone(x, z) {
  if (Math.hypot(x, z + 30) <= 7) return "コア周辺";
  if (z < -22) return x < 0 ? "西広場" : "東広場";
  return x < -10 ? "西路地" : x > 10 ? "東駐車場" : "中央街路";
}
// Locations are sampled attacker positions, not guesses at a patrol's location.
function place(r, event) {
  if (!event || !r.path.length) return "";
  return zone(...r.path[Math.min(r.path.length - 1, Math.floor(event[0] * 2))]);
}
// Older reports may have sightings without timing counters. Never turn
// missing telemetry into a fabricated zero or infer a sighting from damage.
function unitActivity(u) {
  const duration = (n) => (n > 0 && n < 0.1 ? "0.1秒未満" : Math.round(n * 10) / 10 + "秒");
  const durations = [];
  if (Number.isFinite(u.shared)) durations.push(["共有", u.shared + "回"]);
  if (Number.isFinite(u.chased)) durations.push(["追跡", duration(u.chased)]);
  if (Number.isFinite(u.blocked)) durations.push(["制圧妨害", duration(u.blocked)]);
  if (!durations.length) return "";
  return (
    '<small class="kr-activity">' +
    durations.map(([key, value]) => `<span>${key} <em>${value}</em></span>`).join("") +
    "</small>"
  );
}
function defenseReview(r, rows, currentVersion) {
  const first = r.events.find(([, label]) => label === "接触");
  const loss = r.events.find(([, label]) => label.endsWith(" 撃破"));
  const contacts = new Map();
  for (const event of r.events) {
    if (event[1] === "接触" && !contacts.has(event[2])) contacts.set(event[2], event);
  }
  // Older records do not distinguish a quiet raid from missing sight data.
  const inactive = r.units.flatMap((u, i) => {
    const observed = first || (r.verified && u.spotted === false);
    const engaged = contacts.has(i) || u.spotted || u.shared || u.chased || u.blocked || u.dealt || u.dead;
    return observed && !engaged ? [i] : [];
  });
  const nearest = rows.slice(0, 5);
  const same = nearest.filter((item) => item.entry === r.entry);
  const summary = [`直近${nearest.length}件中、${route(r)}から${same.length}件。`];
  if (r.a || r.b) summary.push(`中継${[r.a ? "A" : "", r.b ? "B" : ""].filter(Boolean).join("・")}を奪取。`);
  if (inactive.length) {
    const lane = (i) => (r.specs[i].x < -10 ? "西" : r.specs[i].x > 10 ? "東" : "中央");
    const id = inactive[0],
      side = lane(id);
    const n = inactive.filter((i) => lane(i) === side).length;
    summary.push(`${side}の${n}機は未交戦。`);
    if (same.length >= 3 && r.win) summary.push(`#${id + 1}を横断路に寄せて試そう。`);
  } else if (same.length >= 3 && r.win && loss) {
    summary.push(`#${loss[2] + 1}の周辺にもう1機の視野を重ねて試そう。`);
  }
  const version = !r.version ? "版不明" : r.version === currentVersion ? "現行版" : "過去の配置";
  const timestamp = receivedAt(r.received);
  const marker = (event, title) => {
    if (!event) return "";
    const where = place(r, event);
    const number = Number.isInteger(event[2]) ? " #" + (event[2] + 1) : "";
    return `<button data-second="${Number(event[0])}" title="${where}${number}"><time>${clock(event[0])}</time>${title}</button>`;
  };
  const keyframes = r.events.filter((e) => e === first || e === loss || /^(A|B) 制圧$|^コア到達$/.test(e[1]));
  const jumps = keyframes.map((e) => marker(e, e === first ? "初視認" : e === loss ? "初損失" : e[1]));
  const arrival = ["南口", "西口", "東口"][r.entry] + "から侵入";
  return {
    stamp: [version, timestamp && timestamp + " 受信"].filter(Boolean).join("　"),
    text: summary.join(""),
    summary: `<div class="kr-focus"><b>${arrival}</b>${inactive.length ? '<button class="kr-unused">未交戦 ' + inactive.length + "機</button>" : ""}</div>
      <div class="kr-selected" aria-live="polite">機体を選択</div>`,
    context: `<div class="kr-context" aria-label="記録地点">${marker([0], "侵入")}${jumps.join("")}${marker([r.time], "終了")}</div>`,
    unit(u, i) {
      const event = contacts.get(i);
      const state = event
        ? clock(event[0]) + (u.spotted ? " 視認" : " 接触")
        : inactive.includes(i)
          ? "未交戦"
          : u.spotted === true
            ? "視認あり"
            : u.spotted === false
              ? "視認なし"
              : "接触記録なし";
      return `<button aria-pressed="false" class="kr-unit${inactive.includes(i) ? " idle" : ""}" data-unit="${i}"><span class="kr-row"><span>#${i + 1}　${escapeText(u.type)}</span>
        <b class="${u.dead ? "lost" : ""}">${Math.round(u.dealt)}</b></span>
        <small>${state}　${u.dead ? "撃破された" : "生存"}</small>${r.verified ? unitActivity(u) : ""}</button>`;
    },
  };
}
export function history(ui, db, { home, edit, practice, defense = false, session, rows, arrival = false }) {
  let selected;
  const root = shell(ui, "攻防の記録", "ARCHIVE", [
    ["ホーム", home],
    ...(practice ? [["当時の配置で試す", () => practice(selected), "kr-practice"]] : []),
    [
      "防衛を編集",
      () => {
        if (!selected) return edit();
        map?.capture();
        edit(selected.entry, selected, state[1].selected ?? -1);
      },
      "kr-edit primary",
    ],
  ]);
  const bar = root.querySelector("nav"),
    panel = root.querySelector("article");
  bar.innerHTML = '<button>攻略</button><button>防衛</button><select aria-label="戦闘を選択"></select>';
  const [attack, defend, select] = bar.children;
  const tryButton = root.querySelector(".kr-practice"),
    editButton = root.querySelector(".kr-edit");
  const state = archiveSelection.get(db) || [{}, {}];
  if (session) state[1] = session;
  archiveSelection.set(db, state);
  const seenIds = seen();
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
    selected = def && r;
    root.classList.toggle("kr-defense", !!selected);
    if (tryButton) tryButton.hidden = !selected;
    editButton.textContent = selected ? "現行版を編集" : "防衛を編集";
    root.querySelector(".kr-best")?.remove();
    if (!r) {
      panel.textContent = def ? notice : "攻略すると、ここで侵入経路や戦闘の経過を確認できます。";
      return;
    }
    const last = state[+def];
    const id = r.id ?? "legacy-" + select.selectedIndex;
    if (last.id !== id) {
      last.id = id;
      last.offset = last.scroll = 0;
      last.selected = -1;
      last.time = last.cameraState = undefined;
      last.expanded = false;
    }
    const review = def ? defenseReview(r, received, db.version) : null;
    map = details(panel, r, def, def ? null : comparison(r, db.records), review?.text, review, last);
    const list = panel.querySelector(".kr-data");
    list.scrollTop = last.offset || 0;
    root.scrollTop = last.scroll || 0;
    list.onscroll = () => (last.offset = list.scrollTop);
  }
  root.onscroll = () => {
    if (map) state[+def].scroll = root.scrollTop;
  };
  function tab(value) {
    def = value;
    attack.classList.toggle("primary", !def);
    defend.classList.toggle("primary", def);
    attack.setAttribute("aria-pressed", String(!def));
    defend.setAttribute("aria-pressed", String(def));
    root.querySelector(".kr-inbox")?.remove();
    if (def && received.length) {
      if (session) session.rows = received;
      root.querySelector("header").insertAdjacentHTML("beforeend", receipt(received, seenIds));
      try {
        localStorage.setItem(readKey, JSON.stringify(received.map((row) => row.id)));
      } catch {}
    }
    const records = def ? received : db.records;
    select.hidden = !records.length;
    select.replaceChildren(
      ...records.map(
        (r, i) =>
          new Option(
            `${i ? "#" + (i + 1) : "最新"}　${def ? (r.verified ? "検証済み " : "旧記録 ") : r.practice ? "練習 " : ""}${outcome(r, def)}　${route(r)}　${clock(r.time)}`,
            String(i),
          ),
      ),
    );
    const fresh = def && arrival ? records.findIndex((r) => r.id && !seenIds.has(r.id)) : -1;
    if (def && records.length) arrival = false;
    const previous =
      fresh >= 0 ? fresh : records.findIndex((r, i) => (r.id ?? "legacy-" + i) === state[+def].id);
    if (previous >= 0) select.selectedIndex = previous;
    draw();
  }
  select.onchange = draw;
  attack.onclick = () => tab(false);
  defend.onclick = () => tab(true);
  // Keep the original inbox snapshot across editor and training returns.
  // A fresh visit from home creates a fresh session.
  rows ??= session?.rows;
  if (Array.isArray(rows)) {
    received = rows;
    notice = "防衛記録はまだありません。";
  }
  tab(defense);
  if (!Array.isArray(rows))
    inbox()
      .then((rows) => {
        if (!Array.isArray(rows)) throw Error("Invalid inbox");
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
