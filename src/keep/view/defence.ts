import { KINDS, type Kind } from "../sim/kinds";
import { SPOTS } from "../sim/spots";
import { BARRACKS, cannotPlace, KIND_ORDER, slotsUsed, type Profile } from "../meta/profile";
import { button, chip, label, pips, row, stack, stat, type Kid } from "../ui";

/*
 * The defence screen's tray (docs/keep/design.md, 自分の守り): the barracks' room as pips, the chosen
 * post's kind picked from the six (each with the room it takes), and the soldiers placed counted by
 * kind. The posts themselves are picked on the plan, where the chosen one is ringed. As Clash of
 * Clans' Edit Layout there is no attack on it here: it is tried by being attacked.
 */

/** What the tray shows for post `pick` (an index into SPOTS). */
export function defenceView(p: Profile, pick: number) {
  const spot = SPOTS[pick];
  const on = spot ? p.defence[spot.id] : undefined;
  const count: [Kind, number][] = KIND_ORDER.map((k) => [k, Object.values(p.defence).filter((d) => d === k).length]);
  return {
    used: slotsUsed(p.defence),
    on: on ?? null,
    kinds: KIND_ORDER.map((k) => {
      const why = cannotPlace(p, spot?.id ?? "", k);
      return { k, out: why === "room" || why === "here" };
    }),
    placed: count.filter(([, n]) => n > 0),
  };
}
export type DefenceView = ReturnType<typeof defenceView>;

/** The tray's parts; a press on a kind (or 空ける, null) calls `put`. */
export function defenceTray(v: DefenceView, put: (k: Kind | null) => void): Kid[] {
  return [
    stack([row([label("兵舎の枠", 2), stat(v.used, { step: 2, unit: `/ ${BARRACKS.slots}` })], "in", "between"), pips(v.used, BARRACKS.slots)]),
    stack([
      label("持ち場に置く兵", 2),
      ...v.kinds.map(({ k, out }) =>
        button(KINDS[k].name, { icon: k, chosen: v.on === k, disabled: out, cost: { icon: "troop", value: KINDS[k].slots }, onPress: () => put(k) }),
      ),
      button("空ける", { kind: "danger", disabled: !v.on, onPress: () => put(null) }),
    ]),
    row(v.placed.map(([k, n]) => chip(k, n, "mine"))),
  ];
}
