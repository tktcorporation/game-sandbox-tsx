import { spawnEnemy } from "./sim/enemies";
import { islandDay } from "./meta/days";
import { AWARE, PLAYER, TICK, VALUABLES, WEAPONS, type EnemyKind } from "./sim/config";
import { Bot, SKILLS } from "./sim/bot";
import { collide, dist2d, groundAt } from "./sim/geom";
import { huntSpot } from "./sim/objective";
import { terrainHeight } from "./sim/terrain";
import { callLeft, starterKit, idleInput, newRun, type GameEvent, type Input, type Kit, type State } from "./sim/state";
import { CAMP, DEPOTS, entryOf, FRAMES, HOME_REGION, NODES, nodeIndex, POIS, poiIndex, poiRegion, QUARRY_EXITS, regionHere, ZIPS, type CampSpot, type PoiId, type RegionId, type StationId } from "./sim/map";
import { grabZip } from "./sim/zips";
import { POI_AT } from "./sim/areas";
import { capturedIds, frontNodes, garrisonOf, takeNode, useCore } from "./sim/front";
import { isAiOwner } from "./sim/holds";
import { atRisk, battleMarks, departNow, landNow, lostToRaiders, marchSquad, nodePoint, placeBattleSquad, warmLinks } from "./sim/battle";
import { campSpotAt, newCamp, outOfCamp, stepCamp, walkOut } from "./sim/camp";
import { analyse, goalKind, goalProgress, needsOrganize, settle, settleSortie, type Profile, type Settlement } from "./meta/profile";
import { leagueChanged, rivalTrophiesLookup, TROPHY, trophiesTable } from "./meta/trophies";
import { Organize } from "./view/organize";
import { goalTags, poisWith, pouchSlots } from "./meta/hideout";
import { MOD, MODS, RAIDERS, type ModKind } from "./sim/config";
import { departDepots, holds, islandHolds } from "./meta/island";
import { rootingLeft } from "./meta/rooting";
import { nodeRow } from "./view/row";
import { bodyCenter, eyePos, fireRay } from "./sim/combat";
import { loadProfile, saveProfile } from "./meta/storage";
import { postRaidSummary } from "./post-raid-summary";
import { aiSalt, awayAhead, awayFor, warmAway, lossesFor, type AwayLive, raidersFor, reportRaid, neighboursFor, neighboursOnMap, syncOwn, takeReport, takeSync, useAi } from "./island-net";
import { loadIdentity } from "./meta/identity";
import { isIslandProtected } from "./meta/outer-guard";
import { logLine, type IslandLogEntry } from "./meta/island-sync";
import { Hub, revengeFor, type Launch } from "./view/hub";
import { CampView } from "./view/camp";
import { DepartPicker } from "./view/depart";
import { MpHowto } from "./view/mp-howto";
import { resetMpHowtoSeen, shouldShowMpHowto } from "./meta/mp-howto";
import { step } from "./sim/step";
import { hurtAlly, placeAlly } from "./sim/ally";
import { haulAndSentWorth } from "./sim/results";
import { bagLoad } from "./sim/world";
import { getMixer, preferLowPower, savedMusic, savedVolume, setMusicVolume, setVolume, unlock, type Mixer } from "./view/audio";
import { Music, type Mood } from "./view/music";
import { sfx } from "./view/sfx";
import { Soundscape } from "./view/soundscape";
import { setupSoundCheck } from "./view/soundcheck";
import { rewardChips, starPips } from "./view/goals";
import { aiLabel, attackGoal, awaySheetParts, goalIsAt, incomeLine, jumpHome, landedIn, newsIncursion, PHRASE, raidStarsLine, TERM } from "./view/copy";
import { JumpSheet } from "./view/jump";
import { AwayWatch } from "./view/away-watch";
import { jumpBack, jumpOut } from "./sim/jump";
import { sortieStart, type SortieTarget } from "./meta/sortie";
import { Hud, setRevenge } from "./view/hud";
import { sightZoom, World } from "./view/world";
import { Governor, loadChoice, pickTier, QUALITY, saveChoice, type Level, type QualityChoice, type Tier } from "./view/quality";
import { blockPageGestures, setupTouch } from "./touch";
import { BIND, bound, keysHtml, type Action } from "./view/keys";
import "./style.css";

/*
 * Wiring: keyboard and mouse become Input, a fixed 1/60 s loop steps the sim,
 * and each tick's events go to the 3D view, the HUD and the speakers.
 */

const $ = (id: string) => document.getElementById(id)!;
const stage = $("stage");
/** Phones and tablets: touch controls, stronger aim pull, lighter rendering. */
let touchMode = matchMedia("(pointer: coarse)").matches;
/** The tier the device starts on when the choice is automatic, from what the browser tells of it. */
const deviceTier = pickTier({
  coarse: touchMode,
  cores: navigator.hardwareConcurrency || undefined,
  memory: (navigator as Navigator & { deviceMemory?: number }).deviceMemory,
  pixels: screen.width * screen.height * devicePixelRatio ** 2,
});
let quality: QualityChoice = loadChoice(location.search);
const startTier = quality === "auto" ? deviceTier : quality;
const world = new World(stage, { tier: startTier, ratio: Math.min(devicePixelRatio, QUALITY[startTier].maxRatio) });
/**
 * Moves the drawing between the quality ladder's levels by the frame times of a raid under way.
 * A tier the player chose stays; only its resolution moves.
 */
let governor = new Governor(startTier, devicePixelRatio, quality !== "auto");
/**
 * Under a browser driver (the shots gate) the governor stays put: what a screenshot shows must not
 * depend on how fast the machine happened to draw.
 */
const automated = navigator.webdriver;
function applyLevel(l: Level) {
  if (l.tier !== world.tier) world.setTier(l.tier);
  world.setRatio(l.ratio);
}
const hud = new Hud();
const organize = new Organize();

let state: State = newRun(Date.now() & 0xffff);
/** A raid is under way. */
let running = false;
/** The player is in the camp between raids (`state` is the camp's). */
let camping = false;
/** A fade to a raid start away from the gate is under way. */
let fading = false;
let paused = false;
let manual = false; // automation drives time through advanceTime()
/** Automation stepped without drawing: the frame loop leaves the canvas as automation last drew it. */
let quiet = false;
let bot: Bot | null = null;
let acc = 0;
let hitstop = 0;
let slowmo = 0;
let prevCrouch = false;
let sens = 1;

// --- input
const keys = new Set<string>();
const edges = new Set<string>();
const look = { x: 0, y: 0 };
const stick = { x: 0, z: 0 };
let fire = false;
let ads = false;
/** F's switched-on aim in the toggle mode, kept apart so the right button held and released does not undo it. */
let adsLatch = false;
type AdsMode = "hold" | "toggle";
const ADS_KEY = "ringfall-ads-mode";
function loadAdsMode(): AdsMode {
  try {
    return localStorage.getItem(ADS_KEY) === "toggle" ? "toggle" : "hold";
  } catch {
    // Storage blocked (a private window): held, like the right button.
    return "hold";
  }
}
function saveAdsMode(m: AdsMode) {
  try {
    localStorage.setItem(ADS_KEY, m);
  } catch {
    // Not remembered; the choice still holds for this visit.
  }
}
let adsMode = loadAdsMode();
/** Touch drag pixels are worth this many mouse pixels of turning. */
const TOUCH_LOOK = 2.6;

/** Also picks the light mixer: this runs before the same gesture unlocks audio. */
function enableTouch() {
  touchMode = true;
  preferLowPower(true);
  document.body.classList.add("touch");
}
if (touchMode) enableTouch();
addEventListener("pointerdown", (e) => e.pointerType === "touch" && !touchMode && enableTouch());
blockPageGestures();
const fingers = setupTouch({
  move: stick,
  look: (dx, dy) => {
    look.x += dx * TOUCH_LOOK * sens;
    look.y += dy * TOUCH_LOOK * sens;
  },
  press: (code) => edges.add(code),
  hold: (code, on) => (on ? keys.add(code) : keys.delete(code)),
  fire: (on) => (fire = on && running && !paused),
  toggleAds: () => (ads = !ads),
  map: () => {
    if (running) hud.toggleMap();
  },
  peek: (on) => peekBag(on),
});
// The pause button sits on the open map on a phone (see .map-buttons).
$("map-pause").addEventListener("click", () => {
  hud.toggleMap(false);
  setPaused(true);
});

/** The bag shown while Tab (or the bag button) is held: the game runs on under it. */
function peekBag(on: boolean) {
  on &&= running;
  if (on === hud.bag.peeking) return;
  hud.bag.peek(on);
  if (on) sfx.bagPeek();
}

addEventListener("keydown", (e) => {
  if (e.repeat) return;
  // Typing in a field (the factory's island code) is text, not the game's keys; Esc still closes the panel.
  if (hub.station && (e.target as HTMLElement | null)?.tagName === "INPUT" && (e.target as HTMLInputElement).type === "text" && e.code !== "Escape") return;
  // 初回マルチ案内: Enter / Esc で次へ（最後で閉じる）.
  if (mpHowto.open) {
    if (e.code === "Enter" || e.code === "NumpadEnter" || e.code === "Escape" || e.code === "Space" || e.code === "KeyE") {
      ($("mp-howto-next") as HTMLButtonElement).click();
      e.preventDefault();
    }
    return;
  }
  // The departure's check: Enter (or the use key) goes, Esc turns back.
  if (departing) {
    if (e.code === "Enter" || e.code === "NumpadEnter" || e.code === "KeyE") answerDepart(true);
    else if (e.code === "Escape" || e.code === "Backspace") answerDepart(false);
    // The arrows (and A / D) step the start chosen.
    else if (["ArrowRight", "ArrowDown", "KeyD"].includes(e.code)) picker.cycle(1);
    else if (["ArrowLeft", "ArrowUp", "KeyA"].includes(e.code)) picker.cycle(-1);
    e.preventDefault();
    return;
  }
  // The core's sortie sheet: 1 to 3 choose a player, Esc goes back to the raid.
  if (jumpSheet.key(e.code)) {
    e.preventDefault();
    return;
  }
  // Esc closes 倉庫の整理 mid-way (it reopens until 確定); pending stays saved.
  if (e.code === "Escape" && organize.open) {
    organize.hide();
    return;
  }
  // Esc closes a camp station's panel (the pointer is already free while one is open).
  if (e.code === "Escape" && hub.station) {
    hub.close();
    return;
  }
  // Esc pauses whether or not the browser freed the pointer for it (a sandboxed frame never locks it,
  // and some do not free it on Esc): the open map closes first, and paused, Esc goes back into the
  // game. The Esc that freed the pointer has paused already (pointerlockchange) and goes no further.
  if (e.code === "Escape" && performance.now() - unlockedAt > 400 && (running || camping)) {
    if ($("hud").classList.contains("map-open")) hud.toggleMap(false);
    else if (paused) $("resume").click();
    else {
      setPaused(true);
      if (paused && document.pointerLockElement) document.exitPointerLock();
    }
    e.preventDefault();
    return;
  }
  // F aims on its own key, for trackpads that cannot hold the right button while clicking to fire.
  if (bound("aim", e.code) && adsMode === "toggle" && running && !paused) adsLatch = !adsLatch;
  // The map opens over the game straight from the key, whoever is at the controls.
  if (bound("map", e.code) && running) hud.toggleMap();
  if (bound("mapView", e.code) && running) hud.toggleMapView();
  if (bound("ping", e.code) && running && !paused) dropLookPing();
  if (bound("bag", e.code)) peekBag(true);
  keys.add(e.code);
  edges.add(e.code);
  if (bound("jump", e.code) || bound("crouch", e.code) || bound("bag", e.code)) e.preventDefault();
});
addEventListener("keyup", (e) => {
  keys.delete(e.code);
  if (bound("bag", e.code)) peekBag(false);
});
/**
 * Pointer lock was refused or is missing (a sandboxed frame, an old browser): the
 * view then follows plain mouse movement over the page instead of locking the cursor.
 */
