import { AWARE, CONQUEST, DEG, FRONT, HEALS, PLAYER, TICK, ULT, WEAPONS } from "./config";
import { battleFocus } from "./battle";
import { frontNodes } from "./front";
import { currentStep, objectiveSteps } from "./objective";
import { bodyCenter, eyePos, flankOf, magSize, weakPoint } from "./combat";
import { ceilingAt, dist2d, inWorld, groundAt, groundLevel, los, onTerrain, lookAngles, solidAt, wrapAngle } from "./geom";
import { CAMP, EXTRACTS, NODES, POIS, poiIndex, regionHere, regionOf, TIER, type ExtractPoint, type NodeId, type PoiId } from "./map";
import { clearLine, findPath, type Avoid } from "./nav";
import { onMainGround } from "./hunt";
import { callLeft, enemyMax, idleInput, weakY, type Enemy, type Input, type State } from "./state";
import { pickHeal } from "./player";
import { makeRoom, useTarget } from "./world";
import { offLowGround, offshore, terrainHeight } from "./terrain";
import { hypot2 } from "./hypot";

/**
 * A scripted player for the headless balance run (`npm run sim:ringfall`) and the
 * browser run (`npm run shots:ringfall`). It only produces Input, exactly like a
 * human: mouse deltas with a skill-dependent wandering aim error, reactions,
 * dodges. Everything that helps it (assist, pull, slowdown) is the game's own.
 */

export interface Skill {
  name: string;
  aimErr: number; // degrees, std of the wandering aim error
  turn: number; // fraction of the remaining angle turned per tick
  react: number; // seconds before tracking a new target
  dodge: number; // chance to duck behind cover from a telegraphed attack / jump a stomp
  heads: boolean; // aims at the weak point instead of the body
  abilities: number; // chance per second to use tactical when it would help
  flank: number; // chance to leave a robot that faces it and come back from its side or back
  retreat: number; // chance to break line of sight and back off when two robots see it or its shield is gone
  raid: number; // POIs it clears before heading for a way out
  capture: number; // cores it captures in one raid at most
  battle: number; // cores it captures in one raid of the island's battle at most (sim/battle.ts)
}

export const SKILLS: Skill[] = [
  { name: "beginner", aimErr: 6.5, turn: 0.1, react: 0.45, dodge: 0.4, heads: false, abilities: 0.25, flank: 0.2, retreat: 0.5, raid: 2, capture: 1, battle: 1 },
  { name: "casual", aimErr: 3.2, turn: 0.18, react: 0.28, dodge: 0.6, heads: false, abilities: 0.8, flank: 0.5, retreat: 0.8, raid: 4, capture: 2, battle: 1 },
  { name: "good", aimErr: 1.1, turn: 0.32, react: 0.15, dodge: 0.9, heads: true, abilities: 3, flank: 0.85, retreat: 0.95, raid: 3, capture: 2, battle: 3 },
];

/**
 * Whether the ground a few metres ahead along (dx, dz) and to either side stays within a metre
 * of the ground here. A slide barely steers and gathers speed downhill, so one along a path
 * that follows a cliff's edge carries the body over it, to the foot of the cliff and the long
 * way round back up.
 */
function levelRun(pos: { x: number; z: number }, dx: number, dz: number): boolean {
  const h = terrainHeight(pos.x, pos.z);
  for (const ahead of [0, 3, 6])
    for (const side of [-2.5, 0, 2.5])
      if (Math.abs(terrainHeight(pos.x + dx * ahead - dz * side, pos.z + dz * ahead + dx * side) - h) > 1) return false;
  return true;
}

/** Where a robot's shots leave from, near its head. */
const muzzleOf = (e: Enemy) => ({ x: e.pos.x, y: e.pos.y + Math.max(weakY(e) - 0.1, 0.2), z: e.pos.z });

/** Distance it likes to fight at with each weapon: off at the edge of a robot's reach, where its fire strays. */
const PREF: Record<string, number> = { pike: 22, hornet: 11, maul: 6, lance: 26, talon: 32 };

/** On the ground or the first steps of a flight up from it: where the ground's path finding still leads. */
const nearGround = (pos: { x: number; y: number; z: number }) => pos.y < groundLevel(pos.x, pos.z) + 1.6;

/** Whether the straight walk from a to b passes within c's radius of it. */
function segmentNear(a: { x: number; z: number }, b: { x: number; z: number }, c: { x: number; z: number; r: number }): boolean {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return hypot2(a.x + dx * t - c.x, a.z + dz * t - c.z) < c.r;
}

/** The best rarity among the guns the player carries: the deepest plates it pierces (-1 with none). */
const pierce = (s: State) => Math.max(-1, ...s.player.weapons.map((w) => (w ? w.rarity : -1)));

/** Metres round a titan it is not out to fight that its paths keep out of where they can: past its sight. */
const AVOID_TITAN = 70;

/**
 * The ground round a titan that the bot's paths go round. Its post (a metre less round where
 * it stands guard) never moves, so the path finding keeps walks round that for as long as the
 * titan stays within a metre of it.
 */
const titanSight = (t: Enemy): Avoid => ({ x: t.pos.x, z: t.pos.z, r: AVOID_TITAN, home: { x: t.home.x, z: t.home.z, r: AVOID_TITAN - 1 } });

/** Metres past a POI's trigger that the bot's paths keep off a garrison it leaves standing. */
const AVOID_GARRISON = 20;

/**
 * The ground round the nearest POI of the region whose garrison stands and whose plates are past
 * what the bot means to take on (`reach`, as `nextPoi()`): its walks to other POIs and out go round
 * it, as a player keeps clear of a fight they cannot win, where the way round is not much longer.
 */
function garrisonGround(s: State, reach: number, aim: number): Avoid | undefined {
  const mine = regionOf(s.region).pois;
  let best: Avoid | undefined;
  let near = Infinity;
  POIS.forEach((poi, i) => {
    if (i === aim || poi.boss || s.cleared[i] || !mine.includes(poi.id) || (TIER[poi.id as NodeId] ?? 0) <= reach) return;
    const d = dist2d(poi, s.player.pos);
    if (d < near) {
      near = d;
      best = { x: poi.x, z: poi.z, r: poi.trigger + AVOID_GARRISON };
    }
  });
  return best;
}

/** Seconds a fighting robot may stay out of sight before the bot stops waiting for it. */
const GIVE_UP = 25;

/**
 * Seconds into a raid past which the bot takes on no more POIs or cores and leaves: a raid has
 * no time limit, and a player who has been out this long goes home with what they have.
 */
const LONG_RAID = 1200;

/** Seconds without headway on a core's meter (or twice that on the way to it) before the bot leaves it. */
const CORE_GIVE_UP = 60;

/** Where the bot stands to work core `i`: beside it, on the ground kept clear round it. */
const standBy = (i: number, side = 1) => ({ x: NODES[i].core.x + 1.4 * side, z: NODES[i].core.z });

/** The camp's yard as a way home: a few steps inside its gate. Nothing is called there; walking in ends the raid (`stepHome()`). */
const HOME_WAY = { id: "home" as const, x: (CAMP.gate.x0 + CAMP.gate.x1) / 2, z: CAMP.gate.z + 5, radius: 3 };
/** Where the bot leaves by: a region's craft, or the camp's yard. */
type Way = ExtractPoint | typeof HOME_WAY;

export class Bot {
  private nx = 0;
  private ny = 0;
  private seed: number;
  private target = -1;
  private tracking = 0;
  private side = 1;
  private sideT = 0;
  private stuckT = 0;
  private lastPos = { x: 0, z: 0 };
  private unstick = 0;
  private trail: { x: number; z: number }[] = [];
  private upT = 0;
  private trailStuckT = 0;
  private trailFrom = { x: 0, z: 0 };
  private lastGround: { x: number; z: number } | null = null;
  private stuckCount = 0;
  private unstickSide = 1;
  private dodged = new Set<number>();
  private interactT = 0;
  private swapT = 0;
  private lootKey = "";
  private lootT = 0;
  private skip = new Set<string>();
  private path: { x: number; z: number }[] = [];
  private pathGoal = { x: 1e9, z: 1e9 };
  private pathT = 0;
  /** Where the ground `path` goes round stood when it was planned, and how near its next waypoint the bot has come since. */
  private pathAvoid: { x: number; z: number } | undefined;
  private pathNear = Infinity;
  /** When `via()` last ran. */
  private viaAt = -1;
  private flank: { x: number; z: number; id: number; step: "hide" | "go" } | null = null;
  private flankT = 0;
  private flankCheck = 0;
  private lastFlanked = -1;
  private flankedAt = -99;
  /** Ground its paths go round: the titan's sight, while it is not out to fight it. */
  private avoid: Avoid | undefined;
  /** The robot it last went after: it keeps after it a little further than it takes one up. */
  private chasing = -1;
  /** The raiders have been announced: time to stop taking POIs and get out. */
  private raidersIn = false;
  /** Where it backs off to out of every fighting robot's sight, to let them lose it and to heal. */
  private retreat: { x: number; z: number; until: number } | null = null;
  private retreatCool = 0;
  /** A spot a step or two away behind cover from a robot winding up, and how long to keep down there. */
  private duck: { x: number; z: number } | null = null;
  private duckT = 0;
  /** Where it fights a robot from: low cover it can shoot over standing and hide behind crouched. */
  private post: { x: number; z: number; id: number; until: number } | null = null;
  /** Where it glides to on the leap: away from the robots fighting it. */
  private escape: { x: number; z: number } | null = null;
  /** Per-`input()` cache of whether a robot is in sight within 60 m (same answer as a fresh `los`). */
  private seeCache = new Map<number, boolean>();
  /** Reused each `input()`: same fields as a fresh `idleInput()`, without allocating. */
  private inp: Input = idleInput();
  crouch = false;

