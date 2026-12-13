import { KINDS, type Kind } from "../sim/kinds";
import { SPOTS } from "../sim/spots";
import { BARRACKS, cannotPlace, KIND_ORDER, slotsUsed, type Profile } from "../meta/profile";
import { chip, label, pips, row, stack, stat, type Kid, type RingOpts } from "../ui";

/*
 * The defence screen (docs/keep/design.md, 自分の守り; docs/keep/ui/rules.md, P-7): a post is pressed
 * on the plan and the ring of the six kinds opens on it (each with the room it takes), 外す too when
 * the post has someone. The side shows counts only: the barracks' room as pips and the soldiers
 * placed by kind. As Clash of Clans' Edit Layout there is no attack on it here: it is tried by being
 * attacked.
 */

/** What the side shows. */
export function defenceView(p: Profile) {
  const count: [Kind, number][] = KIND_ORDER.map((k) => [k, Object.values(p.defence).filter((d) => d === k).length]);
  return { used: slotsUsed(p.defence), placed: count.filter(([, n]) => n > 0) };
}
export type DefenceView = ReturnType<typeof defenceView>;

/** The side's parts: the barracks' room, and the soldiers placed by kind. */
export function defenceSide(v: DefenceView): Kid[] {
  return [
    stack([row([label("兵舎の枠", 2), stat(v.used, { step: 2, unit: `/ ${BARRACKS.slots}` })], "in", "between"), pips(v.used, BARRACKS.slots)]),
    row(v.placed.map(([k, n]) => chip(k, n, "mine"))),
  ];
}

/** The ring on post `pick` (an index into SPOTS): a press on a kind (or 外す, null) calls `put`. */
export function defenceRing(p: Profile, pick: number, put: (k: Kind | null) => void): RingOpts {
  const spot = SPOTS[pick];
  const on = p.defence[spot.id];
  return {
    id: "post",
    choices: KIND_ORDER.map((k) => {
      const why = cannotPlace(p, spot.id, k);
      return { mark: k, name: KINDS[k].name, cost: KINDS[k].slots, out: why === "room" || why === "here", chosen: on === k, onPress: () => put(k) };
    }),
    remove: on ? { name: "外す", onPress: () => put(null) } : null,
  };
}
