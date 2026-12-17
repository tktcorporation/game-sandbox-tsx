import { courses, train } from "./training.js";
import { save } from "./base.js";
import "./workshop.css";

// The same stepped glyphs identify the specialties on narrow screens.
const glyphs = {
  dash: `<path d="M18 36h26L31 48H7m8 12h18l-8 8H8" opacity=".54"/>
    <path d="m20 80 34-46H41L66 13h23L59 46h18Z" fill="currentColor" fill-opacity=".16"/>
    <path d="m34 68 27-29H50l19-18h8L53 47h13Z" stroke="none" fill="currentColor"/>`,
  med: `<path d="M29 27h38l10 10v31l-8 8H27l-8-8V37Z" fill="currentColor" fill-opacity=".1"/>
    <path d="M34 26v-9h28v9M26 42v-4l5-5h33l6 5v4M26 60v5l5 5h33l6-5v-5"/>
    <path d="M43 36h10v10h10v10H53v10H43V56H33V46h10Z" fill="currentColor" stroke="none"/>`,
  shield: `<path d="M48 13 78 25v23q0 19-30 34Q18 67 18 48V25Z" fill="currentColor" fill-opacity=".14"/>
    <path d="m48 21 22 9v17q0 16-22 27-22-11-22-27V30z"/>
    <path d="M48 28v38Q33 57 33 46V34Z" fill="currentColor" stroke="none"/>
    <path d="m55 35 8 3m-8 5 8 3m-8 5 5 2"/>`,
};
function glyph(key) {
  return `<svg viewBox="0 0 96 96" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true">${glyphs[key]}</svg>`;
}

function comparison(course, rank) {
  const { key, name, effects, description } = course;
  const full = rank === effects.length - 1;
  const first = full ? rank - 1 : rank;
  const delta = (parseFloat(effects[first]) - parseFloat(effects[first + 1])).toFixed(2);
  const pair = full ? ["前段階", "現在"] : ["現在", "強化後"];
  return `<section class="kw-compare" data-track="${key}">
   <div class="kw-name">${glyph(key)}<h2>${name}</h2><b>${delta} 秒短縮${full ? "済" : ""}</b></div>
   <p>${description}</p>
   ${pair
     .map((label, i) => {
       const value = effects[first + i],
         seconds = parseFloat(value);
       return `<div class="kw-time"><span>${label}　Lv. ${first + i}</span><strong>${value}</strong>
      <div class="kw-scale"><div style="width:${(100 * seconds) / parseFloat(effects[0])}%;--duration:${seconds / 4}s"></div></div>
     </div>`;
     })
     .join("")}
   <button type="button" data-replay>▷　時間を比較　×4</button>
 </section>`;
}