  constructor(
    private skill: Skill,
    seed = 7,
  ) {
    this.seed = seed;
  }

  private rnd() {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  private gauss() {
    return Math.sqrt(-2 * Math.log(this.rnd() + 1e-9)) * Math.cos(2 * Math.PI * this.rnd());
  }

  /** Seconds each fighting robot has been out of the bot's sight. */
  private unseen = new Map<number, number>();

  input(s: State): Input {
    const sk = this.skill;
    const p = s.player;
    const inp = this.inp;
    inp.moveX = 0;
    inp.moveZ = 0;
    inp.lookX = 0;
    inp.lookY = 0;
    inp.fire = false;
    inp.ads = false;
    inp.jump = false;
    inp.crouch = false;
    inp.reload = false;
    inp.tactical = false;
    inp.ult = false;
    inp.interact = false;
    inp.swap = false;
    inp.slot = -1;
    inp.heal = false;
    inp.touch = false;
    inp.keepArmor = true;
    inp.leaveMods = true;
    inp.noClimb = true;
    // Ornstein-Uhlenbeck aim error: wanders, stationary std = aimErr.
    const theta = 2.5;
    const sigma = sk.aimErr * DEG * Math.sqrt(2 * theta);
    this.nx += -this.nx * theta * TICK + sigma * Math.sqrt(TICK) * this.gauss();
    this.ny += -this.ny * theta * TICK + sigma * Math.sqrt(TICK) * this.gauss() * 0.6;

    const eye = eyePos(s);
    this.from = { x: p.pos.x, z: p.pos.z };
    if (s.events.some((e) => e.t === "raiders")) this.raidersIn = true;
    const live = s.enemies.filter((e) => e.mode !== "spawning");
    // A core to capture comes before the next POI: the one under way first, then a front node
    // whose POI it has cleared nearest first (see nextCore()).
    const core = this.nextCore(s);
    // Holding the core is the objective's step the bot reads, as the HUD shows it (sim/objective.ts).
    const capturing = core >= 0 && s.capture?.node === core && currentStep(objectiveSteps(s))?.kind === "hold";
    const coreAt = core >= 0 ? standBy(core, this.coreSide) : null;
    // Only fight robots that are after us or stand at the POI we are taking; leave the rest alone.
    let aim = capturing ? -1 : this.nextPoi(s);
    // Until it means to take the titan of its region on, its paths go round the titan's sight; with
    // no titan there, round the nearest garrison it leaves standing.
    const titan = s.enemies.find((e) => e.kind === "titan" && e.hp > 0 && e.aware !== "engaged" && regionHere(e.pos).id === s.region);
    this.avoid = titan && !(aim >= 0 && POIS[aim].boss) ? titanSight(titan) : titan ? undefined : garrisonGround(s, pierce(s) + 1, aim);
    // `los` is the same for a robot for the whole of this `input()`: remember it, so the many
    // filters below do not cast the same ray again. Named apart from the fight's `sees` boolean.
    this.seeCache.clear();
    const inSight = (e: Enemy) => {
      let v = this.seeCache.get(e.id);
      if (v === undefined) {
        v = dist2d(e.pos, p.pos) < 60 && los(eye, bodyCenter(e));
        this.seeCache.set(e.id, v);
      }
      return v;
    };
    // Robots coming to look ("?") in plain sight are worth the first shot before they find it.
    const coming = (e: Enemy) => e.aware === "alert" && dist2d(e.pos, p.pos) < 45 && inSight(e);
    // A fighting robot out of sight for long is one that will not come (the titan on its pad
    // above the lakebed): stop waiting for it, as a player would, until it shows itself again.
    for (const e of live)
      if (e.aware !== "engaged" || inSight(e)) this.unseen.delete(e.id);
      else this.unseen.set(e.id, (this.unseen.get(e.id) ?? 0) + TICK);
    const given = (e: Enemy) => (this.unseen.get(e.id) ?? 0) > GIVE_UP;
    // A POI whose last robots went off after it and have long been out of sight (the titan
    // come down off its pad to hunt it below) leaves nothing to wait for at its middle: the
    // bot moves on to the next one, or out.
    if (aim >= 0 && dist2d(p.pos, POIS[aim]) < 12) {
      const rest = live.filter((e) => e.poi === aim);
      if (rest.length && rest.every(given)) {
        this.left.add(aim);
        aim = capturing ? -1 : this.nextPoi(s);
        this.avoid = titan && !(aim >= 0 && POIS[aim].boss) ? titanSight(titan) : titan ? undefined : garrisonGround(s, pierce(s) + 1, aim);
      }
    }
    const relevant = live.filter((e) => !given(e) && (e.aware === "engaged" || (aim >= 0 && e.poi === aim) || coming(e)));
    // Finish the squads already fighting before opening on a new one, as a careful player would.
    const engaged = relevant.filter((e) => e.aware === "engaged");
    const objective = relevant.filter((e) => (aim >= 0 && e.poi === aim) || coming(e));
    const engagedSeen = engaged.filter(inSight);
    // One filter for the objective's robots in sight: the earlier form ran the same filter twice.
    const objectiveSeen = objective.filter(inSight);
    const pool = engagedSeen.length ? engagedSeen : engaged.length ? engaged : objectiveSeen.length ? objectiveSeen : objective;
    // A flank in progress keeps its robot; otherwise the nearest one.
    const flanked = this.flank && live.find((e) => e.id === this.flank?.id);
    // Robots that have not noticed it yet are walked up to one at a time: taken up afresh each
    // step, the target flips to whichever one comes into sight on the way, whose way round
    // leads off the other way, and back as soon as it is out of sight again.
    const stalking = !engaged.length && objective.find((e) => e.id === this.chasing);
    const tgt = flanked || stalking || (pool.sort((a, b) => dist2d(a.pos, p.pos) - dist2d(b.pos, p.pos))[0] as Enemy | undefined);
    if (!tgt || tgt.id !== this.target) {
      this.target = tgt?.id ?? -1;
      this.tracking = 0;
    } else this.tracking += TICK;

    // Where to go.
    let goal: { x: number; z: number } | null = null;
    let fight = false;
    // A node of its own being taken comes first while no fight is on: back to it, to fight there.
    const guard = core < 0 && !capturing ? this.guardCore(s) : -1;
    if (guard >= 0) this.guarded += TICK;
    if (guard >= 0 && (!tgt || dist2d(tgt.pos, p.pos) > 70)) {
      goal = standBy(guard);
    } else if (aim < 0 && core < 0 && (this.called(s) === 0 || !tgt || dist2d(tgt.pos, p.pos) > 70 || this.slipAway(s, live, inSight))) {
      // On its way out with nothing fighting it and no pickup called yet, it still searches the
      // bins in reach: the last POI it cleared is otherwise left unsearched, since leaving starts
      // as its last robot falls. In a region with one POI in its reach that is the whole haul.
      const lg = !engaged.length && this.called(s) < 0 ? this.lootGoal(s) : null;
      goal = lg ?? this.waitSpot(s) ?? this.exit(s);
      if (lg?.weapon) inp.slot = this.spareSlot(s);
    } else if (tgt && (dist2d(tgt.pos, p.pos) < 70 || (aim >= 0 && tgt.poi === aim && (tgt.id === this.chasing || dist2d(p.pos, POIS[aim]) < 30)))) {
      // Once on its way to a robot of the POI it is taking it keeps after it, however far the
      // way round (a ramp, a tunnel) leads, rather than turning back at the range it took it up
      // at; and from the POI's middle it goes after those still standing further out in it.
      fight = true;
      this.chasing = tgt.id;
    } else if (s.ally.down > 0 && dist2d(s.ally.pos, p.pos) < 45) {
      // Pick the teammate up before looting or moving on.
      goal = { x: s.ally.pos.x, z: s.ally.pos.z };
    } else {
      // Standing on a core under capture, it does not wander off after loot.
      const lg = capturing ? null : this.lootGoal(s);
      goal = lg ?? (coreAt && (aim < 0 || dist2d(coreAt, p.pos) < dist2d(POIS[aim], p.pos)) ? coreAt : aim >= 0 ? POIS[aim] : this.exit(s));
      // Swap a better weapon in for the worse one, never for the one in hand.
      if (lg?.weapon) {
        const r = p.weapons.map((w) => (w ? w.rarity : -1));
        inp.slot = this.spareSlot(s);
      }
    }

    // In the air on the leap: glide on toward the spot it chose at take-off.
    if (p.leap) {
      const to = this.escape ?? p.pos;
      inp.lookX = wrapAngle(lookAngles(p.pos, { x: to.x, y: 0, z: to.z }).yaw - p.yaw) * sk.turn;
      inp.lookY = -p.pitch * sk.turn;
      // Ease off near it: the glide keeps its speed without input, and would carry on past.
      inp.moveZ = Math.max(0.15, Math.min(1, dist2d(to, p.pos) / ULT.glide));
      return inp;
    }

    // Look.
    let want: { yaw: number; pitch: number };
    if (fight && tgt) {
      // A plate the gun cannot pierce turns body shots to scratches: go for the weak point.
      const w = p.weapons[p.slot];
      const plated = !!w && tgt.plate > w.rarity;
      const aimAt = sk.heads || plated ? weakPoint(tgt) : bodyCenter(tgt);
      want = lookAngles(eye, aimAt);
    } else if (goal) {
      const step = this.via(s, goal);
      want = { yaw: lookAngles(p.pos, { x: step.x, y: 0, z: step.z }).yaw, pitch: 0 };
    } else want = { yaw: p.yaw, pitch: 0 };
    const reacting = fight && this.tracking < sk.react;
    const turn = reacting ? sk.turn * 0.3 : sk.turn;
    inp.lookX = wrapAngle(want.yaw + this.nx - p.yaw) * turn;
    inp.lookY = (want.pitch + this.ny - p.pitch) * turn;

    // Move.
    const w = p.weapons[p.slot];
    if (fight && tgt) {
      const d = dist2d(tgt.pos, p.pos);
      const pref = w ? PREF[w.kind] : 12;
      this.sideT -= TICK;
      if (this.sideT <= 0) {
        this.side = this.rnd() < 0.5 ? -1 : 1;
        this.sideT = 0.8 + this.rnd() * 1.2;
      }
      // The robots fighting it that it can see, and so can see it.
      // Within 50 m, `inSight` is the same los as a fresh cast (its range is 60 m).
      const watching = live.filter((e) => e.aware === "engaged" && e.kind !== "titan" && dist2d(e.pos, p.pos) < 50 && inSight(e));
      // A wind-up in sight: get down behind something before it fires (a sidestep in the open does not help).
      for (const e of watching) {
        const key = e.id * 1000 + Math.floor(s.time / 2);
        if (e.mode !== "telegraph" || this.dodged.has(key) || this.retreat) continue;
        this.dodged.add(key);
        if (this.rnd() >= sk.dodge) continue;
        const winding = watching.filter((o) => o.mode === "telegraph" || o.mode === "fire");
        if (winding.every((o) => !los(muzzleOf(o), { x: p.pos.x, y: p.pos.y + 0.75, z: p.pos.z }))) this.duck = { x: p.pos.x, z: p.pos.z };
        else this.duck = this.coverSpot(winding, [1.5, 2.5, 3.5], 5, true);
        if (this.duck) this.duckT = 1.3;
      }
      // Two robots on it, or its shield gone: break their line of sight and back off, let them
      // lose it, heal there, and come again from somewhere else.
      this.retreatCool -= TICK;
      const broken = p.shield <= 0 && p.hp < PLAYER.hp * 0.8;
      const fighting = live.filter((e) => e.aware === "engaged" && e.kind !== "titan" && dist2d(e.pos, p.pos) < 60);
      // While its call is running the robots come to the pickup whatever it does: it holds and fights.
      const calling = aim < 0 && this.called(s) > 0;
      const pressed = !calling && (watching.length >= 2 || (broken && watching.length >= 1));
      if (!this.retreat && pressed && tgt.kind !== "titan" && onTerrain(p.pos) && this.retreatCool <= 0) {
        this.retreatCool = 1.5;
        if (this.rnd() < sk.retreat) {
          const spot = this.coverSpot(fighting, [3, 5, 8, 12, 16], 22, false);
          if (spot) {
            this.retreat = { ...spot, until: s.time + 14 };
            this.flank = null;
            this.duckT = 0;
          }
        }
      }
      if (this.retreat && dist2d(this.retreat, p.pos) > 26) this.retreat = null;
      const hiding = !!this.retreat && dist2d(this.retreat, p.pos) < 1.5;
      if (this.retreat && hiding && watching.length && this.retreatCool <= 0) {
        // Found in hiding (one came round): somewhere else, at once.
        this.retreatCool = 1;
        const spot = this.coverSpot(fighting, [3, 5, 8, 12, 16], 22, false);
        this.retreat = spot ? { ...spot, until: this.retreat.until } : null;
      }
      const tracked = fighting.some((e) => (s.squads[e.squad]?.sinceSeen ?? 99) < AWARE.trackTime);
      const max = PLAYER.shieldByTier[p.armor];
      const needHeal = (p.shield < max * 0.7 || p.hp < 70) && !!pickHeal(s);
      if (this.retreat && (s.time > this.retreat.until || (hiding && !tracked && !needHeal && !p.healing))) {
        this.retreat = null;
        // They lost it: come again from their side or back rather than where they look.
        const spot = tgt.aware === "engaged" && onTerrain(tgt.pos) && this.rnd() < sk.flank ? this.flankSpot(s, tgt) : null;
        if (spot) {
          this.flank = { ...spot, id: tgt.id, step: "go" };
          this.flankT = 7;
          this.lastFlanked = tgt.id;
        }
      }
      const sees = los(eye, bodyCenter(tgt));
      // Flank: a robot that faces us is not worth trading shots with. First break its
      // squad's line of sight, wait until they lose track, then come round to a spot
      // at its side or back and shoot from there.
      this.flankT -= TICK;
      this.flankCheck -= TICK;
      if (this.flank && (this.flank.id !== tgt.id || this.flankT <= 0 || tgt.aware !== "engaged")) this.flank = null;
      if (this.flank?.step === "go" && dist2d(this.flank, p.pos) < 1.2) this.flank = null;
      if (this.flank?.step === "hide" && dist2d(this.flank, p.pos) < 1.2 && s.squads[tgt.squad].sinceSeen >= AWARE.trackTime) {
        const spot = this.flankSpot(s, tgt);
        this.flank = spot ? { ...spot, id: tgt.id, step: "go" } : null;
        this.flankT = 7;
      }
      if (!this.flank && !this.retreat && this.flankCheck <= 0 && tgt.kind !== "titan" && tgt.aware === "engaged" && onTerrain(p.pos) && onTerrain(tgt.pos)) {
        this.flankCheck = 1.5;
        // Worth it only on a robot with plenty of fight left, and not twice in a row.
        // Worth it on a robot with fight left; the same robot again only after a while.
        const healthy = tgt.hp + tgt.shield > enemyMax(tgt) * 0.3;
        const again = tgt.id !== this.lastFlanked || s.time - this.flankedAt > 5;
        // Going round pays against one squad, not when another can see the way round.
        const alone = new Set(fighting.map((e) => e.squad)).size <= 1 && watching.length <= 1;
        if (healthy && again && alone && flankOf(s, tgt) === "front" && this.rnd() < sk.flank) {
          const hide = this.hideSpot(s, tgt);
          if (hide) {
            this.lastFlanked = tgt.id;
            this.flankedAt = s.time;
            this.flank = { ...hide, id: tgt.id, step: "hide" };
            this.flankT = 6;
          }
        }
      }
      const opening = tgt.aware !== "engaged";
      if (this.retreat) {
        // Run for it, facing the way: no shooting on the way, then down low out of sight.
        if (!hiding) {
          const step = this.via(s, this.retreat);
          const yaw = lookAngles(p.pos, { x: step.x, y: 0, z: step.z }).yaw;
          inp.lookX = wrapAngle(yaw - p.yaw) * sk.turn;
          inp.lookY = -p.pitch * sk.turn;
          const rel = yaw - p.yaw;
          inp.moveZ = Math.cos(rel);
          inp.moveX = Math.sin(rel);
        } else {
          // Low, watching the way they will come: one that walks into view side-on gets shot.
          inp.crouch = !(sees && flankOf(s, tgt) !== "front");
          if (needHeal && !p.healing && !watching.length) inp.heal = true;
        }
      } else if (this.duckT > 0 && this.duck) {
        this.duckT -= TICK;
        const there = dist2d(this.duck, p.pos) < 0.6;
        if (!there) {
          const step = this.via(s, this.duck);
          const rel = lookAngles(p.pos, { x: step.x, y: 0, z: step.z }).yaw - p.yaw;
          inp.moveZ = Math.cos(rel);
          inp.moveX = Math.sin(rel);
        } else inp.crouch = true;
      } else if (this.flank) {
        const step = this.via(s, this.flank);
        const rel = lookAngles(p.pos, { x: step.x, y: 0, z: step.z }).yaw - p.yaw;
        inp.moveZ = Math.cos(rel);
        inp.moveX = Math.sin(rel);
      } else if (!sees && nearGround(p.pos)) {
        // Walk a ground path toward it. A robot up on a roof or a tower is hidden by its own
        // roof edge or walls from close below, so walk to the nearest ground spot that sees it
        // instead; one on higher ground (a terrace, a mesa) is walked up to along the ground.
        // On its way out it does not go looking for robots it cannot see: it makes for the pickup.
        let to = aim < 0 ? (this.waitSpot(s) ?? { x: this.exit(s).x, z: this.exit(s).z }) : { x: tgt.pos.x, z: tgt.pos.z };
        if (aim >= 0 && tgt.pos.y > p.pos.y + 1.5 && !onTerrain(tgt.pos)) {
          if (!this.angle || this.angle.id !== tgt.id || s.time > this.angle.until) {
            // With no spot that sees it, back off into the open rather than stand under it: a
            // robot that heard the bot comes to its roof's edge to look, and shows itself there.
            const spot = this.angleSpot(tgt) ?? this.backOff(tgt) ?? to;
            this.angle = { id: tgt.id, until: s.time + 4, x: spot.x, z: spot.z };
          }
          to = { x: this.angle.x, z: this.angle.z };
        }
        const step = this.via(s, to);
        const rel = lookAngles(p.pos, { x: step.x, y: 0, z: step.z }).yaw - p.yaw;
        inp.moveZ = Math.cos(rel);
        inp.moveX = Math.sin(rel);
      } else if (opening) {
        // A robot that has not seen it yet: stop, get low and take the first shot from range;
        // stay up where getting low would hide it (over a terrace's lip, down a slope).
        // Out of range it closes in along the ground's paths: one seen across a pit or up a
        // terrace is not walked straight at.
        if (d > pref + 3 && nearGround(p.pos)) {
          const step = this.via(s, { x: tgt.pos.x, z: tgt.pos.z });
          const rel = lookAngles(p.pos, { x: step.x, y: 0, z: step.z }).yaw - p.yaw;
          inp.moveZ = Math.cos(rel);
          inp.moveX = Math.sin(rel);
        } else inp.moveZ = d > pref + 3 ? 1 : 0;
        inp.crouch = inp.moveZ === 0 && inp.moveX === 0 && los({ ...eye, y: p.pos.y + PLAYER.eyeCrouch }, bodyCenter(tgt));
      } else {
        // Fight from behind low cover near by when there is some; otherwise keep moving.
        if (!this.post || this.post.id !== tgt.id || s.time > this.post.until) {
          const spot = sees && onTerrain(p.pos) && onTerrain(tgt.pos) && this.rnd() < sk.dodge ? this.postSpot(tgt, pref) : null;
          this.post = spot ? { ...spot, id: tgt.id, until: s.time + 3 } : { x: NaN, z: NaN, id: tgt.id, until: s.time + 1.5 };
        }
        if (Number.isFinite(this.post.x)) {
          const there = dist2d(this.post, p.pos) < 0.7;
          if (!there) {
            const step = this.via(s, this.post);
            const rel = lookAngles(p.pos, { x: step.x, y: 0, z: step.z }).yaw - p.yaw;
            inp.moveZ = Math.cos(rel);
            inp.moveX = Math.sin(rel);
          }
        } else {
          inp.moveZ = !sees ? 1 : d > pref + 3 ? 1 : d < pref - 3 ? -0.8 : 0;
          // Strafing does not look where it goes: not off a ledge, out of the fight to the foot of it.
          const level = (k: number) => levelRun(p.pos, k * Math.cos(p.yaw), k * Math.sin(p.yaw));
          if (!level(this.side)) this.side = -this.side;
          inp.moveX = level(this.side) ? this.side * (sk.dodge > 0.5 ? 0.9 : 0.5) : 0;
        }
      }

      const aimDir = hypot2(wrapAngle(want.yaw - p.yaw), want.pitch - p.pitch);
      const tol = (sk.name === "beginner" ? 12 : 8) * DEG + Math.atan(1 / Math.max(d, 1));
      const ambushing = hiding && flankOf(s, tgt) !== "front";
      const busy = (!!this.retreat && !ambushing) || (this.duckT > 0 && !!this.duck);
      inp.fire = sees && aimDir < tol && d < 60 && !p.healing && !busy && !(this.flank && flankOf(s, tgt) === "front");
      // Aimed down sights past arm's length, where the aim pull helps; the shotgun from the hip.
      inp.ads = sees && !busy && d > (w?.kind === "hornet" ? 8 : 12) && w?.kind !== "maul";

      // Shockwave: jump when the ring is about to arrive.
      for (const wv of s.waves) {
        const dd = hypot2(p.pos.x - wv.x, p.pos.z - wv.z) - wv.r;
        if (dd > 0.3 && dd < 1.6 && this.rnd() < sk.dodge * 0.25) inp.jump = true;
      }
      if (engaged.length >= 2 || tgt.mode === "telegraph") {
        if (p.tactical <= 0 && this.rnd() < sk.abilities * TICK) inp.tactical = true;
      }
      // Losing a fight against a squad or more: leap away and start over somewhere else.
      const left = (p.hp + p.shield) / (PLAYER.hp + PLAYER.shieldByTier[p.armor]);
      if (p.ult >= 1 && left < 0.4 && engaged.length >= 2 && tgt.kind !== "titan" && !calling) {
        this.escape = this.escapeSpot(s, engaged);
        if (this.escape) {
          inp.ult = true;
          // Plans made down here do not hold where it lands.
          this.retreat = this.flank = this.post = null;
        }
      }
      // Pick the weapon that suits the distance (when it has two).
      const other = p.weapons[1 - p.slot];
      this.swapT -= TICK;
      // A gun with an empty magazine and no rounds of its kind left is put away for one that has some.
      const dry = (g: typeof w) => !!g && g.mag === 0 && p.ammo[WEAPONS[g.kind].ammo] <= 0;
      if (other && w && dry(w) && !dry(other) && p.reload <= 0) {
        inp.swap = true;
        this.swapT = 3;
      } else if (other && w && !dry(other) && this.swapT <= 0 && p.reload <= 0) {
        // The scoped rifle for an opening shot from range (every skill does that much);
        // otherwise, past a beginner, what suits the distance.
        const scope = opening && d > 16 && other.kind === "talon";
        const suits = sk.name !== "beginner" && !(opening && w.kind === "talon") && Math.abs(PREF[other.kind] - d) + 6 < Math.abs(PREF[w.kind] - d);
        // A beginner puts the rifle away once the fight is on.
        const back = sk.name === "beginner" && !opening && w.kind === "talon";
        if (scope || suits || back) {
          inp.swap = true;
          this.swapT = 3;
        }
      }
      // Holding a core: it fights from the ground the core is taken from, not off after a robot.
      if (capturing && coreAt && !this.retreat && !p.leap && dist2d(p.pos, coreAt) > FRONT.radius * 0.6) {
        const step = this.via(s, coreAt);
        const rel = lookAngles(p.pos, { x: step.x, y: 0, z: step.z }).yaw - p.yaw;
        inp.moveZ = Math.cos(rel);
        inp.moveX = Math.sin(rel);
      }
      // Out of every fighting robot's sight and with none close, top up between exchanges.
      const close = live.some((e) => dist2d(e.pos, p.pos) < 8);
      if (needHeal && !close && !watching.length && !p.healing && !inp.fire) inp.heal = true;
      if (p.healing) inp.fire = false;
    } else if (goal) {
      const d = dist2d(goal, p.pos);
      inp.moveZ = d > 1.2 ? 1 : 0;
      // Not into a pickup that has to be called while hurt with something to heal with: top up first.
      const x = this.exit(s);
      const hurt = (p.hp + p.shield) / (PLAYER.hp + PLAYER.shieldByTier[p.armor]) < 0.75;
      if (aim < 0 && x.id !== "home" && !s.calls[x.id] && dist2d(x, p.pos) < x.radius + 6 && (hurt || p.healing) && pickHeal(s)) inp.moveZ = 0;
      if (Math.abs(wrapAngle(want.yaw - p.yaw)) > 0.5) inp.moveZ = 0.4;
      if (w && w.mag < magSize(w) * 0.6 && p.reload <= 0) inp.reload = true;
      const max = PLAYER.shieldByTier[p.armor];
      // Not in sight of a robot that is fighting it: healing is slow and heard.
      const watched = live.some((e) => e.aware === "engaged" && dist2d(e.pos, p.pos) < 50 && inSight(e));
      if ((p.shield < max * 0.6 || p.hp < 75) && !p.healing && !watched && pickHeal(s)) inp.heal = true;
      if (p.healing) inp.moveZ = Math.min(inp.moveZ, 0.6);
      // Walk toward the waypoint itself, not where the view points: the view lags in a turn and
      // wanders with the aim error, and a path planned along a cliff's edge leaves no room for
      // either (a body that steps off the edge drops to the foot, to walk the long way round
      // and be led along the same edge again).
      const rel = wrapAngle(want.yaw - p.yaw);
      inp.moveX = inp.moveZ * Math.sin(rel);
      inp.moveZ *= Math.cos(rel);
      // Slide now and then on long runs, like people do, but only on level ground. The lottery
      // draws on every long run either way, so a slope does not shift the raid's later draws.
      if (p.sprinting && d > 12 && this.rnd() < TICK * 0.4 && levelRun(p.pos, Math.sin(want.yaw), -Math.cos(want.yaw))) this.crouch = true;
      this.interactT -= TICK;
      if (d < 1.8 && this.interactT <= 0) {
        // At a core with something else in the use key's reach (a gun dropped on it), it would
        // take that instead: it goes round to the core's other side.
        if (goal === coreAt && useTarget(s)?.kind !== "core") this.coreSide = -this.coreSide;
        else inp.interact = true;
        this.interactT = 0.5;
      }
    }
    if (this.crouch) {
      inp.crouch = true;
      const v = hypot2(p.vel.x, p.vel.z);
      if (!p.sliding && v < 5) this.crouch = false;
      // A slide that runs on toward a drop is ended: it hardly steers and slopes speed it up.
      else if (p.sliding && v > 0 && !levelRun(p.pos, p.vel.x / v, p.vel.z / v)) this.crouch = inp.crouch = false;
    }

    // Unstick: little progress for a second -> jump and step sideways. The sidestep's own
    // way is not measured as progress: counted, it cancels the walk back that follows and
    // reads as another stall, again and again.
    this.stuckT += TICK;
    if (this.stuckT > 1 && this.unstick <= 0) {
      const moved = hypot2(p.pos.x - this.lastPos.x, p.pos.z - this.lastPos.z);
      if (moved < 0.8 && (inp.moveZ !== 0 || inp.moveX !== 0) && !p.healing) {
        // Each repeated stall tries the other side, for longer.
        this.stuckCount++;
        this.unstickSide = this.stuckCount % 2 ? 1 : -1;
        // Not off a ledge: the step aside is blind, and from the foot of a cliff the way back is long.
        const side = (k: number) => levelRun(p.pos, k * Math.cos(p.yaw), k * Math.sin(p.yaw));
        if (!side(this.unstickSide) && side(-this.unstickSide)) this.unstickSide = -this.unstickSide;
        this.unstick = Math.min(3, 0.8 + this.stuckCount * 0.5);
      } else if (moved > 3) this.stuckCount = 0;
      this.lastPos = { x: p.pos.x, z: p.pos.z };
      this.stuckT = 0;
    }
    if (this.unstick > 0) {
      this.unstick -= TICK;
      inp.jump = this.unstick % 1 > 0.9;
      inp.moveX = this.unstickSide;
      inp.moveZ = 0.25;
      if (this.unstick <= 0) {
        this.lastPos = { x: p.pos.x, z: p.pos.z };
        this.stuckT = 0;
      }
    }
    // The bot finds its way on the ground only, so it never climbs a ledge: in the air
    // it keeps its take-off speed but does not push forward, which a climb needs.
    if (!p.onGround) inp.moveZ = Math.min(inp.moveZ, 0.4);
    // Up on a floor it reached by stairs, it cannot plan a way down. It keeps the
    // trail it walked since leaving the terrain, and after a while up there walks
    // that trail back.
    if (p.pos.y - groundLevel(p.pos.x, p.pos.z) > 0.5) inp.jump = false;
    if (onTerrain(p.pos)) {
      this.trail = [];
      this.upT = 0;
      this.trailStuckT = 0;
      this.lastGround = { x: p.pos.x, z: p.pos.z };
    } else {
      // The trail starts where it last stood on the terrain, so walking it back ends on the
      // ground (where the grid plans again), not on the bottom step of a stair.
      if (!this.trail.length && this.lastGround && dist2d(this.lastGround, p.pos) < 3) this.trail.push(this.lastGround);
      const last = this.trail[this.trail.length - 1];
      if (this.upT <= 2 && (!last || dist2d(last, p.pos) > 0.4)) this.trail.push({ x: p.pos.x, z: p.pos.z });
      // Up there by the same measure the trail is kept by: a floor a little over a step above
      // the ground (a slab over a dune that rises through a building) is closed in the ground
      // grid, whose nearest open cell may lie through a wall, so it is walked down as any other.
      if (p.onGround) this.upT += TICK;
      if (this.upT > 2) {
        while (this.trail.length > 1 && dist2d(this.trail[this.trail.length - 1], p.pos) < 0.35) this.trail.pop();
        // A point taken while brushing a wall or a floor's edge can lie a hand's width
        // out of reach: when the walk back makes no headway, skip to the point before it,
        // and past the first one hand the way down back to the unstick step.
        this.trailStuckT += TICK;
        if (dist2d(this.trailFrom, p.pos) > 0.3) {
          this.trailFrom = { x: p.pos.x, z: p.pos.z };
          this.trailStuckT = 0;
        } else if (this.trailStuckT > 0.5) {
          this.trailStuckT = 0;
          if (this.trail.length > 1) this.trail.pop();
          else {
            this.trail = [];
            this.upT = 0;
          }
        }
        const to = this.trail[this.trail.length - 1] ?? p.pos;
        const dx = to.x - p.pos.x;
        const dz = to.z - p.pos.z;
        const l = hypot2(dx, dz) || 1;
        inp.moveZ = (dx * Math.sin(p.yaw) - dz * Math.cos(p.yaw)) / l;
        inp.moveX = (dx * Math.cos(p.yaw) + dz * Math.sin(p.yaw)) / l;
        inp.fire = false;
        inp.crouch = false;
      }
    }
    return inp;
  }

  /**
   * The POI to take next: the nearest one not yet cleared in the region it dropped into, those on
   * the front first, until the bot has cleared as many as its skill dares (`Skill.raid`) or
   * captured as many cores (`Skill.capture`), or the raid has run past `LONG_RAID`. The titan's
   * landing pad comes only last, and only for a bot that takes on every POI. -1 means it
   * is time to leave.
   */
  private nextPoi(s: State): number {
    // A sortie (攻め) is the holding alone: its defence is the POI to take, and once that is done, out.
    if (s.sortie) return s.cleared[s.sortie.poi] || this.left.has(s.sortie.poi) || this.sortieDone(s) ? -1 : s.sortie.poi;
    if (s.time > LONG_RAID || s.stats.cleared.length >= this.skill.raid) return -1;
    // The cores it meant to take are taken: home with them, as a wipe now would lose them.
    if (s.stats.captured.length >= this.cores(s)) return -1;
    // The raiders are down: cut the raid short, as soon as the POIs it promised itself are halved.
    if (this.raidersIn && s.stats.cleared.length >= Math.ceil(this.skill.raid / 2)) return -1;
    // Hurt with nothing left to heal with: one more fight is one too many.
    const p0 = s.player;
    const left = (p0.hp + p0.shield) / (PLAYER.hp + PLAYER.shieldByTier[p0.armor]);
    if (left < 0.6 && !pickHeal(s) && s.stats.cleared.length > 0) return -1;
    // Its self-revive is spent: the next down may be the last, so no more POIs.
    if (p0.selfRevive <= 0 && s.stats.cleared.length > 0) return -1;
    const p = s.player;
    const mine = regionOf(s.region).pois;
    const others = POIS.filter((poi) => !poi.boss && mine.includes(poi.id)).length;
    // Not into a garrison whose plates are two steps past its best gun: one step past is a fight for the weak points.
    const reach = pierce(s) + 1;
    const open = POIS.map((poi, i) => ({ poi, i })).filter(({ poi, i }) => mine.includes(poi.id) && !s.cleared[i] && !this.left.has(i) && (TIER[poi.id as NodeId] ?? 0) <= reach && (!poi.boss || s.stats.cleared.length >= others));
    // A POI on the front first, which it can free by its core once cleared; then the nearest.
    const front = frontNodes(s.nodes, s.rooting);
    const onFront = (i: number) => (NODES.findIndex((n) => n.id === POIS[i].id) >= 0 && front[NODES.findIndex((n) => n.id === POIS[i].id)] ? 0 : 1);
    open.sort((a, b) => onFront(a.i) - onFront(b.i) || dist2d(a.poi, p.pos) - dist2d(b.poi, p.pos));
    return open[0]?.i ?? -1;
  }

  /**
   * The core to capture next, as a place in `NODES`, or -1: the capture under way; else, in the
   * region it started in, a node on the front that it can take now, nearest first, while it has
   * captured fewer than its skill dares in one raid (`Skill.capture`), the raiders are not down
   * and it is not too hurt to fight on (as `nextPoi()`). A core waits until it has cleared the
   * POI. A core it has made no headway on for
   * `CORE_GIVE_UP` seconds is left for the raid.
   */
  private nextCore(s: State): number {
    if (s.capture && s.nodes[s.capture.node] !== "own") {
      const c = s.capture;
      if (c.t > (this.coreT.get(c.node)?.t ?? -1)) this.coreT.set(c.node, { t: c.t, at: s.time });
      if (s.time - (this.coreT.get(c.node)?.at ?? s.time) < CORE_GIVE_UP) return c.node;
      this.coreLeft.add(c.node);
    }
    const p = s.player;
    // A sortie's core is the one it came for, wherever its defence stands, until it is taken or given up.
    if (s.sortie) return this.sortieDone(s) || this.coreLeft.has(s.sortie.node) ? -1 : this.coreOnWay(s, s.sortie.node);
    const front = frontNodes(s.nodes, s.rooting);
    const left = (p.hp + p.shield) / (PLAYER.hp + PLAYER.shieldByTier[p.armor]);
    const spent = (left < 0.6 && !pickHeal(s)) || p.selfRevive <= 0 || this.raidersIn;
    // As many cores a raid as its skill dares (`Skill.capture`), and none once it is spent.
    if (spent || s.time > LONG_RAID || s.stats.captured.length >= this.cores(s)) return -1;
    // Only a node whose garrison's plates its best gun pierces: holding the core against more of them takes that.
    const open = NODES.map((n, i) => ({ n, i })).filter(({ n, i }) => front[i] && n.region === s.region && !this.coreLeft.has(i) && s.cleared[poiIndex(n.id)] && TIER[n.id] <= pierce(s));
    open.sort((a, b) => dist2d(a.n.core, p.pos) - dist2d(b.n.core, p.pos));
    return this.coreOnWay(s, open[0]?.i ?? -1);
  }

  /** `pick`, or -1 once it has been on its way there too long: a core it cannot get to is given up as one it cannot hold. */
  private coreOnWay(s: State, pick: number): number {
    if (pick >= 0) {
      // Time on the way there counts too.
      const was = this.coreT.get(pick);
      if (!was) this.coreT.set(pick, { t: -1, at: s.time });
      else if (s.time - was.at > CORE_GIVE_UP * 2) {
        this.coreLeft.add(pick);
        return -1;
      }
    }
    return pick;
  }

  /** A sortie's work is over: its core taken, or it too hurt to fight on (as `nextCore()` reckons it). */
  private sortieDone(s: State): boolean {
    if (!s.sortie) return false;
    if (s.stats.captured.length) return true;
    const p = s.player;
    const left = (p.hp + p.shield) / (PLAYER.hp + PLAYER.shieldByTier[p.armor]);
    return (left < 0.35 && !pickHeal(s)) || p.selfRevive <= 0;
  }

  /** The cores it means to capture this raid: more in the island's battle (`Skill.battle`). */
  private cores(s: State) {
    return s.battle ? this.skill.battle : this.skill.capture;
  }

  /** Seconds it has spent going back to its own nodes under attack this raid (see `guardCore()`). */
  private guarded = 0;

  /**
   * In the island's battle, a node of its own in the region it started in that the other sides
   * are taking (`battleFocus()`), as a place in `NODES`, while it has the time for it
   * (`CONQUEST.botDefend` all told), is within 350 m, and is not too hurt to fight on; else -1.
   */
  private guardCore(s: State): number {
    const f = battleFocus(s);
    if (!f || f.kind !== "defend" || this.guarded > CONQUEST.botDefend) return -1;
    const n = NODES[f.node];
    const p = s.player;
    const left = (p.hp + p.shield) / (PLAYER.hp + PLAYER.shieldByTier[p.armor]);
    if (n.region !== s.region || dist2d(n.core, p.pos) > 350 || p.selfRevive <= 0 || (left < 0.6 && !pickHeal(s))) return -1;
    return f.node;
  }

  /** Which side of a core it stands at to take it (`standBy()`). */
  private coreSide = 1;

  /** Cores it gave up on, and for each core the meter's best and when it last grew (or was first aimed at). */
  private coreLeft = new Set<number>();
  private coreT = new Map<number, { t: number; at: number }>();

  /** POIs it walked away from with robots of theirs still about (see input()). */
  private left = new Set<number>();

  private wait: { id: string; x: number; z: number } | null = null;

  /**
   * While a pickup it called is on its way: a spot near it, out of sight of where the robots
   * beam in, to wait at instead of standing in the open. Null once the pickup is there (it
   * goes in then), for a pickup that is not called, or when there is no such spot.
   */
  private waitSpot(s: State): { x: number; z: number } | null {
    const x = this.exit(s);
    if (x.id === "home" || !s.calls[x.id] || callLeft(s, x.id) <= 1.5) return null;
    // A pickup with no hidden spot near it is remembered as NaN: wait in the open then.
    if (this.wait?.id === x.id) return Number.isFinite(this.wait.x) ? this.wait : null;
    const at = x.waves ?? x;
    const from = { x: at.x, y: terrainHeight(at.x, at.z) + 1.8, z: at.z };
    let best: { x: number; z: number; d: number } | null = null;
    for (const r of [4, 7, 10, 13])
      for (let a = 0; a < 2 * Math.PI; a += Math.PI / 8) {
        const px = x.x + Math.sin(a) * r;
        const pz = x.z - Math.cos(a) * r;
        if (!inWorld(px, pz, 3)) continue;
        const g = terrainHeight(px, pz);
        if (groundAt(px, pz, 0.4, g + 0.3) > g + 0.3 || [0.3, 1.0, 1.6].some((h) => solidAt(px, g + h, pz))) continue;
        if (los(from, { x: px, y: g + 1.1, z: pz })) continue;
        const route = findPath(x.x, x.z, px, pz);
        if (!route) continue;
        if (!best || r < best.d) best = { x: px, z: pz, d: r };
      }
    this.wait = best ? { id: x.id, x: best.x, z: best.z } : { id: x.id, x: NaN, z: NaN };
    return Number.isFinite(this.wait.x) ? this.wait : null;
  }

  /**
   * On its way out, with no robot that is fighting it in sight (so none sees it either) and
   * no robot it has not dealt with standing in the way: slip off toward the exit rather than
   * go back into the fight.
   */
  private slipAway(s: State, live: Enemy[], inSight: (e: Enemy) => boolean): boolean {
    const p = s.player;
    if (this.retreat && dist2d(this.retreat, p.pos) > 1.5) return false;
    // Within 50 m, `inSight` is the same line of sight as a fresh cast (its range is 60 m).
    return !live.some((e) => e.aware === "engaged" && dist2d(e.pos, p.pos) < 50 && inSight(e));
  }

  /**
   * Open low ground a glide's length away, as far as can be from the robots fighting it:
   * the way a player would pick where to leap to. Open means no building within a couple
   * of metres of it or tall under the way, so it comes down on the ground it plans on, not on
   * a roof or into a stairwell (it does not take stairs), and on the ground joined to the rest
   * of the world (hunt.ts), not a shelf walled in by slopes it could not walk off.
   */
  private escapeSpot(s: State, from: Enemy[]): { x: number; z: number } | null {
    const p = s.player;
    const reach = ULT.glide * 3;
    let best: { x: number; z: number } | null = null;
    let bestScore = -Infinity;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const x = p.pos.x + Math.cos(a) * reach;
      const z = p.pos.z + Math.sin(a) * reach;
      if (offLowGround(x, z) || offshore(x, z) > -12 || !onMainGround(x, z)) continue;
      const t = terrainHeight(x, z);
      if (ceilingAt(x, z, 2, t + 40, t) < Infinity || groundAt(x, z, 2, t + 40) > t + 0.5) continue;
      // Nothing tall under the way there either: the glide may run out of height over it.
      let clear = true;
      for (let k = 2; k < reach && clear; k += 2) {
        const cx = p.pos.x + Math.cos(a) * k;
        const cz = p.pos.z + Math.sin(a) * k;
        const ct = terrainHeight(cx, cz);
        clear = groundAt(cx, cz, 1.5, ct + 40) <= ct + 3;
      }
      if (!clear) continue;
      const score = Math.min(...from.map((e) => hypot2(e.pos.x - x, e.pos.z - z)));
      if (score > bestScore) {
        bestScore = score;
        best = { x, z };
      }
    }
    return best;
  }

