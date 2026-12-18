import { placeName } from "./districts-geometry.js";
import { challenge, bounty } from "./challenge.js";
import { crossing } from "./crossing.js";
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
  const won = t.won ?? beaten(db, t);
  const bonus = t.id && t.rating - profile?.attack >= 101;
  const base = won ? (t.id ? "再勝利 " + trophy + "+3" : "再戦 CR 35%") : "初突破 " + trophy + "+" + prize(t);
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
    play,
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

  ui.innerHTML = `<section class="match sortie" aria-label="グローバルマッチ">
    ${list.length ? '<div class="match-glance" aria-hidden="true"></div><div class="mist" aria-hidden="true"><i></i><i></i><b></b></div>' : ""}
    <header><button data-back>‹　戻る</button>${ladder ? "<button data-league>世界順位　›</button>" : ""}</header>
    <aside>
      <div class="match-title"><h1>グローバルマッチ</h1><button data-refresh>再検索</button></div>
      <div class="match-strip">
        <div class="match-caption"><strong data-name aria-live="polite" aria-atomic="true"></strong><div class="match-prize"></div></div>
        <div class="match-band"></div>
      </div>
      <div class="match-meta"><span data-source></span><span class="match-status" role="status"></span></div>
      ${list.length > 1 ? '<button data-next>次の相手へ <svg viewBox="0 0 32 20" aria-hidden="true"><path d="M2 10h23M18 2l8 8-8 8M26 2l6 8-6 8"/></svg></button>' : ""}
      ${list.length ? "<div class=mission><span data-site></span>　鍵か中継1つ → コア奪取　2分30秒<strong></strong></div>" : ""}
      <footer>${list.length ? (train ? "<button data-school>個人強化</button>" : "") + "<button data-scout>出撃</button>" : "候補を更新してください"}</footer>
    </aside>
  </section>`;
  const root = ui.firstElementChild,
    $ = (selector) => root.querySelector(selector);

  $(".match-status").textContent = status;

  const specs = [];
  const host = $(".match-glance");
  const travel = host && crossing(root, host, play);
  const view = host && board(host, specs, { glance: true });
  let shown;
  function display() {
    const target = current();
    if (!target) return;
    if (view && shown !== target) {
      const first = !shown;
      shown = target;
      specs.splice(0, specs.length, ...(target.specs || []).map((s) => ({ ...s })));
      view.refresh({ roster: true });
      travel.arrive(first && ui.dataset.from !== "candidates");
    }
    Object.assign(session, {
      candidate: ids[index],
      player: target.id,
      version: target.version,
      slot: index,
    });
    root.toggleAttribute("data-raid-player", !!target.id && !target.cpu);
    $("[data-name]").dataset.target = ids[index];
    $("[data-name]").textContent = target.name;
    $("[data-site]").textContent = placeName(target.specs);
    $(".mission strong").textContent = target.id && !target.practice
      ? "追加目標　" + challenge(target.specs, 7).label + "　+" + bounty + " CR" : "";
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
    if (focus) $("[data-next]")?.focus({ preventScroll: true });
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
    if ("next" in d) return select((index + 1) % list.length);
    if ("scout" in d) {
      button.disabled = true;
      deploy(current());
    }
  };

  const step = () => select((index + 1) % list.length, true);
  const keys = (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (!list.length || root.inert) return;
    if ((e.target === document.body || e.target.closest?.("[data-next]")) && e.key === "ArrowRight") {
      e.preventDefault();
      step();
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
    if (dx < -42 && -dx > Math.abs(dy) * 1.4) step();
  };
  strip.onpointercancel = cancel;
  addEventListener("blur", cancel);
  addEventListener("resize", cancel);
  addEventListener("keydown", keys, true);
  if (session.rivalFocus) $(session.rivalFocus)?.focus({ preventScroll: true });
  return () => {
    travel?.clear();
    view?.destroy();
    removeEventListener("keydown", keys, true);
    removeEventListener("blur", cancel);
    removeEventListener("resize", cancel);
    session.rivalFocus = ["next", "scout", "school", "refresh", "league"]
      .map((k) => "[data-" + k + "]")
      .find((q) => $(q) === document.activeElement);
  };
}
