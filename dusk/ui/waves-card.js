/**
 * The run of mixed fights' card (docs/dusk/ui/rules.md P-3): one column a fight with the robots that
 * stand in it, lit as far as the last run got, with the seconds each took. Buttons as the bout's card.
 */
import { robots, svg } from "./glyphs.js";

const glyph = (type) => svg(robots[type], type);

export function wavesCard(root, { waves, log, wave, win, plain }, { again, swap, home }) {
  const done = log != null;
  const state = (i) => (!done ? "" : win || i < wave ? " won" : i === wave ? " down" : " ahead");
  root.innerHTML = `<section class="waves-card">
    <ol>${waves
      .map((types, i) => `<li class="wc-fight${state(i)}"><div>${types.map(glyph).join("")}</div>${done && log[i] ? `<b>${log[i].time.toFixed(0)}<small>秒</small></b><i>−${log[i].taken}</i>` : ""}</li>`)
      .join("")}</ol>
    <div class="wc-side">
      <button class="bc-go" data-go>${done ? "もう一度" : "戦う"}</button>
      <button data-swap>${plain ? "壊れる敵と戦う" : "今までの敵と比べる"}</button>
      <button data-home>ホーム</button>
    </div></section>`;
  root.querySelector("[data-go]").onclick = again;
  root.querySelector("[data-swap]").onclick = swap;
  root.querySelector("[data-home]").onclick = home;
  root.querySelector("[data-go]").focus();
}
