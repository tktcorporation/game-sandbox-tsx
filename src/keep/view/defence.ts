import { UI } from "../../ringfall/view/palette";
import { KINDS, type Kind } from "../sim/kinds";
import { SPOTS } from "../sim/spots";
import { BARRACKS, cannotPlace, KIND_ORDER, slotsUsed, type Profile } from "../meta/profile";
import { kindIcon } from "./plan";

/*
 * The defence tab (docs/keep/design.md, 自分の守り): the barracks' room as a bar of slots, the
 * chosen post's kind picked from a row of the six (each with the room it takes and its level), and
 * the test. The posts themselves are picked on the plan, where the chosen one is ringed.
 */

export interface DefenceHandlers {
  put(kind: Kind | null): void;
  test(pointer: string): void;
}

const drawn = new WeakMap<HTMLElement, string>();

/** Draws the tab into `host` for post `pick` (an index into SPOTS), `log` (the attacks on it, as html) under the test. */
export function renderDefence(host: HTMLElement, p: Profile, pick: number, h: DefenceHandlers, log = "") {
  const spot = SPOTS[pick];
  const on = spot ? p.defence[spot.id] : undefined;
  const used = slotsUsed(p.defence);
  const slots = Array.from({ length: BARRACKS.slots }, (_, i) => `<i class="${i < used ? "on" : ""}"></i>`).join("");
  const kinds = KIND_ORDER.map((k) => {
    const why = cannotPlace(p, spot?.id ?? "", k);
    const room = why === "room" || why === "here";
    const dots = `<span class="room">${"<i></i>".repeat(KINDS[k].slots)}</span>`;
    return (
      `<button type="button" class="kind" data-kind="${k}" aria-pressed="${on === k}"${room ? " disabled" : ""}>` +
      `${kindIcon(k, room ? UI.slate : on === k ? UI.night : UI.foeBright)}<b>${KINDS[k].name}</b>${dots}</button>`
    );
  }).join("");
  const count = new Map<Kind, number>();
  for (const k of Object.values(p.defence)) count.set(k, (count.get(k) ?? 0) + 1);
  const chips = KIND_ORDER.filter((k) => count.has(k)).map((k) => `<span class="chip">${kindIcon(k)}<b>${count.get(k)}</b></span>`).join("");
  const html =
    `<div class="slots" aria-label="兵舎の枠"><span class="cells">${slots}</span><b>${used}<span> / ${BARRACKS.slots}</span></b></div>` +
    `<div class="kinds-pick" role="radiogroup" aria-label="持ち場に置く兵">${kinds}` +
    `<button type="button" class="kind clear" data-kind=""${on ? "" : " disabled"}><b>空ける</b></button></div>` +
    `<div class="kinds">${chips}</div>` +
    `<button type="button" class="test"${used ? "" : " disabled"}>攻めて試す</button>` +
    log;
  if (drawn.get(host) === html) return;
  drawn.set(host, html);
  host.innerHTML = html;
  for (const b of Array.from(host.querySelectorAll<HTMLButtonElement>(".kind"))) {
    b.addEventListener("click", () => h.put((b.dataset.kind || null) as Kind | null));
  }
  host.querySelector<HTMLButtonElement>(".test")!.addEventListener("pointerup", (e) => h.test(e.pointerType));
}
