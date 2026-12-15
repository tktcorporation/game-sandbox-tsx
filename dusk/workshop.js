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
function diagram(key) {
  return `<svg class="kw-art" viewBox="0 0 180 108" fill="none" stroke="currentColor" aria-hidden="true">
    <g opacity=".35"><circle cx="90" cy="54" r="47" stroke-dasharray="1 3"/>
    <path d="M1 54h39m100 0h39M90 0v11m0 86v11"/></g>
    <g stroke-width="2"><path d="M44 42a47 47 0 0 1 34-34m24 92a47 47 0 0 0 34-34"/>
    <g transform="translate(42 6)" stroke-linejoin="round">${glyphs[key]}</g></g></svg>`;
}

function panel(course, db, upgraded) {
  const { key, name, description, effects, prices } = course;
  const rank = [1, 2].includes(db.training?.[key]) ? db.training[key] : 0;
  const price = prices[rank];
  const full = rank === effects.length - 1;
  const short = !full && db.credits < price;
  const rows = effects
    .map(
      (effect, i) => `
    <li class="${i === rank ? "current" : i < rank ? "done" : ""}">
      <span>Lv. ${i}</span><strong>${effect}</strong>
      <small>${i === rank ? "適用中" : i < rank ? "取得済" : prices[i - 1] + " CR"}</small>
    </li>`,
    )
    .join("");
  return `<article data-track="${key}" class="${key === upgraded ? "kw-up" : ""}">
    <div class="kw-print">${diagram(key)}</div>
    <div class="kw-copy">
      <h2>${name}<small>Lv. ${rank}</small></h2>
      <p>${description}</p>
    </div>
    <ol>${rows}</ol>
    <button data-train="${key}" aria-label="${name} ${full ? "最大レベル" : "強化する " + price + " CR"}"
      ${full || short ? "disabled" : ""}>
      ${
        full
          ? "最大レベル"
          : short
            ? "あと " + (price - db.credits) + " CR 必要"
            : "強化する <b>−" + price + " CR</b>"
      }
    </button>
  </article>`;
}

export function workshop(ui, db, { home, go, units, level, purchase }) {
  ui.innerHTML = `<section class="kw" aria-labelledby="kw-title">
    <header>
      <button data-action="home">‹　ホーム</button>
      <strong class="kw-wallet"><svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 2 22 8v9l-10 5-10-5V8zM16 9l-4-2-5 3v5l5 2 4-2"/></svg>
      <span></span> CR</strong>
    </header>
    <div class="kw-title">
      <small>KEEP　 /　 TRAINING</small><h1 id="kw-title">個人強化</h1>
      <p>${purchase ? "対人戦専用です。AI戦のCRと強化には影響しません。" : "攻撃時の動作時間を短縮します。CR は防衛ユニットの強化と共通です。"}</p>
    </div>
    <div class="kw-tracks"></div>
    <div class="kw-status" role="status"></div>
    <footer><button data-action="units">防衛ユニットを強化</button>
      <button class="primary" data-action="go">攻略へ　›</button></footer>
    </section>`;
  const root = ui.firstElementChild;
  const tracks = root.querySelector(".kw-tracks");
  const status = root.querySelector(".kw-status");
  function refresh(upgraded) {
    root.querySelector(".kw-wallet span").textContent = db.credits.toLocaleString("ja-JP");
    tracks.innerHTML = courses.map((c) => panel(c, db, upgraded)).join("");
  }
  refresh();
  for (const [action, callback] of Object.entries({ home, units, go })) {
    root.querySelector('[data-action="' + action + '"]').onclick = () => callback();
  }
  if (purchase) root.querySelector('[data-action="units"]').textContent = "対人防衛を強化";
  tracks.onclick = async (event) => {
    const button = event.target.closest("button[data-train]");
    if (!button || button.disabled) return;
    const key = button.dataset.train;
    const index = courses.findIndex((c) => c.key === key);
    if (purchase) {
      tracks.inert = true;
      try {
        Object.assign(db, await purchase(key, (db.training[key] || 0) + 1));
      } catch {
        status.textContent = "購入を確認できません。対人強化を開き直して残高をご確認ください。";
        return;
      } finally {
        tracks.inert = false;
      }
    } else if (!train(db, key)) return;
    const saved = purchase || save(db);
    level();
    refresh(key);
    const rank = [1, 2].includes(db.training?.[key]) ? db.training[key] : 0;
    status.classList.toggle("kw-error", !saved);
    status.textContent =
      courses[index].name +
      "　Lv. " +
      rank +
      "　" +
      courses[index].effects[rank] +
      (saved ? " を適用しました" : "　端末に保存できませんでした");
    for (const animation of status.getAnimations()) {
      animation.currentTime = 0;
      animation.play();
    }
    const buttons = [...tracks.querySelectorAll("button")];
    const next = buttons
      .slice(index)
      .concat(buttons.slice(0, index))
      .find((b) => !b.disabled);
    (next || root.querySelector('[data-action="go"]')).focus({ preventScroll: event.detail !== 0 });
  };
}
