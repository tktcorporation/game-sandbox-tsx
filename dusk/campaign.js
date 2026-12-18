import { trophy, progression } from "./league.js";
import { standings } from "./net.js";
import "./campaign.css";

export function badge(total, place) {
  if (!Number.isFinite(total)) return "<b>ランキング</b><small>世界順位を見る　›</small>";
  const {league, nextAt} = progression(total);
  return `<b>${league} <em>${total}</em></b>
    <span class="gauge"><i style="width:${nextAt ? 100 * total / nextAt : 100}%"></i></span>
    <small>${place ? "世界 " + place + " 位" : "世界順位　›"}　${nextAt ? "昇格まで " + (nextAt-total) : "最高ランク"}</small>`;
}

export function campaign(ui, {leave, play, workshop, returning}) {
  ui.innerHTML = `<section class="standings">
    <header><button data-return>‹　戻る</button><h1>世界ランキング</h1></header>
    <article aria-live="polite">順位を取得中…</article>
    <p>グローバルマッチで初勝利 ＋10　同じ相手に再勝利 ＋3<br>練習・端末の記録は対象外</p>
    <footer><button data-grow>個人訓練</button><button class="primary" data-match>${returning ? "相手に戻る" : "グローバルマッチ"}</button></footer>
  </section>`;
  const root = ui.firstElementChild;
  root.querySelector("[data-return]").onclick = leave;
  root.querySelector("[data-match]").onclick = returning ? leave : play;
  root.querySelector("[data-grow]").onclick = workshop;
  const panel = root.querySelector("article");
  async function update() {
    panel.textContent = "順位を取得中…";
    try {
      const {rank, total, trophies, top, above} = await standings();
      if (!root.isConnected) return;
      const goal = above != null ? "上の順位に並ぶまで あと " + (above - trophies)
        : rank ? "世界首位" : "初勝利でランクイン";
      panel.innerHTML = `<div class="mine">${trophy}<div>${progression(trophies).league}　${trophies}<h2>${rank ? "世界 " + rank + " 位 / " + total + " 人" : "未ランク"}</h2></div></div>
        <strong>${goal}</strong><ol></ol>`;
      for (const player of top) {
        const row = document.createElement("li");
        if (player.me) row.setAttribute("aria-current","true");
        const name = document.createElement("span");
        name.textContent = player.me ? "あなた" : "隊員 " + player.id.slice(0,6).toUpperCase();
        row.append(player.rank + " 位",name,player.trophies.toLocaleString());
        panel.querySelector("ol").append(row);
      }
    } catch {
      panel.innerHTML = '順位を取得できませんでした。 <button>再試行</button>';
      panel.querySelector("button").onclick = update;
    }
  }
  update();
}