  /**
   * The way home, in the region it started in: the region's craft, called and held for. In the
   * home region beginners, and anyone while the titan stands by the dropship's pad or the raiders
   * are in, walk back to the camp's yard instead.
   */
  private exit(s: State): Way {
    const region = regionOf(s.region);
    const craft = EXTRACTS.find((x) => x.id === region.exits[0])!;
    if (!region.home) return craft;
    // The dropship lands by the titan: only a bot that has beaten it goes there.
    const titanUp = s.enemies.some((e) => e.kind === "titan");
    return this.skill.name === "beginner" || titanUp || this.raidersIn ? HOME_WAY : craft;
  }

  /** The seconds left on the call of the craft it leaves by: -1 not called (or it walks home), 0 landed. */
  private called(s: State): number {
    const x = this.exit(s);
    return x.id === "home" ? -1 : callLeft(s, x.id);
  }

  /**
   * A standable spot 9-13 m from the robot, behind it or to its side, that sees
   * its body and is reachable on foot by a route mostly out of its squad's sight.
   * The shortest and least exposed route wins.
   */
  private flankSpot(s: State, tgt: Enemy): { x: number; z: number } | null {
    // Everyone fighting it: the spot sees the target and no one else, and the way there stays out of their sight.
    const watchers = s.enemies.filter((e) => e.squad === tgt.squad || (e.aware === "engaged" && dist2d(e.pos, this.from) < 60));
    const others = watchers.filter((e) => e !== tgt);
    let best: { x: number; z: number; cost: number } | null = null;
    for (let off = 1.6; off <= 2 * Math.PI - 1.6 + 1e-6; off += 0.3)
      for (const r of [7, 10, 14]) {
        const a = tgt.yaw + off;
        const x = tgt.pos.x + Math.sin(a) * r;
        const z = tgt.pos.z - Math.cos(a) * r;
        if (!inWorld(x, z, 3)) continue;
        const g = terrainHeight(x, z);
        if (groundAt(x, z, 0.4, g + 0.3) > g + 0.3 || [0.3, 1.0, 1.6].some((h) => solidAt(x, g + h, z))) continue;
        if (!los({ x, y: g + 1.6, z }, bodyCenter(tgt))) continue;
        if (others.some((w) => los(muzzleOf(w), { x, y: g + 1.1, z }))) continue;
        const route = this.route(x, z);
        if (!route || route.len > 45) continue;
        // Walking the route in their sight would only turn them round: prefer hidden routes.
        const exposed = route.samples.filter((q) => watchers.some((w) => los({ x: q.x, y: terrainHeight(q.x, q.z) + 1.4, z: q.z }, bodyCenter(w)))).length / Math.max(1, route.samples.length);
        const cost = route.len * (1 + exposed * 4);
        if (exposed < 0.3 && (!best || cost < best.cost)) best = { x, z, cost };
      }
    return best ? { x: best.x, z: best.z } : null;
  }

