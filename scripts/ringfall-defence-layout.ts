/**
 * The places of a holding's defence and how a layout stands on them (docs/ringfall/defence-layout.md):
 *
 * - **table**: `DEFENCE_SPOT_TABLE` (meta/defence-spots-table.ts) is what `computeDefenceSpots()` gives
 *   for every holding that can be attacked; `--write` writes it afresh.
 * - **spots**: each holding has `DEFENCE_SPOTS` places, in the roles' order, each on a floor a robot
 *   stands on where it is put, apart from each other; the high place stands over the core's floor.
 * - **empty**: with nothing placed the defence stands as it always did (round the core, no turret).
 * - **placed**: a placed piece stands on its place, a turret among them; one the factory lacks is not placed.
 * - **turret**: a placed turret does not leave its place in a fight.
 * - **save**: a profile keeps its layouts (v62) and an older save loads with none.
 *
 * `checkDefenceLayout()` gives the sim gate's error, or null; run this file alone
 * (`npx tsx scripts/ringfall-defence-layout.ts`) for each part's lines.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { CONTESTED_OUTER_IDS } from "../src/ringfall/meta/contested-outer-table";
import { DEFENCE_SPOTS, SPOT_ROLES, emptyLayout, type DefenceLayout } from "../src/ringfall/meta/defence-layout";
import { DEFENCE_SPOT_TABLE } from "../src/ringfall/meta/defence-spots-table";
import { newProfile, parseProfile } from "../src/ringfall/meta/profile";
import { TICK } from "../src/ringfall/sim/config";
import { computeDefenceSpots, type DefenceSpot } from "../src/ringfall/sim/defence";
import { spawnSpot } from "../src/ringfall/sim/enemies";
import { dist2d } from "../src/ringfall/sim/geom";
import { DEFENCE_AID, defenceMembers, defencePool } from "../src/ringfall/sim/island";
import { NODES, nodeIndex, poiIndex, type NodeId } from "../src/ringfall/sim/map";
import { idleInput, newRun, starterKit } from "../src/ringfall/sim/state";
import { step } from "../src/ringfall/sim/step";

const TABLE = new URL("../src/ringfall/meta/defence-spots-table.ts", import.meta.url);

function tableSource(rows: Record<string, DefenceSpot[]>): string {
  const lines = Object.entries(rows).map(([id, spots]) => `  ${id}: [\n${spots.map((s) => `    { role: "${s.role}", x: ${s.x}, y: ${s.y}, z: ${s.z}, face: ${s.face} },`).join("\n")}\n  ],`);
  return `/*
 * The places of each holding's defence (docs/ringfall/defence-layout.md), frozen from
 * \`computeDefenceSpots()\` in sim/defence.ts so the game and its screens read them without walking
 * the ground. Written by scripts/ringfall-defence-layout.ts (\`--write\`), which fails when this
 * file differs from what the map now gives.
 */
import type { SpotRole } from "./defence-layout";

export interface SpotRow {
  role: SpotRole;
  x: number;
  y: number;
  z: number;
  /** The direction a piece there watches (yaw, 0 = north / -z). */
  face: number;
}

