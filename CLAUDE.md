# CLAUDE.md

RINGFALL (a working title), a single-player PvE shooter on three.js, built with Vite and served by
a Cloudflare Worker. The root page (`/`, `index.html`) is the game's front door and links to the game
at `/ringfall/` (`ringfall/index.html`, code in `src/ringfall/`); read `docs/ringfall/brief.md` before
changing anything visual. `docs/ringfall/glossary.md` is the domain's words, one meaning each:
use them as it defines them in code, docs and PRs, and none of its unused ones (a day is the real
calendar's, never a raid's count). Building or changing a place (a POI, a district, the ground
between) follows `docs/ringfall/field-design.md`: the large pieces that are what the place is for
come first and give its cover, high ground and ways (no two of the same shape in one place unless a
row means something), loose cover is the place's own objects rather than the same crates and
containers everywhere, and one silhouette stands out; `.claude/skills/ringfall-field` is the
procedure and `npm run variety:ringfall` measures it. The world as a whole (where the POIs stand,
the regions, the ground between) is being rebuilt in stages toward `docs/ringfall/world-rebuild.md`,
measured by `npm run world:ringfall`. A new page needs an entry in
`environments.client.build.rolldownOptions.input` in `vite.config.ts`.

## RINGFALL

An extraction raid against robots only: walk in from the edge of one of four regions of one world,
explore it for valuables, and get off alive: by the region's craft, by a depot, or by walking back into the camp. No ring
and no set order: the player chooses which POIs to take and when to leave. First person on three.js.
The reservoir (south, +z) has six POIs and a dropship; the harbor (north, beyond a mountain
belt) has six POIs and a boat. A pass road from the landing pad and a railway (an embankment from
the east mesa, a bridge over a gorge, a viaduct into the harbor) join them, so a raid may walk from
one to the other. The machine city (east, beyond a dried strait) has five POIs, the car park on its west street
(`carpark`), the central station (`terminal`), the robot works at its north end (`robotworks`),
the high-rise district south-east of the station (`highrise`: three glass towers climbed inside,
joined by sky bridges, one unfinished under a tower crane, over a plaza with a ramp down to an
underground car park) and the power plant on the open ground between its paved basin and the east
coast (`powerplant`: two hollow cooling towers entered through a torn gap, the chimney, the boiler
house, the turbine hall and the switchyard, whose line runs on pylons into the city), and a craft called down
at its north end; a road bridge from the relay's side and a rail
bridge from the harbor's cross the strait (`STRAIT_SPANS`). The launch site (`launch`, 発射場; west,
beyond a dry canyon 25 m deep, `docs/ringfall/brief.md`) stands on a pale caliche plateau at +8
(`西の台地` in `LANDS`, about 800 by 1120 m round x -930, z 20) with five POIs: the control
centre in its north-east, 160 m and more from both crossings (`control`, 管制センター: a works block
whose ground floor stands in a yard sunk a storey under the plateau, its second floor reached over
a footbridge, an antenna array on its roof; round it a ring of seven sandstone tables 8.5 to 18 m high, `管制の岩1`…`7`, `CONTROL_RING` in `terrain.ts`, after Skull Town's, with ways in 6 to 28 m wide between them, the west and south-east left open, the second and fifth climbed by a step, blocks of rock along their faces for cover; sand piled against the others' feet, `against` in `LANDFORMS`, dunes 7 and 8 m high outside to the north and north-west and a bank in the yard's south-east, the buildings' floor kept flat with a hollow 3 m deep north of them and a mound 2 m high west of them; `checkControlRing()` keeps the sand from bringing a face within a climb from the top of a jump), linked to the quarry; the assembly building east of
the runway (`assembly`, 組立棟, `assembly()`, sized by `VAB`: a box 110 by 150 m and 110 m high
parted into four high bays, work platforms along their walls in four tiers 9 m apart climbed by a
stair tower in each bay and crossed by catwalks, a rocket half built on its launcher platform in
the south-west bay, whose door stands open; south of it a foundation pit 7 m deep, `組立棟の基礎の掘削` at `LEVEL.asmPit`, entered down ramps at its west and east ends and from its rim, crossed north to south by two walkways 5 m over its floor on single columns, platforms with crates at their middles, pile caps, a retaining wall and a digger on its floor, `asmPit()`, after Apex's Launch Site; spoil banked south and east of it; on the aprons round the building runs of blast walls 3 m high, some stacked to 5, `blastWalls()` in `asmApron()`, after Staging, and a gantry crane 17 m high whose girder is walked over the east apron); and the launch pad at the plateau's west end over the
sea (`launchpad`, 発射台, `launchpad()`, sized by `LAUNCHPAD`: a deck raised 4 m over the plateau,
a rocket about 90 m high on the mobile launcher, a platform 7 m high on six pedestals over the
flame trench `炎の溝`, which runs under it as a low road past a deflector's wedge, blast berms of earth
at both its exits; the service tower, an open steel tower round a red lift shaft climbed inside to
its top platform 105 m over the deck, its swing arms reaching the rocket, a hammerhead crane on
top; on the plateau round it the water tower, the oxygen and hydrogen lying in tanks behind a bund,
gas bottle banks and camera bunkers), joined by the crawlerway (`運搬路` in `ROADS`, 30 m of gravel
between low banks, the crawler stopped on it, `crawler()`); the fuel depot south of the crawlerway
(`fuel`, 燃料基地, `fuelDepot()`, sized by `FUEL`: three spherical tanks of three sizes behind a
bund, two upright tanks, and pipe racks crossing it east to west and north to south whose walkways,
6 m up and climbed by stairs at their ends, are walked over the yard and on to the loading
gantry's deck; the flare stack 70 m high, a siding of tank wagons, and round it the transfer line
to the pad, the tanker park, the vaporizers, a substation, the fire station and a drum store; a bund 2 m high round the upright tanks, a laydown of pipe spools, and earth banks along its west and south sides); and the tracking radar on a ridge
in the plateau's north (`radar`, 追跡レーダー, `radar()`, sized by `RADAR`: three white radomes along a walled ridge 14 m
over the plateau, `追跡レーダーの尾根`, the west one low on a plinth, the middle one on the roof of a
four-storey tower climbed inside, the east one on a room's roof; climbed by one road, `レーダーの坂`,
by rock steps up its west end and by the stepped face of the phased-array building against its south
cliff; on the plateau below the cooling plant, the boresight mast, the optical tracker's shelter, a
spare radome by a mobile crane, the generator hall and the guard post). Between the control centre
and the assembly building runs a sandstone spine east to west (`背骨の尾根` in `BASINS`, at `LEVEL.spine`, 9 m
over the plateau; its works `spine()`, placed by `SPINE`, every group loose so the cliffs stay sharp): its
south side climbs in two steps by a terrace (`背骨の段`, `LEVEL.spineStep`, each step within `CLIMB.reach`),
its north face is a cliff climbed only through the observation post, whose roof meets the crest, under a
rock ledge that overhangs the face; the wash cuts a gorge through it (`涸れ川の峡谷`) under a footbridge, a
mast stands on the crest, and ramps climb onto its west end from the north (`背骨の西の坂`) and onto the
terrace's east end (`背骨の東の坂`). The rock over the plateau is of four kinds, each for one thing after a place in
Apex's Kings Canyon, at the sizes read off play shots against people and doors (`BASINS`, walled sandstone, edges ragged with `Open.rough`, higher tops with
`Open.tiers`; docs/ringfall/world-rebuild.md, 縮尺): the west table (`西の岩台`, at `rockWest`, 22 m over the
plateau, a top at `rockTop`, parted in two by a way 12 m wide at the plateau's level, `西の岩台の割れ目`), the one climbed, by its ramps (`西の岩台の坂`, `西の岩台の上の坂`, in
`KEPT_ROADS`) and rock steps, over the pad and the runway; the east rim (`東の岩壁1`…`5`), a broken
band of cliffs 24 to 40 m high along the canyon's edge, each piece of its own shape (a bent wall stepping up, a thin
fin, a low wide block, a jogged wall, a wall rising in two steps) and none climbed; the lookout rock
(`見張り岩`, `LEVEL.lookout`, 7 m), climbed from behind (`見張り岩の坂`), a lip along the edge that
faces the control centre; and three pillars (`岩の柱1`…`3`, 34, 25 and 20 m) in the north-west, never
climbed, each two or three blocks stacked narrower upward; fallen blocks of rock 4 to 8 m high lie round the pillars' feet and along the rim's foot (`rockFall()` in `map.ts`, laid in `LAID`). Control, assembly and pad
are linked in that order, and the assembly building to the fuel depot and the radar; the fuel
depot links to the weather station across the canyon. A rail bridge from the quarry's side (`CANYON_SPANS`, on the rail
spur's embankment) and a road cut from the terraced fields' side that climbs down into the canyon
and out (`切り通し` in `ROADS`) cross it, a craft called down onto the plateau's runway is its way off. The world is about 2460 by 1880 m
(`WORLD` in `config.ts`): the reservoir's island (about 1120 by 820 m) with the dune coast bulging
south of it, a mountain belt at z about -350, the harbor's land (radius about 425 m), the city's
paved ground east of the strait and the launch site's plateau west of the canyon. A point's region
is its nearest POI's, but for a region written `ground` (the city, the launch site), whose bounds
are its own (`regionIdHere()`). The reservoir is built at the scale of real places, its
neighbouring POIs and districts 250 to 400 m apart; the harbor's POIs stand 270 to 330 m apart;
all are built at that scale. Five smaller walled works stand on the open ground between them
(the weather station, the waterworks, the lodge at the pass's foot with the valley station of a ropeway whose pylon and cable climb the mountain, `LODGE`, the cannery, the cold store), each
a POI of two squads 110 to 200 m from its neighbours.
`POI_DEFS` in `map.ts` is each POI in one place, keyed by its id: its own frame's data, its region,
its depot's distance out and, for a node, its tier, what holding it opens and the landing ground it
borders (`TIER`, `UNLOCKS`, `NET_EDGE` and each region's POIs are read off it). `REGIONS` gives each
region its ways off and ways in on foot (`ENTRIES`: a named
point out on its open ground, facing in, out of every robot's sight for the first seconds);
`newRun(seed, kit, region, { entry })` starts on the ground there with the teammate beside the
player (the home region, `HOME_REGION`, the reservoir, and its first way in by default), and the departure's map picks the way in (or a
depot) at the moment of leaving. There is no drop from the air. It offers only the ways in the player knows
(`Profile.entries`): a new profile knows the reservoir's first (`FIRST_ENTRY`), and a raid marks
each way in the player walks to, within `ENTRY.radius` on its ground, in `State.found` (the start's
own included; `stepEntries()` in `world.ts`, an `entryFound` event for the HUD's toast), which
`settle()` adds to the profile only when the raid got off alive (`Settlement.learned`). A region
with no known way in and no depot on cannot be chosen (`canStartIn()`); the HUD and the world map
are handed the known list (`Hud.setKnown()`), and each way in has a campfire and signboard in the
view (scenery, no boxes).
Robots are squads placed in the world from the start (`POIS[].squads`, four squads per POI, of two
robots but for the relay's equipment shed and the wreck's beach, which have three; about half of
them walk a beat outside their POI (`MOBILES`), so four or five stand at a POI, fought a squad or
two at a time (the pad holds the titan and its drones), a few `ROAMERS` in `map.ts`, most of them
patrolling the roads, and the walks of `MOBILES`: the beats, the enemy's patrols and convoy and
the rogues' walks, see `factions.ts` below), drone
packs that fly long loops over the ground between the POIs (`PACKS` in `map.ts`, `PACK` in
`config.ts`: a squad's `sight` noticing from further than its kind's `SIGHT`), and hunting parties
that walk from stop to stop of their region (`PARTY_STOPS` in `map.ts`, `PARTY` in `config.ts`,
`stepParties()` in `world.ts`), replaced out of sight a while after they are wiped out; plus
reinforcements (`REINFORCE` in `config.ts`) that beam in
out of sight on a timer and come looking, the third of them (`RAIDERS.wave`) an elite squad
(`RAIDERS` / `ELITE`) that flanks: the one clock that tells a raid's length (the raiders' own clock,
the sweep sent after a quiet stretch, `SWEEP`, and the ambush at choke points near a way off,
`AMBUSH`, were **removed**, code deleted 2026-11-29; revive from Git history, not a feature flag). The packs' starts and the parties' line-ups, stops, spawns and waits draw on a
random stream of their own (`roamRand()`, `State.roamRng`), so they do not shift the rest of the
raid's draws. Nothing lies loose on the floor: gear and heals are found in bins (each POI's `stock` puts its sure things in named plain bins; the floor loot was **removed**, code deleted 2026-11-30, its things moved into the bin nearest where they lay) or on robots. Bins take time to search (`SEARCH`) and valuables fill a bag of `BAG.slots`. The valuables are of three kinds (`VALUABLES`: 部品 `parts`, 回路 `circuit`, コア `core`; glossary.md): a plain bin holds one by its POI's tier (`BIN_VALUABLES`, `lootTier()` in `sim/island.ts`: parts everywhere, circuits the deeper), and cores lie only at POIs of `CORE.tier` or deeper, in their vaults (`VAULT.valuables.deep`) and top bins (`TOP_BINS.deep`), and with the titan (`ROBOT_DROPS`). The base holds them as counts (`Profile.res`, `Res`, v60), not in the stash: they take no stash room, only the bag limits what a raid brings; `store()` counts them in as they come home, `buy()` and `sellRes()` trade them one at a time at the trader's (a full stash stops no such buy), and `build()` / `buildFactory()` take a level's from the counts. The stash (`Profile.stash`, `Gear[]`) and what waits for it (`pending`) hold gear only. The eight kinds there were (fuse, wire, board, drive, gyro, the data core, the reactor) and the lean of one POI's bins a raid to a rare kind (`BOOST`, `State.boost`, `boostFor()`) were **removed** (code deleted 2026-11-29; `valuableNow()` reads a stored old kind as the kind it became; revive from Git history, not a feature flag), as was the room a depot's send needed in the stash (`State.stashRoom` / `stashWant`): a depot sends the whole bag. `scripts/ringfall-shots-resources.mjs` plays the counts' screens. Guns fire rounds of three kinds (`AMMO`, `WeaponSpec.ammo`: 軽弾, 重弾, 散弾; docs/ringfall/ammo.md): a reload takes from the rounds carried (`Player.ammo`) and cannot start with none, every raid is issued `AMMO.issued` and takes the base's own (`Profile.ammo`, a count, no stash room) on top up to each kind's cap (`ammoFor()` in `takeKit()`), the shelves' 補充 buys up to that cap at the round's price (`fillAmmo()`) and the stall sells packs (`buyAmmo()`), plain bins spill a pack and robots drop rounds (`AMMO.bin`, `AMMO.drop`), and what is left comes home alive and is lost with a wipe. The HUD
shows no markers or distances but one: the current objective step's destination, as a light
beacon in the world and a marker with its distance on the compass (the steps come from
`objectiveSteps()` in `sim/objective.ts`, which the HUD, the bot and the sim gate all read). It
lists only the ways off of the region the player is in
(`regionHere()`); the world map (`view/map.ts`, M; the phone's button sits in the bottom row by the bag's) is where the POIs and exits of every region are, and on a screen wide enough a minimap in the top right corner (`IslandMap.mini`, drawn a few times a second by `hud.ts`) shows the ground 180 m round the player north up, without names, and opens the map when clicked; it opens on
the player at one scale in every region (`NEAR`, `IslandMap.focus()`), panned anywhere over the world, and N switches it to the whole world.
A wipe ends the raid and loses the haul (`haulValue()` in `results.ts` is its worth). The results
screen gives no grade or score: it leads with the day (the island's map and its tug-of-war bar, in
beats: the nodes that changed hands in the raid, and those the battle took after the player left under
the depot's mark, each ringed and turning to its new colour, from the settlement's `raid` and
`after`; the overnight night-raid beat is gone with PR3), then the haul. A sortie's results (`Hud.sortieResult()`) lead instead with the holding attacked, its stars and the trophies before and after, under a headline of 核 · 制圧, 攻めきれず or 全滅; the island's map and bar are left out, since a sortie leaves the island as it was.
Clearing a POI's garrison is 掃討 in the UI; 制圧 is only the capture of a core.
Between raids the player walks a camp in the world (`CAMP` in `map.ts`, a fenced yard on the south
beach behind the reservoir's first way in): `sim/camp.ts` holds its state (`newCamp()`, a raid's
emptied of robots, its clock standing) and its step (`stepCamp()`: walking only, weapons lowered).
Its stations (shelves, stall, workshop, factory, and the signal station, 信号所, where the other players are — the league, 攻められた記録, island news; a holding's defence is laid out at the factory) open the panels of `view/hub.ts` by
the use key. The quest board (依頼板: intro / day contracts / story) was **removed** (code deleted 2026-11-24; revive from Git history, not a feature flag). Walking out of the gate opens the departure
(`view/depart.ts`, `#depart`): the island drawn whole with every start on it (`Hub.startPoints()`:
known ways in as solid rings, ways in not known yet dashed and shut, depots switched on as teal
squares, a padlock on a region no raid may start
in yet), the last start chosen, and beside it the kit, the objective (`Hub.departure()`) and the
confirm. A click or tap chooses a start (`Hub.choose()`); the confirm, Enter, the use key or a
second click on the chosen start goes, the arrows step the choice, Tab switches the tab, Esc turns back into the yard.
From the gate, a start at
`FIRST_ENTRY` walks out where the player stands (`walkOut()`); any other start comes after a fade.
The chosen depot is kept by the hub between departures, not in the profile. The departure goes one way, a raid of the island: another player's holding is attacked from the same node's core on the player's own island (the core's sortie below, `sim/jump.ts`), walked to in the raid. Its map rings the player's nodes whose core reaches one (`IslandMap.jumps`, the other players' colour, dashed; the raid's map too, `Hud.setJumps()`), and when the signal station pointed at a holding (`Hub.reach`, set by `Hub.revenge()`) its side names the core to set out from, or the node to take first (`#depart-reach`). The
camp shows the day's line (`Hub.today()`: the island shield or today's loss, and the island's row) and a tip of the next hand (`nextHint()`); the 今日の作戦 card (the front node, the holding to attack, the kit: all on the departure too) was **removed** (code deleted 2026-11-29; revive from Git history, not a feature flag). No robot
walks into the yard (`inCamp()` in `enemies.ts`); during a raid they see and shoot into it as
anywhere. Walking back into it during a raid, after `HOME.away` seconds outside and with no robot
fighting the player within `DEPOT.safe`, ends the raid alive with the bag (`stepHome()` in
`world.ts`, `State.home`). The hunters' field (`hunt.ts`) leaves the camp's boxes out and nothing
beams in by the yard, so the gate's raids play as without it.
`window.ringfallCamp` stands the player at a station or the gate for the shots gate. The base
keeps a stash, a trader and the loadout for the next raid:
`src/ringfall/meta/profile.ts` is its pure logic (`takeKit()` out of the stash, `settle()` after a
raid, the pouch that survives a wipe), `meta/storage.ts` saves it in localStorage, and `META` in
`config.ts` holds its numbers. `newRun(seed, kit, region)` starts a raid from a kit; the default is
`starterKit()` (the starter weapons and the issued heals), which is what the sim gate plays;
`Profile.region` and `Profile.entry` remember the last start. The stash always holds the starter
weapons (`META.starter.weapons`, PIKE and TALON common, stash items marked `starter`): `withStarters()`
keeps them there in `newProfile()`, `parseProfile()` and `settle()`, `takeKit()` sends them along
without taking them out, so no raid loses them, `sell()` refuses them, and they take no stash room
(`stashUsed()`). A loadout that picks no weapon picks them
(`armed()`). `META.starter.heals` and the infirmary's are issued to every raid on top of what it
takes (`issuedHeals()`), and what is left of them comes home like any other heal. `takeKit()`
records what it took (`Profile.lastKit`) and the shelves pick it again while the stash holds things
like it, a weapon slot left empty taking a starter weapon (`recallLoadout()`). The valuables still wanted (`wanted()`, for the marks on a valuable and the second press a sale of one asks) count the factory's levels as well as the hideout's, less what the base holds.
The quest board (入門／今日の依頼／物語の依頼, `meta/quests.ts` / `contracts.ts` / `story.ts`, `RECORD_SPOTS`, board payouts) was **removed** (code deleted 2026-11-24; revive from Git history of the parent of that deletion, not via `FEATURES` / `window.ringfallFeatures`). Each POI has one vault (`vault: true` in its `bins`, `VAULT`): the bin that holds its best, slower to search (`SEARCH.vaultTime`) and watched by a guard in a plate, open to anyone. The vaults' keys (a key found in another POI's bins, `keyFrom`, carried in the kit and kept in the stash) were **removed** (code deleted 2026-11-29; revive from Git history, not a feature flag).
POIs have a stable `id` (`PoiId` in `map.ts`); saves and `EXTRA_BINS` refer to a
POI by it, never by its place in `POIS` (the run's state may index `POIS` internally). The profile
is versioned (`Profile.v`, which is 65), and `parseProfile()` moves older saves forward (a save from
before the ways in starts at its region's first way in; a save from before ways in were learned
knows them all; a save from before v12 drops its explored map, since `cellOf()` follows `WORLD`,
which then grew wider; a save from before v13 starts on the day after its raids with every POI
held; a save from before v16 has a
quiet day and tomorrow's event drawn; a save from before v17 knows the starting mod kinds and plays
at threat 0; a save from before v19 has the factory at level 0; a save from before v20 remembers no
loadout; a save from before v22 has its POIs freed or thin the player's and the rest the enemy's,
and drops the network, its pressure, the outposts' standing and the battles' points; a save from
before v23 gains the starter weapons; a save from before v24 or v25 drops its explored map, since the
world grew wider again; a save from before v26 holds no other player's node; a save from before v28 may hold `cycle` / `cycleDay` / `liberations` (島の解放) which v43 drops; a save from before v29 knows of no expedition coming; a save from before v30 holds no parcel; a save from before v32 starts with starter trophies; a save from before v33 normalizes held/freed to foe/own; a save from before v34 drops `quests` / `board` / `taken` / `records`; a save from before v35 drops `events`; a save from before v36 has nothing night-related on Profile to drop — night was ephemeral; a save from before v37 has nothing map-table-related on Profile — the station was UI-only; a save from before v38 has nothing vehicle-related on Profile — the camp vehicle was UI-only; a save from before v39 has nothing fortify-related on Profile — fortify was raid/server only; a save from before v40 holds no island-news archive (`Profile.news`); a save from before v41 has nothing contested-hub-specific on Profile — ownership is `poiState` rival holds, accepted as v41 for stack consistency; a save from before v42 holds no `pending` / `goal` — overflow on load and after settle waits for 倉庫の整理, goal is auto; a save from before v43 drops `cycle` / `cycleDay` / `liberations` — the island never resets; a save from before v44 marks outer-edge contested hubs (作り順②) for stack consistency — ownership still in `poiState`; a save from before v45 holds no `outerGuard` — anti-snowball island shield / loss cap start empty; a save from before v49 holds no `raided` — no neighbour's holding taken by a sortie; a save from before v50 may hold `team` / `teamBattle` (チーム・部隊戦, removed), which v50 drops; a save from before v51 may hold other players' nodes on the player's own island, which v51 makes the enemy's, and starts its `attackedAt` clock at the first look; a save from before v52 counts its day by raids, which v52 keeps as calendar days since it started, `since`; a save from before v53 was paid 拠点の収入 at each settle and starts its holdings' `stores` empty; a save from before v54 keeps no record of the sorties on its holdings, `attacks`; a save from before v55 may hold `expeditions` / `incoming` (遠征, removed), which v55 drops; a save from before v56 may have built the 作業台 or the 無線機 (removed), which v56 drops, paying back what their levels took; a save from before v57 may hold a 強度 and the best each POI was freed at, `threat` / `freedAt` (removed), which v57 drops; a save from before v58 may hold routes opened and tools in its stash (removed), and vault keys (removed), which v58 drops, paying each tool and key back; a save from before v59 may hold what went through each depot, `depotSent` (the depots' allowance, removed), which v59 drops; a save from before v60 holds its valuables in the stash and of the eight kinds there were, which v60 counts (`res`) as the kinds they became; a save from before v61 holds no rounds, `ammo`; a save from before v62 lays out no holding's defence, `layout`; a save from before v63 has no stars today, `daily`, and starts the trophy road past the milestones its trophies already hold, `road`, paying none back; a save from before v64 keeps no nodes taking root, `roots`, so all its nodes are rooted; a save from before v65 builds nothing, `building`) and moves its
start to one it may choose (`allowedStart()`).
Island day events (破片の落下 / 嵐 / 回収部隊: `EVENTS`, `DEBRIS`, `STORM`, `CREW`, `Profile.events`)
were removed 2026-11-24 without feature flags (restore from Git history before that PR). Night raids
(今夜の狙い / `nightTargets()` / `nightRaids()` / `NIGHT` / `tonight()` / `Battle.targets`) were
removed the same day in PR3 the same way; the map table (地図の机) was removed in PR4 the same way
(island overview on the departure / 門; the league, 攻められた記録 and island news on 信号所; the trophies and the day's guard on the camp's own line; 守り in the factory).
Each POI has a depot on its road (`DEPOTS` in `map.ts`, run by `stepDepots()` in `world.ts`): walking
up switches it on for good, its use key sends the whole bag home (it survives a wipe) or, with the bag empty,
leaves the raid there; neither works while a robot fighting the player is within `DEPOT.safe`. The profile keeps the depots on (`Profile.depots`) and the explored map (`Profile.seen`);
`newRun(seed, kit, region, start)` may begin on the ground at a depot that a node held opens a start from
(`departDepots()` / `startNodes()` in `meta/island.ts`: every node on the player's ground, rooted and joined to the camp, and a forward base, `UNLOCKS[].depart`, next to that ground before it roots; none cut off from the camp; docs/ringfall/rooting.md).
A start from a depot carries the same loadout as a start at a way in (`takeKit(p, loadout, from)` refuses only a depot no raid may start from, `fitsStart()`). The depots' allowance (a depot's level from the credits' worth sent through it, `Profile.depotSent` / `State.sentVia`, and the points a loadout cost of it, `loadoutCost()` / `depotAllowance()`, `DEPOT.levels` / `budget`) was **removed** (code deleted 2026-11-29; revive from Git history, not a feature flag).
The ways a tool opened (`ROUTES`: the mountain tunnel, the dam's gallery, the wreck's gangway; the tools `TOOLS` in the bins, `Player.tools`, `Profile.routes`, `sim/routes.ts`, the terrain's carves and the routes' boxes swapped in the collision grid) were **removed** (code deleted 2026-11-29; revive from Git history, not a feature flag): the world is the one with every route closed, without the obstacles, and never changes between raids.
The island has a state between raids (`docs/ringfall/island-v2.md`): no raid moves the day, which is the
calendar's in Japan (`meta/days.ts`: `islandDay()` counts the calendar days since the island started, `Profile.since`, set at its first camp; nothing shows a count of days), and each POI is the enemy's (`foe`), the player's (`own`) or another
player's (`rival:` and that player's id, `RivalHold` in `sim/holds.ts`; docs/ringfall/multiplayer.md)
(`Profile.poiState`). Another player's node is not the player's: it is on the front and taken by its
core as the enemy's is, stands no garrison of the enemy's, and counts as neither side's for the enemy's
strength (nor among a node's foes). After each settled raid the browser posts the island's summary (`meta/summary.ts`, as the anonymous player of `meta/identity.ts`) to `/api/island` (`src/ringfall/net.ts`, never under a browser driver), which `worker/api.ts` writes to D1 (`migrations/`; with no `DB` binding it answers 202 `no-database`, and a refused write 503 `db-error`; play is unchanged either way); `npx tsx scripts/ringfall-server.ts` checks the API on Node's SQLite. The Worker applies the migrations itself (`worker/schema.ts`): each file of `migrations/` not recorded in `schema_migrations` runs on an isolate's first API request, so a merge that adds one needs no SQL Console; a new file is also listed in `worker/migrations.ts`, and every statement is written to run again harmlessly (`IF NOT EXISTS`). Each island also has a Durable Object (`IslandDO`, `worker/island-do.ts`, exported by the game Worker and self-bound as `ISLAND` in `cloudflare.config.ts`, docs/ringfall/multiplayer.md; by the island's public code of `meta/island-code.ts`, which the server draws when a player claims an island with `POST /api/islands`) under `/api/islands/:code`, which takes the owner's report and how other players' sorties on its holdings ended, and changes only when asked (no alarm, no clock); its rules are the pure `worker/island.ts` (`islandOp()`, `ISLAND_RULES`; the nodes from `meta/island-table.ts`, checked against `map.ts`), and `npx tsx scripts/ringfall-island-server.ts` checks them. The camp's signal station (信号所, a mast by the west fence drawn by the view) is where the other players are (`view/signal.ts` for its top section, the island's sync, shown only when it fails, the requests in the browser-only `island-net.ts`, the pure rules in `meta/island-sync.ts`, checked by `npx tsx scripts/ringfall-island-sync.ts`): the league (`view/league.ts`, docs/ringfall/leagues.md: periods of `LEAGUE_PERIOD.days` from Monday 0:00 in Japan, `periodOf()` in `meta/leagues.ts`; a player joins the league of the trophies they had before their first report of a period, `league_members` and `joinLeague()` in `worker/api.ts`, and keeps it to the period's end, the trophies carried on unchanged into the next period's league; `GET /api/league` gives a league's top, the player's rank and those round it and their last period's, `POST /api/standing` sends the name and trophies as they stand when the station opens or the name is changed, `rename()` in `meta/identity.ts`; the camp's trophy heading names the period's league, `cachedLeague()`), 攻められた記録 and 島の知らせ; with no island server it says so in one line. It lists no other players' islands and takes no island's code: those to attack are found on the departure's map (the rings of `IslandMap.jumps`) and at the cores in a raid, and やり返す points the departure at one; the neighbours' holdings are read with every sync (`readNeighbours()` in `island-net.ts`). Expeditions (遠征: a squad sent to another island's node, `Profile.expeditions` / `incoming`, the lease, the recall, their lines in the log, and on the server the island's reckoning of them, its alarm and the routes `…/expeditions`, `…/lease`, `…/assault`) were **removed** (code deleted 2026-11-28; an island stored with expeditions drops them on load, `migrateIslandState()`; revive from Git history, not a feature flag): another player's holding is attacked only by a sortie (攻め). With them went the contested shores' mirror (a report on one island setting a node of a neighbour's, `contestedMirror` / `contestedDefend`), the look-marks (`…/pings`) and gifts of 島の守り to another island (`…/aid`): a report changes the reporter's island alone, no node of an island is another player's, and one stored so loads as the robots'. The player-facing 来る遠征 warning / 迎撃導線 (reactive defence) was removed 2026-11-24 the same way, as was Fortify (核 · 固める / `FORTIFY`). After each settled raid the browser claims the island if it has no code, reports, and takes the server's holds and log (`Profile.logSeq`, news on the signal station) into the profile. While the server offers fewer than four neighbours (or none, with no server), the empty slots at sea hold islands the game runs itself (`meta/ai-islands.ts`, AI の島, marked AI wherever shown, the browser's only: `island-net.ts` answers their views, `reportHolds()` reports their nodes as the enemy's and `mergeHolds()` keeps them): they grow with the player's day, and attack the player's holdings by real time while the player is away (`awayAttacks()` in `meta/away-attacks.ts`, `awayFor()` in `island-net.ts`, `Profile.attackedAt`: a draw an hour, each attack the bot's sortie on the holding played undrawn against its layout, factory and 島の守り, `awayFight()` in `meta/away-fight.ts`, its stars and track kept in 攻められた記録 as a real sortie's, checked by `checkAwayFight()` in `scripts/ringfall-away-fight.ts`; the fights are played ahead off the page's thread, `awayAhead()` in `island-net.ts` and `away-worker.ts`, while a sheet shows them coming in and stays, its rows replaying each track, until the player presses OK, `view/away-watch.ts`, and `awayFor()` reads what they came to; none comes under the island's shield; the holding taken going back to the robots, its 島の守り back in the owner's stash and what it had made carried off, at most `OUTER_GUARD.lossCap` a UTC day, reckoned at the session's first camp and after each settled raid, its news on the results, the first camp's sheet and the signal station, `Hub.takeAway()`); no AI island stands or lands on the player's island in a raid; `npx tsx scripts/ringfall-ai-islands.ts` checks them. `meta/island.ts` holds the pure rules: `applyRaid()` (called by `settle()`)
makes the player's each node whose core the raid captured, however the raid ended, or with a
battle takes every node as the battle ended (`RaidDay.battle`), switches
the player's depots on and pays nothing: 拠点の収入 is made by the clock at each holding (`meta/income.ts`, `INCOME`, `Profile.stores`, v53: `INCOME.perHour` a holding up to `INCOME.cap` hours, a holding taken since the last look starting from then) and collected into the cash at the session's first camp and as each raid comes home (`Hub.collectIncome()`), and a holding the AI players take carries off what it had made; there are no overnight
night raids. Each node a raid takes by its core after the first raises its momentum (`MOMENTUM`, `momentum()` in `front.ts`): the factory's squads come sooner, the reinforcements' clock is cut as the node is taken, its counter-attack gains a grunt, and a raid that gets off alive is paid `Settlement.spoils`. A node is lost only to the
enemy's squads in a battle (which, bound for a node of the player's, go by the name of an AI player next door, `BattleStart.raiders` / `BattleSquad.by`, drawn in another player's colour; a holding they take is that player's attack in 島の知らせ and costs trophies as one while away, `lostToRaiders()` / `battleLosses()`, checked by `npx tsx scripts/ringfall-raiders.ts`; names only, no rule reads them), to another player's sortie, or to the AI players' attacks while away; nothing goes thin and nothing lapses. The titan's pad is never the player's. A
raid reads the standings through `newRun(seed, kit, region, { island })` (`State.hold`):
`garrison()` in `sim/island.ts` stands every squad of a foe POI and none of an own one, which
starts cleared and its depot on. With
no `island` every POI is foe, which the sim gate plays.
The enemy's strength (`STRENGTH` in `config.ts`, `State.strength`, `strengthLevel()`) follows the
share of the nodes the player holds (`STRENGTH.byShare`, `strengthFor()` in `state.ts`, `ownNodes()` in
`front.ts`): the island wakes as it is taken, quiet on the first days and at its hardest once the player holds half; it sets the reinforcement times, the hunting parties per region, the drone
packs flying (`activePacks()`, from the seed), the rogue patrols (`ROGUE.patrols`), the capture's
siege (`FRONT.siege.extra`) and the battle's enemy squads (`CONQUEST.net`, whose `work` the nodes share). A raid whose start names no
island plays at `STRENGTH.play` (2): the raid the sim gate's tables are played on. A node's garrison (its POI's squads, and those of them out on a beat)
wears plates of the node's `TIER` (`tierPlated()` in `sim/island.ts`, `PLATE.garrison`, a hash of the
seed and the robot's id); plain grunts and heavies elsewhere wear none.
Mod parts (`MODS` in `config.ts`, `sim/mods.ts`) are the raid's own build: three body slots
(`Player.mods`), lost when the raid ends, each setting one number the sim already reads
(`modScale()`). Bins hold kinds the profile knows (`State.known`, `Profile.known`), robots any;
which bin or robot holds one is a hash of the seed and the bin or robot (`binMod()`, `robotMod()`),
never `rand(s)`, and the bot passes `Input.leaveMods`, so the gate's raids play as without them. A core the player takes lays out `MOD.core` parts round it (`coreReward()`, `Loot.choice`): the use key takes one and the rest go, and walking over them puts none on. Three kinds pay for a kill from behind or unseen, or one made sliding or in the air (`killMods()`, `Player.haste`). A
raid got off alive may analyse one worn part on its results (`analyse()` in `profile.ts`). The 強度 (`THREAT`, a raid's `threat` on top of the enemy's strength: sooner clocks, plates on plain robots, a longer answer to shots from afar, more mod parts; `Profile.threat` / `freedAt`, `raidThreat()`, `netPlated()`) was **removed** (code deleted 2026-11-29; revive from Git history, not a feature flag): the enemy's strength alone sets a raid.
The front (`docs/ringfall/island-v2.md`): the twenty-one freeable POIs are the nodes (`NODES` in
`map.ts`, linked along the roads by the twenty-nine `FRONT_LINKS`, in loops, each with its depth, `TIER` from `POI_DEFS`); the
outposts are places to loot with an enemy guard, no nodes, and the rogues hold no ground.
`sim/front.ts` holds the rules. A node next to the player's ground (the camp and the player's
nodes) is on the front; with a real profile's island the ground is only the player's nodes that
have taken root and are joined to the camp by such nodes (`groundNodes()`, 根づく, docs/ringfall/rooting.md:
a node taken roots after its tier's hours by the clock, `ROOT`, `Profile.roots`, v64, `meta/rooting.ts`;
until then it holds but grows no front and opens no start from its depot, and a node taken in a raid
roots only after it; `Start.rooting` / `State.rooting`, null for the sim gate's raids, which play as before); only its core, a pillar near its middle (or out in the open where `coreFrom` in `POI_DEFS` looks for it: the assembly building's, on its apron), can be captured (`FRONT` in
`config.ts`): the use key starts it, the meter fills while the player holds the core's ground with
no robot on it, the garrison comes, and the enemy answers in waves by the node's tier, each announced by a beam `FRONT.siege.warn` seconds before its squad steps out (`siegeWaves()`, `State.capture.coming`). A node taken is
the player's at once (no robot enters `FRONT.zone`) and stays so overnight; clearing a POI of its
robots does not take it. The bot captures the front's cores in its region whose garrison's plates
its best gun pierces, `Skill.capture` a raid (`Skill.battle` in a battle), and then leaves; it takes on
no POI two tiers past its best gun, and its paths go round the nearest such garrison of its
region (or the titan's sight, where the titan is). The objective card points at the front
(`objectiveSteps()`).
A sortie (`Start.sortie`, `State.sortie`, `SORTIE` in `config.ts`; docs/ringfall/holdings-raid.md)
is a raid to a neighbour's holding, a node its owner holds on their own island: `newRun(..., { sortie })`
holds that node as theirs and every other POI as the enemy's, starts at its depot (on), and stands
only the owner's defence round its core (`rivalDefenceSquad()`: their factory's kinds and up to
`DEFENCE_AID` grunts of 島の守り), with no beat, walk, pack, roamer, party, reinforcement, raider or
battle, and only the node's own bins. Its core is capturable though it is not on the
player's front (`capturable()`), no siege comes to it, and its stars are scored as a rival hub's
(`State.attack`). Once its core is taken the time left is cut to `SORTIE.after` (a minute), and the use key at that core (`UseTarget` kind `back`, `backInReach()`) goes back at once while no robot fighting the player is within `DEPOT.safe` (`sortieBack`). It ends alive when its time runs out (`sortieUp`) or the player has stayed
`SORTIE.grace` seconds more than `SORTIE.leave` metres past the depot's distance from the core
(`sortieLeft`, `stepSortie()` in `world.ts`; coming back in before then calls it off, and the HUD
counts those seconds down in its clock's place), or by the depot; a tick runs only the sortie's systems (`SORTIE_AFTER` in `step.ts`), and
the objective is the core, then the depot (`sortieSteps()`). It keeps its record (攻めの記録, `State.replay`, `sim/replay.ts`: the path every few seconds and marks for the core, defenders down and the end; no rule reads it), sent with its report and kept on the latest `ISLAND_RULES.replayMax` lines of the island's log. The owner's sync keeps the sorties on their holdings (`Profile.attacks`, v54, `addAttacks()` in `meta/attacks.ts`, with the income taken back for each), which the signal station lists as 攻められた記録 (`view/attacks.ts`: who, where, stars, cost, when, やり返す) and whose track 見る plays on a small map of the holding (`IslandMap.frame`). The owner lays out a holding's defence (docs/ringfall/defence-layout.md): each holding that can be
attacked has `DEFENCE_SPOTS` places round its core (核・入口・高所・遮蔽・遮蔽・奥, `computeDefenceSpots()`
in `sim/defence.ts`, frozen in `meta/defence-spots-table.ts` by `npx tsx scripts/ringfall-defence-layout.ts --write`,
which the sim gate checks), and `Profile.layout` (v62) puts one of the factory's pieces (`defencePieces()`
in `meta/defence-layout.ts`: its kinds, its turrets and the 島の守り grunts) on each; `Start.sortie.layout`
stands them there (`defenceMembers()`; another player's layout comes from their island's view, `IslandState.layouts`, sent by `PUT /api/islands/:code/layout` as it is laid and with each report), a turret as a heavy that never moves (`Enemy.post`), the rest
round the core as before and an unplaced turret not at all; the factory's second tab, 守り (`view/defence.ts`; the factory makes the pieces), lays it out: a chip per holding, its places on a small map and in a row, the factory's pieces with how many are left. `npx tsx scripts/ringfall-sortie.ts`
checks it (`checkSortie()` in the sim gate); a raid without `sortie` plays as before.
A sortie is also set out on from a core during a raid of the island (`sim/jump.ts`): `Start.jumps` names the nodes another player holds too (`Hub.jumpNodes()`, `jumpNodes()` in `meta/sortie.ts`), and at the core of one the player holds, with no robot fighting them near, the use key (`UseTarget` kind `jump`) pushes `sortieOut`; the view's sheet (`view/jump.ts`, `#jump`) then offers at most `JUMP.choices` of those players (`jumpTargets()`: within the trophy band, nearest trophies first, the owner the departure set out for, `Hub.sought`, leading) while the raid waits. `jumpOut()` makes the sortie's run at that player's same node, from its depot, with what the player carries (health, armour, weapons, heals, the bag, mod parts); the raid of the island is kept as it stands, its clock not running (`parked` in `main.ts`). When the sortie ends, `settleSortie()` (`meta/profile.ts`) settles only what it won (the stars' trophies, the attack's reward, the holding recorded, what its depot sent home; no raid is counted and nothing carried comes home), and `jumpBack()` stands the player back at the core with what they then carry: alive, the raid goes on; wiped, the raid ends a wipe. The results add the sorties' trophies to the raid's (`withJumps()`). A new island's four shores are held by every player, so the first cores to set out from are those the player takes that a neighbour holds. `npx tsx scripts/ringfall-jump.ts` checks it (`checkJump()` in the sim gate); the bot never sets out, and a raid without `jumps` plays as before. `window.ringfallJump` stands the player at such a core for the shots.
`meta/sortie.ts` holds the sorties' meta: `sortieTargets()` lists the holdings of the islands next
door the player may attack (the game's own islands', `aiNodes()`, and other players' as their islands last showed them, `cachedHoldings()` in `island-net.ts`, read with the neighbours; within the trophy band,
nearest trophies first); a sortie on another player's holding reports how it ended to their island (`reportRaid()`, `POST /api/islands/:code/raids`, the island's `raid` op in `worker/island.ts`: captured, the holding goes back to the robots and the owner's log says 取られた with the stars and the trophies the attacker's settle won, under the island's day shield, a new island's protection and loss cap; else 守りきった), and the owner's next sync makes it the robots' and moves those trophies (`applySync()`; the view's `raided` keeps a holding lost past the bounded log); a holding lost never takes its owner's things: its 島の守り come back to their stash (`keepParcels()` in `profile.ts`, through the hub), and income collected from it after it was taken goes back out of the cash (`clawBack()` in `meta/income.ts`, `takenBack()` in `island-net.ts`); nothing holds the holding while the sortie is played (`scripts/ringfall-real-raids.ts`), `sortieStart()` gives the raid's `Start.sortie`, and `settle()` treats a
sortie as away from home (as a field raid): the player's island, depots, ways in, explored map and
nodes taken back stay as they were, the stars move the trophies and 核 · 制圧 pays the attack's reward (never the owner's
島の守り), and a holding taken is recorded (`Profile.raided`, v49) and is no target
for `SORTIE_META.regrow` days. `npx tsx scripts/ringfall-sortie-settle.ts` checks it (`checkSortieSettle()`).
An attack's stars also count toward 今日の星 (`meta/daily-stars.ts`, `Profile.daily`: the stars of a calendar day in Japan, `DAILY_STARS.goal` of them paying 今日の箱 once that day) and the trophies toward トロフィーの道 (`meta/trophy-road.ts`, `Profile.road`: each milestone of `TROPHY_ROAD` paid once, by the best trophies held, cores at the leagues' floors), both paid in `settle()` (`Settlement.daily` / `road`) with no clock; the camp's head shows the day's stars, the results and the banner back from a sortie what was paid, and the signal station the road (`view/goals.ts`, docs/ringfall/daily-stars.md).
A raid of the island is one battle (陣取り戦, `sim/battle.ts`, `CONQUEST` in `config.ts`), given by
`newRun(..., { battle: { factory } })` (`State.battle`); a raid without it, as the sim gate's tables
play, has none. It goes on for as long as the raid does: a raid has no time limit and the HUD
shows no clock (the limit, its 時間切れ and the next reinforcements' seconds on the HUD were
**removed**, code deleted 2026-11-29; revive from Git history, not a feature flag); a raid ended
sooner has the rest reckoned to `CONQUEST.time` (`finishBattle()`). There are no points and no
winner: whoever holds each node as it ends holds it the next day.
Squads (`BattleSquad`) come out of the nodes: the player's from the camp's factory (`FACTORY`,
`Profile.factory`, built at its station like a hideout module, `buildFactory()`), the enemy's the
more the more it holds (also from `NET_EDGE`, the nodes whose `POI_DEFS` name a landing ground, and in answer to the player's ground), and the
rogues' from the wild now and then (`CONQUEST.rogue`), which fight at a node and move on but take
none. Squads walk the links (`walkLine()` paths traced as
the raid starts, then forgotten), attack a neighbouring node or defend one of their side's, and take
a node by standing at its core for `CONQUEST.capture` seconds with none of its holders there (its
garrison counts wherever it stands and comes to the core). Near the player or the teammate
(`CONQUEST.near`) a squad is robots in the world: the player's own in `State.friends` (`Enemy.friend`,
blue; they fight the other sides with the faction rules and their shots never hit the player or the
teammate, `stepFriends()` in `enemies.ts`; a squad of them within `SUPPORT.reach` of the player or the
teammate goes for the robots fighting them, seen or not, `support()` in `factions.ts`), the others in `State.enemies` (`Enemy.battle`, which may
walk onto the player's nodes and which garrisons fight, `hostile()`); beyond `CONQUEST.far` it is
numbers again, with each member's health as it was. Away from both, fights and captures are
reckoned every `CONQUEST.tick` seconds in numbers by `sim/reckon.ts` (`reckonFights()`, then
`reckonCaptures()` with the world's robots by each core between them; plain data in and out, no
`State`), and when the raid ends early `finishBattle()`
reckons the rest so; it pushes no event. The next day takes the nodes as the battle ended
(`RaidDay.battle`). `battleFocus()` gives the objective (`objectiveSteps()`) and the bot a node of the
player's under attack, or one their robots are taking.
The battle is meant to be seen (island-v2.md, 手触り). The enemy's squads land (`landingPlan()`): by
dropship on the titan's pad (`PAD`) or by boat up the harbor's channel on the north shore (`SHORE`,
not while the player holds the wreck), stepping ashore `CONQUEST.land` seconds after setting off
(`BattleSquad.ashore`; `Battle.landings` for the view, event `landing`), and walk across the enemy's
nodes (`BattleSquad.via`) to a node of the player's. The factory's squads come out of the camp's
gate (setting off from the camp or the node by it) or a held node's depot (`DEPOT + k`;
`Battle.departs`, event `squadOut`), and one goes to hold each bare node of the player's next to
the enemy before any attacks. Walking a link in the world a battle squad goes in a column
(`CONQUEST.column`, `inColumn()` in `enemies.ts`). The player's squads within `CONQUEST.rally.reach`
of the node the player attacks (a front node whose core is within `rally.near`, or the core being
captured) come round its core (task `rally`, `Battle.rally`). The enemy's robots at a core of the
player's set `Battle.threat` (event `nodeThreat`): the core pulses red in the world and on the
map (the red arrow at the screen's edge that pointed to it, and to a counter-attack and a siege's
wave on their way, was **removed**, code deleted 2026-11-29: the player could not tell what it
meant; the red marks of the direction a hit came from stay). A node that
turns the player's draws a counter-attack (`COUNTER`, `dueCounter()` in `front.ts`, `Battle.counters`):
`COUNTER.delay` seconds on a squad lands bound for it (event `counter`, `BattleSquad.counter`; named for
an AI player at once, as any squad bound for a holding of the player's, and told so), on top
of the enemy's limit; `atRisk()` gives the player's nodes an enemy squad is bound for or is taking
(a slower pulse on the map, the core and the bar's blue end). `Battle.left` keeps the nodes as the
player left, so the results tell the battle after leaving from the raid.
`view/battle.ts` draws the battle from afar: the landing craft and their beams, the battle's
robots past `thingsFar` and the squads that are numbers out to the fog as instanced figures
(`columnPoints()`), and the gate's and the depots' light as the factory's squads come out.
The long-term goal is how many of the twenty-one nodes the player holds (`view/row.ts` draws them as
one tug-of-war bar, blue from the left and red from the right, a segment a node, at the title, the
HUD's top, the camp's line and the results; its boundary slides when a node changes
hands and flickers while one is fought over). Island liberation / 決戦 / prestige reset is gone
(docs/ringfall/design-direction.md): the titan and pad stay as a boss POI, but killing the titan
never frees the island or resets the factory. The hideout is the mid-term one: three modules (医務室, 倉庫, ポーチ: what every raid feels) built level by level from
valuables and credits taken from the base's counts, each level needing only the module's level before it
(`build()` in `profile.ts`; a level is paid when it starts and stands once its minutes, `BUILD`, have passed by the clock, one at a time for the modules and the factory together, `Profile.building`, `finishBuild()` in `meta/building.ts` applied whenever the camp looks and as a raid settles, docs/ringfall/build-time.md; what comes next is read past the level building, `plannedHideout()` / `plannedFactory()`; levels and costs in `HIDEOUT`, effects in `HIDEOUT_EFFECT`, both in `config.ts`; `meta/hideout.ts` holds the pure
helpers). The workshop's cards and the factory's show each level's effect as was → now with what
grows lit (`moduleGauges()`, `factoryGauges()` in `view/hub.ts`). A workshop card (`moduleCard()`) is whole with nothing to open: under the gain, what the next level takes as chips (have / need; one the base lacks is lit, and pressed shows where it is found on that card), then the two ways up: レベルを上げる with what the base holds, or 足りない分を買って上げる, which pays the trader's price for what is lacking with the level's credits (`buildBuying()`, `shortPrice()` in `profile.ts`; what is bought goes straight into the level); the ladder of every level is folded under 全部のレベルを見る (
`view/hub.ts`; the factory's panel reads 今の工場, then 次の段 with its build, its ladder folded under 全部のレベルを見る); each module's mark (`MODULE_ICON`, drawn in `view/icons.ts`) also stands where its
effect shows (the shelves' issued heals, the stash's count, the pouch). Their benefits act in the meta: `takeKit()` lends the infirmary's heals, and `stashCap()` and `pouchSlots()` grow. The trader sells every valuable from the start (`META.materials.markup`), so credits stand in for a part a level lacks. The 作業台 (the trader's materials by rarity) and the 無線機 (a report of the next raid's boosted POI) were **removed** (code deleted 2026-11-28, with the workshop's list of 道, which the world map draws; revive from Git history, not a feature flag). `Profile.seed` is the next raid's seed, fixed at the base. The top levels
ask for cores.
`sources()` derives where each valuable is found from the loot data (`BIN_VALUABLES` by each POI's tier, `TOP_BINS`,
`VAULT`, `ROBOT_DROPS`), for the workshop's hints.

```bash
npm run sim:ringfall     # gate 2: bots of three skills play whole raids headless, in each region,
                         # then the hideout's pacing replays the meta with those raids, then each
                         # skill plays 30 days on one profile with the island carried, each
                         # raid a battle with the factory the profile has built
                         # (scripts/ringfall-campaign.ts, also runnable alone); raids run
                         # in parallel, one process per physical core, the reservoir's (the longest)
                         # first, beside the campaign's months (a process per skill, started first)
                         # (RINGFALL_SIM_JOBS=n or `--jobs n` to set, 1 = in turn; default from
                         # scripts/ringfall-parallelism.ts, not logical SMT threads)
                         # every failing check is printed, not the first alone;
                         # RINGFALL_SIM_CHECK=checkFront,checkIsland runs only the checks named
                         # (about 12 s) and stops after them
npm run bench:ringfall   # the sim's weight on ten fixed raids: CPU seconds and a hash of the outcome,
                         # run before and after a change to the sim (see the sim gate's speed below);
                         # raids run in parallel by default on physical cores (RINGFALL_SIM_JOBS=n
                         # or ` -- n`, 1 = in turn), lines and the outcome hash stay in the same
                         # order as a single process
npm run models:ringfall  # the model rules (docs/ringfall/models.md): budgets, palette, hit spheres;
                         # fails when one is broken, silhouettes in shots/ringfall/models/
                         # `-- --sheet` (after a build) also draws every model as the game draws it
                         # (view/modelsheet.ts, the page's `?models`) to sheet-*.png there
npm run lint:ringfall     # the screens' rules read from the code (docs/ringfall/ui.md), in seconds and
                         # inside `npm run build`: colours only from view/palette.ts (`UI`), the type
                         # scale, the loaded weights, radii, no inline styles; `-- --write` rewrites
                         # the stylesheet's palette block from palette.ts
npm run look:ringfall -- <place> [--r 120] [--base]
                         # one place in about a minute and a half: the tour's cameras near it
                         # (scripts/ringfall-tour.mjs, shared with gate 3) and four from above,
                         # a top-down crop, each compared with the place's baseline, and every
                         # 4 m cell of the world whose ground or boxes changed, those past the place first;
                         # and the place measured as ground to fight over (field below) and as what it is
                         # built of (variety below), compared with its baseline's numbers; take a baseline
                         # with --base before changing a place, look after
npm run field:ringfall -- <place>|--all [--r 120]
                         # cover and sight of a place in seconds (docs/ringfall/field.md): cover within
                         # 8 m, sight, lanes past a grunt's engaged sight, exposed ground; a map in
                         # shots/ringfall/field/; no pass or fail, the numbers move with a change
npm run variety:ringfall -- <place>|--all [--r 120]
                         # what a place is built of (docs/ringfall/field-design.md): cover against large
                         # pieces, the most used loose object, objects found at most POIs, pieces of the
                         # same shape, the landmark; one place lists what repeats and where
npm run world:ringfall   # the world as a whole in about 30 s (docs/ringfall/world-rebuild.md): each link of
                         # FRONT_LINKS walked by the bot's path finding and measured every 4 m on the ground
                         # between (open share, longest open run, loot gaps, the way's width, a second way),
                         # link lengths, the land's area and relief; a map in shots/ringfall/world/;
                         # no pass or fail, compared with the targets in that doc at each stage
npm run shots:ringfall   # gate 3: the build played in Chromium (a reservoir raid to the end, a harbor raid
                         # to its first fight, a tour of both); screenshots in shots/ringfall/;
                         # its seven parts run two at once in processes of their own (SHOTS_JOBS=n),
                         # `-- --part extra` (raid, phone, rules, meta, battle, push, extra) runs only
                         # those named, which is how one change's screens are looked at; every
                         # screenshot's page is measured first (scripts/ringfall-ui-audit.mjs: text cut,
                         # off the screen, showing through a plate, overlapping, too small, too close to
                         # its ground, bare on the world, a phone's button too small) and a finding not
                         # in scripts/ringfall-ui-baseline.json fails the gate (`UI_AUDIT=write`
                         # rewrites that list once findings are fixed; it only shrinks)
```

- `src/ringfall/sim/` is the game: pure TypeScript, metres and seconds, `step(state, input, prevCrouch)`
  per 1/60 s tick. Aim assist (slowdown, pull, the hit cone) lives here, so bots and people get the
  same help. Every solid is an axis-aligned box spanning `y0..h` in `map.ts` (floors, roofs and bridges
  float); build structures with its `building()` (one storey), `tower()` (several storeys with stairs
  inside, at both ends with `twin`), `bridge()` and `stairs()` helpers, whose risers stay under the
  step-up height, `shell()` (four walls with holes for doors and windows, which must not overlap),
  and the larger pieces made of them: `hall()` (a shed with roller doors, mezzanines and columns),
  `catwalk()`, `gantry()`, `rowHouses()`, `compound()` (a walled yard with gates), `tank()` and
  `lattice()` (an open steel tower with stairs); `lift()`
  raises a structure onto a deck and `paint()` repaints its walls (a ship's hull as steel plate).
  `mezzanine()` is `hall()`'s mezzanine on its own, `disc()` a round of columns, `dish()` a tilted
  parabolic dish of columns, and `strand()` / `stay()` a cable as blocks stepping along it.
  Each POI's buildings are a function of its own (`supply()`, `quarry()`, `relay()`, `pad()`,
  `wreck()`, `yard()`, `smelter()`, `station()`, `waterworks()`, `lodge()`, `cannery()`, `coldstore()`, `terminal()`, `carpark()`, `robotworks()`, `highrise()`, `powerplant()`, `control()`, `assembly()`, `launchpad()`, `fuelDepot()`, `radar()`), as is each district's (`heartTown()`, `damFace()`,
  `plateau()`, `village()`, `factory()`, and the machine city's grid of streets, glass towers,
  offices and elevated line round its station, `city()`, painted from steel tints 8 and 9). The helpers take their sizes from a `Scale` (storey,
  walls, doors, windows, roller doors, stair width): `WORKS` for industry (4.5 m storeys,
  half-metre walls, doors 2.4 by 2.8 m, roller doors 6 m high), `HOME` for homes and farms
  (3.2 m storeys, larger rooms and windows), `INTAKE` for the dam's intake tower (5 m storeys), and
  the older `HOUSE` (3.4 m) for the drowned town and the harbor's smaller buildings. A function that builds on more
  than one floor returns `Floors` (each group of boxes with the level it stands on; a `loose` group,
  such as a catwalk out over a cliff, is lifted without pressing the ground under it). The
  reservoir's POIs, built to these scales:
  - the supply depot (`WORKS`, about 220 m across, on the dune coast), the base's plant for the
    ring's segments: the assembly hall (`ASSEMBLY`, 150 by 40 m and 40 m high) with a ring segment
    60 m long half built on its floor (`SEGMENT`, `ringSegment()`), overhead cranes whose runway is
    walked from an open stair tower to a cab, one crane fallen onto the floor in steps walked up to
    a mezzanine, its south cladding torn open over the segment (`GASH`) and the rails out of its
    segment door; a long shed 66 m long, a four-storey office block, silos 32 m high, a beached
    tanker whose bow rises 38 m, a watchtower sunk two storeys into a dune, dunes up to 13 m and a
    bluff 26 m over its west side;
  - the quarry (about 250 by 140 m of terraces, rust-red bedrock): a rim yard at 0 with the
    processing plant, terraces at -7 and -16 and the floor at -25, joined by haul roads, iron
    stairs bolted to the terrace walls and a tunnel cut from the top terrace down to the floor
    under the middle one; its landmarks are the bucket-wheel excavator on the top terrace's east
    end (`BWE`, `excavator()`: a machine house climbed by a stair tower, a mast 48 m high, and a
    boom whose walkway steps down over the middle terrace to a cab, the wheel 18 m across cutting
    into the pit's edge) and the conveyor from the plant down to the floor; its ways up are wide iron
    stairs from the top terrace onto the ground on five sides and between the terraces
    (`QUARRY_EXITS`, `rimStairs()`, from the floor as it lies at each foot), and two lifts from the
    floor to the south and north rim (`QUARRY_LIFTS`: cables ridden as the ziplines are, always up),
    which the sim gate walks and rides (`checkQuarryExits()`);
  - the relay (an orange sandstone mesa, 170 by 100 m on top at +27.5, cliffs 22 m to its foot):
    the base's station for talking to the ring: a dish 56 m across tilted west (`BIG_DISH`,
    `dish()`), its rim 49 m over the top and its lowest edge reached by a stair tower, two small
    dishes, a red-and-white mast 62 m over the top, the equipment block and a walled compound,
    reached by a road up the scree and a ledge cut into the south face, or by a stair tower bolted
    to the west cliff;
  - the landing pad (a concrete plateau 245 by 135 m at +16 on top of a dam 30 m high over the
    lakebed): the titan's arena, a runway, two hangars, the control tower, and in front of the
    dam the intake tower (stairs down from the crest, windows over the lakebed, shut at the
    bottom) and the outflow pipes; north of it, in the `anchor` area's frame, the tether's anchor
    (`anchor()`, sized by `ANCHOR`): a round plinth 84 m across built of `disc()` columns, flush
    with the pad and so walked onto from it (stairs up from the ground on its north and west), a
    clamp ring on it, and the tether's broken shaft, 22 m square and up to 104 m over the pad,
    with a steel scaffold nine storeys up inside it to a windowed gallery.
  In the harbor the smelter (`WORKS`, about 110 by 60 m inside its fence) is a blast furnace
  works: the furnace's hearth against the cast house, its shaft to a railed deck 34 m up reached
  by an open stair tower, its top and uptakes past 50 m; three hot-blast stoves 32 m high in a
  row east of it, the skip incline climbing to its top over the north lane, ore heaps along the
  north edge either side of the road out, the rolling mill bridged at roof height to the cast
  house and to the five-storey control block, the dust catcher, two stacks (60 and 48 m) and a
  cooling tower to the west and south-west, slag heaps to the east. The container yard
  (`YARD_BLOCKS`, about 150 by 90 m inside its fence) stacks 40-foot containers up to four high
  in blocks, alleys between their groups of rows, a rubber-tyred gantry (`GANTRIES`) over a north
  and a south block climbed from the main lane, a low island of boxes down that lane, an apron in
  the south-east where the street and the roads from the viaduct come in, the three-storey
  terminal office and the gate house; north of its fence two quay cranes (`QUAY_CRANES`,
  `quayCrane()`) straddle the freight line, the east one's boom 40 m up over the old sea floor and
  climbed by an open stair tower to its deck 34 m up, the west one's boom raised to 96 m, the yard's
  landmark; the ring's fall slid the top box of each stack a little along its bay. The wreck (`SHIP`, `wreck()`) is a
  container feeder 140 m long and 26 m in the beam lying on the old bay floor: three `WORKS`
  storeys of hull holed on both sides, bulkheads cutting the holds, stairs at both ends to the
  main deck, deck cargo stacked in bays (`DECK_BAYS`) with gaps between them, the accommodation
  block five storeys over the deck with the bridge's wings over both sides, the funnel, and
  containers lost overboard on the sand.
  The world was the ground base of an orbital ring (the brief's 「世界の由来」), and the fallen
  tether lies east and west through the anchor in four lengths 12 m across (`TETHER`, each a
  `tetherPiece()`): the root end, its back level with the plinth's top; a corridor through the
  one west of the pass road; rubble stairs up the side of the far west one; gaps between them to
  walk through. Steel tints 5 to 7 are the tether's composite skin, its ribs and its scorch.
  The districts: the drowned town on the lakebed (-14 m, 150 by 210 m, mud banks up to 7 m, a
  church spire, roofs sticking out of the mud, the old bridge's piers, a sunken bus), the
  plateau over its west side, the terraced fields climbing in 4 m steps from +2 to the hill at
  +14 (farmhouses, barns, a windmill, a temple, chest-high dry-stone walls), and the works and
  housing on oil-stained concrete (a sawtooth shed, a water tower 28 m high, a multi-storey car
  park, four blocks of flats). The marsh in the south-west is still open ground.
  The world is laid out area by area (`areas.ts`): each area (a POI with the ground round it, a
  district, the harbor's bay in one piece, the heart of the reservoir round the drowned town) is
  written in a frame of its own, shared by its basins in `terrain.ts` and everything built on it
  in `map.ts`, and `AREA` places that frame in the world (`POI_AT` places each POI's own frame
  inside its area's, which `AT` in `map.ts` follows). The roads, cuts and crags between areas, the
  railway's viaduct and the ways in are written in world coordinates; `FRAMES` names every frame
  (areas as `area:` and the id) for the shots gate's cameras. The ground is a height field (`terrain.ts`): the POIs and districts are basins
  (`BASINS`) at their own `LEVEL` (the quarry floor at -25 m, the lakebed at -14, the harbor's
  salt flats at -3, the fields from +2 to +14, the pass at +15, the dam crest and the pad at +16,
  the mesa at +27.5...), joined by roads (`ROADS`) that ramp between levels, and canyons (`CUTS`:
  the spillway, the gorge under the railway bridge). Nested walled basins make terraces (the
  quarry's): the lowest shape at a point wins, so each sits inside the one above it. Shelves
  (`SHELVES`) can still run along a basin's wall, though none does now. Between them lies open walkable ground, the "ground between" (`betweenAt()`,
  surface `野`): a smooth surface relaxed to meet every basin and road at its level, with low
  rolling hills. Landforms (`LANDFORMS` in `terrain.ts`: banks, washes and hollows, written in their area's
  frame, slopes kept walkable) are added to it as the rolling is, so the ground itself closes
  sightlines between the POIs (world-rebuild.md, stage 1; the launch site's plateau so far); the view
  paints a wash's floor as gravel and a bank as scrub (`landformAt()`). Shapes marked `walled` (the lakebed, the quarry pit and most ramps cut into them,
  the railway's embankments, the channel, the headland) take no part in it and keep cliffs all
  round. Unclimbable high ground (capped near `HIGH`, 28 m) is left only in `CRAGS` (the mountain
  belt between the regions and rock outcrops) and beyond the coast; ground steeper than `STEEP` is
  a wall, dropped down but never climbed. Each shape may name its `ground` (`Ground`: dune, mud,
  quarry, sandstone, scrub, oiled, concrete, salt, paved, and the city's asphalt, its lane paint laid by the view from `CITY_LANES`), the colour the renderer and the world
  map paint it in (`groundOf()`); the quarry's and the mesa's also colour the cliffs round them
  (`cliffGround()`). It changes no rule. A road's levels are spaced evenly
  along it, or belong to its points with `atPoints`; a ramp reaches the level of the basin it runs
  into at that basin's edge, or it ends in a cliff. The coast is the outline of the land masses in
  `LANDS` (`offshore()` gives how far a point lies outside it), and the world's bounds are
  `WORLD.x0..x1` and `WORLD.z0..z1` in `config.ts`; no code assumes either is centred on the origin.
  The railway bridge's deck is in `DECKS` (`map.ts`): the bot's and the hunters' path finding and
  the robots' `groundLevel()` treat it as ground, which is how they cross between the regions on it;
  everything else built up off the ground is out of their reach. Boxes are
  written on ground at 0 and lifted to their area's level by `onLevel()`, points by `onFloor()`
  (`map.ts`); the ground is pressed flat at that level near every authored box and point. What
  must stand on a cliff without pressing it (the quarry's conveyor and iron stairs, `cliffStairs()`,
  the stone steps between the fields, the roofs in the mud banks) is laid once the ground is
  built (`LAID`). The ways into the lakebed, the quarry, the pad, up the mesa and through the
  fields are among `KEPT_ROADS`: kept clear of scattered cover and pressed along their middle.
  Hamlets (`HAMLET_FRAMES` in `map.ts`: a few buildings and a bin or two, no robots) stand on the
  ground between, each flat at the level under its middle. Outposts (`OUTPOSTS`: in the harbor a
  substation, a fuel depot, a marshalling yard, a wharf and an engine depot; in the reservoir a
  substation and a pumping station) are larger ones, each with a squad of two (three at the node and the dock town below; `Hamlet.guard`,
  joined to `ROAMERS`) and its whole yard pressed flat. From them the works run to the POIs
  (`WORKS_LINES`, laid once the ground is built): power lines on pylons, pipelines high enough to
  walk under, and a freight line and its spur with wagons left on them as cover. The harbor's
  sixth and seventh outposts have no lines: where the ring came down on the dry bay north of the
  wreck. The ring's node (`ringNode()`, sized by `NODE`) is a steel drum standing at the bottom
  of a crater (`CRATERS` in `terrain.ts`, a bump in the ground's field with gaps to walk down
  through), corridors running straight in at ground level to its core and a glowing column
  (`GLOWS`, drawn by the view) seen across the bay, a ring of halls a storey up round them, a roof,
  a breach torn open where a piece of the ring struck it. West of it the dock town
  (`harborTown()`, sized by `TOWN`) is blocks round a freight station with the line on a viaduct
  round it at roof height; the line's spur east toward the node broke where the ring came down,
  and falls in strides into the node's west corridor (`TOWN_SPUR_FALL`, laid once the ground is
  built). An outpost may name a `yard`, the ground pressed flat round it, which is walked ground
  (`FlatShape.walked`): `highGround()` measures it against the levels pressed under it
  (`baseLevel()`), not the field, so a raised yard and the crater's rim are walkable.
  Perimeter fences (`FENCES` / `FENCE_RUNS` in `map.ts`, boxes of kind `fence`) close the open
  ground round some of the base's works: they stop bodies, not sight or shots (`rayWorld()` in
  `geom.ts` passes them, `cover.ts` offers no cover behind them), and leave a gate wherever a
  street or a kept road crosses and a gap wherever something built stands in the way.
  The ring's own wreckage (`RING_WRECKS` / `RING_RUNS` in `map.ts`, laid once the ground is built)
  lies on the open ground of both regions: box girders 20 m across whose backs stand 18 m over the
  ground, in lengths along x or z that close the open ground into ways. They are crossed only where
  they are broken (gaps between lengths), through a hollow length (`tunnel`, its sides torn open),
  over a length leaning across one (`lean`, its high end an arch to walk under) or up a heap of
  rubble (`rubble`) onto the back, whose far side is a drop with no way back up. Like the fences
  they are in `PLACED`, so the streets route round them.
  Towns (`TOWN_FRAMES` in `map.ts`: the lakeside town on the reservoir's ring road) are streets of
  houses, shops and a filling station, each building at the level of the ground under its own
  middle so a town follows the land, with a squad walking their streets (joined to `ROAMERS`).
  Streets (`STREETS` in `streets.ts`) join the POIs, outposts, hamlets and ways in over the open
  ground. They change no ground: `scripts/ringfall-roads.ts` routes them round cliffs, high ground,
  water and `PLACED` (everything placed before the streets are lined) and prints the lines pasted into
  `STREETS` from `ROUTE_PLAN`; the view lays their asphalt and paint (`view/streets.ts`, merged into
  each chunk), the world map draws them, and `STREET_SIDE` in `map.ts` lines them with lamp posts,
  signposts and queues of abandoned traffic. `offStreet()` is the lookup the scatter and the view use.
  `scatterCover()` then fills the open ground with set pieces in real sizes, each region from its
  own menu of them (`SCATTER_MENU`, weighted, docs/ringfall/field-design.md): the reservoir's
  dry-stone walls, culvert sections and pieces of the ring among outcrops, ruins, trucks, pallets
  and sandbags; the harbor's containers, mooring blocks, cable reels and boats on the dry bed; the
  launch site's cable drums, blast deflectors, equipment cabinets and propellant tankers, with no
  containers or pallets; the vehicles and small things as `prop` boxes drawn by `buildProp()`. Each
  region draws from its own grid and seed (`SCATTER`), sparse on the salt flats, only a street's
  leavings in the city (`urban`: cars, barriers, trucks, buses, shelters, planters, kiosks, vending
  machines and containers), off the streets'
  asphalt, and on the ground between gathered along the streets with only a few clumps
  (`clump()`) away from them, keeping clear of the stops and parties' stops (`STOPS`, `PARTY_STOPS`),
  authored points, patrol routes and the roads that are the only ways between areas (`KEPT_ROADS`,
  also pressed to their own floor). Its clearance tests and the terrain's shapes are looked up in
  spatial buckets (`Near` in `map.ts`, `BUCKETS` in `terrain.ts`, checked against a full scan by
  `checkTerrainIndex()` in the sim gate), so loading stays fast as shapes are added. Places that
  scripts and the world map name are data in `map.ts` (`FRAMES`, `LANDMARKS`, `STOPS`).
  Tuning numbers are in `config.ts`. `npm run sim:ringfall` first
  checks that every authored point (POI entries, ways in, bins, loot, squad posts, patrols) stands
  on a floor and not inside a box, and that the pass and the railway bridge are walkable end to end.
- The player moves fast (`PLAYER`, `CLIMB`, `ZIP` in `config.ts`, `player.ts`): a sprint of 7.6 m/s;
  a jump out of a slide adds `slideJumpBoost` up to `slideJumpMax` (a faster slide keeps its own
  speed), the air keeps it, a landing with the crouch held slides on (event `slide` with `chain`),
  and above a sprint's speed the ground bleeds the speed off at `overspeedDecel` while the player
  pushes that way; a jump pressed in the air waits `jumpBuffer` for the ground. Running or jumping
  into a wall or cliff whose top is within `CLIMB.reach` of the feet climbs it hand over hand and
  mantles over (`tryClimb()`, `ledgeAhead()`, the wall read by `boxTopAt()` in `geom.ts`); the top
  must be ground to stand on, never the high ground (`highGround()`), past the coast, or a fence,
  and a ledge within `MANTLE.reach` in the air is the plain mantle as before. A cliff's face is a
  wall at any speed: on foot the body never rises onto steep terrain above its feet (a step that
  would slides along the face on one axis), and in the air never onto steep terrain above the
  ground it left (`Player.airFrom`, `offFace()`), so neither running nor hopping creeps up the
  crags. Ziplines (`zips.ts`): `layZips()` in `ziplayout.ts` lays a cable for each link of
  `FRONT_LINKS` between mast spots near both ends' cores (`mastSpots()` in `map.ts`; the camp's
  outside its gate), the tightest line over the ground and everything built, over pylons whose
  legs stand on open ground, as `ZIPS` (`ZIP_MISSING` names a link with none, `ZIP_BOXES` the
  masts and pylons, last in `BOXES`; the scattered cover keeps out from under the cables). A
  cable is up while the player holds both ends (`zipUp()`; the camp always), so lines come and
  go as nodes change hands, and a rider whose cable is cut falls. The use key near a cable that is
  up (`useTarget()`, kind `zip`) or a jump into one (`grabInAir()`) takes hold; the rider goes the
  way they face at `ZIP.speed`, slows over `ZIP.brake` to `ZIP.arrive` and lets go at the end, and
  a jump lets go anywhere with the speed kept. A teammate beside the player in sight rides behind
  them and comes down beside them on landing (`Player.zip.carry`, `zipFall`), as on the leap;
  else it catches up as ever. Robots never ride; a rider is shot as anyone. The bot passes
  `Input.noClimb`: it neither climbs nor rides, since its paths (`nav.ts`) run on the ground. The
  sim gate checks all of it (`scripts/ringfall-movement.ts`) and prints the course times (sprint,
  slide-jump chain, zipline over 120 m of the salt flats), the climbs and the cables in balance.md.
- `awareness.ts` decides who knows about the player: sight cones fill a detection meter, noise
  (shots, sprinting) sends squads to look, and at most `AWARE.maxSquads` squads fight at once.
  A fighting squad tracks the player only while a member sees them (`knownSpot()`), or for up to
  `AWARE.coverHold` while members sit at cover and the player has not moved off (`stepSquads()`).
  Members get their first shot one after another, nearest first (`AWARE.react`); a grunt fires its
  first burst from the open, strafing (`Enemy.opener`), and takes cover after it. A robot turns at `TURN`
  and fires only ahead, and takes more damage from behind (`FLANK`): going round is the intended play.
  Robot shots (`SHOT`, `ENEMIES[].orbSpeed`: 110 to 140 m/s, all but the titan's rockets) cross 40 m
  in about 0.3 s, too fast to sidestep once seen; they are led, re-aimed for every shot while the
  robot sees its target, and stray more with distance. A fighting robot fires at a target it sees
  out to its engaged sight (`SIGHT[].range` times `AWARE.engagedRange`); its preferred distance
  (`ENEMIES[].range`) only steers where it walks. A hit from beyond the robot's engaged sight is
  answered (`RETURN`, `shotFromAfar()` and `fireRange()` in `awareness.ts`): for a few seconds after
  each such hit the squad's grunts and heavies see and fire out to `RETURN.range`, and members
  without a line walk toward the shot; that far off the bolts' stray makes the fire mostly
  suppressing. A target standing still is pressed (`SHOT.still` to `SHOT.follow`): a tighter stray
  and fan, a shot more a burst, a short pause and a quicker next wind-up, so trading shots in the
  open with one robot head-on is about even, and moving, going round or ducking behind cover wins
  it; robots shooting at the same target lengthen each other's pauses (`SHOT.share`), so two do not
  fire twice as hard as one. Past the distance it likes, a robot steps in while it winds up and
  fires (`DODGE.closeIn`). The sim gate's `duel` lines (`scripts/ringfall-duel.ts`, runnable alone
  for the whole table) are one robot against a lone player in the open, standing, strafing,
  shooting its back and from behind a low wall; keep them within the targets in balance.md.
  A burst starts only with the target in sight, so
  the glow means "get behind something", not "step aside". A squad of two or more that has had the
  player pinned to one spot for a few seconds, or has seen them backing away, sends members round it to either side
  (`PINCH`, `pinchSpot()` in `enemies.ts`). A squad that loses sight goes after the player
  (`PURSUE`, `stepSquads()` and `pursuitSpot()`): to the last sighting carried on along their
  motion, its members split to either side of it and then sweep round it; the player's sounds
  and hits on it tell it where they are now (`learnSpot()`), and it gives up only after
  `AWARE.chaseTime` without news. Aim pull (`ASSIST.pull`) works while aiming down sights, not for hip fire on the
  move; healing is slow and heard (`HEALS`, `NOISE.heal`).
  `cover.ts` precomputes the spots grunts hide behind. The sim gate's `crowd` column is the most
  squads / robots fighting at once, and `flank` the share of hits from behind or by ambush; keep them
  within the targets in `docs/ringfall/balance.md`. Its `meet` column is how often the player meets
  robots: the seconds to the first fight, the longest stretch with none, and the squads met per
  raid (of them, those of no POI); `c/min` is the squads met per minute of raid.
- `factions.ts` is the robots between the POIs. The walks of `MOBILES` (`map.ts`) go out and back
  between nodes by a way traced once per world on the ground's fields (`walkLine()` in `hunt.ts`;
  the fields are forgotten at the raid's start, so a raid plays the same in any process). The robots
  are of two factions (`FACTION`): the enemy (red) and the rogues (yellow, `Enemy.rogue`), hostile
  to each other and to the player. The rogues hold no ground (every outpost's guard is the
  enemy's); `ROGUE` gives how many of their ranked walks go out at the enemy's strength. Squads out between the POIs find the other faction by square and fight it with the shots
  they fire at the player (`fightFoe()` in `enemies.ts`, `damageRobot()`, `fall()` in `combat.ts`);
  POI garrisons take no part. Squads that move about make for where the player is heading
  (`interceptSpot()` in `awareness.ts`, `INTERCEPT`), squads of three or more split at once
  (`SPLIT`). What the player saw or
  heard of them is `State.contacts`, drawn on the map. `checkFactions()`, `checkPatrols()`,
  `checkIntercept()` and `checkSplit()` in the sim gate check them.
- Some robots wear armour plates (`Enemy.plate`, a rarity tier, drawn in that rarity's colour on the
  chest and shoulders): body hits from a weapon of lower rarity are cut by `PLATE.mult` in
  `config.ts` and show no damage number (sparks and a ping instead), weak points pass in full. A
  node's garrison wears its `TIER`'s plates (the vault guard, `Member.plate` in `map.ts`, at least
  `VAULT.guardPlate`), the raiders `RAIDERS.plate`. A piercing hit that lands with the shield gone breaks the
  plate off (`plateBreak`; `Enemy.wore` keeps what it came with). The factory's robots hit plates as
  the trader's shelf arms them (`factoryRarity()` in `battle.ts`), the rogues as `PLATE.robots`.
  Plain bins hold gear seldom and never past rare (`BIN_GEAR`, a hash of the seed and the bin);
  epic and legendary guns come from vaults, plated robots and raiders (`robotGear()` in
  `combat.ts`, a hash of the seed and the robot), the titan and the trader.
- What holding a node opens is data in `map.ts` (`POI_DEFS`, gathered as `UNLOCKS`, read through `unlocked()` in
  `meta/island.ts` and `heldUnlocks()` in `battle.ts`), and lasts while it is held: the trader's
  gear up to `shop` (`shopRarity()`, which `wares()` sells; common with no node), a start from its
  depot before it roots (`depart`, a forward base), the factory's extra squads (`squad`, `factoryMax()`), the reinforcements'
  landing on the compass (`scout`, the HUD's red chevron; the tracking radar opens this too), no boats on the north shore (`shore`,
  `CONQUEST.net.shore`), one more heal issued (`heal`, `issuedHeals()`), the leap's charge at the start (`ult`), a known mod part worn at the start (`mod`), more turrets (`turret`); every node opens something. The world map draws each node's plate as a shield and what it opens as
  small marks beside it (`drawShield()`, `drawUnlocks()` in `view/map.ts`); the trader's shelf
  opens with a locked row for each rarity not open yet, naming the nodes that open it
  (`lockedTiers()` in `view/hub.ts`). The shelves and the stall are laid out as an extraction
  shooter's: the station's own column on the left (持っていく物 as gear slots, a press on a filled one
  taking it off and on an empty one going to the stash; 買う), the stash on the right under its count
  (picked from; 売る with each price), the narrow layout's tabs in that order, opening on the left.
- `ally.ts` is the teammate: it walks the player's footsteps (`State.trail`), shoots only engaged
  robots, revives the player once the self-revive is spent, and is revived with the use key.
  Robots choose between the player and the teammate in `chooseTarget()` (`enemies.ts`), and in a
  battle also the player's own robots (`friendTarget()`, `SUPPORT`: a robot of theirs in sight, or
  one that has just hit it, is fought with the faction rules' `fightFoe()` while the squad stays
  engaged with the player, and does not give up the chase while one fights them, `stepSquads()`);
  the sim gate's `ally` column is its damage share, downs and revives, and `checkSupport()`
  (`scripts/ringfall-support.ts`) checks that the player's robots help and that a squad fighting
  them stays engaged after losing the player.
- `EXTRACTS` in `map.ts` are the ways off; `stepExtract()` in `world.ts` runs them: a craft (the dropship,
  the boat, the city's and the runway's pickups) is called by standing in its spot and comes after its time, while robots
  beam in round its `waves` point out of the player's sight and come to look at the pickup (`SHIP_WAVES`; `State.calls` keeps each call). Each region has one, a craft, and no other extraction point (`checkCrafts()`): the plateau's pickup called by a flare (the flares in the tall buildings' top bins, `needsFlare`, `Player.flares`) and the pickups only waited at (the village's, the city's north end's, the canyon floor's) were **removed** (code deleted 2026-11-29; revive from Git history, not a feature flag); the tall buildings' top bins stay as `Bin.top`, slower to search and holding `TOP_BINS`.
  The sim gate's `exit` column counts which one each run used; the bot leaves by the craft of the
  region it started in (in the home region, beginners and anyone while the titan stands or the raiders are in walk back into the camp's yard, the column's `home`), and takes only that region's POIs. The gate's raids
  start at the region's ways in in turn (raid `r` at way `r` mod their count).
- `nav.ts` is ground path finding for the bot only (built on first use); the game never reads it.
  Its A* estimates with landmarks (`LANDMARKS`: each POI's middle and the ways off, each with the
  walking distance from it, and for searches that go round the titan's sight the walk round its
  post), so a search stays narrow and still finds a shortest way; the bot keeps a path for as
  long as it serves (`replan()` in `bot.ts`). Robots beamed in from
  afar (reinforcements and raiders, `SquadState.routed`) find their way: `hunt.ts` builds a
  distance field over the ground (2 m cells; cliffs, high ground and boxes a walker cannot step
  over closed) to where they think the player is, and their walkers follow it whenever they cannot
  see whom they are after, fight or not. They beam in a walk of `REINFORCE.dist` away along it,
  and keep re-learning where the player is (`stepReinforce()` in `world.ts`) until one of their
  walkers has found the player itself: a fight only their drone joined, over a cliff, does not
  end the hunt. Walkers of any fighting squad follow such a field too while they cannot see the
  player, out to `PURSUE.reach` metres of walking (`huntStep()` in `enemies.ts`): one field per
  squad, toward the spot it is after, each member leaving it for its own point beside the spot
  only near it (`sideStep()`). Hunting parties walk to their stops by the whole world's field
  (`tripStep()`) but fight as any squad does. Patrols walk their legs straight; a robot a chase took more than
  `STRAY` metres off its post or its leg walks back by a field (`homeStep()`). A short field
  costs its reach, not the grid, and a whole-world one is found only as far as it is read
  (`Lazy` in `hunt.ts`). Only the player's own sounds and shots re-locate a squad, not
  the teammate's. Robots off the open ground (on a
  roof, inside a building) walk straight at their goal, and nobody paths inside a building.
  The cache of fields serves a raid only: `newRun()` empties it, so a raid plays the
  same whatever ran before it, which is what lets the sim gate share raids among processes.
  What outlasts a raid (copies of fields found, whole-world fields parked part found, `kept` and
  `parked` in `hunt.ts`, and the bot's searches in `nav.ts`) only spares finding the same thing
  again and gives the same answers.
  The bot (`bot.ts`) opens only bins on the ground and does not climb or ride a zipline: each POI keeps ground bins
  by its ways in and floors, and the bot walks the ground's paths up to robots on higher ground (a
  terrace, the mesa) rather than looking for an angle on them from below.
- `src/ringfall/touch.ts` is the phone layout (landscape): a floating stick on the left half, view
  drag on the right half, buttons under the right thumb (the bag button, held, beside the arc). It feeds the same `Input` as the keyboard,
  with `input.touch` set so the sim applies `ASSIST.touchPull`. `npm run shots:ringfall` drives it with
  real touch events in a phone-sized viewport before the desktop run.
- `src/ringfall/view/` renders and never changes rules: `world.ts` (three.js), `hud.ts` (DOM),
  and synthesized sound. The screens' colours are `UI` in `palette.ts`, each named for what it
  means; the stylesheet's `:root` is written from it (`var(--foe)`, `rgb(var(--foe-rgb) / 0.5)`)
  and no colour is written anywhere else in the screens' code or the stylesheet
  (docs/ringfall/ui.md holds the screens' rules, `npm run lint:ringfall` and the shots gate's
  page audit check them). `bag.ts` (`Hud.bag`) is the bag peek, shown while Tab or the phone's bag
  button is held, the game running on under it with nothing to manage, and the card a pickup slides
  in: each thing carried as its slots in its rarity's colour, its name, credits and what it is for
  (the hideout module and factory level whose next level takes it) as the
  base's marks, and the pouch's mark on what a wipe keeps. It reads the state and the profile the
  raid started from (`BagView.setProfile()`),
  and finds a pickup by comparing what is carried frame to frame. Past a sprint's speed the view widens with the speed (up to 12° on a
  zipline, half on a phone), `#fx-speed` streaks the screen's edges (hud.ts sets its opacity) and
  the wind's rush grows (soundscape.ts); a climb nods the view with each pull and dips it over the
  top; the cables are drawn while up (`World.cables`), and the world map draws them as thin blue
  lines (the quarry's lifts grey). `window.ringfallMove` stands the movement's shots up
  (`scripts/ringfall-shots-movement.mjs`). The view is set by its horizontal angle (`hipFov()` in `world.ts`): 90°
  across, up to 95° on a wide phone, at most 70° up and down on a tall window; aiming narrows it by
  the ratio each weapon's `adsFov` gives against a 74° reference, so a sight zooms the same on
  every screen. `world.ts` cuts the ground and everything built into `CHUNK`-metre
  chunks, each merged into a mesh or two with its colours in the vertices, and skips chunks past
  the fog and robots, bins and loot past the tier's `thingsFar`, so the draw calls stay bounded
  however large the world grows. Chunks within the tier's `trimFar` also carry a shadowless mesh
  of architectural trim (`trim.ts`: storey bands, panel joints, lintels, sills, coping, cladding
  ribs, fittings placed from each box's own numbers), and `scatter.ts` lays stones, stains, cracks
  and tufts on the ground out to `scatterFar` in two instanced meshes, from a hash of each cell.
  A cliff's rock is drawn per pixel by the ground's material (`CLIFF` in `ground.ts`): beds that
  wave along the face with dark seams and lit lips, upright joints, a shaded foot and a paler cap
  (the ground mesh marks a face of rock and how far up it each vertex stands); light only, no shape.
  Chunks are built only near the camera (`streamChunks()`: at once
  inside the fog, nearest first for the tier's `streamMs` a frame out to a chunk past it) and let
  go past `DROP_AT` times that, and `prebuild()` builds round where a raid starts before its first
  frame. How much is drawn is a quality tier (`quality.ts`: `QUALITY` holds high / medium / low,
  each a pixel-ratio range, antialiasing, the shadow map's size, reach and redraw rate
  (`shadowHz`; medium and low redraw it at that rate or when the camera has moved), the fog's
  distances, `thingsFar` and `streamMs`). `pickTier()` starts a device on one from its pointer,
  cores, memory and screen; `?quality=` or the settings' 画質 overrides it, remembered in
  localStorage. While a raid runs, `Governor` walks a ladder of levels (the pixel ratio stepped
  down within a tier, then the next tier, then low drawn at 30 fps) by the smoothed interval
  between drawn frames: down after 2 s over the budget, up after 12 s within it, a level that
  failed blocked for a time that doubles each failure, so it settles instead of swinging; a
  chosen tier keeps its tier and moves only its resolution. It never runs under a browser driver
  (`navigator.webdriver`) or `advanceTime`, so the shots gate draws the same thing on any machine.
  Nothing is drawn while the page is hidden. What never moves once placed (the chunks, the scatter, the cores, bins and
  depots, the robots' merged armour) is fixed by `still()` in `models.ts`, and the scene itself
  does not move: their matrices are worked out once, not every frame; a part the view poses each
  frame is named to `still()` as moving. In the camp's idle time `readyRaid()` (`main.ts`) traces
  the battle's walks for the next raid (`warmLinks()` in `sim/battle.ts`: the walks the raid's
  own `initBattle()` would trace, from the same empty field cache) and readies the shaders of
  what a raid draws (`World.precompile()`), so neither the raid's start nor its first robot of a
  kind stops for them. The HUD measures the compass only when its size changes. None of it changes what robots see (`SIGHT` is far
  inside every tier's fog). `audio.ts` is the sound engine (buses, reverb, voice cap,
  positional voices) and runs on any `BaseAudioContext`; `sfx.ts` holds every cue; `soundscape.ts`
  puts the listener at the camera, tests walls with a few `los()` rays a frame, plays the player's own footfalls by what is underfoot (`footSurface()`) and the rounds striking the world, plays nearby robots'
  steps, the wind, the extraction craft and the ambience, and turns `state.events` into cues.
  `soundcheck.ts` is the `?sfx` panel; `npm run sfx:ringfall` renders every cue offline and fails on
  silent, NaN or clipping ones, and on a cue outside its tier's loudness (`TIERS`, LUFS) or out of
  order (`UNDER`; docs/ringfall/sound.md). A voice's `level` only ranks it for the voice cap; its
  `gain` sets how loud it is. `src/ringfall/main.ts` wires input and the fixed-step loop, and
  exposes `window.render_game_to_text()`, `window.advanceTime(ms)`, `window.ringfallBot(skill)`,
  `window.ringfallFrameCost(frames)` (draw calls, triangles, time per frame with and without
  waiting for the GPU, the tier and the pixel ratio, for the shots gate) and
  `window.ringfallQuality(tier)` (draw at a tier; the gate logs the phone at each).
  `window.ringfallStep(ms)` is `advanceTime` without drawing (drawing in software is most of a
  step's cost) and `window.ringfallDraw()` draws the scene as it stands; the shots gate steps
  undrawn while it only waits on the state, and draws before each screenshot and every few steps.
- `docs/ringfall/balance.md` holds the target curve and the latest `npm run sim:ringfall -- 30` output
  (a table per region, and the hideout's pacing table from `scripts/ringfall-pacing.ts`: each skill's
  recorded raids settled in sequence with a greedy spender, the raid at which each level is built
  and every module stands at its top level,
  and the island campaign from `scripts/ringfall-campaign.ts`: the nodes held, the enemy's strength
  and the factory's level at days 5, 10, 20 and 30 of a month on one profile per skill, the first
  day each tier was held, and the nodes held, the best gun carried and the nodes changing hands by
  day; the campaign's bot builds the factory, then buys the best rifle and armour the trader's shelf
  holds and carries them; the game's own islands come at it as in a browser with no island server,
  their first scout included, and the `ai islands` lines count the days one came and the nodes they took).
  The 30 raids (`npm run sim:ringfall -- 30`, about an hour on a 2-core machine) are run only when
  the user asks for them: a change to a number in `config.ts` or `map.ts` is checked with the checks
  alone (`RINGFALL_SIM_JOBS=1 npx tsx scripts/ringfall-sim.ts 0`) and the bench, and says in its PR
  and in balance.md that the tables were not retaken. When tables are wanted to see which way a
  change moves them, `npm run sim:ringfall -- 10` is enough; the record in that file is 30.
- The sim gate's speed is kept up as a matter of course, without being asked. Every change that
  touches `src/ringfall/sim/` or the sim scripts is weighed with `npm run bench:ringfall`
  (`scripts/ringfall-bench.ts`: ten fixed raids, about a minute and a half wall on one process or
  less across cores; it prints each raid's CPU time and a hash of what the raids came to). For a
  fair CPU compare use `npm run bench:ringfall -- 1` (or `RINGFALL_SIM_JOBS=1`), run before the
  change and after it, back to back on the same machine, and both numbers go in the 測った重さ
  section of `docs/ringfall/balance.md`. When the bench has grown by a fifth or more
  since the last speed-up recorded there, profile it (`node --cpu-prof` on a few raids) and make the
  hot paths cheaper in the same change or the next one. A speed-up must leave the bench's hash and
  the gate's output identical line for line; one that changes the output (thinking less often for
  far squads, say) is a tuning change, recorded with a re-run like any other.

## Dependencies

Pin exact versions in `package.json`; transitive pins go in `overrides`. npm itself keeps out a
version published less than a day ago (`min-release-age` in `.npmrc`, read by npm 11.10 and later;
an older npm is replaced by a pinned npm 11 for Claude Code's shell commands, `scripts/npm-age-session.mjs`). A fix for a known
vulnerability that cannot wait is named in `min-release-age-exclude`, and the commit says so.