  private angle: { id: number; until: number; x: number; z: number } | null = null;

  /**
   * The nearest ground spot (by route) within 55 m of a robot up high that sees its body:
   * a tall deck's guard is seen only from well back.
   */
  private angleSpot(tgt: Enemy): { x: number; z: number } | null {
    const spots: { x: number; z: number; n: number; crow: number }[] = [];
    for (let r = 10; r <= 55; r += 5)
      for (let a = 0; a < 2 * Math.PI; a += Math.PI / 12) {
        const x = tgt.pos.x + Math.sin(a) * r;
        const z = tgt.pos.z - Math.cos(a) * r;
        if (!inWorld(x, z, 3)) continue;
        const g = terrainHeight(x, z);
        if (groundAt(x, z, 0.4, g + 0.3) > g + 0.3 || [0.3, 1.0, 1.6].some((h) => solidAt(x, g + h, z))) continue;
        if (!los({ x, y: g + 1.6, z }, bodyCenter(tgt))) continue;
        spots.push({ x, z, n: spots.length, crow: dist2d(this.from, { x, z }) });
      }
    // The shortest walk, the first such spot between equals. A walk is no shorter than the
    // straight line, so spots are tried nearest first and none further than the best walk is.
    let best: { x: number; z: number; n: number; len: number } | null = null;
    for (const c of spots.sort((a, b) => a.crow - b.crow || a.n - b.n)) {
      if (c.crow >= 90 || (best && c.crow > best.len)) break;
      const route = this.route(c.x, c.z);
      if (route && route.len < 90 && (!best || route.len < best.len || (route.len === best.len && c.n < best.n))) best = { x: c.x, z: c.z, n: c.n, len: route.len };
    }
    return best && { x: best.x, z: best.z };
  }