export const DEFENCE_SPOT_TABLE: Readonly<Partial<Record<string, readonly SpotRow[]>>> = {
${lines.join("\n")}
};
`;
}

const computed = () => Object.fromEntries(CONTESTED_OUTER_IDS.map((id) => [id, computeDefenceSpots(id as NodeId)]));

function parts(): { name: string; err: string | null; line: string }[] {
  const out: { name: string; err: string | null; line: string }[] = [];
  const now = computed();

  // table
  {
    const stale = CONTESTED_OUTER_IDS.filter((id) => JSON.stringify(now[id]) !== JSON.stringify(DEFENCE_SPOT_TABLE[id]));
    out.push({ name: "table", err: stale.length ? `the table differs for ${stale.join(",")} (run with --write)` : null, line: `${CONTESTED_OUTER_IDS.length} holdings` });
  }

  // spots
  {
    const bad: string[] = [];
    let high = 0;
    for (const id of CONTESTED_OUTER_IDS) {
      const spots = now[id];
      const core = NODES[nodeIndex(id)].core;
      if (spots.length !== DEFENCE_SPOTS || spots.some((s, i) => s.role !== SPOT_ROLES[i])) bad.push(`${id}: ${spots.map((s) => s.role).join(",")}`);
      spots.forEach((s, i) => {
        const at = spawnSpot("grunt", s.x, s.z, s.y);
        const moved = Math.hypot(at.x - s.x, at.y - s.y, at.z - s.z);
        if (moved > 1) bad.push(`${id} ${s.role}#${i} moved ${moved.toFixed(1)} m as a robot stands there`);
        spots.forEach((t, j) => j > i && dist2d(s, t) < 4 && bad.push(`${id} ${s.role}#${i} and ${t.role}#${j} ${dist2d(s, t).toFixed(1)} m apart`));
      });
      if (spots[2].y - core.y >= 3) high++;
    }
    out.push({
      name: "spots",
      err: bad[0] ?? (high < CONTESTED_OUTER_IDS.length - 2 ? `only ${high} holdings have a high place` : null),
      line: `${DEFENCE_SPOTS} places each, ${high}/${CONTESTED_OUTER_IDS.length} with a high place`,
    });
  }

  // empty: the members are the defence as it always stood (kinds round the core, no turret).
  {
    const poi = poiIndex("waterworks");
    const a = defenceMembers(poi, 6, 2);
    const b = defenceMembers(poi, 6, 2, emptyLayout());
    const core = NODES[nodeIndex("waterworks")].core;
    const err =
      JSON.stringify(a) !== JSON.stringify(b)
        ? "an empty layout stands otherwise than none"
        : a.some((m) => m.post || dist2d(m, core) > 7)
          ? "a member of the plain defence stands off the core or as a turret"
          : defencePool(6, 2) !== defencePool(6, 2, emptyLayout())
            ? "an empty layout changes the defence's pool"
            : null;
    out.push({ name: "empty", err, line: `${a.length} robots round the core` });
  }

  // placed
  {
    const id: NodeId = "powerplant";
    const poi = poiIndex(id);
    const spots = DEFENCE_SPOT_TABLE[id] ?? [];
    // Level 6: grunt grunt heavy drone grunt charger, 2 turrets. Three chargers asked for: one placed.
    const layout: DefenceLayout = ["turret", "heavy", "drone", "charger", "charger", "turret"];
    const ms = defenceMembers(poi, 6, 0, layout);
    const at = (i: number) => ms.find((m) => Math.hypot(m.x - spots[i].x, m.z - spots[i].z) < 0.01);
    const posts = ms.filter((m) => m.post).length;
    const err =
      at(0)?.kind !== "heavy" || !at(0)?.post
        ? "the turret is not on the core's place"
        : at(1)?.kind !== "heavy" || at(1)?.post
          ? "the heavy is not on the way in"
          : at(4)
            ? "a second charger stands though the factory has one"
            : posts !== 2
              ? `${posts} turrets stand, not 2`
              : ms.length !== 6 + 2
                ? `${ms.length} robots, not the factory's 6 and its 2 turrets`
                : defencePool(6, 0, layout) <= defencePool(6, 0)
                  ? "the placed turrets add nothing to the pool"
                  : null;
    out.push({ name: "placed", err, line: `${ms.length} robots, ${posts} turrets, pool ${defencePool(6, 0)} → ${defencePool(6, 0, layout)}` });
  }

  // turret: in a sortie on a laid-out holding, a turret stays put while the player is in sight.
  {
    const id: NodeId = "powerplant";
    const layout: DefenceLayout = ["turret", null, null, null, null, null];
    const s = newRun(5, starterKit(), "city", { sortie: { id, owner: "ai-TEST", factory: 6, aid: DEFENCE_AID, N: 30, M: 10, layout } });
    const t = s.enemies.find((e) => e.post);
    const from = t ? { ...t.pos } : null;
    const spot = DEFENCE_SPOT_TABLE[id]?.[0];
    if (spot) s.player.pos = { x: spot.x + 10, y: spot.y, z: spot.z };
    for (let i = 0; i < 20 / TICK && s.phase === "play"; i++) {
      step(s, idleInput(), false);
      s.player.hp = 1e7;
    }
    const moved = t && from ? dist2d(t.pos, from) : NaN;
    const err = !t
      ? "no turret stands"
      : s.sortie?.layout?.[0] !== "turret"
        ? "the sortie lost its layout"
        : moved > 0.5
          ? `the turret moved ${moved.toFixed(1)} m`
          : t.aware === "idle"
            ? "the turret never noticed the player"
            : null;
    out.push({ name: "turret", err, line: `moved ${Number.isFinite(moved) ? moved.toFixed(2) : "-"} m, ${t?.aware ?? "-"}` });
  }

  // save
  {
    const p = { ...newProfile(3), layout: { powerplant: ["turret", null, "heavy", null, null, null] as DefenceLayout, quarry: ["heavy", null, null, null, null, null] as DefenceLayout } };
    const back = parseProfile(JSON.parse(JSON.stringify(p)));
    const old = parseProfile({ ...JSON.parse(JSON.stringify(p)), v: 61 });
    const err =
      back?.v !== 63
        ? `saved as v${back?.v}`
        : back.layout.powerplant?.join() !== "turret,,heavy,,,"
          ? `the layout came back as ${JSON.stringify(back.layout)}`
          : "quarry" in back.layout
            ? "a layout of a node no one attacks was kept"
            : !old || Object.keys(old.layout).length
              ? "a v61 save loaded with layouts"
              : null;
    out.push({ name: "save", err, line: `kept ${Object.keys(back?.layout ?? {}).join(",")}` });
  }
  return out;
}

export function checkDefenceLayout(): string | null {
  const bad = parts().filter((p) => p.err);
  return bad.length ? `defence layout: ${bad.map((p) => `${p.name}: ${p.err}`).join("; ")}` : null;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes("--write")) {
    writeFileSync(TABLE, tableSource(computed()));
    console.log(`wrote ${fileURLToPath(TABLE)}`);
  } else {
    const ps = parts();
    for (const p of ps) console.log(`${p.err ? "FAIL" : "ok  "} ${p.name.padEnd(7)} ${p.line}${p.err ? `  — ${p.err}` : ""}`);
    if (ps.some((p) => p.err)) process.exit(1);
  }
}
