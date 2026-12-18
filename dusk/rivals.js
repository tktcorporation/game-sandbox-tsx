import { chosen, rotation } from "./match.js";
import { board } from "./board.js";
import { beaten, prize, trophy } from "./league.js";
import "./campaign.css";
import "./sortie.css";

const id = (t) => t.id || t.key;
function notice(db, targets, list, seen, offline, former) {
  const players = targets.filter(
    (t) => t.id && !t.cpu && t.public !== false && t.published !== false && !t.private,
  );
  const messages = [];
  if (list.length && list.every((row) => row.target.practice)) return "再戦制限中 ・ 練習のみ";
  if (offline) messages.push("オフライン");
  else if (
    former &&
    !former.startsWith("cpu:") &&
    !players.some((t) => t.id === former) &&
    !db.recent?.includes(former)
  )
    messages.push("前の公開拠点は現在選べません");
  else if (!players.length && !list.length) return "現在対戦できる拠点がありません";
  else if (players.length && players.every((t) => t.practice)) messages.push("直近の対戦相手を除いています");
  if (!messages.length && list.every((row) => !row.target.id)) messages.push("条件に合う公開拠点なし");
  if (list.length && list.every(({ target }) => beaten(db, target))) messages.push("全候補を突破済み");
  else if (list.length && list.every(({ target }) => seen.includes(id(target))))
    messages.push("候補が一巡しました");
  return messages.join("　");
}