  /** Open ground under open sky 25-40 m from a robot up high, on the bot's side of it, that it can walk to. */
  private backOff(tgt: Enemy): { x: number; z: number } | null {
    const away = Math.atan2(this.from.x - tgt.pos.x, -(this.from.z - tgt.pos.z));
    for (const r of [32, 25, 40])
      for (const da of [0, 0.5, -0.5, 1, -1, 1.6, -1.6]) {
        const a = away + da;
        const x = tgt.pos.x + Math.sin(a) * r;
        const z = tgt.pos.z - Math.cos(a) * r;
        if (!inWorld(x, z, 3)) continue;
        const g = terrainHeight(x, z);
        if (groundAt(x, z, 0.4, g + 0.3) > g + 0.3 || [0.3, 1.0, 1.6].some((h) => solidAt(x, g + h, z))) continue;
        if (ceilingAt(x, z, 0.4, g + 60, g) < Infinity) continue; // indoors: the robot would never see it
        const route = this.route(x, z);
        if (route && route.len < 90) return { x, z };
      }
    return null;
  }

  /**
   * A standable spot at one of `radii` metres that none of `watchers` can see (crouched when
   * `low`), reachable on foot within `maxRoute` metres. A quick duck takes the nearest; backing
   * off favours a way there that stays out of their sight, and spots further from them.
   */
  private coverSpot(watchers: Enemy[], radii: number[], maxRoute: number, low: boolean): { x: number; z: number } | null {
    let best: { x: number; z: number; score: number } | null = null;
    for (const r of radii)
      for (let a = 0; a < 2 * Math.PI; a += Math.PI / 6) {
        const x = this.from.x + Math.sin(a) * r;
        const z = this.from.z - Math.cos(a) * r;
        if (!inWorld(x, z, 3)) continue;
        const g = terrainHeight(x, z);
        if (groundAt(x, z, 0.4, g + 0.3) > g + 0.3 || [0.3, 1.0, 1.6].some((h) => solidAt(x, g + h, z))) continue;
        const at = { x, y: g + (low ? 0.75 : 1.5), z };
        if (watchers.some((w) => los(muzzleOf(w), at))) continue;
        const route = this.route(x, z);
        if (!route || route.len > maxRoute) continue;
        let score = route.len;
        if (!low) {
          const seen = route.samples.filter((q) => watchers.some((w) => los(muzzleOf(w), { x: q.x, y: terrainHeight(q.x, q.z) + 1.1, z: q.z }))).length;
          score = route.len * (1 + (4 * seen) / Math.max(1, route.samples.length)) - 0.5 * Math.min(...watchers.map((w) => dist2d(w.pos, at)));
        }
        if (!best || score < best.score) best = { x, z, score };
      }
    return best && { x: best.x, z: best.z };
  }

