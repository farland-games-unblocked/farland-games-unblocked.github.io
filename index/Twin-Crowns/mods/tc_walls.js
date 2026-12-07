/* =========================================================================
 * TWIN CROWNS — MODULAR CUBIC WALL SYSTEM  (tc_walls.js)  v2.7.1
 * =========================================================================
 *
 * Implements the Kingdoms-and-Castles-inspired defence walls as assemblies of
 * INDIVIDUAL CUBIC BLOCKS:
 *
 *   - Every wall block is one perfect cube: 4 x 4 x 4 world units
 *     (the game's grid cell size), occupying exactly one horizontal grid
 *     cell (140 x 140 grid, cell = 4) and one vertical stacking level.
 *   - Horizontal snapping: block centers at  (-280 + 4*cx + 2, ., -280 + 4*cz + 2).
 *   - Vertical snapping:   block bottoms at exact multiples of 4  (level L -> y = 4L).
 *
 * v2.6.0 — the patient hand and the set stone (the user's report:
 * "when I build a lot of stone walls all the texture appears — only
 * the new walls should load, old walls are getting loaded too — and
 * the game is bugging a lot when there's a lot of walls"):
 *
 *   - THE PATIENT HAND. A long drag line was once laid whole in a
 *     single synchronous breath: every cell paid its placement probe
 *     and its placeBuildingAt, and the renderer's next resync raised
 *     every entry — geometry, house stones and all — inside the SAME
 *     frame. A hundred-cell line froze the world for seconds and then
 *     the entire wall appeared at once. The hand now places through
 *     the exact mod pipeline — the plan validated whole, exactly as
 *     always, then its cubes placed one for one, in the plan's own
 *     ascending order, through the same pending-slot levelling and
 *     the same placeBuildingAt — but only for as long as an 8 ms
 *     slice lasts, then it yields to the next frame. The line stakes
 *     itself out over the following breaths; a click (three cubes or
 *     fewer) keeps the same single-breath placement it always had.
 *     Nothing about the walls themselves changes — the same stones in
 *     the same slots; only their arrival is spread so the realm never
 *     freezes. (Rides the engine patch of the same name, v5.9.14, which
 *     keeps the rival's placement memory warm across completions and
 *     bounds its neighbour scan.)
 *
 *   - THE GENTLE DAWN. A restored world once healed its walls in one
 *     giant frame-swap — the version was bumped once and a single
 *     resync re-raised EVERY wall of the realm at the same instant
 *     ("walls load in a very bad way"). The heal now dresses the
 *     engine's first-drawn wall entries a few at a time — the same
 *     cube geometry and house stones, arrived at gently behind the
 *     load veil — and marks each with its true connKey so no resync
 *     ever touches a healed wall again.
 *
 *   - THE WARM STONES. The first drag of a realm once minted its cube
 *     geometries in the very frame the line was staked (the first
 *     stone wall of a fresh world could stall its own placement for
 *     hundreds of milliseconds). The sixteen cube variants — wood and
 *     stone, four dresses each, crowned and continuation — are minted
 *     one a frame as the renderer is patched, before any hand reaches
 *     for a wall.
 *
 * v2.5.1 — the turned stone and the standing ladder (the user's report:
 * "the ladder of the watch house is inside the watch house" and "when I
 * rotate it, the pillars or the floors under the pillars stay fixed"):
 *
 *   - THE GATES' STONE WOULD NOT TURN. The engine's gate and gatehouse
 *     carry their foundations in the entry's "base" slot, laid by the
 *     dormant recipe before orientation was known: the stone pads under
 *     the posts and towers stay fixed to the map grid while the gatehead
 *     itself turns to meet its walls. A lone gate at the half turn wore a
 *     diamond of axis-aligned courses under diagonal posts; a gatehouse
 *     set in a north-south wall line showed its pads lying in the passage,
 *     a full quarter off its towers. The pads are now laid by this mod's
 *     own masons in the gatehead's own frame — the passage-along-Z frame
 *     the rebuilt bodies use — and turned by the same yaw, with the ground
 *     sampled where the stone truly lands. The worn threshold under the
 *     passage is rebuilt with them (the engine's own threshold sampled the
 *     hill through the wrong turning besides), and the placing ghost now
 *     shows the same turned stone the placed work will wear.
 *
 *   - THE WATCH TOWER'S LADDER STOOD INSIDE THE STONE. The engine's ladder
 *     floated embedded in the shaft — its foot two and a half paces above
 *     the ground and buried in the masonry, its top a full pace above the
 *     crown. The tower body is now rebuilt whole by the same bench that
 *     mended the gates — shaft, corbel ring, parapet and crown to the
 *     engine's own recipe, the three arrow slits surfaced onto the faces
 *     they watched from within, the brazier re-hung with its embers — and
 *     the ladder now stands OUTSIDE the tower, against the parapet's
 *     outer face: foot planted on the living ground, rungs rising the
 *     full height, top hooked over the parapet walk. The tower answers
 *     the placing hand's turning as well — the engine turned its ghost
 *     but never the work itself, so a tower placed at any turning rose
 *     facing the same way regardless; body, pads, apron and all now turn
 *     with the hand, and the ghost shows exactly what will stand.
 *
 * v2.5.0 — the fitted column and the level line (the user's report: walls
 * that do not fit the land, and no way to drag a line of them):
 *
 *   - THE FITTED COLUMN. Side-clicking a standing block once raised ONE
 *     block at that level and left the masons to fill the whole fall with
 *     stone — so building beside a three-block wall on level ground bought
 *     a single wall and a pillar of rubble under it. The masons now read
 *     the ground before they lay a course: the neighbour column rises to
 *     the clicked block's level, and EVERY level the ground can carry
 *     earns a block of its own — flat ground beside a three-block wall
 *     raises three; a bank that allows four raises four; six is the legal
 *     height, and the house stones fill only what truly lies between the
 *     living earth and the masonry. Ground that rises ABOVE the clicked
 *     level refuses the wall outright (the ghost turns red — a block
 *     cannot be buried by the hill; drag from higher up the slope, or
 *     click the ground and let the column stand at its own base).
 *
 *   - THE LEVEL LINE. Hold and drag, and a whole line of walls is drawn in
 *     one gesture — the engine's own drag machinery, resurrected for the
 *     cubes. The line runs at the level the drag BEGINS at: press open
 *     ground and it runs at the terrain's own base; press the side or the
 *     top of a standing block and it runs at that block's level, wall
 *     meeting wall. Every cell under the line raises a column whose TOP
 *     stands at that level: downhill, the column grows as many blocks as
 *     the drop allows (the stones fill the rest, exactly as the fitted
 *     column does); uphill ground that would bury the line shows RED and
 *     is skipped at the release; a standing column shorter than the line
 *     is topped up to it, and one already at or above it simply keeps
 *     what it has. The route is the engine's own shape — a straight run
 *     when the cells align, else a true L with the longer leg first, at
 *     most 150 cells — and the ghost shows every column it will raise,
 *     green where it builds and red where the ground or the law refuses,
 *     with the whole line's cost in the info bar. A still click (under
 *     seven pixels of wander) stays a click: one column, fitted to the
 *     ground, exactly as before.
 *
 * v2.4.1 — the walls answer the war (the user's report: "fix the walls"):
 *
 *   - WALLS THAT SEAL THE REALM FROZE THE RAIDS. The engine's march AI
 *     paths every invader to a siege point ringing the enemy keep; seal
 *     the town with a wall line and that point is unreachable, the path
 *     fails — and the engine only ever acquires a wall as a target from
 *     ARM'S REACH (nearestStoneWork within ~6.5 paces), which a reaver
 *     standing on the beach never is. Stuck soldiers retried the same
 *     impossible path, quietly gave up to 'garrison' after four seconds,
 *     and the whole war-band milled about on the sand — the wall that
 *     should have shaped the battle instead froze it, without one blow
 *     struck. The engine's own fight machinery is flawless once a wall
 *     IS targeted (tickFight paths to the open cell beside the block and
 *     swings with the siege multiplier); only the acquisition is missing.
 *
 *   - THE BREACH. A siege nudge rides the war tick now, symmetrically for
 *     BOTH crowns (reaver raids and the rival's declared invasions, and
 *     the player's hosts against a walled rival alike): every invading
 *     soldier stranded without a path is held against the army's target
 *     keep — a single probe per pass, the verdict cached while the
 *     realm's works stand unchanged (the shared path-failure budget
 *     allows only four probes a tick, so the pass never starves it).
 *     A keep that cannot be reached hands the soldier the nearest stone
 *     work as its target: the engine marches them to it, they hack it
 *     down — and the moment a breach opens, every nudged soldier is
 *     released back to the march, streaming through the gap to the
 *     plunder beyond instead of razing the ring block by block.
 *
 * v2.4.0 — the barracks stands, the build bar obeys, archers ride the walls:
 *
 *   - THE BARRACKS CRASH. The engine's own barracks def carries
 *     category "military" — but the War tab's key is "war". Clicking the
 *     (unlocked) Barracks button set the build tool, whereupon the build
 *     bar's auto-follow flipped the tab to a category that does not exist
 *     (le["military"] is undefined) and its .map() tore the whole app down
 *     to the Next.js "client-side exception" page. The category is
 *     corrected at patch time.
 *
 *   - THE BUILD BAR NO LONGER FIGHTS THE PLAYER. That same auto-follow
 *     yanked the active tab back to the current tool's category whenever a
 *     tool was selected — with a build selected and its info panel open you
 *     simply could not browse to Food / Industry / Town until you closed it.
 *     A live `category` getter now reports NO category for whichever tool is
 *     active, so the bar keeps whatever tab the player chose.
 *
 *   - THE WALL TOWER SHOWS ITS REACH. A terrain-following range ring now
 *     circles the wall-tower ghost while placing (the same soft green ring
 *     every other aura building shows), drawn at the tower's TRUE reach —
 *     23 paces plus three per wall block beneath it. Selecting a placed
 *     tower draws the engine's own selection ring at that same live radius.
 *
 *   - THE WALL TOWER IS TIMBER NOW. Rebuilt as a true wooden archer
 *     tower in the realm's own palette — a log-cabin sole plate gripping
 *     the battlements, round corner posts with horizontal planking and
 *     binder rails, knee-braced jettied watch cabin with open arrow
 *     windows on every face, a stepped-shingle pyramid roof, finial and
 *     the kingdom's waving banner (the engine's own wind-shader flag,
 *     shared material and all). Arrows loose from the window band. The
 *     stone-over-timber replacement beneath it, demolition cascades,
 *     height-scaled reach and saves all run exactly as before.
 *
 * v2.3.1 — the pillars stand true (the user's report):
 *
 *   - THE MASONS' COURSES RAN SIDEWAYS. The v2.3 coursedWall recipe had its
 *     two facing-stone branches exchanged: every wall built along Z was
 *     dressed as if it ran along X, and every wall along X as if it ran
 *     along Z. The gatehouse towers and wall-tower shafts therefore wore
 *     full-height stone slabs ACROSS the passage ("the pillars are in the
 *     wrong direction"), and the church's and chapel's added walls trailed
 *     thin floating fins at their ends. Both branches now dress the faces
 *     they should, and the wall ENDS are dressed too (a tower's road faces
 *     were bare mortar core).
 *
 *   - THE TIMBER GATE REBUILT. The engine's own gate render turned its
 *     posts a quarter-turn off the wall line and ran its tier-1 string
 *     courses across the passage; its raised grate stood a pace proud of
 *     the headwork. The gatehead is rebuilt whole by the masons — posts
 *     coursed ALONG the wall line and bonded into it, the arch on both
 *     faces, a lintel, a head wall the raised grate rides behind, a
 *     crenellated crown and a winch beam. Gate AND gatehouse now fit
 *     flush inside the slot between their two neighbouring walls.
 *
 *   - PORTCULLIS TRAVEL RE-BASED for both gates: sealed fills the passage
 *     from the ground; open rides behind the arch and crown — no wooden
 *     slab floating above the gate.
 *
 * v2.3.0 — the realm's masons return: three great works made whole, and
 * archers take the walls:
 *
 *   - THE GATEHOUSE STANDS TRUE. The engine's long-dormant gatehouse render
 *     carried a latent flaw: its passage arch was turned ninety degrees
 *     from its own portcullis, so a flat stone fin sliced the doorway in
 *     half and the raised grate hung caught inside the stones. The whole
 *     gatehead is now rebuilt by this mod's own masons — towers, quoins,
 *     caps and crenellated crowns exactly to the engine's recipe, but the
 *     arch spanning the passage as it should, a dark grate recess behind
 *     it, proper wall-junction stubs, and arrow slits watching BOTH
 *     approaches. The portcullis, flags, threshold and house-stone
 *     foundations are still the game's own.
 *
 *   - CHURCH AND CHAPEL MADE WHOLE. Their dormant render left the far end
 *     of every nave OPEN — no wall at all, you could see clear through
 *     under the roof — while a stray "gable" slab floated at the roofline
 *     (its width and depth were swapped) and the whole nave roof was
 *     turned ninety degrees from its own walls and tower. Now: the roof
 *     runs ridge-along-the-nave as a proper basilica, the far end carries
 *     a full quoined wall with lancet slits and a stepped stone gable
 *     rising to the ridge, the tower flank is closed with masonry, and
 *     the chapel's door end is framed in stone around its arch. The
 *     engine's own walls, buttresses, tower, spire, rose window, belfry,
 *     dovecote and bell all remain — only what was broken was mended.
 *
 *   - ARCHERS TAKE THE WALLS. A new WALL TOWER builds ON the wall line
 *     itself: click any block of a standing wall with the Wall Tower tool
 *     and a corbelled stone turret rises from the battlements — corbel
 *     plate, quoined shaft, parapet and merlons, arrow slits on every
 *     face. Higher walls, longer reach: its archers shoot 23 paces from
 *     the ground, plus three for every level of wall beneath it (26 at
 *     one block, 38 at five) — the watchtower's 26 from the ground is no
 *     longer the only way to command the field. Demolition cascades, the
 *     stone-over-timber replacement beneath it, saves, everything runs
 *     through the same pipelines as every other cube.
 *
 * v2.2.0 — the realm's defences answer the crown (Kingdoms-and-Castles style):
 *
 *   - GATES. Timber Gate (era 0) and the grand stone Gatehouse (era 1) take
 *     their place in the wall line. Click a standing gate to raise or drop
 *     its portcullis — traffic flows through an open gate, the sealed gate
 *     turns the line solid. Roads may pass through a gate, gates auto-face
 *     the wall they join, and their towers grow a storey as the walls about
 *     them rise. Guards from a barracks patrol them. Everything runs on the
 *     game's own long-dormant gate machinery (orientation, portcullis
 *     animation, colliders, walkability, siege health) — resurrected.
 *
 *   - WATCH TOWERS. A tall stone tower with arrow slits, crenellated crown
 *     and a burning brazier, leveled by the same house-stone foundation as
 *     houses, farms and (since v2.1) the walls themselves. Free placement on
 *     the fine snap grid, full terrain scale. When raiders land, its archers
 *     rain arrows on any enemy soldier within 26 paces (range 26, damage 12,
 *     one volley each 2.6s — the game's own tower table). Homes nearby feel
 *     safe. Guards patrol its parapet. The enemy counts it a siege target.
 *
 *   - THE DEFENCE TAB. Gate, Watch Tower and Gatehouse join Wood Wall and
 *     Stone Wall — real build tools with ghosts, era locks, costs and
 *     construction by builders, wired into the game's own build pipeline.
 *
 *   - SAVES MADE WHOLE. The game's save loader silently stripped every wall,
 *     gate and tower from saved matches (a legacy migration shim — your
 *     v2.1 walls vanished on load too). Saves now round-trip everything,
 *     including whether each gate stood open or sealed.
 *
 * v2.1.0 — the realm's own stonemasons answer the crown:
 *
 *   - TRUE HOUSE STONES UNDER EVERY WALL. The old blue-grey footing skirt is
 *     gone. Wall blocks are now leveled by EXACTLY the stones that level the
 *     realm's houses — the game's own foundation recipe, reproduced stone
 *     for stone: a perimeter course of fitted blocks (0.6–1.05 long, house
 *     course height 0.34) ringing the footprint edge, and wherever the
 *     ground falls away, stacked courses of 2×2 foundation slabs running
 *     down to the terrain, stepping slightly outward like a house plinth,
 *     each stone shading from the dark base tone up to the light weathered
 *     top with per-vertex speckle — the very gradient the houses wear.
 *     Preview and placed footing share one deterministic seed, so what you
 *     hover is exactly what you get.
 *
 *   - PLACEMENT FREEDOM, HOUSE RULES. Ground that houses and farms take,
 *     walls now take: the only terrain gates left are open water and a
 *     cliff that would swallow a cube whole (same in-cell drop limit as
 *     before). Slope grade no longer refuses a wall — the house stones
 *     under it handle the hill. The old three-level footing depth limit is
 *     GONE: a wall extended down a hillside runs its plinth as deep as the
 *     drop demands, exactly like a house on a cliff, and never again
 *     answers "Too far above the ground". The vertical level grid (block
 *     bottoms at exact multiples of 4) is untouched — walls still stack and
 *     level like clockwork.
 *
 *   - STONE BUILDS STRAIGHT OVER TIMBER — Kingdoms-and-Castles style. With
 *     the STONE WALL tool, clicking a wooden wall block (any face) replaces
 *     that block in place: the palisade comes down and a stone site rises
 *     in its exact slot, keeping its level, its column, and any cubes
 *     stacked above. Clicking timber ground with the stone tool replaces
 *     the column's top block. Timber may never replace stone — masonry
 *     only rises, it does not step down.
 *
 * v2.0.0 — the wall system the realm deserves:
 *
 *   - HOUSE-STYLE STONE FOOTINGS. Every block that starts a column now
 *     carries an automatic masonry plinth that runs DOWN to the terrain —
 *     exactly the way the game levels its houses. Blocks are never buried
 *     by mid-level ground: a fresh block's base level is
 *     ceil((minTerrain - 0.35) / 4), and whatever ground lies below the
 *     block is filled with fitted foundation courses (free, like houses).
 *     Extending a wall down a hillside keeps ONE wall-top with stone
 *     showing underneath — no more paying for two blocks to raise one.
 *     Footings reach up to three levels down (12 units); beyond that the
 *     ground is simply too far below and the placement is refused.
 *
 *   - PLACEMENT FREEDOM. One click places exactly ONE block — walls no
 *     longer force their height onto neighbours, so a single block happily
 *     stands beside a six-block tower. Clicking a tall wall's side lets the
 *     neighbouring column climb one block toward it. Columns may rise SIX
 *     blocks (was three). Terrain gates are relaxed to house-level freedom
 *     (shoreline / steepness), because the stone footings can handle it.
 *
 *   - NATIVE MATERIALS. Wood walls are dense palisades of 36 slim trunks in
 *     the deep browns of the realm's own felled logs, lashed with three
 *     binder courses and cut end-grain tops. Stone walls are proper castle
 *     ashlar — fitted running-bond courses with dark mortar joints, corner
 *     quoins, a walkway cap and crenellated merlons — in the keep's own
 *     blue-grey tones, so they read as castle walls, not loose boulders.
 *
 * Integration: every cube is a regular building in the simulation — it costs
 * resources, is built by builders, has health, can be demolished/destroyed,
 * marks its grid cell solid for pathfinding, and round-trips through
 * save/load (including its exact level). Rendering goes through the game's
 * own building renderer entry (shared material, vertex colors, construction
 * grow-in animation, baked static meshes) — only the geometry is swapped
 * for the wall-cube geometry, and the foundation rides in the entry's own
 * "base" slot so it bakes together with the body.
 *
 * This file is loaded after the game bundle and installs per-instance
 * patches on the live simulation / interaction / renderer objects, so no
 * game file behaviour is forked: everything else keeps working untouched.
 * ========================================================================= */