let noLock = false;
addEventListener("mousemove", (e) => {
  if (document.pointerLockElement !== stage && !(noLock && (running || (camping && !campFrozen())) && !paused)) return;
  look.x += e.movementX;
  look.y += e.movementY;
});
addEventListener("mousedown", (e) => {
  if (!running || paused) return;
  if (bound("fire", `Mouse${e.button}`)) fire = true;
  if (bound("ads", `Mouse${e.button}`)) ads = true;
});
addEventListener("mouseup", (e) => {
  if (bound("fire", `Mouse${e.button}`)) fire = false;
  if (bound("ads", `Mouse${e.button}`)) ads = false;
});
addEventListener("wheel", () => edges.add("Wheel"), { passive: true });
addEventListener("contextmenu", (e) => e.preventDefault());
addEventListener("blur", () => {
  keys.clear();
  fire = ads = adsLatch = false;
  peekBag(false);
});

function readInput(): Input {
  const inp = idleInput();
  const held = (a: Action) => BIND[a].some((c) => keys.has(c));
  const pressed = (a: Action) => BIND[a].some((c) => edges.has(c));
  inp.moveZ = (held("forward") ? 1 : 0) - (held("back") ? 1 : 0) + stick.z;
  inp.moveX = (held("right") ? 1 : 0) - (held("left") ? 1 : 0) + stick.x;
  inp.touch = touchMode;
  // Aiming slows the view in step with the zoom, so a scope does not swing wildly.
  const pl = state.player;
  const gun = pl.weapons[pl.slot];
  const zoom = gun ? 1 - pl.ads * (1 - sightZoom(WEAPONS[gun.kind].adsFov)) : 1;
  const k = 0.0022 * sens * zoom;
  inp.lookX = look.x * k;
  inp.lookY = -look.y * k;
  look.x = look.y = 0;
  inp.fire = fire;
  inp.ads = ads || adsLatch || (adsMode === "hold" && held("aim"));
  inp.crouch = held("crouch");
  inp.jump = pressed("jump");
  inp.reload = pressed("reload");
  inp.tactical = pressed("tactical");
  inp.ult = pressed("ult");
  inp.interact = pressed("use");
  inp.cycleUse = pressed("cycleUse");
  inp.heal = pressed("heal");
  inp.swap = pressed("swap");
  inp.slot = pressed("slot1") ? 0 : pressed("slot2") ? 1 : -1;
  edges.clear();
  return inp;
}

// --- sound and feel for each event
const sound = new Soundscape();
function onEvent(e: GameEvent, s: State) {
  if (e.t === "sortieOut") return offerJump(e.node);
  // A sortie from a core ends back at that core: the raid of the island is settled when it ends itself.
  if (e.t === "done" && parked) return endJump(s);
  hud.event(e, s);
  sound.event(e, s);
  if (e.t === "coreTaken") music?.music.phrase("capture");
  if (e.t === "done") {
    // Settle and save at once; only the results screen waits for the moment to play out.
    knownBefore = [...hub.profile.known];
    analysed = null;
    const before = hub.profile;
    // The results compare with the profile as the raid set out, before any sortie from its cores was settled.
    profileBefore = jumpBefore ?? before;
    jumpBefore = null;
    const settled = withJumps(settle(before, s, rivalTrophiesLookup(before.trophies ?? TROPHY.start, trophiesTable(neighboursFor(before)))));
    settlement = settled;
    hub.reload(settled.profile);
    saveProfile(hub.profile);
    // 実プレイヤーのお隣への短いレイド: 保留中の勝敗報告を同期時に送信（失敗時は再試行）。
    postRaidSummary(settled, s);
    // A sortie on another player's holding tells their island how it ended (they hear of it in 島の知らせ).
    if (s.sortie && !isAiOwner(s.sortie.owner)) void reportRaid(s.sortie.owner, NODES[s.sortie.node].id, capturedIds(s).includes(NODES[s.sortie.node].id), settled.trophies?.stars, settled.trophies?.gained, s.replay);
    syncIsland(settled.profile, s);
    // The AI players' attacks on the holdings while the raid ran (real time): on the results and the signal station.
    // The holdings the raid's battle lost went to AI players (決定 B), then their attacks while the raid ran (real time).
    // They are fought first (island-net.ts `awayAhead()`), off the page's thread, while the raid's end plays out;
    // the results wait for them, and a sheet shows them coming in should they take longer.
    const now = Date.now();
    const lost = s.battle ? lostToRaiders(s.battle, s.nodes) : null;
    const from = lost ? lossesFor(hub.profile, lost, now).profile : hub.profile;
    awayWatch.begin(from);
    let waited = false;
    let fought = false;
    // Once all are fought the results come, at once where the sheet never came up, else when the player closes it.
    const go = () => {
      if (!waited || !fought) return;
      awayWatch.finish(finish, !!bot);
    };
    // A fight that failed ahead is fought again by awayFor() itself, so the results never wait on it for good.
    void awayAhead(from, now, before, awayLive(false)).catch(() => 0).then(() => {
      // Read again as the profile now stands: the island's sync may have answered meanwhile.
      const inRaid = lost ? lossesFor(hub.profile, lost, now) : null;
      settleAway(inRaid, awayFor(inRaid?.profile ?? hub.profile, now, before));
      fought = true;
      go();
    });
    setTimeout(
      () => {
        waited = true;
        if (!fought) awayWatch.show();
        go();
      },
      s.outcome === "extracted" ? 1400 : 2400,
    );
  }
}

/** The AI players' attacks while the raid ran, taken into the profile and the raid's results. */
function settleAway(inRaid: ReturnType<typeof lossesFor> | null, meanwhile: ReturnType<typeof awayFor>) {
  const away = hub.takeAway({ ...meanwhile, news: [...(inRaid?.news ?? []), ...meanwhile.news], lost: (inRaid?.lost ?? 0) + meanwhile.lost });
  if (away && settlement) {
    const t = settlement.trophies;
    const beforeTrop = t?.before ?? away.before;
    const league = leagueChanged(beforeTrop, away.after);
    settlement = {
      ...settlement,
      profile: hub.profile,
      trophies: {
        before: beforeTrop,
        after: away.after,
        gained: t?.gained ?? 0,
        lost: (t?.lost ?? 0) + away.lost,
        ...(t?.failed ? { failed: t.failed } : {}),
        defended: (t?.defended ?? 0) + away.defended,
        ...(t?.stars !== undefined ? { stars: t.stars } : {}),
      },
      ...(league ? { league } : { league: undefined }),
    };
  }
  // 拠点の収入 the holdings made by the clock, collected as the player comes home (meta/income.ts).
  const made = hub.collectIncome();
  if (settlement) settlement = { ...settlement, profile: hub.profile, income: (settlement.income ?? 0) + made };
  aiNews = away?.lines ?? [];
  // Whatever the island's sync brought in meanwhile stays after them.
  islandNews = [...aiNews, ...islandNews];
}

/** The sheet of the attacks as they are fought; `show`, put it up as the first sets off. */
const awayWatch = new AwayWatch();
const awayLive = (show: boolean): AwayLive => ({
  start: (k, a) => {
    awayWatch.start(k, a);
    if (show) awayWatch.show();
  },
  now: (k, x) => awayWatch.now(k, x),
  done: (k, o) => awayWatch.done(k, o),
});

/** The raid of the island, waiting as it stands while a sortie from one of its cores is played (sim/jump.ts). */
let parked: State | null = null;
/** What the sorties from this raid's cores won (`settleSortie()`), for its results. */
let jumpWon: Settlement[] = [];
/** The profile before the first of this raid's sorties was settled, for its results. */
let jumpBefore: Profile | null = null;
const jumpSheet = new JumpSheet((t) => {
  paused = false;
  if (t) goJump(t);
  else if (!touchMode && !bot && !manual) lock();
});

/** The use key at a core other players hold too: the raid waits while the player chooses whom to attack. */
function offerJump(node: number) {
  if (parked || state.phase !== "play" || bot) return;
  const targets = hub.jumpTargets(NODES[node].id);
  if (!targets.length) return;
  paused = true;
  fire = ads = adsLatch = false;
  jumpSheet.show(NODES[node].name, targets);
  if (document.pointerLockElement === stage) document.exitPointerLock();
}

/** Shows the run now played from its start: the view's robots, loot and sounds are the other run's. */
function showRun() {
  world.reset();
  sound.reset();
  world.prebuild([state.player.pos]);
  acc = hitstop = slowmo = 0;
}

/** Sets out from the core to `t`'s same holding: the raid of the island waits, its clock standing. */
function goJump(t: SortieTarget) {
  parked = state;
  state = jumpOut(parked, sortieStart(t));
  hud.setRivalNames([]);
  hud.setJumps([]);
  showRun();
  hud.banner(attackGoal(t.title), `${TERM.relayBox}で帰る · 時間切れでも帰る`, false, 3.6);
  if (!touchMode && !bot && !manual) lock();
}

/** The sortie from a core ended: what it won is settled at once, and the player is back at the core a moment later. */
function endJump(s: State) {
  const before = hub.profile;
  jumpBefore ??= before;
  const won = settleSortie(before, s, rivalTrophiesLookup(before.trophies ?? TROPHY.start, trophiesTable(neighboursFor(before))));
  jumpWon.push(won);
  hub.update(won.profile);
  saveProfile(hub.profile);
  if (s.sortie && !isAiOwner(s.sortie.owner)) void reportRaid(s.sortie.owner, NODES[s.sortie.node].id, capturedIds(s).includes(NODES[s.sortie.node].id), won.trophies?.stars, won.trophies?.gained, s.replay);
  setTimeout(() => backFromJump(s, won), s.outcome === "extracted" ? 1400 : 2400);
}

function backFromJump(s: State, won: Settlement) {
  const island = parked;
  if (!island || state !== s) return;
  parked = null;
  const on = jumpBack(island, s);
  state = island;
  // A holding taken is no target for a while: the cores a sortie may set out from are read again.
  state.jumps = hub.jumpNodes().map((id) => nodeIndex(id));
  hud.setJumps(hub.jumpNodes());
  hud.setRivalNames(raidersFor().map((r) => [r.code, r.name] as [string, string]));
  hud.setTrophies(hub.profile.trophies ?? 0);
  showRun();
  if (!on) return onEvent({ t: "done" }, state);
  const t = won.trophies;
  const stars = t?.stars !== undefined ? raidStarsLine(t.stars, t.gained - (t.failed ?? 0)) : "";
  // 今日の星 and the box this attack filled, under the stars (the results tell them again).
  const day = won.daily ? `<span class="banner-goal"><small>${TERM.dailyStars}</small>${starPips(won.daily.stars, !!won.daily.box || won.daily.stars >= won.daily.goal)}${won.daily.box ? rewardChips(won.daily.box) : ""}</span>` : "";
  hud.banner(jumpHome(NODES[s.sortie!.node].name), stars + day, !!won.daily?.box, won.daily?.box ? 4.4 : 3.6);
}

/** `st`, the settlement of the island's raid, with what the sorties from its cores won beside it. */
function withJumps(st: Settlement): Settlement {
  const won = jumpWon;
  jumpWon = [];
  const trop = won.flatMap((w) => (w.trophies ? [w.trophies] : []));
  if (!won.length) return st;
  const sum = (f: (t: NonNullable<Settlement["trophies"]>) => number | undefined) => [...trop, ...(st.trophies ? [st.trophies] : [])].reduce((n, t) => n + (f(t) ?? 0), 0);
  const takenRival = [...won.flatMap((w) => w.takenRival ?? []), ...(st.takenRival ?? [])];
  const winBonus = won.reduce((n, w) => n + (w.winBonus ?? 0), 0) + (st.winBonus ?? 0);
  // What the sorties brought to the stash (their depots' sends, the attack's reward, what did not fit) is listed with the raid's.
  const seized = [...won.flatMap((w) => w.seized ?? []), ...(st.seized ?? [])];
  const pending = [...won.flatMap((w) => w.pending), ...st.pending];
  // 今日の星: today's count as the last attack left it, with the box if any of them reached it.
  const days = [...won.flatMap((w) => (w.daily ? [w.daily] : [])), ...(st.daily ? [st.daily] : [])];
  const box = days.find((d) => d.box)?.box;
  const daily = days.length ? { ...days[days.length - 1], ...(box ? { box } : {}) } : undefined;
  const road = [...won.flatMap((w) => w.road ?? []), ...(st.road ?? [])];
  return {
    ...st,
    home: [...won.flatMap((w) => w.home), ...st.home],
    sold: pending,
    pending,
    ...(seized.length ? { seized } : {}),
    ...(trop.length
      ? {
          trophies: {
            before: trop[0].before,
            after: st.trophies?.after ?? trop[trop.length - 1].after,
            gained: sum((t) => t.gained),
            lost: sum((t) => t.lost),
            ...(sum((t) => t.failed) > 0 ? { failed: sum((t) => t.failed) } : {}),
            stars: trop[trop.length - 1].stars,
          },
        }
      : {}),
    ...(takenRival.length ? { takenRival } : {}),
    ...(winBonus > 0 ? { winBonus } : {}),
    ...(daily ? { daily } : {}),
    ...(road.length ? { road } : {}),
  };
}

