import { KINDS, type Kind } from "../sim/kinds";
import { rivalStars, trophyMove, type Attacked, type Rival } from "../meta/versus";
import { badge, chip, label, list, row, signed, stat, type OpponentCardData } from "../ui";

/*
 * Other players on the screens (docs/keep/design.md, 他の人の守りを攻める): the target's card on the
 * scouting screen (their name, trophies, how hard and who stands), and the attacks on the player's
 * own defence on the battle menu and as the camp opens. Built only from the library's parts.
 */

/** A layout's soldiers counted by kind, the toughest first. */
export const kindsOf = (r: { soldiers: readonly { kind: Kind }[] }): [Kind, number][] => {
  const n = new Map<Kind, number>();
  for (const s of r.soldiers) n.set(s.kind, (n.get(s.kind) ?? 0) + 1);
  return [...n].sort((a, b) => KINDS[b[0]].hp - KINDS[a[0]].hp);
};

/** The opponent found on 対戦; `stakes` false without a server, where no trophies move. */
export function opponentData(r: Rival, stakes: boolean): OpponentCardData {
  return {
    name: r.name,
    bot: r.bot,
    hard: rivalStars(r.soldiers),
    trophies: r.trophies,
    win: stakes ? trophyMove(true).attacker : undefined,
    lose: stakes ? trophyMove(false).attacker : undefined,
    kinds: kindsOf(r).map(([kind, count]) => ({ kind, count })),
  };
}

export const ago = (ms: number) => {
  const m = Math.max(0, Math.floor(ms / 60_000));
  return m < 1 ? "いま" : m < 60 ? `${m}分前` : m < 1440 ? `${Math.floor(m / 60)}時間前` : `${Math.floor(m / 1440)}日前`;
};

/** One line an attack: the core taken (red) or held (blue) with how many were downed, who, the trophies, when. */
export function attackRow(a: Attacked, now: number): HTMLElement {
  return row(
    [
      row([chip(a.won ? "core" : "shield", `${a.downs}/${a.total}`, a.won ? "loss" : "mine"), label(a.by, 2), a.bot ? badge("AI") : null]),
      row([stat(signed(a.delta), { step: 1, icon: "cup", tone: a.delta < 0 ? "loss" : "gain" }), label(ago(now - a.at))], "group", "end"),
    ],
    "in",
    "between",
  );
}

export const attackList = (l: readonly Attacked[], now: number) => list(l.map((a) => attackRow(a, now)));

/** The attacks since the player last looked, summed: cores taken, held, and the trophies they came to. */
export function tally(l: readonly Attacked[]) {
  const taken = l.filter((a) => a.won).length;
  return { taken, held: l.length - taken, delta: l.reduce((n, a) => n + a.delta, 0) };
}
