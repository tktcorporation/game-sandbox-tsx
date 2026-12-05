/**
 * The AI players' attacks while away, played as the bot's sortie on the holding (meta/away-fight.ts,
 * docs/ringfall/defence-layout.md ③):
 *
 * - **same**: the same attack plays the same, its track included.
 * - **layout**: how the defence is laid out changes how the attacks end. Every holding that can be
 *   attacked, a factory of level 6 and no 島の守り, attacked by a beginner's and a casual's bot, with
 *   nothing placed and with the core fortified (two turrets on the core and the way in, the heavy up
 *   high, the rest on the cover and behind): the fortified holdings give up fewer stars and no more cores.
 *
 * `checkAwayFight()` gives the sim gate's error, or null; run this file alone
 * (`npx tsx scripts/ringfall-away-fight.ts`) for the lines.
 */
import { fileURLToPath } from "node:url";
import { attackerSkill, awayFight } from "../src/ringfall/meta/away-fight";
import { CONTESTED_OUTER_IDS } from "../src/ringfall/meta/contested-outer-table";
import type { DefenceLayout } from "../src/ringfall/meta/defence-layout";
import { SKILLS } from "../src/ringfall/sim/bot";
import type { NodeId } from "../src/ringfall/sim/map";

/** The core fortified: turrets on the core and the way in, the heavy on the high place, the rest round them. */
export const FORTIFIED: DefenceLayout = ["turret", "turret", "heavy", "grunt", "grunt", "charger"];
const FACTORY = 6;
/** The attackers' factory levels: a beginner's bot and a casual's (`attackerSkill()`). */
const ATTACKS = [1, 4];
const SEEDS = [900, 913];

function parts(): { name: string; err: string | null; line: string }[] {
  const out: { name: string; err: string | null; line: string }[] = [];

  // same
  {
    const o = { node: "powerplant" as NodeId, attack: 4, factory: FACTORY, aid: 0, layout: FORTIFIED, seed: 77 };
    const a = awayFight(o);
    const b = awayFight(o);
    const err = JSON.stringify(a) !== JSON.stringify(b) ? "the same attack ended differently" : !a.replay?.path.length ? "the attack kept no track" : null;
    out.push({ name: "same", err, line: `★${a.stars}${a.captured ? ", core taken" : ""}, ${(a.replay?.path.length ?? 0) / 2} points` });
  }

  // layout
  {
    const tally = (layout?: DefenceLayout) => {
      let stars = 0;
      let cores = 0;
      for (const attack of ATTACKS)
        for (const node of CONTESTED_OUTER_IDS as NodeId[])
          for (const seed of SEEDS) {
            const r = awayFight({ node, attack, factory: FACTORY, aid: 0, ...(layout ? { layout } : {}), seed });
            stars += r.stars;
            cores += r.captured ? 1 : 0;
          }
      return { stars, cores };
    };
    const none = tally();
    const fort = tally(FORTIFIED);
    const runs = ATTACKS.length * CONTESTED_OUTER_IDS.length * SEEDS.length;
    const err =
      fort.stars >= none.stars
        ? `the fortified holdings gave up ${fort.stars} stars, nothing placed ${none.stars}`
        : fort.cores > none.cores
          ? `the fortified holdings lost ${fort.cores} cores, nothing placed ${none.cores}`
          : null;
    const skills = ATTACKS.map((a) => SKILLS[attackerSkill(a)]!.name).join(", ");
    out.push({
      name: "layout",
      err,
      line: `${runs} attacks each (${skills}): nothing placed ★${(none.stars / runs).toFixed(2)} cores ${none.cores}, fortified ★${(fort.stars / runs).toFixed(2)} cores ${fort.cores}`,
    });
  }
  return out;
}

export function checkAwayFight(): string | null {
  const bad = parts().filter((p) => p.err);
  return bad.length ? `away fight: ${bad.map((p) => `${p.name}: ${p.err}`).join("; ")}` : null;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const ps = parts();
  for (const p of ps) console.log(`${p.err ? "FAIL" : "ok  "} ${p.name.padEnd(7)} ${p.line}${p.err ? `  — ${p.err}` : ""}`);
  if (ps.some((p) => p.err)) process.exit(1);
}