/** The island's news from the server that came in after the raid ended, for its results. */
let islandNews: string[] = [];

/** What the game's own islands brought to the raid under way, and the slots they stood in as it started (meta/ai-islands.ts); null with none. */
/** The game's own islands' news from the raid just settled, before the server's. */
let aiNews: string[] = [];
/**
 * Syncs the island with the server after a settled raid (island-net.ts): the owner's report, then
 * the log and the holds, taken into the profile as it stands when they come. Nothing waits on it;
 * news that comes in time is on the results, and all of it on the signal station. An answer that comes
 * while the next raid is under way, or after a later sync started, only clears the nodes taken
 * back it reported: the raid plays the island it started with, and the next sync reads the holds and
 * the log again.
 */
function syncIsland(p: Settlement["profile"], settled: State) {
  islandNews = [];
  aiNews = [];
  const who = loadIdentity();
  const from = who.code ? { code: who.code, name: who.name } : { code: "local", name: who.name };
  const raid = {
    // Defence stock from deposits this raid (silent; no separate "aid" verb).
    // A sortie's depot is the neighbour's: nothing left there becomes this island's stock.
    parcels: who.code && !settled.sortie ? (settled.leftParcels ?? []).map((q) => ({ poi: q.poi, kind: q.kind, from })) : [],
    takenParcels: settled.takenParcels ?? [],
  };
  void syncOwn(p, true, raid).then((r) => {
    if (!r.ok) return;
    // The next raid is under way only once a new run replaced the settled one: the results of the
    // settled raid (still `running` until finish()) take the sync whole; an answer a later sync
    // superseded takes only its report's acknowledgement (takeSync).
    if (running && state !== settled) {
      const profile = takeReport(hub.profile, r.body);
      if (profile !== hub.profile) hub.update(profile);
      return;
    }
    const { profile, news } = takeSync(hub.profile, r.body);
    if (profile !== hub.profile) hub.update(profile);
    // The sync read the neighbours again: the horizon shows them as they now stand.
    world.setNeighbours(neighboursOnMap(hub.profile).map((n) => n.slot));
    if (!news.length) return;
    hub.takeNews(news);
    islandNews = [...aiNews, ...news.map(logLine)];
    if (!$("results").hidden) hud.setNews(islandNews);
  });
}

function tick() {
  if (camping) return campTick();
  const inp = bot ? bot.input(state) : readInput();
  step(state, inp, prevCrouch);
  prevCrouch = inp.crouch;
  const feel = world.handle(state, state.events);
  hitstop = Math.max(hitstop, feel.hitstop);
  if (feel.slowmo > 0) slowmo = Math.max(slowmo, feel.slowmo);
  for (const e of state.events) onEvent(e, state);
}

/**
 * The canvas's drawing size, measured from the stage itself. iOS reports `innerWidth` and
 * `innerHeight` from before a rotation on the resize event, which left the picture drawn
 * at the old shape and stretched to the new one; the stage's own box is always current.
 */
function size() {
  const w = Math.max(1, stage.clientWidth || innerWidth);
  const h = Math.max(1, stage.clientHeight || innerHeight);
  world.resize(w, h);
  return { w, h };
}
let dims = size();
new ResizeObserver(() => (dims = size())).observe(stage);

// iPhone Safari cannot put a page in full screen; opened from the home screen it runs
// without the browser's bars, so say how on the title screen there.
const ios = /iP(hone|od)/.test(navigator.userAgent);
const homeScreen = matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
for (const id of ["title-keys", "pause-keys"]) $(id).innerHTML = keysHtml();
$("install-help").hidden = !(ios && !homeScreen);

/** Keeps the phone's screen awake in a raid and in the camp; let go when the page is hidden, taken again on return. */
let wake: { release(): Promise<void> } | null = null;
function keepAwake(on: boolean) {
  const lock = (navigator as Navigator & { wakeLock?: { request(type: "screen"): Promise<{ release(): Promise<void> }> } }).wakeLock;
  if (!on) {
    wake?.release().catch(() => undefined);
    wake = null;
  } else if (lock && !wake && !document.hidden) {
    lock
      .request("screen")
      .then((w) => (wake = w))
      .catch(() => undefined);
  }
}

let last = performance.now();
/** When the last frame was drawn, and the real seconds since then the next draw catches up on. */
let drawnAt = last;
let drawDt = 0;
/**
 * On the governor's 30 fps rungs frames draw against deadlines a thirtieth of a second apart, so
 * the rate averages 30 at any refresh rate (every other frame at 60 Hz, two of every five at 75 Hz).
 * A deadline that falls more than a frame behind (a stall, a hidden page, the first capped frame)
 * restarts from now.
 */
