import { KINDS, type Kind } from "../sim/kinds";
import { SPOTS } from "../sim/spots";
import { BARRACKS, cannotPlace, KIND_ORDER, slotsUsed, type Profile } from "../meta/profile";
import { label, pips, row, stack, stat, type Kid, type TrayItem } from "../ui";

/*
 * The defence screen (docs/keep/design.md, 自分の守り; docs/keep/ui/rules.md, P-7), after Clash of
 * Clans' Layout Editor: the plan fills the screen and the six kinds wait in the item slots along the
 * bottom. A slot is dragged onto a post (the posts that take it light up as it is carried, the one
 * under it ringed), a soldier on the plan is dragged to another post, and 消去モード sends a soldier
 * pressed back to the slots. A slot pressed without a drag is held, and a press on a post puts it
 * there. As Clash of Clans' editor there is no attack on it here: it is tried by being attacked.
 */

/**
 * The slots: each kind with the room it takes, out when no post takes it (the barracks full counts
 * the room a soldier it would replace gives back, so a full barracks still swaps one kind for another).
 */
export function defenceSlots(p: Profile): TrayItem[] {
  return KIND_ORDER.map((k) => ({ mark: k, name: KINDS[k].name, cost: KINDS[k].slots, out: !takes(p, k, null).some(Boolean) }));
}

/**
 * The barracks' room (Clash of Clans' army capacity): the room used of all, and while a kind is
 * carried or held the room it would take, outlined after it, the count turning red past the whole.
 */
export function defenceRoom(r: { used: number; add?: number }): Kid {
  const add = r.add ?? 0;
  const over = r.used + add > BARRACKS.slots;
  return stack([
    row([label("兵舎の枠", 1), stat(add ? `${r.used}+${add}` : r.used, { step: 2, unit: `/ ${BARRACKS.slots}`, tone: over ? "loss" : undefined })], "in", "between"),
    pips(r.used, BARRACKS.slots, add),
  ]);
}

/**
 * Whether `kind`, from the slots or carried from post `from`, may be dropped on each post: exactly
 * where `putOn()` would take it, so a swap whose other soldier cannot stand on `from` is not lit.
 */
export function takes(p: Profile, kind: Kind, from: string | null): boolean[] {
  return SPOTS.map((s) => s.id === from || putOn(p, kind, s.id, from) !== p);
}

const lift = (p: Profile, id: string): Profile => {
  const defence = { ...p.defence };
  delete defence[id];
  return { ...p, defence };
};

/**
 * The profile with `kind` put on post `to`: from the slots (`from` null), or moved from post `from`,
 * the soldier standing on `to` going to `from` in its place (Clash of Clans swaps two buildings of a
 * size). The same profile when it cannot be.
 */
export function putOn(p: Profile, kind: Kind, to: string, from: string | null): Profile {
  if (from === to) return p;
  const there = p.defence[to];
  let q = from ? lift(p, from) : p;
  q = lift(q, to);
  if (cannotPlace(q, to, kind)) return p;
  q = { ...q, defence: { ...q.defence, [to]: kind } };
  if (there && from) {
    if (cannotPlace(q, from, there)) return p;
    q = { ...q, defence: { ...q.defence, [from]: there } };
  }
  return q;
}
