/**
 * The run of mixed fights' card (docs/dusk/ui/rules.md P-3): one column a fight with the robots that
 * stand in it, lit as far as the last run got, with the seconds each took. Buttons as the bout's card.
 */
const body = {
  // The shooter: a gun arm.
  Sentinel: '<circle cx="16" cy="6" r="3.4"/><path d="M12 12h8v9h-8zM13 24v7M19 24v7M9 13l-2 8h-5"/>',
  // The wall: a slab in front.
  Bastion: '<circle cx="20" cy="6" r="3.4"/><path d="M16 12h9v9h-9zM18 24v7M23 24v7"/><path class="wc-slab" d="M5 8h7v18H5z"/>',
  // The runner: low, four legs, leaning in.
  Hound: '<path d="M8 15l18-3v7l-18 2zM5 12l4 3v6l-6-1zM10 22l-4 8M14 21l-2 9M22 20l2 10M26 19l4 10"/>',
  // The mender: a cross between two rotors.
  Wisp: '<path class="wc-mend" d="M16 10v12M10 16h12"/><path d="M2 9h10M20 9h10M7 9v3l4 3M25 9v3l-4 3"/>',
};
const glyph = (type) =>
  `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-label="${type}">${body[type]}</svg>`;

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