const CAP_MS = 1000 / 30;
/** Slack for refresh jitter, so a frame a hair early still meets its deadline. */
const CAP_SLACK = 2;
let capDue = 0;
function frame(now: number) {
  // The first frame's timestamp can predate `last` by the seconds the page took to load, and a
  // negative step would grow every fade in the view (the muzzle flash and its light) instead.
  const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
  last = now;
  if ((running || (camping && !campFrozen())) && !paused && !manual) {
    let simDt = dt;
    if (hitstop > 0) {
      hitstop -= dt;
      simDt = 0;
    } else if (slowmo > 0) {
      slowmo -= dt;
      simDt = dt * 0.3;
    }
    acc += simDt;
    let n = 0;
    while (acc >= TICK && n < 6) {
      tick();
      acc -= TICK;
      n++;
    }
    if (n === 6) acc = 0;
  }
  drawDt += dt;
  // Nothing is drawn while the page is hidden: some web views keep calling frames for a page in
  // the background, and drawing there only spends the battery.
  const capped = governor.level.cap30 && now < capDue - CAP_SLACK;
  const drawn = !(manual && quiet) && !capped && !document.hidden;
  if (drawn) {
    world.render(state, drawDt);
    if (running) hud.frame(state, world, drawDt, dims.w, dims.h);
    if (camping) campFrame();
    drawDt = 0;
    if (!automated && running && !paused && !manual) {
      const l = governor.frame(now - drawnAt);
      if (l) applyLevel(l);
    }
    drawnAt = now;
    // The deadline runs only on the capped rungs; off them it is cleared, so the first capped frame draws at once.
    capDue = !governor.level.cap30 ? 0 : now - capDue > CAP_MS ? now + CAP_MS : capDue + CAP_MS;
  } else if (manual) drawDt = 0;
  sound.frame(state, world.camera, dt, (running || camping) && !paused);
  playMusic(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// --- music: the mood of the moment (view/music.ts)
let music: { mixer: Mixer; music: Music } | null = null;
/** Seconds since a squad last fought the player: the fight's music outlasts the fight a little. */
let sinceFight = Infinity;
let sinceAlert = Infinity;
/** A mood the sound check (`?sfx`) asked to hear, until another is asked for. */
let musicTry: Mood | null = null;
let musicTryRegion: RegionId | null = null;
addEventListener("ringfall-music", (e) => {
  const d = (e as CustomEvent<{ mood?: Mood; region?: RegionId }>).detail;
  if (d.mood) musicTry = d.mood;
  if (d.region) musicTryRegion = d.region;
});
function musicMood(): Mood {
  if (musicTry) return musicTry;
  if (running) {
    if (state.phase === "done") return "result";
    if (state.squads.some((q) => q.engaged)) sinceFight = 0;
    if (state.enemies.some((e) => e.aware !== "idle")) sinceAlert = 0;
    if (sinceFight < 8) return "fight";
    if (Object.keys(state.calls).length) return "extract";
    if (sinceAlert < 5) return "alert";
    return "explore";
  }
  if (camping) return "camp";
  if (!$("results").hidden) return "result";
  if (!$("title").hidden) return "title";
  return "off";
}
/** The region the music plays, and one the player has been in a moment, so a border walked along does not flip it. */
let musicRegion: RegionId = "reservoir";
let regionNext: { id: RegionId; t: number } | null = null;
function musicRegionNow(dt: number): RegionId {
  if (!running) return camping ? "reservoir" : musicRegion;
  const here = regionHere(state.player.pos).id;
  if (here === musicRegion) regionNext = null;
  else if (regionNext?.id !== here) regionNext = { id: here, t: 0 };
  else if ((regionNext.t += dt) > 3) [musicRegion, regionNext] = [here, null];
  return musicRegion;
}
function playMusic(dt: number) {
  const mixer = getMixer();
  if (!mixer) return;
  if (music?.mixer !== mixer) music = { mixer, music: new Music(mixer) };
  sinceFight += dt;
  sinceAlert += dt;
  music.music.set(automated ? "off" : musicMood(), musicTryRegion ?? musicRegionNow(dt));
  music.music.schedule();
}

// --- screens
function lock() {
  if (bot || manual || touchMode) return;
  if (!stage.requestPointerLock) {
    noLock = true;
    return;
  }
  try {
    const r = stage.requestPointerLock() as unknown as Promise<void> | undefined;
    r?.catch?.(() => (noLock = true));
  } catch {
    noLock = true;
  }
}

/** The kit the raid under way started from, and the region it dropped into. */
let kit: Kit = starterKit();
let region: RegionId = HOME_REGION.id;
let settlement: Settlement | null = null;
/** Profile snapshot just before settle — results show how the haul fed the base. */
let profileBefore: Profile | null = null;
/** The mod kinds known when the raid ended, and the one analysed on its results (one at most). */
let knownBefore: ModKind[] = [];
let analysed: ModKind | null = null;
const loaded = loadProfile();
const salt0 = aiSalt();
// The island starts its calendar the first time it is opened (meta/days.ts): no raid moves it.
const loadedHub = { ...loaded, since: loaded.since || Date.now() };
// A send whose answer never came (the tab closed while it was out) gives its squad back on load.
const hub = new Hub(loadedHub, () => {
  // 地図で見る: goal already set in the hub; open the departure framed on that POI / nearest start.
  if (hub.focusPoi && camping && !running) {
    const poi = hub.focusPoi;
    hub.focusPoi = null;
    const region = poiRegion(poi).id;
    const p = POIS[poiIndex(poi)]!;
    const starts = hub.startPoints().filter((q) => q.open && q.region === region);
    const near = starts.sort((a, b) => {
      const da = (a.x - p.x) ** 2 + (a.z - p.z) ** 2;
      const db = (b.x - p.x) ** 2 + (b.z - p.z) ** 2;
      return da - db;
    })[0];
    if (near) hub.choose(near.kind, near.id);
    askDepart(false);
    return;
  }
  lock();
});
setRevenge((line) => revengeFor(hub.profile, line));
organize.bind((p) => {
  hub.reload(p);
  saveProfile(hub.profile);
  if (settlement) {
    settlement = {
      ...settlement,
      profile: p,
      pending: p.pending,
      sold: organize.sold.length ? organize.sold : settlement.sold,
      soldFor: organize.soldFor || settlement.soldFor,
    };
  }
});
// Resume 倉庫の整理 after a reload when pending remains — but only once the
// title is left (openCamp). Opening it here would cover the title chrome.
// The game's own islands answer from the profile the page plays (island-net.ts, AI の島).
useAi(() => hub.profile);
// The attacks while away are fought on a thread of their own: readied while the title is up, when one may have come.
warmAway(hub.profile);
const campView = new CampView();
const picker = new DepartPicker(hub, () => answerDepart(true));
// The title's one line on the goal: the island's six nodes, filled blue as far as this save has taken them.
$("title-row").innerHTML = nodeRow(islandHolds(hub.profile));

/**
 * The departure, while it is up: its map of starts, the kit and the confirm. Opened by walking
 * out of the gate (`walk`; `back` is the last place inside the yard, for a cancel). The start is
 * the one chosen on the map.
 */
let departing: { walk: boolean; back: { x: number; y: number; z: number; yaw: number } | null } | null = null;
/** The last place inside the camp's yard the player stood, for turning back from the gate. */
let inside: { x: number; y: number; z: number; yaw: number } | null = null;

/** The camp stands still while a station's panel, the departure's check or a start fade is up. */
/**
 * 起動時の一枚を出しているあいだ true。野営地に戻るで閉じ、同じ同期の結果を二度出さない。
 * セッション中いちど同期したら awayBooted が立ち、レイド帰営の openCamp では再同期しない。
 */
let awaySheetOpen = false;
let awayBooted = false;
const mpHowto = new MpHowto();

const campFrozen = () => hub.station !== null || departing !== null || fading || awaySheetOpen || awayWatch.open || organize.open || mpHowto.open;

/** Fades the screen to the camp's dark and back: `on` covers it at once when `now`, else over its transition. */
function fade(on: boolean, now = false) {
  const el = $("fade");
  if (now) {
    el.style.transition = "none";
    el.classList.toggle("on", on);
    void el.offsetWidth;
    el.style.transition = "";
  } else el.classList.toggle("on", on);
}

/**
 * Readies the next raid in the camp's spare time, so its start does not stop for it: the battle's
 * walks (`warmLinks()`), a link or so at a time, then the shaders of what a raid draws
 * (`World.precompile()`), one at a time, while the page is idle. Leaving the camp stops it; the
 * raid does what is left itself.
 */
let readying = false;
type Idle = { timeRemaining(): number };
const whenIdle = (f: (d: Idle) => void) => ("requestIdleCallback" in window ? requestIdleCallback(f, { timeout: 200 }) : setTimeout(() => f({ timeRemaining: () => 8 }), 30));
function readyRaid() {
  if (readying) return;
  readying = true;
  const shaders = () =>
    void world
      .precompile(() => new Promise((go, stop) => whenIdle(() => (camping ? go() : stop()))))
      .catch(() => undefined)
      .finally(() => (readying = false));
  const walks = (d: Idle) => {
    if (!camping) readying = false;
    else if (warmLinks(Math.max(4, Math.min(12, d.timeRemaining())))) shaders();
    else whenIdle(walks);
  };
  whenIdle(walks);
}

/** Wakes the player in the camp, the teammate beside them: from the title, after the results. */
function openCamp() {
  // 起動時の一枚を閉じる（同じ結果を二度出さない）。
  if (awaySheetOpen) {
    awaySheetOpen = false;
    hud.endResults();
    $("results").hidden = true;
    paused = false;
    $("pause").hidden = true;
    if (needsOrganize(hub.profile)) {
      if (document.pointerLockElement) document.exitPointerLock();
      organize.ensure(hub.profile);
    } else lock();
    return;
  }
  const beforeNews = [...(hub.profile.news ?? [])];
  const beforeSnap: Profile = { ...hub.profile, news: beforeNews, poiState: { ...hub.profile.poiState } };
  departing = inside = null;
  picker.show(false);
  hud.endResults();
  $("title").hidden = true;
  $("results").hidden = true;
  $("pause").hidden = true;
  hub.close(false);
  running = false;
  camping = true;
  paused = false;
  fading = false;
  fire = ads = adsLatch = false;
  world.setNeighbours(neighboursOnMap(hub.profile).map((n) => n.slot));
  unlock();
  world.reset();
  sound.reset();
  state = newCamp(hub.profile.seed);
  world.campMode = true;
  world.prebuild([state.player.pos]);
  readyRaid();
  acc = hitstop = slowmo = 0;
  hud.show(false);
  // The raid's red edge and the leap's glow stay where the raid left them: the camp starts clear of both.
  $("fx-hurt").style.opacity = $("fx-ult").style.opacity = "0";
  campView.show(true);
  document.body.classList.add("playing", "camp");
  keepAwake(true);
  fade(true, true);
  requestAnimationFrame(() => fade(false));
  // タイトルから野営に立ったときだけ、留守中の対人を一度同期して一枚で出す。
  let watching = false;
  if (!awayBooted) {
    awayBooted = true;
    // The AI players' attacks on the holdings since the last session (real time), fought first
    // (island-net.ts `awayAhead()`): with any, a sheet shows them coming in and the camp waits under it.
    const now = Date.now();
    awayWatch.begin(hub.profile);
    const ahead = awayAhead(hub.profile, now, undefined, awayLive(true));
    watching = awayWatch.open;
    if (watching && document.pointerLockElement) document.exitPointerLock();
    void ahead.catch(() => 0).then(() => {
      const away = hub.takeAway(awayFor(hub.profile, now));
      // The sheet stays until the player closes it (its OK, a press, so the camp's controls take hold at once).
      awayWatch.finish(() => {
        // What the holdings made while the player was away (real time) is collected once the island's sync has
        // brought in the holdings other players took meanwhile, so those pay nothing (deliverAwayNews()).
        void deliverAwayNews(beforeSnap, away?.lines ?? []);
        if (watching && camping && !running) arrive();
      });
    });
  }
  if (!watching) arrive();
}

/** The camp's first moment: 整理 if the stash overflows, the three cards on a first camp, else the controls. */
function arrive() {
  // Reload with pending: open 整理 over the camp (not the title). Leave the pointer free so the buttons work.
  // Early-MP: show the three howto cards at first camp, before free roam (depart keeps a fallback).
  if (needsOrganize(hub.profile)) {
    if (document.pointerLockElement) document.exitPointerLock();
    organize.ensure(hub.profile);
  } else if (shouldShowMpHowto(hub.profile.poiState) && !mpHowto.open) {
    if (document.pointerLockElement) document.exitPointerLock();
    mpHowto.show(() => lock());
  } else lock();
}

/**
 * 野営起動時: 島を同期し、留守中に届いた対人の結果があればリザルトと同じ文の一枚を出す。
 * 控えは takeSync / hub.update ですでに Profile.news へ入る。一枚はセッションで一度だけ。
 */
function deliverAwayNews(before: Profile, awayLines: readonly string[] = []) {
  void syncOwn(before, false).then((r) => {
    // A raid begun meanwhile takes the island as it started; its end collects instead.
    if (!camping || running) return;
    // The holdings other players took while the player was away are lost first: they pay nothing.
    const synced = r.ok ? takeSync(hub.profile, r.body) : null;
    if (synced && synced.profile !== hub.profile) hub.update(synced.profile);
    const made = hub.collectIncome();
    const extra = made > 0 ? [incomeLine(made)] : [];
    if (awaySheetOpen || !$("results").hidden) {
      saveProfile(hub.profile);
      return;
    }
    let fromSync: ReturnType<typeof awaySheetParts> = null;
    if (synced) {
      const { news, notes } = synced;
      world.setNeighbours(neighboursOnMap(hub.profile).map((n) => n.slot));
      if (news.length) hub.takeNews(news);
      saveProfile(hub.profile);
      // 同期で届いた行＋トロフィー行をそのまま一枚に（文の一致だけに頼らない）。
      const shown = news.map(logLine);
      fromSync = shown.length || notes.length ? awaySheetParts([], [...awayLines, ...shown, ...notes, ...extra]) : null;
    }
    const parts = fromSync ?? awaySheetParts(before.news ?? [], [...(hub.profile.news ?? []), ...extra]);
    if (!parts) return;
    // 同期のあいだに出撃やリザルトが開いていたら重ねない。
    if (!camping || running || departing || !$("results").hidden || hub.station !== null || organize.open) return;
    awaySheetOpen = true;
    paused = false;
    $("pause").hidden = true;
    hud.awayResults(before, hub.profile, parts.lines, parts.trop, hub.nextHand());
    $("results").hidden = false;
    if (document.pointerLockElement) document.exitPointerLock();
  });
}

/** Opens a station's panel: the camp stands still and the pointer is let go. */
function openPanel(id: StationId) {
  // Only a station the camp has (a removed one's id, from an old script, opens nothing).
  if (!CAMP.spots.some((c) => c.id === id)) return false;
  keys.clear();
  fingers.release();
  fire = ads = adsLatch = false;
  hub.open(id);
  if (document.pointerLockElement) document.exitPointerLock();
  return true;
}

/** Puts up the departure: the island with every start on it (the last one chosen), the kit and the objective. */
function askDepart(walk: boolean) {
  // 整理待ちのあいだは門から出撃しない。
  if (needsOrganize(hub.profile)) {
    if (document.pointerLockElement) document.exitPointerLock();
    organize.show(hub.profile);
    return;
  }
  // 初めて取り合う拠点を持ったとき: 3 枚の案内（TKT-204 案 C）を出撃の前に一度だけ。
  if (shouldShowMpHowto(hub.profile.poiState) && !mpHowto.open) {
    if (document.pointerLockElement) document.exitPointerLock();
    mpHowto.show(() => askDepart(walk));
    return;
  }
  departing = { walk, back: walk ? inside : null };
  keys.clear();
  fingers.release();
  fire = ads = adsLatch = false;
  picker.show(true);
  if (document.pointerLockElement) document.exitPointerLock();
}

/**
 * The departure answered: out into the raid, or back into the yard facing it. A start at the
 * gate's own way in walks out where the player stands; any other start comes after a fade. A
 * depot the loadout does not fit cannot be departed from.
 */
async function answerDepart(go: boolean) {
  const d = departing;
  if (!d || !camping) return;
  if (go && hub.rideRefused()) return;
  departing = null;
  picker.show(false);
  sfx.click();
  if (go) {
    if (d.walk && hub.walksOut()) {
      const launch = hub.launch();
      if (launch) {
        sfx.deploy();
        start(launch, state);
      }
    } else ride();
    return;
  }
  if (d.walk && d.back) {
    const p = state.player;
    p.pos = { x: d.back.x, y: d.back.y, z: d.back.z };
    p.vel = { x: 0, y: 0, z: 0 };
    p.yaw = d.back.yaw + Math.PI;
    placeAlly(state);
  }
  lock();
}

/** A start away from the gate: a fade, then the raid at the start chosen on the departure's map. */
function ride() {
  if (fading || hub.rideRefused()) return;
  fading = true;
  sfx.deploy();
  fade(true);
  setTimeout(() => {
    const go = hub.launch();
    fading = false;
    if (go) start(go);
    requestAnimationFrame(() => fade(false));
  }, 480);
}

/** The use key in the camp: the panel of the station in reach. */
function useInCamp() {
  const spot = campSpotAt({ ...state.player.pos, yaw: state.player.yaw });
  if (!spot) return;
  openPanel(spot.id);
}

function campTick() {
  const inp = readInput();
  stepCamp(state, inp, prevCrouch);
  prevCrouch = inp.crouch;
  world.handle(state, state.events);
  for (const e of state.events) sound.event(e, state);
  if (inp.interact) useInCamp();
  // Out of the gate: the departure, then the raid starts where the player stands when its start is the gate's own way in.
  else if (outOfCamp(state)) askDepart(true);
  else inside = { ...state.player.pos, yaw: state.player.yaw };
}

function campFrame() {
  const near = campFrozen() ? null : campSpotAt({ ...state.player.pos, yaw: state.player.yaw });
  const p = hub.profile;
  // One next hand on the line (design-direction): grow the base if ready, else sortie at the gate.
  const tip = p.raids === 0 ? `${TERM.gate}から${TERM.sortie}` : hub.nextHand().replace(/^次：/, "");
  campView.frame(state, world, dims.w, dims.h, { near, marks: hub.marks(), cash: p.cash.toLocaleString("ja-JP"), trophies: p.trophies ?? 0, touch: touchMode, today: hub.today(), panel: hub.station !== null || departing !== null, tip, daily: p.daily });
}

/** Ground under the look ray, for a local ping (view only). */
function dropLookPing() {
  const p = state.player;
  const fx = Math.sin(p.yaw) * Math.cos(p.pitch);
  const fy = Math.sin(p.pitch);
  const fz = -Math.cos(p.yaw) * Math.cos(p.pitch);
  let at = { x: p.pos.x + fx * 28, z: p.pos.z + fz * 28 };
  for (let t = 6; t < 90; t += 2) {
    const x = p.pos.x + fx * t;
    const z = p.pos.z + fz * t;
    const y = p.pos.y + 1.55 + fy * t;
    if (y <= terrainHeight(x, z) + 0.4) {
      at = { x, z };
      break;
    }
  }
  hud.dropPing(at);
}

/** `from`: the camp the player walked out of, carried over into the raid where they stand. */
function start(go: Launch, from?: State) {
  kit = go.kit;
  parked = null;
  jumpWon = [];
  jumpBefore = null;
  region = go.region;
  settlement = null;
  profileBefore = null;
  unlock();
  if (touchMode) {
    // Full screen and landscape where the browser allows it; the game runs either way.
    document.documentElement.requestFullscreen?.().catch(() => undefined);
    (screen.orientation as unknown as { lock?: (o: string) => Promise<void> } | undefined)?.lock?.("landscape").catch(() => undefined);
  }
  hub.close(false);
  camping = false;
  campView.show(false);
  document.body.classList.remove("camp");
  document.body.classList.add("playing");
  keepAwake(true);
  world.reset();
  sound.reset();
  // The names the squads that come in this raid go by, for its banners.
  // The AI players next door: the enemy's squads that come at the player's holdings go by their names (決定 B).
  const raiders = raidersFor();
  hud.setRivalNames(raiders.map((r) => [r.code, r.name] as [string, string]));
  state = newRun(go.seed, kit, region, {
        depots: hub.profile.depots,
        seen: hub.profile.seen,
        from: go.from,
        entry: go.entry,
        island: holds(hub.profile),
        // 根づく: the nodes still taking root grow no front this raid (meta/rooting.ts).
        rooting: rootingLeft(hub.profile, Date.now()),
        known: hub.profile.known,
        ...((): { goal?: ReturnType<typeof goalKind>; goalHave?: number; goalNeed?: number } => {
          const g = goalKind(hub.profile);
          if (!g) return {};
          const prog = goalProgress(hub.profile, g);
          return { goal: g, goalHave: prog.have, goalNeed: prog.need };
        })(),
        jumps: hub.jumpNodes(),
        battle: {
          factory: hub.profile.factory,
          raiders: raiders.map((r) => r.code),
        },
      });
  hud.setContract();
  hud.setRaidsDone(hub.profile.raids);
  hud.setRemotePings([]);
  world.campMode = false;
  if (from) walkOut(state, from);
  // The ground round where the raid starts is built before its first frame.
  else world.prebuild([state.player.pos]);
  governor.settle();
  acc = hitstop = slowmo = 0;
  running = true;
  world.setNeighbours(neighboursOnMap(hub.profile).map((n) => n.slot));
  paused = false;
  $("title").hidden = true;
  $("results").hidden = true;
  $("pause").hidden = true;
  hud.show(true);
  hud.setKnown(hub.profile.entries);
  hud.setIslandShielded(isIslandProtected(hub.profile.outerGuard, Date.now()));
  hud.setPouch(pouchSlots(hub.profile.hideout));
  hud.setTrophies(hub.profile.trophies ?? 0);
  hud.bag.setProfile(hub.profile);
  hud.setGoalPois(state.goal ? poisWith(state.goal) : [], state.goal ? goalTags(state.goal) : []);
  hud.setJumps(hub.jumpNodes());
  const depot = go.from && departDepots(hub.profile).includes(go.from) ? go.from : null;
  // With a hunt goal: 「ダム湖に着いた。タイタンは発着場（○ m）」; else the entry / depot name.
  const hunt = state.goal ? huntSpot(state) : null;
  if (hunt) {
    const metres = Math.round(dist2d(state.player.pos, hunt));
    hud.banner(landedIn(regionHere(state.player.pos).name), goalIsAt(hunt.label, hunt.place, metres), false, 3.6);
  } else {
    hud.banner(depot ? `${POIS[poiIndex(depot)].name}の中継ボックス` : entryOf(go.entry).name);
  }
  lock();
}

/** An island owner's name as the screens show it (the game's own islands marked AI), or the id when unknown. */
function sortieOwnerName(owner: string): string {
  const n = neighboursFor(hub.profile).find((x) => x.code === owner || (owner.startsWith("ai-") && x.code === owner.slice(3)));
  if (!n) return owner;
  return n.ai ? aiLabel(n.name) : n.name;
}

function finish() {
  running = false;
  keepAwake(false);
  document.body.classList.remove("playing");
  fire = ads = adsLatch = false;
  $("banner").className = "";
  hud.show(false);
  organize.resetSession();
  const next = settlement ? hub.nextHand() : "";
  if (settlement?.takenRival?.length) {
    const tropPer = settlement.trophies?.gained
      ? Math.max(1, Math.round(settlement.trophies.gained / settlement.takenRival.length))
      : undefined;
    const nameOf = sortieOwnerName;
    hub.recordNews(
      settlement.takenRival.map((t) => newsIncursion(nameOf(t.owner), NODES[nodeIndex(t.id)]?.name ?? t.id, true, tropPer)),
    );
  }
  hud.results(state, settlement ?? undefined, knownBefore, analysed, islandNews, profileBefore, next);
  if (state.outcome === "extracted") {
    // One SE for 生還: finish owns it (soundscape skips victory on `done` to avoid a double).
    sfx.extracted();
    music?.music.phrase("home");
  }
  else sfx.lost();
  sound.reset();
  $("results").hidden = false;
  if (document.pointerLockElement) document.exitPointerLock();
  // 倉庫に入りきらない → 整理画面（モンハンの狩り後の整理）。
  if (needsOrganize(hub.profile)) organize.show(hub.profile);
}

// Analysing a mod part on the results: its kind is known from now on, and the card says so.
$("home").addEventListener("click", (e) => {
  const k = (e.target as HTMLElement).closest<HTMLElement>("[data-analyse]")?.dataset.analyse as ModKind | undefined;
  if (!k || !settlement || analysed) return;
  const next = analyse(hub.profile, settlement, k);
  if (!next) return;
  analysed = k;
  hub.reload(next);
  saveProfile(hub.profile);
  sfx.click();
  hud.results(state, settlement, knownBefore, analysed, islandNews, profileBefore, hub.nextHand());
});

function setPaused(on: boolean) {
  if (!(running || (camping && !campFrozen())) || bot || manual) return;
  paused = on;
  $("pause").hidden = !on;
  if (on) {
    fire = ads = adsLatch = false;
    fingers.release();
  }
}

/** When the pointer was last freed: the Esc that freed it is the browser's, which already paused. */
let unlockedAt = -Infinity;
document.addEventListener("pointerlockerror", () => (noLock = true));
document.addEventListener("pointerlockchange", () => {
  if (document.pointerLockElement !== stage) unlockedAt = performance.now();
  // The raid map unlocks the pointer so wheel/drag work; do not treat that as a pause.
  if ($("hud").classList.contains("map-open")) return;
  // 起動時の一枚: ポインタを外しても pause にしない（campFrozen にも awaySheetOpen を含めている）。
  if (awaySheetOpen || awayWatch.open) return;
  // The core's sortie sheet frees the pointer itself; the raid already waits under it.
  if (jumpSheet.open) return;
  if (document.pointerLockElement !== stage && ((running && state.phase !== "done") || camping)) setPaused(true);
});
// Closing the map takes the look lock again (hud.toggleMap releases it on open).
hud.onMapClosed = () => {
  if (running && !paused && state.phase !== "done" && !touchMode && !bot && !manual) lock();
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden) setPaused(true);
  // The system drops the wake lock while the page is hidden.
  wake = null;
  if (!document.hidden && (running || camping)) keepAwake(true);
  if (!document.hidden) governor.settle();
});
$("start").addEventListener("click", openCamp);
$("depart-go").addEventListener("click", () => answerDepart(true));
$("depart-cancel").addEventListener("click", () => answerDepart(false));
$("restart").textContent = TERM.backToCamp;
$("restart").addEventListener("click", () => {
  // Closing results with pending still opens 倉庫の整理 again.
  if (needsOrganize(hub.profile)) {
    organize.show(hub.profile);
    return;
  }
  openCamp();
});
// やり返す (TKT-204 案 F): 取られた行 → 攻める一覧でその拠点を選んだ出撃.
$("results").addEventListener("click", (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>("[data-act=revenge]");
  if (!el?.dataset.arg) return;
  if (!hub.revenge(el.dataset.arg)) return;
  sfx.click();
  if (awaySheetOpen) {
    awaySheetOpen = false;
    hud.endResults();
    $("results").hidden = true;
    paused = false;
    $("pause").hidden = true;
    askDepart(false);
    return;
  }
  // Raid results: back to camp, then the hub's focusPoi opens the departure.
  openCamp();
});
$("organize").addEventListener("click", (e) => {
  const tab = (e.target as HTMLElement).closest<HTMLElement>("[data-org-tab]");
  if (tab?.dataset.orgTab === "pending" || tab?.dataset.orgTab === "stash") {
    $("org-cols").dataset.tab = tab.dataset.orgTab;
    $("org-tab-pending").classList.toggle("on", tab.dataset.orgTab === "pending");
    $("org-tab-stash").classList.toggle("on", tab.dataset.orgTab === "stash");
    sfx.click();
    return;
  }
  const r = organize.click(e.target as HTMLElement, hub.profile);
  if (!r) return;
  sfx.click();
  if (r.done) {
    // Refresh results with what organize sold, then go back to camp.
    if (settlement) {
      hud.results(state, settlement, knownBefore, analysed, islandNews, profileBefore, hub.nextHand());
    }
    openCamp();
  }
});
// HTML fallback still says 出撃する; depart render overwrites from PHRASE.sortieDo.
($("depart-go") as HTMLButtonElement).dataset.copy = PHRASE.sortieDo;
$("resume").addEventListener("click", () => {
  unlock();
  governor.settle();
  setPaused(false);
  lock();
});
stage.addEventListener("click", () => !touchMode && (running || (camping && !campFrozen())) && !paused && document.pointerLockElement !== stage && lock());
// Browsers start sound only after a gesture; any press on the page counts.
addEventListener("pointerdown", unlock);
addEventListener("keydown", unlock);
for (const id of ["music", "music2"]) {
  const el = $(id) as HTMLInputElement;
  el.value = String(savedMusic());
  el.addEventListener("input", () => {
    setMusicVolume(Number(el.value));
    ($("music") as HTMLInputElement).value = el.value;
    ($("music2") as HTMLInputElement).value = el.value;
  });
}
for (const id of ["vol", "vol2"]) {
  const el = $(id) as HTMLInputElement;
  el.value = String(savedVolume());
  el.addEventListener("input", () => {
    setVolume(Number(el.value));
    ($("vol") as HTMLInputElement).value = el.value;
    ($("vol2") as HTMLInputElement).value = el.value;
  });
}
setupSoundCheck();
// The model sheet (`?models`): every model as the game draws it, for looking one over
// (view/modelsheet.ts). Loaded only when asked for.
if (new URLSearchParams(location.search).has("models")) void import("./view/modelsheet").then((m) => m.setupModelSheet());
// 画質: automatic follows the device and the governor; a tier pins it, only its resolution moving.
// Antialiasing stays as the page loaded with it: it is fixed when the renderer is made.
for (const id of ["quality", "quality2"]) {
  const el = $(id) as HTMLSelectElement;
  el.value = quality;
  el.addEventListener("change", () => {
    quality = el.value as QualityChoice;
    saveChoice(quality);
    ($("quality") as HTMLSelectElement).value = quality;
    ($("quality2") as HTMLSelectElement).value = quality;
    governor = new Governor(quality === "auto" ? deviceTier : quality, devicePixelRatio, quality !== "auto");
    applyLevel(governor.level);
  });
}
// 覗き方: F aims while held, or each press switches aiming on and off; the right button always aims while held.
for (const id of ["adsmode", "adsmode2"]) {
  const el = $(id) as HTMLSelectElement;
  el.value = adsMode;
  el.addEventListener("change", () => {
    adsMode = el.value === "toggle" ? "toggle" : "hold";
    saveAdsMode(adsMode);
    ads = adsLatch = false;
    ($("adsmode") as HTMLSelectElement).value = adsMode;
    ($("adsmode2") as HTMLSelectElement).value = adsMode;
  });
}
for (const id of ["sens", "sens2"]) {
  const el = $(id) as HTMLInputElement;
  el.addEventListener("input", () => {
    sens = Number(el.value);
    ($("sens") as HTMLInputElement).value = el.value;
    ($("sens2") as HTMLInputElement).value = el.value;
  });
}