  /**
   * A spot within a few metres from which the bot, standing, sees the robot's body, and which
   * hides its chest from the robot when it crouches: low cover to shoot over and duck behind.
   */
  private postSpot(tgt: Enemy, pref: number): { x: number; z: number } | null {
    let best: { x: number; z: number; score: number } | null = null;
    for (const r of [0, 1.5, 3, 4.5, 6])
      for (let a = 0; a < 2 * Math.PI; a += r ? Math.PI / 6 : 7) {
        const x = this.from.x + Math.sin(a) * r;
        const z = this.from.z - Math.cos(a) * r;
        if (!inWorld(x, z, 3)) continue;
        const g = terrainHeight(x, z);
        if (groundAt(x, z, 0.4, g + 0.3) > g + 0.3 || [0.3, 1.0, 1.6].some((h) => solidAt(x, g + h, z))) continue;
        if (!los({ x, y: g + PLAYER.eye, z }, bodyCenter(tgt))) continue;
        if (los(muzzleOf(tgt), { x, y: g + 0.75, z })) continue;
        const route = r ? this.route(x, z) : { len: 0, samples: [] };
        if (!route || route.len > 8) continue;
        const score = route.len + Math.abs(dist2d({ x, z }, tgt.pos) - pref) * 0.3;
        if (!best || score < best.score) best = { x, z, score };
      }
    return best && { x: best.x, z: best.z };
  }

