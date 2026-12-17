import { badge } from "./tactical.js";
import { board } from "./board.js";
import { picks } from "./match.js";
import { beaten, prize, trophy } from "./league.js";
import "./campaign.css";
import "./sortie.css";

const id = (t) => t.id || t.key;
const number = (i) => String(i + 1).padStart(2, "0");
const rating = (n, count) => (count < 5 ? "計測中 " + count + "/5" : n);

function notice(db, targets, list, seen, offline, former) {
  const players = targets.filter((t) => t.id && t.public !== false && t.published !== false && !t.private);
  const messages = [];
  if (offline) messages.push("通信できません。端末に記録します");
  else if (former && !players.some((t) => t.id === former) && !db.recent?.includes(former))
    messages.push("前の公開拠点は現在選べません");
  else if (!players.length) messages.push("公開拠点なし");
  else if (players.every((t) => db.recent?.includes(t.id))) messages.push("直近の対戦相手を除いています");
  if (list.length < 3) messages.push("現在の候補は" + list.length + "件です");
  else if (!messages.length && list.every((row) => !row.target.id)) messages.push("条件に合う公開拠点なし");
  if (list.length && list.every(({ target }) => beaten(db, target))) messages.push("全候補を突破済み");
  else if (list.length && list.every(({ target }) => seen.includes(id(target))))
    messages.push("候補が一巡しました");
  return messages.join("　");
}

function reward(db, t, profile) {
  if (t.practice) return "練習・報酬なし";
  const won = beaten(db, t);
  const bonus = t.id && t.rating - profile?.attack >= 101;
  return (
    (won ? (t.id ? "突破済み" : "再戦 CR 35%") : "初突破 " + trophy + "+" + prize(t)) +
    (bonus ? "<span>勝利 +25 CR</span>" : "")
  );
}