(function () {
  'use strict';

  /* [TC v2.8.2] double-load guard — every sibling mod has one; without it a
   * second inclusion would stack a second boot interval, a second map trap
   * and chained monkey-patches. */
  if (window.__tcWalls) return;

  /* ------------------------------------------------------------------ *
   * 0. Constants & module state
   * ------------------------------------------------------------------ */
  const WALL_TYPES = { wood_wall: true, stone_wall: true, walltower: true };
  const GATE_TYPES = { gate: true, gatehouse: true };
  const DEFENSE_ADDITIONS = ['gate', 'watchtower', 'gatehouse', 'walltower'];
  const LABELS = { wood_wall: 'Wood Wall', stone_wall: 'Stone Wall', gate: 'Gate', gatehouse: 'Gatehouse', watchtower: 'Watch Tower', walltower: 'Wall Tower' };
  // MUST stay in sync with the o8 registry entries in the game bundle.
  const COSTS = {
    wood_wall: { wood: 2, stone: 0 }, stone_wall: { wood: 0, stone: 6 },
    gate: { wood: 6, stone: 2 }, gatehouse: { wood: 2, stone: 14 }, watchtower: { wood: 4, stone: 10 },
    walltower: { wood: 5, stone: 2 },
  };
  // Wall-tower archers: reach grows with the height of the wall they crown.
  const TOWER_BASE_RANGE = 23, TOWER_RANGE_PER_LEVEL = 3;
  // MUST stay in sync with the dormant `tower` table in the game's rules
  // (oJ.tower): hp 400 / range 26 / damage 12 / shotSeconds 2.6.
  const TOWER_STATS = { range: 26, damage: 12, shotSeconds: 2.6 };
  // siege-nudge cadence (seconds of accumulated war-tick time between passes)
  const SIEGE_PASS = 0.8;
  // per-pass cap of reach-confirming path probes (the sim's shared failure
  // budget holds only four failed paths a tick — the nudge must stay light)
  const SIEGE_PROBE_CAP = 4;

  /* Registry entries injected into the game's building registry (o8) at
   * boot — the engine's own dormant machinery reads them from there. */
  const REGISTRY_ADDITIONS = {
    gate: {
      type: 'gate', label: 'Gate', category: 'defense', era: 0,
      cells: { w: 1, d: 1 },
      cost: { wood: 6, stone: 2 },
      work: 16, housing: 0, maxWorkers: 0, workerRole: 'idle', hotkey: '',
      desc: 'A stone-set timber gate in the wall line. Roads may pass through it, folk and carts flow while it stands open — click the gate to drop the portcullis and seal the line against raiders. Its posts rise with the walls about it, and guards from a barracks keep watch here.',
      siting: 'Open claimed ground — best set into a wall line, on the path traffic should take',
    },
    gatehouse: {
      type: 'gatehouse', label: 'Gatehouse', category: 'defense', era: 1,
      cells: { w: 1, d: 1 },
      cost: { wood: 2, stone: 14 },
      work: 30, housing: 0, maxWorkers: 0, workerRole: 'idle', hotkey: '',
      desc: 'A grand gate of cut stone — broader towers, a heavier portcullis, near three times the timber gate\u2019s strength. Click it to seal or open the way. The pride of a grown realm\u2019s wall line.',
      siting: 'Open claimed ground — best set into a stone wall line, on the path traffic should take',
    },
    watchtower: {
      type: 'watchtower', label: 'Watch Tower', category: 'defense', era: 1,
      cells: { w: 1, d: 1 },
      cost: { wood: 4, stone: 10 },
      work: 26, housing: 0, maxWorkers: 0, workerRole: 'idle', hotkey: '',
      terrainScale: true,
      previewRadius: 26,
      desc: 'A tall stone watch tower with arrow slits, a crenellated crown and a burning brazier, leveled on house stones like any keep of the realm. Its watch reaches 26 paces — when raiders land, its archers rain arrows on them, and homes nearby rest easier for the watch kept. Guards from a barracks patrol the parapet.',
      siting: 'Open claimed ground — levels itself into slopes like a house or farm',
    },
    walltower: {
      type: 'walltower', label: 'Wall Tower', category: 'defense', era: 1,
      cells: { w: 1, d: 1 },
      cost: { wood: 5, stone: 2 },
      work: 18, housing: 0, maxWorkers: 0, workerRole: 'idle', hotkey: '',
      terrainScale: true,
      previewRadius: 26,
      desc: 'A timber archer tower that crowns the wall line — click any block of a standing wall and archers take the windows of its jettied watch cabin. The higher the wall it crowns, the further its arrows reach: 23 paces from the ground, plus three for every wall block beneath it (26 on a one-block wall, 38 on five). The green ring shows how far its arrows can fly; its banner flies the kingdom\u2019s colours. Demolish the wall and the tower falls with it.',
      siting: 'Any standing wall block — wood or stone — crowning walls up to five blocks high',
    },
  };

  const GRID = 140;        // grid resolution (cells per side)
  const CELL = 4;          // world units per cell  -> the wall cube edge
  const HALF = 280;        // world half-extent
  const CUBE = CELL;       // cube edge = 4 world units (== one grid cell)

  const MAX_CUBES = 6;     // a wall column may rise six blocks
  const BITE = 0.35;       // how deep a footing may bite into a slope
  const SKIRT_MAX = 64.0;  // geometry sanity cap only — placement depth is UNLIMITED
                             // (house plinths run as deep as the hill demands)

  const COLOR_OK = 7329391;     // same cyan the game uses for valid ghosts
  const COLOR_BAD = 0xe06a5a;   // same red the game uses for invalid ghosts

  const state = {
    engine: null,
    sim: null,
    interaction: null,
    buildingRender: null,
    three: null,           // recovered THREE classes (see recoverThree)
    columns: new Map(),    // cellIndex -> { cx, cz, cubes: Map<level, buildingId> }
    geoCache: new Map(),   // "wood_wall:0:t" -> BufferGeometry
    skirtCache: new Map(), // "p:cell:level:ring" -> preview skirt geometry
    preview: null,         // { root, meshes: [], mat }
    ringCache: new Map(),  // "ring:cell:radius" -> terrain-following range ring (v2.4)
    booted: false,
    auditTimer: 0,
    registry: null,        // leaked live o8 building-registry object
    auraMap: null,         // leaked live o5 aura-source map
    menuInjected: false,   // le.defense received the new build tools
    militaryPatched: false,
  };

  const isWallType = (t) => !!WALL_TYPES[t];
  const isGateType = (t) => !!GATE_TYPES[t];
  const isDefenseType = (t) => isWallType(t) || isGateType(t) || t === 'watchtower';
  const cellIndex = (cx, cz) => cz * GRID + cx;
  const cellOf = (x, z) => ({
    cx: Math.floor((x + HALF) / CELL),
    cz: Math.floor((z + HALF) / CELL),
  });
  const cellCenter = (cx, cz) => ({ x: -HALF + CELL * cx + CELL / 2, z: -HALF + CELL * cz + CELL / 2 });
  const inBounds = (cx, cz) => cx >= 0 && cz >= 0 && cx < GRID && cz < GRID;
  const levelOf = (b) => Math.round(b.y / CUBE);
  const bottomOf = (level) => level * CUBE;

  /* deterministic rng for geometry variation */
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hashId(id) {
    let h = 2166136261;
    const s = String(id);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  /* ------------------------------------------------------------------ *
   * 1. Column bookkeeping (the wall grid model)
   * ------------------------------------------------------------------ */
  function getCol(cell) { return state.columns.get(cell); }

  function colTop(col) {
    if (!col || col.cubes.size === 0) return -1;
    let top = -1;
    for (const L of col.cubes.keys()) if (L > top) top = L;
    return top;
  }
  function colBase(col) {
    if (!col || col.cubes.size === 0) return -1;
    let base = Infinity;
    for (const L of col.cubes.keys()) if (L < base) base = L;
    return base;
  }
  function colCount(col) { return col ? col.cubes.size : 0; }

  function registerCube(b) {
    if (!isWallType(b.type)) return;
    const cell = cellIndex(b.cx, b.cz);
    const level = levelOf(b);
    let col = state.columns.get(cell);
    if (!col) { col = { cx: b.cx, cz: b.cz, cubes: new Map() }; state.columns.set(cell, col); }
    col.cubes.set(level, b.id);
    refreshGateTiersNear(cell);                      // gates grow with the line
    syncTowerRangeRing(cell);                        // v2.4 — a tower's reach grew
  }
  function unregisterCube(b) {
    if (!isWallType(b.type)) return;
    const cell = cellIndex(b.cx, b.cz);
    const col = state.columns.get(cell);
    if (!col) return;
    col.cubes.delete(levelOf(b));
    if (col.cubes.size === 0) state.columns.delete(cell);
    refreshGateTiersNear(cell);                      // gates settle when it falls
    syncTowerRangeRing(cell);                        // v2.4 — a tower's reach shrank
  }

  /* v2.4 — whenever cubes stack or fall beneath a SELECTED wall tower, keep
   * its selection ring true: the engine draws that ring from the registry's
   * previewRadius at selection time, so we re-base the value and let the
   * engine rebuild the ring on its next frame. */
  function syncTowerRangeRing(cell) {
    try {
      const reg = state.registry;
      const render = state.buildingRender;
      if (!reg || !reg.walltower || !render || render.selectedId == null) return;
      const col = state.columns.get(cell);
      if (!col) return;
      for (const [L, id] of col.cubes) {
        if (id !== render.selectedId) continue;
        const b = state.sim && state.sim.buildings.get(id);
        if (!b || b.type !== 'walltower') continue;
        const want = wallTowerRange(b);
        if (reg.walltower.previewRadius !== want) {
          reg.walltower.previewRadius = want;
          render.clearSelectionVisuals();            // rebuilt next frame at the true radius
        }
        return;
      }
    } catch (err) { /* never block a wall update for a ring */ }
  }

  function rebuildColumns(sim) {
    state.columns.clear();
    for (const b of sim.buildings.values()) registerCube(b);
  }

  /* ------------------------------------------------------------------ *
   * 1b. Resurrecting the game's dormant defence works (v2.2)
   *
   * The engine still carries complete machinery for GATES, GATEHOUSES and
   * WATCH TOWERS — orientation, portcullis animation, colliders, guard
   * patrols, siege targeting, health values, icons and full render geometry.
   * Only the building REGISTRY entries, the Defence build menu and the
   * save round-trip were removed. Everything below wires those back, in the
   * same per-instance spirit as the rest of this file: no game file is
   * touched; the live module objects are found and extended at runtime.
   * ------------------------------------------------------------------ */

  /* Leak a module-scope plain object via a prototype-chain getter trap:
   * install a getter for a key the target LACKS, trigger one synchronous
   * read of that key ON the target, capture `this`, remove the trap. The
   * getter returns undefined, so during its microsecond of life the trap is
   * observationally identical to a missing property — pure eavesdropping. */
  function leakObjectViaKey(key, trigger) {
    let captured = null;
    try {
      Object.defineProperty(Object.prototype, key, {
        get() { if (captured === null) captured = this; return undefined; },
        configurable: true, enumerable: false,
      });
      try { trigger(); } catch (err) { /* the read throws after the leak — fine */ }
    } finally {
      try { delete Object.prototype[key]; } catch (err) {}
    }
    return captured;
  }

  /* The building registry (o8) — read as `o8[type]` at the top of the
   * engine's own canPlace(). One probe call hands us the live object. */
  function leakRegistry(sim) {
    return leakObjectViaKey('__tcRegistryProbe__', () => sim.canPlace('__tcRegistryProbe__', 0, 70, 70, 0));
  }

  /* The aura-source map (o5) — read as `o5[type]` inside lQ(), which
   * auraImpactForGhost() calls first thing. 'watchtower' is a key o5 lacks. */
  function leakAuraMap(sim) {
    return leakObjectViaKey('watchtower', () => sim.auraImpactForGhost(0, 'watchtower', 0, 0));
  }

  /* Inject the three registry entries (idempotent). */
  function injectRegistry(sim) {
    if (!state.registry) state.registry = leakRegistry(sim);
    if (!state.registry) return false;
    const reg = state.registry;
    for (const type of DEFENSE_ADDITIONS) {
      if (reg[type]) continue;                        // never clobber a real entry
      reg[type] = REGISTRY_ADDITIONS[type];
    }
    return true;
  }

  /* ------------------------------------------------------------------ *
   * v2.4 — the build bar's two sicknesses, both cured through the one
   * property the bar reads: `o8[tool].category`.
   *
   * THE BARRACKS CRASH: the engine's barracks def says category "military"
   * but the War tab's key in the category map is "war". Selecting the
   * (unlocked) Barracks tool makes the build bar's auto-follow switch the
   * active tab to "military" — a key with no building list — and the next
   * render dies on `le["military"].map`, collapsing the whole app to the
   * Next.js client-side-exception page. Fixed by correcting the string.
   *
   * THE TAB LOCK: the auto-follow also runs whenever the player clicks a
   * different tab while a tool is active — it simply yanks the tab back to
   * the tool's category, so with a build selected (info panel open) you
   * could not browse to Food / Industry / Town until the info was closed.
   * Cured with a live getter: whichever tool is ACTIVE reports no category,
   * so the bar's `o8[tool]?.category ?? activeTab` falls back to the tab the
   * player chose. `category` has no other reader anywhere in the engine,
   * so nothing else is affected.
   * ------------------------------------------------------------------ */
  const categoryFixed = new WeakSet();
  function fixBuildBarCategories(reg) {
    if (!reg || categoryFixed.has(reg)) return;
    categoryFixed.add(reg);
    for (const key of Object.keys(reg)) {
      const def = reg[key];
      if (!def || typeof def !== 'object') continue;
      let real;
      try { real = def.category; } catch (err) { continue; }
      if (real === 'military') {          // the barracks' typo'd tab — crashes the bar
        real = 'war';
        try { def.category = 'war'; } catch (err) {}
      }
      if (real === undefined) continue;
      try {
        Object.defineProperty(def, 'category', {
          configurable: true, enumerable: true,
          get() {
            try {
              const it = state.interaction;
              if (it) {
                const tool = it.mode === 'wall' ? it.wallType
                  : it.mode === 'build' ? it.buildType : null;
                if (tool && reg[tool] === this) return undefined;  // never yank the tab
              }
            } catch (err) { /* fall through to the real value */ }
            return real;
          },
          set(v) {
            real = v;
          },
        });
      } catch (err) { /* def frozen / sealed — leave the plain value */ }
    }
  }

  /* Watch towers keep nearby homes safe (the game's own safety-aura recipe:
   * barracks do this with radius 20 / power .8 — towers watch from higher). */
  function injectAura(sim) {
    if (!state.auraMap) state.auraMap = leakAuraMap(sim);
    if (!state.auraMap || state.auraMap.watchtower) return false;
    state.auraMap.watchtower = { factor: 'safety', radius: 22, power: 0.5 };
    return true;
  }

  /* The Defence tab lists its tools from a module-scope category map
   * (le.defense = ["wood_wall","stone_wall"]) read live at every render of
   * the build bar. A signature-matched Array.prototype.map trap catches that
   * exact array mid-render and extends it in place — the very same render
   * then maps over the grown list, so the new buttons appear the first time
   * the player opens the Defence tab. The trap un-wraps itself after the
   * mutation; until then it costs two string compares per .map call. */
  let iconMapLeak = null;        // the build bar's icon map (cA), captured once
  let mapTrapArmed = false;      // [TC v2.8.2] one live trap at a time, across worlds
  function injectDefenseMenu() {
    if (state.menuInjected) return;
    /* [TC v2.8.2] a new world used to arm a NEW trap whose "original" was the
       previous world's trap; when it finally fired it restored the OLD wrapper
       onto Array.prototype.map — a dead tax on every .map call in the page from
       then on. One armed trap at a time, and the restore unwraps to the true
       native method. */
    if (mapTrapArmed) return;
    mapTrapArmed = true;
    const origMap = Array.prototype.map;
    Array.prototype.map = function (fn, thisArg) {
      if (Array.isArray(this) && this.length === 2
          && this[0] === 'wood_wall' && this[1] === 'stone_wall') {
        Array.prototype.map = origMap;                // unwrap first — one-shot
        mapTrapArmed = false;
        for (const t of DEFENSE_ADDITIONS) {
          if (this.indexOf(t) < 0) this.push(t);
        }
        state.menuInjected = true;
        /* The icon map (cA) has no 'walltower' key. The buttons render
         * `cA[t] ?? fallback` INSIDE this very .map call — so arm a
         * one-shot prototype getter for the missing key: the first icon
         * lookup hands us the live cA object AND serves the watchtower's
         * own icon for the wall tower button while we're at it. */
        if (!iconMapLeak) {
          try {
            Object.defineProperty(Object.prototype, 'walltower', {
              get() {
                iconMapLeak = this;
                try { delete Object.prototype.walltower; } catch (err) {}
                return this.watchtower;
              },
              configurable: true, enumerable: false,
            });
          } catch (err) { /* the button falls back to the generic icon */ }
        }
      }
      return origMap.call(this, fn, thisArg);
    };
  }

  /* give the captured icon map a permanent walltower entry (the getter was
   * one-shot — later renders need the real key present) */
  function persistWallTowerIcon() {
    if (!iconMapLeak || iconMapLeak.walltower) return;
    try { iconMapLeak.walltower = iconMapLeak.watchtower; } catch (err) {}
  }

  /* The game's save loader (uf) silently strips every wood_wall, stone_wall,
   * gate, gatehouse and watchtower from a save before restoring it — a legacy
   * migration shim that also ate this mod's v2.1 wall cubes on every load.
   * Fix: when the game READS a save slot, rename those types (inside the raw
   * JSON, JSON-quoted so nothing else can match) with a __tc_ prefix the
   * filter does not know; the restoreFrom patch below maps them back the
   * moment the sim consumes the save. What is written to storage is never
   * touched — the on-disk format stays the game's own. */
  const SAVE_STRIPPED = ['wood_wall', 'stone_wall', 'gate', 'gatehouse', 'watchtower', 'walltower'];

  function patchSaveReading() {
    if (state.savePatchInstalled) return;
    try {
      const ls = window.localStorage;
      const origGet = ls.getItem.bind(ls);
      ls.getItem = function (key) {
        const raw = origGet(key);
        if (raw && typeof key === 'string' && key.indexOf('twincrowns.save.') === 0) {
          /* [TC v2.8.2] rename ONLY the type field ("type":"wood_wall") — the
             old blanket rename of every quoted name also hit upgrade.to
             ("to":"stone_wall") and any label equal to a type name, and the
             corrupted upgrade.to was then written BACK to storage on the next
             save. The on-disk format is compact JSON.stringify, so this exact
             pattern always matches. */
          let needs = false;
          for (const t of SAVE_STRIPPED) if (raw.indexOf('"type":"' + t + '"') >= 0) { needs = true; break; }
          if (needs) {
            let out = raw;
            for (const t of SAVE_STRIPPED) out = out.split('"type":"' + t + '"').join('"type":"__tc_' + t + '"');
            return out;
          }
        }
        return raw;
      };
      state.savePatchInstalled = true;
    } catch (err) { /* storage blocked — saves simply won't round-trip */ }
  }

  /* map __tc_-prefixed types back to real ones inside a parsed save.
   * Accepts either the FULL save ({setup, sim:{buildings,...}}) or the sim
   * data alone ({buildings,...}). ('__tc_' is FIVE characters — slice(5).) */
  function unprefixSaveTypes(save) {
    try {
      const target = save && save.sim && Array.isArray(save.sim.buildings) ? save.sim : save;
      if (!target) return;
      if (Array.isArray(target.buildings)) {
        for (const t of target.buildings) {
          if (t && typeof t.type === 'string' && t.type.indexOf('__tc_') === 0) t.type = t.type.slice(5);
          /* [TC v2.8.2] heal saves written while the old blanket rename was
             live: an in-progress wall refit carried a corrupted upgrade.to */
          if (t && t.upgrade && typeof t.upgrade.to === 'string' && t.upgrade.to.indexOf('__tc_') === 0) {
            t.upgrade.to = t.upgrade.to.slice(5);
          }
        }
      }
      if (Array.isArray(target.kingdoms)) {
        for (const k of target.kingdoms) {
          if (k && Array.isArray(k.jobOrder)) {
            for (let i = 0; i < k.jobOrder.length; i++) {
              const s = k.jobOrder[i];
              if (typeof s === 'string' && s.indexOf('__tc_') === 0) k.jobOrder[i] = s.slice(5);
            }
          }
        }
      }
    } catch (err) { /* never block a load */ }
  }

  /* Post-restore fixes applied to a sim that was just rebuilt from a save:
   * re-snap wall cubes to their saved levels, rebuild the column model and
   * wallAt, re-seal gates that stood sealed, re-tier gates against walls.
   * Accepts either the full save or the sim data alone. */
  function applyRestoreFixes(sim, save) {
    try {
      const data = save && save.sim && Array.isArray(save.sim.buildings) ? save.sim : save;
      const lvls = new Map();
      const gates = new Map();
      if (data && Array.isArray(data.buildings)) {
        for (const t of data.buildings) {
          if (!t) continue;
          if (isWallType(t.type) && Number.isFinite(t.tcLvl)) lvls.set(t.id, t.tcLvl);
          if (isGateType(t.type)) gates.set(t.id, t.tcGateOpen);
        }
      }
      if (lvls.size > 0) {
        for (const [id, lvl] of lvls) {
          const b = sim.buildings.get(id);
          if (b && isWallType(b.type)) b.y = lvl * CUBE;
        }
      }
      rebuildColumns(sim);
      for (const [cell, col] of state.columns) {
        if (col.cubes.size === 0) continue;
        let bid = null, bl = Infinity;
        for (const [L, id] of col.cubes) if (L < bl) { bl = L; bid = id; }
        const bottom = sim.buildings.get(bid);
        if (bottom) sim.wallAt.set(cell, bottom);
        else sim.wallAt.delete(cell);
      }
      /* [v2.7] THE LATTICE MEND — every gate and gatehouse restored from a
       * save is drawn onto the wall lattice if it misses: recompute the
       * cell its saved position falls in, and if that cell's centre is not
       * exactly where it stands, move it there (position, footprint rects,
       * colliders). Saves written by the quarter-unit era load flush; the
       * wallAt keying never moves (it was always the cell index). */
      for (const b of sim.buildings.values()) {
        if (!b || !isGateType(b.type)) continue;
        try {
          const cx = Math.max(0, Math.min(GRID - 1, Math.round((b.x + HALF) / CELL - 0.5)));
          const cz = Math.max(0, Math.min(GRID - 1, Math.round((b.z + HALF) / CELL - 0.5)));
          const c = cellCenter(cx, cz);
          if (Math.abs(c.x - b.x) < 0.001 && Math.abs(c.z - b.z) < 0.001) continue;
          const oldCell = b.cz * GRID + b.cx;
          b.x = c.x; b.z = c.z;
          b.cx = cx; b.cz = cz;
          /* re-ground exactly as the engine grounds a wall work: 25 samples
           * across the 4x4 body, wall mode (max of mean+0.1, peak-0.35) —
           * NOT raw terrain at the centre, which would float the gate on
           * slopes and break tier detection */
          try {
            const hAt = sim.world.terrain.heightAt.bind(sim.world.terrain);
            let sum = 0, peak = -Infinity;
            for (let sx = 0; sx <= 4; sx++) for (let sz = 0; sz <= 4; sz++) {
              const h = hAt(c.x + (sx / 4 - 0.5) * CELL, c.z + (sz / 4 - 0.5) * CELL);
              sum += h; if (h > peak) peak = h;
            }
            b.y = Math.max(sum / 25 + 0.1, peak - 0.35);
          } catch (err) { /* keep the saved ground */ }
          if (sim.footprintRects && sim.footprintRects.has(b.id)) {
            sim.footprintRects.set(b.id, sim.wallCellRects(b.x, b.z));
          }
          const newCell = b.cz * GRID + b.cx;
          if (newCell !== oldCell && sim.wallAt.get(oldCell) === b) {
            sim.wallAt.delete(oldCell);
            sim.wallAt.set(newCell, b);
          }
          sim.removeColliders(b.id);
          sim.registerColliders(b);
          /* the renderer's resync recreates an entry only when its connKey,
           * type or tier moves — a mended POSITION alone would leave the
           * drawn gate standing at the old spot. Drop the entry ourselves;
           * the version bump below makes the next resync raise it fresh,
           * exactly where the masonry now stands. */
          try {
            const R = state.buildingRender;
            if (R && R.entries && R.entries.has(b.id)) {
              R.disposeEntry(R.entries.get(b.id));
              R.entries.delete(b.id);
            }
          } catch (err) { /* the renderer will rebuild on its own */ }
          sim.buildingVersion++;   // the renderer re-raises the mended gate where it now stands
        } catch (err) { /* a gate that cannot be mended loads as saved */ }
      }
      /* gates that stood sealed come back sealed — colliders, solid cells
       * and all (the engine's own toggleGate recipe, minus the chronicle
       * event a load should not write) */
      for (const [id, open] of gates) {
        if (open !== false) continue;
        const b = sim.buildings.get(id);
        if (!b || !isGateType(b.type) || b.state !== 'complete') continue;
        try {
          b.gateOpen = false;
          const cell = b.cz * GRID + b.cx;
          const c = sim.grid.cellCenter(cell);
          const i = 1.75;
          b.gateSolidCells = sim.grid.solidifyRects([{
            x0: c.x - i, z0: c.z - i, x1: c.x + i, z1: c.z + i, kind: 'ground',
          }], b.kingdomId);
          sim.removeColliders(b.id);
          sim.registerColliders(b);
        } catch (err) { /* a gate that cannot re-seal just loads open */ }
      }
      refreshAllGateTiers(sim);
    } catch (err) { console.warn('[tc_walls] restore fix failed', err); }
  }

  /* The engine's own load path: loadSave stashes the save, rebuilds the
   * world, and calls the NEW sim's ORIGINAL restoreFrom synchronously —
   * before this mod's 400ms boot tick can patch that sim. So the un-prefix
   * happens HERE (on the save the engine is handed), and the stashed save
   * is re-applied by ensurePatched the moment the fresh sim is patched. */
  function patchEngineLoadSave(engine) {
    if (!engine || engine.__tcLoadSavePatched) return;
    engine.__tcLoadSavePatched = true;
    const orig = engine.loadSave.bind(engine);
    engine.loadSave = function (save) {
      unprefixSaveTypes(save);
      this.__tcPendingSave = save;
      return orig(save);
    };
  }

  /* Gate height follows the wall line: a gate in the line of one-cube walls
   * grows its first storey (4.25), beside two-cube-or-taller walls it grows
   * its second (5.3) — the engine's own tiered gate geometry. Lone gates
   * keep the modest timber gate height (3.05). Wall towers crown the line
   * without counting toward it — a turret is not a storey of wall. */
  function desiredGateTier(cell, simArg) {
    /* [TC v2.8.2] thread the sim through — during the synchronous restore the
       module's state.sim still points at the OLD world, so the walltower
       exclusion used to read a dead realm's buildings for its first 150ms. */
    const sim = simArg || state.sim;
    const cx = cell % GRID, cz = Math.floor(cell / GRID);
    let maxCubes = 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (!inBounds(cx + dx, cz + dz)) continue;
      const col = state.columns.get(cellIndex(cx + dx, cz + dz));
      if (col && col.cubes.size > 0) {
        let base = Infinity, top = -Infinity;
        for (const [L, id] of col.cubes) {
          const b = sim.buildings.get(id);
          if (b && b.type === 'walltower') continue;
          if (L < base) base = L;
          if (L > top) top = L;
        }
        if (top > -Infinity) maxCubes = Math.max(maxCubes, top - base + 1);
      }
    }
    return maxCubes <= 0 ? 0 : maxCubes === 1 ? 1 : 2;
  }

  /* After any wall cube appears or falls, re-tier the gates it touches. */
  function refreshGateTiersNear(cell) {
    const sim = state.sim;
    if (!sim || !sim.wallAt) return;
    const cx = cell % GRID, cz = Math.floor(cell / GRID);
    for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (!inBounds(cx + dx, cz + dz)) continue;
      const g = sim.wallAt.get(cellIndex(cx + dx, cz + dz));
      if (!g || !isGateType(g.type)) continue;
      const tier = desiredGateTier(cellIndex(cx + dx, cz + dz), sim);
      if (g.tier !== tier) {
        g.tier = tier;
        sim.buildingVersion++;                        // renderer re-raises the gate
      }
    }
  }

  function refreshAllGateTiers(sim) {
    if (!sim || !sim.wallAt) return;
    for (const [cell, g] of sim.wallAt) {
      if (!g || !isGateType(g.type)) continue;
      const tier = desiredGateTier(cell, sim);
      if (g.tier !== tier) { g.tier = tier; sim.buildingVersion++; }
    }
  }

  /* ------------------------------------------------------------------ *
   * 2. Wall-cube geometry (vertex-colored, strictly 4x4x4, y in [0,4])
   * ------------------------------------------------------------------ */
  function recoverThree() {
    // Pull the game's own THREE classes off live instances so that every
    // object we create is an instance of the *same* Three.js the game uses.
    const interaction = state.interaction, buildingRender = state.buildingRender;
    const entry = buildingRender.entries.size > 0 ? buildingRender.entries.values().next().value : null;
    const aMesh = entry ? entry.body : (buildingRender.group.children.find((c) => c && c.geometry) || null);
    if (!aMesh || !aMesh.geometry || !aMesh.geometry.attributes.position) return false; // retry later
    const T = {
      Group: interaction.ghostRoot.constructor,
      Mesh: aMesh.constructor,
      BufferGeometry: aMesh.geometry.constructor,
      Float32BufferAttribute: aMesh.geometry.attributes.position.constructor,
      Material: buildingRender.sharedMat.constructor, // standard w/ vertexColors
      BasicMaterial: interaction.outlineMat.constructor,
      Color: buildingRender.sharedMat.color.constructor,
    };
    state.three = T;
    return true;
  }

  function builder() {
    const pos = [], nrm = [], col = [], idx = [];

    /* flat-shaded triangle — normal derived from the winding order */
    function pushTri(ax, ay, az, bx, by, bz, cx, cy, cz, r, g, b) {
      const ux = bx - ax, uy = by - ay, uz = bz - az;
      const vx = cx - ax, vy = cy - ay, vz = cz - az;
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      const base = pos.length / 3;
      pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
      for (let i = 0; i < 3; i++) { nrm.push(nx, ny, nz); col.push(r, g, b); }
      idx.push(base, base + 1, base + 2);
    }

    function quad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, nx, ny, nz, r, g, b) {
      const base = pos.length / 3;
      pos.push(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz);
      for (let i = 0; i < 4; i++) { nrm.push(nx, ny, nz); col.push(r, g, b); }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    /* outward-facing axis-aligned box */
    function box(x0, y0, z0, x1, y1, z1, c, j) {
      const r = c[0], g = c[1], b = c[2];
      const jr = j ? (j() - 0.5) * 2 * 0.05 : 0;
      const R = Math.max(0, Math.min(1, r + jr)), G = Math.max(0, Math.min(1, g + jr)), B = Math.max(0, Math.min(1, b + jr));
      quad(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, 0, 0, 1, R, G, B);      // +z
      quad(x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0, 0, 0, -1, R, G, B);     // -z
      quad(x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1, 1, 0, 0, R, G, B);      // +x
      quad(x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0, -1, 0, 0, R, G, B);     // -x
      quad(x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0, 0, 1, 0, R, G, B);      // +y
      quad(x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1, 0, -1, 0, R, G, B);     // -y
    }

    /* ---- natural-material primitives (all flat-shaded, vertex-colored) -- *
     * log():  N-gon trunk — a prism standing on 'y' or lying on 'x'/'z'
     *         (binder logs). Hex/octagon ring with per-vertex radius jitter
     *         (bark flutes), optional caps that expose the lighter cut
     *         end-grain, plus a small growth-ring dot. Windings are derived
     *         once for the vertical case and mapped through proper
     *         rotations, so every face points outward on every axis.
     * rock(): jittered icosphere — an irregular boulder with per-face colour
     *         jitter, optional squash (flat capstones) and an exact-top
     *         flattening (keeps the cube's 4x4x4 bounds exact).           */
    function log(o) {
      const sides = o.sides || 6;
      const rot = o.rot || 0;
      const r0 = o.r0 != null ? o.r0 : (o.r != null ? o.r : 0.5);
      const r1 = o.r1 != null ? o.r1 : r0;
      const rj = o.rj || 0;
      const j = o.jitter;
      const c = o.color, capC = o.capColor || c;
      const s0 = o.along[0], s1 = o.along[1];
      const axis = o.axis || 'y';
      /* ring-plane centre + orientation-preserving local->world mapping */
      let u0, v0, toWorld;
      if (axis === 'y')      { u0 = o.at[0]; v0 = o.at[1]; toWorld = (u, v, s) => [u, s, v]; }
      else if (axis === 'x') { u0 = -o.at[0]; v0 = o.at[1]; toWorld = (u, v, s) => [s, -u, v]; }
      else                   { u0 = o.at[0]; v0 = -o.at[1]; toWorld = (u, v, s) => [u, -v, s]; }

      const bot = [], top = [];
      for (let k = 0; k < sides; k++) {
        const a = rot + (k * 2 * Math.PI) / sides;
        const jb = 1 + (j ? (j() - 0.5) * 2 * rj : 0);
        const jt = 1 + (j ? (j() - 0.5) * 2 * rj : 0);
        bot.push([u0 + Math.cos(a) * r0 * jb, v0 + Math.sin(a) * r0 * jb, s0]);
        top.push([u0 + Math.cos(a) * r1 * jt, v0 + Math.sin(a) * r1 * jt, s1]);
      }
      const W = (p) => toWorld(p[0], p[1], p[2]);
      for (let k = 0; k < sides; k++) {
        const k2 = (k + 1) % sides;
        const jit = j ? (j() - 0.5) * 2 * 0.05 : 0;
        const cc = [clamp01(c[0] + jit), clamp01(c[1] + jit), clamp01(c[2] + jit)];
        const b1 = W(bot[k2]), b0 = W(bot[k]), t0 = W(top[k]), t1 = W(top[k2]);
        pushTri(b1[0], b1[1], b1[2], b0[0], b0[1], b0[2], t0[0], t0[1], t0[2], cc[0], cc[1], cc[2]);
        pushTri(b1[0], b1[1], b1[2], t0[0], t0[1], t0[2], t1[0], t1[1], t1[2], cc[0], cc[1], cc[2]);
      }
      const capFan = (sEnd, flip, radiusScale, lift, colr) => {
        for (let k = 0; k < sides; k++) {
          const k2 = (k + 1) % sides;
          const a = rot + (k * 2 * Math.PI) / sides, b = rot + (k2 * 2 * Math.PI) / sides;
          const ctr = W([u0, v0, sEnd + lift]);
          const A = W([u0 + Math.cos(a) * r1 * radiusScale, v0 + Math.sin(a) * r1 * radiusScale, sEnd + lift]);
          const Bp = W([u0 + Math.cos(b) * r1 * radiusScale, v0 + Math.sin(b) * r1 * radiusScale, sEnd + lift]);
          const tri = flip ? [ctr, Bp, A] : [ctr, A, Bp];
          pushTri(tri[0][0], tri[0][1], tri[0][2], tri[1][0], tri[1][1], tri[1][2], tri[2][0], tri[2][1], tri[2][2], colr[0], colr[1], colr[2]);
        }
      };
      if (o.capBottom) capFan(s0, false, 1, 0, capC);
      if (o.capTop)    capFan(s1, true, 1, 0, capC);
      if (o.dot)       capFan(s1, true, 0.42, 0.021, o.dotColor || capC);   // growth-ring centre
    }

    function rock(o) {
      const rnd = mulberry32((o.seed >>> 0) || 1);
      const amt = o.jitterAmt == null ? 0.22 : o.jitterAmt;
      const verts = [];
      const vmap = new Map();
      const vid = (p) => {
        const k = (p[0] * 4096).toFixed(1) + '/' + (p[1] * 4096).toFixed(1) + '/' + (p[2] * 4096).toFixed(1);
        let i = vmap.get(k);
        if (i == null) {
          i = verts.length;
          vmap.set(k, i);
          const rad = 1 + (rnd() - 0.5) * 2 * amt;   // shared per unique vertex -> watertight
          verts.push([p[0] * rad, p[1] * rad, p[2] * rad]);
        }
        return i;
      };
      const mid = (a, b) => {
        const A = ICO_V[a], Bv = ICO_V[b];
        const m = [(A[0] + Bv[0]) / 2, (A[1] + Bv[1]) / 2, (A[2] + Bv[2]) / 2];
        const l = Math.hypot(m[0], m[1], m[2]) || 1;
        return vid([m[0] / l, m[1] / l, m[2] / l]);
      };
      const faces = [];
      for (let i = 0; i < ICO_V.length; i++) vid(ICO_V[i]);   // register the 12 base vertices
      if (o.detail) {
        for (const f of ICO_F) {
          const ab = mid(f[0], f[1]), bc = mid(f[1], f[2]), ca = mid(f[2], f[0]);
          faces.push([f[0], ab, ca], [ab, f[1], bc], [ca, bc, f[2]], [ab, bc, ca]);
        }
      } else {
        for (const f of ICO_F) faces.push(f);
      }
      const sx = o.sx == null ? 1 : o.sx, sy = o.sy == null ? 1 : o.sy, sz = o.sz == null ? 1 : o.sz;
      const tris = faces.map((f) => f.map((i) => [
        o.cx + verts[i][0] * o.r * sx,
        o.cy + verts[i][1] * o.r * sy,
        o.cz + verts[i][2] * o.r * sz,
      ]));
      if (o.flattenTopTo != null) {
        let maxY = -Infinity;
        for (const t of tris) for (const p of t) if (p[1] > maxY) maxY = p[1];
        const dy = o.flattenTopTo - maxY;
        for (const t of tris) for (const p of t) p[1] += dy;
      }
      const c = o.color;
      const jc = mulberry32((((o.seed >>> 0) ^ 0x9e3779b9) >>> 0) || 2);
      for (const t of tris) {
        const jit = (jc() - 0.5) * 2 * 0.07;
        pushTri(t[0][0], t[0][1], t[0][2], t[1][0], t[1][1], t[1][2], t[2][0], t[2][1], t[2][2],
          clamp01(c[0] + jit), clamp01(c[1] + jit), clamp01(c[2] + jit));
      }
    }

    /* flat-shaded triangle with PER-VERTEX colours — stones shade each
     * corner independently (the speckle the house plinths wear) */
    function pushTriV(ax, ay, az, bx, by, bz, cx, cy, cz, ca, cb, cc) {
      const ux = bx - ax, uy = by - ay, uz = bz - az;
      const vx = cx - ax, vy = cy - ay, vz = cz - az;
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      const base = pos.length / 3;
      pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
      for (let i = 0; i < 3; i++) nrm.push(nx, ny, nz);
      col.push(ca[0], ca[1], ca[2], cb[0], cb[1], cb[2], cc[0], cc[1], cc[2]);
      idx.push(base, base + 1, base + 2);
    }

    /* ---- house-plinth stone ------------------------------------------------
     * The exact treatment the realm's house foundations receive: a rough-cut
     * block whose 8 corners carry a shared radial jitter (watertight, like
     * the game's own stone primitive) and whose faces shade from the dark
     * damp base tone up to the light weathered top, every vertex speckled
     * with its own lightness jitter.                                      */
    function stone(cx, cy, cz, w, h, d, cBot, cTop, rnd, rough, jit) {
      rough = rough == null ? 0.028 : rough;
      jit = jit == null ? 0.026 : jit;
      const hw = w / 2, hh = h / 2, hd = d / 2;
      const corner = (sx, sy, sz) => {
        const k = 1 + (rnd() - 0.5) * 2 * rough;
        return [cx + sx * hw * k, cy + sy * hh * k, cz + sz * hd * k];
      };
      const P = [
        corner(-1, -1, -1), corner(1, -1, -1), corner(1, -1, 1), corner(-1, -1, 1),
        corner(-1, 1, -1), corner(1, 1, -1), corner(1, 1, 1), corner(-1, 1, 1),
      ];
      let ylo = Infinity, yhi = -Infinity;
      for (const p of P) { if (p[1] < ylo) ylo = p[1]; if (p[1] > yhi) yhi = p[1]; }
      const colAt = (p) => {
        const t = yhi > ylo ? (p[1] - ylo) / (yhi - ylo) : 0.5;
        const o = (rnd() - 0.5) * 2 * jit;
        return [
          clamp01(cBot[0] + (cTop[0] - cBot[0]) * t + o),
          clamp01(cBot[1] + (cTop[1] - cBot[1]) * t + o),
          clamp01(cBot[2] + (cTop[2] - cBot[2]) * t + o),
        ];
      };
      const face = (a, b, c, d) => {
        const A = P[a], B = P[b], C = P[c], D = P[d];
        pushTriV(A[0], A[1], A[2], B[0], B[1], B[2], C[0], C[1], C[2], colAt(A), colAt(B), colAt(C));
        pushTriV(A[0], A[1], A[2], C[0], C[1], C[2], D[0], D[1], D[2], colAt(A), colAt(C), colAt(D));
      };
      face(3, 2, 6, 7);   // +z
      face(1, 0, 4, 5);   // -z
      face(2, 1, 5, 6);   // +x
      face(0, 3, 7, 4);   // -x
      face(7, 6, 5, 4);   // +y
      face(0, 1, 2, 3);   // -y
    }

    /* ---- rotated stone ------------------------------------------------------
     * Same treatment as stone() but with a roll about Z (arch voussoirs,
     * radiating in the XY plane) and an optional yaw about Y.             */
    function stoneRot(cx, cy, cz, w, h, d, roll, cBot, cTop, rnd, rough, jit) {
      rough = rough == null ? 0.028 : rough;
      jit = jit == null ? 0.026 : jit;
      const cr = Math.cos(roll), sr = Math.sin(roll);
      const hw = w / 2, hh = h / 2, hd = d / 2;
      const corner = (sx, sy, sz) => {
        const k = 1 + (rnd() - 0.5) * 2 * rough;
        const lx = sx * hw * k, ly = sy * hh * k, lz = sz * hd * k;
        return [cx + lx * cr - ly * sr, cy + lx * sr + ly * cr, cz + lz];
      };
      const P = [
        corner(-1, -1, -1), corner(1, -1, -1), corner(1, -1, 1), corner(-1, -1, 1),
        corner(-1, 1, -1), corner(1, 1, -1), corner(1, 1, 1), corner(-1, 1, 1),
      ];
      let ylo = Infinity, yhi = -Infinity;
      for (const p of P) { if (p[1] < ylo) ylo = p[1]; if (p[1] > yhi) yhi = p[1]; }
      const colAt = (p) => {
        const t = yhi > ylo ? (p[1] - ylo) / (yhi - ylo) : 0.5;
        const o = (rnd() - 0.5) * 2 * jit;
        return [
          clamp01(cBot[0] + (cTop[0] - cBot[0]) * t + o),
          clamp01(cBot[1] + (cTop[1] - cBot[1]) * t + o),
          clamp01(cBot[2] + (cTop[2] - cBot[2]) * t + o),
        ];
      };
      const face = (a, b, c, d) => {
        const A = P[a], Bv = P[b], C = P[c], D = P[d];
        pushTriV(A[0], A[1], A[2], Bv[0], Bv[1], Bv[2], C[0], C[1], C[2], colAt(A), colAt(Bv), colAt(C));
        pushTriV(A[0], A[1], A[2], C[0], C[1], C[2], D[0], D[1], D[2], colAt(A), colAt(C), colAt(D));
      };
      face(3, 2, 6, 7);   // +z(local)
      face(1, 0, 4, 5);   // -z(local)
      face(2, 1, 5, 6);   // +x(local)
      face(0, 3, 7, 4);   // -x(local)
      face(7, 6, 5, 4);   // +y
      face(0, 1, 2, 3);   // -y
    }

    /* ---- yawed stone --------------------------------------------------------
     * stoneRot's sibling: the same jittered, gradient-shaded block, but
     * yawed about Y — corbel-ring stones set radially around a tower.   */
    function stoneYaw(cx, cy, cz, w, h, d, yaw, cBot, cTop, rnd, rough, jit) {
      rough = rough == null ? 0.028 : rough;
      jit = jit == null ? 0.026 : jit;
      const cyw = Math.cos(yaw), syw = Math.sin(yaw);
      const hw = w / 2, hh = h / 2, hd = d / 2;
      const corner = (sx, sy, sz) => {
        const k = 1 + (rnd() - 0.5) * 2 * rough;
        const lx = sx * hw * k, ly = sy * hh * k, lz = sz * hd * k;
        return [cx + lx * cyw + lz * syw, cy + ly, cz - lx * syw + lz * cyw];
      };
      const P = [
        corner(-1, -1, -1), corner(1, -1, -1), corner(1, -1, 1), corner(-1, -1, 1),
        corner(-1, 1, -1), corner(1, 1, -1), corner(1, 1, 1), corner(-1, 1, 1),
      ];
      let ylo = Infinity, yhi = -Infinity;
      for (const p of P) { if (p[1] < ylo) ylo = p[1]; if (p[1] > yhi) yhi = p[1]; }
      const colAt = (p) => {
        const t = yhi > ylo ? (p[1] - ylo) / (yhi - ylo) : 0.5;
        const o = (rnd() - 0.5) * 2 * jit;
        return [
          clamp01(cBot[0] + (cTop[0] - cBot[0]) * t + o),
          clamp01(cBot[1] + (cTop[1] - cBot[1]) * t + o),
          clamp01(cBot[2] + (cTop[2] - cBot[2]) * t + o),
        ];
      };
      const face = (a, b, c, d) => {
        const A = P[a], Bv = P[b], C = P[c], D = P[d];
        pushTriV(A[0], A[1], A[2], Bv[0], Bv[1], Bv[2], C[0], C[1], C[2], colAt(A), colAt(Bv), colAt(C));
        pushTriV(A[0], A[1], A[2], C[0], C[1], C[2], D[0], D[1], D[2], colAt(A), colAt(C), colAt(D));
      };
      face(3, 2, 6, 7);   // +z(local)
      face(1, 0, 4, 5);   // -z(local)
      face(2, 1, 5, 6);   // +x(local)
      face(0, 3, 7, 4);   // -x(local)
      face(7, 6, 5, 4);   // +y
      face(0, 1, 2, 3);   // -y
    }

    function build(T) {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(pos), 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(new Float32Array(nrm), 3));
      g.setAttribute('color', new T.Float32BufferAttribute(new Float32Array(col), 3));
      g.setIndex(idx);
      g.computeBoundingBox();
      g.computeBoundingSphere();
      return g;
    }
    return { box, quad, log, rock, stone, stoneRot, stoneYaw, build };
  }

  function rgb(hexNum, mul) {
    const r = ((hexNum >> 16) & 255) / 255, g = ((hexNum >> 8) & 255) / 255, b = (hexNum & 255) / 255;
    return mul == null ? [r, g, b] : [Math.min(1, r * mul), Math.min(1, g * mul), Math.min(1, b * mul)];
  }
  const clamp01 = (v) => Math.max(0, Math.min(1, v));

  /* icosahedron basis for the boulder primitive */
  const ICO_G = (1 + Math.sqrt(5)) / 2;
  const ICO_V = [
    [-1, ICO_G, 0], [1, ICO_G, 0], [-1, -ICO_G, 0], [1, -ICO_G, 0],
    [0, -1, ICO_G], [0, 1, ICO_G], [0, -1, -ICO_G], [0, 1, -ICO_G],
    [ICO_G, 0, -1], [ICO_G, 0, 1], [-ICO_G, 0, -1], [-ICO_G, 0, 1],
  ].map((v) => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; });
  const ICO_F = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];

  const E = 2; // half extent — every cube is exactly [-E,E] x [0,4] x [-E,E]

  /* ---- wooden palisade cube — the realm's felled trunks ------------------ *
   * A dense 6x6 lattice of 36 slim trunks in the deep browns of the wood
   * the realm actually gathers — darker, thinner, far more of them — lashed
   * with three horizontal binder-log courses and rooted in a dark earth
   * footing. Topmost cubes expose the jagged cut end-grain of every trunk
   * (one trunk tops out at exactly y = 4 so the cube's bounds stay exactly
   * 4x4x4); stacked cubes keep flat tops so the courses read as one
   * continuous palisade.                                                */
  function buildWoodCube(variant, topmost) {
    const B = builder();
    const rnd = mulberry32(1337 + variant * 71 + (topmost ? 500 : 0));
    /* deep bark browns, sampled darker than the map's trunks so the wall
     * reads as seasoned, stacked timber */
    const cBarkD = rgb(0x241708), cBark = rgb(0x332410), cBarkL = rgb(0x3a2915), cBarkT = rgb(0x46351c);
    const cCut = rgb(0x7a5a30), cCutD = rgb(0x5f4629);
    const cEarth = rgb(0x33291b), cPebble = rgb(0x46464e);

    /* dark earth & rubble footing — full cell extent at the base (also
     * anchors the exact 4x4 footprint into slopes) */
    for (const [x0, z0] of [[-E, -E], [0, -E], [-E, 0], [0, 0]]) {
      const h = 0.26 + rnd() * 0.16;
      B.box(x0, 0, z0, x0 + E, h, z0 + E, cEarth, rnd);
    }
    for (let i = 0; i < 3; i++) {
      const r = 0.14 + rnd() * 0.12;
      B.rock({
        cx: (rnd() - 0.5) * 3.1, cz: (rnd() - 0.5) * 3.1, cy: r * 1.2,
        r, seed: 77 + variant * 13 + i, detail: false,
        color: cPebble, jitterAmt: 0.2,
      });
    }

    /* the palisade: 36 slim trunks on a 6x6 lattice */
    const peak = variant % 36;                    // this trunk tops out at exactly y = 4
    let n = 0;
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 6; j++) {
        const gx = -1.6667 + 0.6667 * i;
        const gz = -1.6667 + 0.6667 * j;
        const r = 0.25 + rnd() * 0.045;           // slim trunks, flutes inside the faces
        const rot = rnd() * 0.5;
        const y0 = 0.08 + rnd() * 0.12;           // trunk base sunk into the footing
        const isPeak = n === peak;
        const yTop = topmost ? (isPeak ? 4 : 3.68 + rnd() * 0.28) : 4;
        const tone = rnd();
        const c = tone < 0.28 ? cBarkD : tone < 0.7 ? cBark : tone < 0.92 ? cBarkL : cBarkT;
        B.log({
          axis: 'y', at: [gx, gz], along: [y0, yTop], r, rot, sides: 7,
          color: c, jitter: rnd, rj: 0.055,
          capTop: true,
          capColor: topmost ? (isPeak ? cCut : (rnd() < 0.6 ? cCut : cCutD)) : cCutD,
          dot: topmost && !isPeak, dotColor: cCutD,
        });
        n++;
      }
    }

    /* three binder courses of slim horizontal logs lashed around all four
     * faces, with visible cut ends at the corners */
    for (const yy of [0.95, 2.0, 3.05]) {
      for (const dir of [1, -1]) {
        const rr = 0.105 + rnd() * 0.03;
        const off = dir * (E - rr - 0.02);        // surface stays just inside the face
        const c = rnd() < 0.55 ? cBarkD : cBark;
        B.log({
          axis: 'x', at: [yy, off], along: [-1.84, 1.84], r: rr, rot: 0.4, sides: 6,
          color: c, jitter: rnd, rj: 0.05, capTop: true, capBottom: true, capColor: cCutD,
        });
        B.log({
          axis: 'z', at: [off, yy], along: [-1.84, 1.84], r: rr, rot: 0.4, sides: 6,
          color: c, jitter: rnd, rj: 0.05, capTop: true, capBottom: true, capColor: cCutD,
        });
      }
    }
    return B.build(state.three);
  }

  /* ---- castle ashlar cube ------------------------------------------------- *
   * Proper fitted masonry in the keep's own blue-greys: a dark mortar core
   * shows through the joints, three running-bond courses of dressed blocks
   * face every side, lighter quoins wrap the corners, and the cube closes
   * with a walkway cap. Topmost cubes crown themselves with crenellated
   * merlons (tops at exactly y = 4); stacked cubes keep a flush slab cap at
   * exactly y = 4 so the courses read as one continuous castle wall.     */
  function buildStoneCube(variant, topmost) {
    const B = builder();
    const rnd = mulberry32(9091 + variant * 113 + (topmost ? 700 : 0));
    /* the keep's own blue-grey ashlar */
    const cLight = rgb(0x80828c), cMid = rgb(0x70727c), cDark = rgb(0x60626c);
    const cQuoin = rgb(0x85878f), cMortar = rgb(0x454751), cCap = rgb(0x83858e), cMoss = rgb(0x5d6b55);

    const bands = topmost
      ? [[0.06, 1.12], [1.2, 2.26], [2.34, 3.4]]
      : [[0.06, 1.16], [1.24, 2.36], [2.44, 3.56]];
    const coreTop = bands[bands.length - 1][1];

    /* mortar core — peeks through the joints as dark mortar lines */
    B.box(-1.74, 0, -1.74, 1.74, coreTop, 1.74, cMortar, rnd);

    /* ashlar facing: fitted blocks in running bond on all four faces */
    const layFace = (alongZ, dir) => {
      for (let ci = 0; ci < bands.length; ci++) {
        const y0 = bands[ci][0], y1 = bands[ci][1];
        let u = -E + (ci % 2 ? 0.3 + rnd() * 0.3 : 0.05 + rnd() * 0.25);
        while (u < E - 0.3) {
          let w = 0.75 + rnd() * 0.8;
          if (u + w > E) w = E - u;
          if (w < 0.34) { u += 0.22; continue; }        // skip slivers
          const v0 = u, v1 = u + w;
          const isQuoin = v0 < -1.35 || v1 > 1.35;      // corner zone
          const tone = rnd();
          const c = isQuoin ? (tone < 0.8 ? cQuoin : cLight)
            : tone < 0.05 ? cMoss : tone < 0.38 ? cLight : tone < 0.8 ? cMid : cDark;
          if (alongZ) {
            B.box(v0, y0, dir > 0 ? 1.74 : -E, v1, y1, dir > 0 ? E : -1.74, c, rnd);
          } else {
            B.box(dir > 0 ? 1.74 : -E, y0, v0, dir > 0 ? E : -1.74, y1, v1, c, rnd);
          }
          u = v1 + 0.05 + rnd() * 0.05;                 // mortar joint
        }
      }
    };
    layFace(true, 1); layFace(true, -1); layFace(false, 1); layFace(false, -1);

    if (topmost) {
      /* walkway cap (two through-slabs) + crenellated merlons on every
       * edge and corner — merlon tops land at exactly y = 4 */
      B.box(-E, 3.4, -E, -0.035, 3.62, E, cCap, rnd);
      B.box(0.035, 3.4, -E, E, 3.62, E, cCap, rnd);
      for (const [ax, dir] of [['x', 1], ['x', -1], ['z', 1], ['z', -1]]) {
        let u = -1.55 + rnd() * 0.2;
        while (u < 1.2) {
          const w = 0.5 + rnd() * 0.25;
          const d = 0.5 + rnd() * 0.08;
          const c = rnd() < 0.5 ? cMid : cLight;
          if (ax === 'x') {
            B.box(u, 3.62, dir > 0 ? E - d : -E, u + w, 4, dir > 0 ? E : -E + d, c, rnd);
          } else {
            B.box(dir > 0 ? E - d : -E, 3.62, u, dir > 0 ? E : -E + d, 4, u + w, c, rnd);
          }
          u += w + 0.55 + rnd() * 0.25;                 // crenel gap
        }
      }
      for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        B.box(sx > 0 ? 1.45 : -E, 3.62, sz > 0 ? 1.45 : -E,
          sx > 0 ? E : -1.45, 4, sz > 0 ? E : -1.45, cQuoin, rnd);
      }
    } else {
      /* flush through-slab cap at exactly y = 4 — the next cube's courses
       * rest on it and the wall reads continuous */
      B.box(-E, 3.56, -E, -0.035, 4, E, cCap, rnd);
      B.box(0.035, 3.56, -E, E, 4, E, cCap, rnd);
    }
    return B.build(state.three);
  }

  /* ====================================================================== *
   * v2.3 — THE MASON'S BENCH: gatehouse gatehead, church & chapel mending,
   * and the wall tower that archers build on the battlements.
   * ====================================================================== */

  /* The realm's shared ashlar palette (engine stones: bottom 0x6d6e75,
   * mid 0x8f8f86, top 0xaaaab1; mortar 0x454751 like the wall cubes). */
  const ASH = {
    bot: rgb(0x6d6e75), mid: rgb(0x8f8f86), top: rgb(0xaaaab1),
    quoin: rgb(0x85878f), mortar: rgb(0x454751), cap: rgb(0x83858e),
    wood: rgb(4863520), woodL: rgb(0xb8905c), dark: rgb(2366482), iron: rgb(3812892),
    roof: rgb(5858927), roofL: rgb(7175302), roofD: rgb(4864550),
    spire: rgb(7031342), spireL: rgb(8740922), bronze: rgb(9073717), bronzeL: rgb(0xa88c4a),
  };

  /* ---- coursed ashlar wall (the og/om recipe, generalized) ---------------- *
   * A mortar core dressed on both long faces with fitted running-bond
   * courses; lighter quoins wrap the ends. `along` picks the course axis. */
  function coursedWall(B, o) {
    const rnd = o.rnd;
    const y0 = o.y0, y1 = o.y1;
    const courseH = o.courseH || 0.38;
    const thin = o.thick || 0.55;
    const cBot = o.cBot || ASH.bot, cTop = o.cTop || ASH.top;
    let xa, za, xb, zb;                       // wall footprint (x0,z0,x1,z1)
    if (o.along === 'z') { xa = o.cx - thin / 2; xb = o.cx + thin / 2; za = o.z0; zb = o.z1; }
    else { za = o.cz - thin / 2; zb = o.cz + thin / 2; xa = o.x0; xb = o.x1; }
    B.box(xa, y0, za, xb, y1, zb, ASH.mortar, rnd);   // mortar core
    const L = (o.along === 'z' ? zb - za : xb - xa);
    const nCourses = Math.max(1, Math.round((y1 - y0) / courseH));
    const ch = (y1 - y0) / nCourses;
    for (let ci = 0; ci < nCourses; ci++) {
      const cy0 = y0 + ci * ch, cy1 = y0 + (ci + 1) * ch;
      let u = (o.along === 'z' ? za : xa) + (ci % 2 ? 0.32 + rnd() * 0.3 : 0.04 + rnd() * 0.22);
      const uEnd = (o.along === 'z' ? zb : xb);
      const baseU = (o.along === 'z' ? za : xa);
      while (u < uEnd - 0.26) {
        let len = 0.6 + rnd() * 0.45;
        if (u + len > uEnd) len = uEnd - u;
        if (len < 0.3) { u += 0.2; continue; }
        const isQuoin = (u - baseU < 0.85) || (uEnd - (u + len) < 0.85);
        const tone = rnd();
        const c = isQuoin ? (tone < 0.85 ? ASH.quoin : ASH.top)
          : tone < 0.3 ? ASH.mid : tone < 0.85 ? ASH.top : ASH.bot;
        // proud facing stones on both faces of the wall
        if (o.along === 'z') {
          /* v2.3.1 — the run coordinate is Z and the face offset is X: the
           * v2.3 draft passed them swapped, dressing no tower at all but
           * raising full-height slabs ACROSS the passage (the "pillars in
           * the wrong direction" report). Faces now land on the ±x sides. */
          B.stone(xa - 0.02, (cy0 + cy1) / 2, (u + u + len) / 2, 0.16, ch * 0.98, len * 0.96, cBot, c, rnd);
          B.stone(xb + 0.02, (cy0 + cy1) / 2, (u + u + len) / 2, 0.16, ch * 0.98, len * 0.96, cBot, c, rnd);
        } else {
          /* v2.3.1 — mirrored fix: the run is X, the faces are the ±z sides
           * (the v2.3 draft had the two branches' stone calls exchanged, so
           * every wall dressed the wrong pair of faces). */
          B.stone((u + u + len) / 2, (cy0 + cy1) / 2, za - 0.02, len * 0.96, ch * 0.98, 0.16, cBot, c, rnd);
          B.stone((u + u + len) / 2, (cy0 + cy1) / 2, zb + 0.02, len * 0.96, ch * 0.98, 0.16, cBot, c, rnd);
        }
        u += len + 0.045 + rnd() * 0.085;
      }
      /* v2.3.1 — dress the wall's two ENDS as well: a tower's road faces
       * are its ends, and the v2.3 recipe left them as bare mortar core.
       * End stones wear the quoin tone — the long-and-short of real jamb
       * masonry — proud of the end plane by the same .02. */
      const ec = rnd() < 0.8 ? ASH.quoin : ASH.top;
      if (o.along === 'z') {
        B.stone((xa + xb) / 2, (cy0 + cy1) / 2, za - 0.02, thin * 0.96, ch * 0.98, 0.16, cBot, ec, rnd);
        B.stone((xa + xb) / 2, (cy0 + cy1) / 2, zb + 0.02, thin * 0.96, ch * 0.98, 0.16, cBot, ec, rnd);
      } else {
        B.stone(xa - 0.02, (cy0 + cy1) / 2, (za + zb) / 2, 0.16, ch * 0.98, thin * 0.96, cBot, ec, rnd);
        B.stone(xb + 0.02, (cy0 + cy1) / 2, (za + zb) / 2, 0.16, ch * 0.98, thin * 0.96, cBot, ec, rnd);
      }
    }
  }

  /* ---- arrow slit (the oy recipe, made symmetric on every face) ----------- *
   * A light stone plaque straddling the wall face, with a dark slot standing
   * proud of it — (x, z) is the slit centre ON the face plane, `face` is the
   * outward normal ('+z','-z','+x','-x').                              */
  function arrowSlit(B, x, y, z, face, h, rnd) {
    const light = rgb(0xb2b4bb), dark = rgb(0x242428);
    const fw = 0.32, fd = 0.1, dw = 0.12, dd = 0.16;
    const nz = face === '+z' ? 1 : face === '-z' ? -1 : 0;
    const nx = face === '+x' ? 1 : face === '-x' ? -1 : 0;
    /* light frame — centred on the face plane */
    B.box(nx ? x - fd / 2 : x - fw / 2, y - (h + 0.2) / 2, nz ? z - fd / 2 : z - fw / 2,
      nx ? x + fd / 2 : x + fw / 2, y + (h + 0.2) / 2, nz ? z + fd / 2 : z + fw / 2, light, rnd);
    /* dark slot — proud of the face by .12, sunk .04 into the wall */
    B.box(nx ? x - dd / 2 + nx * 0.04 : x - dw / 2, y - h / 2, nz ? z - dd / 2 + nz * 0.04 : z - dw / 2,
      nx ? x + dd / 2 + nx * 0.04 : x + dw / 2, y + h / 2, nz ? z + dd / 2 + nz * 0.04 : z + dw / 2, dark, rnd);
  }

  /* ---- stepped stone gable filler ----------------------------------------- *
   * Rows of masonry rising from the wall top toward the roof ridge, each
   * row just as wide as the roof slope allows at its height — the gable
   * masonry of a real basilica end.                                        */
  function gableCourses(B, o) {
    const rnd = o.rnd;
    const rows = o.rows;   // [[yBottom, yTop], ...]
    const halfAt = (y) => o.roofHalf * Math.max(0.02, 1 - (y - o.eaveY) / o.ridgeH) + 0.16;
    for (let i = 0; i < rows.length; i++) {
      const [rb, rt] = rows[i];
      let hMax = halfAt(rt);
      let x0 = o.x0 != null ? Math.max(o.x0, -hMax) : -hMax;
      let x1 = o.x1 != null ? Math.min(o.x1, hMax) : hMax;
      if (x1 - x0 < 0.22) {
        // apex cap — a single small stone closes the point
        if (x1 - x0 > 0.02) B.stone((x0 + x1) / 2, (rb + rt) / 2, o.cz, x1 - x0, rt - rb, o.thick, ASH.bot, ASH.quoin, rnd);
        continue;
      }
      coursedWall(B, {
        x0, x1, cz: o.cz, thick: o.thick,
        y0: rb, y1: rt, courseH: rt - rb, along: 'x', rnd,
      });
      // clean the cut ends with a quoin block
      B.stone(x0 + 0.1, (rb + rt) / 2, o.cz, 0.2, rt - rb, o.thick * 1.02, ASH.bot, ASH.quoin, rnd);
      B.stone(x1 - 0.1, (rb + rt) / 2, o.cz, 0.2, rt - rb, o.thick * 1.02, ASH.bot, ASH.quoin, rnd);
    }
  }

  /* ---- shingled gable roof (the hM recipe, ridge along Z) ----------------- *
   * Rows of shingles climb from the eaves (x = ±width/2, y = eaveY) to the
   * ridge (x = 0, y = eaveY + ridgeH). Every quad is wound counter-clockwise
   * seen from OUTSIDE (front face = cross(b-a, c-a)), with matching explicit
   * normals; the -x slope runs the same loop with its vertex order mirrored. */
  function gableRoof(B, o) {
    const rnd = o.rnd;
    const half = o.width / 2, hl = o.length / 2;
    const eave = o.eaveY, rh = o.ridgeH;
    const cx = o.cx || 0, cz = o.cz || 0;
    const rows = Math.max(4, Math.round(rh / 0.36));
    const cols = Math.max(4, Math.round(o.length / 0.6));
    const slope = Math.hypot(half, rh);
    for (let side = 0; side < 2; side++) {
      const sgn = side === 0 ? 1 : -1;                     // +x slope, then -x slope
      const nxo = (sgn * rh) / slope, nyo = half / slope;   // outward normal
      for (let r = 0; r < rows; r++) {
        const t0 = r / rows, t1 = (r + 1) / rows;          // t: 0 = eave, 1 = ridge
        for (let c = -1; c < cols + 1; c++) {
          const zA = cz - hl + (hl * 2) * (c + 0) / cols;
          const zB = cz - hl + (hl * 2) * (c + 1) / cols;
          if (zB <= cz - hl || zA >= cz + hl) continue;
          const xE = cx + sgn * half * (1 - t0);           // eave-edge x of this row
          const xR = cx + sgn * half * (1 - t1);           // ridge-side x
          const yE = eave + rh * t0, yR = eave + rh * t1;
          const jit = 0.05 + 0.006 * r;
          const tone = rnd();
          const patina = .91 + rnd() * .18;
          const cA = ASH.roof.map(channel => channel * patina);
          const cB = tone < 0.5 ? ASH.roof : ASH.roofL;
          // one shingle: quad from the eave-row edge to the ridge-row edge,
          // lifted slightly; sgn=+1 winds a→b→c→d, sgn=-1 runs it reversed so
          // the front face always looks outward
          const V = [
            [xE, yE + jit, zA], [xE, yE + jit, zB],
            [xR, yR + jit, zB], [xR, yR + jit, zA],
          ];
          const q = sgn > 0 ? [V[3], V[2], V[1], V[0]] : V;
          B.quad(q[0][0], q[0][1], q[0][2], q[1][0], q[1][1], q[1][2],
            q[2][0], q[2][1], q[2][2], q[3][0], q[3][1], q[3][2],
            nxo, nyo, 0, cA[0], cA[1], cA[2]);
          const w2 = cB;
          // hidden inner face just under the shingle (roof is never paper-thin)
          const Vi = [
            [xR, yR + jit - 0.06, zA], [xR, yR + jit - 0.06, zB],
            [xE, yE + jit - 0.06, zB], [xE, yE + jit - 0.06, zA],
          ];
          const qi = sgn > 0 ? [Vi[3], Vi[2], Vi[1], Vi[0]] : Vi;
          B.quad(qi[0][0], qi[0][1], qi[0][2], qi[1][0], qi[1][1], qi[1][2],
            qi[2][0], qi[2][1], qi[2][2], qi[3][0], qi[3][1], qi[3][2],
            -nxo, -nyo, 0, w2[0], w2[1], w2[2]);
        }
      }
    }
    // dark gable end caps at both z ends (triangular, wound outward)
    for (const e of [-1, 1]) {
      const zc = cz + e * hl;
      const a = [cx - half, eave, zc], b = [cx + half, eave, zc], p = [cx, eave + rh, zc];
      const tri = e > 0 ? [a, b, p] : [b, a, p];
      B.quad(tri[0][0], tri[0][1], tri[0][2], tri[1][0], tri[1][1], tri[1][2],
        tri[2][0], tri[2][1], tri[2][2], tri[2][0], tri[2][1], tri[2][2],
        0, 0, e, ASH.roofD[0], ASH.roofD[1], ASH.roofD[2]);
      // matching inner cap
      const zi = zc - e * 0.1;
      const a2 = [cx + half, eave, zi], b2 = [cx - half, eave, zi], p2 = [cx, eave + rh, zi];
      const tri2 = e > 0 ? [a2, b2, p2] : [b2, a2, p2];
      B.quad(tri2[0][0], tri2[0][1], tri2[0][2], tri2[1][0], tri2[1][1], tri2[1][2],
        tri2[2][0], tri2[2][1], tri2[2][2], tri2[2][0], tri2[2][1], tri2[2][2],
        0, 0, -e, ASH.roofD[0], ASH.roofD[1], ASH.roofD[2]);
    }
    // ridge caps
    const nCaps = Math.max(5, Math.round(o.length / 0.66));
    for (let i = 0; i < nCaps; i++) {
      const z = cz - hl + (hl * 2) * (i + 0.5) / nCaps;
      const c = rnd() < 0.5 ? ASH.roof : ASH.roofL;
      B.stone(cx, eave + rh + 0.03, z, 0.3, 0.14, 0.62, ASH.roofD, c, rnd, 0.02, 0.02);
    }
  }

  /* ---- geometry surgery: drop triangles whose every vertex lies in any of
   * the given AABBs, and concatenate additional geometries onto the rest.
   * Both inputs and the output end up non-indexed with position/normal/color
   * — exactly what the shared vertex-colour material wants.                  */
  function surgery(geo, aabbs, additions) {
    const T = state.three;
    const posA = geo.attributes.position, nrmA = geo.attributes.normal, colA = geo.attributes.color;
    if (!posA) return geo;
    const index = geo.index ? geo.index.array : null;
    const triCount = index ? Math.floor(index.length / 3) : Math.floor(posA.count / 3);
    const pos = [], nrm = [], col = [];
    const inAny = (vi) => {
      const x = posA.getX(vi), y = posA.getY(vi), z = posA.getZ(vi);
      for (const b of aabbs) {
        if (x >= b[0] && x <= b[1] && y >= b[2] && y <= b[3] && z >= b[4] && z <= b[5]) return true;
      }
      return false;
    };
    const pushTri = (i0, i1, i2) => {
      for (const vi of [i0, i1, i2]) {
        pos.push(posA.getX(vi), posA.getY(vi), posA.getZ(vi));
        if (nrmA) nrm.push(nrmA.getX(vi), nrmA.getY(vi), nrmA.getZ(vi));
        if (colA) col.push(colA.getX(vi), colA.getY(vi), colA.getZ(vi));
      }
    };
    let removed = 0;
    for (let t = 0; t < triCount; t++) {
      const i0 = index ? index[3 * t] : 3 * t, i1 = index ? index[3 * t + 1] : 3 * t + 1, i2 = index ? index[3 * t + 2] : 3 * t + 2;
      if (inAny(i0) && inAny(i1) && inAny(i2)) { removed++; continue; }
      pushTri(i0, i1, i2);
    }
    const appendGeo = (g) => {
      const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color;
      const ix = g.index ? g.index.array : null;
      const tc = ix ? Math.floor(ix.length / 3) : Math.floor(p.count / 3);
      for (let t = 0; t < tc; t++) {
        const i0 = ix ? ix[3 * t] : 3 * t, i1 = ix ? ix[3 * t + 1] : 3 * t + 1, i2 = ix ? ix[3 * t + 2] : 3 * t + 2;
        for (const vi of [i0, i1, i2]) {
          pos.push(p.getX(vi), p.getY(vi), p.getZ(vi));
          if (n) nrm.push(n.getX(vi), n.getY(vi), n.getZ(vi));
          if (c) col.push(c.getX(vi), c.getY(vi), c.getZ(vi));
        }
      }
    };
    for (const a of (additions || [])) appendGeo(a);
    const out = new T.BufferGeometry();
    out.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(pos), 3));
    if (nrm.length) out.setAttribute('normal', new T.Float32BufferAttribute(new Float32Array(nrm), 3));
    if (col.length) out.setAttribute('color', new T.Float32BufferAttribute(new Float32Array(col), 3));
    out.computeBoundingBox();
    out.computeBoundingSphere();
    out.__tcSurgeryRemoved = removed;
    return out;
  }

  /* ====================================================================== *
   * THE GATEHOUSE GATEHEAD — rebuilt true (v2.3)
   * ====================================================================== *
   * The engine's dormant recipe carried three flaws, all now made right:
   *   1. the passage arch was yawed a quarter-turn off its own portcullis —
   *      a flat stone fin slicing the doorway in half, the raised grate
   *      caught inside it. The arch now SPANS the passage, and it stands on
   *      BOTH faces of the gatehead (front and back), proud of the tower
   *      faces so no coplanar z-fighting can occur.
   *   2. the engine's own cap slabs and crown parapet overhung the passage
   *      far enough to pierce the raised grate's outer bars and rails
   *      ("the grate hung caught inside the stones"). The caps and crowns
   *      now stay over the tower footprint only, and the grate itself is
   *      narrowed into wall-grooves (createEntry scales it to the passage).
   *   3. the wall-junction stubs were hair-thin slivers; they are now
   *      quoined pilaster steps dressing each tower's outer flank.
   * Everything else is the engine's own recipe — coursed towers with
   * quoins, caps, crenellated crowns with corner merlons, radiating
   * voussoirs, impost band, dark reveals — built in the passage-along-Z
   * frame, then yawed exactly as the engine orients the portcullis.        */
  function buildGatehouseBody(b, connOverride) {
    const conn = connOverride || gateConnOf(b);
    const tier = Math.min(2, Math.max(0, b.tier || 0));
    const key = `gatehouse:${tier}:${+conn.n}${+conn.e}${+conn.s}${+conn.w}:${(b.rot || 0) % 4 / 2}`;
    let g = state.geoCache.get(key);
    if (g) return g;
    const B = builder();
    const rnd = mulberry32(5150 + tier * 37);
    const l = 3.4 + 0.7 * tier;

    for (const side of [-1, 1]) {
      const tx = 1.28 * side;
      /* tower shaft — coursed ashlar with quoins (the engine's own recipe) */
      coursedWall(B, { cx: tx, z0: -0.67, z1: 0.67, y0: 0.02, y1: l, courseH: 0.4, thick: 1.34, along: 'z', rnd });
      /* tower cap slab — over the tower footprint only, so the raised
       * grate's outer bars (x ≤ .581) pass clear beneath its inner edge */
      B.stone(tx, l + 0.1, 0, 1.36, 0.24, 1.36, ASH.bot, ASH.cap, rnd);
      /* crenellated crown: parapet band + merlons — again tower-footprint
       * only in x (band inner edge .64 clears the grate rails at .616),
       * free to oversail in z where nothing else lives */
      B.box(tx - 0.64, l + 0.22, -0.76, tx + 0.64, l + 0.4, 0.76, ASH.mortar, rnd);
      for (let m = 0; m < 3; m++) {                     // merlons on the ±z faces
        const z = -0.45 + m * 0.45;
        for (const s of [-1, 1]) {
          const c = rnd() < 0.6 ? ASH.top : ASH.mid;
          B.stone(tx + s * 0.5, l + 0.56, z, 0.5, 0.34 + rnd() * 0.07, 0.42, ASH.bot, c, rnd);
        }
      }
      for (let m = 0; m < 3; m++) {                     // merlons on the outer x face
        const xo = -0.45 + m * 0.45;
        for (const s of [-1, 1]) {
          const c = rnd() < 0.6 ? ASH.top : ASH.mid;
          B.stone(tx + xo, l + 0.56, s * 0.62, 0.42, 0.34 + rnd() * 0.07, 0.5, ASH.bot, c, rnd);
        }
      }
      /* corner merlons */
      for (const sz of [-1, 1]) {
        B.stone(tx + 0.44 * side, l + 0.6, sz * 0.62, 0.42, 0.42, 0.46, ASH.bot, ASH.quoin, rnd);
      }
      /* arrow slits — the ±z faces watch BOTH approaches to the gate; the
       * outer x faces carry a higher pair watching along the wall line.
       * Symmetric on both towers. */
      arrowSlit(B, tx, 1.4, 0.67, '+z', 1.0, rnd);
      arrowSlit(B, tx, 1.4, -0.67, '-z', 1.0, rnd);
      arrowSlit(B, tx + side * 0.58, 2.2 + 0.35 * tier, 0, side > 0 ? '+x' : '-x', 0.85, rnd);
      /* wall-junction stubs — quoined pilaster steps down the tower's outer
       * flank, bonding into the tower and stopping just inside the cell edge
       * (v2.3.1: pulled in so the whole gatehead sits inside its slot) */
      B.stone(tx + side * 0.34, 0.3, 0, 0.58, 0.6, 0.86, ASH.bot, ASH.quoin, rnd);
      B.stone(tx + side * 0.41, 0.98, 0, 0.5, 0.46, 0.72, ASH.bot, ASH.top, rnd);
      B.stone(tx + side * 0.45, 1.66, 0, 0.42, 0.36, 0.6, ASH.bot, ASH.quoin, rnd);
    }

    /* THE PASSAGE ARCH — on both faces of the gatehead: seven radiating
     * voussoirs SPANNING the passage (x axis), springing from the impost
     * line y = 2.4, the engine's own ob() recipe with the yaw corrected.
     * Front and back rings sit proud of the tower faces (z = ±(.45..69)),
     * so the raised portcullis (z = ±.045) hangs clear BETWEEN them — the
     * classic look of a grate raised in the gatehead slot.               */
    const archW = 1.9, archR = 2.2;
    for (const fz of [1, -1]) {
      const zc = fz * 0.57;
      for (let e = 0; e < 7; e++) {
        const th = Math.PI * (e + 0.5) / 7;
        const vx = Math.cos(th) * (archW / 2 + 0.26);
        const vy = 1.15 + (archR - archW / 2) + Math.sin(th) * (archW / 2 + 0.22);
        const w = Math.PI * (archW / 2 + 0.26) / 7 + 0.12;
        const h = Math.PI * (archW / 2 + 0.3) / 7 * 1.45;
        B.stoneRot(vx, vy, zc, w, h, 0.24, th + Math.PI / 2, ASH.bot, ASH.top, rnd);
      }
      /* impost band — the course the arch springs from, across the head of
       * the opening (clear of the dropped grate, which tops out at 2.36) */
      B.box(-0.9, 2.38, zc - 0.12, 0.9, 2.52, zc + 0.12, ASH.mortar, rnd);
      B.stone(0, 2.45, zc, 1.8, 0.1, 0.26, ASH.bot, ASH.cap, rnd);
      /* dark reveal just behind each arch — the passage reads as a tunnel
       * receding into shadow behind the raised grate */
      B.box(-0.62, 2.52, fz * 0.44 - 0.02, 0.62, 3.58, fz * 0.44 + 0.02, ASH.dark, rnd);
    }

    g = B.build(state.three);
    /* orient to the wall line exactly as the engine orients the portcullis */
    const o = ((conn.n || conn.s) && !(conn.e || conn.w) ? 1 : (conn.e || conn.w) && !(conn.n || conn.s) ? 0 : (b.rot || 0) % 4 / 2) * Math.PI / 2;
    if (o) g.rotateY(o);
    g.dispose = function () {};
    state.geoCache.set(key, g);
    return g;
  }

  /* ====================================================================== *
   * THE TIMBER GATE — gatehead rebuilt true (v2.3.1)
   * ====================================================================== *
   * The engine's own gate render carried the family birthmarks: its two
   * posts are coursed wall segments yawed a quarter-turn OFF the wall line
   * (their quoins face the road instead of bonding into the walls), the
   * tier-1 string courses run across the passage, and the raised grate
   * stands a full pace proud of the headwork. The bench rebuilds it whole:
   * posts coursed ALONG the wall line with quoined ends facing the
   * neighbouring walls, the passage arch on both faces, a lintel, a head
   * wall the raised grate rides behind, a crenellated crown, and a winch
   * beam over the opening. Everything stays inside the gate's own slot
   * (outer faces < .95·cell) so it fits flush between the two walls.     */
  function buildGateBody(b, connOverride) {
    const conn = connOverride || gateConnOf(b);
    const tier = Math.min(2, Math.max(0, b.tier || 0));
    const key = `gate:${tier}:${+conn.n}${+conn.e}${+conn.s}${+conn.w}:${(b.rot || 0) % 4 / 2}`;
    let g = state.geoCache.get(key);
    if (g) return g;
    const B = builder();
    const rnd = mulberry32(4400 + tier * 29);
    const d = 0.62 + 0.12 * tier;            /* post width — outer faces stay inside the slot */
    const px = 1.52;                          /* post centres — faces land at ~±(1.83..1.95)   */
    const h = 3.05 + 1.2 * tier;              /* the engine's own tier heights: 3.05/4.25/5.3 */
    const pIn = px - d / 2;                   /* passage-side face of each post (the spring line) */

    for (const side of [-1, 1]) {
      const cx = px * side;
      /* post — coursed ashlar RUNNING ALONG the wall line: its quoins face
       * the neighbouring walls and bond the gate into the line            */
      coursedWall(B, { x0: cx - d / 2, x1: cx + d / 2, cz: 0, y0: 0.02, y1: h, courseH: 0.4, thick: d, along: 'x', rnd });
      /* cap slab + crenellated crown over each post */
      B.stone(cx, h + 0.08, 0, d + 0.18, 0.16, d + 0.18, ASH.bot, ASH.cap, rnd);
      B.box(cx - d / 2 - 0.05, h + 0.16, -0.5, cx + d / 2 + 0.05, h + 0.34, 0.5, ASH.mortar, rnd);
      for (const fz of [-1, 1]) for (let m = -1; m <= 1; m++) {
        const c = rnd() < 0.6 ? ASH.top : ASH.mid;
        B.stone(cx + m * 0.28, h + 0.5, fz * 0.42, 0.3, 0.28, 0.3, ASH.bot, c, rnd);
      }
      /* string course (tier 1+) and machicolation (tier 2) — around the
       * post, never across the passage */
      if (tier >= 1) B.box(cx - d / 2 - 0.09, 0.6 * h, -d / 2 - 0.09, cx + d / 2 + 0.09, 0.6 * h + 0.18, d / 2 + 0.09, ASH.mortar, rnd);
      if (tier >= 2) B.stone(cx, h - 0.52, 0, d + 0.42, 0.22, d + 0.42, ASH.bot, ASH.quoin, rnd);
      /* road-face slits — both approaches, both posts */
      arrowSlit(B, cx, 1.5, d / 2, '+z', 0.9, rnd);
      arrowSlit(B, cx, 1.5, -d / 2, '-z', 0.9, rnd);
    }

    /* THE PASSAGE ARCH — voussoir rings on both faces, the engine's own
     * proportions (springs y 1.2, apex y 2.37), spanning the passage      */
    const archW = 1.9, archR = 2.15;
    for (const fz of [1, -1]) {
      const zc = fz * 0.5;
      for (let e = 0; e < 7; e++) {
        const th = Math.PI * (e + 0.5) / 7;
        const vx = Math.cos(th) * (archW / 2 + 0.26);
        const vy = (archR - archW / 2) + Math.sin(th) * (archW / 2 + 0.22);
        const w = Math.PI * (archW / 2 + 0.26) / 7 + 0.12;
        const hh = Math.PI * (archW / 2 + 0.3) / 7 * 1.45;
        B.stoneRot(vx, vy, zc, w, hh, 0.2, th + Math.PI / 2, ASH.bot, ASH.top, rnd);
      }
      /* impost band the arch springs from, and a dark reveal behind the ring */
      B.box(-pIn - 0.2, 1.06, zc - 0.11, pIn + 0.2, 1.2, zc + 0.11, ASH.mortar, rnd);
      B.box(-pIn, 1.2, fz * 0.4, pIn, 2.3, fz * 0.42, ASH.dark, rnd);
    }

    /* LINTEL across the head of the opening */
    B.box(-pIn - 0.1, 2.32, -0.42, pIn + 0.1, 2.52, 0.42, ASH.mortar, rnd);
    B.stone(0, 2.42, 0, 2 * pIn + 0.08, 0.2, 0.82, ASH.bot, ASH.cap, rnd);

    /* HEAD WALL above the lintel — the raised grate rides behind it, so
     * no wooden slab floats above the gate */
    coursedWall(B, { x0: -(px + d / 2), x1: px + d / 2, cz: 0, y0: 2.52, y1: h + 0.18, courseH: 0.34, thick: 0.6, along: 'x', rnd });

    /* crenellated parapet across the head */
    B.box(-(px + d / 2 + 0.06), h + 0.18, -0.52, px + d / 2 + 0.06, h + 0.44, 0.52, ASH.mortar, rnd);
    for (const fz of [-1, 1]) for (let m = -2; m <= 2; m++) {
      const c = rnd() < 0.6 ? ASH.top : ASH.mid;
      B.stone(m * 0.62, h + 0.6, fz * 0.45, 0.38, 0.3, 0.28, ASH.bot, c, rnd);
    }

    /* winch beam over the opening — the windlass that hauls the grate */
    for (const fz of [1, -1]) {
      B.box(-0.72, h - 0.1, fz * 0.55 - 0.08, 0.72, h + 0.02, fz * 0.55 + 0.08, ASH.wood, rnd);
      B.box(-0.05, 2.56, fz * 0.5 - 0.035, 0.05, h - 0.14, fz * 0.5 + 0.035, ASH.iron, rnd);
      B.box(0.05, 2.56, fz * 0.5 - 0.035, 0.15, h - 0.14, fz * 0.5 + 0.035, ASH.iron, rnd);
    }

    g = B.build(state.three);
    /* orient to the wall line exactly as the engine orients the portcullis */
    const o = ((conn.n || conn.s) && !(conn.e || conn.w) ? 1 : (conn.e || conn.w) && !(conn.n || conn.s) ? 0 : (b.rot || 0) % 4 / 2) * Math.PI / 2;
    if (o) g.rotateY(o);
    g.dispose = function () {};
    state.geoCache.set(key, g);
    return g;
  }

  /* the live wall-connection pattern of a gate/gatehouse */
  function gateConnOf(b) {
    const sim = state.sim;
    const out = { n: false, e: false, s: false, w: false };
    try {
      const t = sim.wallNeighbors(b);
      out.n = null !== t.n; out.e = null !== t.e; out.s = null !== t.s; out.w = null !== t.w;
    } catch (err) {}
    return out;
  }

  /* the gatehead's orientation — the exact yaw the rebuilt bodies and the
   * engine's own portcullis use (walls first, the placing hand's turning
   * for a lone gate). Shared by the base below so stone and gatehead can
   * never disagree. */
  function gateOrientOf(conn, rot) {
    return ((conn.n || conn.s) && !(conn.e || conn.w) ? 1
      : (conn.e || conn.w) && !(conn.n || conn.s) ? 0
      : (rot || 0) % 4 / 2) * Math.PI / 2;
  }

  /* ---- the masons' foundation pad (the engine's own oM recipe) ------------ *
   * A perimeter course of fitted stones straddling the footprint edge and,
   * wherever the ground falls away, a squared grid of foundation slabs
   * stepping slightly outward as it runs down to the living earth —
   * stone for stone the base the game lays under its houses and gates,
   * but laid in WHICHEVER frame the caller chooses and sampled against
   * the ground where the stone will truly land.                           */
  function foundationPad(B, cx, cz, w, d, ground, rnd, courseH) {
    const l = w / 2, h = d / 2;
    const edge = (len, ex, ez, alongX, off) => {
      let u = -len / 2 + off, guard = 0;
      while (u < len / 2 - 0.2 && guard++ < 40) {
        let lenS = 0.6 + rnd() * 0.45;
        if (u + lenS > len / 2) lenS = len / 2 - u;
        if (lenS < 0.26) { u += 0.18; continue; }
        const sh = courseH * (0.92 + rnd() * 0.14);
        const yc = -(0.42 * courseH);
        const along = u + lenS / 2;
        if (alongX) B.stone(cx + along, yc, cz + ez, 0.95 * lenS, sh, 0.5, ASH.bot, ASH.top, rnd, 0.028, 0.026);
        else B.stone(cx + ex, yc, cz + along, 0.5, sh, 0.95 * lenS, ASH.bot, ASH.top, rnd, 0.028, 0.026);
        u += lenS + 0.05 + rnd() * 0.09;
      }
    };
    edge(w - 0.3, 0, h, true, 0.0);
    edge(w - 0.3, 0, -h, true, 0.3);
    edge(d - 0.3, l, 0, false, 0.15);
    edge(d - 0.3, -l, 0, false, 0.42);
    /* floor + under-fill — the whole-foot grid of slab courses */
    const sample = (x, z) => ground(cx + x, cz + z);
    let g = Infinity;
    for (let m = 0; m < 7; m++)
      for (let x = 0; x < 7; x++) g = Math.min(g, sample(-l + w * m / 6, -h + d * x / 6));
    const bC = Math.max(2, Math.min(5, Math.round(w / 1.35)));
    const yC = Math.max(2, Math.min(5, Math.round(d / 1.35)));
    const v = Math.min(-0.55, g - 0.5);
    const nC = Math.max(1, Math.min(16, Math.round((0.01 - v) / 0.55)));
    for (let m = 0; m < nC; m++) {
      const grow = Math.min(0.05, 0.4 / nC) * m;
      const w2 = w + 0.32 + 2 * grow, d2 = d + 0.32 + 2 * grow;
      const T = -w2 / 2, K = -d2 / 2, M = w2 / bC, D = d2 / yC;
      const S = 0.01 - m * (0.01 - v) / nC;
      const E = 0.01 - (m + 1) * (0.01 - v) / nC;
      const A = (S - E) * (0.96 + rnd() * 0.07);
      for (let R = 0; R < bC; R++) {
        for (let I = 0; I < yC; I++) {
          const N = T + (R + 0.5) * M, P = K + (I + 0.5) * D;
          let exposed = false;
          for (const [qx, qz] of [[N - 0.5 * M, P - 0.5 * D], [N + 0.5 * M, P - 0.5 * D],
            [N - 0.5 * M, P + 0.5 * D], [N + 0.5 * M, P + 0.5 * D], [N, P]]) {
            if (sample(qx, qz) < S + 0.04) { exposed = true; break; }
          }
          if (!exposed) continue;
          B.stone(cx + N, S - A / 2 + 0.01, cz + P,
            M * (0.97 + rnd() * 0.03), A, D * (0.97 + rnd() * 0.03),
            ASH.bot, m % 2 === 0 ? ASH.top : ASH.mid, rnd, 0.03, 0.024);
        }
      }
    }
  }

  /* ---- the masons' dirt patch (the engine's own ow recipe) ---------------- *
   * A terrain-following skin of quads lifted just off the ground, slope
   * shaded at its edges, coloured by the caller's curve. This is the worn
   * path under a gate's passage, the apron about a tower's foot, the
   * trampled ground before its ladder.                                   */
  function dirtPatch(B, x0, x1, z0, z1, lift, segs, ground, rnd, colorAt) {
    const rows = Math.max(1, Math.round((z1 - z0) / (x1 - x0) * segs));
    const at = (x, z) => {
      const sx = ground(x + 0.5, z) - ground(x - 0.5, z);
      const sz = ground(x, z + 0.5) - ground(x, z - 0.5);
      return ground(x, z) + lift + Math.min(0.09, 0.09 * Math.hypot(sx, sz));
    };
    const grid = [];
    for (let ri = 0; ri <= rows; ri++) {
      const row = [];
      for (let ci = 0; ci <= segs; ci++) {
        const x = x0 + (x1 - x0) * (ci / segs), z = z0 + (z1 - z0) * (ri / rows);
        row.push([x, at(x, z), z]);
      }
      grid.push(row);
    }
    for (let ri = 0; ri < rows; ri++) {
      for (let ci = 0; ci < segs; ci++) {
        const a = grid[ri][ci], b = grid[ri][ci + 1], c = grid[ri + 1][ci + 1], d = grid[ri + 1][ci];
        const cc = colorAt((a[0] + b[0]) / 2, (a[2] + d[2]) / 2, rnd);
        /* up-facing quad, wound as the builder's own +y faces are */
        B.quad(d[0], d[1], d[2], c[0], c[1], c[2], b[0], b[1], b[2], a[0], a[1], a[2], 0, 1, 0, cc[0], cc[1], cc[2]);
      }
    }
  }

  /* the engine's two dirt curves: the plain edge-darkened path (thresholds)
   * and the feathered apron that fades out from a core rect */
  function pathColorAt(halfX, halfZ, tintLight, tintDark) {
    const s = rgb(tintLight), d2 = rgb(tintDark);
    return (x, z, rnd) => {
      const p = Math.min(1, Math.abs(x) / halfX), f = Math.min(1, Math.abs(z) / halfZ);
      const e = Math.max(p, f);
      const t = Math.min(1, 1.4 * e);
      const j = (rnd() - 0.5) * 0.08;
      return [clamp01(s[0] + (d2[0] - s[0]) * t + j), clamp01(s[1] + (d2[1] - s[1]) * t + j), clamp01(s[2] + (d2[2] - s[2]) * t + j)];
    };
  }
  function apronColorAt(coreX, coreZ, feather, tint, cz = 0) {
    const s = rgb(tint), d2 = rgb(tint, 0.85);
    return (x, z, rnd) => {
      const l = Math.max(Math.max(0, Math.abs(x) - coreX), Math.max(0, Math.abs(z - cz) - coreZ)) / Math.max(0.4, feather);
      const t = Math.min(1, Math.max(0.7 * Math.min(1, l), 0.3 * Math.min(1, l)));
      const k = 0.94 + 0.12 * rnd();
      return [clamp01((s[0] + (d2[0] - s[0]) * t) * k), clamp01((s[1] + (d2[1] - s[1]) * t) * k), clamp01((s[2] + (d2[2] - s[2]) * t) * k)];
    };
  }

  /* ====================================================================== *
   * THE GATES' TURNED BASE (v2.5.1) — foundations + threshold, laid in the
   * gatehead's own passage-along-Z frame and yawed with it, so the stone
   * under the posts turns with the gate (the engine's dormant recipe laid
   * it axis-aligned, whatever the gatehead's turning). `ground` samples
   * the terrain in the SAME turned frame — the stone reads the hill where
   * it truly lands.
   * ====================================================================== */
  function buildGateBaseGeometry(kind, tier, conn, rot, ground, seed) {
    const B = builder();
    const rnd = mulberry32((seed >>> 0) || 71);
    const g0 = ground || (() => 0);
    if (kind === 'gatehouse') {
      for (const side of [-1, 1]) foundationPad(B, 1.28 * side, 0, 1.5, 2.1, g0, rnd, 0.28);
      dirtPatch(B, -0.8, 0.8, -2.05, 2.05, 0.045, 6, g0, rnd, pathColorAt(0.8, 2.05, 0x9c7b52, 8545087));
    } else {
      const side = 1.15 + 0.1 * Math.min(2, Math.max(0, tier || 0));
      for (const s of [-1, 1]) foundationPad(B, 1.52 * s, 0, side, side, g0, rnd, 0.28);
      dirtPatch(B, -0.75, 0.75, -2.05, 2.05, 0.045, 6, g0, rnd, pathColorAt(0.75, 2.05, 0x9c7b52, 8545087));
    }
    const g = B.build(state.three);
    const o = gateOrientOf(conn, rot);
    if (o) g.rotateY(o);
    return g;
  }

  /* the placed work's own base — terrain sampled through the gatehead's
   * true turning, seeded by the work itself so the stone a save restores
   * is the stone that was laid */
  function buildGateBase(b, kind) {
    const hAt = state.engine && typeof state.engine.heightAt === 'function' ? state.engine.heightAt : null;
    if (!hAt) return null;
    const conn = gateConnOf(b);
    const tier = Math.min(2, Math.max(0, b.tier || 0));
    const o = gateOrientOf(conn, b.rot);
    const co = Math.cos(o), so = Math.sin(o);
    const ground = (a, c) => hAt(b.x + a * co + c * so, b.z - a * so + c * co) - b.y;
    return buildGateBaseGeometry(kind, tier, conn, b.rot, ground,
      hashId(`gatebase:${b.id}:${tier}`));
  }

  /* ====================================================================== *
   * THE WATCH TOWER REBUILT (v2.5.1) — the ladder stands true
   * ====================================================================== *
   * The engine's tower wore its ladder EMBEDDED: tilted 20 degrees and
   * set half a pace into the shaft, its foot floating two and a half
   * paces above the ground, its top a full pace above the crown — and its
   * three arrow slits were buried at the shaft's centre, watching nothing
   * from inside the stone. The whole body is rebuilt here to the engine's
   * own recipe (coursed shaft with quoined ends, the ten-stone corbel
   * ring, the square parapet, the crown plate and merlons, the brazier
   * with its glowing embers) with the slits surfaced onto the faces they
   * were meant to watch from, and the ladder set OUTSIDE the tower:
   * leaning against the parapet's outer face on the east end, foot
   * planted on the ground beside the trampled earth, rungs rising the
   * full height, top hooked just over the parapet walk.                */
  function buildWatchtowerBody(rot = 0) {
    const r8 = ((rot % 8) + 8) % 8;
    const key = `watchtower:body:${r8}`;
    let g = state.geoCache.get(key);
    if (g) return g;
    const B = builder();
    const rnd = mulberry32(20260311);

    /* shaft — coursed ashlar slab, quoined ends (the engine's own og recipe) */
    coursedWall(B, { x0: -1.05, x1: 1.05, cz: 0, y0: 0.02, y1: 4.42, courseH: 0.38, thick: 1.932, along: 'x', rnd });

    /* corbel ring — ten stones set radially under the parapet's oversail */
    for (let e = 0; e < 10; e++) {
      const t = e / 10 * Math.PI * 2;
      B.stoneYaw(Math.cos(t) * 1.13, 4.42, Math.sin(t) * 1.13, 0.34, 0.22, 0.3, -t,
        ASH.bot, rnd() < 0.6 ? ASH.top : ASH.mid, rnd);
    }

    /* parapet — the square coursed slab above the corbels */
    coursedWall(B, { x0: -1.26, x1: 1.26, cz: 0, y0: 4.54, y1: 5.16, courseH: 0.31, thick: 2.52, along: 'x', rnd });

    /* crown — the engine's ox recipe: cap plate + three merlons */
    B.stone(0, 5.235, 0, 2.52, 0.15, 0.37, ASH.bot, ASH.cap, rnd);
    for (const nx of [-0.84, 0, 0.84]) {
      const h = 0.34 * (0.88 + rnd() * 0.26);
      B.stone(nx, 5.31 + h / 2, 0, 0.5, h, 0.34, ASH.bot, rnd() < 0.6 ? ASH.top : ASH.mid, rnd);
    }

    /* arrow slits — the engine named three (n, e, w) but set them at the
     * shaft's centre, buried in the masonry; they watch from the faces now */
    arrowSlit(B, 0, 1.98, -0.966, '-z', 1.2, rnd);
    arrowSlit(B, 1.05, 1.98, 0, '+x', 1.2, rnd);
    arrowSlit(B, -1.05, 1.98, 0, '-x', 1.2, rnd);

    /* brazier — iron legs, flared bowl, glowing embers (engine hY recipe) */
    const IRON = rgb(0x3a3a42), IRONL = rgb(0x4a4a52);
    for (let e = 0; e < 3; e++) {
      const i = e / 3 * Math.PI * 2 + 0.4;
      B.log({ axis: 'y', at: [Math.cos(i) * 0.19, Math.sin(i) * 0.19], along: [4.62, 5.42],
        r: 0.05, sides: 4, rot: i, color: IRON, capTop: true, capColor: IRONL, jitter: rnd, rj: 0.02 });
    }
    B.log({ axis: 'y', at: [0, 0], along: [5.36, 5.7], r: 0.42, r1: 0.26, sides: 8, rot: 0.2,
      color: IRON, capTop: true, capColor: IRONL, jitter: rnd, rj: 0.02 });
    for (let e = 0; e < 6; e++) {
      const a = rnd() * Math.PI * 2, r = rnd() * 0.24;
      B.rock({ cx: Math.cos(a) * r, cz: Math.sin(a) * r, cy: 5.64 + rnd() * 0.05, r: 0.09,
        seed: 400 + e, color: rgb(0xd4551e), jitterAmt: 0.25 });
    }

    /* THE LADDER — outside the tower, against the parapet's east face:
     * foot on the ground beside the trampled earth (z +0.5, clear of the
     * +x slit at z 0), top hooked over the parapet walk (the walk's top is
     * y 5.16; the hook rises to 5.6, level with the merlon crowns, so the
     * reach reads from every angle). The lean clears the corbel ring
     * (radius 1.28) and rests the whole run against the parapet's outer
     * face (x 1.26).                                                     */
    const cPost = rgb(9071173), cPostT = rgb(0xb8905c), cRung = rgb(7295539);
    const zc = 0.5;
    const footX = 1.9, topX = 1.31, yFoot = 0.04, yTop = 5.6;
    const L = Math.hypot(topX - footX, yTop - yFoot);
    const roll = Math.atan2(footX - topX, yTop - yFoot);
    /* [claude] the rails run on down the same slant, deep into the soil: one cached shape serves
     * every tower, on every slope, so the ladder always meets the ground wherever it lies */
    const deep = -2.6, k = (yFoot - deep) / (yTop - yFoot);
    const rFootX = footX - (topX - footX) * k, rL = L * (1 + k);
    for (const dz of [-0.28, 0.28]) {
      B.stoneRot((rFootX + topX) / 2, (deep + yTop) / 2, zc + dz, 0.09, rL, 0.09,
        roll, cPost, cPostT, rnd, 0.012, 0.015);
    }
    const nR = Math.floor(L / 0.34);
    for (let e = 1; e < nR; e++) {
      const f = e / nR;
      const px = footX + (topX - footX) * f, py = yFoot + (yTop - yFoot) * f;
      B.stone(px, py, zc, 0.11, 0.06, 0.58, cRung, cRung, rnd, 0.012, 0.015);
    }

    g = B.build(state.three);
    const phi = r8 * Math.PI / 4;
    if (phi) g.rotateY(phi);
    g.dispose = function () {};
    state.geoCache.set(key, g);
    return g;
  }

  /* the watch tower's base — foundation pad, grey-brown apron and the
   * trampled ground before the ladder, all laid through the tower's own
   * turning (the engine never turned the work itself, only its ghost) */
  function buildWatchtowerBaseGeometry(ground, seed, rot = 0) {
    const B = builder();
    const rnd = mulberry32((seed >>> 0) || 77);
    const g0 = ground || (() => 0);
    foundationPad(B, 0, 0, 2.6, 2.6, g0, rnd, 0.3);
    dirtPatch(B, -1.75, 1.75, -1.75, 1.75, 0.08, 8, g0, rnd, apronColorAt(1.2, 1.2, 0.55, 8681578));
    dirtPatch(B, -1.2, 1.2, 0.2, 3.2, 0.07, 7, g0, rnd, apronColorAt(0.8, 1.1, 0.4, 9402970, 1.7));
    const g = B.build(state.three);
    const phi = (((rot % 8) + 8) % 8) * Math.PI / 4;
    if (phi) g.rotateY(phi);
    return g;
  }

  function buildWatchtowerBase(b) {
    const hAt = state.engine && typeof state.engine.heightAt === 'function' ? state.engine.heightAt : null;
    if (!hAt) return null;
    const phi = ((((b.rot || 0) % 8) + 8) % 8) * Math.PI / 4;
    const co = Math.cos(phi), so = Math.sin(phi);
    const ground = (a, c) => hAt(b.x + a * co + c * so, b.z - a * so + c * co) - b.y;
    return buildWatchtowerBaseGeometry(ground, hashId(`wtbase:${b.id}`), b.rot || 0);
  }

  /* ---- the honest ghost (v2.5.1) ------------------------------------------ *
   * The engine's placing ghost still wore the dormant recipes — the gate
   * whose pads lay sideways while the hand turned it, the watch tower
   * whose ladder floated through its stone. The ghost now shows exactly
   * what the masons will raise: the turned pads and threshold under the
   * gatehead, the standing ladder on the tower — flat-ground pads for the
   * gates (as the engine itself ghosts them) and true terrain-following
   * stone for the tower.                                                */
  function ghostGateGeometry(kind, I) {
    let conn = null;
    try { conn = I.liveWallConn(); } catch (err) {}
    if (!conn) conn = { n: false, e: false, s: false, w: false, rot: I.rot || 0 };
    const fake = { rot: conn.rot != null ? conn.rot : (I.rot || 0), tier: 0 };
    const body = kind === 'gate' ? buildGateBody(fake, conn) : buildGatehouseBody(fake, conn);
    const base = buildGateBaseGeometry(kind, 0, conn, fake.rot, null, 9001 + (kind === 'gate' ? 1 : 2));
    return surgery(body, [], [base]);
  }

  function ghostWatchtowerGeometry(I) {
    let ground = null;
    try { ground = I.ghostGroundSampler('watchtower'); } catch (err) {}
    const base = buildWatchtowerBaseGeometry(ground || (() => 0), 4400, 0);
    return surgery(buildWatchtowerBody(0), [], [base]);
  }

  /* ====================================================================== *
   * CHURCH — mended (v2.3). The engine's nave walls, buttresses, clerestory,
   * tower, belfry, rose window and door all stay; we remove the one broken
   * part (the width/depth-swapped "east gable" slab that floated at the
   * roofline, hanging past the nave's far end), close the far end with a
   * quoined wall and stepped gable, close the tower flanks at the door end
   * with masonry (the nave walls stop short of the porch tower, leaving both
   * front corners open), and replace the whole roof bucket — the engine's
   * ridge ran ACROSS the nave — with a basilica roof whose ridge runs along
   * it, meeting the tower face, plus the engine's own spire and cross
   * rebuilt in place.
   * ====================================================================== */
  function churchBodyFix(geo) {
    const B = builder();
    const rnd = mulberry32(7717);
    /* far end wall — spans the nave between the side walls (x axis!),
     * bonding over their ends, with a lancet slit each side */
    coursedWall(B, { x0: -3.21, x1: 3.21, cz: -3.43, y0: 0.02, y1: 3.62, courseH: 0.4, thick: 0.58, along: 'x', rnd });
    arrowSlit(B, -1.15, 1.8, -3.72, '-z', 1.05, rnd);
    arrowSlit(B, 1.15, 1.8, -3.72, '-z', 1.05, rnd);
    /* stepped gable above the far end, tucking under the new roof's slope */
    gableCourses(B, { cz: -3.43, thick: 0.58, eaveY: 3.66, ridgeH: 1.8, roofHalf: 3.7,
      rows: [[3.55, 4.08], [4.08, 4.58], [4.58, 5.06], [5.06, 5.44]], rnd });
    /* tower flank walls — the nave walls stop at z = 1.9 and the porch tower
     * rises at x ±1.05; these close both front corners from tower to wall */
    for (const s of [-1, 1]) {
      const x0 = s > 0 ? 1.08 : -3.22, x1 = s > 0 ? 3.22 : -1.08;
      coursedWall(B, { x0, x1, cz: 2.15, y0: 0.02, y1: 3.62, courseH: 0.4, thick: 0.54, along: 'x', rnd });
      gableCourses(B, { cz: 2.15, thick: 0.54, eaveY: 3.66, ridgeH: 1.8, roofHalf: 3.7, x0, x1,
        rows: [[3.55, 4.08], [4.08, 4.58], [4.58, 5.06], [5.06, 5.44]], rnd });
    }
    /* drop the broken floating slab — its AABB is distinctive: nothing else
     * of the church body lives at x ~0, y 3.5..5.9, z -6.5..-0.1 */
    return surgery(geo, [[-0.42, 0.42, 3.45, 5.95, -6.5, -0.05]], [B.build(state.three)]);
  }

  function buildChurchRoof() {
    const key = 'church:roof';
    let g = state.geoCache.get(key);
    if (g) return g;
    const B = builder();
    const rnd = mulberry32(31337);
    /* basilica nave roof — ridge ALONG the nave (z), eaves over the walls,
     * running from beyond the far gable into the tower face. The ridge tops
     * out at 3.66 + 1.8 = 5.46, level with the tower's flat top, so the
     * ridge caps never float above the masonry. */
    gableRoof(B, { cx: 0, cz: -0.89, width: 7.4, length: 6.62, eaveY: 3.66, ridgeH: 1.8, rnd });
    /* tower spire (the engine's own: a 4-sided cone, rotated a quarter turn
     * so its faces square with the tower) and the cross above it */
    B.log({ axis: 'y', at: [0, 2.75], along: [5.38, 6.75], r: 0.84, r1: 0.45, sides: 4, rot: Math.PI / 4, color: ASH.spire, jitter: rnd, rj: 0.02 });
    B.log({ axis: 'y', at: [0, 2.75], along: [6.75, 8.05], r: 0.45, r1: 0.03, sides: 4, rot: Math.PI / 4, color: ASH.spireL, jitter: rnd, rj: 0.02 });
    B.box(-0.04, 8.05, 2.71, 0.04, 8.62, 2.79, ASH.bronze, rnd);
    B.box(-0.15, 8.3, 2.71, 0.15, 8.38, 2.79, ASH.bronzeL, rnd);
    g = B.build(state.three);
    g.dispose = function () {};
    state.geoCache.set(key, g);
    return g;
  }

  /* ====================================================================== *
   * CHAPEL — mended (v2.3). Engine walls, buttresses, arch, door, windows,
   * gravestones and lantern stay; the two mis-cut "gable" slabs that lay
   * along the SIDE wall tops (width and depth swapped, like the church's)
   * are removed, both ends closed with quoined masonry (the door end framed
   * around its arch), stepped gables rise to the ridge, a coping course
   * re-seals the side wall tops the surgery trims, and the roof is rebuilt
   * ridge-along-the-nave with the engine's own dovecote and bell re-hung
   * upon it — its posts now planted on the slope, where they always
   * belonged.
   * ====================================================================== */
  function chapelBodyFix(geo) {
    const B = builder();
    const rnd = mulberry32(991);
    /* far end wall (x axis) + one lancet slit lighting the nave */
    coursedWall(B, { x0: -2.33, x1: 2.33, cz: -2.4, y0: 0.02, y1: 2.62, courseH: 0.34, thick: 0.56, along: 'x', rnd });
    arrowSlit(B, 0, 1.25, -2.68, '-z', 0.95, rnd);
    gableCourses(B, { cz: -2.4, thick: 0.56, eaveY: 2.72, ridgeH: 2.0, roofHalf: 2.81,
      rows: [[2.56, 3.12], [3.12, 3.62], [3.62, 4.12], [4.12, 4.56]], rnd });
    /* door end — flanking walls coplanar with the engine's door arch, a
     * lintel band above it, and a little slit to light the loft */
    for (const s of [-1, 1]) {
      const x0 = s > 0 ? 0.78 : -2.33, x1 = s > 0 ? 2.33 : -0.78;
      coursedWall(B, { x0, x1, cz: 2.44, y0: 0.02, y1: 2.62, courseH: 0.34, thick: 0.44, along: 'x', rnd });
    }
    B.box(-0.78, 1.99, 2.22, 0.78, 2.62, 2.66, ASH.mortar, rnd);
    for (const s of [-1, 1]) B.stone(s * 0.55, 2.3, 2.44, 0.5, 0.6, 0.46, ASH.bot, ASH.top, rnd);
    arrowSlit(B, 0, 2.28, 2.66, '+z', 0.5, rnd);
    gableCourses(B, { cz: 2.44, thick: 0.46, eaveY: 2.72, ridgeH: 2.0, roofHalf: 2.81,
      rows: [[2.56, 3.12], [3.12, 3.62], [3.62, 4.12], [4.12, 4.56]], rnd });
    /* coping course — the surgery trims the side walls' very top sliver
     * where the floating slabs sat; this re-seals the wall tops to the eave */
    B.box(1.75, 2.5, -2.42, 2.31, 2.74, 2.42, ASH.cap, rnd);
    B.box(-2.31, 2.5, -2.42, -1.75, 2.74, 2.42, ASH.cap, rnd);
    /* drop the two mis-cut side slabs — their AABBs graze nothing but the
     * walls' top sliver, which the coping course above replaces */
    return surgery(geo, [
      [1.68, 2.4, 2.55, 4.2, -2.5, 2.5],
      [-2.4, -1.68, 2.55, 4.2, -2.5, 2.5],
    ], [B.build(state.three)]);
  }

  function buildChapelRoof() {
    const key = 'chapel:roof';
    let g = state.geoCache.get(key);
    if (g) return g;
    const B = builder();
    const rnd = mulberry32(4004);
    // nave roof — ridge along the nave
    gableRoof(B, { cx: 0, cz: 0, width: 5.62, length: 5.8, eaveY: 2.72, ridgeH: 2.0, rnd });
    // the dovecote (bellcot) straddling the ridge, the engine's own design:
    // two stone posts, a timber beam, and the bell hanging between them
    B.stone(-0.5, 4.74, 1.9, 0.3, 0.85, 0.3, ASH.bot, ASH.mid, rnd);
    B.stone(0.5, 4.74, 1.9, 0.3, 0.85, 0.3, ASH.bot, ASH.mid, rnd);
    B.box(-0.78, 5.13, 1.79, 0.78, 5.27, 2.01, ASH.wood, rnd);
    B.box(-0.05, 4.55, 1.885, 0.05, 4.85, 1.915, ASH.iron, rnd);   // hanging link
    B.log({ axis: 'y', at: [0, 1.9], along: [4.72, 4.95], r: 0.15, r1: 0.115, sides: 8, rot: 0.2, color: ASH.bronze, jitter: rnd, rj: 0.015, capTop: true, capColor: ASH.bronzeL });
    B.box(-0.015, 4.56, 1.885, 0.015, 4.72, 1.915, ASH.iron, rnd);   // clapper
    g = B.build(state.three);
    g.dispose = function () {};
    state.geoCache.set(key, g);
    return g;
  }

  /* ====================================================================== *
   * THE WALL TOWER — the realm's timber archer tower (v2.4)
   * ====================================================================== *
   * A wooden watch turret that crowns one cell of the wall line, in the
   * same seasoned-oak palette as the palisade and the gates:
   *
   *   - a log-cabin SOLE PLATE of squared sill logs gripping the
   *     battlements it stands on (cut end-grain showing at every tail);
   *   - four round CORNER POSTS with horizontal PLANKING between them,
   *     battens over the joints, a lashed binder rail at the waist and
   *     iron straps cinching the frame;
   *   - a JETTIED WATCH CABIN that oversails the shaft on knee braces —
   *     one open arrow window on every face (dark reveals, a centre
   *     mullion, sill and lintel beams), where the archers stand;
   *   - a stepped-shingle PYRAMID ROOF with an eave beam, finial and the
   *     kingdom's waving banner (the engine's own wind-shader flag).
   *
   * Local frame: y=0 is the BOTTOM of the tower's own 4-unit slot (the
   * top face of the wall block it stands on). Arrows loose from the
   * window band (y+3.0 world).                                      */
  function buildWallTowerGeometry(variant) {
    const key = `walltower:${variant}`;
    let g = state.geoCache.get(key);
    if (g) return g;
    const B = builder();
    const rnd = mulberry32(6060 + variant * 97);

    /* the realm's seasoned oak — the palisade's own bark browns for the
     * round work, lighter sawn tones for the planking and shingles */
    const cBarkD = rgb(0x241708), cBark = rgb(0x332410), cBarkL = rgb(0x3a2915), cBarkT = rgb(0x46351c);
    const cCut = rgb(0x7a5a30), cCutD = rgb(0x5f4629);
    const cPlankD = rgb(0x3a2a18), cPlank = rgb(0x4a3823), cPlankL = rgb(0x5a462e);
    const cShingleD = rgb(0x463824), cShingle = rgb(0x55452f), cShingleL = rgb(0x63513a);
    const cDark = rgb(0x1c1610), cIron = rgb(0x3a3a41);
    const barkTone = () => (rnd() < 0.28 ? cBarkD : rnd() < 0.7 ? cBark : rnd() < 0.92 ? cBarkL : cBarkT);
    const plankTone = () => (rnd() < 0.3 ? cPlankD : rnd() < 0.78 ? cPlank : cPlankL);
    const shingleTone = () => (rnd() < 0.3 ? cShingleD : rnd() < 0.8 ? cShingle : cShingleL);

    /* ---- 1. sole plate — squared sill logs gripping the battlements ---- */
    for (const z of [-1.92, -0.64, 0.64, 1.92]) {
      B.log({ axis: 'x', at: [0.21, z], along: [-2.02, 2.02], r: 0.185, rot: 0.3, sides: 7,
        color: barkTone(), jitter: rnd, rj: 0.05, capTop: true, capBottom: true, capColor: cCutD });
    }
    for (const x of [-1.28, 1.28]) {                    // cross ties, log-cabin notched over
      B.log({ axis: 'z', at: [x, 0.40], along: [-1.92, 1.92], r: 0.16, rot: 0.55, sides: 7,
        color: barkTone(), jitter: rnd, rj: 0.05, capTop: true, capBottom: true, capColor: cCutD });
    }

    /* ---- 2. the shaft — round corner posts, horizontal planking ------- */
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      B.log({ axis: 'y', at: [sx * 1.5, sz * 1.5], along: [0.40, 2.62], r: 0.21, r1: 0.185,
        rot: rnd() * 0.6, sides: 7, color: barkTone(), jitter: rnd, rj: 0.055, capTop: true, capColor: cCut });
    }
    for (const [ax, dir] of [['x', 1], ['x', -1], ['z', 1], ['z', -1]]) {
      /* boards nailed inside the frame — five courses to the waist */
      let yb = 0.44;
      while (yb < 2.36) {
        const h = Math.min(0.46 + rnd() * 0.05, 2.42 - yb);
        if (h < 0.12) break;
        if (ax === 'x') B.box(-1.44, yb, dir > 0 ? 1.36 : -1.50, 1.44, yb + h, dir > 0 ? 1.50 : -1.36, plankTone(), rnd);
        else B.box(dir > 0 ? 1.36 : -1.50, yb, -1.44, dir > 0 ? 1.50 : -1.36, yb + h, 1.44, plankTone(), rnd);
        yb += h - 0.035;                                // shiplap overlap
      }
      /* battens over the board joints */
      for (const u of [-0.55, 0.55]) {
        if (ax === 'x') B.box(u - 0.05, 0.46, dir > 0 ? 1.50 : -1.56, u + 0.05, 2.42, dir > 0 ? 1.56 : -1.50, cCutD, rnd);
        else B.box(dir > 0 ? 1.50 : -1.56, 0.46, u - 0.05, dir > 0 ? 1.56 : -1.50, 2.42, u + 0.05, cCutD, rnd);
      }
      /* lashed binder rail at the waist (the palisade's own recipe) */
      if (ax === 'x') B.log({ axis: 'x', at: [1.44, dir * 1.56], along: [-1.62, 1.62], r: 0.09, rot: 0.4, sides: 6,
        color: rnd() < 0.55 ? cBarkD : cBark, jitter: rnd, rj: 0.05, capTop: true, capBottom: true, capColor: cCutD });
      else B.log({ axis: 'z', at: [dir * 1.56, 1.44], along: [-1.62, 1.62], r: 0.09, rot: 0.4, sides: 6,
        color: rnd() < 0.55 ? cBarkD : cBark, jitter: rnd, rj: 0.05, capTop: true, capBottom: true, capColor: cCutD });
      /* iron straps cinching the frame, two to a face */
      for (const yy of [0.95, 2.12]) {
        if (ax === 'x') B.box(-1.44, yy, dir > 0 ? 1.50 : -1.55, 1.44, yy + 0.07, dir > 0 ? 1.55 : -1.50, cIron, rnd);
        else B.box(dir > 0 ? 1.50 : -1.55, yy, -1.44, dir > 0 ? 1.55 : -1.50, yy + 0.07, 1.44, cIron, rnd);
      }
    }

    /* ---- 3. the jetty — knee braces carrying the watch cabin ---------- */
    for (const [ax, dir] of [['x', 1], ['x', -1], ['z', 1], ['z', -1]]) {
      for (const u of [-1.25, 1.25]) {
        timberDiagonal(B, {
          axis: ax === 'x' ? 'x' : 'z', at: u,   // fixed coordinate = the brace's offset on the face
          u0: dir > 0 ? 1.50 : -1.50, y0: 2.36, u1: dir > 0 ? 1.80 : -1.80, y1: 2.66,
          t: 0.13, color: rnd() < 0.6 ? cCutD : cCut, rnd,
        });
      }
    }

    /* ---- 4. the watch cabin — oversailing, windows on every face ------ */
    B.box(-1.82, 2.50, -1.82, 1.82, 2.66, 1.82, cPlankL, rnd);           // jettied floor
    for (const s of [-1, 1]) {                                            // floor rim beams
      B.log({ axis: 'x', at: [2.70, s * 1.74], along: [-1.82, 1.82], r: 0.10, rot: 0.5, sides: 6,
        color: cBarkD, jitter: rnd, rj: 0.04, capTop: true, capBottom: true, capColor: cCutD });
      B.log({ axis: 'z', at: [s * 1.74, 2.70], along: [-1.82, 1.82], r: 0.10, rot: 0.5, sides: 6,
        color: cBarkD, jitter: rnd, rj: 0.04, capTop: true, capBottom: true, capColor: cCutD });
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {                 // cabin corner posts
      B.log({ axis: 'y', at: [sx * 1.7, sz * 1.7], along: [2.66, 3.42], r: 0.165, r1: 0.15,
        rot: rnd() * 0.6, sides: 7, color: barkTone(), jitter: rnd, rj: 0.05, capTop: true, capColor: cCut });
    }
    for (const [ax, dir] of [['x', 1], ['x', -1], ['z', 1], ['z', -1]]) {
      const put = (u0, y0, t0, u1, y1, t1, c) => {
        if (ax === 'x') B.box(u0, y0, dir > 0 ? t0 : -t1, u1, y1, dir > 0 ? t1 : -t0, c, rnd);
        else B.box(dir > 0 ? t0 : -t1, y0, u0, dir > 0 ? t1 : -t0, y1, u1, c, rnd);
      };
      put(-1.66, 2.66, 1.70, 1.66, 2.82, 1.84, plankTone());              // low clapboard
      put(0.78, 2.82, 1.70, 1.66, 3.30, 1.84, plankTone());               // corner panels
      put(-1.66, 2.82, 1.70, -0.78, 3.30, 1.84, plankTone());
      put(-0.78, 2.82, 1.62, 0.78, 3.30, 1.84, cDark);                    // dark window reveal
      put(-0.05, 2.82, 1.70, 0.05, 3.30, 1.90, cCut);                     // centre mullion
      put(-0.92, 2.74, 1.70, 0.92, 2.88, 1.90, cCutD);                    // sill beam
      put(-0.92, 3.30, 1.70, 0.92, 3.44, 1.90, cCut);                     // lintel beam
    }
    B.box(-1.60, 3.36, -1.60, 1.60, 3.52, 1.60, cDark, rnd);              // attic close under the roof

    /* ---- 5. the roof — stepped wooden shingles to the finial ---------- */
    const eaveY = 3.46, apexY = 4.16, eaveH = 1.98;
    const halfAt = (y) => eaveH * Math.max(0, 1 - (y - eaveY) / (apexY - eaveY));
    for (const s of [-1, 1]) {                                            // eave beams
      B.log({ axis: 'x', at: [3.44, s * 1.86], along: [-1.95, 1.95], r: 0.085, rot: 0.5, sides: 6,
        color: cCutD, jitter: rnd, rj: 0.03, capTop: true, capBottom: true, capColor: cCutD });
      B.log({ axis: 'z', at: [s * 1.86, 3.44], along: [-1.95, 1.95], r: 0.085, rot: 0.5, sides: 6,
        color: cCutD, jitter: rnd, rj: 0.03, capTop: true, capBottom: true, capColor: cCutD });
    }
    for (let j = 0; j < 4; j++) {
      const y0 = eaveY + j * 0.175, y1 = y0 + 0.175;
      const outer = halfAt(y0), inner = Math.max(halfAt(y1), 0.22);
      for (const [ax, dir] of [['x', 1], ['x', -1], ['z', 1], ['z', -1]]) {
        for (let s = 0; s < 3; s++) {                                     // three shingles a row
          const u0 = -outer + (outer * 2) * s / 3, u1 = -outer + (outer * 2) * (s + 1) / 3;
          const c = shingleTone();
          if (ax === 'x') B.box(u0 + 0.02, y0 - 0.02, dir > 0 ? inner - 0.02 : -outer - 0.02, u1 - 0.02, y1 + 0.025, dir > 0 ? outer + 0.02 : -inner + 0.02, c, rnd);
          else B.box(dir > 0 ? inner - 0.02 : -outer - 0.02, y0 - 0.02, u0 + 0.02, dir > 0 ? outer + 0.02 : -inner + 0.02, y1 + 0.025, u1 - 0.02, c, rnd);
        }
      }
    }
    B.box(-0.26, 3.99, -0.26, 0.26, 4.19, 0.26, cCutD, rnd);              // apex cap
    B.log({ axis: 'y', at: [0, 0], along: [4.14, 4.46], r: 0.055, sides: 6, rot: 0.3, color: cCutD, jitter: rnd, rj: 0.02, capTop: true, capColor: cCut });  // finial
    B.rock({ cx: 0, cy: 4.52, cz: 0, r: 0.085, seed: 909 + variant, detail: false, color: cCut, jitterAmt: 0.18 });

    g = B.build(state.three);
    g.dispose = function () {};
    state.geoCache.set(key, g);
    return g;
  }

  /* ---- a diagonal timber (knee braces) ------------------------------------ *
   * A squared brace running in a vertical plane from (u0,y0) to (u1,y1):
   * axis 'x' means the plane is (z,y) at fixed x = at; axis 'z' means the
   * plane is (x,y) at fixed z = at. Faces are wound so their normals follow
   * their winding (the normal is derived from the same edge cross the
   * triangles use), so every side is front-facing whichever way it leans. */
  function timberDiagonal(B, o) {
    const t = o.t || 0.13, rnd = o.rnd;
    const du = o.u1 - o.u0, dv = o.y1 - o.y0;
    const L = Math.hypot(du, dv) || 1;
    const cu = du / L, cv = dv / L;              // along-timber unit, in (u, y)
    const pu = -cv, pv = cu;                     // in-plane unit normal
    const h = t / 2;
    const sA = o.at - h, sB = o.at + h;          // extrusion along the fixed axis
    const W = (u, y, s) => (o.axis === 'x' ? [s, y, u] : [u, y, s]);
    const Am = [o.u0 - pu * h, o.y0 - pv * h], Ap = [o.u0 + pu * h, o.y0 + pv * h];
    const Bm = [o.u1 - pu * h, o.y1 - pv * h], Bp = [o.u1 + pu * h, o.y1 + pv * h];
    const jc = rnd ? (rnd() - 0.5) * 0.06 : 0;
    const col = [clamp01(o.color[0] + jc), clamp01(o.color[1] + jc), clamp01(o.color[2] + jc)];
    const q = (a, b, c, d) => {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const wx = d[0] - a[0], wy = d[1] - a[1], wz = d[2] - a[2];
      let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      const l = Math.hypot(nx, ny, nz) || 1;
      B.quad(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2],
        nx / l, ny / l, nz / l, col[0], col[1], col[2]);
    };
    q(W(Ap[0], Ap[1], sA), W(Bp[0], Bp[1], sA), W(Bp[0], Bp[1], sB), W(Ap[0], Ap[1], sB));   // +p side
    q(W(Bm[0], Bm[1], sA), W(Am[0], Am[1], sA), W(Am[0], Am[1], sB), W(Bm[0], Bm[1], sB));   // -p side
    q(W(Am[0], Am[1], sA), W(Ap[0], Ap[1], sA), W(Ap[0], Ap[1], sB), W(Am[0], Am[1], sB));   // low end
    q(W(Bp[0], Bp[1], sA), W(Bm[0], Bm[1], sA), W(Bm[0], Bm[1], sB), W(Bp[0], Bp[1], sB));   // high end
  }

  /* a wall-tower render entry built from scratch — the engine's building
   * switch knows nothing of the type, so we mirror its own createEntry
   * structure (group placement, shared material, grow-in construction,
   * baking) and hang our turret geometry in the body slot. v2.4: the
   * kingdom's banner flies from the finial — the engine's own wind-shader
   * flag machinery (shared material + cache), so it waves in step with
   * every other banner in the realm. */
  function buildWallTowerEntry(render, b) {
    const T = state.three;
    const group = new T.Group();
    group.name = b.id;
    group.position.set(b.x, b.y, b.z);
    const base = new T.Mesh(blankGeometry(), render.sharedMat);
    base.castShadow = true; base.receiveShadow = true;
    const body = new T.Mesh(buildWallTowerGeometry(hashId(b.id) % 4), render.sharedMat);
    body.castShadow = true; body.receiveShadow = true;
    const roof = new T.Mesh(blankGeometry(), render.sharedMat);
    group.add(base, body, roof);
    const flag = makeTowerBanner(render, b);
    if (flag) {
      flag.position.set(0.02, 4.44, 0);
      group.add(flag);
    }
    render.group.add(group);
    const entry = {
      building: b, group, base, body, roof,
      scaffold: null, matWood: null, matStone: null,
      wheat: null, wheatVerts: 0, flags: flag ? [flag] : [], portcullis: null,
      lastState: b.state, lastType: b.type, lastTier: b.tier ?? 0,
      connKey: '', shell: null, lastProgress: b.progress ?? 0,
      popT: 0, baked: null, lastGrowth: -1,
      flag, __tcFlagPending: b.state === 'construction',
    };
    if (b.state === 'construction') {
      body.scale.y = 0.14; roof.visible = false;
      if (flag) flag.visible = false;                 // the banner rises with the completed tower
    }
    return entry;
  }

  /* ---- the kingdom's banner for a wall tower ------------------------------ *
   * A small pennant hung from the finial, waving on the engine's own wind
   * shader. The material is the realm's shared flag cache (created exactly
   * as the engine creates it — same colour per kingdom, same uWind uniform,
   * registered in the renderer's flagMats so its update loop drives it);
   * the geometry is our own segmented plane, anchored at x=0 so the shader's
   * x-growing wave bends it out from the pole.                              */
  const KINGDOM_BANNER = [0xd24b3e, 0xe8b74d];       // Ravenshold crimson, Gildenhall gold
  function makeTowerBanner(render, b) {
    const T = state.three;
    try {
      const k = (b.kingdomId ?? 0) | 0;
      let mat = null;
      try { mat = render.flagMatCache && render.flagMatCache.get(k); } catch (err) {}
      if (!mat) {
        mat = new T.Material({
          color: KINGDOM_BANNER[k] ?? KINGDOM_BANNER[0],
          side: 2, roughness: 0.9, metalness: 0,
        });
        mat.onBeforeCompile = (sh) => {
          sh.uniforms.uWind = { value: 0 };
          mat.userData.wind = sh.uniforms.uWind;
          sh.vertexShader = sh.vertexShader
            .replace('#include <common>', '#include <common>\nuniform float uWind;')
            .replace('#include <begin_vertex>', `#include <begin_vertex>
        float fx = position.x;
        float phase = uWind * 2.6 + fx * 1.7;
        transformed.z += sin(phase) * 0.16 * fx;
        transformed.y += cos(phase * 0.7) * 0.05 * fx;
        transformed.x += sin(phase * 0.5) * 0.03 * fx;
        `);
        };
        mat.__tcShared = true;                         // survives entry disposal (the renderer owns it)
        try {
          if (render.flagMatCache) render.flagMatCache.set(k, mat);
          if (render.flagMats) render.flagMats.push(mat);
        } catch (err) {}
      }
      /* segmented plane 0.8 x 0.95, hanging from the top-left anchor */
      const fw = 0.8, fh = 0.95, cols = 5, rows = 3;
      const B = builder();
      const col = [1, 1, 1];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x0 = fw * c / cols, x1 = fw * (c + 1) / cols;
          const y0 = -fh * r / rows, y1 = -fh * (r + 1) / rows;
          B.quad(x0, y0, 0, x1, y0, 0, x1, y1, 0, x0, y1, 0, 0, 0, 1, col[0], col[1], col[2]);
        }
      }
      const mesh = new T.Mesh(B.build(state.three), mat);
      mesh.castShadow = true;
      return mesh;
    } catch (err) {
      return null;                                     // a tower without a banner still stands
    }
  }

  /* ---- house leveling stones — the wall's plinth -------------------------- *
   * v2.1: this is now the SAME foundation the game's houses grow, reproduced
   * stone for stone from the game's own recipe (its foundation builder):
   *
   *   - a perimeter course of fitted stones just under the wall face —
   *     blocks 0.6–1.05 long at the house course height (0.34), 0.5 deep,
   *     straddling the footprint edge exactly like a house plinth ring;
   *   - wherever the terrain falls away below the block, courses of 2x2
   *     foundation slabs stack down to the ground — ~0.58-high courses that
   *     step slightly outward as they descend (the house pyramid), reaching
   *     half a unit INTO the ground so the lowest course is always anchored;
   *   - every stone shades from the dark damp base tone up to the light
   *     weathered top with per-vertex lightness speckle — the houses' own
   *     gradient — so walls and houses now sit on identical masonry.
   *
   * Depth is UNLIMITED (house rules): a wall extended down a hillside runs
   * its plinth as deep as the drop demands. Only the bottom cube of a
   * column wears the plinth. Geometry lives in cube-local coordinates
   * (y = 0 is the cube's bottom).                                       */
  function buildSkirtGeometry(x, y, z, seed, bottom) {
    const hAt = state.engine && typeof state.engine.heightAt === 'function' ? state.engine.heightAt : null;
    if (!hAt || !bottom) return null;
    const B = builder();
    const rnd = mulberry32((seed >>> 0) || 7);
    const ground = (lx, lz) => hAt(x + lx, z + lz) - y;

    /* the houses' own stone palette: dark damp base -> light weathered top */
    const C_BOT = rgb(0x6d6e75), C_TOP = rgb(0xaaaab1);
    const COURSE_H = 0.34;     // the standard house plinth course height
    const EDGE = 2 * E - 0.3;  // ring length: footprint edge minus a margin
    const EARTH_DIG = 0.5;     // how far the deepest course buries into the ground

    /* terrain under the cell (5x5 samples, like the houses) */
    let gmin = Infinity;
    for (let i = 0; i <= 4; i++) {
      for (let j = 0; j <= 4; j++) {
        const g = ground(-2 + i, -2 + j);
        if (g < gmin) gmin = g;
      }
    }

    /* 1. perimeter course — fitted stones straddling the footprint edge,
     *    each edge starting at its own offset so corners never align */
    const edges = [
      { axis: 'z', at: E,  off: 0.00 },
      { axis: 'z', at: -E, off: 0.30 },
      { axis: 'x', at: E,  off: 0.15 },
      { axis: 'x', at: -E, off: 0.42 },
    ];
    let any = false;
    for (const e of edges) {
      let u = -EDGE / 2 + e.off;
      let guard = 0;
      while (u < EDGE / 2 - 0.2 && guard++ < 40) {
        let len = 0.6 + rnd() * 0.45;
        if (u + len > EDGE / 2) len = EDGE / 2 - u;
        if (len < 0.26) { u += 0.18; continue; }
        const h = COURSE_H * (0.92 + rnd() * 0.14);
        const yC = -(0.42 * COURSE_H);
        const along = u + len / 2;
        const w = 0.95 * len;
        if (e.axis === 'z') B.stone(along, yC, e.at, w, h, 0.5, C_BOT, C_TOP, rnd, 0.028, 0.026);
        else B.stone(e.at, yC, along, 0.5, h, w, C_BOT, C_TOP, rnd, 0.028, 0.026);
        any = true;
        u += len + 0.04 + rnd() * 0.09;
      }
    }

    /* 2. under-fill — stacked courses of 2x2 foundation slabs running down
     *    to the ground whenever it falls away, stepping outward course by
     *    course exactly like a house plinth on a slope. Unlimited depth. */
    if (gmin < -0.3) {
      const drop = 0.05 - (gmin - EARTH_DIG);
      const n = Math.max(1, Math.min(140, Math.round(drop / 0.58)));
      const W0 = 2 * E + 0.32;                    // first course apron, like houses
      for (let c = 0; c < n; c++) {
        const yT = 0.05 - (c * drop) / n;
        const yB = 0.05 - ((c + 1) * drop) / n;
        const grow = Math.min(0.05, 0.4 / n) * c; // outward step per course
        const half = (W0 + 2 * grow) / 2;
        const h = (yT - yB) * (0.94 + rnd() * 0.11);
        const yC = (yT + yB) / 2;
        for (let ix = 0; ix < 2; ix++) {
          for (let iz = 0; iz < 2; iz++) {
            const px = -half + (ix + 0.5) * half;
            const pz = -half + (iz + 0.5) * half;
            const s = half * (0.97 + rnd() * 0.03);
            B.stone(px, yC, pz, s, h, s, C_BOT, C_TOP, rnd, 0.03, 0.024);
          }
        }
        any = true;
      }
    }

    if (!any) return null;
    return B.build(state.three);
  }

  function cubeGeometry(type, variant, topmost) {
    const key = `${type}:${variant}:${topmost ? 't' : 'c'}`;
    let g = state.geoCache.get(key);
    if (!g) {
      g = type === 'wood_wall' ? buildWoodCube(variant, topmost) : buildStoneCube(variant, topmost);
      // Shared across every entry of this variant: the game's dispose/bake
      // pipelines call geometry.dispose() on entry teardown, which must not
      // invalidate the geometry still in use by sibling cubes.
      g.dispose = function () {};
      state.geoCache.set(key, g);
    }
    return g;
  }
  /* invisible zero-area triangle — keeps bake/dispose pipelines happy.
   * Shared and never truly disposed (dispose is a no-op) because entries
   * that get destroyed must not invalidate siblings. */
  function blankGeometry() {
    const key = '__blank';
    let g = state.geoCache.get(key);
    if (!g) {
      const B = builder();
      B.quad(0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, 1, 0, 1, 1, 1);
      g = B.build(state.three);
      g.dispose = function () {};
      state.geoCache.set(key, g);
    }
    return g;
  }

  /* ------------------------------------------------------------------ *
   * 3. Cube-aware raycast (walls first, terrain behind them)
   * ------------------------------------------------------------------ */
  function rayBox(ox, oy, oz, dx, dy, dz, minX, minY, minZ, maxX, maxY, maxZ) {
    let tmin = 0, tmax = Infinity;
    /* X slab */
    for (const [o, d, lo, hi] of [[ox, dx, minX, maxX], [oy, dy, minY, maxY], [oz, dz, minZ, maxZ]]) {
      if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return null; continue; }
      let t1 = (lo - o) / d, t2 = (hi - o) / d;
      if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; }
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
      if (tmin > tmax) return null;
    }
    return tmin;
  }

  function faceOfPoint(px, py, pz, minX, minY, minZ, maxX, maxY, maxZ) {
    const eps = 0.02;
    const d = [
      [Math.abs(py - maxY), 'top'],
      [Math.abs(px - maxX), 'e'], [Math.abs(px - minX), 'w'],
      [Math.abs(pz - maxZ), 's'], [Math.abs(pz - minZ), 'n'],
    ];
    d.sort((a, b) => a[0] - b[0]);
    if (d[0][0] <= eps) return d[0][1];
    return 'top';
  }

  function raycastWorld() {
    const I = state.interaction;
    I.raycaster.setFromCamera(I.ndc, I.opts.camera);
    const ray = I.raycaster.ray;
    const o = ray.origin, dir = ray.direction;

    /* wall cubes: analytic AABB tests against the tracked columns */
    let bestT = Infinity, best = null;
    for (const [cell, col] of state.columns) {
      if (col.cubes.size === 0) continue;
      const cx = cell % GRID, cz = Math.floor(cell / GRID);
      const x0 = -HALF + CELL * cx, z0 = -HALF + CELL * cz;
      // quick reject: whole column vertical span vs ray (cheap bounding test)
      let lo = Infinity, hi = -Infinity;
      for (const L of col.cubes.keys()) { lo = Math.min(lo, L); hi = Math.max(hi, L); }
      const t = rayBox(o.x, o.y, o.z, dir.x, dir.y, dir.z, x0, lo * CUBE, z0, x0 + CELL, (hi + 1) * CUBE, z0 + CELL);
      if (t === null) continue;
      for (const L of col.cubes.keys()) {
        const tt = rayBox(o.x, o.y, o.z, dir.x, dir.y, dir.z, x0, L * CUBE, z0, x0 + CELL, L * CUBE + CUBE, z0 + CELL);
        if (tt !== null && tt < bestT) {
          bestT = tt;
          const px = o.x + dir.x * tt, py = o.y + dir.y * tt, pz = o.z + dir.z * tt;
          best = {
            kind: 'cube', cell, level: L, dist: tt,
            face: faceOfPoint(px, py, pz, x0, L * CUBE, z0, x0 + CELL, L * CUBE + CUBE, z0 + CELL),
            x: px, z: pz,
          };
        }
      }
    }

    /* terrain via the game's own heightfield marcher (same ndc) */
    const g = I.pickGroundNdc();
    let terrainT = Infinity;
    if (g) {
      const useX = Math.abs(dir.x) >= Math.abs(dir.z);
      const tEst = useX ? (g.x - o.x) / (dir.x || 1e-9) : (g.z - o.z) / (dir.z || 1e-9);
      if (Number.isFinite(tEst) && tEst > 0) terrainT = tEst;
    }

    if (best && bestT < terrainT) return best;
    if (g && terrainT < Infinity) {
      const c = cellOf(g.x, g.z);
      if (!inBounds(c.cx, c.cz)) return null;
      return { kind: 'terrain', cell: cellIndex(c.cx, c.cz), x: g.x, z: g.z, dist: terrainT };
    }
    return null;
  }

  /* ------------------------------------------------------------------ *
   * 4. Placement planner — freedom first, one click = one block
   * ------------------------------------------------------------------ */
  /* terrain: lowest sampled height over the cell. A fresh block's base
   * level is ceil((minHeight - BITE) / 4): the footing may bite BITE into
   * a slope but the block is otherwise NEVER buried by mid-level ground —
   * whatever lies below is the stone footing's job (house-style leveling). */
  function cellMinHeight(cx, cz) {
    const h = state.engine.heightAt;
    const x0 = -HALF + CELL * cx, z0 = -HALF + CELL * cz;
    return Math.min(
      h(x0, z0), h(x0 + CELL, z0), h(x0, z0 + CELL), h(x0 + CELL, z0 + CELL), h(x0 + CELL / 2, z0 + CELL / 2)
    );
  }
  function baseLevelOf(cell) {
    const cx = cell % GRID, cz = Math.floor(cell / GRID);
    return Math.ceil((cellMinHeight(cx, cz) - BITE) / CUBE);
  }
  /* how much stone footing a block at `level` needs over this cell */
  function skirtDepthOf(cell, level) {
    const cx = cell % GRID, cz = Math.floor(cell / GRID);
    return level * CUBE - cellMinHeight(cx, cz);
  }

  function heightCheck(cell, level) {
    const col = state.columns.get(cell);
    const base = col && col.cubes.size > 0 ? colBase(col) : level;
    if (level - base + 1 <= MAX_CUBES) return { ok: true };
    return {
      ok: false,
      reason: 'A wall may rise only six blocks high',
    };
  }

  function cellValid(type, cell) {
    const cx = cell % GRID, cz = Math.floor(cell / GRID);
    const c = state.sim.canPlace(type, 0, cx, cz, 0);
    if (c.ok) return { ok: true };
    return { ok: false, reason: c.reason || 'No wall can stand here' };
  }

  function affordable(type, n) {
    if (state.sim.rules.freeBuilds) return true;
    const k = state.sim.kingdoms[0];
    const cost = COSTS[type] || {};
    return (k.resources.wood || 0) >= (cost.wood || 0) * n && (k.resources.stone || 0) >= (cost.stone || 0) * n;
  }

  /* plan for a brand-new column (ground click): exactly ONE block, sitting
   * on the terrain at its ceil base level — never buried, never forced to
   * match a neighbour's height. The stone footing levels it instead. */
  function newColumnPlan(type, cell) {
    return finishPlan(type, [{ cell, level: baseLevelOf(cell) }], 'new');
  }

  /* plan for stacking one block on top of an existing column */
  function stackPlan(type, cell) {
    const col = state.columns.get(cell);
    if (!col || col.cubes.size === 0) return newColumnPlan(type, cell);
    return finishPlan(type, [{ cell, level: colTop(col) + 1 }], 'stack');
  }

  /* plan for the neighbour cell of a side-clicked block face — THE FITTED
   * COLUMN (v2.5): the masons read the ground before they lay a course.
   * Empty neighbour: the column rises to the clicked wall's level, and
   * every level the ground can carry earns a block of its own — flat
   * ground beside a three-block wall raises three, a bank that allows
   * four raises four (six the legal height) — the house stones fill only
   * what truly lies between the earth and the masonry. Ground rising
   * ABOVE the clicked level refuses outright: a block cannot be buried
   * by the hill. Occupied neighbour: the column climbs toward the clicked
   * level, as many courses as it lacks (one, as ever, when the click is
   * at the column's own next level). */
  function sidePlan(type, cell, clickedLevel) {
    const col = state.columns.get(cell);
    if (!col || col.cubes.size === 0) {
      const base = baseLevelOf(cell);
      if (base > clickedLevel) {
        return {
          type, ok: false, kind: 'side',
          reason: 'The ground rises above that wall\u2019s level \u2014 the hill would bury it',
          cubes: [{ cell, level: clickedLevel }],
        };
      }
      const lo = Math.max(base, clickedLevel - MAX_CUBES + 1);
      const cubes = [];
      for (let L = lo; L <= clickedLevel; L++) cubes.push({ cell, level: L });
      return finishPlan(type, cubes, 'side');
    }
    const top = colTop(col);
    if (clickedLevel > top + 1) {
      /* top the neighbour up to the clicked level — as many courses as
       * it lacks, within the legal height; a level the column can never
       * legally reach is refused outright, not silently cut short */
      if (clickedLevel > colBase(col) + MAX_CUBES - 1) {
        return {
          type, ok: false, kind: 'climb',
          reason: 'A wall may rise only six blocks high',
          cubes: [{ cell, level: clickedLevel }],
        };
      }
      const cubes = [];
      for (let L = top + 1; L <= clickedLevel; L++) cubes.push({ cell, level: L });
      return finishPlan(type, cubes, 'climb');
    }
    const level = clickedLevel === top + 1 ? clickedLevel : top + 1;
    return finishPlan(type, [{ cell, level }], 'climb');
  }

  /* plan to replace a standing wall block of the OTHER material with one
   * of this type, in its exact slot — Kingdoms-and-Castles style: stone
   * builds straight over timber. The old cube's column, level and any
   * cubes stacked above are all preserved; only the block itself changes.
   * Masonry only rises: timber may never replace stone. */
  function replacePlan(type, cell, level) {
    const col = state.columns.get(cell);
    const id = col ? col.cubes.get(level) : null;
    const old = id ? state.sim.buildings.get(id) : null;
    if (!old || !isWallType(old.type)) return newColumnPlan(type, cell);
    if (!(type === 'stone_wall' && old.type === 'wood_wall')) {
      return {
        type, ok: false, kind: 'blocked',
        reason: 'A stone wall stands here — timber cannot replace masonry',
        cubes: [{ cell, level }], replaceId: null,
      };
    }
    return finishPlan(type, [{ cell, level }], 'replace', { replaceId: old.id });
  }

  /* plan to crown a standing wall block with a wall tower (v2.3): the
   * click targets any block of the line (or the terrain over its column);
   * the turret takes the slot ABOVE the wall's topmost real block. Its
   * archers' reach grows with every block beneath it — the whole point. */
  function wallTowerPlan(hit) {
    const no = (reason) => ({ type: 'walltower', ok: false, kind: 'none', reason, cubes: [] });
    if (!hit || (hit.kind !== 'cube' && hit.kind !== 'terrain')) {
      return no('A wall tower needs a standing wall beneath it');
    }
    const col = state.columns.get(hit.cell);
    if (!col || col.cubes.size === 0) return no('A wall tower needs a standing wall beneath it');
    let top = -Infinity;
    for (const [L, id] of col.cubes) {
      const b = state.sim.buildings.get(id);
      if (b && b.type === 'walltower') continue;          // towers never stack on towers
      if (L > top) top = L;
    }
    if (top === -Infinity) return no('A tower already crowns this wall');
    const level = top + 1;
    if (col.cubes.has(level)) return no('A tower already crowns this wall');
    const h = heightCheck(hit.cell, level);
    if (!h.ok) return no(h.reason);
    const v = cellValid('walltower', hit.cell);
    if (!v.ok) return no(v.reason);
    if (!affordable('walltower', 1)) return no('Not enough materials for this tower');
    return {
      type: 'walltower', kind: 'walltower', ok: true, reason: '',
      cubes: [{ cell: hit.cell, level }], cell: hit.cell, topLevel: level,
    };
  }

  /* the type of wall currently standing in a slot (null when empty) */
  function cubeTypeAt(cell, level) {
    const col = state.columns.get(cell);
    const id = col ? col.cubes.get(level) : null;
    if (!id) return null;
    const b = state.sim.buildings.get(id);
    return b ? b.type : null;
  }

  /* finishPlan — validate a plan's cubes (one cell per plan here; the
   * click flows) and stamp it ok. v2.5: a plan may carry a whole COLUMN
   * of cubes now (the fitted side-fill) — the levels are validated as a
   * chain: each rests on the level below (or the ground, or the standing
   * column's top), none is buried, the column stays within the legal
   * height, the cell obeys the law, and the cost is charged per block. */
  function finishPlan(type, cubes, kind, extra) {
    const plan = { type, kind, ok: true, reason: '', cubes, replaceId: (extra && extra.replaceId) || null };
    if (!cubes.length || cubes.some((c) => c == null)) {
      plan.ok = false; plan.reason = 'No wall can stand here'; return plan;
    }
    const cell = cubes[0].cell;
    const levels = cubes.map((c) => c.level).sort((a, b) => a - b);
    const col = state.columns.get(cell);
    const existing = col && col.cubes.size > 0 ? col.cubes : null;
    const replacing = kind === 'replace' && plan.replaceId != null;
    const fresh = !existing;

    /* occupancy + support — a replace plan owns its slot through the cube
     * it topples; a fresh column's lowest block must sit at or above the
     * terrain's base level (never buried); a column that already stands
     * must be climbed from its own top, course on course */
    let prev = null;
    for (const L of levels) {
      if (existing && existing.has(L) && !(replacing && existing.get(L) === plan.replaceId)) {
        plan.ok = false; plan.reason = 'A wall block already stands here'; return plan;
      }
      if (prev == null) {
        if (fresh) {
          if (L < baseLevelOf(cell)) {
            plan.ok = false; plan.reason = 'That level lies below the ground'; return plan;
          }
        } else if (!replacing && L !== colTop(col) + 1) {
          plan.ok = false; plan.reason = 'Wall blocks must rest on the ground or another block'; return plan;
        }
      } else if (L !== prev + 1) {
        plan.ok = false; plan.reason = 'Wall blocks must rest on the ground or another block'; return plan;
      }
      prev = L;
    }
    /* height — the whole column, standing and planned together */
    const baseL = fresh ? levels[0] : colBase(col);
    if (levels[levels.length - 1] - baseL + 1 > MAX_CUBES) {
      plan.ok = false; plan.reason = 'A wall may rise only six blocks high'; return plan;
    }
    /* cell validity (territory / water / roads / overlaps) */
    const v = cellValid(type, cell);
    if (!v.ok) { plan.ok = false; plan.reason = v.reason; return plan; }
    /* cost — the stone footing itself is free, like the houses' plinths;
     * every BLOCK is charged */
    if (!affordable(type, cubes.length)) {
      plan.ok = false;
      plan.reason = cubes.length > 1
        ? `Not enough materials for ${cubes.length} blocks`
        : 'Not enough materials for this block';
      return plan;
    }
    plan.cell = cell;
    plan.topLevel = levels[levels.length - 1];
    return plan;
  }

  function planFromHit(hit, type) {
    if (!hit) return { type, ok: false, reason: '', cubes: [], kind: 'none' };
    /* v2.3 — the wall tower crowns whatever wall block the pointer names;
     * it has no ground placement of its own */
    if (type === 'walltower') return wallTowerPlan(hit);
    if (hit.kind === 'cube') {
      /* Kingdoms-and-Castles replacement: building the STONE WALL over a
       * WOODEN block (any face) topples that block and raises stone in its
       * exact slot. Timber never replaces stone — masonry only rises. */
      const standing = cubeTypeAt(hit.cell, hit.level);
      if (standing && standing !== type) {
        if (type === 'stone_wall' && standing === 'wood_wall') {
          return replacePlan(type, hit.cell, hit.level);
        }
        return {
          type, ok: false, kind: 'blocked',
          reason: 'A stone wall stands here — timber cannot replace masonry',
          cubes: [{ cell: hit.cell, level: hit.level }],
        };
      }
      if (hit.face === 'top') {
        // stack directly on top of the targeted column
        return stackPlan(type, hit.cell);
      }
      // side face -> neighbouring cell on that side
      const cx = hit.cell % GRID, cz = Math.floor(hit.cell / GRID);
      let nx = cx, nz = cz;
      if (hit.face === 'n') nz = cz - 1;
      else if (hit.face === 's') nz = cz + 1;
      else if (hit.face === 'e') nx = cx + 1;
      else if (hit.face === 'w') nx = cx - 1;
      if (!inBounds(nx, nz)) return { type, ok: false, reason: 'Beyond the island’s edge', cubes: [], kind: 'none' };
      return sidePlan(type, cellIndex(nx, nz), hit.level);
    }
    // terrain hit
    const col = state.columns.get(hit.cell);
    if (col && col.cubes.size > 0) {
      /* ground-click on a column of the other material: stone replaces
       * the column's top block, exactly as if it had been clicked */
      const top = colTop(col);
      const standing = cubeTypeAt(hit.cell, top);
      if (standing && standing !== type) {
        if (type === 'stone_wall' && standing === 'wood_wall') {
          return replacePlan(type, hit.cell, top);
        }
        return {
          type, ok: false, kind: 'blocked',
          reason: 'A stone wall stands here — timber cannot replace masonry',
          cubes: [{ cell: hit.cell, level: top }],
        };
      }
      return stackPlan(type, hit.cell);
    }
    return newColumnPlan(type, hit.cell);
  }

  function planAtPointer(type) {
    try { return planFromHit(raycastWorld(), type); }
    catch (err) { return { type, ok: false, reason: 'No wall can stand here', cubes: [], kind: 'none' }; }
  }

  /* ------------------------------------------------------------------ *
   * 4b. The level line — drag planning (v2.5)
   * ------------------------------------------------------------------ */
  const DRAG_MAX_CELLS = 150;    // the engine's own wall-drag reach (oQ.wall.maxDragSegments)
  const DRAG_PREVIEW_CUBES = 96; // ghost-cube budget while a long line is drawn
  const DRAG_PREVIEW_RED = 48;   // refused-cell marker budget

  /* where a drag begins, and the level its line will run at. The SIDE face
   * of a standing block starts the line in the neighbouring cell at that
   * block's level (the fitted column, then onward); the TOP face runs the
   * line on from the column's own cell at the same height, wall meeting
   * wall; open ground starts the line at the terrain's own base level. A
   * wall tower's cubes are not anchors — the wall beneath them is. */
  function resolveDragAnchor(hit) {
    if (!hit) return null;
    if (hit.kind === 'cube') {
      const col = state.columns.get(hit.cell);
      if (col && col.cubes.size > 0 && cubeTypeAt(hit.cell, hit.level) === 'walltower') {
        /* the turret owns the crown — anchor at the wall it rides */
        let top = -Infinity;
        for (const [L, id] of col.cubes) {
          const b = state.sim.buildings.get(id);
          if (b && b.type === 'walltower') continue;
          if (L > top) top = L;
        }
        if (top !== -Infinity) return { cell: hit.cell, level: top };
      }
      if (hit.face === 'top') return { cell: hit.cell, level: hit.level };
      const cx = hit.cell % GRID, cz = Math.floor(hit.cell / GRID);
      let nx = cx, nz = cz;
      if (hit.face === 'n') nz = cz - 1;
      else if (hit.face === 's') nz = cz + 1;
      else if (hit.face === 'e') nx = cx + 1;
      else if (hit.face === 'w') nx = cx - 1;
      if (!inBounds(nx, nz)) return null;
      return { cell: cellIndex(nx, nz), level: hit.level };
    }
    /* terrain — a column's own ground merges with its top; open ground
     * runs the line at its own base level */
    const col = state.columns.get(hit.cell);
    if (col && col.cubes.size > 0) return { cell: hit.cell, level: colTop(col) };
    return { cell: hit.cell, level: baseLevelOf(hit.cell) };
  }

  /* the cells a dragged line runs through — the engine's own shape: a
   * straight run when the cells align, else a true L with the longer leg
   * laid first, capped at the engine's own reach. */
  function wallDragRoute(anchorCell, cursorCell) {
    const ax = anchorCell % GRID, az = Math.floor(anchorCell / GRID);
    const bx = cursorCell % GRID, bz = Math.floor(cursorCell / GRID);
    const cells = [];
    if (ax === bx && az === bz) return [anchorCell];
    if (az === bz) {
      const s = Math.sign(bx - ax);
      for (let x = ax; x !== bx + s; x += s) cells.push(cellIndex(x, az));
      return cells.slice(0, DRAG_MAX_CELLS);
    }
    if (ax === bx) {
      const s = Math.sign(bz - az);
      for (let z = az; z !== bz + s; z += s) cells.push(cellIndex(ax, z));
      return cells.slice(0, DRAG_MAX_CELLS);
    }
    const sx = Math.sign(bx - ax), sz = Math.sign(bz - az);
    if (Math.abs(bx - ax) >= Math.abs(bz - az)) {
      for (let x = ax; x !== bx + sx; x += sx) cells.push(cellIndex(x, az));
      for (let z = az + sz; z !== bz + sz; z += sz) cells.push(cellIndex(bx, z));
    } else {
      for (let z = az; z !== bz + sz; z += sz) cells.push(cellIndex(ax, z));
      for (let x = ax + sx; x !== bx + sx; x += sx) cells.push(cellIndex(x, bz));
    }
    return cells.slice(0, DRAG_MAX_CELLS);
  }

  /* the plan for the whole dragged line. Every cell on the route raises a
   * column whose TOP stands at the anchor level:
   *   - a fresh column takes a block at every level the ground can carry
   *     (the stones fill the rest, downhill or dale — the fitted column);
   *   - a standing column shorter than the line is topped up to it;
   *   - a column already at or above the line (or crowned by a wall
   *     tower) keeps what it has — the line simply passes through;
   *   - ground that rises above the line, water, roads and the bodies of
   *     other works are marked RED with the reason and skipped at the
   *     release — the rest of the line still builds. */
  function planDragLine(type, anchor, cursorCell) {
    const cells = wallDragRoute(anchor.cell, cursorCell);
    const columns = [];
    const cubes = [];
    const cellCache = new Map();
    for (const cell of cells) {
      const col = state.columns.get(cell);
      const standing = col && col.cubes.size > 0 ? col : null;
      let entry = null;
      let levels = null;
      if (standing) {
        const top = colTop(standing), base = colBase(standing);
        const towered = cubeTypeAt(cell, top) === 'walltower';
        if (towered || top >= anchor.level) {
          entry = { cell, ok: true, reason: '', cubes: [] };   // pass through
        } else if (anchor.level - base + 1 > MAX_CUBES) {
          entry = { cell, ok: false, reason: 'A wall may rise only six blocks high', cubes: [] };
        } else {
          levels = [];
          for (let L = top + 1; L <= anchor.level; L++) levels.push(L);
        }
      } else {
        const base = baseLevelOf(cell);
        if (base > anchor.level) {
          entry = { cell, ok: false, reason: 'The ground rises above that line \u2014 the hill would bury it', cubes: [] };
        } else {
          levels = [];
          const lo = Math.max(base, anchor.level - MAX_CUBES + 1);
          for (let L = lo; L <= anchor.level; L++) levels.push(L);
        }
      }
      if (levels) {
        let v = cellCache.get(cell);
        if (v === undefined) { v = cellValid(type, cell); cellCache.set(cell, v); }
        if (!v.ok) entry = { cell, ok: false, reason: v.reason, cubes: [] };
        else entry = { cell, ok: true, reason: '', cubes: levels.map((L) => ({ cell, level: L })) };
      }
      columns.push(entry);
      if (entry.ok) for (const c of entry.cubes) cubes.push(c);
    }
    const blocked = columns.reduce((n, c) => n + (c.ok ? 0 : 1), 0);
    const plan = {
      type, kind: 'drag',
      ok: cubes.length > 0,
      reason: cubes.length === 0
        ? (columns.find((c) => !c.ok && c.reason) || {}).reason || 'No wall can stand along that line \u2014 open ground only'
        : '',
      cubes, columns, cells,
      cell: anchor.cell, topLevel: anchor.level, blocked,
    };
    return plan;
  }

  /* ------------------------------------------------------------------ *
   * 5. Plan execution (through the game's own building pipeline)
   * ------------------------------------------------------------------ */
  function executePlan(plan, kingdomId) {
    if (!plan || !plan.ok || plan.cubes.length === 0) return { placed: 0, skipped: 1 };
    const sim = state.sim;
    let placed = 0, skipped = 0;
    for (const cube of plan.cubes) {              // ascending level order
      const cx = cube.cell % GRID, cz = Math.floor(cube.cell / GRID);
      const c = cellCenter(cx, cz);
      /* K&C replacement: topple the old timber cube first — WITHOUT the
       * demolition cascade, so any cubes stacked above it stay standing on
       * the new block that takes the exact same slot a moment later. */
      if (plan.kind === 'replace' && plan.replaceId) {
        const old = sim.buildings.get(plan.replaceId);
        if (old && isWallType(old.type)
            && cellIndex(old.cx, old.cz) === cube.cell && levelOf(old) === cube.level) {
          sim.__tcReplaceNoCascade = old.id;
          try { sim.removeBuilding(old); }
          finally { sim.__tcReplaceNoCascade = null; }
        } else {
          skipped++; continue;                     // stale plan — never place blind
        }
      }
      sim.__tcPendingSlot = { cell: cube.cell, level: cube.level };
      let b = null;
      try {
        b = sim.placeBuildingAt(plan.type, kingdomId, c.x, c.z, 0);
      } finally {
        sim.__tcPendingSlot = null;
      }
      if (b) placed++; else { skipped++; }
    }
    if (placed > 0) sim.buildingVersion++;
    return { placed, skipped };
  }

  /* ------------------------------------------------------------------ *
   * 5b. v2.6 — THE PATIENT HAND — a long line is staked a few columns a
   * frame, not all in one breath. See the header note. The plan is
   * validated whole, exactly as always (finishPlan already answered
   * terrain, claim and the whole line's affordability before a single
   * stone moved); the placement itself — the verbatim executePlan body,
   * cube for cube, in the plan's own ascending order, through the same
   * pending-slot levelling and the same placeBuildingAt — now runs
   * only for as long as an 8 ms slice lasts, then yields to the next
   * frame. The line stakes itself out over the following breaths; a
   * click (three cubes or fewer) keeps the same single-breath
   * placement it always had, through executePlan itself.
   * ------------------------------------------------------------------ */
  const WALL_QUEUE_SLICE_MS = 6;   // sim-side budget per frame
  const WALL_QUEUE_CUBES = 3;      // renderer-side budget: each placed cube is
                                   // raised into an entry by the NEXT resync
                                   // (~5 ms apiece on a modest laptop), so a
                                   // few cubes a frame keeps the whole frame
                                   // inside its budget while the line stakes
                                   // itself out at a visible, gentle pace
  const wallQueue = { items: [], raf: 0 };

  function placeWallPlan(plan, kingdomId, onDone) {
    if (!plan || !plan.ok || !plan.cubes || plan.cubes.length === 0) {
      const r = { placed: 0, skipped: 1 };
      if (onDone) onDone(r);
      return r;
    }
    if (plan.cubes.length <= 3) {
      // a click: the same single breath as always
      const r = executePlan(plan, kingdomId);
      if (onDone) onDone(r);
      return r;
    }
    const item = { plan, at: 0, kingdom: kingdomId, sim: state.sim,
      placed: 0, skipped: 0, onDone };
    wallQueue.items.push(item);
    drainWallQueue(true);
    return { placed: item.placed, skipped: item.skipped, pending: true };
  }

  function drainWallQueue(kick) {
    const item = wallQueue.items[0];
    if (!item) { if (wallQueue.raf) { cancelAnimationFrame(wallQueue.raf); wallQueue.raf = 0; } return; }
    if (item.sim !== state.sim) {
      // the world changed — the line dies with it
      wallQueue.items.shift();
      if (item.onDone) { try { item.onDone({ placed: item.placed, skipped: item.skipped }); } catch (err) {} }
      if (kick) return;
      drainWallQueue();
      return;
    }
    const t0 = performance.now();
    const plan = item.plan, sim = item.sim;
    let n = 0;
    while (item.at < plan.cubes.length && n < WALL_QUEUE_CUBES
        && (n === 0 || performance.now() - t0 < WALL_QUEUE_SLICE_MS)) {
      const cube = plan.cubes[item.at++];
      const cx = cube.cell % GRID, cz = Math.floor(cube.cell / GRID);
      const c = cellCenter(cx, cz);
      /* K&C replacement: topple the old timber cube first — WITHOUT the
       * demolition cascade, so any cubes stacked above it stay standing
       * on the new block that takes the exact same slot (verbatim from
       * executePlan) */
      if (plan.kind === 'replace' && plan.replaceId) {
        const old = sim.buildings.get(plan.replaceId);
        if (!(old && isWallType(old.type)
            && cellIndex(old.cx, old.cz) === cube.cell && levelOf(old) === cube.level)) {
          item.skipped++; n++; continue;        // stale plan — never place blind
        }
        sim.__tcReplaceNoCascade = old.id;
        try { sim.removeBuilding(old); }
        finally { sim.__tcReplaceNoCascade = null; }
      }
      sim.__tcPendingSlot = { cell: cube.cell, level: cube.level };
      let b = null;
      try { b = sim.placeBuildingAt(plan.type, item.kingdom, c.x, c.z, 0); }
      finally { sim.__tcPendingSlot = null; }
      if (b) item.placed++; else item.skipped++;
      n++;
    }
    if (item.at >= plan.cubes.length) {
      wallQueue.items.shift();
      if (item.onDone) { try { item.onDone({ placed: item.placed, skipped: item.skipped }); } catch (err) {} }
    }
    if (wallQueue.items.length && !wallQueue.raf) {
      wallQueue.raf = requestAnimationFrame(() => { wallQueue.raf = 0; drainWallQueue(); });
    }
  }

  /* ------------------------------------------------------------------ *
   * 6. Simulation patches
   * ------------------------------------------------------------------ */
  /* terrain gates the cubic walls can pass thanks to their house stones —
   * HOUSE RULES (v2.1): the only ground walls now refuse is open water and
   * a cliff that would swallow a whole cube. Slope grade no longer matters,
   * exactly like the ground houses and farms accept; the plinth handles
   * the hill, however steep. */
  function relaxedWallGroundOk(x, z) {
    const h = state.engine.heightAt;
    let min = Infinity, max = -Infinity;
    for (let i = 0; i <= 2; i++) {
      for (let j = 0; j <= 2; j++) {
        const v = h(x - 2 + 2 * i, z - 2 + 2 * j);
        if (v < min) min = v;
        if (v > max) max = v;
      }
    }
    if (min < 0.12) return false;                 // open water — the one gate houses obey
    if (max - min > 3.2) return false;            // a cliff that would swallow the cube whole
    return true;                                  // otherwise: as free as a farm or a house
  }

  /* The engine's own gate-through check, replicated for the relaxed path:
   * a gate must open onto walkable ground along its wall axis (roads and
   * traffic pass through). Walls E/W -> ground N/S must be walkable; walls
   * N/S -> ground E/W; walls on both axes -> both; lone gate -> either. */
  function gateGroundOk(sim, x, z) {
    try {
      const cx = Math.floor((x + HALF) / CELL), cz = Math.floor((z + HALF) / CELL);
      const walkable = (qx, qz) => qx >= 0 && qz >= 0 && qx < GRID && qz < GRID
        && sim.grid.walkable[qz * GRID + qx] === 1 && sim.grid.solid[qz * GRID + qx] === 0;
      const wall = (qx, qz) => sim.wallAt.has(qz * GRID + qx);
      const ew = wall(cx - 1, cz) || wall(cx + 1, cz);
      const ns = wall(cx, cz - 1) || wall(cx, cz + 1);
      const thruNS = walkable(cx, cz - 1) && walkable(cx, cz + 1);
      const thruEW = walkable(cx - 1, cz) && walkable(cx + 1, cz);
      return (ew && ns) ? (thruNS && thruEW) : ew ? thruNS : ns ? thruEW : (thruNS || thruEW);
    } catch (err) { return false; }
  }

  function patchSim(sim) {
    sim.__tcWallsPatched = true;   // test seam + idempotence marker
    /* 6-0. PROTOTYPE restoreFrom — the engine's loadSave rebuilds the world
     * and calls the NEW sim's restoreFrom synchronously, long before this
     * mod's boot tick can patch that instance. Patching the PROTOTYPE means
     * every sim — fresh or live, direct call or engine-driven — un-prefixes
     * the __tc_ defence-work types and applies the wall-level / gate-seal
     * fixes the original restoreFrom knows nothing about. */
    patchSimPrototype(sim);
    /* 6a. createBuilding — quantise wall cubes onto the level grid. The
     * level comes from the planner's pending slot; save/loads round-trip
     * through the tcLvl field handled by the serialize/restore patches. */
    const origCreate = sim.createBuilding.bind(sim);
    sim.createBuilding = function (type, kingdomId, x, z, rot) {
      if (!isWallType(type)) {
        const f = origCreate(type, kingdomId, x, z, rot);
        /* a gate raised beside standing walls takes their height at once
         * (save/loads re-apply the saved tier afterwards, which wins) */
        if (f && isGateType(f.type)) {
          try { f.tier = desiredGateTier(cellIndex(f.cx, f.cz)); } catch (err) {}
        }
        return f;
      }
      const cc = cellOf(x, z);
      if (!inBounds(cc.cx, cc.cz)) return origCreate(type, kingdomId, x, z, rot);
      const cell = cellIndex(cc.cx, cc.cz);
      const col = state.columns.get(cell);
      const pending = this.__tcPendingSlot && this.__tcPendingSlot.cell === cell
        ? this.__tcPendingSlot.level : null;
      const level = pending != null ? pending
        : (col && col.cubes.size > 0 ? colTop(col) + 1 : baseLevelOf(cell));
      const f = origCreate(type, kingdomId, x, z, rot);
      if (!f) return null;
      f.y = bottomOf(level);                       // exact level snap — never scaled
      f.rot = 0;
      registerCube(f);
      const c2 = state.columns.get(cell);
      if (c2 && c2.cubes.size > 0) {
        let bid = null, bl = Infinity;
        for (const [L, id] of c2.cubes) if (L < bl) { bl = L; bid = id; }
        const bottom = this.buildings.get(bid) || f;
        this.wallAt.set(cell, bottom);
      }
      return f;
    };

    /* 6b. removeBuilding — cascade cubes above (no floating blocks) and keep
     * wallAt pointing at the bottom-most remaining cube of the cell. A
     * REPLACEMENT removal (stone rising over timber) raises the no-cascade
     * flag: the new cube immediately re-supports the column, so the cubes
     * above must stay exactly where they are. */
    const origRemove = sim.removeBuilding.bind(sim);
    sim.removeBuilding = function (b) {
      if (b && isWallType(b.type) && this.__tcReplaceNoCascade !== b.id) {
        const cell = cellIndex(b.cx, b.cz);
        const col = state.columns.get(cell);
        if (col) {
          const lvl = levelOf(b);
          const above = [...col.cubes.entries()].filter(([L]) => L > lvl).sort((a, c) => c[0] - a[0]);
          for (const [, id] of above) {
            const cb = this.buildings.get(id);
            if (cb) { origRemove(cb); unregisterCube(cb); }
          }
        }
      }
      const r = origRemove(b);
      unregisterCube(b);
      if (b && isWallType(b.type)) {
        const cell = cellIndex(b.cx, b.cz);
        const col = state.columns.get(cell);
        if (col && col.cubes.size > 0) {
          let base = Infinity, id = null;
          for (const [L, bid] of col.cubes) if (L < base) { base = L; id = bid; }
          const bottom = this.buildings.get(id);
          if (bottom) this.wallAt.set(cell, bottom);
        }
      }
      return r;
    };

    /* 6c. canPlaceAt — (i) refuse a wall cube whose exact slot is already
     * occupied, and (ii) let cubic walls AND GATES stand where the old wall
     * gates refused: when the only rejection is a terrain gate, re-test the
     * ground with the relaxed footing-friendly gates and finish the checks
     * the early return skipped (road, gate pass-through, overlaps, cost)
     * exactly as the game would. Gates keep their native right to stand ON
     * a road — roads pass through gates, Kingdoms-and-Castles style. Claim,
     * territory, era and bounds always keep their say. */
    const origCanPlaceAt = sim.canPlaceAt.bind(sim);
    const RELAXABLE = new Set([
      'Too close to the shoreline', 'Ground too steep for a wall', 'Ground drops too sharply for a wall',
    ]);
    sim.canPlaceAt = function (type, kingdomId, x, z, rot) {
      if (isWallType(type)) {
        const pending = this.__tcPendingSlot;
        if (pending) {
          const cc = cellOf(x, z);
          if (inBounds(cc.cx, cc.cz) && cellIndex(cc.cx, cc.cz) === pending.cell) {
            const col = state.columns.get(pending.cell);
            if (col && col.cubes.has(pending.level)) {
              return { ok: false, reason: 'A wall block already stands here' };
            }
          }
        }
      }
      const r = origCanPlaceAt(type, kingdomId, x, z, rot);
      if (r && r.ok === false && (isWallType(type) || isGateType(type)) && RELAXABLE.has(r.reason)
          && relaxedWallGroundOk(x, z)) {
        const rects = this.wallCellRects(x, z);
        const ci = this.grid.cellIndex(x, z);
        if (isWallType(type) && this.grid.road && this.grid.road[ci] !== 0) {
          return { ok: false, reason: 'A road runs here', footprint: rects };
        }
        /* gates may stand ON a road — but must still open onto passable ground */
        if (isGateType(type) && !gateGroundOk(this, x, z)) {
          return { ok: false, reason: 'The gate would open onto impassable ground', footprint: rects };
        }
        for (const other of this.buildings.values()) {
          if (other.kingdomId !== kingdomId) continue;
          /* v2.6.1 — the same Near Enough radius the engine's own scan
           * uses: no rect of a work reaches 160 units from its centre,
           * so farther works can never collide and are skipped unread
           * (a shoreline drag at ten thousand works once walked them
           * all, rect mint and all). */
          if (Math.abs(other.x - x) > 160 || Math.abs(other.z - z) > 160) continue;
          if (this.footprintPairHits(rects, this.buildingPlacementRects(other), type, other.type)) {
            return { ok: false, reason: 'Overlaps another building', footprint: rects };
          }
        }
        if (!this.rules.freeBuilds) {
          const k = this.kingdoms[kingdomId];
          const cost = COSTS[type] || {};
          for (const key of ['wood', 'stone']) {
            if ((cost[key] || 0) > 0 && (k.resources[key] || 0) < cost[key]) {
              return { ok: false, reason: `Not enough ${key} in storage`, footprint: rects };
            }
          }
        }
        return { ok: true, reason: LABELS[type], footprint: rects };
      }
      return r;
    };

    /* 6d. footprintPairHits — cubes stacked in the same cell share identical
     * footprint rects; that specific overlap is the stacking itself. */
    const origFPH = sim.footprintPairHits.bind(sim);
    sim.footprintPairHits = function (a, b, typeA, typeB) {
      if (isWallType(typeA) && isWallType(typeB) && a.length === b.length) {
        let same = true;
        for (let i = 0; i < a.length; i++) {
          const p = a[i], q = b[i];
          if (Math.abs(p.x0 - q.x0) > 0.01 || Math.abs(p.x1 - q.x1) > 0.01 ||
            Math.abs(p.z0 - q.z0) > 0.01 || Math.abs(p.z1 - q.z1) > 0.01) { same = false; break; }
        }
        if (same) return null;                     // same-cell vertical stack
      }
      return origFPH(a, b, typeA, typeB);
    };

    /* 6e-0. snapPlace — GATES AND GATEHOUSES JOIN THE WALL LATTICE.
     * [v2.7] The wall cubes stand on a strict 4-pace lattice: every cell's
     * centre sits at x/z = -280 + 4k + 2 (…-2, 2, 6…). The engine's own
     * snapPlace rounds every placement to QUARTER units (0.25), so a gate
     * clicked beside a wall line landed up to two whole paces off its
     * cell's centre — posts askew in the line, footprint straddling cell
     * borders, the rendered gatehead visibly out of step with the cubes
     * beside it. Gates now snap to the NEAREST LATTICE POINT like any
     * wall cube: the gate lands exactly where a wall cube would, its
     * posts flush with the line. Other works keep the engine's own
     * quarter-unit snap untouched. The clamp keeps the snapped centre
     * inside ±278 — the outermost lattice points — so a snap at the
     * realm's very edge never pushes the gate's 4x4 body past the ±276
     * bounds canPlaceAt polices. */
    const origSnapPlace = sim.snapPlace.bind(sim);
    /* NOTE the engine's own signature: snapPlace(x, z, type, rot) — the
     * type is the THIRD argument (every engine call site passes
     * (pointer.x, pointer.z, buildType, rot)). */
    sim.snapPlace = function (x, z, type, rot) {
      const r = origSnapPlace(x, z, type, rot);
      if (!isGateType(type)) return r;
      /* lattice points are the cell CENTRES: values ≡ 2 (mod 4). Snapping
       * v to the nearest: 4·round((v−2)/4) + 2 — verified: 2→2, 3.25→2,
       * 6→6, −5.5→−6, 0→2 (the .5 ties all fall on lattice points). */
      const g = (v) => CELL * Math.round((v - CELL / 2) / CELL) + CELL / 2;
      /* the body bound canPlaceAt polices is ±276; a gate's 4x4 body needs
       * its centre within ±274 — which is itself a lattice point, so the
       * edge clamp never bends the gate off the line */
      const EDGE = 276 - CELL / 2;
      return {
        x: Math.max(-EDGE, Math.min(EDGE, g(x))),
        z: Math.max(-EDGE, Math.min(EDGE, g(z))),
      };
    };

    /* 6e. placeWalls — the wall tool entry point. The plan (slot, level)
     * is prepared by the interaction layer and stashed on the sim;
     * fallback: treat the passed cell as a ground target. */
    sim.placeWalls = function (cells, kingdomId, wallType) {
      const plan = (this.__tcWallPlan && this.__tcWallPlan.type === wallType)
        ? this.__tcWallPlan
        : (cells && cells.length ? newColumnPlan(wallType, cells[0]) : null);
      this.__tcWallPlan = null;
      if (!plan) return { placed: 0, skipped: 0 };
      return executePlan(plan, kingdomId);
    };

    /* 6f. serialize — record every wall cube's exact level so saves
     * round-trip even for skirt-founded columns that float above their
     * cell's terrain base (side-extended walls down hillsides). Gates also
     * remember whether they stood open or sealed. */
    const origSerialize = sim.serialize.bind(sim);
    sim.serialize = function () {
      const save = origSerialize();
      try {
        for (const sb of save.buildings) {
          const b = this.buildings.get(sb.id);
          if (!b) continue;
          if (isWallType(b.type)) sb.tcLvl = Math.round(b.y / CUBE);
          if (isGateType(b.type)) sb.tcGateOpen = b.gateOpen !== false;
        }
      } catch (err) { /* never block a save */ }
      return save;
    };

    /* 6g. (retired as an instance patch — the PROTOTYPE patch above covers
     * direct calls AND the engine's asynchronous loadSave path alike) */
  }

  /* prototype-level restoreFrom patch — see 6-0 above */
  function patchSimPrototype(sim) {
    let proto = Object.getPrototypeOf(sim);
    if (!proto || proto.__tcRestorePatched) return;
    proto.__tcRestorePatched = true;
    const origRestore = proto.restoreFrom;
    if (typeof origRestore !== 'function') return;
    proto.restoreFrom = function (save) {
      unprefixSaveTypes(save);
      const ok = origRestore.call(this, save);
      if (ok) {
        this.__tcRestored = true;
        try { applyRestoreFixes(this, save); } catch (err) {}
      }
      return ok;
    };
  }

  /* ------------------------------------------------------------------ *
   * 6h. Watch-tower volleys (v2.2) — the game's own dormant tower table,
   * brought to life: every completed watch tower looses an arrow at the
   * nearest enemy soldier inside its reach (range 26 / damage 12 / one
   * volley each 2.6s — oJ.tower's own numbers), using the war engine's own
   * arrow flight, homing and damage. Peacetime gates it naturally: with no
   * enemy soldiers in reach there is simply nothing to shoot at.
   * ------------------------------------------------------------------ */
  function patchMilitary(military) {
    if (!military || military.__tcTowerFire) return;
    military.__tcTowerFire = true;
    /* THE ADJACENCY GAP — a melee soldier standing in the cell beside a
     * wall cube sits 4.0 paces from the block's centre, but the
     * engine's reach formula (4*hypot(1,1)*.5+.9) draws the line at
     * 3.73: forever a hair out of reach, tickFight re-paths instead of
     * swinging, and the redirected goal lands inside the sealed ring —
     * a soldier at the stones that never strikes them. The reach of
     * the cube works is extended to cover the adjacent cell exactly;
     * archers, knights and every other unit are untouched (their own
     * ranges are wider still). */
    const origReach = military.buildingReach.bind(military);
    military.buildingReach = function (b) {
      const r = origReach(b);
      return (b && isSiegeWork(b) && b.type !== 'castle') ? Math.max(r, 4.6) : r;
    };
    /* THE PROXIMITY CAPTURE, EXEMPTED — tickMarch's scan hands any
     * passing invader to the nearest stone work within arm's reach
     * (stoneWorkInReach assigns the fight itself). Once a breach stands
     * open and the band has been swept to the march, that same capture
     * would drag them back onto the very blocks their mates broke —
     * a ring chewed one cube at a time instead of a raid pouring
     * through the gap. A freed soldier (__tcSiegeFree) is invisible to
     * the capture for exactly one march: the nudge spends the mark the
     * moment it sees him holding a real target again. */
    const origSwir = military.stoneWorkInReach.bind(military);
    military.stoneWorkInReach = function (e, t) {
      if (e && e.__tcSiegeFree) return false;
      return origSwir(e, t);
    };
    const origTick = military.tick.bind(military);
    military.tick = function (dt) {
      origTick(dt);
      try { towerVolley(this, dt); } catch (err) { /* never stall a war tick */ }
      try { siegeNudge(this, dt); } catch (err) { /* ditto */ }
    };
  }

  /* a wall tower's reach grows with every wall block beneath it — the
   * user's own rule: higher walls, longer reach. 23 paces from the ground,
   * plus three per block (26 on a one-block wall, 38 on five). */
  function wallTowerRange(b) {
    const col = state.columns.get(cellIndex(b.cx, b.cz));
    const lvl = levelOf(b);
    let beneath = 0;
    if (col) for (const L of col.cubes.keys()) if (L < lvl) beneath++;
    return TOWER_BASE_RANGE + TOWER_RANGE_PER_LEVEL * beneath;
  }

  function towerVolley(m, dt) {
    const sim = state.sim;
    if (!sim || typeof m.nearestEnemySoldier !== 'function' || typeof m.spawnArrow !== 'function') return;
    /* standing watch — re-scouted whenever the realm's works change */
    if (m.__tcWatchVer !== sim.buildingVersion || !m.__tcWatch) {
      m.__tcWatchVer = sim.buildingVersion;
      m.__tcWatch = [];
      for (const b of sim.buildings.values()) {
        if ((b.type === 'watchtower' || b.type === 'walltower') && b.state === 'complete' && b.kingdomId === 0) m.__tcWatch.push(b);
      }
    }
    if (m.__tcWatch.length === 0) return;
    for (const tower of m.__tcWatch) {
      tower.__tcShot = (tower.__tcShot != null ? tower.__tcShot : Math.random() * TOWER_STATS.shotSeconds) - dt;
      if (tower.__tcShot > 0) continue;
      tower.__tcShot = TOWER_STATS.shotSeconds * (0.85 + Math.random() * 0.3);
      const wallTower = tower.type === 'walltower';
      const range = wallTower ? wallTowerRange(tower) : TOWER_STATS.range;
      const foe = m.nearestEnemySoldier(tower.kingdomId, tower.x, tower.z, range);
      if (foe) {
        /* loosed from the watch cabin's window band — the tower's own
         * height above its stones (v2.4: the timber tower's arrows fly
         * from its open windows, y+3.0 mid-band) */
        m.spawnArrow(tower.kingdomId, tower.x, (tower.y || 0) + (wallTower ? 3.0 : 5.0), tower.z,
          `s:${foe.id}`, TOWER_STATS.damage, false);
      }
    }
  }

  /* ------------------------------------------------------------------ *
   * 6h-bis. THE BREACH — invaders answer walls (v2.4.1, the user's
   * report). See the header note. In short: a soldier on an INVADING
   * mission whose army's target keep is unreachable must take the
   * nearest stone work as its target — the engine's own tickFight then
   * walks it to the block and swings with the siege multiplier. The
   * moment a breach opens the verdict flips and every nudged soldier
   * is released back to the march. Both crowns, symmetrically.
   * ------------------------------------------------------------------ */
  function siegeNudge(m, dt) {
    try { siegeNudgeInner(m, dt); }
    catch (err) {
      const dbg = (window.__tcSiegeDbg = window.__tcSiegeDbg || {});
      dbg.threw = String(err && err.message) + ' | ' + String(err && err.stack ? err.stack.split('\n').slice(1, 3).join(' ; ') : '');
    }
  }

  function siegeNudgeInner(m, dt) {
    const sim = state.sim;
    if (!sim || !sim.grid || !m.armies || !m.soldiers
        || typeof m.nearestStoneWork !== 'function' || typeof m.setPath !== 'function') return;
    m.__tcSiegeT = (m.__tcSiegeT || 0) + dt;
    if (m.__tcSiegeT < SIEGE_PASS) return;
    m.__tcSiegeT = 0;

    /* gather this pass's cast: invaders stranded without a path or a
     * target, the ones an earlier pass sent against the walls, and —
     * a subtlety the first build missed — HOPELESS SIEGES the engine
     * cannot unload by itself. The engine serialises a soldier's state
     * and target into saves; a raid saved mid-siege restores its men
     * already 'fight' at a stone work they cannot walk to (our own
     * __tcSiege mark is not in the payload, so on load they belong to
     * nobody). The engine's tickFight never releases a live target:
     * it re-paths to the block's unwalkable centre, the redirect lands
     * inside the sealed ring, and the reaver stands on the beach
     * swinging at a wall seventy paces away. Such orphans — a stone
     * work of the foe, beyond the engine's reach test, with no live
     * path — are adopted here as if freshly nudged. */
    const armies = m.armies, buildings = sim.buildings;
    const stuck = [], tagged = [];
    for (const sd of m.soldiers.values()) {
      if (!sd) continue;
      if (sd.state === 'aboard' || sd.state === 'boarding' || sd.state === 'landing') continue;
      if (sd.__tcSiege && (sd.targetRef || (sd.path && sd.pathIndex < (sd.path ? sd.path.length : 0)))) {
        tagged.push(sd); continue;
      }
      /* a tagged soldier the engine left targetless when its wall fell
       * short of a true breach — collected as fresh stuck below */
      if (sd.state === 'fight' || sd.state === 'garrison' || sd.state === 'march') {
        /* a path still being walked is no business of ours */
        if (sd.path && sd.pathIndex < (sd.path ? sd.path.length : 0)) continue;
        if (sd.targetRef) {
          if (sd.state !== 'fight' || !sd.targetRef.startsWith('b:')) continue;
          const fb = buildings.get(sd.targetRef.slice(2));
          if (!fb || fb.kingdomId === sd.kingdomId || !isSiegeWork(fb)) continue;
          const reach = (typeof m.buildingReach === 'function' ? m.buildingReach(fb) : 4) + 2;
          if (Math.hypot(fb.x - sd.x, fb.z - sd.z) <= reach) continue;   /* swinging — none of our business */
          stuck.push(sd);
          continue;
        }
        const army = sd.armyId ? armies.get(sd.armyId) : null;
        if (!army || army.mission !== 'invade' || !army.targetCastleId) continue;
        const tgt = buildings.get(army.targetCastleId);
        if (!tgt || (tgt.health ?? 0) <= 0) continue;
        stuck.push(sd);
      }
    }
    if (!stuck.length && !tagged.length) return;
    const dbg = (window.__tcSiegeDbg = window.__tcSiegeDbg || {});
    dbg.passes = (dbg.passes || 0) + 1;
    dbg.stuck = stuck.length; dbg.tagged = tagged.length;

    /* the pass verdict — is the target keep reachable at all? Probed once
     * and cached while the realm's works stand unchanged (buildingVersion
     * bumps on every place, fall and mason's mend). The probe rides a
     * soldier free of the 1.2s path-retry throttle that stands on the
     * keep's island, so one swimmer stranded in a shallow pool cannot
     * hold the whole band at the beach. */
    const src = stuck[0] || tagged[0];
    const srcArmy = src && src.armyId ? armies.get(src.armyId) : null;
    const tgt = srcArmy ? buildings.get(srcArmy.targetCastleId) : null;
    if (!tgt || (tgt.health ?? 0) <= 0) return;
    const ver = sim.buildingVersion || 0;
    let c = m.__tcSiegeVer;
    if (!c || c.ver !== ver || c.tgt !== tgt.id) {
      const grid = sim.grid;
      const keepCell = grid.cellIndex(tgt.x, tgt.z);
      const keepIsle = keepCell >= 0 ? grid.island[keepCell] : null;
      let probe = null;
      for (const s0 of (stuck.length ? stuck : tagged)) {
        const ci = grid.cellIndex(s0.x, s0.z);
        if (keepIsle != null && (ci < 0 || grid.island[ci] !== keepIsle)) continue;
        probe = s0; break;
      }
      if (!probe) { m.__tcSiegeVer = null; return; }   /* nobody sound to ask — try next pass */
      /* the engine's own retry loop renews every pathless marcher's 1.2s
       * throttle the moment it lapses, so a throttle-free soldier is a
       * unicorn — lift it for one true attempt instead (one real A* probe
       * every 0.8s matches the marchers' own natural retry cadence, and
       * setPath re-arms the throttle itself should the probe fail) */
      probe.pathFailAt = null;
      const reached = m.setPath(probe, tgt.x, tgt.z);
      /* a probe fails two ways — genuinely unreachable, or the sim's
       * shared path-failure budget ran dry this tick (four failed
       * paths anywhere in the realm). The second is not a verdict: it
       * must not be cached, or a breach already open would go unseen
       * until the realm's works next change. Try again next pass. */
      if (!reached && sim.pathFailBudget && (sim.pathFailBudget.left ?? 1) <= 0) {
        m.__tcSiegeVer = null;
        return;
      }
      c = m.__tcSiegeVer = { ver, tgt: tgt.id, ok: reached };
      /* a successful probe leaves the path in hand — the probe marches on */
      dbg.verdict = reached; dbg.probed = (dbg.probed || 0) + 1;
    }

    if (c.ok) {
      /* THE POUR-THROUGH. The breach is open — the engine's own march AI
       * can now reach the siege point, but it will not get the chance on
       * its own: tickMarch's scan flips any invader that passes within
       * arm's reach of a stone work straight into 'fight' with it, so a
       * band walking the one-cell breach channel gets re-captured by
       * every block that still stands and chews the ring down the line
       * instead of streaming through the gap. When the way is open,
       * every invader fighting a stone work that is NOT its army's own
       * mission target is swept back to the march, carrying a one-march
       * exemption from the proximity capture (__tcSiegeFree — spent the
       * moment it next takes a real target). Walls stop the band while
       * they bar the way; once they bar it no longer, the raid moves. */
      let released = 0;
      for (const sd of m.soldiers.values()) {
        if (!sd) continue;
        if (sd.__tcSiegeFree && sd.targetRef) sd.__tcSiegeFree = false;  /* the exemption served its march */
        if (sd.state === 'aboard' || sd.state === 'boarding') continue;
        const army = sd.armyId ? armies.get(sd.armyId) : null;
        if (!army || army.mission !== 'invade') continue;
        const wantsTagged = tagged.includes(sd);
        const fightsWall = sd.state === 'fight' && sd.targetRef && sd.targetRef.startsWith('b:')
          && sd.targetRef !== 'b:' + army.targetCastleId
          && isSiegeWork(buildings.get(sd.targetRef.slice(2)))
          && buildings.get(sd.targetRef.slice(2)).kingdomId !== sd.kingdomId;
        /* a tagged soldier walks free (its wall-target dies with the
         * flip or is dropped); an engine-captured one is torn off the
         * stones unless it is fighting the mission's own target — which
         * is the whole point of the invasion. */
        if (!wantsTagged && !fightsWall) continue;
        sd.__tcSiege = false;
        sd.__tcSiegeFree = true;
        sd.state = 'march'; sd.targetRef = null; sd.path = null; sd.stuckFor = 0;
        released++;
      }
      if (released) m.soldierVersion++;
      return;
    }

    /* the keep is sealed — hand each stranded invader the nearest stone
     * work of the foe, and a road to its face the engine can actually
     * walk. The engine's own tickFight paths to the BLOCK's centre —
     * but lo() redirects a blocked goal to the nearest open cell, and
     * for a wall that rings a town that cell lies INSIDE the ring,
     * unreachable from the shore: the walk strands, the swings never
     * start. The nudge names the approach cell itself — the passable
     * neighbour of the block NEAREST THE SOLDIER (the block's other
     * face), probed with real paths (budget-capped) and cached on the
     * block for the rest of the band. From that cell the block stands
     * within the engine's own reach test (buildingReach ~3.7) and the
     * hacking begins — melee at the stones, archers from their longer
     * bow-shot. */
    let assigned = 0, refreshed = 0, probes = 0;
    for (const sd of stuck) {
      const foe = m.nearestStoneWork(sd, 1e4);
      if (!foe || foe.kingdomId === sd.kingdomId) { dbg.noFoe = (dbg.noFoe || 0) + 1; continue; }
      sd.__tcSiege = true;
      sd.state = 'fight';
      sd.targetRef = 'b:' + foe.id;
      sd.stuckFor = 0;
      sd.path = null;
      sd.pathFailAt = null;
      assigned++;
      approachPathFor(m, sd, foe, () => probes < SIEGE_PROBE_CAP && probes++);
    }
    /* a tagged soldier whose path ran dry mid-siege: tickFight keeps
     * re-pathing to the block's (unwalkable) centre and the throttle
     * swallows the retries — re-assert the cached approach cell. */
    for (const sd of tagged) {
      if (sd.path) continue;
      const foeId = sd.targetRef && sd.targetRef.startsWith('b:') ? sd.targetRef.slice(2) : null;
      const foe = foeId ? buildings.get(foeId) : null;
      if (!foe) continue;
      sd.pathFailAt = null;
      if (approachPathFor(m, sd, foe, () => probes < SIEGE_PROBE_CAP && probes++)) refreshed++;
    }
    if (assigned || refreshed) m.soldierVersion++;
  }

  /* the engine's own list of siege-worthy works (o8's isStoneWork),
   * plus the wall tower this mod adds — targets a restored orphan may
   * hold from a mid-siege save. */
  function isSiegeWork(b) {
    return !!b && (b.type === 'castle' || b.type === 'watchtower' || b.type === 'wood_wall'
      || b.type === 'stone_wall' || b.type === 'gate' || b.type === 'gatehouse' || b.type === 'walltower');
  }

  /* set sd walking to the passable cell nearest sd among foe's
   * neighbours (Chebyshev <= 2), caching the winner on the block.
   * `charge()` gates the real path probes against the pass budget.
   * Returns true when sd ends the call holding a path. */
  function approachPathFor(m, sd, foe, charge) {
    const sim = state.sim, grid = sim && sim.grid;
    if (!grid) return false;
    const cx = foe.cx, cz = foe.cz;
    const cached = foe.__tcApproach;
    if (cached != null && grid.isPassable(cached)) {
      const w = cellCenter(cached % GRID, Math.floor(cached / GRID));
      sd.pathFailAt = null;
      if (m.setPath(sd, w.x, w.z)) return true;
      foe.__tcApproach = null;    /* a cached cell that cannot be walked is no approach at all */
    }
    const cands = [];
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (!dx && !dz) continue;
        const nx = cx + dx, nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= GRID || nz >= GRID) continue;
        const i = nz * GRID + nx;
        if (!grid.isPassable(i)) continue;
        const w = cellCenter(nx, nz);
        /* the block's FACE cells first (a man in the cell beside the
         * block stands 4.0 paces from its centre — inside the swing
         * reach), then its edge cells (archers work from these), then
         * the ring beyond; within a tier, the side the soldier stands
         * on wins. A cell ordered by the soldier's approach alone can
         * sit at Chebyshev 2 — 8.9 paces out — where tickFight can
         * neither swing nor path, and the soldier shuffles forever. */
        const cheb = Math.max(Math.abs(dx), Math.abs(dz));
        const man = Math.abs(dx) + Math.abs(dz);
        cands.push({ i, x: w.x, z: w.z, cheb, man, d: (w.x - sd.x) * (w.x - sd.x) + (w.z - sd.z) * (w.z - sd.z) });
      }
    }
    cands.sort((a, b) => (a.cheb - b.cheb) || (a.man - b.man) || (a.d - b.d));
    for (const cand of cands) {
      if (!charge()) break;
      sd.pathFailAt = null;
      if (m.setPath(sd, cand.x, cand.z)) {
        foe.__tcApproach = cand.i;
        return true;
      }
    }
    return false;
  }

  /* ------------------------------------------------------------------ *
   * 7. Interaction (placement controller) patches
   * ------------------------------------------------------------------ */
  const listenerCleanups = [];

  function ensurePreview() {
    if (state.preview) return state.preview;
    const T = state.three;
    const root = new T.Group();
    root.name = 'tcWallPreview';
    const mat = new T.BasicMaterial({
      color: COLOR_OK, transparent: true, opacity: 0.5, depthWrite: false, side: 2,
    });
    /* v2.5 — the drag line refuses some cells (uphill ground, water, the
     * law); those ghosts wear the game's own red while the rest stay green */
    const badMat = new T.BasicMaterial({
      color: COLOR_BAD, transparent: true, opacity: 0.4, depthWrite: false, side: 2,
    });
    state.interaction.ghostRoot.add(root);
    state.preview = { root, mat, badMat, meshes: [] };
    return state.preview;
  }

  function clearPreviewMeshes() {
    const p = state.preview;
    if (!p) return;
    for (const m of p.meshes) p.root.remove(m);
    p.meshes.length = 0;
  }

  /* cached preview skirts — terrain is static, so per-(cell, level) caches
   * make hover refreshes cheap; bounded and cleared when it grows too big.
   * The seed matches the one buildSkirtFor uses for the placed block, so
   * the hovered footing is EXACTLY the one that gets built (WYSIWYG). */
  function skirtForPreview(cell, level, bottom) {
    const key = `p:${cell}:${level}:${bottom ? 1 : 0}`;
    let g = state.skirtCache.get(key);
    if (g === undefined) {
      if (state.skirtCache.size > 96) clearGeoCache(state.skirtCache);
      const cx = cell % GRID, cz = Math.floor(cell / GRID);
      const c = cellCenter(cx, cz);
      try {
        g = buildSkirtGeometry(c.x, bottomOf(level), c.z, hashId(`skirt:${cell}:${level}`), bottom) || null;
      } catch (err) { g = null; }
      if (g) { try { g.__tcRealDispose = g.dispose; } catch (err) {} g.dispose = function () {}; }
      state.skirtCache.set(key, g);
    }
    return g;
  }

  function updatePreview(plan) {
    const p = ensurePreview();
    clearPreviewMeshes();
    const T = state.three;
    const variant = plan.cubes.length ? hashId('preview') % 4 : 0;
    /* the tower's own turret rides the preview — no cube ghost, no footing */
    const towerGeo = plan.type === 'walltower' ? buildWallTowerGeometry(0) : null;
    /* v2.5 — a plan may carry a whole COLUMN (the fitted side-fill): a
     * cube wears the topmost cap only when nothing PLANNED and nothing
     * STANDING sits above it, and the footing rides the column's lowest
     * planned cube alone (not every cube of the stack) */
    const plannedFor = new Map();
    if (!towerGeo) {
      for (const cube of plan.cubes) {
        let a = plannedFor.get(cube.cell);
        if (!a) { a = { levels: new Set(), lowest: cube.level }; plannedFor.set(cube.cell, a); }
        a.levels.add(cube.level);
        if (cube.level < a.lowest) a.lowest = cube.level;
      }
    }
    for (const cube of plan.cubes) {
      const cx = cube.cell % GRID, cz = Math.floor(cube.cell / GRID);
      const c = cellCenter(cx, cz);
      const col = state.columns.get(cube.cell);
      const planned = plannedFor.get(cube.cell);
      const above = towerGeo ? false
        : !!(planned && planned.levels.has(cube.level + 1)) || !!(col && col.cubes.has(cube.level + 1));
      const geo = towerGeo || cubeGeometry(plan.type, variant, !above);
      const mesh = new T.Mesh(geo, p.mat);
      mesh.position.set(c.x, bottomOf(cube.level), c.z);
      mesh.renderOrder = 2;
      p.root.add(mesh);
      p.meshes.push(mesh);
      /* v2.4 — the tower's reach: a terrain-following ring circles the
       * ghost at the range its archers will command from THIS height
       * (23 paces + 3 per block beneath the planned slot) */
      if (towerGeo) {
        let beneath = 0;
        if (col) for (const L of col.cubes.keys()) if (L < cube.level) beneath++;
        const ring = rangeRingGeometry(cube.cell, TOWER_BASE_RANGE + TOWER_RANGE_PER_LEVEL * beneath);
        if (ring) {
          const rm = new T.Mesh(ring, rangeRingMaterial());
          rm.renderOrder = 3;
          p.root.add(rm);
          p.meshes.push(rm);
        }
      }
      /* the house stones under the block — the preview IS the final result,
       * footing included (also when replacing the base cube of a column);
       * a wall tower needs no footing — the wall beneath it is its footing */
      const lowestPlanned = !planned || planned.lowest === cube.level;
      const bottom = !towerGeo
        && ((!col || col.cubes.size === 0) ? lowestPlanned : colBase(col) === cube.level);
      const skirt = bottom ? skirtForPreview(cube.cell, cube.level, true) : null;
      if (skirt) {
        const sm = new T.Mesh(skirt, p.mat);
        sm.position.set(c.x, bottomOf(cube.level), c.z);
        sm.renderOrder = 2;
        p.root.add(sm);
        p.meshes.push(sm);
      }
    }
    p.mat.color.setHex(plan.ok ? COLOR_OK : COLOR_BAD);
    p.mat.opacity = plan.ok ? 0.55 : 0.4;
  }

  /* the dragged line's own ghost (v2.5): every column the release would
   * raise, green where it builds (footing under its lowest block), and a
   * red marker cube at the line's level over every cell the ground or
   * the law refuses — what you see is what the release will lay. Long
   * lines degrade gracefully: past the cube budget only each column's
   * top block is ghosted, and the red markers keep their own budget. */
  function updateDragPreview(plan) {
    const p = ensurePreview();
    clearPreviewMeshes();
    const T = state.three;
    const variant = hashId('preview') % 4;
    /* group the valid cubes per cell, levels ascending */
    const byCell = new Map();
    for (const cube of plan.cubes) {
      let a = byCell.get(cube.cell);
      if (!a) { a = []; byCell.set(cube.cell, a); }
      a.push(cube.level);
    }
    let budget = DRAG_PREVIEW_CUBES;
    const topsOnly = plan.cubes.length > budget;
    for (const [cell, levels] of byCell) {
      levels.sort((a, b) => a - b);
      const cx = cell % GRID, cz = Math.floor(cell / GRID);
      const c = cellCenter(cx, cz);
      const col = state.columns.get(cell);
      for (let i = 0; i < levels.length; i++) {
        if (topsOnly && i < levels.length - 1) continue;      // the top block carries the line
        if (budget-- <= 0) break;
        const L = levels[i];
        const above = (i < levels.length - 1) || !!(col && col.cubes.has(L + 1));
        const geo = cubeGeometry(plan.type, variant, !above);
        const mesh = new T.Mesh(geo, p.mat);
        mesh.position.set(c.x, bottomOf(L), c.z);
        mesh.renderOrder = 2;
        p.root.add(mesh);
        p.meshes.push(mesh);
        if (i === 0 && (!col || col.cubes.size === 0 || colBase(col) === L)) {
          const skirt = skirtForPreview(cell, L, true);
          if (skirt) {
            const sm = new T.Mesh(skirt, p.mat);
            sm.position.set(c.x, bottomOf(L), c.z);
            sm.renderOrder = 2;
            p.root.add(sm);
            p.meshes.push(sm);
          }
        }
      }
    }
    /* refused cells — one red ghost at the line's own level */
    let redBudget = DRAG_PREVIEW_RED;
    for (const entry of plan.columns) {
      if (entry.ok || redBudget-- <= 0) continue;
      const cx = entry.cell % GRID, cz = Math.floor(entry.cell / GRID);
      const c = cellCenter(cx, cz);
      const geo = cubeGeometry(plan.type, variant, true);
      const mesh = new T.Mesh(geo, p.badMat);
      mesh.position.set(c.x, bottomOf(plan.topLevel), c.z);
      mesh.renderOrder = 2;
      p.root.add(mesh);
      p.meshes.push(mesh);
    }
    p.mat.color.setHex(plan.ok ? COLOR_OK : COLOR_BAD);
    p.mat.opacity = plan.ok ? 0.55 : 0.4;
  }

  /* ---- the archer's reach — a terrain-following range ring (v2.4) ------- *
   * The same soft green strip the game draws for every aura building's
   * radius (56 segments, a 0.14-wide band lifted 0.3 above the ground,
   * following the terrain), drawn at the wall tower's true range. Cached
   * per (cell, radius) — terrain is static, so hover refreshes are free. */
  let rangeRingMat = null;
  function rangeRingMaterial() {
    if (!rangeRingMat) {
      try {
        rangeRingMat = new state.three.BasicMaterial({
          color: 0x9fd9a0, transparent: true, opacity: 0.4, depthWrite: false, side: 2,
        });
      } catch (err) { rangeRingMat = null; }
    }
    return rangeRingMat;
  }

  function rangeRingGeometry(cell, radius) {
    if (radius == null || radius <= 0) return null;
    const key = `ring:${cell}:${radius}`;
    let g = state.ringCache.get(key);
    if (g !== undefined) return g;
    const hAt = state.engine && typeof state.engine.heightAt === 'function' ? state.engine.heightAt : null;
    if (!hAt) return null;
    const cx = cell % GRID, cz = Math.floor(cell / GRID);
    const c = cellCenter(cx, cz);
    const B = builder();
    const SEG = 56, w = 0.14, lift = 0.3;
    let prev = null;
    for (let s = 0; s <= SEG; s++) {
      const a = s / SEG * Math.PI * 2;
      const xi = c.x + Math.cos(a) * (radius - w), zi = c.z + Math.sin(a) * (radius - w);
      const xo = c.x + Math.cos(a) * (radius + w), zo = c.z + Math.sin(a) * (radius + w);
      const cur = { xi, yi: hAt(xi, zi) + lift, zi, xo, yo: hAt(xo, zo) + lift, zo };
      if (prev) {
        B.quad(prev.xi, prev.yi, prev.zi, prev.xo, prev.yo, prev.zo,
          cur.xo, cur.yo, cur.zo, cur.xi, cur.yi, cur.zi, 0, 1, 0, 1, 1, 1);
      }
      prev = cur;
    }
    g = B.build(state.three);
    try { g.__tcRealDispose = g.dispose; } catch (err) {}
    g.dispose = function () {};
    if (state.ringCache.size > 64) clearGeoCache(state.ringCache);
    state.ringCache.set(key, g);
    return g;
  }

  function hidePreview() { if (state.preview) clearPreviewMeshes(); }

  /* v2.6.1 — THE HONEST CACHE: the preview caches once dropped their
   * BufferGeometries on eviction without ever freeing the WebGL buffers
   * behind them (dispose had been no-op'd so the ghost pipeline could
   * not kill a shared skirt) — a long session with many deep plinths
   * banked GPU memory it never saw again. Eviction now pays the real
   * dispose; if a live preview still holds one, the renderer simply
   * re-uploads it on its next frame, exactly as three.js is built to. */
  function clearGeoCache(cache) {
    for (const g of cache.values()) {
      try { if (g && g.__tcRealDispose) g.__tcRealDispose(); else if (g && g.dispose) g.dispose(); } catch (err) {}
    }
    cache.clear();
  }

  const HINT = {
    wood_wall: 'BUILD WOOD WALL — click lays a column fitted to the ground (a side click raises the neighbour to that level, as many blocks as the ground can carry); hold and drag to draw a level line — downhill columns grow as tall as the hill allows, uphill ground shows red — up to six high',
    stone_wall: 'BUILD STONE WALL — click lays a column fitted to the ground; hold and drag to draw a level line (downhill columns grow as tall as the hill allows, uphill ground shows red) — building over timber replaces it, up to six high',
    walltower: 'BUILD WALL TOWER — click any block of a standing wall (wood or stone) and archers take the windows of the timber turret — the green ring shows how far their arrows reach, and it grows with every block of wall beneath',
  };

  function patchInteraction(interaction) {
    /* 7a. setBuildMode — recognise the wall tools and enter the game's own
     * "wall" mode (ESC / right-click / mode transitions all keep working).
     * v2.3: the Wall Tower joins them — the engine's generic build path
     * would try to ghost a type its geometry switch has never heard of. */
    const origSet = interaction.setBuildMode.bind(interaction);
    interaction.setBuildMode = function (e) {
      if (e === 'wood_wall' || e === 'stone_wall' || e === 'walltower') {
        this.clearGhost(); this.clearCutDrag(); this.clearWallDrag();
        this.roadAnchor = null; this.roadDragCells = [];
        try { this.opts.roadRender.clearPreview(); } catch (err) {}
        this.opts.cameraCtl.panEnabled = true;
        this.wallType = e; this.boatType = null; this.buildType = null;
        this.mode = 'wall'; this.rot = 0;
        this.__tcWallAnchor = null; this.__tcWallDragPlan = null; this.__tcWallDragKey = '';
        hidePreview();
        this.emitGhost(true, true, HINT[e]);
        return;
      }
      if (this.mode === 'wall') {
        this.__tcWallAnchor = null; this.__tcWallDragPlan = null; this.__tcWallDragKey = '';
        hidePreview();
      }
      return origSet(e);
    };

    /* 7b. hover preview — the exact block (with its stone footing) that the
     * next click will place, coloured by plan validity. */
    interaction.refreshWallHoverGhost = function () {
      if (this.mode !== 'wall' || !this.wallType) return;
      let plan;
      try { plan = planAtPointer(this.wallType); }
      catch (err) { plan = { ok: false, reason: '', cubes: [], kind: 'none', type: this.wallType }; }
      if (!plan.cubes || plan.cubes.length === 0) {
        hidePreview(); this.ghostRoot.visible = false;
        this.emitGhost(false, false, '');
        return;
      }
      try { updatePreview(plan); } catch (err) {}
      this.ghostRoot.visible = true;
      this.emitGhost(true, plan.ok, plan.ok ? HINT[this.wallType] : plan.reason, plan.cubes.length);
    };

    /* 7c. drag update — THE LEVEL LINE (v2.5): while the hand drags, every
     * cell under the line raises a column whose top stands at the level the
     * drag began at; the ghost shows the whole line (green where it builds,
     * red where the ground or the law refuses) and the info bar carries the
     * line's true block count and cost. A wall tower (no line of its own)
     * and a hand that is not dragging keep the hover ghost. */
    interaction.updateWallDrag = function (ground) {
      if (this.mode !== 'wall' || !this.wallType) return;
      if (this.wallType === 'walltower' || !this.dragging
          || this.wallAnchorCell == null || !this.__tcWallAnchor || !ground) {
        this.refreshWallHoverGhost();
        return;
      }
      try {
        const anchor = this.__tcWallAnchor;
        const cc = cellOf(ground.x, ground.z);
        if (!inBounds(cc.cx, cc.cz)) return;               // off the isle — keep the last line
        const cursorCell = cellIndex(cc.cx, cc.cz);
        const key = `${anchor.cell}:${anchor.level}:${cursorCell}`;
        if (key !== this.__tcWallDragKey) {
          this.__tcWallDragKey = key;
          this.__tcWallDragPlan = planDragLine(this.wallType, anchor, cursorCell);
          try { updateDragPreview(this.__tcWallDragPlan); } catch (err) {}
        }
        const plan = this.__tcWallDragPlan;
        if (!plan) { this.refreshWallHoverGhost(); return; }
        /* affordability rides the live stores, not the drag key */
        const n = plan.cubes.length;
        const afford = n > 0 && affordable(this.wallType, n);
        plan.ok = afford;
        if (n > 0 && !afford) plan.reason = 'Not enough materials for the whole line';
        if (state.preview) {
          state.preview.mat.color.setHex(afford ? COLOR_OK : COLOR_BAD);
          state.preview.mat.opacity = afford ? 0.55 : 0.4;
        }
        const cost = COSTS[this.wallType] || {};
        const costStr = n > 0
          ? `${n * (cost.wood || 0)} wood${(cost.stone || 0) > 0 ? ` + ${n * cost.stone} stone` : ''}`
          : '';
        this.ghostRoot.visible = true;
        this.emitGhost(true, afford,
          n === 0
            ? (plan.reason || 'No wall can stand along that line \u2014 open ground only')
            : afford
              ? `${n} wall block${n === 1 ? '' : 's'}${plan.blocked ? ` \u00b7 ${plan.blocked} spot${plan.blocked === 1 ? '' : 's'} refused` : ''} \u00b7 ${costStr} \u2014 release to build`
              : plan.reason,
          n);
      } catch (err) {
        this.refreshWallHoverGhost();
      }
    };

    /* 7d. commit — release the line (a drag of seven pixels or more) or
     * place the click's own single plan: a still click keeps its exact
     * meaning (a fitted column on a side, a stack on a top, a fresh block
     * on the ground, stone over timber), while a drag lays every column
     * the ghost promised — the engine's own pipeline, block by block. */
    interaction.commitWallDrag = function () {
      this.opts.cameraCtl.panEnabled = true;
      const type = this.wallType;
      const dragPlan = this.__tcWallDragPlan || null;
      const down = this.__tcDownAt || null, up = this.__tcUpAt || null;
      this.clearWallDrag();
      this.__tcWallAnchor = null; this.__tcWallDragPlan = null; this.__tcWallDragKey = '';
      this.__tcDownAt = null; this.__tcUpAt = null;
      if (!type) return;
      const moved = !!(down && up && Math.hypot(up.x - down.x, up.y - down.y) >= 7);
      let plan = null;
      if (moved && dragPlan && dragPlan.kind === 'drag' && dragPlan.type === type) plan = dragPlan;
      if (!plan) plan = planAtPointer(type);
      this.sim.__tcWallPlan = plan;
      /* v2.6 — THE PATIENT HAND: a click places in the same breath it
       * always had; a long line stakes itself out a few columns a frame
       * (the first slice lands with the release itself), and its toast —
       * the very same words — is spoken when the last stone is marked,
       * with the line's true final counts. */
      const toastResult = (rr) => {
        if (rr.placed > 0) {
          this.opts.onToast?.(plan.kind === 'replace'
            ? 'The palisade comes down \u2014 stone rises in its place'
            : plan.kind === 'walltower'
              ? 'Archers take the battlements \u2014 the wall tower is marked for building'
              : rr.skipped > 0
                ? `${rr.placed} of ${plan.cubes.length} wall blocks marked \u2014 the rest were blocked or short of materials`
                : `${rr.placed} wall block${rr.placed === 1 ? '' : 's'} marked \u2014 builders will gather materials`);
        } else {
          this.opts.onToast?.(plan.reason || 'No wall can stand here \u2014 open ground only');
        }
      };
      const r = placeWallPlan(plan, 0, (rr) => toastResult(rr));
      if (!r.pending) toastResult(r);
      this.emitGhost(true, true, HINT[type]);
      this.refreshWallHoverGhost();
    };

    /* 7e. ghost info bar — scale the shown cost with the planned block count */
    const origEmit = interaction.emitGhost.bind(interaction);
    interaction.emitGhost = function (active, ok, reason, tiles, impact) {
      origEmit(active, ok, reason, tiles, impact);
      try {
        if (this.mode === 'wall' && this.wallType && tiles > 1 && this._ghostPending && this._ghostPending.cost) {
          const c = this._ghostPending.cost;
          const base = COSTS[this.wallType] || {};
          for (const k of Object.keys(c)) c[k] = (base[k] || 0) * tiles;
        }
      } catch (err) {}
    };

    /* 7e'. v2.5.1 — THE HONEST GHOST for gates, gatehouses and watch towers.
     * The engine's placing ghost wears its own dormant recipes: a gate whose
     * foundation pads stay fixed to the map grid while the hand turns it,
     * a watch tower whose ladder floats embedded in the stone. The ghost now
     * shows exactly what the masons will raise — the same rebuilt bodies,
     * the same turned pads, the same standing ladder. */
    if (typeof interaction.buildGhost === 'function') {
      const origBuildGhost = interaction.buildGhost.bind(interaction);
      interaction.buildGhost = function (type, predictedId) {
        origBuildGhost(type, predictedId);
        try {
          if (!this.ghost || !this.ghost.geometry) return;
          let geo = null;
          if (type === 'gate' || type === 'gatehouse') geo = ghostGateGeometry(type, this);
          else if (type === 'watchtower') geo = ghostWatchtowerGeometry(this);
          if (geo) {
            try { this.ghost.geometry.dispose(); } catch (err) {}
            this.ghost.geometry = geo;
          }
        } catch (err) { /* the engine's own ghost stands if ours fails */ }
      };
    }

    /* 7f. fresh pointer position at down/up + immediate preview refresh on
     * move (capture phase so we run before the game's own handlers).
     * v2.5 — the DOWN also reads the drag anchor (the face under the hand
     * decides the level the line will run at), and the MOVE feeds the drag
     * line directly, unthrottled, when a wall drag is under way. */
    const dom = interaction.dom;
    const onDownUp = (e) => {
      if (interaction.disposed) return;
      if (interaction.mode === 'wall' && interaction.wallType && e.button === 0) {
        try { interaction.updateNdc(e); } catch (err) {}
        if (e.type === 'pointerdown' && interaction.wallType !== 'walltower') {
          /* v2.6.1 — a fresh press means a fresh question: a plan stashed
           * by an earlier click must never be replayed by the engine's
           * own still-click path. */
          if (interaction.sim && interaction.sim.__tcWallPlan) interaction.sim.__tcWallPlan = null;
          try {
            interaction.__tcWallAnchor = resolveDragAnchor(raycastWorld());
          } catch (err) { interaction.__tcWallAnchor = null; }
          interaction.__tcWallDragPlan = null;
          interaction.__tcWallDragKey = '';
          interaction.__tcDownAt = { x: e.clientX, y: e.clientY };
        }
      }
    };
    /* the release's own reach — window-capture runs BEFORE the game's own
     * pointerup handler (listener order at the canvas would put the game
     * first), so the final line, the fresh NDC and the release coordinates
     * are already in hand when the commit reads them: the same guarantee
     * the road tool's "final reach" gives its runs, at any frame rate. */
    const onUpCapture = (e) => {
      if (interaction.disposed) return;
      if (interaction.mode === 'wall' && interaction.wallType
          && interaction.wallType !== 'walltower'
          && interaction.dragging && interaction.wallAnchorCell != null) {
        try {
          interaction.updateNdc(e);
          interaction.__tcUpAt = { x: e.clientX, y: e.clientY };
          const g = interaction.pickGroundNdc ? interaction.pickGroundNdc() : null;
          if (g) interaction.updateWallDrag(g);
        } catch (err) {}
      }
    };
    window.addEventListener('pointerup', onUpCapture, true);
    window.addEventListener('pointercancel', onUpCapture, true);
    /* gate ghost follows the wall line — the engine builds the ghost once
     * per mode entry, so without this the posts would not turn to face the
     * wall the pointer walks along. Rebuild only when the neighbouring
     * wall pattern actually changes. */
    const gateConnSig = (cx, cz) => {
      let s = '';
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const col = inBounds(cx + dx, cz + dz) ? state.columns.get(cellIndex(cx + dx, cz + dz)) : null;
        s += col && col.cubes.size > 0 ? 1 : 0;
      }
      return s;
    };
    /* v2.6.1 — THE FRAMED HAND: the hover and drag branches ran on every
     * pointermove (a 1000 Hz mouse asked a thousand placement questions a
     * second at full world cost). The engine paces its own pointer work
     * to the frame; the wall tool now does too — the latest event is kept
     * and answered once per frame. */
    let movePending = null, moveRaf = 0;
    const pumpMove = () => {
      moveRaf = 0;
      const e = movePending;
      movePending = null;
      if (!e || interaction.disposed) return;
      if (interaction.mode === 'wall' && interaction.wallType) {
        try {
          interaction.updateNdc(e);
          if (interaction.dragging && interaction.wallAnchorCell != null
              && interaction.wallType !== 'walltower') {
            /* the line follows the hand the instant it crosses a cell */
            const g = interaction.pickGroundNdc ? interaction.pickGroundNdc() : null;
            if (g) interaction.updateWallDrag(g);
          } else {
            interaction.refreshWallHoverGhost();
          }
        } catch (err) {}
      } else if (interaction.mode === 'build' && isGateType(interaction.buildType)) {
        try {
          interaction.updateNdc(e);
          const g = interaction.pickGroundNdc ? interaction.pickGroundNdc() : null;
          if (g) {
            const c = cellOf(g.x, g.z);
            if (inBounds(c.cx, c.cz)) {
              const sig = gateConnSig(c.cx, c.cz);
              if (sig !== interaction.__tcGateSig) {
                interaction.__tcGateSig = sig;
                interaction.buildGhost(interaction.buildType);   // posts turn to the wall
              }
            }
          }
        } catch (err) {}
      }
    };
    const onMove = (e) => {
      movePending = e;
      if (!moveRaf) moveRaf = requestAnimationFrame(pumpMove);
    };
    dom.addEventListener('pointerdown', onDownUp, true);
    dom.addEventListener('pointerup', onDownUp, true);
    dom.addEventListener('pointermove', onMove, true);
    listenerCleanups.push(() => {
      dom.removeEventListener('pointerdown', onDownUp, true);
      dom.removeEventListener('pointerup', onDownUp, true);
      dom.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', onUpCapture, true);
      window.removeEventListener('pointercancel', onUpCapture, true);
      if (moveRaf) { cancelAnimationFrame(moveRaf); moveRaf = 0; }
      movePending = null;
    });

    /* 7g. click a standing gate to raise or drop its portcullis — the
     * Kingdoms-and-Castles gesture. Selection still happens exactly as the
     * game intends (the info panel shows the gate's integrity); the toggle
     * rides along on the same click. */
    const origPickSelect = interaction.pickSelect.bind(interaction);
    interaction.pickSelect = function () {
      const r = origPickSelect();
      try {
        if (this.mode === 'normal' && this.sim && this.sim.wallAt) {
          const g = this.pickGroundNdc ? this.pickGroundNdc() : null;
          if (g) {
            const c = this.sim.snapCell(g.x, g.z);
            if (c && Number.isFinite(c.cx) && Number.isFinite(c.cz)) {
              const w = this.sim.wallAt.get(c.cz * GRID + c.cx);
              if (w && isGateType(w.type) && w.state === 'complete') {
                const res = this.sim.toggleGate(w.id);
                if (res && res.ok) this.opts.onToast?.(res.reason);
              }
            }
          }
        }
      } catch (err) { /* clicking never breaks */ }
      return r;
    };
  }

  /* ------------------------------------------------------------------ *
   * 8. Renderer patches (cube geometry + stone footing per entry)
   * ------------------------------------------------------------------ */
  function hasCubeAbove(b) {
    const col = state.columns.get(cellIndex(b.cx, b.cz));
    return !!(col && col.cubes.has(levelOf(b) + 1));
  }

  /* the footing rides in the entry's own "base" slot, so the game's bake
   * pipeline merges it with the body into one static mesh — exactly how
   * house plinths behave */
  function buildSkirtFor(b) {
    const cell = cellIndex(b.cx, b.cz);
    const col = state.columns.get(cell);
    const lvl = levelOf(b);
    const bottom = !col || col.cubes.size === 0 || colBase(col) === lvl;
    if (!bottom) return null;
    try {
      /* seeded by the slot itself so the placed plinth is identical to the
       * one the hover preview showed (true WYSIWYG, and stable on rebakes) */
      return buildSkirtGeometry(b.x, b.y, b.z, hashId(`skirt:${cell}:${lvl}`), true);
    } catch (err) { return null; }
  }

  /* ------------------------------------------------------------------ *
   * 8a'. v2.6 — THE SET STONE: one road for the cube dress. Swaps an
   * entry's engine-drawn geometry for the wall-cube geometry and its
   * house stones — used both by createEntry (fresh entries, same
   * frame as always) and by the Gentle Dawn (restored entries, a few
   * a frame behind the load veil). Marks the entry with its true
   * connKey so no resync ever re-raises a healed wall again.
   * ------------------------------------------------------------------ */
  function dressWallEntry(entry, b) {
    const variant = hashId(b.id) % 4;
    const geo = cubeGeometry(b.type, variant, !hasCubeAbove(b));
    try { entry.base.geometry.dispose(); } catch (err) {}
    try { entry.roof.geometry.dispose(); } catch (err) {}
    try { entry.body.geometry.dispose(); } catch (err) {}
    entry.base.geometry = blankGeometry();
    entry.roof.geometry = blankGeometry();
    entry.body.geometry = geo;
    const skirt = buildSkirtFor(b);
    if (skirt) entry.base.geometry = skirt;
    if (typeof entry.connKey === 'string') {
      entry.connKey = `cube:${hasCubeAbove(b) ? 'c' : 't'}`;
    }
  }

  /* v2.6 — THE GENTLE DAWN: wall entries the ENGINE drew before this
   * mod's patch landed (they carry the engine's own connKey format)
   * are mended a few a frame — the same cube geometry and house
   * stones the wrapped createEntry would raise — until the whole line
   * wears its true face. No version bump, no resync: unbaked entries
   * are dressed in place, and each is marked with its true connKey so
   * the engine's own resync never touches a healed wall again.
   * v2.6.1 — an entry the engine has already BAKED cannot be re-dressed
   * in place (its base/body/roof meshes were detached when the bake
   * merged them); it is rebuilt through the wrapped createEntry
   * instead, still a few a frame, and — critically — it is NOT marked
   * healed until it truly is, so no wall is ever left wearing the
   * engine's face behind a 'cube:' key. */
  const dawn = { list: null, sim: null };

  function beginDawnHeal() {
    dawn.list = null;
    dawn.sim = state.sim;
    if (!state.sim || !state.buildingRender) return;
    try {
      const ids = [];
      for (const [id, e] of state.buildingRender.entries) {
        const b = e && e.building;
        if (b && isWallType(b.type)
            && typeof e.connKey === 'string' && e.connKey.indexOf('cube:') !== 0) {
          ids.push(id);
        }
      }
      dawn.list = ids;
    } catch (err) { dawn.list = null; }
  }

  function drainDawnHeal() {
    if (!dawn.list) return;
    const br = state.buildingRender;
    if (!br || dawn.sim !== state.sim) { dawn.list = null; return; }
    const t0 = performance.now();
    let n = 0;
    while (dawn.list.length && (n < 2 || performance.now() - t0 < 30)) {
      const id = dawn.list.shift();
      const e = br.entries.get(id);
      if (!e || !e.building) continue;
      try {
        if (e.baked) {
          /* v2.6.1 — baked by the engine before the patch: rebuild it
           * whole through the wrapped createEntry (the batch layer
           * releases and re-absorbs its bed records on its own clock). */
          const b = e.building;
          br.disposeEntry(e);
          br.entries.delete(id);
          const fresh = br.createEntry(b);
          br.entries.set(id, fresh);
        } else {
          dressWallEntry(e, e.building);
        }
        n++;
      } catch (err) {}
    }
    if (!dawn.list.length) dawn.list = null;
  }

  /* v2.6.1 — THE QUIET MEND: church, chapel, wall tower, gate, gatehouse
   * and watch tower entries the engine raised before this patch landed
   * are rebuilt a few a frame through the wrapped createEntry. The old
   * cure disposed them all and bumped the building version — and that
   * bump's resync re-raised not just the handful but EVERY wall whose
   * connKey format the patch had changed, all in one frame: a thousand-
   * wall world froze its own load for tens of seconds (ten thousand,
   * for minutes). The mend keeps its own queue; no bump, no resync. */
  const mend = { list: null, br: null };

  function drainMendQueue() {
    if (!mend.list) return;
    const br = mend.br;
    if (!br || br !== state.buildingRender || !br.entries) { mend.list = null; return; }
    const t0 = performance.now();
    let n = 0;
    while (mend.list.length && (n < 1 || performance.now() - t0 < 10)) {
      const id = mend.list.shift();
      const b = br.sim ? br.sim.buildings.get(id) : null;
      if (!b) continue;
      try {
        const old = br.entries.get(id);
        if (old) { br.disposeEntry(old); br.entries.delete(id); }
        const fresh = br.createEntry(b);
        br.entries.set(id, fresh);
        n++;
      } catch (err) {}
    }
    if (!mend.list.length) mend.list = null;
  }

  /* v2.6 — THE WARM STONES: the sixteen cube variants are minted one a
   * frame as the renderer is patched, so the first line drawn in a
   * fresh realm stakes itself out warm. */
  const prewarm = { list: null, three: null };

  function beginPrewarm() {
    prewarm.list = null;
    prewarm.three = state.three;
    if (!state.three) return;
    const list = [];
    for (const t of ['stone_wall', 'wood_wall']) {
      for (let v = 0; v < 4; v++) { list.push([t, v, true]); list.push([t, v, false]); }
    }
    prewarm.list = list;
  }

  function drainPrewarm() {
    if (!prewarm.list || prewarm.three !== state.three) { prewarm.list = null; return; }
    const item = prewarm.list.shift();
    if (!item) { prewarm.list = null; return; }
    try { cubeGeometry(item[0], item[1], item[2]); } catch (err) {}
  }

  function patchRenderer(buildingRender) {
    /* 8a. connKey — cubes never change shape with neighbours; the key only
     * flips between "topmost" and "continuation" cap variants. */
    const origConnKey = buildingRender.connKey.bind(buildingRender);
    buildingRender.connKey = function (b) {
      if (!isWallType(b.type)) return origConnKey(b);
      return `cube:${hasCubeAbove(b) ? 'c' : 't'}`;
    };

    /* 8b. createEntry — swap the (legacy) wall segment geometry for the
     * wall-cube geometry and hang the house-stone plinth in the base slot.
     * Everything else (materials, construction grow-in, material piles,
     * selection, baking) is the game's own machinery.
     * v2.3 — the mason's bench rides the same hook: the gatehouse's gatehead
     * is rebuilt true (arch spanning the passage, grate narrowed into its
     * wall-grooves), the church and chapel are made whole (end walls,
     * gables, roofs turned to run along their naves), and wall towers — a
     * type the engine's switch knows nothing of — get entries of their own. */
    const origCreateEntry = buildingRender.createEntry.bind(buildingRender);
    buildingRender.createEntry = function (b) {
      if (b && b.type === 'walltower') {
        try { return buildWallTowerEntry(this, b); } catch (err) {
          console.warn('[tc_walls] wall-tower entry failed', err);
        }
      }
      const entry = origCreateEntry(b);
      try {
        if (isWallType(b.type)) {
          try { dressWallEntry(entry, b); } catch (err) { console.warn('[tc_walls] wall dress failed', err); }
        } else if (b.type === 'gate') {
          /* v2.3.1 — the timber gate's gatehead rebuilt by the mason's bench:
          * posts bonded along the wall line, arch on both faces, head wall
          * hiding the raised grate (the grate itself stays the game's own).
          * v2.5.1 — the foundations and threshold are ours now too, laid in
          * the gatehead's own frame and TURNED WITH IT: the engine's pads
          * stayed fixed to the map grid while the gate turned (the user's
          * report: "the floors under the pillars stay fixed"). */
          try { entry.body.geometry.dispose(); } catch (err) {}
          entry.body.geometry = buildGateBody(b);
          const gbase = buildGateBase(b, 'gate');
          if (gbase) {
            try { entry.base.geometry.dispose(); } catch (err) {}
            entry.base.geometry = gbase;
          }
        } else if (b.type === 'gatehouse') {
          /* the rebuilt gatehead — towers, arch spanning the passage on both
           * faces, symmetric slits, quoined stubs (portcullis and flags stay
           * the game's own). v2.5.1 — foundations and threshold turned with
           * the gatehead, exactly as the gate's above. */
          try { entry.body.geometry.dispose(); } catch (err) {}
          entry.body.geometry = buildGatehouseBody(b);
          const gbase = buildGateBase(b, 'gatehouse');
          if (gbase) {
            try { entry.base.geometry.dispose(); } catch (err) {}
            entry.base.geometry = gbase;
          }
          /* the engine's gatehouse portcullis is sized for the timber gate's
           * wider passage; narrowed to .76 it rides in grooves in the tower
           * flanks, clear of every stone the masons raised */
          if (entry.portcullis) entry.portcullis.scale.x = 0.76;
        } else if (b.type === 'watchtower') {
          /* v2.5.1 — THE LADDER STANDS TRUE. The engine's ladder floated
           * embedded in the shaft (foot 2.5 paces above the ground, top a
           * pace above the crown) and its slits were buried at the centre.
           * The body is rebuilt whole — ladder outside against the parapet,
           * foot on the ground, top hooked over the walk — and the base
           * (pads, apron, trample) turns with the placing hand's turning,
           * which the engine never applied to the work itself. */
          try { entry.body.geometry.dispose(); } catch (err) {}
          entry.body.geometry = buildWatchtowerBody(b.rot || 0);
          const wbase = buildWatchtowerBase(b);
          if (wbase) {
            try { entry.base.geometry.dispose(); } catch (err) {}
            entry.base.geometry = wbase;
          }
        } else if (b.type === 'church') {
          /* [TC v2.8.2] dispose the engine's originals before the swap — the
             wall/gate branches above already did; the church and chapel used
             to leak one geometry apiece on every entry creation. */
          try { entry.body.geometry.dispose(); } catch (err) {}
          try { entry.roof.geometry.dispose(); } catch (err) {}
          entry.body.geometry = churchBodyFix(entry.body.geometry);
          entry.roof.geometry = buildChurchRoof();
          /* the engine's flag pole floats ~.84 above the true ridge — set
           * its base down onto the nave roofline */
          for (const f of (entry.flags || [])) f.position.y = 5.46;
        } else if (b.type === 'chapel') {
          try { entry.body.geometry.dispose(); } catch (err) {}
          try { entry.roof.geometry.dispose(); } catch (err) {}
          entry.body.geometry = chapelBodyFix(entry.body.geometry);
          entry.roof.geometry = buildChapelRoof();
        }
      } catch (err) {
        console.warn('[tc_walls] createEntry geometry swap failed', err);
      }
      return entry;
    };

    /* 8c. v2.3.1 — portcullis travel re-based. The engine slides the grate
     * a fixed 1.8 between "sealed" (mesh y = -1.8) and "open" (y = 0); with
     * the grate geometry hanging as high as it does, the OPEN position
     * stands a full pace proud of the headwork — a wooden slab floating
     * above the gate. Re-based per type: sealed fills the passage from the
     * ground, open rides fully behind the arch and crown. The easing itself
     * stays the game's own (portT).
     * v2.4 — the same pass raises each timber tower's banner the moment its
     * construction completes (the engine's own grow-in drives everything
     * else; the flag is ours alone). */
    const origUpdate = buildingRender.update.bind(buildingRender);
    buildingRender.update = function (dt) {
      origUpdate(dt);
      try { drainDawnHeal(); } catch (err) { /* never stall the frame */ }
      try { drainMendQueue(); } catch (err) { /* never stall the frame */ }
      try { drainPrewarm(); } catch (err) { /* never stall the frame */ }
      try {
        for (const e of this.entries.values()) {
          const bb = e && e.building;
          if (!e || !bb) continue;
          if (e.__tcFlagPending && bb.state === 'complete') {
            e.__tcFlagPending = false;
            if (e.flag) e.flag.visible = true;        // the banner rises with the finished tower
          }
          if (!e.portcullis) continue;
          if (bb.type !== 'gate' && bb.type !== 'gatehouse') continue;
          const base = bb.type === 'gatehouse' ? -2.06 : -2.01;
          e.portcullis.position.y = base + 1.75 * (e.portT == null ? 1 : e.portT);
        }
      } catch (err) { /* never block the render loop */ }
    };

    /* 8d. v2.4 — a selected wall tower's ring shows its TRUE reach. The
     * engine draws the selection ring from the registry's previewRadius the
     * instant a building is selected, so re-base that value per selection
     * (and whenever cubes stack or fall beneath a selected tower — see
     * syncTowerRangeRing). Deselecting restores the one-block default. */
    const origSetSelected = buildingRender.setSelected.bind(buildingRender);
    buildingRender.setSelected = function (id) {
      try {
        const reg = state.registry;
        if (reg && reg.walltower) {
          let r = TOWER_BASE_RANGE + TOWER_RANGE_PER_LEVEL;   // a one-block wall's tower
          if (id != null && state.sim) {
            const b = state.sim.buildings.get(id);
            if (b && b.type === 'walltower') r = wallTowerRange(b);
          }
          reg.walltower.previewRadius = r;
        }
      } catch (err) { /* the engine's own default still stands */ }
      return origSetSelected(id);
    };

    /* 8e. v2.6.1 — the mended entries must survive a reload, QUIETLY.
     * Entries created before this patch installs keep the ENGINE's
     * geometry: walls and gates heal themselves through the dawn queue
     * (their connKey format changes under our wrap), but church, chapel
     * and wall tower entries are neither walls nor houses, so nothing
     * would ever re-raise them — un-mended churches, engine-default
     * turrets, no banners. They are collected here once per renderer
     * into the QUIET MEND queue and rebuilt a few a frame through the
     * wrapped createEntry above. The old version bump is GONE: it was
     * the freeze (one resync re-raised every wall of a restored realm
     * in a single frame — see C3 of the v5.9.15 audit). */
    try {
      const ids = [];
      for (const [id, e] of [...buildingRender.entries]) {
        const bt = e && e.building && e.building.type;
        if (bt === 'walltower' || bt === 'church' || bt === 'chapel'
          || bt === 'gate' || bt === 'gatehouse' || bt === 'watchtower') {
          ids.push(id);
        }
      }
      if (ids.length) { mend.list = ids; mend.br = buildingRender; }
    } catch (err) { /* entries rebuild naturally on the next version bump */ }
    /* v2.6 — the warm stones and the gentle dawn both start here */
    try { beginPrewarm(); } catch (err) {}
  }

  /* ------------------------------------------------------------------ *
   * 9. Boot / lifecycle — follow the engine across world (re)loads
   * ------------------------------------------------------------------ */
  let lastSim = null, lastInteraction = null, lastRenderer = null;

  function auditColumns() {
    // cheap consistency check: rebuild if the tracked model ever drifts
    const sim = state.sim;
    let n = 0;
    for (const b of sim.buildings.values()) if (isWallType(b.type)) n++;
    let m = 0;
    for (const col of state.columns.values()) m += col.cubes.size;
    if (n !== m) rebuildColumns(sim);
  }

  function ensurePatched() {
    const engine = window.__engine;
    if (!engine || typeof engine.getGameplay !== 'function') return;
    const gp = engine.getGameplay && engine.getGameplay();
    if (!gp || !gp.sim || !gp.interaction || !gp.buildingRender) return;

    if (state.engine !== engine) state.engine = engine;
    const fresh = state.sim !== gp.sim;
    state.sim = gp.sim;
    state.interaction = gp.interaction;
    state.buildingRender = gp.buildingRender;

    if (state.sim !== lastSim) {
      rebuildColumns(state.sim);
      patchSim(state.sim);
      lastSim = state.sim;
      /* v2.2 — resurrect the defence works: registry entries, watch-tower
       * safety aura, Defence-tab tools, whole-save loading, tower volleys */
      injectRegistry(state.sim);
      fixBuildBarCategories(state.registry);           // v2.4 — barracks crash + tab lock
      injectAura(state.sim);
      injectDefenseMenu();
      patchSaveReading();
      patchEngineLoadSave(engine);
      if (state.sim.military) patchMilitary(state.sim.military);
      /* the engine's loadSave rebuilt this sim from a save whose defence
       * works wore the __tc_ prefix — the original restoreFrom could not
       * have applied the wall levels / gate seals, so do it now */
      /* v2.4.2 — THE SAVE OUTLIVES THE FIRST SIM. The engine can rebuild
       * the world a second beat after a load settles (its own remount),
       * and that fresh sim re-grounds every wall cube to the terrain again
       * — stacked blocks would sink back into the hill. The stash now
       * stays alive until a NEW load replaces it, so EVERY fresh sim
       * gets its levels re-snapped and its sealed gates re-sealed; the
       * per-sim __tcRestored flag keeps each application idempotent. */
      if (engine.__tcPendingSave && !state.sim.__tcRestored) {
        /* [TC v2.8.2] the stash used to outlive the match it belonged to: a
           NEW world forged on the same engine instance got the old save's
           level re-snaps and gate seals welded onto its (colliding) building
           ids. Only a save whose world matches the one standing now. */
        const pending = engine.__tcPendingSave;
        const saveSeed = pending && pending.setup && pending.setup.seed;
        const worldSeed = state.sim.world && state.sim.world.seed;
        const belongs = saveSeed === undefined || worldSeed === undefined || saveSeed === worldSeed;
        if (belongs) {
          applyRestoreFixes(state.sim, pending);
        }
        state.sim.__tcRestored = true;
      }
      refreshAllGateTiers(state.sim);
      if (state.preview) { clearPreviewMeshes(); }
      console.info('[tc_walls] simulation patched —', state.columns.size, 'wall columns tracked;'
        + ' gates and watch towers ' + (state.registry ? 'registered' : 'pending'));
    }
    if (state.interaction !== lastInteraction) {
      if (!state.three && !recoverThree()) return;   // meshes not ready yet — retry next tick
      while (listenerCleanups.length) { try { listenerCleanups.pop()(); } catch (err) {} }
      state.preview = null;                          // preview root belongs to the old ghostRoot
      clearGeoCache(state.skirtCache);
      clearGeoCache(state.ringCache);                   // v2.4 — range rings are terrain-bound too
      patchInteraction(state.interaction);
      lastInteraction = state.interaction;
      console.info('[tc_walls] placement controller patched');
    }
    if (state.buildingRender !== lastRenderer) {
      if (!state.three && !recoverThree()) return;
      patchRenderer(state.buildingRender);
      lastRenderer = state.buildingRender;
      /* v2.6 — THE GENTLE DAWN: the heal once bumped the version once
       * and let a single resync re-raise EVERY wall of a restored realm
       * in one frame — a hundred-wall world froze its own load for
       * seconds ("walls load in a very bad way", and every wall
       * "reloaded" at once). v2.6.1: no bump anywhere in the load path
       * any more — the WALLS are mended a few a frame through the dawn
       * queue (rebuilt whole when the engine already baked them), the
       * few special works (churches, gates, towers) through the QUIET
       * MEND queue, and the engine's own resync paces what it raises
       * (v5.9.15 THE PATIENT MASON). The load veil hides the whole
       * ceremony; nothing ever freezes. */
      if (state.sim) beginDawnHeal();
      console.info('[tc_walls] building renderer patched');
    }
    if (fresh || (state.auditTimer++ % 25 === 0)) auditColumns();
    persistWallTowerIcon();                            // v2.3 — wall-tower button icon
    state.booted = true;
  }

  const boot = () => { try { ensurePatched(); } catch (err) { console.warn('[tc_walls]', err); } };
  boot();
  /* v2.6.2 — 150ms UNTIL the first patch lands (a restored world draws its
   * first frames with the engine's own geometry; the sooner this patch
   * lands, the shorter the wrong look ever shows behind the load veil),
   * then the pace relaxes to 600ms for the rest of the session: the tick
   * is a handful of property reads once patched, but 6.7 wakeups a
   * second forever is battery nobody asked for on a portal tab. World
   * changes are still caught within 600ms, same as every other layer. */
  (function pace() {
    const iv = setInterval(function () {
      boot();
      if (state.booted) { clearInterval(iv); setInterval(boot, 600); }
    }, 150);
  })();
  window.addEventListener('load', boot);

  /* ------------------------------------------------------------------ *
   * 10. Debug / test API
   * ------------------------------------------------------------------ */
  window.__tcWalls = {
    get version() { return '2.7.1'; },
    get booted() { return state.booted; },
    get columns() { return state.columns; },
    get registry() { return state.registry; },
    get menuInjected() { return state.menuInjected; },
    get siegeState() {
      const m = state.sim && state.sim.military;
      const tagged = [];
      if (m) for (const sd of m.soldiers.values()) if (sd.__tcSiege) tagged.push({ id: sd.id, st: sd.state, tgt: sd.targetRef });
      return { verdict: m ? m.__tcSiegeVer : null, tagged };
    },
    WALL_TYPES, GATE_TYPES, DEFENSE_ADDITIONS, CELL, CUBE, GRID, HALF, MAX_CUBES, BITE, SKIRT_MAX,
    TOWER_STATS,
    baseLevelOf, cellMinHeight, cellIndex, cellCenter, colTop, colBase, skirtDepthOf,
    raycastWorld, planFromHit, planAtPointer, executePlan, finishPlan,
    heightCheck, newColumnPlan, stackPlan, sidePlan, replacePlan, cubeTypeAt,
    resolveDragAnchor, wallDragRoute, planDragLine,
    buildSkirtGeometry, relaxedWallGroundOk, gateGroundOk,
    desiredGateTier, refreshAllGateTiers,
    buildGatehouseBody, buildGateBody, churchBodyFix, buildChurchRoof,
    foundationPad, dirtPatch, gateOrientOf,
    buildGateBaseGeometry, buildGateBase,
    buildWatchtowerBody, buildWatchtowerBaseGeometry, buildWatchtowerBase,
    ghostGateGeometry, ghostWatchtowerGeometry,
    chapelBodyFix, buildChapelRoof,
    buildWallTowerGeometry, buildWallTowerEntry, makeTowerBanner,
    wallTowerPlan, wallTowerRange, rangeRingGeometry, fixBuildBarCategories,
    TOWER_BASE_RANGE, TOWER_RANGE_PER_LEVEL,
    /* test seam — the automated harness drives the planners against a
     * mocked engine/sim (terrain heights, canPlace verdicts, stores)
     * without standing up the whole patch pipeline; the real game never
     * calls it */
    installTestState(engine, sim) {
      state.engine = engine || null;
      state.sim = sim || null;
      state.columns.clear();
    },
    makePlan(type, cubes) { return finishPlan(type, cubes, 'custom'); },
    placeCube(type, cx, cz, level) {
      // direct slot placement for tests: exactly the requested slot,
      // validated by the same rules the mouse flow uses.
      // [v2.7.1] THE GENTLE MASON: an explicit level below the terrain's
      // base level once refused outright ("That level lies below the
      // ground") — the mouse flow never passes such a level (it derives
      // baseLevelOf itself), but any caller that does (the test API, a
      // future script, a saved plan replayed on different terrain) hit
      // the wall. The mason now reads the ground: a too-low level is
      // clamped UP to the terrain's own base level, and only a level the
      // ground genuinely cannot carry (above MAX_CUBES from the base)
      // still refuses. Placement tools should never fail on terrain the
      // game itself would build on.
      const cell = cellIndex(cx, cz);
      const base = baseLevelOf(cell);
      const lvl = level < base ? base : level;
      const plan = finishPlan(type, [{ cell, level: lvl }], 'test');
      return { placed: plan.ok ? executePlan(plan, 0).placed : 0, skipped: plan.ok ? 0 : 1, plan, clampedFrom: lvl !== level ? level : null };
    },
    replaceCube(type, cx, cz, level) {
      // K&C replacement through the exact pipeline a click drives
      const cell = cellIndex(cx, cz);
      const plan = replacePlan(type, cell, level);
      return { placed: plan.ok ? executePlan(plan, 0).placed : 0, skipped: plan.ok ? 0 : 1, plan };
    },
    placeDefense(type, x, z, rot = 0) {
      // gate / gatehouse / watchtower through the game's own build pipeline
      const sim = state.sim;
      if (!sim || !state.registry || !state.registry[type]) return { ok: false, reason: 'not registered' };
      const snap = sim.snapPlace(x, z, type, rot);
      const c = sim.canPlaceAt(type, 0, snap.x, snap.z, rot);
      if (!c.ok) return { ok: false, reason: c.reason };
      const b = sim.placeBuildingAt(type, 0, snap.x, snap.z, rot);
      return b ? { ok: true, id: b.id } : { ok: false, reason: 'placement refused' };
    },
    completeDefense(id) {
      // instantly finish a defence work's construction (tests / demos)
      const sim = state.sim;
      const b = sim && sim.buildings.get(id);
      if (!b || !isDefenseType(b.type)) return { ok: false, reason: 'not a defence work' };
      try {
        b.progress = 1; b.state = 'complete'; b.workRemaining = 0;
        b.needs = b.needs || {}; b.stock = b.stock || {};
        for (const k of Object.keys(b.needs || {})) b.needs[k] = 0;
        for (const k of Object.keys(COSTS[b.type] || {})) { (b.needs[k] = 0); (b.stock[k] = b.stock[k] || 0); }
        b.health = b.maxHealth;
        sim.buildingVersion++;
        return { ok: true, id };
      } catch (err) { return { ok: false, reason: String(err) }; }
    },
    toggleGate(id) {
      const sim = state.sim;
      const r = sim && sim.toggleGate(id);
      return r || { ok: false, reason: 'no simulation' };
    },
    simulatePointer(clientX, clientY, type) {
      // drives the exact hover/preview pipeline for automated tests
      const I = state.interaction;
      const rect = I.dom.getBoundingClientRect();
      I.ndc.set((clientX - rect.left) / rect.width * 2 - 1, -(2 * ((clientY - rect.top) / rect.height)) + 1);
      return planAtPointer(type);
    },
    rebuild() { rebuildColumns(state.sim); },
    /* v2.6 — the patient hand, for tests: the queue's own state */
    wallQueueState() {
      return {
        pending: wallQueue.items.length,
        cellsLeft: wallQueue.items.reduce((n, i) => n + (i.plan.cubes.length - i.at), 0),
        dawnPending: dawn.list ? dawn.list.length : 0,
        prewarmLeft: prewarm.list ? prewarm.list.length : 0,
      };
    },
    placeWallPlan,
  };
})();
