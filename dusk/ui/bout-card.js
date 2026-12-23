/**
 * The practice bout's one card (docs/dusk/ui/rules.md P-3): the robot's figure with what each limb is
 * for beside it, and after a bout what came off, in which order. Two buttons: again, and the other robot.
 */
const icon = {
  // No eye: it cannot see.
  head: '<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.6"/><path d="M4 4l16 16"/>',
  // No bolt: it cannot shoot, it runs in.
  gun: '<path d="M3 9h13v5H3zM16 11h5M6 14v5"/><path d="M4 3l16 18"/>',
  // A short step.
  legs: '<path d="M12 4v7l-4 4v5M12 11l4 4"/><path d="M3 20h4M17 15v5"/>',
};
const SPOT = { head: [60, 20], gun: [30, 66], legs: [60, 128] };

function figure(lost, plain) {
  const mark = (part) => {
    if (plain) return "";
    const at = lost.indexOf(part),
      [x, y] = SPOT[part];
    const left = part === "gun";
    return `<g class="bc-limb${at < 0 ? "" : " off"}" transform="translate(${left ? x - 44 : x + 34} ${y - 12})">
      <path class="bc-lead" d="${left ? "M28 12H40" : "M-4 12H-20"}"/>${icon[part]}
      ${at < 0 ? "" : `<text x="12" y="38">${at + 1}</text>`}</g>`;
  };
  const cls = (part) => (lost.includes(part) ? ' class="gone"' : "");
  return `<svg viewBox="-20 -4 150 172" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect class="bc-core" x="46" y="38" width="28" height="42" rx="5"/>
    <rect x="50" y="8" width="20" height="22" rx="5"${cls("head")}/>
    <path d="M40 42l-6 24v30"${cls("gun")}/>
    <path d="M80 42l6 24v18"/>
    <path d="M53 84l-4 34 2 34M67 84l4 34-2 34"${cls("legs")}/>
    ${mark("head")}${mark("gun")}${mark("legs")}</svg>`;
}

export function boutCard(root, { plain, lost = [], time, taken, win, round = 0 }, { again, swap, home }) {
  const done = time != null;
  root.innerHTML = `<section class="bout-card${done ? (win ? " won" : " down") : ""}">
    ${figure(lost, plain)}
    <div class="bc-side">
      ${done ? `<strong>${time.toFixed(1)}<small>秒</small></strong><p><b>−${Math.round(taken)}</b><i aria-label="${round}戦目">${"●".repeat(Math.min(round, 8))}</i></p>` : ""}
      <button class="bc-go" data-go>${done ? "もう一度" : "戦う"}</button>
      <button data-swap>${plain ? "壊れる敵と戦う" : "今までの敵と比べる"}</button>
      <button data-home>ホーム</button>
    </div></section>`;
  root.querySelector("[data-go]").onclick = again;
  root.querySelector("[data-swap]").onclick = swap;
  root.querySelector("[data-home]").onclick = home;
  root.querySelector("[data-go]").focus();
}
