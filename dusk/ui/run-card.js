/**
 * The run with gates' card (docs/dusk/ui/rules.md P-3), laid out as the waves' card: one column a
 * fight, with its place, its robots, and under it the part the gate after it gave. What a gate has
 * yet to decide shows as two paths.
 */
import { grounds, parts, robots, svg } from "./glyphs.js";

const fork = [["M4 16h8M12 16l8-9h8M12 16l8 9h8M25 4l3 3-3 3M25 22l3 3-3 3"]];

export function runCard(root, { fights, first, plain, log, wave, win, names }, { again, swap, home }) {
  const done = log != null;
  const state = (i) => (!done ? (i ? " ahead" : "") : win || i < wave ? " won" : i === wave ? " down" : " ahead");
  const column = (i) => {
    const row = log?.[i];
    const types = row?.types ?? (i ? null : first);
    return `<li class="wc-fight${state(i)}">
      <span class="rc-ground">${row || !i ? svg(grounds[row?.place ?? "town"]) : ""}</span>
      <div${types ? "" : ' class="rc-unknown"'}>${types ? types.map((t) => svg(robots[t], t)).join("") : svg(fork)}</div>
      ${row ? `<b>${row.time.toFixed(0)}<small>秒</small></b><i>−${row.taken}</i>` : ""}
      ${row?.mod || row?.form ? `<span class="rc-part">${svg(parts[row.mod ?? row.form])}${names[row.mod ?? row.form]}</span>` : done ? '<span class="rc-part"></span>' : ""}</li>`;
  };
  root.innerHTML = `<section class="waves-card">
    <ol>${Array.from({ length: fights }, (_, i) => column(i)).join("")}</ol>
    <div class="wc-side">
      <button class="bc-go" data-go>${done ? "もう一度" : "戦う"}</button>
      <button data-swap>${plain ? "今の門に" : "前の門に"}</button>
      <button data-home>ホーム</button>
    </div></section>`;
  root.querySelector("[data-go]").onclick = again;
  root.querySelector("[data-swap]").onclick = swap;
  root.querySelector("[data-home]").onclick = home;
  root.querySelector("[data-go]").focus();
}