// --- automation hooks (Playwright, agents)
declare global {
  interface Window {
    render_game_to_text: () => string;
    advanceTime: (ms: number) => void;
    ringfallStep: (ms: number) => void;
    ringfallDraw: () => void;
    ringfallBot: (skill: string) => void;
    ringfallYaw: () => number;
    ringfallDownAlly: () => void;
    ringfallChargeUlt: () => void;
    ringfallCamera: (x?: number, y?: number, z?: number, yaw?: number, pitch?: number) => void;
    ringfallFrameCost: (frames: number) => { ms: number; syncMs: number; calls: number; triangles: number; chunks: number; built: number; of: number; tier: Tier; ratio: number; fillMs: number; trimMs: number; trims: number; layMs: number };
    ringfallPerf: (opts?: {
      steps?: number;
      stepMs?: number;
      place?: { x: number; z: number; yaw: number };
      path?: { dx: number; dz: number };
      quality?: Tier;
      govern?: boolean;
    }) => {
      steps: number;
      stepMs: number;
      tier: Tier;
      ratio: number;
      calls: number;
      triangles: number;
      built: number;
      builtDelta: number;
      qualityChanges: number;
      levels: { i: number; tier: Tier; ratio: number; cap30: boolean }[];
      gaps: number;
      sim: { mean: number; p50: number; p95: number; max: number };
      sync: { mean: number; p50: number; p95: number; max: number };
      draw: { mean: number; p50: number; p95: number; max: number };
      ui: { mean: number; p50: number; p95: number; max: number };
      total: { mean: number; p50: number; p95: number; max: number };
      steady: {
        frames: number;
        sim: { mean: number; p50: number; p95: number; max: number };
        sync: { mean: number; p50: number; p95: number; max: number };
        draw: { mean: number; p50: number; p95: number; max: number };
        ui: { mean: number; p50: number; p95: number; max: number };
        total: { mean: number; p50: number; p95: number; max: number };
      };
      chunks: number;
      of: number;
      fillMs: number;
      trimMs: number;
      trims: number;
      layMs: number;
    };
    ringfallQuality: (tier?: Tier) => { tier: Tier; ratio: number };
    ringfallTerrain: (x: number, z: number) => number;
    ringfallFrames: () => Record<string, { x: number; z: number }>;
    ringfallPlace: (x: number, z: number, yaw: number) => void;
    ringfallJump: { nodes: () => string[]; stand: (id: string) => boolean; away: () => boolean; walkOff: () => void; takeCore: () => boolean; taken: () => boolean };
    ringfallMove: {
      quiet: () => void;
      look: (pitch: number) => void;
      face: (yaw: number) => void;
      hold: () => void;
      zips: () => { i: number; a: string; b: string; fixed: boolean; length: number; from: { x: number; y: number; z: number }; to: { x: number; y: number; z: number } }[];
      zip: (i: number, at: number) => boolean;
      quarry: () => { name: string; x: number; z: number; yaw: number }[];
      state: () => { speed: number; y: number; zip: boolean; climb: boolean; mantle: boolean; sliding: boolean; onGround: boolean; fov: number };
    };
    ringfallFight: (x: number, z: number, apart?: number) => { x: number; z: number }[];
    ringfallPlates: (x: number, z: number, face?: number) => { id: number; x: number; y: number; z: number }[];
    ringfallShoot: (id: number, rarity: number) => { plate: number; left: number } | null;
    ringfallClearPlates: () => void;
    ringfallBattle: (x: number, z: number, apart?: number) => { x: number; z: number }[] | null;
    ringfallWar: {
      land: (boat: boolean) => { x: number; z: number } | null;
      march: (side: 0 | 1 | 2, kinds: string[], from: number, to: number, d: number) => { x: number; z: number; squad: number } | null;
      depart: () => void;
      place: (side: 0 | 1 | 2, kinds: string[], x: number, z: number, attack?: boolean) => number;
      point: (i: number) => { x: number; z: number };
      core: (i: number) => void;
      clear: (i: number) => void;
      take: (i: number, soon?: boolean) => void;
    };
    ringfallNews: (entries: IslandLogEntry[]) => void;
    /** The signal station's league as a board the server might send (the shots gate: no server answers under a browser driver). */
    ringfallLeague: (board: unknown) => boolean;
    /** Draws the open station's panel anew, as a sync's answer does (the shots gate). */
    ringfallHubRender: () => void;
    ringfallBag: (haul: string[], more?: { at?: (string | null)[] }) => void;
    ringfallEnd: (how: "dead" | "extracted", haul?: string[], found?: string[]) => boolean;
    ringfallMods: {
      wear: (kinds: string[]) => void;
      drop: (kind: string, ahead: number) => void;
    };
    ringfallCamp: {
      spots: () => CampSpot[];
      wake: () => { x: number; z: number; yaw: number };
      walkTo: (id: CampSpot["id"]) => boolean;
      toGate: () => void;
      openDepart: () => boolean;
      reach: (n?: number) => boolean;
      resetMpHowto: () => void;
      use: () => void;
      open: (id: StationId) => boolean;
      close: () => void;
    };
  }
}