export function rivals(
  ui,
  db,
  targets,
  profile,
  {
    home,
    leave = home,
    choose,
    start: deploy = choose,
    preview,
    train,
    ladder,
    refresh,
    session = {},
    offline = false,
    loading = false,
  },
  seen = [],
) {
  const flat = new URLSearchParams(location.search).get("layout") === "A";
  const player = { ...db, attack: profile?.attack, battles: profile?.battles };
  const list = picks(player, targets, seen);
  const preferred = seen.length ? null : session.preferred;
  // A base opened directly from the league can lie outside the recommended three.
  if (preferred && !list.some((r) => id(r.target) === id(preferred))) {
    const [district] = picks(
      player,
      [preferred],
    );
    if (district) list.splice(2, 1, district);
  }
  const ids = list.map(({ target }) => id(target));
  const duplicates = list.map((r) => r.hint);
  for (const row of list) {
    if (duplicates.filter((h) => h === row.hint).length > 1) {
      const count = [0, 0, 0];
      for (const u of row.target.specs) count[u.x < -11 ? 0 : u.x > 11 ? 2 : 1]++;
      row.hint = "西 " + count[0] + "・中央 " + count[1] + "・東 " + count[2];
    }
  }
  let status = loading ? "公開拠点を確認中…" : notice(db, targets, list, seen, offline, session.player);
  let index = ids.indexOf(session.candidate);
  if (index < 0 && preferred) index = ids.indexOf(id(preferred));
  if (index < 0 && !session.candidate)
    index = list.findIndex((r) => r.target.id && !r.target.practice && id(r.target) !== session.exclude);
  if (index < 0 && session.exclude) index = ids.findIndex((key) => key !== session.exclude);
  if (index < 0) index = Math.min(session.slot || 0, list.length - 1);
  let pin = ids.indexOf(session.pinned),
    other = ids.indexOf(session.other);
  if (list.length < 2) pin = -1;
  if (pin < 0) other = -1;
  const current = () => list[index]?.target;
  if (session.candidate !== ids[index] || session.version !== current()?.version) {
    if (session.candidate === ids[index] && current()?.id)
      status = "配置が更新されました。再偵察してください";
    session.selected = -1;
  }
  const specs = [...(current()?.specs || [])];

  ui.innerHTML = `<section class="match sortie ${flat ? "plan" : "model"}" aria-label="攻略候補">
    <header>
      <button data-back>‹　戻る</button>
      <div aria-live="polite" aria-atomic="true"><b data-name></b><span data-detail></span></div>
      ${list.length && train ? "<button data-school><b></b><span></span> ›</button>" : ""}
    </header>
    <div class="match-map" aria-label="夕凪町の防衛配置"></div>
    <nav class="match-units" aria-label="防衛機を選択"></nav>
    <aside>
      <div class="match-title"><h1>攻略候補</h1><button data-refresh aria-label="候補を更新">候補を更新</button></div>
      <div class="match-strip">${list
        .map(
          ({ target: t, label, hint }, i) => `
        <div class="match-row">
          <button data-select="${i}" ${t.id ? "data-raid-player" : ""}>
            <span class="match-no">${number(i)}</span>
            <span class="match-caption"><strong></strong><span class="match-hint">${hint}</span></span>
            <span class="match-prize"><b>${label}</b><span>${reward(db, t, profile)}</span></span>
          </button>
        </div>`,
        )
        .join("")}</div>
      ${list.length > 1 ? '<div class="match-tools"><button data-pin></button><button data-compare></button></div>' : ""}
      <footer>
        <div class="match-meta"><p class="match-status">${status}</p><p data-source></p></div>
        <div class="sortie-launch">
          ${list.length ? (preview ? "<button data-preview>現地を見る</button>" : "") + "<button data-scout>出撃</button>" : "<p>候補を更新してください</p>"}
        </div>
      </footer>
      <details><summary>拠点情報</summary>
        <p data-origin></p>
        ${profile ? `<p>公開 ${trophy} ${profile.trophies}　攻略 ${rating(profile.attack, profile.battles)}　防衛 ${rating(profile.defense, profile.defenses)}<br>公開拠点の24時間以内の再戦は練習です。端末と公開の残高は別です。</p>` : ""}
        ${ladder ? "<button data-league>リーグを見る</button>" : ""}
      </details>
    </aside>
  </section>`;
  const root = ui.firstElementChild,
    $ = (selector) => root.querySelector(selector);
  const rows = [...root.querySelectorAll(".match-row")];
  rows.forEach((row, i) => {
    const name = list[i].target.name;
    row.querySelector("strong").textContent = name;
    row.querySelector("strong").title = name;
  });
  const host = $(".match-map");
  const view = board(host, specs, {
    session,
    compare: true,
    cameraState: flat
      ? { position: [0, 130, 2], target: [0, 0, 0], zoom: 1 }
      : (session.camera ?? { position: [0, 108, 76], target: [0, 0, 0], zoom: 1.03 }),
    reducedMotion: !!db.settings?.reduced,
    change: detail,
  });
  const guard = new AbortController();
  if (flat) {
    const prevent = (e) => e.stopImmediatePropagation();
    for (const event of ["wheel", "pointerdown"])
      host.querySelector("canvas").addEventListener(event, prevent, { capture: true, signal: guard.signal });
  }
  const units = $(".match-units");
  function roster() {
    units.innerHTML = specs
      .map(
        ({ type, level }, i) =>
          `<button data-rival-unit="${i}" aria-label="${number(i)} ${type} レベル ${level}">${badge(type)}<span>${type[0]}${number(i)}</span></button>`,
      )
      .join("");
  }
  roster();
  function detail() {
    [...units.children].forEach((el, i) => el.setAttribute("aria-pressed", String(view.selected === i)));
    const unit = specs[view.selected];
    $("[data-detail]").textContent = unit
      ? unit.type + "　Lv." + unit.level + "　巡回 " + unit.patrol + "m"
      : list[index]?.hint || "候補なし";
  }
  function display() {
    const target = current();
    if (!target) return;
    if (pin >= 0 && index !== pin) other = index;
    Object.assign(session, {
      candidate: ids[index],
      player: target.id,
      version: target.version,
      slot: index,
      pinned: ids[pin],
      other: ids[other],
    });
    root.dataset.target = host.dataset.target = $("[data-scout]").dataset.target = ids[index];
    $("[data-name]").textContent = number(index) + "　" + target.name;
    const action = target.practice ? "練習・報酬なし" : "出撃";
    $("[data-scout]").textContent = action;
    $("[data-scout]").setAttribute("aria-label", target.name + "　" + action);
    $("[data-source]").textContent = target.practice
      ? "練習・報酬なし"
      : target.id
        ? "公開 CR に反映"
        : "端末に記録";
    $("[data-origin]").textContent =
      target.name +
      "　" +
      (target.id ? "公開拠点・版 " + target.version : "夕凪町の標準配置") +
      "　" +
      specs.length +
      "機";
    const school = $("[data-school]");
    if (school) {
      const funds = target.id ? profile?.credits : db.credits;
      const scope = target.id ? "公開" : "端末";
      const value = Number.isFinite(funds) ? funds + " CR" : "確認中";
      school.querySelector("b").textContent = scope + "強化";
      school.querySelector("span").textContent = value;
      school.setAttribute("aria-label", scope + "強化　" + value);
      school.disabled = !!target.id && !profile;
    }
    detail();
    rows.forEach((row, i) => {
      row.toggleAttribute("data-current", i === index);
      row.querySelector("[data-select]").setAttribute("aria-pressed", String(i === index));
      row.querySelector(".match-no").textContent = i === pin ? "固定" : number(i);
    });
    if (list.length < 2) return;
    $("[data-pin]").textContent = pin < 0 ? "比較用に固定" : number(pin) + " の固定を解除";
    $("[data-compare]").disabled = pin < 0 || other < 0;
    $("[data-compare]").textContent =
      pin < 0
        ? "交互に比較"
        : other < 0
          ? "別の候補を選択"
          : number(index) + " → " + number(index === pin ? other : pin) + " に切替";
  }

  function select(i, focus = false) {
    if (!rows[i]) return;
    if (index !== i) {
      session.revision = (session.revision || 0) + 1;
      index = i;

      specs.splice(0, specs.length, ...current().specs);
      roster();
      view.refresh({ roster: true });
      display();
    }
    if (focus) rows[index].querySelector("[data-select]").focus();
  }
  display();
  root.onclick = (event) => {
    const button = event.target.closest("button");
    if (!button || button.disabled) return;
    const d = button.dataset;
    if ("back" in d) return leave();
    if ("league" in d) return ladder();
    if ("preview" in d) return preview(current());
    if ("school" in d) return train(current());
    if ("refresh" in d) {
      button.disabled = true;
      return refresh([...seen, ...ids].slice(-6));
    }
    if ("select" in d) return select(+d.select);
    if ("rivalUnit" in d)
      return view.select(+d.rivalUnit === view.selected ? -1 : +d.rivalUnit, { focus: !flat });
    if ("pin" in d) {
      pin = pin < 0 ? index : -1;
      other = -1;
      display();
    }
    if ("compare" in d) select(index === pin ? other : pin);
    if ("scout" in d && root.isConnected) {
      button.disabled = true;
      deploy(current());
    }
  };

  const step = (delta) => select((index + delta + list.length) % list.length, true);
  const keys = (e) => {
    if (!list.length || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (
      (e.target === document.body || e.target.closest?.("[data-select]")) &&
      (e.key === "ArrowLeft" || e.key === "ArrowRight")
    ) {
      e.preventDefault();
      step(e.key === "ArrowLeft" ? -1 : 1);
    } else if ((e.key === "Enter" || e.key === " ") && e.repeat) e.preventDefault();
  };
  // Only the candidate strip owns horizontal swipes. The model retains orbit and pinch.
  const strip = $(".match-strip");
  let start,
    suppressTap = false;
  const cancel = () => {
    if (start) suppressTap = true;
    start = null;
  };
  strip.onclick = (event) => {
    if (suppressTap && event.detail) event.stopPropagation();
  };
  strip.onpointerdown = (e) => {
    if (!e.isPrimary) return cancel();
    suppressTap = false;
    if (e.pointerType !== "mouse")
      start = { x: e.clientX, y: e.clientY, id: e.pointerId, button: e.target.closest("button") };
  };
  strip.onpointerup = (e) => {
    if (!start || e.pointerId !== start.id) return;
    const dx = e.clientX - start.x,
      dy = e.clientY - start.y;
    const released = document.elementFromPoint(e.clientX, e.clientY)?.closest("button");
    suppressTap = released !== start.button || Math.hypot(dx, dy) > 12;
    start = null;
    if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.4) step(dx > 0 ? -1 : 1);
  };
  strip.onpointercancel = cancel;
  addEventListener("blur", cancel);
  addEventListener("resize", cancel);
  addEventListener("keydown", keys, true);
  $("details").open = !!session.rivalDetails;
  $("details").ontoggle = () => {
    if ($("details").open) $("details").scrollIntoView({ block: "nearest" });
  };
  $("aside").scrollTop = session.rivalScroll || 0;
  if (session.rivalFocus) $(session.rivalFocus)?.focus({ preventScroll: true });
  return () => {
    removeEventListener("keydown", keys, true);
    removeEventListener("blur", cancel);
    removeEventListener("resize", cancel);
    session.rivalDetails = $("details").open;
    session.rivalScroll = $("aside").scrollTop;
    session.rivalFocus = ["select", "preview", "scout", "pin", "compare", "school", "refresh"]
      .map((k) => "[data-" + k + (k === "select" ? '="' + index + '"' : "") + "]")
      .find((q) => $(q) === document.activeElement);
    guard.abort();
    view.destroy();
  };
}
