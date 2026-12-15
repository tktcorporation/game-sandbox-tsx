import { badge } from "./tactical.js";
import { board } from "./board.js";
import { picks } from "./match.js";
import { beaten, prize, trophy } from "./league.js";
import "./campaign.css";

const id = (t) => t.id || t.key;
const number = (i) => String(i + 1).padStart(2, "0");
const rating = (n, count) => (count < 5 ? "計測中 " + count + "/5" : n);

function notice(db, targets, list, seen, offline, former) {
  const players = targets.filter((t) => t.id && t.public !== false && t.published !== false && !t.private);
  const messages = [];
  if (offline) messages.push("通信できません。AI戦を選べます");
  else if (former && !players.some((t) => t.id === former) && !db.recent?.includes(former))
    messages.push("前の公開拠点は現在選べません");
  else if (!players.length) messages.push("公開中の相手がいません");
  else if (players.every((t) => db.recent?.includes(t.id))) messages.push("直近の対戦相手を除いています");
  if (list.length < 3) messages.push("現在の候補は" + list.length + "件です");
  else if (!messages.length && list.every((row) => !row.target.id))
    messages.push("条件に合う対人候補がありません");
  if (list.length && list.every(({ target }) => beaten(db, target))) messages.push("全候補を突破済み");
  else if (list.length && list.every(({ target }) => seen.includes(id(target))))
    messages.push("候補が一巡しました");
  return messages.join("　") || "対人戦は試験運用中";
}

function reward(db, t, profile) {
  if (t.practice) return "練習・報酬なし";
  const won = beaten(db, t);
  const bonus = t.id && t.rating - profile?.attack >= 101;
  return (won ? "突破済み" : "初突破 " + trophy + "+" + prize(t)) + (bonus ? "<span>勝利 +25 CR</span>" : "");
}

export function rivals(
  ui,
  db,
  targets,
  profile,
  { home, choose, train, refresh, session = {}, offline = false },
  seen = [],
) {
  const list = picks({ ...db, attack: profile?.attack, battles: profile?.battles }, targets, seen);
  const ids = list.map(({ target }) => id(target));
  let status = notice(db, targets, list, seen, offline, session.player);
  let index = ids.indexOf(session.candidate);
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
    session.entry = 0;
  }
  const specs = [...(current()?.specs || [])];

  ui.innerHTML = `<section class="match" aria-label="攻略候補">
    <header>
      <button data-back>‹　ホーム</button>
      <div aria-live="polite" aria-atomic="true"><b data-name></b><span data-detail></span></div>
      ${profile ? "<button data-school>対人強化<span>" + profile.credits + " CR</span> ›</button>" : ""}
    </header>
    <div class="match-map" aria-label="夕凪町の防衛配置"></div>
    <nav class="match-units" aria-label="防衛機を選択"></nav>
    <aside>
      <div class="match-title"><h1>攻略候補</h1><button data-refresh>候補を更新 ↻</button></div>
      <p class="match-status">${status}</p>
      <div class="match-strip">${list
        .map(
          ({ target: t, label, hint }, i) => `
        <div class="match-row">
          <button data-select="${i}">
            <span class="match-no">${number(i)}</span>
            <span class="match-caption"><span><b>${label}</b>　${t.id ? "対人" : "AI"} ・ ${t.specs.length}機</span>
            <strong></strong><span class="match-hint">${hint}</span></span>
            <span class="match-prize">${reward(db, t, profile)}</span>
          </button>
          <button data-pick="${i}" ${t.id ? "data-raid-player" : ""} title="この拠点を偵察">›</button>
        </div>`,
        )
        .join("")}</div>
      ${
        list.length > 1
          ? `<div class="match-tools">
        <button data-pin></button><button data-compare></button>
      </div>`
          : ""
      }
      ${profile ? `<p class="match-rating">攻略 ${rating(profile.attack, profile.battles)}　防衛 ${rating(profile.defense, profile.defenses)}<br>対人戦 ${trophy} ${profile.trophies}　同じ相手との24時間以内の再戦は練習です。対人CRはAI戦と別に保存されます。</p>` : ""}
      <footer>
        <p class="match-help">← →　候補切替　／　機体を選んで範囲を確認</p>
        ${list.length ? "<button data-scout>入口を偵察<span>→</span></button>" : "<p>候補を更新してください</p>"}
      </footer>
    </aside>
  </section>`;
  const root = ui.firstElementChild,
    $ = (selector) => root.querySelector(selector);
  const rows = [...root.querySelectorAll(".match-row")];
  rows.forEach((row, i) => {
    const name = list[i].target.name;
    row.querySelector("strong").textContent = name;
    row.querySelector("[data-pick]").setAttribute("aria-label", name + "を偵察");
  });
  const host = $(".match-map");
  const view = board(host, specs, {
    session,
    compare: true,
    reducedMotion: !!db.settings?.reduced,
    change: detail,
  });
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
    $("[data-scout]").setAttribute("aria-label", target.name + "の入口を偵察");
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
      index = i;
      session.entry = 0;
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
    if ("back" in d) return home();
    if ("school" in d) return train();
    if ("refresh" in d) {
      button.disabled = true;
      return refresh([...seen, ...ids].slice(-6));
    }
    if ("select" in d) return select(+d.select);
    if ("rivalUnit" in d) return view.select(+d.rivalUnit === view.selected ? -1 : +d.rivalUnit);
    if ("pin" in d) {
      pin = pin < 0 ? index : -1;
      other = -1;
      display();
    }
    if ("compare" in d) select(index === pin ? other : pin);
    if ("pick" in d) select(+d.pick);
    if ("scout" in d || "pick" in d) choose(current());
  };

  const step = (delta) => select((index + delta + list.length) % list.length, true);
  const keys = (e) => {
    if (!list.length || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      step(e.key === "ArrowLeft" ? -1 : 1);
    } else if (e.key === "Enter" || e.key === " ") {
      const row = e.target.closest?.("[data-select]");
      if (e.repeat || row || e.target === document.body) {
        e.preventDefault();
        if (!e.repeat && row && +row.dataset.select !== index) select(+row.dataset.select);
        else if (!e.repeat) $("[data-scout]").click();
      }
    }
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
  $("aside").scrollTop = session.rivalScroll || 0;
  if (session.rivalFocus) $(session.rivalFocus)?.focus({ preventScroll: true });
  return () => {
    removeEventListener("keydown", keys, true);
    removeEventListener("blur", cancel);
    removeEventListener("resize", cancel);
    session.rivalScroll = $("aside").scrollTop;
    session.rivalFocus = ["select", "pick", "scout", "pin", "compare", "school", "refresh"]
      .map((k) => "[data-" + k + (["select", "pick"].includes(k) ? '="' + index + '"' : "") + "]")
      .find((q) => $(q) === document.activeElement);
    view.destroy();
  };
}