export function workshop(ui, db, { home, go, units, level, purchase, switchWallet, courseKey, demonstrate }) {
  let current = courses.find((c) => c.key === courseKey) || courses[0];
  const wallet = purchase ? "対人" : "端末";
  const pending = new Set(),
    blocked = new Set();
  const rank = (key) => ([1, 2].includes(db.training?.[key]) ? db.training[key] : 0);
  ui.innerHTML = `<section class="kw" aria-labelledby="kw-title">
    <header><button data-action="home">‹　ホーム</button>
    <strong class="kw-wallet"></strong>
    ${switchWallet ? `<button data-wallet>${purchase ? "端末" : "対人"}に切替</button>` : ""}</header>
    <main class="kw-bench">
      <div class="kw-title"><h1 id="kw-title">個人訓練</h1><span>${purchase ? "対人戦用" : "AI 戦用"}</span></div>
      <nav aria-label="訓練を選択">
       ${courses.map(({ key, name }) => `<button data-course="${key}">${name}<small></small></button>`).join("")}
      </nav>
      <div class="kw-tracks"></div>
      <div class="kw-cost"></div>
      <button class="primary kw-buy"></button>
      <div class="kw-status" role="status"></div>
      <footer><button data-action="units">${purchase ? "対人防衛を強化" : "防衛機の整備"}</button>
        <button data-action="go">攻略へ　›</button></footer>
    </main>
 </section>`;
  const root = ui.firstElementChild;
  const find = (selector) => root.querySelector(selector);
  const tracks = find(".kw-tracks"),
    status = find(".kw-status"),
    buy = find(".kw-buy");
  const chips = [...root.querySelectorAll("[data-course]")];
  function refresh(reset = false) {
    const { key, prices } = current;
    const value = rank(key),
      price = prices[value],
      short = db.credits < price;
    const walletText = wallet + " CR　" + db.credits.toLocaleString("ja-JP");
    find(".kw-wallet").textContent = walletText;
    for (const chip of chips) {
      const id = chip.dataset.course;
      chip.setAttribute("aria-pressed", String(id === key));
      chip.querySelector("small").textContent = "Lv. " + rank(id);
    }
    if (reset) {
      tracks.innerHTML = comparison(current, value);
      demonstrate?.(current, value, false);
    }
    buy.dataset.train = key;
    buy.disabled = !price || short || pending.size > 0 || blocked.has(key);
    buy.textContent =
      pending.size > 0
        ? "購入を確認中…"
        : blocked.has(key)
          ? "購入結果を再確認してください"
          : !price
            ? "最大レベル"
            : short
              ? "あと " + (price - db.credits) + " CR 必要"
              : price + " CR で強化　›";
    find(".kw-cost").textContent = price
      ? walletText + " → " + (short ? "残高不足" : (db.credits - price).toLocaleString("ja-JP"))
      : walletText;
  }
  function select(index) {
    current = courses[index];
    status.textContent = "";
    refresh(true);
  }
  for (const [index, chip] of chips.entries()) {
    chip.onclick = () => select(index);
    chip.onkeydown = (e) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!step) return;
      e.preventDefault();
      e.stopPropagation();
      const i = (index + step + chips.length) % chips.length;
      select(i);
      chips[i].focus();
    };
  }
  for (const [action, callback] of Object.entries({ home, go, units })) {
    find('[data-action="' + action + '"]').onclick = () => callback(current.key);
  }
  if (switchWallet) find("[data-wallet]").onclick = () => switchWallet(current.key);
  tracks.onclick = (e) => {
    const play = e.target.closest("[data-replay]");
    if (!play) return;
    const chart = play.parentElement;
    if (ui.classList.contains("still") || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const [a, b] = chart.querySelectorAll(".kw-time strong");
      play.textContent = a.textContent + " → " + b.textContent;
      return;
    }
    demonstrate?.(current, rank(current.key), true);
    chart.classList.remove("playing");
    void chart.offsetWidth;
    chart.classList.add("playing");
    play.textContent = "↻　もう一度比較　×4";
  };
  buy.onclick = async () => {
    if (buy.disabled) return;
    const { key, name, effects } = current;
    const before = rank(key),
      balance = db.credits;
    const keyboard = buy.matches(":focus-visible");
    status.textContent = "";
    if (purchase) {
      pending.add(key);
      refresh();
      try {
        const result = await purchase(key, before + 1);
        Object.assign(db, result);
        if (rank(key) !== before + 1) throw Error();
      } catch {
        blocked.add(key);
        if (root.isConnected) {
          status.classList.add("kw-error");
          status.textContent = name + "の購入結果が不明です。対人訓練を開き直して残高を確認してください。";
        }
        return;
      } finally {
        pending.delete(key);
        if (root.isConnected) refresh();
      }
    } else if (!train(db, key)) return;
    const saved = purchase || save(db);
    if (!root.isConnected) return;
    if (saved) level();
    refresh(current.key === key);
    status.classList.toggle("kw-error", !saved);
    status.textContent = saved
      ? `${name} Lv. ${before + 1}　${effects[before + 1]}　${wallet} CR ${balance} → ${db.credits}　適用済`
      : "端末への保存に失敗しました";
    if (keyboard && current.key === key && buy.disabled) find('[data-action="go"]').focus();
  };
  refresh(true);
}