  /** The nearest standable spot within 10 m that no member of the robot's squad can see. */
  private hideSpot(s: State, tgt: Enemy): { x: number; z: number } | null {
    const watchers = s.enemies.filter((e) => e.squad === tgt.squad || (e.aware === "engaged" && dist2d(e.pos, this.from) < 60));
    let best: { x: number; z: number; len: number } | null = null;
    for (const r of [3, 5, 7, 10])
      for (let a = 0; a < 2 * Math.PI; a += Math.PI / 6) {
        const x = this.from.x + Math.sin(a) * r;
        const z = this.from.z - Math.cos(a) * r;
        if (!inWorld(x, z, 3)) continue;
        const g = terrainHeight(x, z);
        if (groundAt(x, z, 0.4, g + 0.3) > g + 0.3 || [0.3, 1.0, 1.6].some((h) => solidAt(x, g + h, z))) continue;
        if (watchers.some((w) => los(bodyCenter(w), { x, y: g + 1.5, z }))) continue;
        const route = this.route(x, z);
        if (!route || route.len > 16) continue;
        if (!best || route.len < best.len) best = { x, z, len: route.len };
      }
    return best && { x: best.x, z: best.z };
  }

  private from = { x: 0, z: 0 };

  /** Path on foot from where the bot stands to (x, z): its length and points every 2 m along it. */
  private route(x: number, z: number): { len: number; samples: { x: number; z: number }[] } | null {
    const pts = findPath(this.from.x, this.from.z, x, z);
    if (!pts) return null;
    let len = 0;
    let prev = this.from;
    const samples: { x: number; z: number }[] = [];
    for (const q of pts) {
      const seg = hypot2(q.x - prev.x, q.z - prev.z);
      for (let d = 2; d < seg; d += 2) samples.push({ x: prev.x + ((q.x - prev.x) * d) / seg, z: prev.z + ((q.z - prev.z) * d) / seg });
      len += seg;
      prev = q;
    }
    return { len, samples };
  }