function reward(db, t, profile) {
  if (t.practice) return "練習・報酬なし";
  const won = beaten(db, t);
  const bonus = t.id && t.rating - profile?.attack >= 101;
  const base = won ? (t.id ? "突破済み" : "再戦 CR 35%") : "初突破 " + trophy + "+" + prize(t);
  return `<span>${base}</span>` + (bonus ? "<span>勝利 +25 CR</span>" : "");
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
    train,
    ladder,
    refresh,
    session = {},
    offline = false,
    loading = false,
  },
  seen = [],
) {
  const player = { ...db, attack: profile?.attack, battles: profile?.battles };
  const list = (session.queue ??= rotation(player, targets, seen, session.exclude));
  const preferred = seen.length ? null : session.preferred;
  if (preferred && !session.candidate) {
    const selected = chosen(player, preferred);
    if (selected) {
      const prior = list.findIndex((row) => id(row.target) === id(preferred));
      if (prior >= 0) list.splice(prior, 1);
      list.unshift(selected);
    }
  }
  const ids = list.map(({ target }) => id(target));
  let status = loading ? "対戦相手を確認中…" : notice(db, targets, list, seen, offline, session.player);
  let index = ids.indexOf(session.candidate);
  if (index < 0 && preferred) index = ids.indexOf(id(preferred));

  if (index < 0 && session.exclude) index = ids.findIndex((key) => key !== session.exclude);
  if (index < 0) index = Math.min(session.slot || 0, list.length - 1);
  const current = () => list[index]?.target;
  if (session.candidate === ids[index] && current()?.id && session.version !== current().version)
    status = "公開拠点が更新されました";

  ui.innerHTML = `<section class="match sortie" aria-label="攻略先を選ぶ">
    ${list.length ? '<div class="match-glance" aria-hidden="true"></div>' : ""}
    <header><button data-back>‹　戻る</button>${ladder ? "<button data-league>リーグ　›</button>" : ""}</header>
    <aside>
      <div class="match-title"><h1>グローバルマッチ</h1><button data-refresh>再検索</button></div>
      <div class="match-strip">
        <div class="match-caption"><strong data-name></strong><div class="match-prize"></div></div>
        <div class="match-band"></div>
        <div class="match-switch">${list
          .slice(0, 3)
          .map((_, i) => `<button data-select="${i}"></button>`)
          .join("")}
          ${list.length > 1 ? "<button data-next>次の相手　›</button>" : ""}
        </div>
      </div>
      <div class="match-meta"><span data-source></span><span class="match-status" role="status"></span></div>
      <footer>${list.length ? (train ? "<button data-school>個人強化</button>" : "") + "<button data-scout>出撃</button>" : "候補を更新してください"}</footer>
    </aside>
  </section>`;
  const root = ui.firstElementChild,
    $ = (selector) => root.querySelector(selector);
  const rows = [...root.querySelectorAll("[data-select]")];
  $(".match-status").textContent = status;
  // Clash-style scouting: the whole base at a glance behind the list, nothing to inspect.
  const specs = [];
  const host = $(".match-glance");
  const view = host && board(host, specs, { glance: true });
  let shown;
  function display() {
    const target = current();
    if (!target) return;
    if (view && shown !== target) {
      shown = target;
      specs.splice(0, specs.length, ...(target.specs || []).map((s) => ({ ...s })));
      view.refresh({ roster: true });
    }
    Object.assign(session, {
      candidate: ids[index],
      player: target.id,
      version: target.version,
      slot: index,
    });
    const first = Math.floor(index / 3) * 3;
    rows.forEach((row, i) => {
      const n = first + i;
      row.hidden = !list[n];
      row.toggleAttribute("data-raid-player", !!list[n]?.target.id && !list[n].target.cpu);
      if (row.hidden) {
        row.removeAttribute("aria-pressed");
        row.removeAttribute("aria-label");
        delete row.dataset.target;
        row.textContent = "";
        return;
      }
      row.dataset.target = ids[n];
      row.setAttribute("aria-pressed", String(n === index));
      row.textContent = String(n + 1).padStart(2, "0");
      row.setAttribute("aria-label", n + 1 + "番　" + list[n].target.name);
    });
    $("[data-name]").textContent = target.name;
    $(".match-prize").innerHTML = reward(db, target, profile);
    $(".match-band").textContent = target.id
      ? target.practice
        ? "練習"
        : Number.isFinite(target.rating)
          ? "防衛レート " +
            target.rating +
            (Number.isFinite(player.attack) ? "　/　自分 " + player.attack : "")
          : "プレイヤーの拠点"
      : "夕凪町　/　街区攻略";
    const launch = $("[data-scout]");
    root.dataset.target = launch.dataset.target = ids[index];
    launch.textContent = target.practice ? "出撃・練習（報酬なし）" : "出撃　›";
    launch.setAttribute("aria-label", target.name + "　" + launch.textContent);
    $("[data-source]").textContent = target.practice
      ? "練習・順位の変動なし"
      : target.id
        ? (target.cpu ? "運営拠点" : "公開拠点") + " ・ 公開 CR・レート対象"
        : "端末に記録 ・ ランキング対象外";
    const school = $("[data-school]");
    if (school) school.setAttribute("aria-label", target.id ? "個人強化・公開 CR" : "個人強化・端末 CR");
  }
  display();
  function select(i, focus = false) {
    if (!list[i]) return;
    if (index !== i) {
      session.revision = (session.revision || 0) + 1;
      index = i;
      display();
    }
    if (focus) rows[i % 3].focus({ preventScroll: true });
  }
  root.onclick = (event) => {
    const button = event.target.closest("button");
    if (!button || button.disabled || !root.isConnected) return;
    const d = button.dataset;
    if ("back" in d) return leave();
    if ("league" in d) return ladder();
    if ("school" in d) return train(current());
    if ("refresh" in d) {
      button.disabled = true;
      return refresh([...seen, ...ids.slice(0, index + 1)].slice(-6));
    }
    if ("select" in d) return select(Math.floor(index / 3) * 3 + Number(d.select));
    if ("next" in d) return select((index + 1) % list.length);
    if ("scout" in d) {
      button.disabled = true;
      deploy(current());
    }
  };

  const step = (delta) => select((index + delta + list.length) % list.length, true);
  const keys = (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (!list.length) return;
    if (
      (e.target === document.body || e.target.closest?.("[data-select]")) &&
      (e.key === "ArrowLeft" || e.key === "ArrowRight")
    ) {
      e.preventDefault();
      step(e.key === "ArrowLeft" ? -1 : 1);
    } else if ((e.key === "Enter" || e.key === " ") && e.repeat) e.preventDefault();
  };
  // Only the candidate strip owns horizontal swipes.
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
  if (session.rivalFocus) $(session.rivalFocus)?.focus({ preventScroll: true });
  return () => {
    view?.destroy();
    removeEventListener("keydown", keys, true);
    removeEventListener("blur", cancel);
    removeEventListener("resize", cancel);
    session.rivalFocus = ["select", "next", "scout", "school", "refresh", "league"]
      .map((k) => "[data-" + k + (k === "select" ? '="' + (index % 3) + '"' : "") + "]")
      .find((q) => $(q) === document.activeElement);
  };
}
