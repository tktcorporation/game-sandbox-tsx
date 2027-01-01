import { placeName, industrial } from "./districts-geometry.js";
import { locations, options, nextPost } from "./junctions.js";
import { posts } from "./approach.js";
import { board } from "./board.js";
import { tuning } from "./sim.js";
import { groundRules } from "./raid.js";
import { inbox } from "./net.js";
import "./history.css";

const escapeText = (value) =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const clock = (seconds) =>
  [Math.floor(seconds / 60), seconds % 60].map((n) => String(n).padStart(2, "0")).join(":");
const route = (r) => groundRules(r) >= 9 ? placeName(r.specs) : r.rules >= 8 ? "夕凪町駅" : r.rules >= 4 ? "南街区" : ["中央街路", "西路地", "東駐車場"][r.entry];
const stoleKey = r => r.events.some(([,title]) => title === "鍵を奪取");
const front = (r) => r.rules >= 7
  ? stoleKey(r) ? "鍵を奪取" : r.a || r.b ? "中継で解錠" : "未解錠"
  : "南街区 " + r.front + "/" + posts.length;
const onBase = (r) => r.path.some(([, z]) => z <= 40);
const lossEvent = (r, event) => !!r.units[event[2]] && event[1].endsWith(" 撃破");
// Put the actual capture times beside the local 3D board. An uncaptured
// district has no timestamp, so it cannot become a playback shortcut.
function checkpoints(r) {
  if (!(r.rules >= 4) || r.rules >= 7) return "";
  const milestones = posts.map((_,front) => {
    const row = { rules:r.rules, front };
    for (const id of options(row)) {
      const name = locations(r)[id].name;
      const event = r.events.find(([,title])=>title===name+" 制圧");
      if (event) return [name,event[0]];
    }
    return [options(row).length > 1 ? "分岐" : nextPost(row), undefined];
  });
  const index = r.path.findIndex(([, z]) => z <= 40);
  milestones.push(["本拠地", index >= 0 ? Math.min(index / 2, r.time) : undefined]);
  return `<div class="kr-posts" aria-label="南街区の制圧と本拠地への到達">${milestones.map(([name, at]) =>
    at == null ? `<span>${name}<time>—</time></span>` :
    `<button data-second="${at}">${name}<time>${clock(Math.floor(at))}</time></button>`
  ).join("")}</div>`;
}
const outcome = (r, def) => (def ? (r.win ? "防衛失敗" : "防衛成功") : r.win ? "攻略成功" : "攻略失敗");

// The archive retains the latest 20 raids overall. Compare only victories
// against this exact deployment so layout changes cannot manufacture a record.
function comparison(r, records, live = false) {
  if (r.rules >= 4 || !records || r.test || r.practice || !/^(初級|標準|上級|特級)　/.test(r.name)) return null;
  const snapshot = JSON.stringify(r.specs);
  const matches = records.filter(
    (item) => !(item.rules >= 4) && !item.practice && !item.test && item.name === r.name && JSON.stringify(item.specs) === snapshot,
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
      label: Number.isFinite(time) ? clock(time) : attempts.length ? "未突破" : "未挑戦",
    };
  });
  const cleared = lanes.filter((lane) => lane.clear).length;
  const row = lanes
    .map(
      (lane) =>
        `<div class="${lane.entry === r.entry ? "kr-current" : ""}"><small>${route(lane)}</small><strong>${lane.label}</strong></div>`,
    )
    .join("");
  return {
    html: `<section class="kr-best" aria-label="同じ配置の記録">
      <div><small>自己ベスト</small><strong>${Number.isFinite(best) ? clock(best) : "—"}</strong></div>${row}
      <span><small>直近20戦中、この配置で${matches.length}戦　／　${cleared}経路突破</small><b>${split}</b></span>
    </section>`,
  };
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
  if (r.rules >= 4 && r.rules < 7 && r.front < posts.length)
    return `${front(r)}を制圧。次の目標は${nextPost(r)}です。`;
  if (r.cause === "コア波動" && !r.b) return "コア波動で作戦終了。中継Bを制圧すると波動が停止します。";
  if (r.cause === "時間切れ") return `${r.time}秒で時間切れ。コア制圧 ${Math.round(100 * r.core)}%。`;
  if (!r.b && r.units.some((u) => u.type === "Anchor" && u.dealt > 0))
    return damage + "中継Bを制圧すると、固定設備とコア波動を停止できます。";
  if (!r.a && !r.win && top) return damage + "中継Aで体力を回復し、回復キットを補給できます。";
  return damage + `${r.time}秒で作戦終了。コア制圧 ${Math.round(100 * r.core)}%。`;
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
    rules: groundRules(r),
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
  const caption = panel.querySelector(".kr-route small");
  const legend = caption.textContent;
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
    if (r.rules >= 4 && r.path.length) {
      const index = position >= r.time ? r.path.length - 1 : Math.min(Math.floor(position * 2), r.path.length - 1);
      const [x, z] = r.path[index];
      caption.textContent = z > 40 ? zone(x, z, r) + "　／　地図は本拠地のみ" : legend;
    }
    marks.forEach((node) => node.classList.toggle("kr-future", Number(node.dataset.second) > position));
    for (const node of panel.querySelectorAll(".kr-context button,.kr-posts button"))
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
  seek(session.time ?? r.time);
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
  panel.setAttribute("aria-label", "トロフィーとランク");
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
    ? unlocked + "に昇格"
    : pending
      ? nextLeague + "まであと " + (nextAt - total)
      : "最高ランク到達";
  if (unlocked) panel.classList.add("kr-unlocked");
  root.querySelector("header").append(panel);
}

