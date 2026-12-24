/**
 * The card of the run with gates (docs/dusk/ui/rules.md P-3): one column a fight, with its place and its
 * robots, those held together under one bracket. After a run the parts it had can be pressed: the one
 * pressed goes on, and stands beside the button that starts the next run. Below, the two things laid over
 * the run, each its own switch.
 */
import { grounds, marks, parts, robots, svg } from "./glyphs.js";

const fork = [["M4 16h8M12 16l8-9h8M12 16l8 9h8M25 4l3 3-3 3M25 22l3 3-3 3"]];

export function journeyCard(root, { fights, log, wave, win, names, kept, picks = [], rungs, before }, { again, pick, flip, home }) {
  const done = log != null;
  const state = (i) => (!done ? "" : win || i < wave ? " won" : i === wave ? " down" : " ahead");
  const pair = (types, ties, had) => {
    const tied = ties.flat();
    return [
      ...ties.map(([a, b], k) => `<span class="jc-tie${k >= had ? " new" : ""}">${svg(robots[types[a]], types[a])}${svg(robots[types[b]], types[b])}</span>`),
      ...types.filter((_, k) => !tied.includes(k)).map((t) => svg(robots[t], t)),
    ].join("");
  };
  const part = (k) =>
    picks.includes(k)
      ? `<button class="rc-part" data-pick="${k}" aria-pressed="${kept.carry === k}">${svg(parts[k])}${names[k]}</button>`
      : `<span class="rc-part">${svg(parts[k])}${names[k]}</span>`;
  const column = ({ place, types, ties, had }, i) => {
    const row = log?.[i];
    return `<li class="wc-fight${state(i)}">
      <span class="rc-ground">${svg(grounds[place])}</span>
      <div>${pair(types, ties, had)}</div>
      ${row ? `<b>${row.time.toFixed(0)}<small>秒</small></b><i>−${row.taken}</i>` : ""}
      ${row?.form ? part(row.form) : done ? '<span class="rc-part"></span>' : i < fights.length - 1 ? `<span class="rc-part rc-unknown">${svg(fork)}</span>` : '<span class="rc-part"></span>'}</li>`;
  };
  // A pip for each pair the wins have added; the one just won shows as it lands.
  const pips = Array.from({ length: rungs }, (_, i) => `<u class="${i < kept.rung ? "on" : ""}${done && i >= before && i < kept.rung ? " new" : ""}"></u>`).join("");
  root.innerHTML = `<section class="waves-card journey-card${done ? (win ? " win" : " loss") : ""}">
    <ol>${fights.map(column).join("")}</ol>
    <div class="wc-side">
      ${kept.keep && kept.carry ? `<span class="jc-carry" title="${names[kept.carry]}">${svg(parts[kept.carry], names[kept.carry])}</span>` : ""}
      <button class="bc-go" data-go>${done ? "もう一度" : "戦う"}</button>
      <button data-home>ホーム</button>
    </div>
    <div class="wc-side">
      <button class="jc-switch" data-flip="tied" aria-pressed="${kept.tied}">${svg(marks.tie)}つながる敵${kept.keep && kept.tied ? `<span class="jc-pips">${pips}</span>` : ""}</button>
      <button class="jc-switch" data-flip="keep" aria-pressed="${kept.keep}">${svg(marks.keep)}持ち越し</button>
    </div></section>`;
  root.querySelector("[data-go]").onclick = again;
  root.querySelector("[data-home]").onclick = home;
  for (const b of root.querySelectorAll("[data-pick]")) b.onclick = () => pick(b.dataset.pick);
  for (const b of root.querySelectorAll("[data-flip]")) b.onclick = () => flip(b.dataset.flip);
  root.querySelector("[data-go]").focus();
}