window.render_game_to_text = () => {
  const s = state;
  const p = s.player;
  return JSON.stringify({
    screen: running ? "game" : !$("results").hidden ? "results" : camping ? "camp" : "title",
    camp: camping ? { panel: hub.station, depart: departing && { walk: departing.walk, ...hub.departure(), start: hub.startPoints().find((q) => q.on) ?? null, starts: hub.startPoints().map((q) => ({ kind: q.kind, id: q.id, region: q.region, open: q.open })), refused: hub.rideRefused(), hint: hub.departHint() }, today: hub.today(), near: campSpotAt({ ...p.pos, yaw: p.yaw })?.id ?? null, weapons: hub.pickedWeapons(), ride: { to: hub.rideTo(), refused: hub.rideRefused() }, marks: hub.marks(), fading } : null,
    profile: { cash: hub.profile.cash, stash: hub.profile.stash.length, raids: hub.profile.raids, hideout: hub.profile.hideout, res: hub.profile.res, seed: hub.profile.seed, entries: hub.profile.entries, day: islandDay(hub.profile), poiState: hub.profile.poiState, known: hub.profile.known, factory: hub.profile.factory, building: hub.profile.building },
    strength: s.strength,
    mods: p.mods,
    modsAround: s.loot.filter((l) => l.kind === "mod").map((l) => ({ mod: l.mod, x: +l.pos.x.toFixed(1), y: +l.pos.y.toFixed(1), z: +l.pos.z.toFixed(1) })),
    settled: settlement && { home: settlement.home.length, sold: settlement.sold.length, learned: settlement.learned, gained: settlement.gained, front: settlement.front, raid: settlement.raid, after: settlement.after, income: settlement.income, analysable: settlement.analysable, analysed },
    vaults: s.bins.filter((b) => b.vault).map((b) => ({ poi: b.poi, x: b.x, y: b.y, z: b.z, open: b.open })),
    phase: s.phase,
    time: +s.time.toFixed(1),
    outcome: s.outcome,
    raid: +s.time.toFixed(1),
    visited: s.visited,
    cleared: s.cleared,
    hold: s.hold,
    reinforce: { next: +s.reinforceT.toFixed(1), came: s.reinforceN },
    haul: { items: s.player.haul, value: haulAndSentWorth(s), bag: bagLoad(s.player) },
    depots: s.depots,
    depotSpots: DEPOTS.map((d) => ({ poi: d.poi, x: d.x, z: d.z, yaw: d.yaw })),
    sent: { items: s.sent, value: s.sent.reduce((n, k) => n + VALUABLES[k].value, 0) },
    leaving: s.leaving && +s.leaving.t.toFixed(1),
    leftAt: s.leftAt,
    home: s.home,
    away: +s.away.toFixed(1),
    found: s.found,
    // A count only: the whole explored map is too long for a line of state.
    seenCells: s.seen.reduce((n, c) => n + c, 0),
    search: s.player.search && { bin: s.player.search.bin, t: +s.player.search.t.toFixed(1) },
    raiders: { next: s.reinforceN === RAIDERS.wave && Number.isFinite(s.reinforceT) ? +s.reinforceT.toFixed(1) : null },
    player: { x: +p.pos.x.toFixed(1), y: +p.pos.y.toFixed(1), z: +p.pos.z.toFixed(1), hp: Math.round(p.hp), shield: Math.round(p.shield), armor: p.armor, downed: p.downed > 0, weapons: p.weapons.map((w) => w && `${w.kind}${w.rarity}:${w.mag}`), ammo: { ...p.ammo }, ult: +p.ult.toFixed(2), leap: !!p.leap, reveal: +p.reveal.toFixed(1), crouch: p.crouch, ads: +p.ads.toFixed(2) },
    ally: { active: s.ally.active, x: +s.ally.pos.x.toFixed(1), y: +s.ally.pos.y.toFixed(1), z: +s.ally.pos.z.toFixed(1), hp: Math.round(s.ally.hp), shield: Math.round(s.ally.shield), down: +s.ally.down.toFixed(1), helped: +s.ally.helped.toFixed(1), rescue: +s.ally.rescue.toFixed(1), target: s.ally.target },
    awaitAlly: p.awaitAlly,
    region: s.region,
    extract: { ship: +callLeft(s, "ship").toFixed(1), boat: +callLeft(s, "boat").toFixed(1), hold: +s.extractTime.toFixed(1), at: s.extractedAt },
    enemies: s.enemies.map((e) => ({ kind: e.kind, x: Math.round(e.pos.x), z: Math.round(e.pos.z), y: +e.pos.y.toFixed(1), hp: Math.round(e.hp + e.shield), mode: e.mode, aware: e.aware, detect: +e.detect.toFixed(2), squad: e.squad, target: e.target, ...(e.plate ? { plate: e.plate } : {}), ...(e.rogue ? { rogue: true } : {}) })),
    squads: s.squads.map((q) => ({ name: q.name, poi: q.poi, engaged: q.engaged, lost: q.engaged && q.sinceSeen >= AWARE.trackTime, ...(q.rogue ? { rogue: true } : {}), ...(q.mobile ? { mobile: true } : {}), ...(q.foe !== undefined ? { foe: q.foe } : {}) })),
    battle: s.battle && {
      factory: s.battle.factory,
      done: s.battle.done,
      taken: s.battle.taken,
      meters: NODES.map((n, i) => s.battle!.meter[i] && { id: n.id, side: s.battle!.meter[i]!.side, t: +s.battle!.meter[i]!.t.toFixed(1) }).filter(Boolean),
      squads: battleMarks(s).map((m) => ({ ...m, x: Math.round(m.x), z: Math.round(m.z), to: NODES[m.to]?.id ?? "camp" })),
      friends: s.friends.map((e) => ({ kind: e.kind, x: Math.round(e.pos.x), y: +e.pos.y.toFixed(1), z: Math.round(e.pos.z), hp: Math.round(e.hp + e.shield), mode: e.mode, squad: e.squad, ...(e.post ? { post: true } : {}) })),
      landings: s.battle.landings.map((l) => ({ boat: l.boat, x: l.x, z: l.z, down: l.down })),
      departs: s.battle.departs,
      threat: NODES.filter((_, i) => s.battle!.threat[i]).map((n) => n.id),
      risk: NODES.filter((_, i) => atRisk(s)[i]).map((n) => n.id),
      counters: s.battle.counters.map((c) => ({ node: NODES[c.node].id, at: c.at })),
      counterSquads: s.battle.squads.filter((q) => q.counter).map((q) => ({ to: NODES[q.via.length ? q.via[q.via.length - 1] : q.to]?.id, ashore: q.ashore, x: Math.round(q.x), z: Math.round(q.z), live: q.squad >= 0 })),
      rally: NODES[s.battle.rally]?.id ?? null,
      now: s.battle.now,
    },
    front: { nodes: s.nodes, onFront: frontNodes(s.nodes, s.rooting), capture: s.capture && { node: NODES[s.capture.node].id, t: +s.capture.t.toFixed(1), held: s.capture.held, waves: s.capture.waves, coming: s.capture.coming && { x: +s.capture.coming.x.toFixed(1), z: +s.capture.coming.z.toFixed(1), wave: s.capture.coming.wave, of: s.capture.coming.of, in: +(s.capture.coming.at - s.time).toFixed(1) } }, cores: NODES.map((n) => ({ id: n.id, x: n.core.x, y: +n.core.y.toFixed(1), z: n.core.z })) },
    objective: running ? hud.objective() : null,
    contacts: s.contacts.map((c) => ({ squad: c.squad, x: c.x, z: c.z, age: +(s.time - c.t).toFixed(1), rogue: c.rogue, fight: c.fight })),
    orbs: s.orbs.length,
    // The first robot shot in the air, for a screenshot of one in flight.
    bolt: s.orbs[0] ? { x: s.orbs[0].pos.x, y: s.orbs[0].pos.y, z: s.orbs[0].pos.z, vx: s.orbs[0].vel.x, vy: s.orbs[0].vel.y, vz: s.orbs[0].vel.z } : null,
    waves: s.waves.length,
    loot: s.loot.length,
    care: s.care ? { landed: s.care.landed, open: s.care.open } : null,
    stats: { ...s.stats, damage: Math.round(s.stats.damage), shots: Math.round(s.stats.shots) },
  });
};