function nextStep(record, nextName) {
  const { first, repeat } = record.journey;
  const result = first ? "この拠点を初めて突破。" : repeat ? "同じ拠点を再び突破。" : "コアを奪取。";
  if (record.verified) return result + "同じ拠点への再挑戦は練習になります。";
  return result + (nextName ? `次の候補は「${nextName}」。` : "個人強化で次の攻略に備えよう。");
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
  if (record.cpu && record.verified) return '<span class="kr-source verified">運営拠点・検証済み</span>';
  if (record.verified) return '<span class="kr-source verified">検証済み</span>';
  return defense ? '<span class="kr-source legacy">旧記録・未検証</span>' : "";
}
function details(panel, r, def = false, pace = null, suggestion = null, review = null, session = {}) {
  const header = panel.parentElement.querySelector("header");
  if (pace) header.insertAdjacentHTML("beforeend", pace.html);
  const won = def ? !r.win : r.win;
  const grade = r.win ? (r.time <= 70 || (r.a && r.b) ? "S" : "A") : r.core > 0 || r.a || r.b ? "B" : "C";
  const cause = r.cause && !r.win ? " ／ " + escapeText(r.cause) : "";
  const first = r.events.find((e) => lossEvent(r, e));
  const status = first ? "本拠地で初撃破　" + clock(first[0]) + "　" + escapeText(first[1]) : "本拠地での撃破なし";
  const progress = Math.round(100 * r.core);
  const metric = (label, value) => `<div><small>${label}</small><strong>${escapeText(value)}</strong></div>`;
  panel.innerHTML = `<section class="kr-data">
  <div class="kr-row"><div><small>${reportBadge(r, def)}${def ? "自拠点　" + escapeText(review.stamp) : escapeText(r.name) + '　<span class="kr-route-label">／　' + route(r) + "</span>"}${cause}</small>
   <h2 style="color:${won ? "var(--cyan)" : "var(--orange)"}">${outcome(r, def)}</h2></div>
   ${def ? "" : '<div class="kr-rank"><small>評価</small>' + grade + "</div>"}</div>
  <div class="kr-stats">${metric("攻略時間", clock(r.time))}${metric(def ? "機体損失" : "撃破", def ? r.units.filter(u => u.dead).length : r.kills)}${metric(def ? "相手命中率" : "命中率", r.accuracy + "%")}${def ? metric("生存", r.units.filter((u) => !u.dead).length) : metric("獲得 CR", "+" + r.reward)}</div>
  <div class="kr-row">${r.rules >= 4 ? "<b>" + escapeText(front(r)) + "</b>" : ""}<b>コア制圧　${progress}%</b><span>中継地点　<b class="${r.a ? "lit" : ""}">A</b>　<b class="${r.b ? "lit" : ""}">B</b></span></div>
  <div class="kr-bar"><i style="width:${progress}%"></i></div>
  ${review?.summary || ""}
  <aside class="kr-call"><small>${def ? "侵入の傾向" : "次の一手"}</small>${escapeText(suggestion ?? advice(r, def, first))}</aside>
  <div class="kr-log"><section><small>戦闘経過</small>
   ${r.events.map(([s, label, id]) => `<button data-second="${Number(s)}"><time>${clock(s)}</time>${escapeText(eventTitle(r, label, id, def))}</button>`).join("")}
   <button data-second="${Number(r.time)}"><time>${clock(r.time)}</time>作戦終了</button></section>
   <section><small>防衛機　／　与ダメージ</small>
   ${r.units.map((u, i) => (review ? review.unit(u, i) : `<div class="kr-row"><span>${i + 1}　${escapeText(u.type)}</span><span class="${u.dead ? "lost" : ""}">${u.dead ? "撃破　" : ""}${Math.round(u.dealt)}</span></div>`)).join("")}</section>
  </div>
 </section>
 <section class="kr-route">${checkpoints(r)}<div class="kr-map"></div><small>━　${def ? "推定経路（0.5秒間隔）　● 記録地点　／　当時の初期配置" : "侵入経路　　 " + status}</small>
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
export function result(
  ui,
  record,
  { retry, next, home, scout, records, workshop, nextName, session = {} },
) {
  const journey = !record.test && !record.practice && record.journey;
  const pace = comparison(record, records, !journey);
  const { test, practice, verified, win, cause } = record;
  const reached = record.core > 0 || record.events.some(([, label]) => label === "コア到達");
  const simulation = test && !practice;
  const hasNext = next && nextName;
  const actions = [["ホーム", home]];
  if (workshop && !simulation) actions.push(["個人強化", workshop, "kr-workshop"]);
  if (retry)
    actions.push([
      verified || practice ? "再挑戦・練習（報酬なし）" : "再挑戦",
      retry,
      hasNext || simulation ? "kr-retry" : "kr-retry primary",
    ]);
  if (hasNext) actions.push(["次の拠点へ", next, simulation ? "kr-next" : "kr-next primary"]);
  if (simulation && scout)
    actions.push([record.archive ? "記録に戻る" : "配置を見直す", scout, "kr-scout primary"]);
  const title = win ? "コア奪取" : cause === "撤退" ? "撤退" : cause === "時間切れ" ? "時間切れ" : "攻略失敗";
  const root = shell(
    ui,
    title,
    practice ? "練習・順位対象外" : test ? "模擬戦" : verified ? "結果確定" : "端末に記録",
    actions,
  );
  root.classList.add("kr-result", win ? "kr-win" : "kr-loss");
  if (journey) showJourney(root, journey);
  if (hasNext) {
    const button = root.querySelector(".kr-next");
    button.setAttribute("aria-label", "次の拠点へ");
    button.setAttribute("aria-description", nextName);
    const rival = document.createElement("small");
    rival.textContent = nextName;
    const label = document.createElement("span");
    label.textContent = "次の拠点へ";
    button.replaceChildren(label, rival);
  }
  const panel = root.querySelector("article");
  const nav = root.querySelector("nav");
  const review = document.createElement("button");
  review.className = "kr-review";
  nav.append(review);
  const firstHit = record.events.find(([, label]) => label.endsWith(" 被弾"));
  const reason = cause && !["時間切れ", "撤退", "機能停止"].includes(cause) ? cause + "　／　" : "";
  const insight = win
    ? "残り " + clock(Math.max(0, (record.limit ?? tuning.time) - record.time)) + (journey?.first ? "　初突破" : "")
    : record.rules >= 4 && record.rules < 7 && record.front < posts.length
      ? reason + front(record) + "　次は" + nextPost(record)
      : reason + (reached ? "コア制圧 " + Math.round(100 * record.core) + "%" : "経過 " + clock(record.time));
  const funds = test || practice ? "報酬なし" : (verified ? "サーバー" : "端末") + " CR　+" + record.reward;
  if (session.returning) root.classList.add("kr-restored");
  let map;
  function expand(open) {
    if (map) session.offset = panel.querySelector(".kr-data").scrollTop;
    session.expanded = open;
    root.classList.toggle("kr-expanded", open);
    review.setAttribute("aria-expanded", String(open));
    review.textContent = open ? "戦果に戻る" : "戦闘を振り返る";
    root.scrollTop = 0;
    if (!open) {
      map?.destroy();
      map = null;
      root.querySelector(".kr-best")?.remove();
      panel.innerHTML = `<div class="kr-data kr-brief">
      <small>${escapeText(record.name)}${!simulation && !hasNext ? "　／　別の候補なし" : ""}</small>
      <strong>${escapeText(insight)}</strong>
      ${record.bonus ? "<b>追加目標達成　+" + Number(record.bonus) + " CR（獲得額に含む）</b>" : ""}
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
      session,
    );
    panel.querySelector(".kr-data").scrollTop = session.offset || 0;
    if (firstHit) {
      const mark = panel.querySelector(`[data-second="${Number(firstHit[0])}"]`);
      const jump = document.createElement("button");
      jump.textContent = "初被弾　" + clock(firstHit[0]) + (record.path.length ? "　" + place(record, firstHit) : "");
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
  expand(!!session.expanded);
  if (session.returning) {
    root.scrollTop = session.scroll;
    root.querySelector(session.focus || ".kr-next")?.focus({ preventScroll: true });
  }
  window.addEventListener("keydown", escape, true);
  return () => {
    window.removeEventListener("keydown", escape, true);
    session.returning = true;
    session.scroll = root.scrollTop;
    if (map) session.offset = panel.querySelector(".kr-data").scrollTop;
    session.focus = [".kr-next", ".kr-workshop", ".kr-review"].find(
      (selector) => document.activeElement === root.querySelector(selector),
    );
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
  const extended = shown.filter(r => r.rules >= 4);
  const heist = extended.some(r => r.rules >= 7);
  if (extended.length) return `<section class="kr-inbox" aria-label="防衛受信箱">
    <div><small>${prefix}</small><strong>${shown.length}件</strong></div>
    <div><small>${heist ? "鍵を奪取" : "南街区制圧"}</small><strong>${heist ? extended.filter(stoleKey).length : extended.filter(r => r.front === posts.length).length}件</strong></div>
    <div><small>本拠地到達</small><strong>${shown.filter(onBase).length}件</strong></div>
    <div><small>コア奪取</small><strong>${shown.filter(r => r.win).length}件</strong></div>
  </section>`;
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
function zone(x, z, r) {
  // The tape contains no height. Do not infer platform vs underpass.
  if (r.rules >= 9 && !industrial(r.specs) && z > 40) return z > 97 ? "楼門" : z > 60 ? "山城・中庭" : "山城・回廊";
  if (r.rules >= 8 && z > 40) {
    if (z > 111) return "駅前広場";
    if (z > 85) return x < -10 ? "魚市場付近" : x > 10 ? "東階段付近" : "切符売場付近";
    if (z >= 75) return "夕凪町駅";
    return x > 10 ? "倉庫通り" : x < -10 ? "西参道" : "鳥居付近";
  }
  if (z > 40) {
    const nearest = locations(r).find(s => Math.hypot(s.x - x, s.z - z) <= 12);
    return "南街区" + (nearest ? "・" + nearest.name + "付近" : "");
  }
  if (Math.hypot(x, z + 30) <= 7) return "コア周辺";
  if (z < -22) return x < 0 ? "西広場" : "東広場";
  return x < -10 ? "西路地" : x > 10 ? "東駐車場" : "中央街路";
}
// Locations are sampled attacker positions, not guesses at a patrol's location.
function place(r, event) {
  if (!event || !r.path.length) return "";
  return zone(...r.path[Math.min(r.path.length - 1, Math.floor(event[0] * 2))], r);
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
  const first = r.events.find(([, label, id]) => r.units[id] && label === "接触");
  const loss = r.events.find((e) => lossEvent(r, e));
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
  const same = nearest.filter((item) => route(item) === route(r));
  const summary = r.rules >= 4
    ? [front(r) + (r.rules >= 7 ? "。" : "を制圧。") + (onBase(r) ? "本拠地へ到達。" : "本拠地への到達記録なし。")]
    : [`直近${nearest.length}件中、${route(r)}から${same.length}件。`];
  if (r.a || r.b) summary.push(`中継${[r.a ? "A" : "", r.b ? "B" : ""].filter(Boolean).join("・")}を奪取。`);
  if (inactive.length) {
    const lane = (i) => (r.specs[i].x < -10 ? "西" : r.specs[i].x > 10 ? "東" : "中央");
    const id = inactive[0],
      side = lane(id);
    const n = inactive.filter((i) => lane(i) === side).length;
    summary.push(`${side}の${n}機は未交戦。`);
    if (same.length >= 3 && r.win && onBase(r)) summary.push(`#${id + 1}を横断路に寄せて試そう。`);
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
  const arrival = r.rules >= 4 ? front(r) : ["南口", "西口", "東口"][r.entry] + "から侵入";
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
