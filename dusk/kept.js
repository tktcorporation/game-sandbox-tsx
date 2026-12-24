// What a run leaves behind (/dusk/?run), won or lost: one of the gun parts it had, on the gun from the
// start of the next run and gone after it. Never a lasting strength: a run is won by
// what was chosen and how it was used. A run won also gives one more robot of the next a power cell.
import { forms } from "./forms.js";
import { rungs } from "./journey.js";

export const fresh = { carry: null, rung: 0, cells: true, keep: true };
// Which parts may go on, the newest first: those the run's gates gave. The one it began with has had its
// turn, unless the run gave nothing else.
export function choices({ log, carry }) {
  const got = log.map((l) => l.form).filter(Boolean).reverse();
  return got.length || !carry ? got : [carry];
}
// After a run: the newest part goes on until the player picks another.
export function after(kept, game) {
  if (!kept.keep) return kept;
  const won = game.end === "win" && kept.cells;
  return { ...kept, carry: choices(game)[0] ?? null, rung: Math.min(rungs.length, kept.rung + (won ? 1 : 0)) };
}
// How the next run starts. Each of the two can be off, so that they can be told apart.
export const start = (kept) => ({ cells: kept.cells, carry: kept.keep ? kept.carry : null, rung: kept.cells && kept.keep ? kept.rung : 0 });

const key = "dusk.run.2";
export function load(storage) {
  try {
    const old = JSON.parse(storage.getItem(key));
    return {
      carry: Object.hasOwn(forms, old.carry) ? old.carry : null,
      rung: Number.isInteger(old.rung) ? Math.max(0, Math.min(rungs.length, old.rung)) : 0,
      cells: old.cells !== false,
      keep: old.keep !== false,
    };
  } catch {
    return { ...fresh };
  }
}
export function save(storage, kept) {
  try {
    storage.setItem(key, JSON.stringify(kept));
  } catch {
    // Nowhere to keep it: it lasts as long as the page.
  }
}