function advance(ms: number, draw: boolean) {
  manual = true;
  quiet = !draw;
  const n = Math.round(ms / 1000 / TICK);
  for (let i = 0; i < n && (running || (camping && !campFrozen())); i++) tick();
  if (draw) world.render(state, ms / 1000);
  else world.sync(state, ms / 1000);
  if (running) hud.frame(state, world, ms / 1000, dims.w, dims.h);
  if (camping) campFrame();
}
window.advanceTime = (ms) => advance(ms, true);

/**
 * Automation only: advanceTime without drawing. The scene and the HUD move on as usual but the
 * canvas is left as it was, and the frame loop draws nothing either until advanceTime: drawing in
 * software is most of what a step costs, and a gate waiting on the state need not pay it each step.
 */
window.ringfallStep = (ms) => advance(ms, false);

/** Automation only: draws the scene as the last step left it, before a screenshot of an undrawn step. */
window.ringfallDraw = () => world.draw();

/** Look from a fixed point without touching the run (for screenshots of the island). No arguments: back to the player. */
window.ringfallCamera = (x, y, z, yaw, pitch) => {
  world.cameraOverride = x === undefined ? null : { x, y: y ?? 2, z: z ?? 0, yaw: yaw ?? 0, pitch: pitch ?? 0 };
  world.render(state, 0.016);
};

/** Automation only: fill the ult's charge, to check the leap. */
window.ringfallChargeUlt = () => {
  state.player.ult = 1;
};

/** Automation only: knock the teammate down, to check picking it up. */
window.ringfallDownAlly = () => hurtAlly(state, 9999);

/**
 * Automation only: draws `frames` frames as they stand and reports the averages per frame, with the
 * tier and pixel ratio drawn at. Draw calls and triangles are averaged because the tiers that redraw
 * shadows at their own rate draw the shadow pass on some frames only. `ms` is the time to issue a
 * frame; `syncMs` also waits for the GPU to finish them (a pixel read back at the end).
 */
window.ringfallFrameCost = (frames: number) => {
  let calls = 0;
  let triangles = 0;
  const t0 = performance.now();
  for (let i = 0; i < frames; i++) {
    world.render(state, 1 / 60);
    const st = world.stats();
    calls += st.calls;
    triangles += st.triangles;
  }
  const t1 = performance.now();
  const gl = world.renderer.getContext();
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  const t2 = performance.now();
  return { ...world.stats(), ms: +((t1 - t0) / frames).toFixed(1), syncMs: +((t2 - t0) / frames).toFixed(1), calls: Math.round(calls / frames), triangles: Math.round(triangles / frames) };
};

/**
 * Automation only: a walk of fixed steps that times the main thread the way a real frame does —
 * sim ticks, world sync, world draw, HUD — and records draw cost and quality-governor reactions to
 * the measured frame times. Used by `scripts/ringfall-perf.mjs`.
 */
