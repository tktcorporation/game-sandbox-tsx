import { blueprint } from "./campaign.js";
import { picks } from "./match.js";
import { beaten, prize, trophy } from "./league.js";

export function rivals(ui, db, targets, profile, { home, choose, train, refresh }, seen = []) {
  const list = picks({ ...db, attack: profile?.attack, battles: profile?.battles }, targets, seen);
  const ids = list.map(({ target: t }) => t.id || t.key);
  const repeated = ids.every((id) => seen.includes(id));
  const rating = (n, count) => (count < 5 ? "計測中 " + count + "/5" : n);
  ui.innerHTML = `<section class="career" style="--medal:#66e6f1"><div class="career-inner">
 <header><button data-back>‹　ホーム</button><b>YUNAGI　 /　 01</b><button data-refresh>候補を更新　↻</button></header>
 <div class="career-title"><div><small>RAID　 /　 夕凪町</small><h1>攻略対象を選択</h1></div>
 ${profile ? "<button data-school>対人強化　" + profile.credits + " CR　›</button>" : ""}</div>
 ${profile ? `<div class="career-rule">対人戦 ・ 試験運用　　攻略 ${rating(profile.attack, profile.battles)}　／　防衛 ${rating(profile.defense, profile.defenses)}　　獲得トロフィー ${profile.trophies}</div>` : ""}
 <div class="career-rule">${repeated ? "候補が一巡しました。" : ""}赤い光は機体の密集地。配置を選んで入口を偵察できます。</div>
 <div class="career-list">${list
   .map(
     ({ target: t, label, hint }, i) => `
 <button data-pick="${i}" ${t.id ? "data-raid-player" : ""}>
 <div class="district-map">${blueprint(t)}<small>${t.id ? "PLAYER" : "AI"}　/　${t.specs.length} 機</small></div>
 <div class="district-caption"><small><em>${label}</em></small><h2>${t.name}</h2><p>${hint}${t.id && !t.practice && t.rating - profile?.attack >= 101 ? "　勝利 +25 CR" : ""}</p>
 <div><strong>${t.practice ? "練習" : trophy + (beaten(db, t) ? "突破済み" : "+" + prize(t))}</strong><b>偵察　›</b></div></div></button>`,
   )
   .join("")}</div>
 <footer>対人戦のCRと個人強化はサーバーに保存され、AI戦と別に管理されます。初期支給は300 CR。<br>同じ相手との24時間以内の再戦は練習です。AI拠点には「AI」と表示されます。</footer>
 </div></section>`;
  const root = ui.firstChild;
  root.onclick = (e) => {
    const button = e.target.closest("button");
    if (!button) return;
    const d = button.dataset;
    if (d.back !== undefined) home();
    if (d.school !== undefined) train();
    if (d.pick !== undefined) choose(list[d.pick].target);
    if (d.refresh !== undefined) {
      button.disabled = true;
      refresh([...seen, ...ids].slice(-6));
    }
  };
}
