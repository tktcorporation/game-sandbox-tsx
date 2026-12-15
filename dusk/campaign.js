import { available, recommend, beaten, leagues, rank, prize, trophy } from "./league.js";
import { districts } from "./districts.js";
import { boxes } from "./map.js";
import "./campaign.css";

function crest(i) {
  return `<svg viewBox="0 0 60 64" aria-hidden="true" class="crest" stroke="currentColor" fill="none" stroke-width="2">
 <path d="M30 3 53 11v23L30 57 7 34V11Z" fill="currentColor" fill-opacity=".12"/>
 <path d="M30 9 48 15v17L30 49 12 32V15Z" opacity=".55"/>
 <path d="M30 14 40 24 30 34 20 24Z" fill="currentColor"/>
 <path d="M30 20 34 24 30 28 26 24Z" fill="#112234" stroke="none"/>
 ${Array.from({ length: i + 1 }, (_, j) => `<path d="M${26 - 4 * j} ${38 - 4 * j}l-6 6m${14 + 8 * j} -6 6 6" stroke-width="3"/>`).join("")}
 </svg>`;
}
export function blueprint(t) {
  const buildings = boxes
    .map((b) => `<rect x="${b.x - b.w / 2}" y="${b.z - b.d / 2}" width="${b.w}" height="${b.d}"/>`)
    .join("");
  const markers = t.specs
    .map((e) => `<circle cx="${e.x}" cy="${e.z}" r="2" fill="#ff754c" stroke="#381912" stroke-width=".75"/>`)
    .join("");
  return `<svg viewBox="-43 -43 86 86" aria-hidden="true" class="blueprint">
 <g fill="#355167" stroke="#7396a8" stroke-width=".25">${buildings}</g>
 <defs><radialGradient id="heat-${t.key||t.id}"><stop stop-color="#ff6037" stop-opacity=".7"/><stop offset="1" stop-color="#ff6037" stop-opacity="0"/></radialGradient></defs>
 ${t.specs.map((e) => `<circle cx="${e.x}" cy="${e.z}" r="10" fill="url(#heat-${t.key||t.id})"/>`).join("")}
 <g fill="none" stroke="#6ceafd" stroke-width=".9"><path d="M0-36l6 6-6 6-6-6Z"/><circle cx="-22" r="3"/><circle cx="22" r="3"/></g>
 <path d="M-22 35h0M0 35h0M22 35h0" stroke="#ffec9d" stroke-linecap="round" stroke-width="3"/>${markers}</svg>`;
}
export function campaign(ui, db, { home, choose, workshop, targets }) {
  const status = rank(db);
  let active = status.tier;
  const pick = recommend(db, targets);
  const count = districts.filter((t) => beaten(db, t)).length;
  const online = targets.filter((t) => t.id);
  function draw() {
    const tier = leagues[active],
      locked = status.total < tier.at;
    ui.innerHTML = `<section class="career" style="--medal:${tier.color}">
 <div class="career-inner"><header><button data-home>‹　ホーム</button><b>YUNAGI　 /　 01</b><button data-grow>個人強化　›</button></header>
 <div class="career-title"><div><small>CAMPAIGN　 /　 AI 拠点　${count} / ${districts.length} 突破</small><h1>攻略リーグ</h1></div>
 <strong>${trophy} ${status.total}<span>${status.league}<br>${status.nextLeague ? status.nextLeague + "まで あと" + (status.nextAt - status.total) : "最上位リーグ"}</span></strong></div>
 <nav>${leagues.map((l, i) => `<button data-league="${i}" aria-pressed="${i === active}" style="--tint:${l.color}">${crest(i)}<span>${l.name}<small>${status.total < l.at ? l.at + " で解放" : districts.filter((d) => d.tier === i && beaten(db, d)).length + " / 3 突破"}</small></span></button>`).join("")}</nav>
 <div class="career-rule">${locked ? "解放まであと " + (tier.at - status.total) + " トロフィー" : "新しい拠点を突破してトロフィーを獲得。敗北しても減りません。"}</div>
 <div class="career-list">${districts
   .filter((t) => t.tier === active)
   .map((t) => {
     const won = beaten(db, t);
     return `<button data-base="${t.key}" ${available(db, t) ? "" : "disabled"}>
 <div class="district-map">${blueprint(t)}<small>AI　/　${String(districts.indexOf(t) + 1).padStart(2, "0")}</small></div>
 <div class="district-caption"><small>${!won && pick.key === t.key ? "<em>おすすめ</em>　" : ""}${t.specs.length} 機配備</small><h2>${t.name.split("　")[1]}</h2><p>${t.hint}</p>
 <div><strong>${trophy}${won ? "突破済み" : "+" + prize(t)}</strong><b>${won ? "再戦　›" : locked ? "未解放" : "偵察　›"}</b></div></div></button>`;
   })
   .join("")}</div>
 <footer>トロフィーは初勝利で獲得。突破済みの拠点では獲得CRが通常の35%になります。</footer>
 ${online.length ? '<h3>プレイヤー拠点</h3><div class="rivals">' + online.map((t, i) => `<button data-player="${i}">${t.name}　${beaten(db, t) ? "突破済み" : "初勝利 +" + prize(t)}　›</button>`).join("") + "</div>" : ""}
 </div></section>`;
    const el = ui.firstChild;
    el.onclick = (event) => {
      const button = event.target.closest("button");
      if (!button || button.disabled) return;
      const d = button.dataset;
      if (d.home !== undefined) home();
      if (d.grow !== undefined) workshop();
      if (d.league !== undefined) {
        active = +d.league;
        const scroll = el.scrollTop;
        draw();
        ui.firstChild.scrollTop = scroll;
        ui.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
      }
      if (d.base) choose(districts.find((t) => t.key === d.base));
      if (d.player !== undefined) choose(online[+d.player]);
    };
  }
  draw();
}