window.ringfallPerf = (opts = {}) => {
  const steps = Math.max(1, opts.steps ?? 180);
  const stepMs = Math.max(1, opts.stepMs ?? 16);
  const dt = stepMs / 1000;
  if (opts.quality) {
    governor = new Governor(opts.quality, devicePixelRatio, true);
    applyLevel(governor.level);
  }
  if (opts.place) {
    const p = state.player;
    p.pos = { x: opts.place.x, y: groundAt(opts.place.x, opts.place.z, 0.4, terrainHeight(opts.place.x, opts.place.z) + 1), z: opts.place.z };
    p.vel = { x: 0, y: 0, z: 0 };
    p.yaw = opts.place.yaw;
    p.pitch = 0;
    p.onGround = true;
    p.mantle = null;
    p.zip = null;
    world.prebuild([p.pos]);
  }
  const path = opts.path ?? { dx: 0.55, dz: 0.15 };
  const govern = !!opts.govern;
  if (govern) governor.settle(0.5);
  const sim: number[] = [];
  const sync: number[] = [];
  const draw: number[] = [];
  const ui: number[] = [];
  const total: number[] = [];
  const levels: { i: number; tier: Tier; ratio: number; cap30: boolean }[] = [];
  let calls = 0;
  let triangles = 0;
  const built0 = world.stats().built;
  for (let i = 0; i < steps; i++) {
    const p = state.player;
    p.pos = { x: p.pos.x + path.dx, y: groundAt(p.pos.x + path.dx, p.pos.z + path.dz, 0.4, terrainHeight(p.pos.x + path.dx, p.pos.z + path.dz) + 1), z: p.pos.z + path.dz };
    p.yaw = Math.atan2(path.dx, -path.dz);
    const t0 = performance.now();
    if (running) {
      const n = Math.max(1, Math.round(dt / TICK));
      for (let k = 0; k < n; k++) tick();
    }
    const t1 = performance.now();
    world.sync(state, dt);
    const t2 = performance.now();
    world.draw();
    const t3 = performance.now();
    if (running) hud.frame(state, world, dt, dims.w, dims.h);
    const t4 = performance.now();
    sim.push(t1 - t0);
    sync.push(t2 - t1);
    draw.push(t3 - t2);
    ui.push(t4 - t3);
    total.push(t4 - t0);
    const st = world.stats();
    calls += st.calls;
    triangles += st.triangles;
    if (govern) {
      const next = governor.frame(t4 - t0);
      if (next) {
        applyLevel(next);
        levels.push({ i, tier: next.tier, ratio: next.ratio, cap30: next.cap30 });
      }
    }
  }
  const pct = (xs: number[], p: number) => {
    if (!xs.length) return 0;
    const a = [...xs].sort((u, v) => u - v);
    const i = Math.min(a.length - 1, Math.max(0, Math.round((p / 100) * (a.length - 1))));
    return +a[i].toFixed(2);
  };
  const mean = (xs: number[]) => (xs.length ? +(xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(2) : 0);
  const summary = (xs: number[]) => ({ mean: mean(xs), p50: pct(xs, 50), p95: pct(xs, 95), max: pct(xs, 100) });
  // Software GL can stall for seconds on a single frame; those gaps are reported separately so the
  // steady main-thread cost of play stays comparable across runs.
  const GAP = 100;
  const steadyIdx = total.map((t, i) => (t < GAP ? i : -1)).filter((i) => i >= 0);
  const pick = (xs: number[]) => steadyIdx.map((i) => xs[i]);
  const built1 = world.stats().built;
  const st = world.stats();
  return {
    steps,
    stepMs,
    tier: world.tier,
    ratio: world.renderer.getPixelRatio(),
    calls: Math.round(calls / steps),
    triangles: Math.round(triangles / steps),
    built: built1,
    builtDelta: built1 - built0,
    qualityChanges: levels.length,
    levels,
    gaps: steps - steadyIdx.length,
    sim: summary(sim),
    sync: summary(sync),
    draw: summary(draw),
    ui: summary(ui),
    total: summary(total),
    steady: {
      frames: steadyIdx.length,
      sim: summary(pick(sim)),
      sync: summary(pick(sync)),
      draw: summary(pick(draw)),
      ui: summary(pick(ui)),
      total: summary(pick(total)),
    },
    chunks: st.chunks,
    of: st.of,
    fillMs: st.fillMs,
    trimMs: st.trimMs,
    trims: st.trims,
    layMs: st.layMs,
  };
};

/** Automation only: draws at `tier` from now on, its resolution pinned at its start (the governor stays off under automation). */
window.ringfallQuality = (tier) => {
  if (tier) {
    governor = new Governor(tier, devicePixelRatio, true);
    applyLevel(governor.level);
  }
  return { tier: world.tier, ratio: world.renderer.getPixelRatio() };
};

/** Automation only: where each POI, hamlet and area is written round, to place the screenshot cameras in their frames. */
window.ringfallFrames = () => FRAMES;

/** Automation only: the ground's height at (x, z), to place the screenshot cameras. */
window.ringfallTerrain = (x, z) => terrainHeight(x, z);

/** Automation only: stands the player at (x, z) on the ground facing `yaw`, the teammate beside them (screenshots of one place). */
window.ringfallPlace = (x, z, yaw) => {
  const p = state.player;
  p.pos = { x, y: groundAt(x, z, 0.4, terrainHeight(x, z) + 1), z };
  p.vel = { x: 0, y: 0, z: 0 };
  p.yaw = yaw;
  p.pitch = 0;
  p.onGround = true;
  // Whatever it was doing is left behind: a climb, a ride, a slide.
  p.mantle = null;
  p.zip = null;
  p.zipFall = false;
  p.sliding = false;
  placeAlly(state);
};

/**
 * Automation only, for the core's sortie (sim/jump.ts): `nodes` are the nodes a sortie may set out
 * from, `stand` puts the player at the core of one, facing it, `away` tells whether a sortie is
 * being played, and `walkOff` walks the player off its holding, which ends it alive.
 */
window.ringfallJump = {
  nodes: () => state.jumps.map((i) => NODES[i].id),
  stand: (id) => {
    const i = nodeIndex(id as PoiId);
    if (i < 0) return false;
    const c = NODES[i].core;
    window.ringfallPlace(c.x + 2.2, c.z, -Math.PI / 2);
    return true;
  },
  away: () => !!parked,
  walkOff: () => {
    const q = state.sortie;
    if (!q) return;
    const c = NODES[q.node].core;
    window.ringfallPlace(c.x + q.leave + 4, c.z, 0);
  },
  // The sortie's core, its defence gone and its capture begun where the player stands by it (step on to take it).
  takeCore: () => {
    const q = state.sortie;
    if (!q) return false;
    const c = NODES[q.node].core;
    state.enemies = [];
    window.ringfallPlace(c.x + 2.2, c.z, -Math.PI / 2);
    useCore(state, q.node);
    return true;
  },
  taken: () => !!state.sortie && state.nodes[state.sortie.node] === "own",
};

/**
 * Automation only, for the movement's screenshots: `quiet` takes every robot out of the raid and
 * keeps the hunters away; `look` tilts the view; `hold` makes every node the player's, so every zipline is up; `zips`
 * lists the cables; `zip` takes hold of cable `i` at `at` metres along it; `quarry` gives where
 * each of the quarry's wide stairs is climbed from, facing it; `state` is how the player moves now.
 */
window.ringfallMove = {
  quiet: () => {
    state.enemies = [];
    state.parties = [];
    state.reinforceT = 1e9;
  },
  look: (pitch) => {
    state.player.pitch = pitch;
  },
  face: (yaw) => {
    state.player.yaw = yaw;
  },
  hold: () => {
    state.nodes = state.nodes.map(() => "own");
  },
  zips: () => ZIPS.map((l, i) => ({ i, a: l.a, b: l.b, fixed: !!l.fixed, length: l.length, from: l.pts[0], to: l.pts[l.pts.length - 1] })),
  zip: (i, at) => {
    grabZip(state, i, at);
    return !!state.player.zip;
  },
  quarry: () => QUARRY_EXITS.map((q) => ({ name: q.name, x: q.x + POI_AT.quarry[0], z: q.z + POI_AT.quarry[1], yaw: { n: 0, e: Math.PI / 2, s: Math.PI, w: -Math.PI / 2 }[q.toward] })),
  state: () => {
    const p = state.player;
    return { speed: Math.hypot(p.vel.x, p.vel.z), y: p.pos.y, zip: !!p.zip, climb: !!p.mantle?.climb, mantle: !!p.mantle, sliding: p.sliding, onGround: p.onGround, fov: world.fov() };
  },
};

/** The player's exact view yaw (render_game_to_text rounds it away). */
window.ringfallYaw = () => state.player.yaw;

/**
 * Automation only: two squads of the factions set down `apart` metres either side of (x, z) on the
 * ground, facing each other and each set on the other (see FACTION), for a screenshot of a fight
 * between them. Returns where each squad stands.
 */
window.ringfallFight = (x, z, apart = 34) => {
  const s = state;
  const at: { x: number; z: number }[] = [];
  for (const rogue of [false, true]) {
    const index = s.squads.length;
    const cx = x + (rogue ? apart / 2 : -apart / 2);
    s.squads.push({ name: rogue ? "野良機" : "網", poi: -1, patrol: [], leg: 0, engaged: false, roam: false, rogue: rogue || undefined, sinceSeen: 0, last: { x: 0, z: 0 } });
    for (const [k, kind] of (["grunt", "grunt", "drone"] as const).entries()) spawnEnemy(s, kind, cx, z + (k - 1) * 3, -1, index, { face: rogue ? -Math.PI / 2 : Math.PI / 2, rogue });
    at.push({ x: cx, z });
  }
  const [a, b] = [s.squads.length - 2, s.squads.length - 1];
  s.squads[a].foe = s.enemies.find((e) => e.squad === b)?.id;
  s.squads[b].foe = s.enemies.find((e) => e.squad === a)?.id;
  s.squads[a].foeT = s.squads[b].foeT = 0;
  return at;
};

/**
 * Automation only: one of the player's own squads and one of the network's set down `apart`
 * metres either side of (x, z) in the day's battle, each set on the other, for a screenshot of a
 * fight between them. Returns where each stands, or null in a raid with no battle.
 */
window.ringfallBattle = (x, z, apart = 30) => {
  const s = state;
  if (!s.battle) return null;
  const ours = placeBattleSquad(s, 0, ["grunt", "heavy", "drone"], x - apart / 2, z);
  const theirs = placeBattleSquad(s, 1, ["grunt", "grunt", "drone"], x + apart / 2, z);
  s.squads[ours].foe = s.enemies.find((e) => e.squad === theirs)?.id;
  s.squads[theirs].foe = s.friends.find((e) => e.squad === ours)?.id;
  s.squads[ours].foeT = s.squads[theirs].foeT = 0;
  return [
    { x: x - apart / 2, z },
    { x: x + apart / 2, z },
  ];
};

/**
 * Automation only, the day's battle: `land` sets the enemy landing a squad now (by boat on the
 * north shore, else by dropship on the pad) and returns where; `march` sets a squad of `side`
 * walking from node `from` to `to` (places in `NODES`, the camp -1, the pad -2, the shore -3,
 * a node's depot 100 + its place), `d` metres along, its robots in the world, and returns where
 * its first stands; `depart` has the factory send its next squad now; `place` sets a squad of
 * `side` down at (x, z) to hold the nearest node, or to attack it; `point` is where a squad
 * stands at such a place; `core` starts the capture of node `i`'s core; `clear` takes node `i`'s
 * garrison out of the raid.
 */
window.ringfallWar = {
  land: (boat: boolean) => landNow(state, boat),
  march: (side: 0 | 1 | 2, kinds: string[], from: number, to: number, d: number) => {
    const k = marchSquad(state, side, kinds as EnemyKind[], from, to, d);
    const lead = [...state.enemies, ...state.friends].find((e) => e.squad === k);
    return lead ? { x: lead.pos.x, z: lead.pos.z, squad: k } : null;
  },
  depart: () => departNow(state),
  place: (side: 0 | 1 | 2, kinds: string[], x: number, z: number, attack = false) => placeBattleSquad(state, side, kinds as EnemyKind[], x, z, attack ? "attack" : "hold"),
  point: (i: number) => nodePoint(i),
  core: (i: number) => useCore(state, i),
  clear: (i: number) => {
    state.enemies = state.enemies.filter((e) => e.battle !== undefined || !garrisonOf(state, i, e.squad));
  },
  // The player takes node `i` now; with `soon`, the enemy's counter-attack on it sets off at once.
  take: (i: number, soon = false) => {
    takeNode(state, i);
    if (soon && state.battle) for (const c of state.battle.counters) c.at = Math.min(c.at, state.battle.now);
  },
};

/**
 * Automation only: a row of grunts and a heavy set down across (x, z), unaware and facing
 * `face`, wearing plates of tiers 0 to 3 from west to east, for a screenshot of the plates'
 * colours. Returns each one's id and where it stands.
 */
window.ringfallPlates = (x, z, face = 0) => {
  const s = state;
  const index = s.squads.length;
  s.squads.push({ name: "装甲", poi: -1, patrol: [], leg: 0, engaged: false, roam: false, sinceSeen: 0, last: { x: 0, z: 0 } });
  return (["grunt", "grunt", "grunt", "heavy"] as const).map((kind, k) => {
    const e = spawnEnemy(s, kind, x + (k - 1.5) * 3.2, z, -1, index, { face, plate: k as 0 | 1 | 2 | 3 });
    return { id: e.id, x: e.pos.x, y: e.pos.y, z: e.pos.z };
  });
};

/** Automation only: takes the robots `ringfallPlates()` set down out of the raid, and the player back to full health, as before them. */
window.ringfallClearPlates = () => {
  const squads = new Set(state.squads.map((q, i) => (q.name === "装甲" ? i : -1)).filter((i) => i >= 0));
  state.enemies = state.enemies.filter((e) => !squads.has(e.squad));
  state.player.hp = PLAYER.hp;
  state.player.shield = PLAYER.shieldByTier[state.player.armor];
};

/**
 * Automation only: one PIKE round of `rarity` from the player's eyes into the body of robot `id`,
 * its events handled as a step's are (sparks, sound, the HUD's number). The robot's plate and
 * health and shield after it, or null with no such robot.
 */
window.ringfallShoot = (id, rarity) => {
  const e = state.enemies.find((o) => o.id === id);
  if (!e) return null;
  const eye = eyePos(state);
  const c = bodyCenter(e);
  const d = Math.hypot(c.x - eye.x, c.y - eye.y, c.z - eye.z) || 1;
  state.events = [];
  fireRay(state, { kind: "pike", rarity: rarity as 0 | 1 | 2 | 3, mag: 1 }, { x: (c.x - eye.x) / d, y: (c.y - eye.y) / d, z: (c.z - eye.z) / d });
  world.handle(state, state.events);
  for (const ev of state.events) onEvent(ev, state);
  return { plate: e.plate, left: Math.round(e.hp + e.shield) };
};

window.ringfallBot = (skill: string) => {
  bot = new Bot(SKILLS.find((k) => k.name === skill) ?? SKILLS[1], 31);
};

/** Automation only: the island's news as a sync would bring it (the signal station lists it). */
window.ringfallNews = (entries) => hub.takeNews(entries);
window.ringfallLeague = (board) => hub.showLeague(board);
window.ringfallHubRender = () => hub.render();
/**
 * Automation only: mod parts. `wear` puts these kinds on the player in the raid under way (up to
 * the slots); `drop` lays a part of `kind` on the ground `ahead` metres in front of the player.
 */
window.ringfallMods = {
  wear: (kinds) => {
    if (!running) return;
    state.player.mods = kinds.filter((k): k is ModKind => k in MODS).slice(0, MOD.slots);
  },
  drop: (kind, ahead) => {
    if (!running || !(kind in MODS)) return;
    const p = state.player;
    const x = p.pos.x + Math.sin(p.yaw) * ahead;
    const z = p.pos.z - Math.cos(p.yaw) * ahead;
    state.loot.push({ id: -9_000_000 - state.loot.length, kind: "mod", mod: kind as ModKind, rarity: 2, pos: { x, y: groundAt(x, z, 0.2, p.pos.y + 1), z }, vel: { x: 0, y: 0, z: 0 }, age: 1 });
  },
};

/**
 * Automation only: ends the raid under way at once, for screenshots of the results. The bag is
 * filled with `haul` first and `found` added to the ways in walked to; `how` is a wipe ("dead")
 * or getting off alive at the village ("extracted").
 */
/**
 * Automation only: fills the bag with `haul` in the raid under way, for screenshots of the bag's
 * slots; `more` sets the POI each valuable came out of (`at`, by id).
 */
window.ringfallBag = (haul, more = {}) => {
  if (!running) return;
  const p = state.player;
  p.haul = haul.filter((k): k is keyof typeof VALUABLES => k in VALUABLES);
  p.haulAt = p.haul.map((_, i) => (more.at?.[i] ? poiIndex(more.at[i] as PoiId) : -1));
};
window.ringfallEnd = (how, haul = [], found = []) => {
  if (!running || state.phase === "done") return false;
  const p = state.player;
  p.haul = haul.filter((k): k is keyof typeof VALUABLES => k in VALUABLES);
  p.haulAt = p.haul.map(() => -1);
  for (const id of found) if (!state.found.includes(id as never)) state.found.push(id as never);
  state.phase = "done";
  state.outcome = how === "dead" ? "dead" : "extracted";
  if (how !== "dead") state.extractedAt = "ship";
  onEvent({ t: "done" }, state);
  return true;
};

/**
 * Automation only: the camp. `walkTo` stands the player within reach of a station, facing it, on
 * the side toward the yard's middle (false out of the camp); `toGate` stands them just inside the
 * gate facing out; `openDepart` opens the departure as walking out of the gate would; `use`
 * presses the use key where they stand; `open` and `close` open and close a station's panel.
 */
window.ringfallCamp = {
  spots: () => CAMP.spots,
  /** Where the player wakes between raids (yard middle toward the tent). */
  wake: () => ({ x: CAMP.wake.x, z: CAMP.wake.z, yaw: CAMP.wake.yaw }),
  walkTo: (id) => {
    const c = CAMP.spots.find((q) => q.id === id);
    if (!camping || !c) return false;
    const mx = (CAMP.x0 + CAMP.x1) / 2;
    const mz = (CAMP.z0 + CAMP.z1) / 2;
    const toward = Math.atan2(mx - c.x, mz - c.z);
    const p = state.player;
    for (let k = 0; k < 24; k++) {
      const a = toward + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 12);
      for (const d of [c.reach - 0.3, c.reach - 0.7, c.reach - 1.2]) {
        const x = c.x + Math.sin(a) * d;
        const z = c.z + Math.cos(a) * d;
        const y = groundAt(x, z, 0.4, CAMP.y + 0.5);
        if (Math.abs(y - CAMP.y) > 0.3 || collide({ x, y, z }, 0.45)) continue;
        p.pos = { x, y, z };
        p.vel = { x: 0, y: 0, z: 0 };
        p.yaw = Math.atan2(c.x - x, -(c.z - z));
        // Looking at the station's middle, a metre over the floor.
        p.pitch = Math.atan2(1 - PLAYER.eye, d);
        p.onGround = true;
        placeAlly(state);
        return true;
      }
    }
    return false;
  },
  toGate: () => {
    if (!camping) return;
    const p = state.player;
    const x = (CAMP.gate.x0 + CAMP.gate.x1) / 2;
    const z = CAMP.gate.z + 3;
    p.pos = { x, y: groundAt(x, z, 0.4, CAMP.y + 0.5), z };
    p.vel = { x: 0, y: 0, z: 0 };
    p.yaw = 0;
    p.pitch = 0;
    p.onGround = true;
    placeAlly(state);
  },
  /** Opens the departure as walking out of the gate would (shots / automation). */
  openDepart: () => {
    if (!camping || departing || mpHowto.open) return false;
    const p = state.player;
    const x = (CAMP.gate.x0 + CAMP.gate.x1) / 2;
    const z = CAMP.gate.z + 3;
    p.pos = { x, y: groundAt(x, z, 0.4, CAMP.y + 0.5), z };
    p.vel = { x: 0, y: 0, z: 0 };
    p.yaw = 0;
    p.pitch = 0;
    p.onGround = true;
    placeAlly(state);
    inside = { x: p.pos.x, y: p.pos.y, z: p.pos.z, yaw: p.yaw };
    askDepart(true);
    return true;
  },
  /** Points the next departure at the `n`th holding a sortie may attack, as やり返す does (shots / automation). */
  reach: (n = 0) => {
    const t = hub.sortieTargets()[n];
    return !!t && hub.revenge(`${t.owner}|${t.id}`);
  },
  /** Shots: clear the first-time multiplayer guide so the next 出撃 shows it again. */
  resetMpHowto: () => resetMpHowtoSeen(),
  use: () => camping && !campFrozen() && useInCamp(),
  open: (id) => camping && openPanel(id),
  close: () => hub.close(),
};