  /**
   * Whether the path in hand no longer serves for `goal`. The rest of a shortest path from a
   * point on it is a shortest path from there, so while the bot walks it toward the same goal
   * round the same ground, a new search would find the way it holds. It plans again when the
   * goal moved, the ground to go round moved, came or went, the next waypoint is out of a
   * straight walk (pushed off the way in a fight), or the bot has come no nearer the next
   * waypoint for 2 s (held up by something the grid does not know); an unreachable goal is
   * tried again every 2 s.
   */
  private replan(pos: { x: number; z: number }, goal: { x: number; z: number }): boolean {
    if (dist2d(goal, this.pathGoal) > 3) return true;
    const a = this.avoid;
    const b = this.pathAvoid;
    if (!a !== !b || (a && b && dist2d(a, b) > 1)) return true;
    const next = this.path[0];
    if (!next) return this.pathT <= 0;
    // Not at once: a waypoint just round a corner from where it was planned is out of a
    // straight walk for a step or two.
    if (!clearLine(pos.x, pos.z, next.x, next.z)) return this.pathT <= 1.5;
    const d = dist2d(next, pos);
    if (d < this.pathNear - 1) {
      this.pathNear = d;
      this.pathT = 2;
    }
    return this.pathT <= 0;
  }

  /**
   * The point to walk toward on the way to `goal`: the goal itself when the way is
   * clear, otherwise the next waypoint of a ground path around walls.
   */
  private via(s: State, goal: { x: number; z: number }): { x: number; z: number } {
    const p = s.player;
    // A fight moves the bot without a path (strafing, closing in on a robot it sees): coming
    // back to a path after a tick or more without one, it plans afresh rather than walk back
    // to a waypoint it has left behind.
    const resumed = s.time - this.viaAt > TICK * 1.5;
    this.viaAt = s.time;
    // Up on a roof or platform the ground grid does not apply: walk straight (and drop off).
    // The low steps of a flight up from the ground still count as the ground.
    if ((p.onGround && !nearGround(p.pos)) || (clearLine(p.pos.x, p.pos.z, goal.x, goal.z) && !(this.avoid && segmentNear(p.pos, goal, this.avoid)))) {
      this.path = [];
      return goal;
    }
    this.pathT -= TICK;
    if (resumed || this.replan(p.pos, goal)) {
      this.path = findPath(p.pos.x, p.pos.z, goal.x, goal.z, this.avoid) ?? [];
      this.pathGoal = { ...goal };
      this.pathAvoid = this.avoid && { x: this.avoid.x, z: this.avoid.z };
      this.pathT = 2;
      this.pathNear = this.path.length ? dist2d(this.path[0], p.pos) : Infinity;
    }
    // A waypoint is a corner the path turns round a closed cell at: passed 0.8 m short of it,
    // the walk on to the next one can cut across that cell (a lip of cliff the sim pushes the
    // body back down off, to be planned up again, over and over). Short of it, it is passed
    // only once the way on is clear from where the bot stands.
    while (this.path.length > 1) {
      const d = dist2d(this.path[0], p.pos);
      if (d >= 0.8 || (d > 0.2 && !clearLine(p.pos.x, p.pos.z, this.path[1].x, this.path[1].z))) break;
      this.path.shift();
      this.pathNear = Infinity;
    }
    return this.path[0] ?? goal;
  }

  /**
   * The slot a found weapon goes into: the worse of the two, but never the scoped rifle,
   * which the bot keeps for its opening shots.
   */
  private spareSlot(s: State): number {
    const [a, b] = s.player.weapons;
    if (a?.kind === "talon" && b) return 1;
    if (b?.kind === "talon" && a) return 0;
    return (a ? a.rarity : -1) <= (b ? b.rarity : -1) ? 0 : 1;
  }

  /** Unopened bins and better weapons nearby, when nothing is shooting. */
  private lootGoal(s: State): { x: number; z: number; weapon?: true } | null {
    const p = s.player;
    const spare = p.weapons[this.spareSlot(s)];
    const worst = spare ? spare.rarity : -1;
    // Skip anything above our floor (roofs, platforms) and anything we failed to reach for 10 s.
    // Only things on the terrain: the bot plans on the ground and does not climb to floors or roofs.
    const reachable = (c: { x: number; z: number; y?: number }) => (c.y ?? 0) < terrainHeight(c.x, c.z) + 0.6 && !this.skip.has(`${Math.round(c.x)},${Math.round(c.z)}`);

    // The thing it is after keeps a longer reach: one near the edge whose way round leads off
    // first (down a ramp to the tier below) drops out of reach a few steps along it, and the bot
    // turns back for the POI until it is in reach again, round and round. The 10 s it is given
    // below still bounds the detour.
    // Its key is made only for a thing between the two reaches, the one distance it decides.
    const reach = (c: { x: number; z: number }, r: number) => {
      const d = dist2d(c, p.pos);
      return d < r || (d < r * 2.5 && `${Math.round(c.x)},${Math.round(c.z)}` === this.lootKey);
    };
    const cands: { x: number; z: number; d: number; weapon?: true; care?: true }[] = [];
    for (const b of s.bins) if (!b.open && reach(b, 26) && reachable(b)) cands.push({ x: b.x, z: b.z, d: dist2d(b, p.pos) });
    if (s.care && s.care.landed && !s.care.open) cands.push({ x: s.care.x, z: s.care.z, d: dist2d(s.care, p.pos), care: true });
    for (const l of s.loot) {
      if (l.age < 0.6 || !reach(l.pos, 22) || !reachable(l.pos)) continue;
      if (l.kind === "weapon" && l.weapon && l.rarity > worst) cands.push({ x: l.pos.x, z: l.pos.z, d: dist2d(l.pos, p.pos), weapon: true });
      if (l.kind === "armor" && l.rarity > p.armor) cands.push({ x: l.pos.x, z: l.pos.z, d: dist2d(l.pos, p.pos) });
      if (l.kind === "heal" && l.heal && p.heals[l.heal] < HEALS[l.heal].max) cands.push({ x: l.pos.x, z: l.pos.z, d: dist2d(l.pos, p.pos) });
      // A valuable the bag can take, or one worth throwing cheaper things out for.
      if (l.kind === "valuable" && l.valuable && makeRoom(p.haul, l.valuable)) cands.push({ x: l.pos.x, z: l.pos.z, d: dist2d(l.pos, p.pos) });
    }
    const best = cands.sort((a, b) => a.d - b.d)[0] ?? null;
    // A thing at the edge of its reach whose way round leads off first drops out of reach and
    // comes back again, the goal flipping to the POI and back every few steps: its time is
    // kept while nothing else is wanted, so it is still given up on after 10 s of trying.
    if (!best) return null;
    const k = `${Math.round(best.x)},${Math.round(best.z)}`;
    if (k !== this.lootKey) {
      // Near as the crow flies is not near on foot: a bin on the tier below a ledge is a walk
      // down the ramp and back. One that far round is let be, as a player would.
      // The care package is gone for from anywhere: it is what the bot came for, not a bin on the way.
      if (!best.care && onTerrain(p.pos) && !clearLine(p.pos.x, p.pos.z, best.x, best.z)) {
        const way = findPath(p.pos.x, p.pos.z, best.x, best.z, this.avoid);
        let len = 0;
        let at: { x: number; z: number } = p.pos;
        for (const q of way ?? []) {
          len += dist2d(q, at);
          at = q;
        }
        if (!way || len > 45) {
          this.skip.add(k);
          return null;
        }
      }
      this.lootKey = k;
      this.lootT = 0;
    } else if ((this.lootT += TICK) > 10) this.skip.add(k);
    return best;
  }
}
