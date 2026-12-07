/* =========================================================================
 * TWIN CROWNS — v7.0.9 — THE FOREIGN FIELD  (tc_armies.js, v3.4)
 *
 * STAGE 1 OF THE WAR UPDATE — the rebuild of formation, movement and
 * linking. The company is the unit of war: ONE GENERAL plus NINE MEN in a
 * fixed 3x3 block. Every engine army of the player's crown IS a company;
 * companies DOCK into LEGIONS instead of merging into blobs.
 *
 *   THE COMPANY — permanent slots. Every soldier is given a permanent
 *     slot index when he joins (knights the front and middle ranks,
 *     archers the rear; a short-handed company fills from the front rank,
 *     center first, row by row). Slots are never re-sorted. When a man
 *     falls, the man directly behind in his FILE steps forward; an empty
 *     file borrows its nearest rear-rank man sideways. If the general
 *     falls, the front-center knight is promoted and walks forward under
 *     the banner hand-over (morale takes the standing -25).
 *
 *   ONE PATH, RIGID BLOCK — only the general pathfinds (one A* per
 *     company). The block heading is derived from the path 6 paces ahead,
 *     deadbanded (0.12 rad) and turn-capped (1.4 rad/s marching, 0.9 in
 *     a legion); big turns WHEEL the block around the general like a
 *     rigid body. March speed is the slowest man's x0.95, and the general
 *     waits if any man falls 4+ paces behind his slot (followers may
 *     catch up at 115%). Where the ground narrows (bridge, gate, forest)
 *     the block COMPRESSES 3 files -> 2 -> 1 over 0.8s and re-spreads.
 *
 *   NO INTERPENETRATION, EVER — every soldier is a body of radius 0.55
 *     paces, generals and fighting men included (fighting men take a
 *     softer 0.6x push but are never exempt). Two relaxation passes per
 *     tick, a per-tick displacement cap, low-pass velocity smoothing and
 *     an acceleration cap make the men glide. Fully deterministic: the
 *     last Math.random is gone (id hashes seed every jitter).
 *
 *   COMPANY-TO-COMPANY — each company is an oriented box with 0.8 paces
 *     of margin; boxes never overlap. The lower-priority company yields
 *     (has an order and moving > ordered waiting > idle > junior) by
 *     sliding aside smoothly. Companies ordered to one destination march
 *     in LANES, abreast, and arrive side by side.
 *
 *   THE LEGION — close companies DOCK into a linked group: the senior
 *     company (most men, knight general) is the COMMANDER, center-front;
 *     the others take lattice cells around him (knight-heavy forward,
 *     archer-heavy back). One heading, one speed, one wheel. Narrow
 *     ground peels the legion into a single file of blocks, one company
 *     every 1.2s, and the lattice reforms after. Unlink with U, or by
 *     giving one company its own order.
 *
 *   THE LINK, ANIMATED — a golden thread and pulsing clasp while two
 *     companies stand in range; an ease-in 1.5s glide into the lattice
 *     cell with banners rising and ranks tightening (1.5 -> 1.2 -> 1.5);
 *     at the lock: dust at the feet, a horn through the singing realm,
 *     gold rings under the generals, threads thickening into ribbons and
 *     the selection outlines merging into one golden frame. Unlinking
 *     steps the rear companies back first and fades the ribbons away.
 *
 * Everything still rides the engine's own systems — hp combat, morale,
 * the engine's fight acquisition, orders, stances, saves and online play
 * keep working; tc_walls' siege patches compose (they read mission and
 * targetCastleId, which this layer still speaks). Player crown only.
 *
 * [v7.0.6] THE STILL RANKS — the movement and stand pass:
 *   THE HONEST RETURN: the engine's joinArmy returns nothing; gating the
 *     slot assignment on its return value left nine of ten men with no
 *     slot, no cell, no post — a march carried the general alone while
 *     his men stood at the yard (the armies-don't-follow bug). The roster
 *     is the truth now: a player soldier joined a player army => slotted.
 *   THE STOP RING: inside standR a man plants — velocity zeroed, heading
 *     set, nothing moves him but a true overlap. Between the ring and
 *     the arrival radius he walks with a hard speed floor, so the old
 *     arrival-damping limit cycle (men CIRCLING their slots at full
 *     speed, heading spinning ±0.8 rad/tick — 'they keep rotating to
 *     find a way to stand') is gone. Idle stands use the wider
 *     standIdleR: no churn over tidiness.
 *   THE QUIET RANKS: separation pushes only on TRUE overlap, a planted
 *     man takes it at half strength capped short of overshoot, and the
 *     push is a displacement, not momentum (carried velocity is damped).
 *   THE PLAIN HAND: a plain LEFT drag is a box select (no Ctrl), a click
 *     falls through to the engine's own select; right-click stays the
 *     smart command (attack a foe, else march). Files widened 1.5 -> 1.6
 *     for a hand of clearance between neighbours.
 * [v7.0.7] THE STEADY FRAME — the camera pass: the plain-hand select-drag
 *   of v7.0.6 had dropped the pan suppression the old Ctrl-drag carried,
 *   so the realm slid under the cursor while the box was drawn. Now the
 *   select-drag owns the screen — panEnabled falls at pointerdown, the
 *   move is consumed by the box, and the pan is restored on release,
 *   cancel, and any world reload (the slate restores it too). Camera
 *   navigation itself is untouched: WASD/arrows keys, edge-scroll,
 *   right-drag rotate, wheel zoom all work exactly as before.
 * [v7.0.8] THE OLD HAND, HOME AGAIN — the gestures are the engine's own
 *   again: a plain LEFT drag pans the camera (look around) exactly as the
 *   engine draws it, and the box select rides the classic CTRL-drag it
 *   always had. The plain-hand era (v7.0.6-7) had first stolen the left
 *   drag for the box, then frozen the camera under it — both returned.
 *   The box-drag still suppresses the pan while it lives, as it always
 *   did before the plain-hand change.
 * [v7.0.9] THE FOREIGN FIELD — the brain no longer steers armies on an
 *   engine mission. Invade/embark/aboard armies fight the engine's war:
 *   the mod once stood them at the home anchor while the engine's
 *   invade-march pulled them toward the rival keep — the men jittered,
 *   the coffers drained, and the host deserted man by man until the army
 *   vanished and the war never resolved. The sense/morale pass, the
 *   stand pass, and the movement clamp all leave those armies alone
 *   now; the panel and the save still track them (adoption continues). ========================================================================= */
(function () {
  'use strict';
  if (window.__tcArmies) return;                        // double-load guard

  const VERSION = '7.0.9';
  const TICK_MS = 400;                                  // boot poll

  /* ---- tunables ------------------------------------------------------- *
   * v7 THE COMPANY values first; the order/morale values the muster
   * proved are kept whole below them. */
  const CFG = {
    /* ---- the company geometry (local space: x right, z forward) ------- */
    genZ: 0,                        // the general stands alone, centered
    fileX: [-1.6, 0, 1.6],          // three files (v7.0.6: a hand of clearance between neighbours)
    rankZ: [-2.2, -3.8, -5.4],      // three ranks behind him
    blockHalfW: 2.35,               // OBB half-extents (files + body r)
    blockHalfD: 4.55,               // (legacy full-depth; superseded below)
    /* [v7.0.4] THE HONEST RECTANGLE: the men stand BEHIND the general
     * (ranks -2.2..-5.4, his post at 0). A box centered on him put the
     * general in the MIDDLE of the drawn rectangle with an empty front
     * half, and the rear rank poked out the back. The formation's true
     * span: front = the general + his body (+0.65), rear = rank 3 minus
     * a body and a coat of paint (-6.05). The box centers on that span;
     * the general stands at the FRONT EDGE where he belongs. */
    formFront: 0.65,                // local z of the box's front edge
    formRear: -6.05,                // local z of the box's rear edge
    formCenterZ: -2.70,             // (front+rear)/2 — box center, local
    formHalfD: 3.35,                // (front-rear)/2 — box half-depth
    boxMargin: 0.8,                 // company-to-company clearance
    /* ---- heading ------------------------------------------------------- */
    pathLookahead: 6,               // paces ahead on the path for heading
    headingDeadband: 0.12,          // ignore smaller target changes (rad)
    turnRateMarch: 1.4,             // rad/s while marching
    turnRateLegion: 0.9,            // rad/s for a linked legion
    turnRateFace: 8,                // rad/s a man turns to face (visual)
    wheelAt: 1.05,                  // >60 deg at once: the block WHEELS
    /* ---- pacing --------------------------------------------------------- */
    marchPace: 0.95,                // slowest man's speed x this
    waitBehind: 4.0,                // general waits if a man lags this far
    catchUp: 1.15,                  // followers may sprint this hard
    slotSnap: 0.3,                  // close enough = stand the point
    standR: 0.5,                    // [v7.0.6] THE STOP RING: inside this, a man plants
    standIdleR: 0.85,                // [v7.0.6] idle stand ring (settled company): no churn over tidiness
    walkMin: 1.1,                   // [v7.0.6] floor of arrival damping — never a crawl
    slotArrive: 2.2,                // steering ease-in radius
    swayAmp: 0.06,                  // marching ripple, paces (rank-phased)
    swayPhase: 0.15,                // seconds of phase per rank
    settleTime: 0.4,                // the half-step settle on stopping
    /* ---- narrow ground --------------------------------------------------- */
    narrowMorph: 0.8,               // seconds for one narrow step
    narrowHold: 1.5,                // this long clear before re-spreading
    narrowProbeEvery: 0.3,          // block walkability cadence
    /* ---- bodies ---------------------------------------------------------- */
    bodyR: 0.55,                    // a soldier's radius, paces
    fightPush: 0.6,                 // fighting men take a softer push
    sepPasses: 2,                   // relaxation passes per tick
    sepMaxSpeed: 2.6,               // max separation speed, paces/s
    velTau: 0.12,                   // low-pass time constant, s
    accelMax: 14,                   // paces/s^2
    /* ---- legions ---------------------------------------------------------- */
    linkRange: 9,                   // idle footprints this close may dock
    linkIdleSec: 3,                 // ...after standing idle this long
    dockTime: 1.5,                  // glide into the lattice cell
    tightenTo: 1.2,                 // ranks tighten on the lock (from 1.5)
    tightenPulse: 0.3,              // ...and relax back over this
    peelEvery: 1.2,                 // one company peels per this, in narrow
    unlinkFade: 0.8,                // ribbons fade over this
    legionLane: 6.2,                // lane width between marching companies
    /* ---- spawn ------------------------------------------------------------- */
    rollCall: 0.12,                 // seconds between fall-ins at the yard
    /* ---- orders, senses, morale (v6 values, proven) ------------------------- */
    aggro: 18,
    arrive: 3.2,
    holdLeash: 7,
    guardLeashPad: 6,
    defLeash: 11,
    atkMoveAcquire: 21,
    scoutSight: 24,
    scoutAlertCd: 40,
    campArrive: 4.5,
    patrolAdvance: 3.5,
    maxStraggle: 130,
    waypointMax: 12,
    fightLeash: 3,                  // engaged men keep this leash to slot
    fileSpacing: 1.6,               // (battle line + legacy shapes below)
    rankSpacing: 1.6,
    lineMaxFiles: 10,
    columnMaxFiles: 3,
    wedgeMaxFiles: 5,
    orbRings: [1.9, 3.4, 4.9],
    archerBand: 6.5,
    separationRadius: 1.05,
    separationGain: 8.0,
    battleSense: 30,
    pressSpeed: 0.55,
    flankBonus: 0.35,
    flankGuard: 0.2,
    moraleCasualty: 2.6,
    moraleLeader: 25,
    moraleWaver: 35,
    moraleBreak: 12,
    moraleRecover: 3.2,
    moraleHomeRecover: 6.0,
    moraleVictory: 30,
    outnumberDrain: 1.4,
  };
  /* the block is the DEFAULT shape; the legacy battle shapes stay for 1-4/F */
  const FORMATIONS = ['block', 'line', 'column', 'wedge', 'orb'];
  const FORMATION_LABEL = { block: '3x3 Block', line: 'Line', column: 'Column', wedge: 'Wedge', orb: 'Orb' };

  const ORDER_INFO = {
    move:       { label: 'Marching',    verb: 'March',     hint: 'MARCH — click open ground; the company walks there in formation and keeps watch' },
    attackmove: { label: 'Advancing',   verb: 'Attack-Move', hint: 'ATTACK-MOVE — click a destination; the company advances and engages every foe on the way' },
    attack:     { label: 'Attacking',   verb: 'Attack',    hint: 'ATTACK — click an enemy soldier; the whole company falls upon that foe' },
    hold:       { label: 'Holding',     verb: 'Hold',      hint: 'HOLD — click the ground to plant the post; they stand their ground there' },
    guard:      { label: 'Guarding',    verb: 'Guard',     hint: 'GUARD — click the ground to shield; they patrol that ground and return to it' },
    patrol:     { label: 'Patrolling',  verb: 'Patrol',    hint: 'PATROL — click waypoints in order, then Esc or right-click to begin the rounds' },
    scout:      { label: 'Scouting',    verb: 'Scout',     hint: 'SCOUT — click a starting quarter, or just Esc to scout the whole realm' },
    camp:       { label: 'Camping',     verb: 'Camp',      hint: 'CAMP — click open ground; they raise fires and tents and rest there' },
    stop:       { label: 'Standing To', verb: 'Stop',      hint: '' },
  };

  const STANCE_LABEL = { defensive: 'Defensive', aggressive: 'Aggressive' };

  /* ---- module state ---------------------------------------------------- */
  const state = {
    engine: null, gp: null, sim: null, military: null,
    interaction: null, warRender: null, three: null,
    booted: false,
    selection: [],             // army ids (order matters for lanes)
    armed: null,               // { order, armies, waypoints?, start? }
    lastPointer: null,         // {x,y,button,shift,ctrl,alt,time}
    dragBox: null,             // {x0,y0,x1,y1, el, add}
    camps: new Map(),          // armyId -> THREE.Group
    visuals: null,             // {group, ringPool, ...} (v7: rects, threads, dust)
    panelEl: null,
    inputWired: null,
    cleanedForSim: null,
    groups: {},                // control groups: '1'..'9' -> [armyId]
    lastClick: null,           // {armyId, time} for double-click legion select
    tickMs: 0,                 // rolling brain cost (the performance gauge)
  };

  /* ---- tiny helpers ---------------------------------------------------- */
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const dist2d = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
  const fmt = n => Math.round(n * 10) / 10;

  /* deterministic jitter: a stable hash of any id -> [0,1) */
  function idHash01(id, salt) {
    let h = 2166136261 ^ (salt | 0);
    const s = String(id);
    for (let q = 0; q < s.length; q++) { h ^= s.charCodeAt(q); h = Math.imul(h, 16777619); }
    h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
    return ((h >>> 0) % 100000) / 100000;
  }

  function armies() {
    const m = state.military;
    if (!m) return [];
    return state.selection.map(id => m.armies.get(id)).filter(Boolean);
  }
  function soldiersOf(army) {
    const m = state.military;
    return army ? army.soldiers.map(id => m.soldiers.get(id)).filter(Boolean) : [];
  }
  function leaderOf(army) {
    const m = state.military;
    return army && army.leaderId ? m.soldiers.get(army.leaderId) ?? null : null;
  }
  function centroidOf(army) {
    const men = soldiersOf(army);
    if (!men.length) return null;
    let x = 0, z = 0;
    for (const s of men) { x += s.x; z += s.z; }
    return { x: x / men.length, z: z / men.length };
  }
  function armyAtRest(army) { return !army.boatId; }
  function orderOf(army) { return army.__tcOrder ?? null; }
  function stanceOf(army) { return army.__tcStance ?? 'defensive'; }
  function orderLabel(army) {
    const o = orderOf(army);
    if (!o) return army.customPost ? 'Keeping Watch' : 'In Quarters';
    if (o.type === 'camp' && o.phase === 'camped') return 'Camped';
    if (o.type === 'patrol') {
      if (o.paused) return 'Patrol (fighting)';
      return `Patrol ${o.idx + 1}/${o.waypoints.length}`;
    }
    return ORDER_INFO[o.type]?.label ?? 'Under Orders';
  }

  /* ======================================================================
   * 0. THE COMPANY CORE — registries, geometry, permanent slots
   * ==================================================================== */

  /* company state (per player army). The engine army IS the company: its
   * soldiers array holds the ten men; leaderId is the general. */
  const companies = new Map();       // armyId -> company record
  const legions = new Map();         // legionId -> legion record

  const CELL_FILL_ORDER = [2, 1, 3, 5, 4, 6, 8, 7, 9];   // center first, row by row
  const CELL_RANK = i => Math.floor((i - 1) / 3);        // cell 1..9 -> rank 0..2
  const CELL_FILE = i => ((i - 1) % 3);                  // cell 1..9 -> file 0..2

  function companyOf(army) {
    let c = companies.get(army.id);
    if (!c) {
      c = {
        id: army.id,
        no: 0,                       // visible number, set at adopt
        slots: [],                   // [soldierId x 10], index 0 = general
        heading: army.formHeading ?? 0,   // the SMOOTHED block heading
        shape: army.__tcFormation || 'block',
        shapeFrom: null, shapeTo: null, shapeT: 0,   // morph state
        narrow: 0, narrowTarget: 0,  // 0=3 files, 1=2, 2=1 (continuous)
        narrowClear: 0,              // seconds the ground has been clear
        probeAt: 0,                  // next walkability probe
        anchor: { x: 0, z: 0 },      // the general's post (block front)
        vel: { x: 0, z: 0 },         // the ANCHOR's smoothed velocity
        marching: false,
        wheeling: 0,                 // >0: wheeling this many seconds
        settling: 0,                 // settle timer on stopping
        path: null,                  // the company's ONE path (general's)
        pathIdx: 0,
        laneOff: 0,                  // lateral lane offset (same-dest orders)
        yieldOf: 0,                  // OBB yield vector this tick (x,z)
        legionId: null,
        cell: null,                  // {rank, col} in the legion lattice
        dock: null,                  // {t, from:{x,z}, to:{x,z}} glide
        tighten: 0,                  // 0..1 pulse for the lock animation
        stepPhase: idHash01(army.id, 7) * Math.PI * 2,   // sway phase
        morale: 100,
        engaged: false,
        enemyMass: null,
        battleAxis: null,
        flanked: false,
        wavering: false,
        broken: false,
        orderAt: -1e9,
        idleSince: 0,                // for auto-dock
        swapCount: 0,                // metric: slot reassignments
        promote: null,               // {soldierId, t} banner hand-over
        spawnQueue: [],              // roll-call stagger at the yard
        createdAt: 0,
      };
      companies.set(army.id, c);
    }
    return c;
  }
  function hostOf(army) { return companyOf(army); }     // v6 name kept for morale code
  function formationOf(army) { return companyOf(army).shape || 'block'; }
  function legionOf(army) {
    const c = companies.get(army.id);
    return c && c.legionId ? legions.get(c.legionId) ?? null : null;
  }

  /* ---- the geometry: cell index -> local offset (x right, z forward).
   * The BLOCK is the company's own shape; the legacy battle shapes morph
   * the same slots into wider files. Cached per (shape, narrow-fraction
   * bucket, count) — the table is pure math, recomputed only on change. */
  const SLOT_TABLE_CACHE = new Map();
  function blockSlots() {
    /* the fixed 10-cell block (general + 3x3); the narrow compression is
     * applied by applyNarrow at read time */
    let t = SLOT_TABLE_CACHE.get('block10');
    if (!t) {
      t = [{ x: 0, z: CFG.genZ, rank: 0, file: 1, leader: true }];
      for (let i = 1; i <= 9; i++) {
        t.push({ x: CFG.fileX[CELL_FILE(i)], z: CFG.rankZ[CELL_RANK(i)], rank: CELL_RANK(i) + 1, file: CELL_FILE(i) });
      }
      SLOT_TABLE_CACHE.set('block10', t);
    }
    return t;
  }
  /* legacy battle shapes (line/column/wedge/orb) for any n — cached */
  function legacySlots(n, f) {
    const key = f + ':' + n;
    let out = SLOT_TABLE_CACHE.get(key);
    if (out) return out;
    out = [];
    if (n > 0) {
      out.push({ x: 0, z: 0.9, rank: 0, file: 0, leader: true });
      if (f === 'orb') {
        let ring = 0, placed = 1;
        while (placed < n && ring < CFG.orbRings.length) {
          const r = CFG.orbRings[ring];
          let k = Math.max(6, Math.round(Math.PI * 2 * r / CFG.fileSpacing));
          const need = n - placed;
          if (k > need) k = need;
          for (let i = 0; i < k; i++) {
            const a = (i / k) * Math.PI * 2 + ring * 0.35;
            out.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, rank: ring + 1, file: i });
          }
          placed += k; ring++;
        }
        while (placed < n) {
          const a = (placed / Math.max(8, n)) * Math.PI * 2;
          out.push({ x: Math.cos(a) * (CFG.orbRings[2] + 1.4), z: Math.sin(a) * (CFG.orbRings[2] + 1.4), rank: 4, file: placed });
          placed++;
        }
      } else {
        const maxFiles = f === 'line' ? CFG.lineMaxFiles : f === 'column' ? CFG.columnMaxFiles : CFG.wedgeMaxFiles;
        let row = 0, remaining = n - 1;
        while (remaining > 0) {
          const rowFiles = f === 'wedge' ? Math.min(remaining, 1 + row * 2) : Math.min(remaining, maxFiles);
          const rowZ = -(row + 0.5) * CFG.rankSpacing;
          const start = -((rowFiles - 1) / 2);
          for (let i = 0; i < rowFiles; i++) {
            out.push({ x: (start + i) * CFG.fileSpacing, z: rowZ, rank: row + 1, file: i });
          }
          remaining -= rowFiles;
          row++;
        }
      }
    }
    SLOT_TABLE_CACHE.set(key, out);
    return out;
  }

  /* the live slot table for a company right now (shape morph + narrow
   * compression + tighten pulse applied). Returns cells in SLOT INDEX
   * order: index 0 = general, 1..9 = the block. */
  function liveSlots(c) {
    const men = c.slots.filter(Boolean).length;
    if (c.shape !== 'block' || c.shapeTo) {
      /* morphing to/from a legacy shape, or standing one: use the legacy
       * table for the live count and blend toward/from the block */
      const n = men;
      const leg = legacySlots(n, c.shapeTo || c.shape);
      const blk = blockSlots();
      const t = c.shapeTo ? clamp(c.shapeT, 0, 1) : 0;
      const out = [];
      for (let i = 0; i < 10; i++) {
        const b = blk[i];
        const l = leg[Math.min(i, leg.length - 1)] || b;
        if (c.shapeTo === 'block') {
          out.push({ x: l.x + (b.x - l.x) * t, z: l.z + (b.z - l.z) * t, rank: b.rank, file: b.file });
        } else if (c.shapeTo) {
          out.push({ x: b.x + (l.x - b.x) * t, z: b.z + (l.z - b.z) * t, rank: l.rank, file: l.file });
        } else {
          out.push({ x: l.x, z: l.z, rank: l.rank, file: l.file });
        }
      }
      return applyNarrow(c, out);
    }
    return applyNarrow(c, blockSlots());
  }
  /* narrow compression + tighten pulse on a slot table. ALWAYS returns a
   * fresh array of fresh cells — the cached table is shared and must
   * never be written. */
  function applyNarrow(c, slots) {
    const w = clamp(c.narrow, 0, 2);
    const tight = 1 - (1 - CFG.tightenTo / CFG.fileSpacing) * clamp(c.tighten, 0, 1);
    if (w <= 0.0001 && tight >= 0.9999) {
      return slots.map(s => ({ x: s.x, z: s.z, rank: s.rank, file: s.file }));
    }
    const out = slots.map(s => ({ x: s.x, z: s.z, rank: s.rank, file: s.file }));
    const xScale = (1 - 0.5 * w) * tight;
    const zStag = 0.85 * Math.max(0, w - 1);
    for (let i = 1; i < out.length; i++) {
      const s = out[i];
      const fu = s.file - 1;                       // -1, 0, +1
      s.x = fu * CFG.fileX[1] * xScale;
      if (zStag > 0) s.z += Math.sign(fu) * zStag;
    }
    return out;
  }

  /* world position of slot i for company c (anchor = the general's post) */
  function slotWorld(c, i, slots, swayT) {
    const sl = slots[i] || slots[slots.length - 1];
    let x = sl.x, z = sl.z;
    /* the marching ripple: ranks sway out of step, a wave through the block */
    if (swayT != null && c.marching) {
      const ph = swayT * 5.2 - sl.rank * CFG.swayPhase + c.stepPhase;
      x += Math.sin(ph) * CFG.swayAmp;
    }
    const sin = Math.sin(c.heading), cos = Math.cos(c.heading);
    return { x: c.anchor.x + x * cos + z * sin, z: c.anchor.z - x * sin + z * cos };
  }

  /* ---- slot bookkeeping: join, death, promotion ------------------------ */

  /* a soldier joins the company: knights front/middle, archers rear; a
   * short-handed block fills front rank, center first, row by row. */
  function slotJoin(c, army, soldier) {
    const isKnight = soldier.type === 'knight';
    /* knight zone = cells 1..6 in fill order, archer zone = 7..9 first
     * then whatever remains (an all-archer company still stands a block) */
    const zone = isKnight ? CELL_FILL_ORDER.slice(0, 6) : CELL_FILL_ORDER.slice(6);
    const fallback = CELL_FILL_ORDER.slice(isKnight ? 6 : 0);
    for (const cell of zone.concat(fallback)) {
      if (!c.slots[cell]) { c.slots[cell] = soldier.id; return cell; }
    }
    return -1;                                   // company full (never: 10 max)
  }

  /* a soldier of the company died (or left): close up with the smallest
   * possible movement — the man directly behind in the same file steps
   * forward; an empty file borrows its nearest rear-rank man sideways. */
  function slotCloseUp(c, deadCell) {
    if (deadCell <= 0) return;                   // the general: promotion path
    /* cascade up the file: cell -> cell-3 (toward the front) */
    let chain = [];
    let cell = deadCell;
    while (cell + 3 <= 9) {
      const behind = cell + 3;
      if (c.slots[behind]) chain.push(behind);
      cell = behind;
    }
    if (chain.length) {
      /* every man behind the gap steps ONE rank forward, front first */
      c.slots[deadCell] = c.slots[chain[0]];
      for (let q = 0; q < chain.length - 1; q++) c.slots[chain[q]] = c.slots[chain[q + 1]];
      c.slots[chain[chain.length - 1]] = null;
      c.swapCount += chain.length;
      return;
    }
    /* the file is empty behind: the nearest rear-rank man slides sideways
     * into this file's rearmost empty cell (minimal movement, no crossing) */
    const file = CELL_FILE(deadCell);
    let best = -1, bestD = 99;
    for (let r = 2; r >= 0; r--) {
      for (let f = 0; f < 3; f++) {
        if (f === file) continue;
        const cellIdx = 1 + r * 3 + f;
        if (!c.slots[cellIdx]) continue;
        const d = Math.abs(f - file) + (2 - r) * 0.5;   // sideways first, rear first
        if (d < bestD) { bestD = d; best = cellIdx; }
      }
      if (best >= 0) break;                      // nearest rank that has anyone
    }
    if (best > 0) {
      /* slide him into the empty file's rearmost free cell (or the dead
       * cell itself if the file is bare above) */
      let target = deadCell;
      for (let r = 2; r >= 0; r--) {
        const t = 1 + r * 3 + file;
        if (!c.slots[t] || c.slots[t] === c.slots[best]) { target = t; break; }
      }
      c.slots[target] = c.slots[best];
      if (target !== best) { c.slots[best] = null; c.swapCount++; }
    }
  }

  /* the general fell: the front-center man (a knight if any stands) is
   * promoted — he walks forward to the general's post under the banner
   * hand-over; morale takes the standing -25 (moraleOnCasualty). */
  function promoteGeneral(m, army, c) {
    let pick = c.slots[2];
    if (!pick || (m.soldiers.get(pick) || {}).type !== 'knight') {
      /* any knight in the front/middle ranks, else whoever stands */
      for (const cell of CELL_FILL_ORDER) {
        const id = c.slots[cell];
        if (id && (m.soldiers.get(id) || {}).type === 'knight') { pick = id; break; }
        if (!pick && id) pick = id;
      }
    }
    if (!pick) return null;
    const s = m.soldiers.get(pick);
    if (!s) return null;
    /* slot bookkeeping: he leaves his cell, closes it up, takes cell 0 */
    const cellIdx = c.slots.indexOf(pick);
    if (cellIdx > 0) { c.slots[cellIdx] = null; slotCloseUp(c, cellIdx); }
    c.slots[0] = pick;
    army.leaderId = pick;
    c.promote = { soldierId: pick, t: 0 };
    m.soldierVersion++;
    m.sim.addEvent(0, 'war', `${s.name} takes up the banner of ${army.name} — the general is down, the company stands`);
    toast(`${s.name} takes the banner of ${army.name}`);
    return s;
  }

  /* ---- adopt: engine army -> named company (rename, number, slots) ------ */
  function adoptCompany(m, army, no) {
    const c = companyOf(army);
    c.no = no;
    if (!army.name || !/Company/.test(army.name)) {
      army.name = `${ordinal(no)} Company of ${kingdomName(m, 0)}`;
    }
    /* build the slot table if this army has none (fresh or old save) */
    if (!c.slots.length || c.slots.filter(Boolean).length !== army.soldiers.length) {
      buildSlotsFromRoster(m, army, c);
    }
    /* the engine's own anchor must go: from here THIS layer owns where
     * every man of the company stands (tickGarrison/tickMarch check
     * army.anchor before touching a soldier's path) */
    army.anchor = null;
    c.anchor = leaderOf(army)
      ? { x: leaderOf(army).x, z: leaderOf(army).z }
      : centroidOf(army) || c.anchor;
    return c;
  }
  function buildSlotsFromRoster(m, army, c) {
    const men = soldiersOf(army);
    const leader = men.find(s => s.id === army.leaderId) || null;
    c.slots = new Array(10).fill(null);
    if (leader) c.slots[0] = leader.id;
    /* knights first (front/middle), then archers (rear) — each in the
     * fixed fill order so a short company fills center-first */
    const knights = men.filter(s => s !== leader && s.type === 'knight');
    const archers = men.filter(s => s !== leader && s.type !== 'knight');
    for (const s of knights) slotJoin(c, army, s);
    for (const s of archers) slotJoin(c, army, s);
  }
  function kingdomName(m, k) {
    try { return (m.sim.kingdoms[k] && m.sim.kingdoms[k].name) || 'the Crown'; }
    catch (err) { return 'the Crown'; }
  }
  const ORDINALS = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th'];
  function ordinal(n) {
    if (n >= 1 && n <= 10) return ORDINALS[n - 1];
    const v = n % 100;
    if (v >= 11 && v <= 13) return n + 'th';
    return n + (['th', 'st', 'nd', 'rd'][Math.min(3, n % 10)] || 'th');
  }

  /* ---- split: an engine army with more than 10 men (a v6 merged host
   * come home in an old save) becomes companies of ten, automatically --- */
  function splitOverflow(m, army) {
    const men = soldiersOf(army);
    if (men.length <= 10) return [];
    const created = [];
    const k = m.kingdom[0];
    while (true) {
      const cur = soldiersOf(army);
      if (cur.length <= 10) break;
      /* the overflow (men beyond ten, general kept with the first) */
      const take = cur.slice(10);
      const na = {
        id: `a0-${army.id}-x${(m.__tcSplitSeq = (m.__tcSplitSeq || 0) + 1)}`,   // unique, deterministic
        kingdomId: 0,
        name: '',
        leaderId: null,
        soldiers: [],
        mission: 'garrison',
        anchor: null,
        anchorBuildingId: null,
        anchorOrdinal: k.armies.length,
        formHeading: army.formHeading ?? 0,
        boatId: army.boatId ?? null,
        targetCastleId: null,
      };
      m.armies.set(na.id, na);
      k.armies.push(na.id);
      for (const s of take) {
        s.armyId = na.id;
        s.path = null;
        na.soldiers.push(s.id);
        army.soldiers = army.soldiers.filter(id => id !== s.id);
      }
      /* a knight general for the new company if one is there */
      const kt = na.soldiers.map(id => m.soldiers.get(id)).find(s => s && s.type === 'knight');
      na.leaderId = (kt || m.soldiers.get(na.soldiers[0]) || {}).id ?? null;
      created.push(na);
    }
    if (created.length) {
      m.soldierVersion++;
      m.sim.addEvent(0, 'war', `${army.name} is re-formed as companies of ten — the muster is undone, the ranks stand true`);
    }
    return created;
  }

  /* every player army, in stable order */
  function playerCompanies(m) {
    const out = [];
    const k = m.kingdom && m.kingdom[0];
    if (!k) return out;
    for (const id of k.armies) {
      const a = m.armies.get(id);
      if (!a || a.kingdomId !== 0 || !a.soldiers.length) continue;
      /* [v7.0.4] THE HONEST ROSTER: a double-join could leave the same
       * soldier twice in one roster — every count, cohesion metric and
       * 'man in a building' test then read one man as two. Deduped in
       * place, cheap (a Set pass only when sizes disagree). */
      if (new Set(a.soldiers).size !== a.soldiers.length) a.soldiers = [...new Set(a.soldiers)];
      out.push(a);
    }
    return out;
  }

  /* ======================================================================
   * 0b. BODIES — the spatial hash and the separation pass.
   * EVERY soldier of the player's crown is a body, generals and fighting
   * men included; the rival's men ride the hash too (they are read, never
   * written) so a player company parts around a foe without phasing.
   * ==================================================================== */
  let spatial = { cell: 2.2, grid: new Map(), stamp: -1 };
  function buildSpatial(m, stamp) {
    if (spatial.stamp === stamp) return spatial;
    const cell = 2.2, grid = new Map();
    const push = (s, faction) => {
      const k = ((s.x / cell) | 0) + ',' + ((s.z / cell) | 0);
      let arr = grid.get(k);
      if (!arr) grid.set(k, arr = []);
      arr.push(faction === 1 ? s : { x: s.x, z: s.z, r: CFG.bodyR, ro: true });   // rival: read-only body
    };
    for (const a of m.armies.values()) {
      if (a.kingdomId !== 0) continue;
      for (const id of a.soldiers) {
        const s = m.soldiers.get(id);
        if (!s || s.state === 'aboard' || s.hp <= 0) continue;
        push(s, 0);
      }
    }
    for (const s of m.soldiers.values()) {
      if (!s || s.kingdomId !== 0 || s.state === 'aboard' || s.hp <= 0 || !s.armyId) continue;
      push(s, 1);
    }
    spatial = { cell, grid, stamp };
    return spatial;
  }
  const nbBuf = [];
  function neighborsOf(sp, s) {
    nbBuf.length = 0;
    const cx = (s.x / sp.cell) | 0, cz = (s.z / sp.cell) | 0;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const arr = sp.grid.get((cx + dx) + ',' + (cz + dz));
      if (arr) for (const o of arr) nbBuf.push(o);
    }
    return nbBuf;
  }

  /* one body's smoothed velocity (low-pass + accel cap) — the men glide
   * because the VELOCITY is filtered even when the target steps. Accepts
   * either a soldier (state on __tcVx/__tcVz) or an explicit state box. */
  function smoothVelocity(s, wantVx, wantVz, dt) {
    const has = typeof s.__tcVx === 'number';
    const pvx = has ? s.__tcVx : wantVx, pvz = has ? s.__tcVz : wantVz;
    const a = 1 - Math.exp(-dt / CFG.velTau);
    let vx = pvx + (wantVx - pvx) * a;
    let vz = pvz + (wantVz - pvz) * a;
    const dv = Math.hypot(vx - pvx, vz - pvz);
    const dmax = CFG.accelMax * dt;
    if (dv > dmax && dv > 1e-6) {
      vx = pvx + (vx - pvx) / dv * dmax;
      vz = pvz + (vz - pvz) / dv * dmax;
    }
    s.__tcVx = vx; s.__tcVz = vz;
    return { vx, vz };
  }

  /* the separation pass: relaxation rounds over the hash, a per-tick
   * displacement cap, fighting men pushed at 0.6x. Deterministic order
   * (the hash walks stable arrays).
   * [v7.0.6] THE QUIET RANKS: separation now pushes only on TRUE overlap
   * (bodies within bodyR*2*0.9), never merely at near-contact, and a
   * STANDING man (velocity near zero — he is planted on his post) takes
   * the push at quarter strength. The old near-contact push plus the old
   * near-slot steering held two men in a permanent limit cycle (the
   * orbit: 3.9 paces/s circles with a spinning heading, 'they keep
   * rotating'). With the stop ring in steerToFollower and the quiet push
   * here, overlap resolution converges and then the world goes still. */
  function separateBodies(m, dt) {
    const sp = spatial;
    if (!sp.grid.size) return;
    const maxStep = CFG.sepMaxSpeed * dt;
    const rr = CFG.bodyR * 2 * 0.98;
    const rrHard = CFG.bodyR * 2 * 0.95;            // true overlap only (matches the cohesion meter)
    for (let pass = 0; pass < CFG.sepPasses; pass++) {
      for (const arr of sp.grid.values()) {
        for (const s of arr) {
          if (s.ro) continue;                         // rival bodies: read-only
          if (s.hp <= 0 || s.state === 'aboard') continue;
          let px = 0, pz = 0, pressed = 0;
          const nb = neighborsOf(sp, s);
          let checked = 0;
          for (const o of nb) {
            if (o === s) continue;
            if (++checked > 12) break;                // dense-pile cap: the worst of the crowd is enough
            const ox = s.x - o.x, oz = s.z - o.z;
            const od = Math.hypot(ox, oz);
            if (od > 0.0001 && od < rrHard) {
              const push = (rr - od) / rr;
              px += (ox / od) * push; pz += (oz / od) * push;
              pressed++;
            }
          }
          if (!pressed) continue;
          const pl = Math.hypot(px, pz);
          if (pl < 1e-5) continue;
          let mag = Math.min(maxStep, pl * dt * (CFG.separationGain * 0.5));
          /* fighting men take the softer push but are never exempt */
          if (s.state === 'fight') mag *= CFG.fightPush;
          /* a planted man (no velocity) is not shoved out of his post —
           * the push only eases the true overlap, at half strength, and
           * it is capped at a fraction of the tick so it cannot
           * re-overshoot and ring forever */
          const vmag = Math.hypot(s.__tcVx || 0, s.__tcVz || 0);
          if (s.state === 'garrison' && vmag < 0.15) {
            mag *= 0.5;
            mag = Math.min(mag, maxStep * 0.6);
          }

          /* deep overlap: deterministic perpendicular shear by id hash */
          let sx = 0, sz = 0;
          if (pl > 0.6) {
            const side = idHash01(s.id, pass) > 0.5 ? 1 : -1;
            sx = (-pz / pl) * mag * 0.7 * side;
            sz = (px / pl) * mag * 0.7 * side;
          }
          s.x += (px / pl) * mag + sx;
          s.z += (pz / pl) * mag + sz;
          /* the push is a DISPLACEMENT, not momentum: damp the carried
           * velocity so it cannot re-inject next tick */
          if (s.__tcVx !== undefined) {
            s.__tcVx *= 0.5; s.__tcVz *= 0.5;
          }
        }
      }
    }
  }

  /* ======================================================================
   * 0c. THE HEADING — path-derived, deadbanded, turn-capped; the block
   * WHEELS as a rigid body around the general on big turns.
   * ==================================================================== */
  function easeHeading(cur, want, maxStep) {
    let d = want - cur;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    if (Math.abs(d) <= maxStep) return want;
    return cur + Math.sign(d) * maxStep;
  }
  function headingDelta(cur, want) {
    let d = want - cur;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  /* target heading from the path ~6 paces ahead of the general */
  function pathHeading(c, m, leader) {
    const path = c.path;
    if (!path || c.pathIdx >= path.length) return null;
    /* walk forward along the path from the leader's position until we are
     * `pathLookahead` paces out; use that chord as the direction */
    let acc = 0, px = leader.x, pz = leader.z, ax = null, az = null;
    for (let i = c.pathIdx; i < path.length && acc < CFG.pathLookahead; i++) {
      const w = path[i];
      const d = dist2d(px, pz, w.x, w.z);
      if (d < 1e-4) { ax = w.x; az = w.z; continue; }
      /* [v7.0.4] HAIRPIN GUARD: on a hairpin the consumed waypoint sits
       * under the leader and the chord to it points BACKWARD — the
       * block heading flips ±PI every tick and the rect spins in place
       * ('they keep rotating infinitely'). Waypoints the leader has
       * already reached (under 0.6 paces) are stepped over, not steered
       * to. */
      if (i === c.pathIdx && d < 0.6 && c.pathIdx + 1 < path.length) { c.pathIdx++; continue; }
      if (acc + d >= CFG.pathLookahead) {
        const t = (CFG.pathLookahead - acc) / d;
        ax = px + (w.x - px) * t; az = pz + (w.z - pz) * t;
        acc = CFG.pathLookahead;
        break;
      }
      ax = w.x; az = w.z; acc += d; px = w.x; pz = w.z;
    }
    if (ax == null) return null;
    const dx = ax - leader.x, dz = az - leader.z;
    if (Math.hypot(dx, dz) < 0.8) return null;
    return Math.atan2(dx, dz);
  }

  /* update the smoothed block heading; returns true while WHEELING */
  function updateHeading(c, m, leader, dt, want) {
    if (want != null) {
      const d = headingDelta(c.heading, want);
      if (Math.abs(d) > CFG.headingDeadband) {
        const rate = c.legionId != null ? CFG.turnRateLegion : CFG.turnRateMarch;
        /* a big turn at once orders a WHEEL: the general pivots in place
         * while the block follows the arc (the caller slows the anchor).
         * [v7.0.3] THE WHEEL LOCK BREAKER: a path that doubles back
         * (a shoreline, a wall run) flips the want past the threshold
         * every time a wheel expires, re-arming it forever — the
         * company stands wiggling at zero pace (found at session V2's
         * coast). After 1.6s of accumulated wheels the block takes the
         * heading at once and MARCHES: an ugly turn beats no march. */
        if (Math.abs(d) > CFG.wheelAt) {
          c.__wheelSum = (c.__wheelSum ?? 0) + dt;
          if (c.__wheelSum > 1.6) {
            /* [v7.0.4] snap at most a quarter turn at once — a bigger
             * flip is a hairpin echo, eased at turn rate (no spinning) */
            const lim = Math.PI / 2;
            c.heading = want + Math.max(-lim, Math.min(lim, headingDelta(want, c.heading)));
            c.wheeling = 0;
            c.__wheelSum = 0;
          } else {
            c.wheeling = Math.max(c.wheeling, 0.35);
          }
        } else {
          c.__wheelSum = Math.max(0, (c.__wheelSum ?? 0) - dt * 2);   // small turns pay it back
        }
        c.heading = c.heading === want ? want : easeHeading(c.heading, want, rate * dt);
      }
    }
    if (c.wheeling > 0) {
      c.wheeling -= dt;
      return true;
    }
    return false;
  }

  /* ======================================================================
   * 0d. NARROW GROUND — one walkability probe on the block's rectangle
   * (anchor + extents at the heading). 3 files -> 2 -> 1 over 0.8s each,
   * re-spread when the ground has been clear for `narrowHold`.
   * ==================================================================== */
  function probeNarrow(c, m) {
    const grid = m.sim.grid;
    if (!grid) return;
    /* NARROW IS A MARCH ADAPTATION: it compresses the block to fit
     * bridges, gates and forest runs. At rest (a post this layer or the
     * player chose) the block stands its ground — a post beside a house
     * must not collapse the company into a column. Only a marching
     * company probes. */
    if (!c.marching) {
      if (c.narrow > 0 && (c.narrowClear = (c.narrowClear || 0) + CFG.narrowProbeEvery) >= CFG.narrowHold) {
        c.narrowTarget = 0;
        const dir = Math.sign(c.narrowTarget - c.narrow);
        c.narrow = clamp(c.narrow + dir * dtSafe() / CFG.narrowMorph, 0, 2);
        if (c.narrow <= 0.02) c.narrow = 0;
      }
      return;
    }
    /* sample the block's rectangle at the CURRENT narrow width */
    const w = clamp(c.narrow, 0, 2);
    const halfW = CFG.blockHalfW * (1 - 0.42 * w) + CFG.bodyR;
    const halfD = CFG.formHalfD;
    const boxCenterZ = CFG.formCenterZ;
    const sin = Math.sin(c.heading), cos = Math.cos(c.heading);
    /* the rectangle's four corners + edge midpoints + a look-ahead —
     * a 2-pace gate between buildings must be SEEN, not stepped over */
    const corners = [];
    for (const [lx, lz0] of [[-halfW, -halfD], [halfW, -halfD], [halfW, halfD], [-halfW, halfD], [0, -halfD], [0, halfD], [-halfW, 0], [halfW, 0]]) {
      const lz = lz0 + boxCenterZ;             // sample the formation's true span
      corners.push({ x: c.anchor.x + lx * cos + lz * sin, z: c.anchor.z - lx * sin + lz * cos });
    }
    const pts = corners.concat([
      { x: c.anchor.x + Math.sin(c.heading) * (CFG.formFront + 1.4), z: c.anchor.z + Math.cos(c.heading) * (CFG.formFront + 1.4) },  // ahead of the front edge
      { x: c.anchor.x + Math.sin(c.heading) * 1.5, z: c.anchor.z + Math.cos(c.heading) * 1.5 },                      // home
    ]);
    let clear = true;
    for (const p of pts) {
      if (!grid.isWalkableAt(p.x, p.z) || m.sim.grid.isWalkableAt(p.x, p.z)) { clear = false; break; }
    }
    if (clear) {
      c.narrowClear = (c.narrowClear || 0) + CFG.narrowProbeEvery;
      if (c.narrow > 0 && c.narrowClear >= CFG.narrowHold) {
        c.narrowTarget = Math.max(0, c.narrowTarget - 1);
        c.narrowClear = 0;
      }
    } else {
      c.narrowClear = 0;
      if (c.narrow < 2) c.narrowTarget = c.narrow + 1;
    }
    /* continuous morph toward the target over `narrowMorph` per step */
    if (c.narrow !== c.narrowTarget) {
      const dir = Math.sign(c.narrowTarget - c.narrow);
      const step = dtSafe() / CFG.narrowMorph;
      c.narrow = clamp(c.narrow + dir * step, 0, 2);
      if (Math.abs(c.narrowTarget - c.narrow) < 0.02) c.narrow = c.narrowTarget;
    }
  }
  let __dt = 0.1;
  function dtSafe() { return __dt; }

  /* ======================================================================
   * 0e. THE MARCH — the general advances along the company's one path at
   * the paced speed; the anchor follows; the men steer to their slots.
   * ==================================================================== */
  function advanceCompany(m, army, c, o, dt) {
    const leader = leaderOf(army);
    if (!leader || leader.state === 'fight' || leader.state === 'aboard'
      || leader.state === 'boarding' || leader.state === 'landing') return false;
    const men = c.slots.map(id => id ? m.soldiers.get(id) : null);
    const bodies = men.filter(Boolean);
    if (!bodies.length) return false;

    /* the pacing speed: the slowest man x marchPace (archer-heavy
     * companies march slower — the general does not outrun his block) */
    let slowest = Infinity;
    for (const s of bodies) slowest = Math.min(slowest, m.speedOf(s) || 3.2);
    let pace = slowest * CFG.marchPace;

    /* waiting: any man 4+ paces behind his slot holds the anchor */
    const slots = liveSlots(c);
    let lag = 0;
    for (let i = 1; i < men.length; i++) {
      const s = men[i];
      if (!s || s.state === 'fight' || s.state === 'aboard') continue;
      const sw = slotWorld(c, i, slots, null);
      lag = Math.max(lag, dist2d(s.x, s.z, sw.x, sw.z));
    }
    if (lag > CFG.waitBehind) pace *= 0.25;         // a crawl while closing up
    const wheeling = c.wheeling > 0;
    if (wheeling) pace *= 0.35;                     // the wheel is deliberate

    /* the general advances along the path himself (this layer owns it) */
    let moved = false;
    if (c.path && c.pathIdx < c.path.length && !wheeling) {
      const wpt = c.path[c.pathIdx];
      const dx = wpt.x - leader.x, dz = wpt.z - leader.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.35) {
        c.pathIdx++;
      } else {
        const step = Math.min(d, pace * dt);
        leader.x += (dx / d) * step;
        leader.z += (dz / d) * step;
        leader.heading = Math.atan2(dx, dz);
        moved = true;
      }
    }

    /* the anchor: the general's post, velocity low-passed (no jitter) */
    const tax = leader.x, taz = leader.z;
    if (!c.__velBox) c.__velBox = { __tcVx: 0, __tcVz: 0 };
    const av = smoothVelocity(c.__velBox, (tax - c.anchor.x) / Math.max(dt, 1e-4), (taz - c.anchor.z) / Math.max(dt, 1e-4), dt);
    c.vel.x = av.vx; c.vel.z = av.vz;
    c.anchor.x = tax; c.anchor.z = taz;
    /* [v7.0.3] honest marching: the flag says the block is IN MOTION
     * this tick — not merely holding an unspent path. A stale-true
     * flag plays the marching sway over frozen men and keeps the
     * legion's peel machinery armed while it stands. */
    c.marching = moved || (c.path && c.pathIdx < c.path.length && !wheeling && lag <= CFG.waitBehind);
    return moved;
  }

  /* steer one man to his (moving) slot — seek + arrive + the smoothing.
   * Followers may catch up at catchUp (115%); no lead-ahead anymore.
   * [v7.0.6] THE STILL STAND: the old near-slot regime was an orbit
   * factory — inside slotArrive (2.2 paces) speed scaled by d/2.2, so a
   * man 0.4 paces off his slot crept at 0.6 paces/s while separation
   * nudged him sideways every tick; the two cancelled into a limit
   * cycle: he CIRCLED his slot forever, heading spinning ±0.8 rad/tick
   * ('they keep rotating to find a way to stand'). The honest physics:
   * a man CLOSE to his post (standR) stops COLD — snapped to the point,
   * velocity zeroed, heading set. Between standR and slotArrive he
   * walks with a hard speed floor (arrive damping never slows a man
   * below walkMin), so he always reaches the stop ring in finite time
   * instead of asymptotically circling it. */
  function steerToFollower(m, s, c, slot, dt, heading, idleStand) {
    if (s.state === 'aboard' || s.state === 'boarding' || s.state === 'landing' || s.state === 'flee') return;
    const fighting = s.state === 'fight';
    if (fighting) {
      /* engaged men keep a SOFT LEASH to their slot: within it they swing
       * free, past it a gentle pull back (the engine's duel continues —
       * this only shortens the drift, it never yanks him out of range) */
      const d0 = dist2d(s.x, s.z, slot.x, slot.z);
      if (d0 <= CFG.fightLeash) return;
      const pull = Math.min(0.5, (d0 - CFG.fightLeash) * 0.25) * dt * 2;
      s.x += (slot.x - s.x) / d0 * pull;
      s.z += (slot.z - s.z) / d0 * pull;
      return;
    }
    const dx = slot.x - s.x, dz = slot.z - s.z;
    const d = Math.hypot(dx, dz);
    if (d < (idleStand ? CFG.standIdleR : CFG.standR)) {
      /* THE STOP RING: close enough to stand. Snap the heading, zero the
       * velocity — the man is a planted body; separation alone may tidy
       * a true overlap, nothing else moves him. */
      if (s.path) s.path = null;
      s.heading = heading;
      s.__tcVx = 0; s.__tcVz = 0;
      return;
    }
    let spd = (m.speedOf(s) || 3.2);
    spd *= d > CFG.waitBehind ? CFG.catchUp : 1;    // catch-up sprint
    if (d < CFG.slotArrive) spd = Math.max(CFG.walkMin, spd * (d / CFG.slotArrive));
    let wx = (dx / d) * spd, wz = (dz / d) * spd;
    const v = smoothVelocity(s, wx, wz, dt);
    const step = Math.hypot(v.vx, v.vz) * dt;
    if (step > 0.0001) {
      s.x += (v.vx / Math.hypot(v.vx, v.vz)) * step;
      s.z += (v.vz / Math.hypot(v.vx, v.vz)) * step;
      s.heading = Math.atan2(dx, dz);
    }
    if (s.path) s.path = null;                      // this layer owns the man
  }

  /* ======================================================================
   * 0f. COMPANY-TO-COMPANY — oriented boxes with margin; the lower
   * priority yields by sliding aside. LANES for same-destination orders.
   * ==================================================================== */
  function companyBox(c) {
    /* [v7.0.4] centered on the formation's span (the general at the
     * front edge), not on the general's post — see CFG.formFront */
    const sin = Math.sin(c.heading), cos = Math.cos(c.heading);
    const cz = CFG.formCenterZ;
    return {
      x: c.anchor.x + cz * sin, z: c.anchor.z + cz * cos, h: c.heading,
      hw: CFG.blockHalfW + CFG.boxMargin, hd: CFG.formHalfD + CFG.boxMargin,
    };
  }
  /* SAT of two OBBs on the ground plane; returns {pushX, pushZ} to part
   * them (world-space, applied to the YIELDING box only) */
  function obbOverlap(A, B) {
    const axes = [];
    for (const b of [A, B]) {
      axes.push({ x: Math.cos(b.h), z: -Math.sin(b.h) });   // local X
      axes.push({ x: Math.sin(b.h), z: Math.cos(b.h) });    // local Z
    }
    const dx = B.x - A.x, dz = B.z - A.z;
    let minPen = Infinity, minAxis = null, minSign = 1;
    for (const ax of axes) {
      const l = Math.hypot(ax.x, ax.z);
      if (l < 1e-6) continue;
      const nx = ax.x / l, nz = ax.z / l;
      const dist = dx * nx + dz * nz;
      const projA = A.hw * Math.abs(Math.cos(A.h) * nx - Math.sin(A.h) * nz)
        + A.hd * Math.abs(Math.sin(A.h) * nx + Math.cos(A.h) * nz);
      const projB = B.hw * Math.abs(Math.cos(B.h) * nx - Math.sin(B.h) * nz)
        + B.hd * Math.abs(Math.sin(B.h) * nx + Math.cos(B.h) * nz);
      const pen = projA + projB - Math.abs(dist);
      if (pen <= 0) return null;
      if (pen < minPen) { minPen = pen; minAxis = { x: nx, z: nz }; minSign = dist >= 0 ? 1 : -1; }
    }
    if (!minAxis) return null;
    return { pushX: minAxis.x * minPen * minSign, pushZ: minAxis.z * minPen * minSign };
  }
  function companyPriority(m, army, c, now) {
    if (c.legionId != null) { const L = legions.get(c.legionId); if (L && L.commander === army.id) return 4; }
    const o = orderOf(army);
    if (o && c.marching) return 3;
    if (o) return 2;
    return 1 + (c.orderAt > 0 ? 0.5 : 0);
  }
  /* resolve company-box overlaps: the lower priority slides smoothly.
   * Yields ACCUMULATE across every overlapping pair (a company squeezed
   * by three neighbours feels all three pushes, not the last one), then
   * the sum is capped at a walk before it is applied to the general. */
  function resolveCompanyBoxes(m, dt, now) {
    const list = playerCompanies(m);
    for (const a of list) {
      const c = companies.get(a.id);
      if (c) c.__yieldSum = { x: 0, z: 0 };
    }
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const A = list[i], B = list[j];
        const ca = companies.get(A.id), cb = companies.get(B.id);
        if (!ca || !cb) continue;
        if (ca.legionId != null && ca.legionId === cb.legionId) continue;   // one lattice
        if (A.boatId || B.boatId) continue;
        /* docked companies glide on their own — let them land first */
        if (ca.dock || cb.dock) continue;
        const boxA = companyBox(ca), boxB = companyBox(cb);
        const ov = obbOverlap(boxA, boxB);
        if (!ov) continue;
        const pa = companyPriority(m, A, ca, now);
        const pb = companyPriority(m, B, cb, now);
        const yielder = pa === pb ? (A.id < B.id ? cb : ca) : (pa < pb ? cb : ca);
        /* the push direction: AWAY from the other box (SAT's min axis,
         * signed toward the yielder) */
        const l = Math.hypot(ov.pushX, ov.pushZ) || 1;
        const mag = Math.min(2.2, l) * dt * 1.6;
        const away = (yielder === cb) ? 1 : -1;
        if (!yielder.__yieldSum) yielder.__yieldSum = { x: 0, z: 0 };
        yielder.__yieldSum.x += (ov.pushX / l) * mag * away;
        yielder.__yieldSum.z += (ov.pushZ / l) * mag * away;
      }
    }
    /* cap the accumulated yield at a brisk walk, hand it to pass 9 */
    for (const a of list) {
      const c = companies.get(a.id);
      if (!c) continue;
      if (!c.__yieldSum) { c.yieldOf = { x: 0, z: 0 }; continue; }
      const l = Math.hypot(c.__yieldSum.x, c.__yieldSum.z);
      const cap = 2.4 * dt;
      if (l > cap && l > 1e-6) {
        c.yieldOf = { x: c.__yieldSum.x / l * cap, z: c.__yieldSum.z / l * cap };
      } else {
        c.yieldOf = { x: c.__yieldSum.x, z: c.__yieldSum.z };
      }
    }
  }

  /* ======================================================================
   * 0g. THE LEGION — linked companies in one lattice, one heading, one
   * speed. The senior company (most men, knight general) commands.
   * ==================================================================== */
  let legionSeq = 0;
  const LEGION_CELL_ORDER = [
    { rank: 0, col: 0 }, { rank: 0, col: -1 }, { rank: 0, col: 1 },
    { rank: 1, col: 0 }, { rank: 1, col: -1 }, { rank: 1, col: 1 },
    { rank: 2, col: 0 }, { rank: 2, col: -1 }, { rank: 2, col: 1 },
  ];
  function legionOfId(id) { return legions.get(id) ?? null; }
  function commanderOf(L) { return state.military && L ? state.military.armies.get(L.commander) : null; }

  /* create or extend a legion around a commander; returns the legion */
  function formLegion(m, armyIds, opts) {
    const quiet = opts && opts.quiet;
    const armiesList = armyIds.map(id => m.armies.get(id)).filter(a => a && a.kingdomId === 0 && a.soldiers.length && !a.boatId);
    if (armiesList.length < 2) { if (!quiet) toast('Select two or more companies to link'); return null; }
    /* the commander: most men, knight general breaks ties */
    armiesList.sort((a, b) => {
      const ka = (leaderOf(a) || {}).type === 'knight' ? 1 : 0;
      const kb = (leaderOf(b) || {}).type === 'knight' ? 1 : 0;
      if (ka !== kb) return kb - ka;
      return b.soldiers.length - a.soldiers.length;
    });
    const cmd = armiesList[0];
    let L = null;
    const cc = companies.get(cmd.id);
    if (cc && cc.legionId != null) L = legions.get(cc.legionId);
    if (!L) {
      L = {
        id: ++legionSeq,
        commander: cmd.id,
        members: [],              // army ids, commander first
        heading: cc ? cc.heading : 0,
        peeling: [],              // single-file order while narrow
        peelT: 0,
        anim: 'linking',          // linking -> locked
        bornAt: m.sim.time,
        name: null,
      };
      legions.set(L.id, L);
    } else {
      L.commander = cmd.id;
    }
    /* rank the joiners: knight-heavy forward, archer-heavy back */
    const others = armiesList.slice(1);
    others.sort((a, b) => knightShare(m, b) - knightShare(m, a));
    const roster = [cmd, ...others];
    /* assign lattice cells: commander center-front; same-rank cells fill
     * center, left, right; then rank 1, then rank 2 (the reserve) */
    L.members = roster.map(a => a.id);
    let cellIdx = 0;
    for (const a of roster) {
      const c = companies.get(a.id) || companyOf(a);
      /* keep any existing cell if this legion already had one for him */
      const keepCell = (c.legionId === L.id && c.cell) ? c.cell : null;
      c.legionId = L.id;
      c.cell = keepCell || LEGION_CELL_ORDER[cellIdx++];
    }
    cc.cell = { rank: 0, col: 0 };                    // the commander, always
    L.heading = cc.heading;
    L.name = `Legion of ${roster.length}`;
    L.anim = 'linking';
    L.linkAt = m.sim.time;
    for (const a of roster) {
      const c = companies.get(a.id);
      /* the docking glide: ease-in into the lattice cell over dockTime */
      beginDock(m, a, c, legionCellWorld(L, c));
      c.tighten = 1;                        // the ranks tighten as they dock
    }
    if (!quiet) {
      m.sim.addEvent(0, 'war', `${L.name} is linked — ${cmd.name} takes the command`);
      toast(`Companies linked: ${L.name}`);
      try { window.__tcAudio && window.__tcAudio.play('horn', { gain: 0.5 }); } catch (err) {}
    }
    state.selection = [...L.members];                 // the legion stands selected
    refreshPanel();
    return L;
  }
  function knightShare(m, army) {
    const men = soldiersOf(army);
    if (!men.length) return 0;
    return men.filter(s => s.type === 'knight').length / men.length;
  }
  /* the world position of a company's lattice cell (its anchor post) */
  function legionCellWorld(L, c) {
    const cmd = companies.get(L.commander);
    const base = cmd ? cmd.anchor : c.anchor;
    const fw = L.heading;
    const sinH = Math.sin(fw), cosH = Math.cos(fw);
    const CELL_W = CFG.blockHalfW * 2 + CFG.boxMargin + 1.2;
    const CELL_D = CFG.formHalfD * 2 + CFG.boxMargin + 0.6;
    /* peel mode: single file of blocks behind the commander */
    if (L.peeling.length) {
      const idx = L.peeling.indexOf(c.id);
      if (idx > 0) {
        const off = idx * (CFG.formHalfD * 2 + 2.2);
        return { x: base.x - sinH * off, z: base.z - cosH * off };
      }
      return { x: base.x, z: base.z };
    }
    const cell = c.cell || { rank: 1, col: 0 };
    const lx = cell.col * CELL_W;
    const lz = -cell.rank * CELL_D;
    return {
      x: base.x + lx * cosH + lz * sinH,
      z: base.z - lx * sinH + lz * cosH,
    };
  }
  /* the docking glide (ease-in-out over dockTime), never a teleport.
   * [v7.0.5] A lattice cell can land on a house (the legion forms where
   * the commander stands) — the member would then press against the
   * wall all hold long. The dock target slides to standable ground
   * first, exactly like every other post. */
  function beginDock(m, army, c, to) {
    try {
      if (to && m.sim && m.sim.grid && !m.sim.grid.isWalkableAt(to.x, to.z)) {
        const fit = slidePostToFits(m, to.x, to.z, c.heading);
        to = { x: fit.x, z: fit.z };
      }
    } catch (err) {}
    c.dock = { t: 0, from: { x: c.anchor.x, z: c.anchor.z }, to: { x: to.x, z: to.z } };
  }
  function stepDock(c, dt) {
    if (!c.dock) return;
    c.dock.t += dt / CFG.dockTime;
    const t = clamp(c.dock.t, 0, 1);
    const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;   // easeInOut
    c.anchor.x = c.dock.from.x + (c.dock.to.x - c.dock.from.x) * e;
    c.anchor.z = c.dock.from.z + (c.dock.to.z - c.dock.from.z) * e;
    if (t >= 1) c.dock = null;
  }

  /* unlink: rear companies step back first; ribbons fade */
  function unlinkLegion(m, L, opts) {
    const quiet = opts && opts.quiet;
    const rearFirst = [...L.members].sort((a, b) => {
      const ca = companies.get(a), cb = companies.get(b);
      return (cb.cell ? cb.cell.rank : 0) - (ca.cell ? ca.cell.rank : 0);
    });
    for (const id of rearFirst) {
      const a = m.armies.get(id);
      const c = companies.get(id);
      if (!a || !c) continue;
      c.legionId = null;
      c.cell = null;
      c.dock = null;
      c.unlinkFade = CFG.unlinkFade;            // the ribbons fade out
      /* rear companies step back one pace before turning away */
      if (c.cell ? c.cell.rank > 0 : false) { /* noop */ }
    }
    if (!quiet) {
      m.sim.addEvent(0, 'war', `${L.name} unlinks — each company takes its own road`);
      toast('The legion unlinks');
    }
    legions.delete(L.id);
    refreshPanel();
  }
  /* dissolve every legion touching a set of armies (an order not the
   * group's own unlinks the rest of the legion) */
  function dissolveTouching(m, armyIds) {
    const seen = new Set();
    for (const id of armyIds) {
      const c = companies.get(id);
      if (!c || c.legionId == null || seen.has(c.legionId)) continue;
      seen.add(c.legionId);
      const L = legions.get(c.legionId);
      if (L) unlinkLegion(m, L, { quiet: false });
    }
  }

  /* auto-dock: idle companies within linkRange for linkIdleSec */
  let nextDockCheck = 0;
  function autoDock(m, now) {
    if (now < nextDockCheck) return;
    nextDockCheck = now + 1.0;
    const list = playerCompanies(m);
    const idle = list.filter(a => {
      const c = companies.get(a.id);
      if (!c || a.boatId) return false;
      const o = orderOf(a);
      if (o || c.engaged || c.broken || c.legionId != null || c.dock) return false;
      if (!c.idleSince) { c.idleSince = now; return false; }
      return now - c.idleSince >= CFG.linkIdleSec;
    });
    if (idle.length < 2) { for (const a of list) { const c = companies.get(a.id); if (c && (orderOf(a) || c.engaged)) c.idleSince = 0; } return; }
    for (let i = 0; i < idle.length; i++) {
      for (let j = i + 1; j < idle.length; j++) {
        const ca = companies.get(idle[i].id), cb = companies.get(idle[j].id);
        if (!ca || !cb) continue;
        if (ca.legionId != null && ca.legionId === cb.legionId) continue;
        const d = dist2d(ca.anchor.x, ca.anchor.z, cb.anchor.x, cb.anchor.z);
        if (d <= CFG.linkRange + CFG.formHalfD * 2) {
          /* merge legions if both are already linked */
          const ids = ca.legionId != null && cb.legionId != null
            ? [...legions.get(ca.legionId).members, ...legions.get(cb.legionId).members]
            : ca.legionId != null ? [...legions.get(ca.legionId).members, idle[j].id]
              : cb.legionId != null ? [...legions.get(cb.legionId).members, idle[i].id]
                : [idle[i].id, idle[j].id];
          formLegion(m, [...new Set(ids)], {});
          return;                     // one dock per cadence
        }
      }
    }
  }

  /* the legion tick: one heading (0.9 rad/s), one speed (the slowest
   * company), narrow peels the lattice into single file */
  function legionTick(m, dt, now) {
    for (const L of legions.values()) {
      if (!L.members.length || !m.armies.get(L.commander)) { legions.delete(L.id); continue; }
      const cmd = m.armies.get(L.commander);
      const cc = companies.get(cmd.id);
      if (!cc) { legions.delete(L.id); continue; }
      /* the lock: once every member's dock has landed, the legion is one
       * body — ribbons, the merged outline, the horn already played */
      if (L.anim === 'linking' && m.sim.time - (L.linkAt ?? 0) > CFG.dockTime + 0.2) {
        const allLanded = L.members.every(id => { const c = companies.get(id); return c && !c.dock; });
        if (allLanded) L.anim = 'locked';
      }
      /* the legion is a rigid body: the commander's company carries it;
       * every member's heading follows the ONE smoothed heading */
      const marching = L.members.some(id => {
        const a = m.armies.get(id);
        const c = companies.get(id);
        return a && c && c.marching;
      });
      if (marching) {
        /* legion speed = the slowest member's pace */
        let slowest = Infinity;
        for (const id of L.members) {
          const a = m.armies.get(id);
          const c = companies.get(id);
          if (!a || !c) continue;
          for (const sid of a.soldiers) {
            const s = m.soldiers.get(sid);
            if (s) slowest = Math.min(slowest, m.speedOf(s) || 3.2);
          }
        }
        const pace = (isFinite(slowest) ? slowest : 3.2) * CFG.marchPace;
        cc.__legionPace = pace;
      } else cc.__legionPace = null;
      /* the peel: when the commander is narrow, members behind take
       * single-file cells one every peelEvery seconds */
      if (cc.narrow >= 1.5 && !L.peeling.length) {
        L.peeling = [...L.members];
        L.peelT = 0;
      } else if (cc.narrow <= 0.01 && L.peeling.length) {
        L.peeling = [];
        for (const id of L.members) {
          const a = m.armies.get(id);
          const c = companies.get(id);
          if (a && c && !c.dock) beginDock(m, a, c, legionCellWorld(L, c));
        }
      }
      if (L.peeling.length) L.peelT += dt;
    }
  }

  /* ======================================================================
   * 0h. BATTLE SENSE, MORALE, FLEE, THE BATTLE LINE (v6, kept whole —
   * combat itself is NOT rewritten in this stage; the men just keep a
   * soft leash to their slots and the rear ranks of a legion hold).
   * ==================================================================== */
  function senseEnemy(m, army, c) {
    c.enemyMass = null; c.engaged = false;
    const men = soldiersOf(army);
    if (!men.length) return;
    const cen = centroidOf(army);
    if (!cen) return;
    const foe = m.nearestEnemySoldier(0, cen.x, cen.z, CFG.battleSense);
    if (!foe) return;
    c.enemyMass = { x: foe.x, z: foe.z, armyId: foe.armyId };
    for (const s of men) {
      if (dist2d(s.x, s.z, foe.x, foe.z) < 6.5) { c.engaged = true; break; }
    }
  }

  function moraleTick(m, army, c, men, dt) {
    if (c.engaged && c.enemyMass && c.enemyMass.armyId) {
      const foeArmy = m.armies.get(c.enemyMass.armyId);
      if (foeArmy && foeArmy.soldiers.length > men.length * 1.6) {
        c.morale -= CFG.outnumberDrain * dt;
      }
    }
    c.wavering = c.morale < CFG.moraleWaver && c.morale >= CFG.moraleBreak;
    if (c.morale < CFG.moraleBreak && !c.broken) breakCompany(m, army, c, men);
  }
  function moraleOnCasualty(m, soldier) {
    const army = soldier.armyId ? m.armies.get(soldier.armyId) : null;
    if (!army || army.kingdomId !== 0) return;
    const c = companies.get(army.id);
    if (!c) return;
    const wasLeader = army.leaderId === soldier.id;
    if (c.morale != null) c.morale -= CFG.moraleCasualty * (wasLeader ? 2 : 1);
    if (wasLeader && c.morale != null) c.morale -= CFG.moraleLeader;
    /* the slot bookkeeping: close up the fallen man's cell. The promotion
     * itself is the removeSoldier wrap's single act (never twice) */
    const cell = c.slots.indexOf(soldier.id);
    if (cell >= 0) { c.slots[cell] = null; slotCloseUp(c, cell); }
  }
  function breakCompany(m, army, c, men) {
    c.broken = true;
    try {
      const home = m.sim.castlePos(0);
      for (const s of men) {
        if (s.state === 'aboard' || s.state === 'boarding') continue;
        if (s.state === 'fight') s.targetRef = null;
        s.state = 'flee';
        s.path = null;
        s.scanTimer = 2.5;
        if (home) { const ang = idHash01(s.id, 23) * Math.PI * 2; m.setPath(s, home.x + Math.sin(ang) * 3, home.z + Math.cos(ang) * 3); }
      }
      m.sim.addEvent(0, 'war', `${army.name} breaks — the banner falls and the men run for home`);
      toast(`${army.name} breaks!`);
    } catch (err) { /* the break must never stall a tick */ }
  }
  function fleeTick(m, army, c, men, dt) {
    let running = false;
    const home = m.sim.castlePos(0);
    for (const s of men) {
      if (s.state !== 'flee') continue;
      running = true;
      if (home) {
        if (!s.path && (s.scanTimer -= dt) <= 0) {
          s.scanTimer = 1.2;
          const ang = idHash01(s.id, 23) * Math.PI * 2;
          m.setPath(s, home.x + Math.sin(ang) * 3, home.z + Math.cos(ang) * 3);
        }
        if (s.path) m.advance(s, dt, (m.speedOf(s) || 3.2) * 1.12);
        if (dist2d(s.x, s.z, home.x, home.z) < 14) { s.state = 'garrison'; s.path = null; }
      } else { s.state = 'garrison'; }
    }
    c.morale = Math.min(100, c.morale + CFG.moraleRecover * 1.4 * dt);
    if (!running || c.morale > 45) {
      c.broken = false;
      m.sim.addEvent(0, 'war', `${army.name} rallies — shame bends the knee, and the men reform`);
      toast(`${army.name} rallies`);
      for (const s of men) if (s.state === 'flee') { s.state = 'garrison'; s.path = null; }
    }
  }

  /* the battle line: an engaged company fights as a formation (the v6
   * line, adapted to the block); a legion's FRONT companies engage while
   * the rear holds its lattice cell */
  function battleTick(m, army, c, dt) {
    const foe = c.enemyMass;
    const men = soldiersOf(army);
    if (!foe || !men.length) return;
    /* a rear-rank legion company holds its cell instead of piling in */
    if (c.legionId != null) {
      const L = legions.get(c.legionId);
      if (L && c.cell && c.cell.rank > 0 && !c.broken) {
        const cellW = legionCellWorld(L, c);
        const slots = liveSlots(c);
        for (let i = 0; i < c.slots.length; i++) {
          const s = c.slots[i] ? m.soldiers.get(c.slots[i]) : null;
          if (!s || s.state === 'aboard' || s.state === 'flee') continue;
          if (s.state === 'fight') continue;             // already committed
          const sw = slotWorld(c, i, slots, null);
          steerToFollower(m, s, c, { x: cellW.x + (sw.x - c.anchor.x), z: cellW.z + (sw.z - c.anchor.z) }, dt, L.heading);
        }
        return;
      }
    }
    const cen = centroidOf(army);
    const axis = Math.atan2(foe.x - cen.x, foe.z - cen.z);
    c.battleAxis = axis;
    c.heading = easeHeading(c.heading == null ? axis : c.heading, axis, 2.2 * dt);
    const press = { x: cen.x + Math.sin(c.heading) * CFG.pressSpeed, z: cen.z + Math.cos(c.heading) * CFG.pressSpeed };
    const ordered = [];
    {
      const leader = men.find(s => s.id === army.leaderId) || null;
      const knights = [], archers = [];
      for (const s of men) {
        if (leader && s.id === leader.id) continue;
        (s.type === 'knight' ? knights : archers).push(s);
      }
      knights.sort((a, b) => (a.id < b.id ? -1 : 1));
      archers.sort((a, b) => (a.id < b.id ? -1 : 1));
      ordered.push(...(leader ? [leader] : []), ...knights, ...archers);
    }
    const totalKnights = ordered.filter(s => s.type === 'knight').length;
    const frontCount = Math.max(1, Math.min(CFG.lineMaxFiles, totalKnights));
    let frontPlaced = 0, archerPlaced = 0, reservePlaced = 0;
    for (let qi = 0; qi < ordered.length; qi++) {
      const s = ordered[qi];
      const slotIdx = qi;
      let slot;
      const isFront = slotIdx === 0 || (s.type === 'knight' && frontPlaced < frontCount);
      if (isFront) {
        const file = slotIdx === 0 ? 0 : (frontPlaced % frontCount) - (frontCount - 1) / 2;
        if (slotIdx !== 0) frontPlaced++;
        slot = { x: press.x + Math.cos(c.heading) * file * CFG.fileSpacing, z: press.z - Math.sin(c.heading) * file * CFG.fileSpacing };
      } else if (s.type === 'archer') {
        const rank = Math.floor(archerPlaced / CFG.lineMaxFiles);
        const file = (archerPlaced % CFG.lineMaxFiles) - (Math.min(CFG.lineMaxFiles, ordered.length - frontCount) - 1) / 2;
        archerPlaced++;
        const band = CFG.archerBand + rank * CFG.rankSpacing;
        slot = { x: press.x - Math.sin(c.heading) * band + Math.cos(c.heading) * file * CFG.fileSpacing, z: press.z - Math.cos(c.heading) * band - Math.sin(c.heading) * file * CFG.fileSpacing };
      } else {
        const rank = 1 + Math.floor(reservePlaced / CFG.lineMaxFiles);
        const file = (reservePlaced % CFG.lineMaxFiles) - (CFG.lineMaxFiles - 1) / 2;
        reservePlaced++;
        slot = { x: press.x - Math.sin(c.heading) * (rank * CFG.rankSpacing) + Math.cos(c.heading) * file * CFG.fileSpacing, z: press.z - Math.cos(c.heading) * (rank * CFG.rankSpacing) - Math.sin(c.heading) * file * CFG.fileSpacing };
      }
      /* engaged men keep the soft leash: steering returns early while
       * they fight within `fightLeash` of the slot */
      steerToFollower(m, s, c, slot, dt, c.heading);
    }
    c.flanked = false;
    const foeArmy = foe.armyId ? m.armies.get(foe.armyId) : null;
    if (foeArmy && foeArmy.soldiers.length) {
      const fc = centroidOf(foeArmy);
      if (fc) {
        const foeHeading = (companies.get(foeArmy.id) || {}).battleAxis ?? (companies.get(foeArmy.id) || {}).heading ?? axis;
        let rel = Math.atan2(cen.x - fc.x, cen.z - fc.z) - foeHeading;
        while (rel > Math.PI) rel -= Math.PI * 2;
        while (rel < -Math.PI) rel += Math.PI * 2;
        c.flanked = Math.abs(rel) > Math.PI * 0.62;
      }
    }
  }

  /* ======================================================================
   * 1. BOOT — follow the engine across world (re)loads
   * ==================================================================== */
  let lastSim = null, lastInteraction = null, lastGp = null, lastWarRender = null, lastEngine = null;

  /* [v2.4] THE PROMISED RETURN — kept whole from v6 */
  const ordersStash = { payload: null, seed: null, time: null, last: null };

  function wrapEngineLoadSave(engine) {
    if (!engine || engine.__tcArmiesLoad) return;
    try {
      engine.__tcArmiesLoad = true;
      /* [v7.0.1] THE CLEAN SLATE: any world load — Forge a New Kingdom,
       * a save resumed, a fresh match — begins here. The old world's
       * companies, legions, selection, control groups and the stashed
       * orders die NOW, not a poll-cycle later; a deleted save can never
       * whisper its orders into a kingdom forged after it. */
      const slate = function () {
        ordersStash.payload = null;
        ordersStash.last = null;
        ordersStash.seed = null;
        ordersStash.time = null;
        state.selection = [];
        state.armed = null;
        state.groups = {};
        state.dragBox = null;
        /* [v7.0.7] a world change kills any live select-drag: the camera's
         * pan must not stay suppressed into the new world */
        try {
          const it = state.interaction;
          if (it && it.opts && it.opts.cameraCtl) it.opts.cameraCtl.panEnabled = true;
        } catch (err) {}
        companies.clear();
        legions.clear();
        spatial = { cell: 2.2, grid: new Map(), stamp: -1 };
        for (const g of state.camps.values()) disposeGroup(g);
        state.camps.clear();
        clearVisuals();
        if (window.__tcRail) window.__tcRail.hide('desert');
      };
      try {
        if (typeof engine.loadWorld === 'function' && !engine.__tcArmiesWorld) {
          engine.__tcArmiesWorld = true;
          const origWorld = engine.loadWorld.bind(engine);
          engine.loadWorld = function (setup) { slate(); return origWorld(setup); };
        }
      } catch (err) { /* the poll-based reset below still covers us */ }
      if (typeof engine.loadSave !== 'function') return;
      const orig = engine.loadSave.bind(engine);
      engine.loadSave = function (save) {
        try {
          if (save && save.sim && save.sim.war) {
            ordersStash.payload = save.sim.war;
            ordersStash.seed = save.setup && save.setup.seed;
            ordersStash.time = typeof save.sim.time === 'number' ? save.sim.time : null;
          }
        } catch (err) {}
        return orig(save);
      };
    } catch (err) {}
  }

  function applySavedOrders(m, data) {
    try {
      if (!m || !data || !Array.isArray(data.armies)) return;
      for (const saved of data.armies) {
        if (!saved || !saved.tc) continue;
        const live = m.armies.get(saved.id);
        if (!live) continue;
        live.__tcOrder = saved.tc.order ? sanitizeOrder(saved.tc.order) : null;
        live.__tcStance = saved.tc.stance === 'aggressive' ? 'aggressive' : 'defensive';
        const cc = companies.get(live.id) || companyOf(live);
        if (saved.tc.formation && FORMATIONS.includes(saved.tc.formation)) {
          cc.shape = saved.tc.formation === 'block' ? 'block' : saved.tc.formation;
          live.__tcFormation = cc.shape;
        }
        if (typeof saved.tc.morale === 'number') cc.morale = Math.max(0, Math.min(100, saved.tc.morale));
        /* v7: the permanent slot table rides home */
        if (Array.isArray(saved.tc.slots) && saved.tc.slots.length === 10) {
          const roster = new Set(live.soldiers);
          const clean = saved.tc.slots.map(id => (id && roster.has(id)) ? id : null);
          if (clean.filter(Boolean).length === live.soldiers.length) cc.slots = clean;
        } else {
          buildSlotsFromRoster(m, live, cc);       // old save: build fresh
        }
        /* v7: the legion link graph rides home */
        if (saved.tc.legion != null && Array.isArray(saved.tc.legion.members)) {
          cc.savedLegion = saved.tc.legion;
        }
      }
      /* second pass: rebuild legions from the saved graph */
      const rebuilt = new Set();
      for (const saved of data.armies) {
        if (!saved || !saved.tc || !saved.tc.legion) continue;
        const live = m.armies.get(saved.id);
        if (!live || rebuilt.has(saved.tc.legion.members[0])) continue;
        const members = saved.tc.legion.members.map(id => m.armies.get(id)).filter(Boolean);
        if (members.length >= 2) {
          const L = formLegion(m, members.map(a => a.id), { quiet: true });
          if (L) { L.anim = 'locked'; for (const id of L.members) { const cc = companies.get(id); if (cc) { cc.dock = null; } } rebuilt.add(L.commander); }
        }
      }
    } catch (err) { /* old saves simply carry no orders */ }
  }

  function ensurePatched() {
    const engine = window.__engine;
    if (!engine || typeof engine.getGameplay !== 'function') return;
    const gp = engine.getGameplay && engine.getGameplay();
    if (!gp || !gp.sim || !gp.interaction || !gp.buildingRender) return;

    state.engine = engine;
    state.gp = gp;

    if (engine !== lastEngine) {
      wrapEngineLoadSave(engine);
      lastEngine = engine;
    }

    if (gp.sim !== lastSim) {
      // fresh world (or first world) — reset everything bound to a sim
      for (const g of state.camps.values()) disposeGroup(g);
      state.camps.clear();
      clearVisuals();
      state.selection = [];
      state.armed = null;
      state.groups = {};
      if (window.__tcRail) window.__tcRail.hide('desert');   // no stale alarms
      state.sim = gp.sim;
      state.military = gp.sim.military;
      companies.clear();
      legions.clear();
      legionSeq = 0;
      patchMilitary(state.military);
      patchDesert(state.military);         // the desertion watch
      adoptAllCompanies(state.military);   // v7: every army -> a company
      lastSim = gp.sim;
      /* THE PROMISED RETURN: apply (or spend) the stashed orders now */
      let applyNow = null;
      if (ordersStash.payload) {
        const st = { payload: ordersStash.payload, seed: ordersStash.seed, time: ordersStash.time };
        ordersStash.last = st;
        ordersStash.payload = null;
        const seedOk = st.seed == null || (gp.sim.world && st.seed === gp.sim.world.seed);
        const timeOk = st.time == null || (typeof gp.sim.time === 'number' && Math.abs(gp.sim.time - st.time) < 90);
        if (seedOk && timeOk) applyNow = st.payload;
      } else if (ordersStash.last) {
        const st = ordersStash.last;
        if (st.seed != null && gp.sim.world && st.seed === gp.sim.world.seed &&
            typeof gp.sim.time === 'number' && typeof st.time === 'number' &&
            Math.abs(gp.sim.time - st.time) < 90) {
          applyNow = st.payload;
        } else {
          ordersStash.last = null;        /* a different world — spent */
        }
      }
      if (applyNow) applySavedOrders(state.military, applyNow);
    }
    if (gp.warRender !== lastWarRender) {
      state.warRender = gp.warRender;
      lastWarRender = gp.warRender;
    }
    if (gp.interaction !== lastInteraction) {
      state.interaction = gp.interaction;
      wireCommandInput();
      lastInteraction = gp.interaction;
    }
    if (gp !== lastGp) {
      patchGameplay(gp);
      lastGp = gp;
    }
    if (!state.three && !recoverThree()) return;
    ensureVisuals();
    ensurePanel();
    state.booted = true;
  }

  /* v7: on world load, every player army becomes a named company; v6
   * merged hosts (a save with 30 men in one army) split into tens */
  function adoptAllCompanies(m) {
    try {
      const k = m.kingdom && m.kingdom[0];
      if (!k) return;
      /* split overflow first (old saves) */
      let no = 0;
      const seen = new Set();
      for (const id of [...k.armies]) {
        const a = m.armies.get(id);
        if (!a || a.kingdomId !== 0) continue;
        splitOverflow(m, a);
      }
      let maxNo = 0;
      for (const c2 of companies.values()) maxNo = Math.max(maxNo, c2.no);
      for (const id of k.armies) {
        const a = m.armies.get(id);
        if (!a || a.kingdomId !== 0 || !a.soldiers.length) continue;
        maxNo++;
        seen.add(id);
        adoptCompany(m, a, maxNo);
      }
    } catch (err) { console.warn('[tc_armies] adopt', err); }
  }

  function boot() { try { ensurePatched(); } catch (err) { console.warn('[tc_armies]', err); } }
  boot();
  setInterval(boot, TICK_MS);
  setInterval(function () { desertionWatch(); }, 500);   // the desertion watch breathes at 2Hz
  window.addEventListener('load', boot);

  /* pull the game's own THREE classes off live instances (v6, kept) */
  function recoverThree() {
    try {
      const gp = state.gp, wr = gp && gp.warRender;
      if (!wr || !wr.group || !wr.group.children) return false;
      let plain = null;
      try { if (!wr.selRing && typeof wr.updateSelRing === 'function') wr.updateSelRing(); } catch (err) {}
      if (wr.selRing && wr.selRing.geometry) plain = wr.selRing;
      if (!plain) {
        for (const c of wr.group.children) {
          if (c && c.geometry && c.geometry.attributes && c.geometry.attributes.position && !c.isInstancedMesh) { plain = c; break; }
        }
      }
      const aMesh = plain;
      if (!aMesh || !aMesh.geometry || !aMesh.geometry.attributes.position) return false;
      const geo = aMesh.geometry;
      const T = {
        Group: wr.group.constructor,
        Mesh: aMesh.constructor,
        BufferGeometry: geo.constructor,
        Float32BufferAttribute: geo.attributes.position.constructor,
        Color: (aMesh.material && aMesh.material.color && aMesh.material.color.constructor) || null,
        BasicMaterial: (state.interaction && state.interaction.outlineMat || aMesh.material).constructor,
        Vector3: (state.interaction && state.interaction._pickVec && state.interaction._pickVec.constructor) || null,
      };
      if (!T.Vector3) return false;
      if (T.Mesh && T.Mesh.prototype && T.Mesh.prototype.isInstancedMesh) return false;
      state.three = T;
      return true;
    } catch (err) { return false; }
  }

  /* geometry builder — flat-shaded, vertex-coloured (house pattern) */
  function builder() {
    const pos = [], nrm = [], col = [], idx = [];
    function pushTri(ax, ay, az, bx, by, bz, cx, cy, cz, r, g, b) {
      const ux = bx - ax, uy = by - ay, uz = bz - az;
      const vx = cx - ax, vy = cy - ay, vz = cz - az;
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      const base = pos.length / 3;
      pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
      nrm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
      col.push(r, g, b, r, g, b, r, g, b);
      idx.push(base, base + 1, base + 2);
    }
    function pushQuad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, r, g, b) {
      pushTri(ax, ay, az, bx, by, bz, cx, cy, cz, r, g, b);
      pushTri(ax, ay, az, cx, cy, cz, dx, dy, dz, r, g, b);
    }
    function build(T) {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(pos), 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(new Float32Array(nrm), 3));
      g.setAttribute('color', new T.Float32BufferAttribute(new Float32Array(col), 3));
      g.setIndex(idx);
      return g;
    }
    return { pushTri, pushQuad, build, counts: () => pos.length / 3 };
  }

  function disposeGroup(g) {
    try {
      g.traverse(o => {
        if (o.geometry && !(o.userData && o.userData.__tcSharedGeo)) o.geometry.dispose();
        if (o.material && o.material.__tcOwned) o.material.dispose();
      });
      if (g.parent) g.parent.remove(g);
    } catch (err) { /* never stall a frame over cleanup */ }
  }

  function markerMat(hex, opacity) {
    const T = state.three;
    const m = new T.BasicMaterial({ color: hex, transparent: opacity < 1, opacity: opacity ?? 1, depthWrite: false, side: 2 });
    m.__tcOwned = true;
    m.__tcIsBasic = true;
    return m;
  }

  /* ======================================================================
   * 2. THE MILITARY BRAIN — the engine patches and the company tick
   * ==================================================================== */
  function patchMilitary(m) {
    if (!m || m.__tcArmiesPatched) return;
    m.__tcArmiesPatched = true;

    const origTick = m.tick.bind(m);
    m.tick = function (dt) {
      const t0 = performance.now();
      origTick(dt);
      try { brain(this, dt); } catch (err) { console.warn('[tc_armies] brain', err); }
      state.tickMs = state.tickMs * 0.9 + (performance.now() - t0) * 0.1;
    };

    /* stance / order leashes, enforced before the engine's own fight logic */
    const origFight = m.tickFight.bind(m);
    m.tickFight = function (s, dt) {
      try { if (leashViolation(this, s)) return; } catch (err) { /* never stall a duel */ }
      return origFight(s, dt);
    };

    /* THE ENGINE BUG THIS MODULE HAS TO FIX (v6, kept): lo() string-pulls
     * an unobstructed route down to a single point and setPath rejects
     * it. The ranks can never close up without the lineClear fallback. */
    const origSetPath = m.setPath.bind(m);
    m.setPath = function (s, x, z) {
      if (origSetPath(s, x, z)) return true;
      try {
        if (Math.hypot(x - s.x, z - s.z) < 0.6) return false;
        if (this.sim.grid.lineClear(s.x, s.z, x, z)) {
          s.path = [{ x, z }];
          s.pathIndex = 0;
          s.pathFailAt = null;
          return true;
        }
      } catch (err) { /* fall through: keep the engine's verdict */ }
      return false;
    };

    /* v7: THE ANCHOR WAR — the engine's refreshAnchor re-anchors an
     * army whenever yards complete or armies change, and tickGarrison
     * then paths every man to the engine's 3x3 slots, fighting this
     * layer's formation every tick. For the player's crown the anchor
     * stays NULL: this layer owns where the company stands (posts set
     * their own c.anchor; the engine's anchor is never consulted). */
    const origRefreshAnchor = m.refreshAnchor.bind(m);
    m.refreshAnchor = function (army) {
      try {
        if (army && army.kingdomId === 0) {
          if (army.anchor) army.anchor = null;      // stay ours
          return;
        }
      } catch (err) { /* never stall the engine's own anchoring */ }
      return origRefreshAnchor(army);
    };

    /* v7: the company A* — the general's path is the company's path.
     * Wrapped so the engine's own flows (embark, invade) that set a
     * leader path still march the company as one body. */
    const origJoinArmy = m.joinArmy.bind(m);
    m.joinArmy = function (kingdomId, soldier, yard) {
      const r = origJoinArmy(kingdomId, soldier, yard);
      try {
        /* [v7.0.6] THE HONEST RETURN: the engine's joinArmy returns
         * NOTHING (undefined) — gating the slot assignment on its return
         * value meant only a company's FIRST man was ever slotted. The
         * other nine joined with no slot, no cell, no post: they stood
         * where they were drafted forever, and a march carried the
         * general alone across the realm while his men waved from the
         * yard. THE armies-don't-follow bug. The roster is the truth now:
         * a player soldier joined an army of the player's crown. */
        if (kingdomId === 0 && soldier.armyId) {
          const army = this.armies.get(soldier.armyId);
          if (army && army.kingdomId === 0 && army.soldiers.includes(soldier.id)) {
          /* a company is FULL at ten men: overflow raises a new company
           * (the engine's squadSize is also 10, but a v6 save or a
           * mod-era merge may have exceeded it) */
          if (army.soldiers.length > 10) {
            const moved = splitOneOut(this, army, soldier);
            if (moved) return moved;
          }
          {
            const c = companies.get(army.id) || companyOf(army);
            const cell = slotJoin(c, army, soldier);
            /* the roll-call stagger: he falls in after a beat */
            c.spawnQueue.push({ id: soldier.id, t: CFG.rollCall * (c.spawnQueue.length + 1) });
            army.anchor = null;                     // this layer owns the ranks
            if (!army.name || !/Company/.test(army.name)) adoptAllCompanies(this);
          }
          }
        }
      } catch (err) { /* never stall a draft */ }
      return r;
    };

    /* v7: death bookkeeping — close up the file, promote the general the
     * SLOT-aware way (the engine picks soldiers[0], which may be an
     * archer standing in the rear) */
    const origRemoveSoldier = m.removeSoldier.bind(m);
    m.removeSoldier = function (soldier, msg) {
      try {
        if (soldier && soldier.kingdomId === 0 && soldier.armyId) {
          const c = companies.get(soldier.armyId);
          const army = this.armies.get(soldier.armyId);
          if (c && army) {
            /* moraleOnCasualty (the damage wrap) may already have closed
             * the slot and promoted the general; only do the bookkeeping
             * the death still needs (never twice: no double promotion,
             * no double close-up) */
            const cell = c.slots.indexOf(soldier.id);
            if (cell >= 0) { c.slots[cell] = null; slotCloseUp(c, cell); }
            if (army.leaderId === soldier.id) {
              const promoted = promoteGeneral(this, army, c);
              if (promoted) {
                const r = origRemoveSoldier(soldier, msg || `${soldier.name} falls in the fray`);
                army.leaderId = promoted.id;     // ours over the engine's soldiers[0]
                return r;
              }
            }
          }
        }
      } catch (err) { /* never stall a death */ }
      return origRemoveSoldier(soldier, msg);
    };

    /* v2 MORALE + FLANKING on the damage roll (v6, kept whole) */
    const origDamage = m.damageSoldier.bind(m);
    m.damageSoldier = function (target, amount, atkKingdom) {
      let amt = amount;
      try {
        if (atkKingdom === 0) {
          let bestH = null, bestScore = -2;
          for (const a of m.armies.values()) {
            if (a.kingdomId !== 0 || a.boatId || !a.soldiers.length) continue;
            const c = companies.get(a.id);
            if (!c || !c.engaged) continue;
            const cen = centroidOf(a);
            if (!cen) continue;
            const toT = Math.atan2(target.x - cen.x, target.z - cen.z);
            let rel = toT - (c.battleAxis ?? c.heading ?? 0);
            while (rel > Math.PI) rel -= Math.PI * 2;
            while (rel < -Math.PI) rel += Math.PI * 2;
            const score = Math.cos(rel);
            if (score > bestScore) { bestScore = score; bestH = c; }
          }
          if (bestH) {
            if (bestH.flanked) amt *= 1 + CFG.flankBonus;
            if (bestH.wavering) amt *= 0.5;
          }
        }
        const tArmy = target.armyId ? m.armies.get(target.armyId) : null;
        if (tArmy && tArmy.kingdomId === 0 && stanceOf(tArmy) === 'defensive') amt *= 0.8;
      } catch (err) { /* modifiers never stall a duel */ }
      const was = target.hp;
      const r = origDamage(target, amt, atkKingdom);
      try {
        if (was > 0 && target.hp <= 0 && target.kingdomId === 0) moraleOnCasualty(m, target);
        if (was > 0 && target.hp <= 0 && target.kingdomId === 1 && target.armyId) {
          const foeArmy = m.armies.get(target.armyId);
          if (foeArmy && !foeArmy.soldiers.some(id => { const s = m.soldiers.get(id); return s && s.hp > 0; })) {
            const c = { x: target.x, z: target.z };
            for (const a of m.armies.values()) {
              if (a.kingdomId !== 0 || a.boatId) continue;
              const cc = companies.get(a.id);
              const cen = centroidOf(a);
              if (cc && cen && dist2d(cen.x, cen.z, c.x, c.z) < 40) {
                cc.morale = Math.min(100, cc.morale + CFG.moraleVictory);
                break;
              }
            }
          }
        }
      } catch (err) {}
      return r;
    };

    /* the engine's own March / Quarters buttons and this module must
     * never fight over one company (v6, kept) */
    const origMove = m.moveArmyTo.bind(m);
    m.moveArmyTo = function (id, k, x, z) {
      const a = this.armies.get(id);
      if (a) { removeCamp(a.id); a.__tcOrder = null; dissolveTouching(this, [a.id]); }
      const r = origMove(id, k, x, z);
      try { if (a && a.kingdomId === 0) { a.anchor = null; const c = companies.get(a.id); if (c) { c.path = null; c.pathIdx = 0; } } } catch (err) {}
      return r;
    };
    const origRecall = m.recallArmy.bind(m);
    m.recallArmy = function (id, k) {
      const a = this.armies.get(id);
      if (a) { removeCamp(a.id); a.__tcOrder = null; dissolveTouching(this, [a.id]); }
      return origRecall(id, k);
    };

    /* orders + stances + slots + legions travel in the engine's save */
    const origSer = m.serialize.bind(m);
    m.serialize = function () {
      const out = origSer();
      try {
        if (out && Array.isArray(out.armies)) {
          for (const a of out.armies) {
            const live = this.armies.get(a.id);
            if (!live) continue;
            const c = companies.get(live.id);
            const L = c && c.legionId != null ? legions.get(c.legionId) : null;
            a.tc = {
              order: live.__tcOrder ?? null,
              stance: live.__tcStance ?? 'defensive',
              formation: c ? c.shape : (live.__tcFormation || 'block'),
              morale: c ? Math.round(c.morale) : 100,
              slots: c ? [...c.slots] : null,                     // v7: permanent slots
              legion: L ? { id: L.id, commander: L.commander, members: [...L.members] } : null,   // v7: the link graph
            };
          }
        }
      } catch (err) { /* save stays engine-shaped on any failure */ }
      return out;
    };
    const origRes = m.restore.bind(m);
    m.restore = function (data) {
      const ok = origRes(data);
      if (ok) applySavedOrders(this, data);
      return ok;
    };
  }

  /* the engine's joinArmy overflowed a company: move the new man (and
   * any extras) into a fresh company of their own */
  function splitOneOut(m, army, soldier) {
    const men = soldiersOf(army);
    if (men.length <= 10) return null;
    const k = m.kingdom[0];
    const take = men.slice(9);                       // everyone past ten
    const na = {
      id: `a0-${army.id}-x${(m.__tcSplitSeq = (m.__tcSplitSeq || 0) + 1)}`,
      kingdomId: 0, name: '', leaderId: null, soldiers: [],
      mission: 'garrison', anchor: null, anchorBuildingId: null,
      anchorOrdinal: k.armies.length, formHeading: army.formHeading ?? 0,
      boatId: army.boatId ?? null, targetCastleId: null,
    };
    m.armies.set(na.id, na);
    k.armies.push(na.id);
    for (const s of take) {
      s.armyId = na.id; s.path = null;
      na.soldiers.push(s.id);
      army.soldiers = army.soldiers.filter(id => id !== s.id);
      const c = companies.get(army.id);
      if (c) { const cell = c.slots.indexOf(s.id); if (cell > 0) { c.slots[cell] = null; slotCloseUp(c, cell); } }
    }
    const kt = na.soldiers.map(id => m.soldiers.get(id)).find(s => s && s.type === 'knight');
    na.leaderId = (kt || m.soldiers.get(na.soldiers[0]) || {}).id ?? null;
    m.soldierVersion++;
    adoptAllCompanies(m);                       // names + slots every company
    m.sim.addEvent(0, 'war', `${na.name} is raised — ${na.soldiers.length} men under a fresh banner`);
    return na;
  }

  function sanitizeOrder(o) {
    if (!o || !ORDER_INFO[o.type]) return null;
    const p = (v) => (typeof v === 'number' && isFinite(v)) ? v : 0;
    const out = { type: o.type, x: p(o.x), z: p(o.z), h: p(o.h) };
    if (o.type === 'patrol' || o.type === 'scout') {
      out.waypoints = Array.isArray(o.waypoints)
        ? o.waypoints.filter(w => w && isFinite(w.x) && isFinite(w.z)).slice(0, CFG.waypointMax).map(w => ({ x: +w.x, z: +w.z }))
        : [];
      if (!out.waypoints.length) out.waypoints = [{ x: out.x, z: out.z }];
      out.idx = clamp(Math.floor(p(o.idx)), 0, out.waypoints.length - 1);
      if (o.type === 'scout') {
        out.visited = Array.isArray(o.visited)
          ? o.visited.filter(w => w && isFinite(w.x) && isFinite(w.z)).slice(-8).map(w => ({ x: +w.x, z: +w.z }))
          : [];
      }
    }
    if (o.type === 'guard') out.radius = clamp(p(o.radius) || 14, 8, 24);
    if (o.type === 'attack') { out.targetId = typeof o.targetId === 'string' ? o.targetId : null; out.targetArmyId = typeof o.targetArmyId === 'string' ? o.targetArmyId : null; }
    if (o.type === 'camp' && o.phase === 'camped') out.phase = 'camped';
    return out;
  }

  /* the rally walk: if this company's box overlaps any other standing
   * company, slide the anchor outward ring by ring until it fits */
  function rallyIfCrowded(m, army, c) {
    const myBox = companyBox(c);
    let hit = null;
    const list = playerCompanies(m);
    for (const a2 of list) {
      if (a2.id === army.id) continue;
      const c2 = companies.get(a2.id);
      if (!c2 || a2.boatId) continue;
      if (c2.dock) continue;
      if (obbOverlap(myBox, companyBox(c2))) { hit = a2.id; break; }
    }
    if (!hit) return false;
    /* walk outward in 8 directions x 5 rings for the first fitting spot */
    const grid = m.sim.grid;
    const leader = leaderOf(army);
    const base = leader ? { x: leader.x, z: leader.z } : { ...c.anchor };
    for (let ring = 1; ring <= 5; ring++) {
      const rad = ring * 7.4;                       // one block-width + margin per ring
      const dirs = ring <= 2 ? 10 : 6;              // coarser far out
      for (let d = 0; d < dirs; d++) {
        const ang = (d / dirs) * Math.PI * 2 + ring * 0.35;
        const x = base.x + Math.sin(ang) * rad, z = base.z + Math.cos(ang) * rad;
        if (!grid.isWalkableAt(x, z)) continue;
        if (m.sim.grid.isWalkableAt(x, z)) continue;
        const testBox = companyBox(c);
        let fits = true;
        for (const a2 of list) {
          if (a2.id === army.id) continue;
          const c2 = companies.get(a2.id);
          if (!c2 || a2.boatId || c2.dock) continue;
          if (obbOverlap(testBox, companyBox(c2))) { fits = false; break; }
        }
        if (!fits) continue;
        /* the anchor glides there over the next seconds (never a jump) */
        if (!c.__rally) c.__rally = { x, z };
        else { c.__rally.x = x; c.__rally.z = z; }
        return true;
      }
    }
    return false;                                   // no room found: stand as is
  }

  /* ---- THE BRAIN: one tick over every player company ------------------ */
  function brain(m, dt) {
    /* [v7.0.1] never tick a dead world: the engine's own tickSoldiers
     * stopped with its gameplay; if our binding is stale, skip silently */
    if (!m || !m.armies || !m.soldiers || !m.sim) return;
    if (state.gp && state.gp.sim && state.gp.sim.military && state.gp.sim.military !== m) return;
    if (m.outcome) {
      for (const a of m.armies.values()) if (a.kingdomId === 0 && a.__tcOrder) clearOrder(m, a);
      return;
    }
    __dt = dt;
    const now = m.sim.time;
    const t0 = performance.now();

    /* pass 1: the spatial hash (all player bodies + rival bodies) */
    try { buildSpatial(m, now); } catch (err) {}

    /* pass 2: adopt/split — new armies since last tick become companies */
    try {
      const k = m.kingdom && m.kingdom[0];
      if (k) {
        for (const id of k.armies) {
          if (!companies.has(id)) {
            const a = m.armies.get(id);
            if (a && a.kingdomId === 0 && a.soldiers.length) {
              splitOverflow(m, a);
              adoptCompany(m, a, companies.size + 1);
            }
          }
        }
      }
    } catch (err) {}

    const mine = playerCompanies(m);
    /* [v7.0.9] THE FOREIGN FIELD, ROSTER: the brain still ADOPTS engine-
     * war armies (companies, slots — the panel and the save stay honest)
     * but it never steers them: invade/embark/aboard armies answer the
     * engine's tick alone. */
    const steering = mine.filter(a => !(a.mission === 'invade' || a.mission === 'embark' || a.boatId));

    /* pass 3: sense, morale, idle bookkeeping (steering companies only —
     * [v7.0.9] THE FOREIGN FIELD: engine-war armies are hands-off) */
    for (const a of steering) {
      const c = companies.get(a.id);
      if (!c) continue;
      if (c.broken) { fleeTick(m, a, c, soldiersOf(a), dt); continue; }
      senseEnemy(m, a, c);
      const o = orderOf(a);
      if (o || c.engaged) c.idleSince = 0; else if (!c.idleSince) c.idleSince = now;
      moraleTick(m, a, c, soldiersOf(a), dt);
      if (!c.engaged && !c.broken && c.morale < 100) {
        const home = m.sim.castlePos(0);
        const cen = centroidOf(a);
        const nearHome = home && cen && dist2d(cen.x, cen.z, home.x, home.z) < 40;
        c.morale = Math.min(100, c.morale + (nearHome ? CFG.moraleHomeRecover : CFG.moraleRecover) * dt);
      }
      /* the shape morph eases over 0.8s (same envelope as the narrow) */
      if (c.shapeTo) {
        c.shapeT = clamp((c.shapeT ?? 0) + dt / 0.8, 0, 1);
        if (c.shapeT >= 1) { c.shape = c.shapeTo; c.shapeTo = null; c.shapeT = 0; }
      }
      /* the tighten pulse + unlink fade decay */
      if (c.tighten > 0) c.tighten = Math.max(0, c.tighten - dt / CFG.tightenPulse);
      if (c.unlinkFade > 0) c.unlinkFade = Math.max(0, c.unlinkFade - dt / CFG.unlinkFade);
      /* RALLY POINT: an idle company whose block stands on another
       * company's box walks its anchor outward to the first ground where
       * the whole block fits (fresh drafts and mass rallies part like a
       * real muster instead of standing inside each other). The SCAN runs
       * on a 0.5s cadence per company — the walk itself is every tick. */
      /* [v7.0.3] the rally walk runs only for FREE companies (legion
       * members own no anchor of their own — their cell is the
       * commander's lattice, and a rally here tears the block apart
       * while it waits: anchors wandered 6+ paces with every company
       * 'standing', the glitch-walk found in sessions V and W) */
      const waitingFile = o && o.type === 'move' && c.departRank > 0 && !c.departOk && c.legionId == null;
      if ((!o || waitingFile) && !c.engaged && !c.broken && !c.dock && c.legionId == null) {
        c.__rallyScan = (c.__rallyScan ?? idHash01(a.id, 29) * 0.5) - dt;
        if (c.__rallyScan <= 0) {
          c.__rallyScan = 0.5;
          if (!c.__rally) rallyIfCrowded(m, a, c);
        }
      }

      /* the promotion hand-over walks its man to the general's post */
      if (c.promote) {
        c.promote.t += dt;
        const s = m.soldiers.get(c.promote.soldierId);
        if (s) {
          const d = dist2d(s.x, s.z, c.anchor.x, c.anchor.z);
          if (d > 0.4) {
            const spd = (m.speedOf(s) || 3.2) * dt;
            s.x += (c.anchor.x - s.x) / d * spd;
            s.z += (c.anchor.z - s.z) / d * spd;
            s.heading = Math.atan2(c.anchor.x - s.x, c.anchor.z - s.z);
          }
        }
        if (c.promote.t > 2.4) c.promote = null;
      }
      /* roll-call: queued spawns fall in, one beat apart */
      if (c.spawnQueue.length) {
        c.spawnQueue[0].t -= dt;
        if (c.spawnQueue[0].t <= 0) c.spawnQueue.shift();
      }
    }

    /* pass 4: legions (one heading, one speed, the peel) */
    try { legionTick(m, dt, now); } catch (err) {}
    /* pass 5: auto-dock of idle neighbours */
    try { autoDock(m, now); } catch (err) {}

    /* snapshot for the movement clamp: everything below may move a man,
     * and the TOTAL step (steer + wheel + separation + promote walk) is
     * clamped to his budget at the end of the tick — no teleports, ever */
    for (const a of mine) {
      for (const id of a.soldiers) {
        const s = m.soldiers.get(id);
        if (s && s.hp > 0 && s.state !== 'aboard') { s.__px0 = s.x; s.__pz0 = s.z; }
      }
    }

    /* pass 6: order state machines (the company's single path) */
    for (const a of mine) {
      const o = a.__tcOrder;
      const c = companies.get(a.id);
      if (!o || !c || c.broken) continue;
      try { stepOrder(m, a, c, o, dt); } catch (err) { console.warn('[tc_armies] order', a.id, err); }
    }

    /* pass 7: the companies not under an order stand their block (or
     * their battle line when engaged).
     * [v7.0.9] THE FOREIGN FIELD: an army on an ENGINE mission (invade,
     * embark, or riding a boat) fights the engine's war, not ours — the
     * mod once stood its men at the home anchor while the engine's
     * invade-march pulled them toward the rival keep: neither side won,
     * the men jittered in place, upkeep drained the coffers, and the
     * host deserted man by man until the army vanished and the war
     * never resolved. The brain leaves those armies entirely alone. */
    for (const a of mine) {
      const c = companies.get(a.id);
      if (!c || c.broken) continue;
      const o = orderOf(a);
      if (o) continue;                     // under an order: stepOrder drove it
      if (a.mission === 'invade' || a.mission === 'embark' || a.boatId) continue;
      if (c.engaged) {
        try { battleTick(m, a, c, dt); } catch (err) {}
      } else {
        try { standCompany(m, a, c, dt); } catch (err) {}
      }
    }

    /* pass 8: company-box resolution + the separation pass (everyone).
     * Every man's TOTAL step this tick (steer + separation) is clamped to
     * his own movement budget (speed x dt x catch-up) — no teleports,
     * ever, no matter how hard the ranks press. */
    try { resolveCompanyBoxes(m, dt, now); } catch (err) {}
    try {
      separateBodies(m, dt);
      for (const a of mine) {
        /* [v7.0.9] THE FOREIGN FIELD: engine-war armies (invade/embark/
         * aboard) took the same clamp — and the engine's own march step
         * through a road multiplier could exceed our 115% budget, so the
         * clamp quietly ate part of every step and the host marched at
         * three-quarters speed forever. Never clamped now. */
        if (a.mission === 'invade' || a.mission === 'embark' || a.boatId) continue;
        for (const id of a.soldiers) {
          const s = m.soldiers.get(id);
          if (!s || s.__px0 === undefined || s.hp <= 0 || s.state === 'aboard' || s.state === 'flee') continue;
          const step = dist2d(s.__px0, s.__pz0, s.x, s.z);
          const budget = (m.speedOf(s) || 3.2) * dt * CFG.catchUp;
          if (step > budget && step > 1e-6) {
            const k = budget / step;
            s.x = s.__px0 + (s.x - s.__px0) * k;
            s.z = s.__pz0 + (s.z - s.__pz0) * k;
          }
        }
      }
    } catch (err) {}

    /* pass 9: the yield vectors slide the GENERAL aside (the anchor
     * follows the general, so nudging the anchor alone is wiped next
     * tick by advanceCompany) */
    for (const a of mine) {
      const c = companies.get(a.id);
      if (!c || !c.yieldOf) continue;
      if (c.yieldOf.x || c.yieldOf.z) {
        const leader = leaderOf(a);
        if (leader && leader.state !== 'fight' && leader.state !== 'aboard') {
          leader.x += c.yieldOf.x;
          leader.z += c.yieldOf.z;
          c.anchor.x += c.yieldOf.x; c.anchor.z += c.yieldOf.z;
        }
        c.yieldOf = { x: 0, z: 0 };
      }
    }

    sweepCamps(m);
    state.brainMs = state.brainMs ? state.brainMs * 0.9 + (performance.now() - t0) * 0.1 : (performance.now() - t0);
  }

  function clearOrder(m, army, opts) {
    army.__tcOrder = null;
    removeCamp(army.id);
    if (!opts || !opts.silent) { /* callers announce */ }
  }

  /* ---- one company, one tick under an order --------------------------- */
  function stepOrder(m, army, c, o, dt) {
    const men = soldiersOf(army);
    if (!men.length) return;
    const leader = leaderOf(army);
    if (!leader) return;

    /* the departure rank: wait until the company AHEAD (by rank) has
     * cleared our front — then fall in behind it down the same road.
     * [v7.0.3] EXCEPT a legion commander: his companies are DOCKED to
     * his lattice (they cannot path ahead of him — they follow him),
     * so waiting on them is a deadlock. The legion IS the departure
     * order: the commander leads, the members file after his lattice.
     * (Found in session W: five companies, one order, zero paths —
     * the commander stood waiting for men who were waiting for him.) */
    const myL0 = c.legionId != null ? legions.get(c.legionId) : null;
    const legionCmd = !!(myL0 && myL0.commander === army.id);
    if (c.departRank > 0 && !c.departOk && o.type === 'move' && !legionCmd) {
      let clear = true;
      const k = m.kingdom && m.kingdom[0];
      if (k) {
        for (const id of k.armies) {
          const a2 = m.armies.get(id);
          const c2 = a2 && companies.get(id);
          if (!a2 || !c2 || id === army.id) continue;
          if (c2.departRank >= c.departRank || !a2.__tcOrder || a2.__tcOrder.type !== 'move') continue;
          const L2 = leaderOf(a2);
          if (!L2) continue;
          /* the same destination (or near it) => we follow in file */
          if (dist2d(a2.__tcOrder.x, a2.__tcOrder.z, o.x, o.z) > 8) continue;
          if (dist2d(L2.x, L2.z, leader.x, leader.z) < 7.5) { clear = false; break; }
        }
      }
      if (clear) c.departOk = true;
      else {
        /* stand the block while waiting (no steering drift) — but a
         * LEGION member never stands on its own recognizance: its
         * anchor belongs to the commander's lattice, and followCompany
         * walks it there even while the legion waits to wheel away */
        const myLw = c.legionId != null ? legions.get(c.legionId) : null;
        if (myLw && myLw.commander !== army.id) {
          followCompany(m, army, c, o, leaderOf(army), soldiersOf(army), dt, null);
          return;
        }
        standCompany(m, army, c, dt);
        return;
      }
    }

    o.paused = men.some(s => s.state === 'fight');

    /* --- resolve the order's target point ---------------------------- */
    let target = null;
    switch (o.type) {
      case 'move': case 'attackmove': case 'camp': case 'hold': case 'guard':
        target = { x: o.x, z: o.z };
        break;
      case 'patrol': case 'scout':
        target = o.waypoints[o.idx % o.waypoints.length];
        break;
      case 'attack': {
        const foe = resolveAttackTarget(m, o);
        if (!foe) { finishOrder(m, army, 'the foe is broken — the company stands'); return; }
        target = { x: foe.x, z: foe.z };
        engageEnemy(m, army, o, foe, dt);
        if (c.engaged) { try { battleTick(m, army, c, dt); } catch (err) {} }
        break;
      }
    }
    if (!target) return;

    const leaderDist = dist2d(leader.x, leader.z, target.x, target.z);

    if (o.type === 'attackmove') {
      o.__scan = (o.__scan ?? idHash01(army.id, 3) * 0.5) - dt;
      if (o.__scan <= 0 && !o.paused) {
        o.__scan = 0.5;
        const cen = centroidOf(army);
        const foe = m.nearestEnemySoldier(0, cen.x, cen.z, CFG.atkMoveAcquire);
        if (foe) engageEnemy(m, army, o, foe, 0);
      }
    }

    if (o.type === 'scout') {
      scoutSenses(m, army, o, dt);
      if (!o.paused && leaderDist < CFG.patrolAdvance) { advanceScout(m, army, o); return; }
      o.wptimer = (o.wptimer ?? 0) + dt;
      if (o.wptimer > 14) { o.wptimer = 0; advanceScout(m, army, o); }
    } else if (o.type === 'patrol') {
      if (!o.paused && leaderDist < CFG.patrolAdvance) {
        o.idx = (o.idx + 1) % o.waypoints.length;
        o.wptimer = 0;
        guideCompany(m, army, c, o, leader, o.waypoints[o.idx], dt);
      } else {
        o.wptimer = (o.wptimer ?? 0) + dt;
        if (o.wptimer > 14) { o.wptimer = 0; o.idx = (o.idx + 1) % o.waypoints.length; }
      }
    } else if (o.type === 'camp') {
      if (o.phase === 'camped') {
        ensureCamp(army, o);
        settleCompany(m, army, c, o, leader, dt);
        return;
      }
      if (leaderDist < CFG.campArrive && !o.paused) {
        o.phase = 'camped';
        ensureCamp(army, o);
        m.sim.addEvent(0, 'war', `${army.name} raises its camp — fires lit, watches set`);
        toast(`${army.name} makes camp`);
        settleCompany(m, army, c, o, leader, dt);
        return;
      }
    } else if (o.type === 'hold' || o.type === 'guard') {
      settleCompany(m, army, c, o, leader, dt);
      return;                                          // the post never moves
    } else if (o.type === 'move' || o.type === 'attackmove') {
      if (o.phase !== 'settling') {
        if (leaderDist < CFG.arrive && !o.paused) { o.phase = 'settling'; o.settle = 0; }
      } else {
        o.settle = (o.settle ?? 0) + dt;
        const stragglers = men.filter(s => s.state !== 'fight'
          && dist2d(s.x, s.z, leader.x, leader.z) > 9).length;
        if ((stragglers === 0 && o.settle > 1.2) || o.settle > 7) {
          setPost(m, army, c, o.x, o.z, c.heading);
          finishOrder(m, army, 'they have arrived — the company keeps watch there');
          return;
        }
      }
    }

    /* --- travelling: the general leads, the company is one body ------- */
    guideCompany(m, army, c, o, leader, target, dt);
    followCompany(m, army, c, o, leader, men, dt, null);
  }

  /* the company's ONE path: the general runs A* through here (throttled,
   * stale-checked, deterministic — no Math.random anywhere) */
  function guideCompany(m, army, c, o, leader, target, dt) {
    if (leader.state === 'fight' || leader.state === 'aboard'
      || leader.state === 'boarding' || leader.state === 'landing') return;
    if (c.legionId != null) {
      const L = legions.get(c.legionId);
      if (L && L.commander !== army.id) {
        /* a legion member follows the LATTICE, not his own path */
        return;
      }
    }
    const d = dist2d(leader.x, leader.z, target.x, target.z);
    if (d < 0.9) { c.path = null; c.pathIdx = 0; return; }
    c.__lead = (c.__lead ?? idHash01(army.id, 11) * 0.3) - dt;
    if (c.__lead > 0) return;
    c.__lead = 0.8;
    const stale = !c.path || c.pathIdx >= c.path.length
      || dist2d(c.path[c.path.length - 1].x, c.path[c.path.length - 1].z, target.x, target.z) > 2.2;
    if (!stale) return;
    /* [v7.0.3] the engine's failure cooldown (pathFailAt = time + 1.2s)
     * swallows every other one of our 0.8s attempts — the company
     * 'fails' without A* ever running. This layer OWNS the general's
     * path: lift the cooldown for our own measured attempt. */
    try { leader.pathFailAt = null; } catch (err) {}
    if (m.setPath(leader, target.x, target.z)) {
      c.path = leader.path ? [...leader.path] : null;
      /* [v7.0.3] THE SINGLE-POINT PATH: the engine's A* paths carry a
       * spent first cell (index 1 begins the walk); our own lineClear
       * fallback builds a ONE-point direct path whose only cell is the
       * destination — starting at index 1 there put the index past the
       * end: the company never walked it, the path sat stale, and the
       * re-path 'succeeded' every 0.8s, resetting the failure count.
       * THE armies-don't-move bug, in its purest form. */
      c.pathIdx = (c.path && c.path.length === 1) ? 0 : 1;
      leader.path = null;                       // this layer owns the walk
      o.__fails = 0;
    } else {
      o.__fails = (o.__fails ?? 0) + 1;
      /* [v7.0.3] THE FAR REACH: after three honest failures the
       * destination is beyond the pathfinder's world (a walled shore,
       * the map's edge). Instead of standing until the order starves,
       * walk as far TOWARD the destination as the ground allows — the
       * farthest walkable point on the ray — and end the march there.
       * The company still goes where the player meant, as close as the
       * realm permits. */
      /* [v7.0.3] THE LAST MILE: within twice the arrival radius, a
       * path that cannot be made is not a failure — the company is
       * standing at the edge of the destination's ground. End the
       * march here and now (found in session V2: a coast-point
       * retarget left the company 4 paces short, standing forever
       * with the order still live). */
      if ((o.type === 'move' || o.type === 'attackmove')
        && dist2d(leader.x, leader.z, target.x, target.z) < CFG.arrive * 2) {
        setPost(m, army, c, leader.x, leader.z, c.heading);
        finishOrder(m, army, 'they have arrived — the company keeps watch there');
        return;
      }
      if (o.__fails === 3 && (o.type === 'move' || o.type === 'attackmove') && !o.__retargeted) {
        const reach = farthestReachable(m, leader, target);
        /* only an honest reach retargets: a point less than 8 paces
         * out is a box, not a route — the 'impassable' word is truer */
        if (reach && dist2d(leader.x, leader.z, reach.x, reach.z) >= 8) {
          o.__retargeted = true;
          o.x = reach.x; o.z = reach.z;
          o.__fails = 0;
        }
      }
      if (o.__fails > 9 && (o.type === 'move' || o.type === 'attackmove')) {
        const cen = centroidOf(army);
        setPost(m, army, c, cen.x, cen.z, c.heading);
        finishOrder(m, army, 'the way is impassable — the company stands here');
      } else if (o.__fails > 9 && (o.type === 'patrol' || o.type === 'scout')) {
        o.__fails = 0;
        if (o.type === 'patrol') o.idx = (o.idx + 1) % o.waypoints.length;
        else advanceScout(m, army, o);
      }
    }
  }

  /* [v7.0.3] the farthest point on the leader->target ray the realm
   * will carry the company toward — the honest reach of a march.
   * Samples every 2 paces. A gap of unwalkable ground (a channel, a
   * bay, a wall run) up to 40 paces is CROSSED: the point past it is
   * kept, because the pathfinder can route the long way around the
   * coast to it. Only a barrier wider than that — the open sea, the
   * map's edge — ends the reach, and the last walkable point stands. */
  function farthestReachable(m, leader, target) {
    try {
      const grid = m.sim.grid;
      const dx = target.x - leader.x, dz = target.z - leader.z;
      const len = Math.hypot(dx, dz);
      if (!isFinite(len) || len < 2) return null;
      const ux = dx / len, uz = dz / len;
      let best = null;
      let gapStart = -1;
      for (let d = 2; d <= len; d += 2) {
        const x = leader.x + ux * d, z = leader.z + uz * d;
        const ok = grid.isWalkableAt(x, z);
        if (ok) { best = { x, z }; gapStart = -1; }
        else if (gapStart < 0) gapStart = d;
        else if (d - gapStart > 40) break;      // the open sea / the map's edge
      }
      return best;
    } catch (err) { return null; }
  }

  /* settled orders (hold/guard/camp): the anchor IS the post */
  function settleCompany(m, army, c, o, leader, dt) {
    const fw = { x: Math.sin(o.h ?? 0), z: Math.cos(o.h ?? 0) };
    const post = { x: o.x, z: o.z };
    c.anchor.x += (post.x - c.anchor.x) * Math.min(1, dt * 2);
    c.anchor.z += (post.z - c.anchor.z) * Math.min(1, dt * 2);
    updateHeading(c, m, leader, dt, o.h ?? null);
    /* the general walks to HIS post (slot 0) like any other man */
    followCompany(m, army, c, o, leader, soldiersOf(army), dt, o.type === 'camp' && o.phase === 'camped' ? o : null);
  }

  /* [v7.0.4] slide a post to the nearest ground where the whole
   * formation rectangle stands clear (walkable, outside building
   * masses). Tries the post itself, then rings of 1..6 paces in 12
   * directions; gives up after 6 and returns the best-so-far (the
   * caller decides). The general's post is the rectangle's FRONT, so
   * the tested rectangle spans formFront..formRear around the point. */
  function postFits(m, x, z, heading) {
    try {
      const grid = m.sim.grid;
      const sin = Math.sin(heading), cos = Math.cos(heading);
      const hw = CFG.blockHalfW + CFG.bodyR;
      for (const [lx, lz0] of [[-hw, CFG.formFront], [hw, CFG.formFront], [-hw, CFG.formRear], [hw, CFG.formRear], [0, CFG.formFront], [0, CFG.formRear], [-hw, CFG.formCenterZ], [hw, CFG.formCenterZ], [0, CFG.formCenterZ]]) {
        const lz = lz0;
        const px = x + lx * cos + lz * sin, pz = z - lx * sin + lz * cos;
        if (!grid.isWalkableAt(px, pz)) return false;   // unwalkable = a wall, a rock, deep water — not a farm field (fields are standable ground)
      }
      return true;
    } catch (err) { return true; }
  }
  function slidePostToFits(m, x, z, heading) {
    if (postFits(m, x, z, heading)) return { x, z, slid: 0 };
    let best = { x, z, slid: Infinity };
    for (let r = 1; r <= 10; r++) {
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2 + r * 0.5;
        const px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r;
        if (postFits(m, px, pz, heading)) return { x: px, z: pz, slid: r };
        const d = Math.hypot(px - x, pz - z);
        if (d < best.slid) best = { x: px, z: pz, slid: d };
      }
    }
    return best;                                  // best effort: no clear ground within 10
  }

  function setPost(m, army, c, x, z, heading) {
    army.mission = 'garrison';
    army.targetCastleId = null;
    army.customPost = true;
    army.anchor = null;                         // v7: this layer owns posts
    /* [v7.0.4] THE POST THAT FITS: a post on or inside a building put
     * the ranks through walls — men steering at unreachable slots
     * forever (the 'they never stop' shuffle). The post slides to the
     * nearest ground where the whole rectangle stands clear. */
    const fit = slidePostToFits(m, x, z, heading ?? c.heading);
    c.anchor = { x: fit.x, z: fit.z };
    c.heading = heading ?? c.heading;
    c.path = null; c.pathIdx = 0;
    c.settling = CFG.settleTime;                // the half-step settle
    for (const s of soldiersOf(army)) {
      s.state = 'garrison'; s.path = null; s.targetRef = null; s.stuckFor = 0;
      s.__tcVx = 0; s.__tcVz = 0;
    }
    m.soldierVersion++;
  }

  /* [v7.0.4] NO MAN LEFT INSIDE: a march that pressed ranks through a
   * house (or the crush of separation squeezed one in) leaves a man
   * standing in its footprint. Walk each such man to the nearest clear
   * ground: his slot if it is clear, else outward from the anchor, else
   * the first clear point around him. Runs at every settle AND from the
   * standing tick (for stragglers the crush produces later) — the test
   */
  
  /* an idle company stands its block around the anchor */
  function standCompany(m, army, c, dt) {
    if (!c.slots.filter(Boolean).length) return;
    /* a docked company glides on its lattice cell */
    if (c.dock) { stepDock(c, dt); }
    /* the rally walk: ease the anchor to the chosen fitting ground */
    if (c.__rally) {
      const d = dist2d(c.anchor.x, c.anchor.z, c.__rally.x, c.__rally.z);
      if (d < 0.4) c.__rally = null;
      else {
        const spd = 3.2 * CFG.marchPace * dt;
        c.anchor.x += (c.__rally.x - c.anchor.x) / d * Math.min(d, spd);
        c.anchor.z += (c.__rally.z - c.anchor.z) / d * Math.min(d, spd);
      }
    }
    /* a legion member stands its lattice cell under the one heading —
     * [v7.0.3] but only while the LEGION is in motion: at rest the
     * member holds the post his arrival gave him. The glide at rest
     * re-docked standing companies to recomputed cells and slid them
     * 15 paces sideways after arrival (the post-arrival drift of
     * session V2) — a standing legion is a camp, not a parade. */
    const myL = c.legionId != null ? legions.get(c.legionId) : null;
    if (myL && !c.dock) {
      const legionMoving = L.members ? myL.members.some(id => {
        const a2 = m.armies.get(id);
        const c2 = a2 && companies.get(id);
        return c2 && c2.marching;
      }) : false;
      if (legionMoving) {
        const cellW = legionCellWorld(myL, c);
        const dd = dist2d(c.anchor.x, c.anchor.z, cellW.x, cellW.z);
        if (dd > 0.05) {
          const spd = 3.2 * CFG.marchPace * dt;
          c.anchor.x += (cellW.x - c.anchor.x) / dd * Math.min(dd, spd);
          c.anchor.z += (cellW.z - c.anchor.z) / dd * Math.min(dd, spd);
        }
      }
      c.heading = easeHeading(c.heading, myL.heading, CFG.turnRateLegion * dt);
    }
    const leader = leaderOf(army);
    /* walkability probe on the block rectangle (narrow ground) */
    if ((c.probeAt -= dt) <= 0) { c.probeAt = CFG.narrowProbeEvery; try { probeNarrow(c, m); } catch (err) {} }

    const slots = liveSlots(c);
    const swayT = null;
    /* [v7.0.5] THE GENERAL'S SLOT: slot 0 is the front-center post —
     * the general's by law. A roster reshuffle could leave him in a
     * middle cell with a ranker at the front (the player's eye: 'the
     * general is not at the front, the ranks don't line up behind
     * him'). Enforced every stand: the general owns slot 0, whoever
     * held it trades cells with him. */
    try {
      const lid = army.leaderId;
      if (lid && c.slots[0] !== lid) {
        const gi = c.slots.indexOf(lid);
        if (gi > 0) { const swapped = c.slots[0]; c.slots[0] = lid; c.slots[gi] = swapped; }
        else if (gi === -1 && m.soldiers.get(lid)) {
          /* general missing from slots entirely: put him in slot 0,
           * bumping the ranker to the first open cell (or the end) */
          const bumped = c.slots[0];
          c.slots[0] = lid;
          const open = c.slots.indexOf(null);
          if (open >= 0) c.slots[open] = bumped; else c.slots.push(bumped);
        }
      }
    } catch (err) {}
    for (let i = 0; i < c.slots.length; i++) {
      const id = c.slots[i];
      if (!id) continue;
      const s = m.soldiers.get(id);
      if (!s || s.state === 'aboard' || s.state === 'flee') continue;
      if (c.spawnQueue.some(q => q.id === id)) continue;        // roll-call beat
      const sw = slotWorld(c, i, slots, swayT);
      if (i === 0 && leader && s === leader) {
        /* the general stands the anchor itself. [v7.0.5] THE WALL
         * FOLLOW: when a house stands between him and his post, the
         * plain walk pushed into the wall forever (the block then
         * reformed around him five paces off the post) and the 7.0.4
         * guard drifted him AWAY. The honest move: try the direct
         * step; if it lands on unwalkable ground, try the same step
         * rotated ±60° and ±120° — the first walkable one walks the
         * wall's shoulder and rounds the corner. */
        const d = dist2d(s.x, s.z, c.anchor.x, c.anchor.z);
        if (d > CFG.slotSnap && s.state !== 'fight') {
          const spd = (m.speedOf(s) || 3.2) * dt;
          const step = Math.min(d, spd);
          const ux = (c.anchor.x - s.x) / d, uz = (c.anchor.z - s.z) / d;
          let nx = s.x + ux * step, nz = s.z + uz * step;
          try {
            const grid = m.sim.grid;
            if (!grid.isWalkableAt(nx, nz)) {
              const alts = [1.05, -1.05, 2.1, -2.1];          // ±60°, ±120°
              for (const a of alts) {
                const ca = Math.cos(a), sa = Math.sin(a);
                const rx = ux * ca - uz * sa, rz = ux * sa + uz * ca;
                const px = s.x + rx * step, pz = s.z + rz * step;
                if (grid.isWalkableAt(px, pz)) { nx = px; nz = pz; break; }
              }
            }
          } catch (err) {}
          s.x = nx; s.z = nz;
          s.heading = Math.atan2(c.anchor.x - s.x, c.anchor.z - s.z);
        } else if (d <= CFG.slotSnap) { s.heading = c.heading; }
        continue;
      }
      steerToFollower(m, s, c, sw, dt, c.heading, true);
    }
  }

  /* marching: the general advances (advanceCompany), the block follows */
  function followCompany(m, army, c, o, leader, men, dt, camp) {
    if (c.dock) stepDock(c, dt);
    /* the heading comes from the PATH, deadbanded and turn-capped */
    const wantH = pathHeading(c, m, leader);
    updateHeading(c, m, leader, dt, wantH);
    /* the march itself (paced, waiting, wheel-slowed) */
    advanceCompany(m, army, c, o, dt);
    /* walkability probe */
    if ((c.probeAt -= dt) <= 0) { c.probeAt = CFG.narrowProbeEvery; try { probeNarrow(c, m); } catch (err) {} }
    const slots = liveSlots(c);
    const swayT = m.sim.time;
    /* a legion MEMBER's anchor is its lattice cell (the commander carries
     * the march); his general walks to that cell like any other man */
    const myL = c.legionId != null ? legions.get(c.legionId) : null;
    if (myL && myL.commander !== army.id && !camp) {
      const cellW = legionCellWorld(myL, c);
      /* the member's own heading follows the legion's one heading */
      updateHeading(c, m, leader, dt, myL.heading);
      if (dist2d(c.anchor.x, c.anchor.z, cellW.x, cellW.z) > 0.1) {
        const dd = dist2d(c.anchor.x, c.anchor.z, cellW.x, cellW.z);
        const spd = 3.2 * CFG.marchPace * dt;
        c.anchor.x += (cellW.x - c.anchor.x) / dd * Math.min(dd, spd);
        c.anchor.z += (cellW.z - c.anchor.z) / dd * Math.min(dd, spd);
      }
      if (leader.state !== 'fight' && leader.state !== 'aboard') {
        const dl = dist2d(leader.x, leader.z, c.anchor.x, c.anchor.z);
        if (dl > CFG.slotSnap) {
          const spd = (m.speedOf(leader) || 3.2) * dt;
          leader.x += (c.anchor.x - leader.x) / dl * Math.min(dl, spd);
          leader.z += (c.anchor.z - leader.z) / dl * Math.min(dl, spd);
          leader.heading = myL.heading;
        } else { leader.heading = myL.heading; if (leader.path) leader.path = null; }
      }
    }
    for (let i = 0; i < c.slots.length; i++) {
      const id = c.slots[i];
      if (!id) continue;
      const s = m.soldiers.get(id);
      if (!s || s === leader) continue;
      if (s.state === 'aboard' || s.state === 'flee') continue;
      if (c.spawnQueue.some(q => q.id === id)) continue;
      /* legion members steer to their cell-relative slot */
      let slot = slotWorld(c, i, slots, swayT);
      if (myL && !camp) {
        const cellW = legionCellWorld(myL, c);
        slot = { x: cellW.x + (slot.x - c.anchor.x), z: cellW.z + (slot.z - c.anchor.z) };
      }
      if (camp) slot = campSpot(m, army, s, camp);
      if (dist2d(s.x, s.z, leader.x, leader.z) > CFG.maxStraggle) {
        if (s.path) s.path = null;
        continue;
      }
      steerToFollower(m, s, c, slot, dt, myL ? myL.heading : c.heading);
    }
    /* the settle pulse on stopping */
    if (!c.marching && c.settling > 0) c.settling -= dt;
  }

  /* a camped company settles in a ring around its fire */
  function campSpot(m, army, s, o) {
    const men = soldiersOf(army);
    const i = Math.max(0, men.indexOf(s));
    const ang = (i / Math.max(1, men.length)) * Math.PI * 2 + (o.h ?? 0);
    const r = 2.15 + 0.12 * (i % 3);
    return { x: o.x + Math.sin(ang) * r, z: o.z + Math.cos(ang) * r };
  }

  function finishOrder(m, army, msg) {
    removeCamp(army.id);
    army.__tcOrder = null;
    /* [v7.0.3] THE LEGION'S ONE ARRIVAL: the members docked their march
     * into the commander's lattice — when his order ends, theirs ends
     * with it, each at his own cell (their own generals walk the cells,
     * never the member's lane destination, so a member's order alone
     * would stand forever — the leak found in session V2: the commander
     * arrived, four companies kept 'Marching' into the ground). */
    try {
      const c = companies.get(army.id);
      if (c && c.legionId != null) {
        const L = legions.get(c.legionId);
        if (L && L.commander === army.id) {
          L.peeling = [];                        // the march is over: no post-arrival re-dock glides
          for (const id of L.members) {
            if (id === army.id) continue;
            const a2 = m.armies.get(id);
            const c2 = a2 && companies.get(id);
            if (!a2 || !c2) continue;
            if (a2.__tcOrder && (a2.__tcOrder.type === 'move' || a2.__tcOrder.type === 'attackmove')) {
              /* the post is where the company ALREADY STANDS (its
               * men are on their cells): the recomputed cell would
               * glide a company 10 paces sideways after arrival —
               * the post-arrival slide of session V2 */
              const cen = centroidOf(a2) || c2.anchor;
              setPost(m, a2, c2, cen.x, cen.z, c2.heading);
              a2.__tcOrder = null;
              removeCamp(a2.id);
            }
          }
        }
      }
    } catch (err) {}
    if (msg) {
      m.sim.addEvent(0, 'war', `${army.name}: ${msg}`);
      toast(msg);
    }
  }

  /* ---- attack orders --------------------------------------------------- */
  function resolveAttackTarget(m, o) {
    let foe = o.targetId ? m.soldiers.get(o.targetId) ?? null : null;
    if (foe && foe.hp > 0 && foe.kingdomId === 1 && foe.state !== 'aboard') return foe;
    if (o.targetArmyId) {
      const foeArmy = m.armies.get(o.targetArmyId);
      if (foeArmy && foeArmy.soldiers.length) {
        let best = null, bd = Infinity;
        for (const id of foeArmy.soldiers) {
          const s = m.soldiers.get(id);
          if (!s || s.hp <= 0 || s.state === 'aboard') continue;
          const d = dist2d(s.x, s.z, o.x, o.z);
          if (d < bd) { bd = d; best = s; }
        }
        return best;
      }
    }
    return null;
  }

  /* every man engages the nearest soldier of the foe's host — the
   * front-rank cells first, so the block leans in rather than boiling */
  function engageEnemy(m, army, o, foe, dt) {
    o.__scan = (o.__scan ?? 0) - dt;
    if (o.__scan > 0 && dt > 0) return;
    o.__scan = 0.45;
    const c = companies.get(army.id);
    const foeArmyId = foe.armyId;
    const foeArmy = foeArmyId ? m.armies.get(foeArmyId) : null;
    const roster = c ? c.slots : soldiersOf(army).map(s => s.id);
    for (let i = 0; i < roster.length; i++) {
      const s = roster[i] ? m.soldiers.get(roster[i]) : null;
      if (!s || s.state === 'fight' || s.state === 'aboard' || s.state === 'boarding') continue;
      let mark = foe;
      if (foeArmy) {
        let bd = Infinity;
        for (const id of foeArmy.soldiers) {
          const t = m.soldiers.get(id);
          if (!t || t.hp <= 0 || t.state === 'aboard') continue;
          const d = dist2d(s.x, s.z, t.x, t.z);
          if (d < bd) { bd = d; mark = t; }
        }
      }
      if (!mark || dist2d(s.x, s.z, mark.x, mark.z) > 30) continue;
      s.state = 'fight';
      s.targetRef = `s:${mark.id}`;
      s.attackTimer = 0.25 + idHash01(s.id, 5) * 0.5;    // deterministic
      s.path = null;
    }
  }

  /* ---- scouting --------------------------------------------------------- */
  function scoutSenses(m, army, o, dt) {
    o.__alert = (o.__alert ?? 0) - dt;
    if (o.__alert > 0) return;
    const cen = centroidOf(army);
    if (!cen) return;
    const foe = m.nearestEnemySoldier(0, cen.x, cen.z, CFG.scoutSight);
    if (!foe) { o.__alert = 2; return; }
    o.__alert = CFG.scoutAlertCd;
    const bearing = compassOf(cen.x, cen.z, foe.x, foe.z);
    const msg = `${army.name}'s scouts sight enemy banners to the ${bearing}`;
    m.sim.addEvent(0, 'war', msg);
    toast(`Scouts sight the enemy — ${bearing}`);
    if (stanceOf(army) === 'defensive') {
      const away = { x: cen.x + (cen.x - foe.x), z: cen.z + (cen.z - foe.z) };
      const snap = m.standableFormationPoint(away, away.x, away.z);
      o.waypoints[o.idx % o.waypoints.length] = snap;
    }
  }

  function advanceScout(m, army, o) {
    const next = nextScoutTarget(m, army, o);
    if (next) {
      o.waypoints[o.idx % o.waypoints.length] = next;
      o.visited.push({ x: next.x, z: next.z });
      if (o.visited.length > 8) o.visited.shift();
    } else {
      o.idx = 0;
    }
    o.wptimer = 0;
    o.__fails = 0;
  }

  function nextScoutTarget(m, army, o) {
    const grid = state.sim.grid;
    const cen = centroidOf(army);
    if (!cen) return null;
    const recent = o.visited ?? [];
    let best = null, bestScore = -Infinity;
    const N = grid.res * grid.res;
    for (let k = 0; k < 26; k++) {
      const cell = Math.floor(idHash01(army.id + ':' + k + ':' + Math.floor(state.sim.time / 30), 13) * N);
      if (grid.island[cell] !== 0 || !grid.walkable[cell]) continue;
      const p = grid.cellCenter(cell);
      const dc = dist2d(cen.x, cen.z, p.x, p.z);
      if (dc < 16 || dc > 130) continue;
      let score = dc * 0.3;
      for (const r of recent) {
        const dr = dist2d(r.x, r.z, p.x, p.z);
        if (dr < 26) score -= 70;
      }
      if (k % 2 === 0) {
        const nb = [cell - 1, cell + 1, cell - grid.res, cell + grid.res];
        let water = 0;
        for (const n of nb) if (n < 0 || n >= N || grid.island[n] < 0) water++;
        if (water > 0) score += 26;
      }
      if (score > bestScore) { bestScore = score; best = p; }
    }
    return best;
  }

  function compassOf(x0, z0, x1, z1) {
    const a = Math.atan2(x1 - x0, z1 - z0);
    const dirs = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
    return dirs[Math.round(((a + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8];
  }

  /* ---- stance / order leashes (the tickFight wrap consults this) ------ */
  function leashViolation(m, s) {
    const army = s.armyId ? m.armies.get(s.armyId) : null;
    if (!army || army.kingdomId !== 0) return false;
    const o = army.__tcOrder;
    if (!o) return false;
    let cx = 0, cz = 0, leash = Infinity;
    switch (o.type) {
      case 'hold': cx = o.x; cz = o.z; leash = CFG.holdLeash; break;
      case 'guard': cx = o.x; cz = o.z; leash = (o.radius ?? 14) + CFG.guardLeashPad; break;
      case 'camp':
        if (o.phase !== 'camped') return false;
        cx = o.x; cz = o.z; leash = CFG.holdLeash; break;
      case 'move': case 'attackmove': case 'patrol': case 'scout': {
        if (stanceOf(army) !== 'defensive') return false;   // aggressive: pursue
        const L = leaderOf(army);
        if (!L) return false;
        cx = L.x; cz = L.z; leash = CFG.defLeash; break;
      }
      default: return false;                                // attack: committed
    }
    if (!isFinite(leash)) return false;
    if (dist2d(s.x, s.z, cx, cz) > leash) {
      s.targetRef = null;
      s.path = null;
      s.state = 'garrison';                                 // back to the ranks
      return true;
    }
    return false;
  }

  /* ---- camp site bookkeeping ------------------------------------------- */
  function sweepCamps(m) {
    for (const [id, camp] of state.camps) {
      const army = m.armies.get(id);
      const o = army && army.__tcOrder;
      const keep = army && army.kingdomId === 0 && o && o.type === 'camp' && o.phase === 'camped';
      if (!keep) removeCamp(id);
    }
  }
  function removeCamp(armyId) {
    const camp = state.camps.get(armyId);
    if (camp) { disposeGroup(camp); state.camps.delete(armyId); }
  }

  /* ======================================================================
   * 3. ISSUING ORDERS
   * ==================================================================== */
  function toast(msg) {
    try { state.gp && state.gp.callbacks && state.gp.callbacks.onToast && state.gp.callbacks.onToast(msg); } catch (err) { /* toasts are optional */ }
  }

  const ANNOUNCE = {
    move: a => `${a.name} marches — the general leads, the ranks follow`,
    attackmove: a => `${a.name} advances — blades loose, eyes forward`,
    attack: a => `${a.name} falls upon the enemy`,
    hold: a => `${a.name} stands fast at the chosen ground`,
    guard: a => `${a.name} takes up the watch — they will hold this ground`,
    patrol: a => `${a.name} begins its rounds along the route`,
    scout: a => `${a.name} rides out to scout the realm`,
    camp: a => `${a.name} seeks ground for a camp`,
    stop: a => `${a.name} halts and stands to`,
    stance: (a, s) => `${a.name} fights ${s === 'aggressive' ? 'with hot blades — they will pursue' : 'warily — they will hold their post'}`,
  };

  /* the expansion of a selection to what an order actually commands:
   * a legion member commands the WHOLE legion unless Alt is held */
  function orderTargets(list, alt) {
    const m = state.military;
    const out = [];
    const seen = new Set();
    for (const a of list) {
      if (seen.has(a.id)) continue;
      seen.add(a.id);
      out.push(a);
      if (!alt) {
        const L = legionOf(a);
        if (L) for (const id of L.members) { if (!seen.has(id)) { seen.add(id); out.push(m.armies.get(id)); } }
      }
    }
    return out.filter(Boolean);
  }

  /* the single entry point for every order */
  function issueOrder(type, data) {
    const m = state.military;
    const list = armies();
    if (!m || !list.length) return { ok: false, reason: 'no company selected' };
    if (m.outcome) { toast('The war is already decided'); return { ok: false, reason: 'war decided' }; }
    const alt = !!(data && data.alt);
    const active = orderTargets(list, alt).filter(a => armyAtRest(a));
    if (!active.length) { toast('That company is aboard a ship — land them first'); return { ok: false, reason: 'aboard' }; }

    /* LANES: multiple companies to one destination march abreast — each
     * takes a lane offset perpendicular to the run, so they arrive side
     * by side instead of trampling one another */
    let perp = { x: 0, z: 0 };
    if (data && data.x !== undefined && active.length > 1) {
      const c0 = centroidOf(active[0]);
      if (c0) {
        const dx = data.x - c0.x, dz = data.z - c0.z;
        const l = Math.hypot(dx, dz) || 1;
        perp = { x: -dz / l, z: dx / l };
      }
    }

    let issued = 0;
    active.forEach((a, i) => {
      const d = { ...data };
      delete d.alt;
      if (d.x !== undefined) {
        const off = (i - (active.length - 1) / 2) * CFG.legionLane;
        d.x += perp.x * off; d.z += perp.z * off;
        /* [v7.0.3] THE HONEST DESTINATION: the engine's snap walks an
         * unwalkable click TOWARD the formation centroid — a
         * destination could slide 35 paces off the click, land where
         * A* cannot go, and the march died 'impassable' (found in
         * session W: the click said (x, z+30); the company was ordered
         * to (x, z+2)). The snap is honoured only when it stays within
         * 6 paces of the player's ground; otherwise the click stands
         * and the pathfinder chooses the approach. */
        const snap = m.standableFormationPoint({ x: d.x, z: d.z }, d.x, d.z);
        if (Math.hypot(snap.x - d.x, snap.z - d.z) <= 6) { d.x = snap.x; d.z = snap.z; }
      }
      if (d.h === undefined && d.x !== undefined) {
        const cen = centroidOf(a);
        if (cen) d.h = Math.atan2(d.x - cen.x, d.z - cen.z);
      }
      if (type === 'scout') {
        d.waypoints = [{ x: d.x ?? (centroidOf(a) ?? { x: 0, z: 0 }).x, z: d.z ?? (centroidOf(a) ?? { x: 0, z: 0 }).z }];
        d.visited = [];
      }
      const o = sanitizeOrder({ type, ...d });
      if (!o) return;

      removeCamp(a.id);
      const c = companies.get(a.id);
      if (c) c.orderAt = m.sim.time;
      a.mission = 'garrison';
      a.targetCastleId = null;
      const committed = type === 'attack';
      for (const s of soldiersOf(a)) {
        s.stuckFor = 0;
        s.path = null;
        if (!committed) s.targetRef = null;
        s.state = 'garrison';
      }
      a.__tcOrder = o;
      if (c) {
        c.__rally = null;                     // the order owns the anchor now
        c.path = null; c.pathIdx = 0; c.marching = false;
        /* the departure rank: companies marching to a shared destination
         * file out in order — the company ahead must be clear before the
         * next follows, so 30 companies never grind through one another */
        c.departRank = (type === 'move' || type === 'attackmove') ? i : 0;
        c.departOk = c.departRank === 0;
      }
      issued++;
      if (ANNOUNCE[type]) {
        m.sim.addEvent(0, 'war', ANNOUNCE[type](a) + (type === 'patrol' && o.waypoints.length ? ` — ${o.waypoints.length} watches on the route` : ''));
      }
    });

    /* a move order given to a whole selection DOCKS them into a legion
     * (they share the march); Alt keeps them apart */
    if (issued > 1 && type === 'move' && !alt) {
      const ids = active.map(a => a.id);
      let allOne = true;
      for (const id of ids) {
        const c = companies.get(id);
        const first = companies.get(ids[0]);
        if (!c || !first || c.legionId == null || c.legionId !== first.legionId) { allOne = false; break; }
      }
      if (!allOne) formLegion(m, ids, { quiet: false });
    }

    if (issued) {
      m.soldierVersion++;
      toast(issued === 1 ? ANNOUNCE[type](active[0]) : `${issued} companies: ${ORDER_INFO[type]?.verb ?? type}`);
    }
    return { ok: issued > 0, reason: issued ? '' : 'nothing issued' };
  }

  function issueStop() {
    const m = state.military;
    const list = armies().filter(a => armyAtRest(a));
    if (!list.length) return { ok: false };
    for (const a of list) {
      const c = companies.get(a.id);
      const leader = leaderOf(a);
      removeCamp(a.id);
      a.__tcOrder = null;
      if (c) {
        const p = leader ? { x: leader.x, z: leader.z } : centroidOf(a);
        if (p) setPost(m, a, c, p.x, p.z, c.heading);
      }
      m.sim.addEvent(0, 'war', `${a.name} halts and stands to`);
    }
    m.soldierVersion++;
    toast('The companies halt and stand to');
    return { ok: true };
  }

  function cycleStance() {
    const m = state.military;
    const list = armies().filter(a => armyAtRest(a));
    if (!list.length) return { ok: false };
    const next = list.some(a => stanceOf(a) !== 'aggressive') ? 'aggressive' : 'defensive';
    for (const a of list) {
      a.__tcStance = next;
      m.sim.addEvent(0, 'war', ANNOUNCE.stance(a, next));
    }
    toast(next === 'aggressive'
      ? 'Aggressive — the companies will pursue the foe hotly'
      : 'Defensive — the companies will hold their posts');
    refreshPanel();
    return { ok: true };
  }

  /* formation orders on the selection (the block is the default) */
  function setFormation(f) {
    if (!FORMATIONS.includes(f)) return false;
    let n = 0;
    for (const a of armies()) {
      const c = companies.get(a.id);
      if (!c) continue;
      if (c.shape !== f) {
        c.shapeFrom = c.shape;
        c.shapeTo = f;
        c.shapeT = 0;
        c.morphT = 0;
      }
      a.__tcFormation = f;                       // rides the save
      n++;
    }
    if (n) toast(`Formation: ${FORMATION_LABEL[f]}`);
    refreshPanel();
    return n > 0;
  }
  function cycleFormation() {
    const a = armies()[0];
    if (!a) return false;
    const cur = formationOf(a);
    const next = FORMATIONS[(FORMATIONS.indexOf(cur) + 1) % FORMATIONS.length];
    return setFormation(next);
  }

  /* ======================================================================
   * 4. SELECTION — one soldier stands for the company; a double-click
   *    takes the whole legion
   * ==================================================================== */
  function patchGameplay(gp) {
    if (gp.__tcArmiesPatched) return;
    gp.__tcArmiesPatched = true;

    const origSelect = gp.select.bind(gp);
    gp.select = function (sel) {
      try {
        if (state.selectGuard) return origSelect(sel);   // programmatic
        const m = this.sim && this.sim.military;
        if (sel && sel.kind === 'soldier' && m) {
          const s = m.soldiers.get(sel.id);
          if (s && s.kingdomId === 0 && s.armyId && m.armies.get(s.armyId)) {
            const armyId = s.armyId;
            const mod = state.lastPointer || {};
            /* double-click: the whole linked legion */
            const nowMs = performance.now();
            const dbl = state.lastClick && state.lastClick.armyId === armyId
              && nowMs - state.lastClick.time < 380;
            state.lastClick = { armyId, time: nowMs };
            const L = dbl ? legionOf(m.armies.get(armyId)) : null;
            if (mod.shift) {
              if (L && !dbl) {
                for (const id of L.members) if (!state.selection.includes(id)) state.selection.push(id);
              } else {
                const i = state.selection.indexOf(armyId);
                if (i >= 0) {
                  state.selection.splice(i, 1);
                  if (!state.selection.length) { refreshPanel(); return origSelect(null); }
                } else state.selection.push(armyId);
              }
            } else {
              state.selection = L ? [...L.members] : [armyId];
              if (L) toast(`${L.name} — ${L.members.length} companies under one banner`);
            }
            /* the info panel shows the GENERAL of the first company */
            const army = m.armies.get(state.selection[0] || armyId);
            const leaderSel = (army && army.leaderId && army.leaderId !== sel.id)
              ? { kind: 'soldier', id: army.leaderId } : sel;
            refreshPanel();
            return origSelect(leaderSel);
          }
          if (state.selection.length) { state.selection = []; refreshPanel(); }
        } else {
          if (state.selection.length) { state.selection = []; refreshPanel(); }
        }
      } catch (err) { console.warn('[tc_armies] select', err); }
      return origSelect(sel);
    };

    const origUpdate = gp.update.bind(gp);
    gp.update = function (dt) {
      const out = origUpdate(dt);
      try { renderTick(dt); } catch (err) { /* visuals never stall a frame */ }
      return out;
    };
  }

  /* screen-space box selection (classic Ctrl+drag; Shift+Ctrl adds to the box) */
  function armiesInBox(x0, y0, x1, y1) {
    const it = state.interaction, m = state.military;
    const T = state.three;
    if (!it || !m || !T || !T.Vector3 || !it.opts.camera || !it.dom) return [];
    const cam = it.opts.camera;
    const rect = it.dom.getBoundingClientRect();
    const v = new T.Vector3();
    const lx = Math.min(x0, x1), hx = Math.max(x0, x1);
    const ly = Math.min(y0, y1), hy = Math.max(y0, y1);
    const hits = new Set();
    for (const a of m.armies.values()) {
      if (a.kingdomId !== 0 || a.boatId) continue;
      for (const id of a.soldiers) {
        const s = m.soldiers.get(id);
        if (!s || s.state === 'aboard') continue;
        v.set(s.x, 1.0, s.z).project(cam);
        const px = (v.x * 0.5 + 0.5) * rect.width + rect.left;
        const py = (-v.y * 0.5 + 0.5) * rect.height + rect.top;
        if (px >= lx && px <= hx && py >= ly && py <= hy) { hits.add(a.id); break; }
      }
    }
    return [...hits];
  }

  /* ======================================================================
   * 5. COMMAND INPUT — armed orders, right-click, hotkeys, drag box,
   *    control groups, T/U link keys
   * ==================================================================== */
  const HOTKEYS = { m: 'move', a: 'attack', k: 'attackmove', h: 'hold', g: 'guard', p: 'patrol', l: 'scout', c: 'camp' };

  function arm(order) {
    const list = armies().filter(a => armyAtRest(a));
    if (!list.length) { toast('No company stands ready to take that order'); return; }
    if (state.military.outcome) { toast('The war is already decided'); return; }
    state.armed = { order, armies: list.map(a => a.id), waypoints: order === 'patrol' ? [] : null };
    if (order === 'patrol') {
      toast('Patrol — click the waypoints in order; Esc or right-click to begin the rounds');
    } else if (order === 'scout') {
      toast('Scout — click where the rounds should begin (or Esc to scout from here)');
    } else {
      toast(ORDER_INFO[order].hint.replace(/—.*$/, '').trim() + ' — click the ground');
    }
    refreshPanel();
  }

  function disarm(silent) {
    state.armed = null;
    if (!silent) toast('The order is withdrawn');
    refreshPanel();
  }

  function pickSoldierAt(evt) {
    const it = state.interaction, wr = state.warRender, m = state.military;
    if (!it || !wr || !it.raycaster || !it.opts.camera || !m) return null;
    try {
      it.updateNdc(evt);
      it.raycaster.setFromCamera(it.ndc, it.opts.camera);
      let best = null, bd = Infinity;
      for (const mesh of (wr.getPickMeshes ? wr.getPickMeshes() : [])) {
        if (!mesh || !mesh.count) continue;
        const hits = it.raycaster.intersectObject(mesh, false);
        if (hits.length && hits[0].instanceId !== undefined && hits[0].distance < bd) {
          const id = wr.soldierIdOf ? wr.soldierIdOf(mesh, hits[0].instanceId) : null;
          if (id) { bd = hits[0].distance; best = id; }
        }
      }
      return best ? m.soldiers.get(best) ?? null : null;
    } catch (err) { return null; }
  }

  function groundAt(evt) {
    const it = state.interaction;
    if (!it) return null;
    try { return it.pickGround(evt); } catch (err) { return null; }
  }

  function validGround(p) {
    if (!p) return null;
    const sim = state.sim, m = state.military;
    if (!sim || !sim.grid) return null;
    if (sim.grid.isWalkableAt(p.x, p.z)) return p;
    const cell = sim.grid.nearestOpenCell(p.x, p.z, 4);
    if (cell >= 0) {
      const c = sim.grid.cellCenter(cell);
      if (sim.grid.isWalkableAt(c.x, c.z)) return c;
    }
    return null;
  }

  function guardTarget(p) {
    const sim = state.sim, m = state.military;
    let best = null, bd = 12;
    for (const b of sim.buildings.values()) {
      if (b.kingdomId !== 0 || b.state !== 'complete') continue;
      const d = dist2d(b.x, b.z, p.x, p.z);
      if (d < bd) { bd = d; best = b; }
    }
    if (best) {
      const reach = m.buildingReach(best);
      return { x: p.x, z: p.z, radius: clamp(Math.round(reach + 4), 10, 24), building: best.type };
    }
    return { x: p.x, z: p.z, radius: 14, building: null };
  }

  function executeArmed(evt) {
    const armed = state.armed;
    if (!armed) return false;
    const m = state.military;
    const alt = !!(state.lastPointer && state.lastPointer.alt);

    if (armed.order === 'attack') {
      const foe = pickSoldierAt(evt);
      if (!foe || foe.kingdomId !== 1) { toast('Pick an enemy soldier to attack'); return true; }
      state.armed = null;
      issueOrder('attack', { targetId: foe.id, targetArmyId: foe.armyId, x: foe.x, z: foe.z, alt });
      refreshPanel();
      return true;
    }

    const g = validGround(groundAt(evt));
    if (!g) { toast('No open ground there for a company'); return true; }

    if (armed.order === 'patrol') {
      armed.waypoints.push(g);
      toast(`Patrol waypoint ${armed.waypoints.length} set — Esc or right-click to begin`);
      refreshPanel();
      return true;
    }
    if (armed.order === 'scout') {
      state.armed = null;
      issueOrder('scout', { x: g.x, z: g.z, alt });
      refreshPanel();
      return true;
    }

    state.armed = null;
    if (armed.order === 'guard') {
      const gt = guardTarget(g);
      issueOrder('guard', { x: gt.x, z: gt.z, radius: gt.radius, alt });
      if (gt.building) toast(`They will guard the ${gt.building.replace('_', ' ')}`);
    } else {
      issueOrder(armed.order, { x: g.x, z: g.z, alt });
    }
    refreshPanel();
    return true;
  }

  function finishPatrol() {
    const armed = state.armed;
    if (!armed || armed.order !== 'patrol') return false;
    state.armed = null;
    if (!armed.waypoints.length) { refreshPanel(); return true; }
    if (armed.waypoints.length === 1) {
      const c = centroidOf(armies()[0]);
      if (c) armed.waypoints.unshift(c);
    }
    issueOrder('patrol', { waypoints: armed.waypoints.slice(0, CFG.waypointMax) });
    refreshPanel();
    return true;
  }

  function finishScout() {
    const armed = state.armed;
    if (!armed || armed.order !== 'scout') return false;
    state.armed = null;
    const c = centroidOf(armies()[0]);
    issueOrder('scout', c ? { x: c.x, z: c.z } : {});
    refreshPanel();
    return true;
  }

  /* right-click with companies selected: attack a foe under the pointer,
   * else march to the ground */
  function smartCommand(evt) {
    const it = state.interaction;
    if (!it || it.getMode && it.getMode() !== 'normal') return false;
    if (it.mode && it.mode !== 'normal') return false;
    const list = armies().filter(a => armyAtRest(a));
    if (!list.length) return false;
    const alt = !!(state.lastPointer && state.lastPointer.alt);
    const foe = pickSoldierAt(evt);
    if (foe && foe.kingdomId === 1) {
      issueOrder('attack', { targetId: foe.id, targetArmyId: foe.armyId, x: foe.x, z: foe.z, alt });
      return true;
    }
    const g = validGround(groundAt(evt));
    if (g) { issueOrder('move', { x: g.x, z: g.z, alt }); return true; }
    return false;
  }

  function wireCommandInput() {
    const it = state.interaction;
    if (!it || !it.dom) return;
    const host = it.dom.parentElement || it.dom;
    if (state.inputWired === host && host.__tcArmiesWired) return;
    if (host.__tcArmiesWired) { state.inputWired = host; return; }
    host.__tcArmiesWired = true;
    state.inputWired = host;

    let down = null;

    host.addEventListener('pointerdown', e => {
      down = { x: e.clientX, y: e.clientY, button: e.button, shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, time: performance.now() };
      state.lastPointer = { shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, alt: e.altKey };
      /* [v7.0.8] THE OLD HAND, HOME AGAIN: the gesture map of the long
       * years is restored — a plain LEFT drag is the camera's own
       * look-around, untouched by this mod; the box select rides the
       * classic CTRL-drag (Shift adds to the box). The plain-hand era
       * (v7.0.6/v7.0.7) had stolen the left drag for the box, then froze
       * the camera under it — neither is yours to keep. */
      const modeNormal = !(it.mode && it.mode !== 'normal') && !(it.getMode && it.getMode() !== 'normal');
      if (e.button === 0 && modeNormal && !state.armed && !state.dragBox
          && (e.ctrlKey || e.metaKey)) {
        const m = state.military;
        if (m && [...m.armies.values()].some(a => a.kingdomId === 0)) {
          state.dragBox = { x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY, add: e.shiftKey };
          /* a select-drag owns the screen only while it lives: the camera
           * holds still while the box is drawn, and the pan returns on
           * release, cancel, or any world change. */
          try { it.opts.cameraCtl.panEnabled = false; } catch (err) {}
          try { host.setPointerCapture && host.setPointerCapture(e.pointerId); } catch (err) {}
          showDragBox();
        }
      }
    }, true);

    host.addEventListener('pointermove', e => {
      if (state.dragBox) {
        state.dragBox.x1 = e.clientX; state.dragBox.y1 = e.clientY;
        showDragBox();
        /* the select-drag owns the pointer: no camera handler answers it */
        e.preventDefault(); e.stopPropagation();
      }
    }, true);

    host.addEventListener('pointerup', e => {
      state.lastPointer = { shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, alt: e.altKey };
      const moved = down ? Math.hypot(e.clientX - down.x, e.clientY - down.y) : 99;
      const isClick = moved < 7 && e.button === (down ? down.button : 0);

      if (state.dragBox && e.button === 0) {
        const box = state.dragBox;
        const dragged = Math.hypot(box.x1 - box.x0, box.y1 - box.y0) > 7;
        state.dragBox = null;
        hideDragBox();
        try { it.opts.cameraCtl.panEnabled = true; } catch (err) {}
        if (dragged) {
          const ids = armiesInBox(box.x0, box.y0, box.x1, box.y1);
          if (ids.length) {
            state.selection = box.add ? [...new Set([...state.selection, ...ids])] : ids;
            const army = state.military.armies.get(state.selection[0]);
            const leader = army && leaderOf(army);
            if (leader) {
              state.selectGuard = true;
              try { state.gp.select({ kind: 'soldier', id: leader.id }); } finally { state.selectGuard = false; }
            } else refreshPanel();
            toast(`${state.selection.length} compan${state.selection.length === 1 ? 'y' : 'ies'} under orders`);
            e.preventDefault(); e.stopPropagation();
            return;
          } else if (!box.add && state.selection.length) {
            state.selection = [];
            state.gp.select(null);
            refreshPanel();
          }
          e.preventDefault(); e.stopPropagation();
          return;
        }
        /* a click-sized box: fall through to the engine's own select */
      }

      if (isClick && e.button === 0 && state.armed) {
        if (executeArmed(e)) { e.preventDefault(); e.stopPropagation(); return; }
      }

      /* [TC v5.4] THE SURE HAND: the right button's meaning is decided at
         RELEASE (a right-drag is the camera's alone) */
      if (e.button === 2 && moved < 7 && down && down.button === 2) {
        if (state.armed) {
          if (finishPatrol() || finishScout()) { e.preventDefault(); return; }
          disarm(true);
          e.preventDefault();
          return;
        }
        if (smartCommand(e)) e.preventDefault();
      }
    }, true);

    host.addEventListener('pointercancel', e => {
      if (state.dragBox) {
        state.dragBox = null;
        hideDragBox();
        try { it.opts.cameraCtl.panEnabled = true; } catch (err) {}
      }
    }, true);

    host.addEventListener('contextmenu', e => {
      e.preventDefault();
    }, true);

    /* the hotkeys (one listener for every world — v2.8.2, kept) */
    if (!window.__tcArmiesKeys) {
      window.__tcArmiesKeys = true;
      window.addEventListener('keydown', e => {
        const tag = e.target && e.target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        if (e.key === 'Escape') {
          if (state.armed) {
            if (state.armed.order === 'patrol' && state.armed.waypoints && state.armed.waypoints.length) {
              if (finishPatrol()) { e.preventDefault(); e.stopPropagation(); return; }
            } else if (state.armed.order === 'scout') {
              if (finishScout()) { e.preventDefault(); e.stopPropagation(); return; }
            }
            disarm(true);
            e.preventDefault(); e.stopPropagation();
          }
          return;
        }
        if (e.key === 'Enter' && state.armed && state.armed.order === 'patrol') {
          if (finishPatrol()) { e.preventDefault(); e.stopPropagation(); }
          return;
        }
        const k = e.key.toLowerCase();
        if (k === 'x' && state.selection.length && !state.armed) {
          issueStop(); e.preventDefault(); e.stopPropagation(); return;
        }
        if (k === 'd' && state.selection.length && !state.armed) {
          cycleStance(); e.preventDefault(); e.stopPropagation(); return;
        }
        /* Ctrl+1..9 control groups (set with the companies selected) */
        if (e.ctrlKey || e.metaKey) {
          if (/^[1-9]$/.test(e.key)) {
            const g = e.key;
            if (state.selection.length) {
              state.groups[g] = [...state.selection];
              toast(`Group ${g} set — ${state.selection.length} compan${state.selection.length === 1 ? 'y' : 'ies'}`);
            } else if (state.groups[g] && state.groups[g].length) {
              const m = state.military;
              state.selection = state.groups[g].filter(id => m.armies.get(id));
              const army = m.armies.get(state.selection[0]);
              const leader = army && leaderOf(army);
              if (leader) {
                state.selectGuard = true;
                try { state.gp.select({ kind: 'soldier', id: leader.id }); } finally { state.selectGuard = false; }
              }
              refreshPanel();
            }
            e.preventDefault(); e.stopPropagation();
            return;
          }
          return;                                   // no other ctrl-combos here
        }
        /* formations: 1 = BLOCK (the default), 2 line, 3 column, 4 wedge, F cycles */
        if (e.key === '1' && state.selection.length && !state.armed) {
          if (setFormation('block')) { e.preventDefault(); e.stopPropagation(); }
          return;
        }
        if (['2', '3', '4'].includes(e.key) && state.selection.length && !state.armed) {
          const f = ['line', 'column', 'wedge'][Number(e.key) - 2];
          if (setFormation(f)) { e.preventDefault(); e.stopPropagation(); }
          return;
        }
        if (k === 'f' && state.selection.length && !state.armed) {
          if (cycleFormation()) { e.preventDefault(); e.stopPropagation(); }
          return;
        }
        /* T = LINK the selected companies into a legion (or tighten an
         * existing one); U = unlink */
        if (k === 't' && state.selection.length && !state.armed) {
          const m = state.military;
          const r = formLegion(m, [...state.selection], {});
          if (r) { e.preventDefault(); e.stopPropagation(); }
          return;
        }
        if (k === 'u' && state.selection.length && !state.armed) {
          const m = state.military;
          const seen = new Set();
          for (const id of [...state.selection]) {
            const c = companies.get(id);
            if (c && c.legionId != null && !seen.has(c.legionId)) {
              seen.add(c.legionId);
              const L = legions.get(c.legionId);
              if (L) unlinkLegion(m, L, {});
            }
          }
          if (seen.size) { e.preventDefault(); e.stopPropagation(); }
          return;
        }
        if (HOTKEYS[k] && state.selection.length && !state.armed) {
          const it = state.interaction;
          if (it && ((it.mode && it.mode !== 'normal') || (it.getMode && it.getMode() !== 'normal'))) return;
          if (k === 'h') {
            try {
              const needs = window.__tcNeeds && window.__tcNeeds.state;
              if (needs && needs.heartsOn) return;   // let the veil's own listener answer
            } catch (err) {}
          }
          arm(HOTKEYS[k]);
          e.preventDefault(); e.stopPropagation();
        }
      }, true);
    }
  }

  /* the dashed selection box (pure DOM) */
  function dragBoxEl() {
    let el = document.getElementById('tc-army-box');
    if (!el) {
      el = document.createElement('div');
      el.id = 'tc-army-box';
      el.style.cssText = 'position:fixed;border:1px solid rgba(232,197,106,.9);background:rgba(232,197,106,.12);pointer-events:none;z-index:44;display:none;'
        + 'box-shadow:0 0 0 1px rgba(0,0,0,.35) inset;';
      document.body.appendChild(el);
    }
    return el;
  }
  function showDragBox() {
    const b = state.dragBox, el = dragBoxEl();
    if (!b) return;
    el.style.display = 'block';
    el.style.left = Math.min(b.x0, b.x1) + 'px';
    el.style.top = Math.min(b.y0, b.y1) + 'px';
    el.style.width = Math.abs(b.x1 - b.x0) + 'px';
    el.style.height = Math.abs(b.y1 - b.y0) + 'px';
  }
  function hideDragBox() { dragBoxEl().style.display = 'none'; }

  /* ======================================================================
   * 6. VISUALS — the gold RECT per company, the legion outline, the link
   * threads and ribbons, the dust of the lock, the pennants
   * ==================================================================== */
  const GOLD = 0xe8c56a, CRIMSON = 0xd24b3e, WATCH_GREEN = 0x9ec98f;

  /* a flat frame (rectangle) on the ground: 4 thin bars, terrain-following */
  function frameGeometry(T, wr, hw, hd, x, z, heading) {
    const hAt = wr.heightAt;
    if (typeof hAt !== 'function') return null;
    const B = builder();
    const w = 0.14, lift = 0.28;
    const sinH = Math.sin(heading), cosH = Math.cos(heading);
    const corners = [];
    for (const [lx, lz] of [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]) {
      const wx = x + lx * cosH + lz * sinH;
      const wz = z - lx * sinH + lz * cosH;
      corners.push({ x: wx, z: wz, y: hAt(wx, wz) + lift });
    }
    for (let q = 0; q < 4; q++) {
      const a = corners[q], b = corners[(q + 1) % 4];
      /* a bar from a to b: quad standing 0.06 tall, inset by w */
      const dx = b.x - a.x, dz = b.z - a.z;
      const l = Math.hypot(dx, dz) || 1;
      const nx = -dz / l * w, nz = dx / l * w;
      B.pushQuad(a.x - nx, a.y - 0.05, a.z - nz, a.x + nx, a.y + 0.05, a.z + nz,
        b.x + nx, b.y + 0.05, b.z + nz, b.x - nx, b.y - 0.05, b.z - nz, 1, 1, 1);
    }
    return B.build(T);
  }

  function engineRingGeo(wr) {
    try {
      if (!wr.selRing && typeof wr.updateSelRing === 'function') wr.updateSelRing();
      if (wr.selRing && wr.selRing.geometry) return wr.selRing.geometry;
    } catch (err) { /* fall back to our own hoop */ }
    return null;
  }
  function hoopGeometry(T, r, w, seg, top = 0.14, bot = -0.35) {
    const b = builder();
    const r0 = r - w / 2, r1 = r + w / 2;
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const c00 = Math.cos(a0) * r0, s00 = Math.sin(a0) * r0;
      const c01 = Math.cos(a0) * r1, s01 = Math.sin(a0) * r1;
      const c10 = Math.cos(a1) * r0, s10 = Math.sin(a1) * r0;
      const c11 = Math.cos(a1) * r1, s11 = Math.sin(a1) * r1;
      b.pushQuad(c00, top, s00, c01, top, s01, c11, top, s11, c10, top, s10, 1, 1, 1);
      b.pushQuad(c01, top, s01, c01, bot, s01, c11, bot, s11, c11, top, s11, 1, 1, 1);
      b.pushQuad(c11, top, s11, c11, bot, s11, c11, bot, s11, c11, top, s11, 1, 1, 1);
      b.pushQuad(c11, top, s11, c11, bot, s11, c01, bot, s01, c01, top, s01, 1, 1, 1);
    }
    return b.build(T);
  }
  function makeEngineRing(T, wr, scale, hex, opacity) {
    const geo = engineRingGeo(wr);
    const mat = markerMat(hex, opacity);
    let mesh;
    if (geo) {
      mesh = new T.Mesh(geo, mat);
      mesh.rotation.x = Math.PI / 2;
      mesh.scale.setScalar(scale);
      mesh.userData.__tcSharedGeo = true;
    } else {
      mesh = new T.Mesh(hoopGeometry(T, 0.52 * scale, 0.09 * scale, 22), mat);
    }
    return mesh;
  }

  function flagMarker(T, wr, color, poleH) {
    const g = new T.Group();
    const poleMat = markerMat(0x6b5236, 1);
    const b = builder();
    b.pushQuad(-0.03, 0, -0.03, 0.03, 0, -0.03, 0.03, 0, 0.03, -0.03, 0, 0.03, 1, 1, 1);
    const pole = new T.Mesh(b.build(T), poleMat);
    pole.scale.y = poleH;
    pole.position.y = poleH / 2;
    g.add(pole);
    const fb = builder();
    const ph = poleH * 0.94, pw = poleH * 0.34, phh = poleH * 0.22;
    fb.pushTri(0, ph, 0, 0, ph - phh, 0, pw, ph - phh / 2, 0, 1, 1, 1);
    const flag = new T.Mesh(fb.build(T), markerMat(color, 0.95));
    g.add(flag);
    const rb = makeEngineRing(T, wr, 1, color, 0.55);
    rb.position.y = 0.07;
    g.add(rb);
    g.userData.flag = flag;
    return g;
  }

  /* a thin golden thread on the ground between two points (the link) */
  function threadGeometry(T, wr, ax, az, bx, bz, width) {
    const hAt = wr.heightAt;
    const B = builder();
    const SEG = Math.max(2, Math.floor(dist2d(ax, az, bx, bz) / 2));
    let prev = null;
    for (let q = 0; q <= SEG; q++) {
      const t = q / SEG;
      const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      const dx = bx - ax, dz = bz - az;
      const l = Math.hypot(dx, dz) || 1;
      const nx = -dz / l * width, nz = dx / l * width;
      const cur = { ax: x - nx, az: z - nz, bx: x + nx, bz: z + nz, y: (typeof hAt === 'function' ? hAt(x, z) : 0) + 0.22 };
      if (prev) {
        B.pushQuad(prev.ax, prev.y, prev.az, prev.bx, prev.y, prev.bz, cur.bx, cur.y, cur.bz, cur.ax, cur.y, cur.az, 1, 1, 1);
      }
      prev = cur;
    }
    return B.build(T);
  }

  function ensureVisuals() {
    const T = state.three, wr = state.warRender;
    if (!T || !wr || !wr.group) return;
    if (state.visuals && state.visuals.group) return;
    const group = new T.Group();
    group.name = 'tc_armies';
    wr.group.add(group);
    /* selection: one gold RECT per selected company + a bigger legion
     * outline — no more rings under every man */
    const selRects = [];
    for (let i = 0; i < 12; i++) {
      const r = new T.Group();
      r.visible = false;
      r.renderOrder = 4;
      group.add(r);
      selRects.push(r);
    }
    const legionRect = new T.Group();
    legionRect.visible = false;
    legionRect.renderOrder = 4;
    group.add(legionRect);
    /* pennants over every general (all companies, always) */
    const pennants = new Map();
    /* the link layer: threads, clasps, ribbons, dust, rings */
    const linkGroup = new T.Group();
    group.add(linkGroup);
    const general = flagMarker(T, wr, CRIMSON, 2.4);
    general.visible = false;
    group.add(general);
    const dest = flagMarker(T, wr, GOLD, 3.4);
    dest.visible = false;
    group.add(dest);
    const foeRing = makeEngineRing(T, wr, 1.6, CRIMSON, 0.9);
    foeRing.visible = false;
    foeRing.renderOrder = 4;
    group.add(foeRing);
    const guardRing = new T.Mesh(hoopGeometry(T, 14, 0.45, 72, 0.14, -0.9), markerMat(WATCH_GREEN, 0.4));
    guardRing.visible = false;
    guardRing.renderOrder = 3;
    group.add(guardRing);
    const route = new T.Group();
    group.add(route);
    state.visuals = { group, selRects, legionRect, pennants, linkGroup, general, dest, foeRing, guardRing, route, routeFlags: [], routeSegs: [] };
  }

  function clearVisuals() {
    if (state.visuals) { disposeGroup(state.visuals.group); state.visuals = null; }
    for (const g of state.camps.values()) disposeGroup(g);
    state.camps.clear();
  }

  /* a rect frame for one company's block (rebuilt only when it moves a
   * lot — the geometry is cheap but not free) */
  function drawSelRect(V, idx, c, wr, T, alpha, colorHex) {
    let r = V.selRects[idx];
    if (!r) return;
    /* rebuild the frame when its pose changed enough */
    const key = Math.round(c.anchor.x * 2) + ':' + Math.round(c.anchor.z * 2) + ':' + Math.round(c.heading * 8) + ':' + Math.round(c.narrow * 4) + ':' + colorHex + ':' + alpha;
    if (r.__tcKey !== key || !r.children.length) {
      r.__tcKey = key;
      while (r.children.length) { const ch = r.children[0]; r.remove(ch); try { if (ch.geometry) ch.geometry.dispose(); } catch (err) {} }
      const hw = CFG.blockHalfW * (1 - 0.42 * clamp(c.narrow, 0, 2)) + 0.35;
      const hd = CFG.formHalfD + 0.35;
      /* the rect centers on the formation's span: the general stands at
       * its FRONT edge, the ranks behind him — not in the middle */
      const sinH = Math.sin(c.heading), cosH = Math.cos(c.heading);
      const rcx = c.anchor.x + CFG.formCenterZ * sinH;
      const rcz = c.anchor.z + CFG.formCenterZ * cosH;
      const geo = frameGeometry(T, wr, hw, hd, rcx, rcz, c.heading);
      if (geo) {
        const mat = markerMat(colorHex, alpha);
        const mesh = new T.Mesh(geo, mat);
        r.add(mesh);
      }
    }
    r.visible = true;
  }

  /* the link visuals: threads while in range, ribbons when locked, the
   * clasp pulse, dust at the lock, gold rings under generals */
  function drawLinks(V, m, dt, t) {
    const T = state.three, wr = state.warRender;
    const G = V.linkGroup;
    /* clear the pool every frame — the link layer is fully rebuilt (it is
     * tiny: a handful of threads) */
    while (G.children.length) { const ch = G.children[0]; G.remove(ch); try { if (ch.geometry && !ch.userData.__tcSharedGeo) ch.geometry.dispose(); } catch (err) {} }
    const now = state.sim ? state.sim.time : 0;

    /* candidate pairs: companies in a legion (ribbons) + idle pairs in
     * range (threads) */
    const pairs = [];
    const drawn = new Set();
    for (const L of legions.values()) {
      for (let i = 0; i < L.members.length; i++) {
        for (let j = i + 1; j < L.members.length; j++) {
          const ca = companies.get(L.members[i]), cb = companies.get(L.members[j]);
          if (ca && cb) { pairs.push({ a: ca, b: cb, kind: L.anim === 'locked' ? 'ribbon' : 'thread' }); }
        }
      }
      /* the commander's flag flies a touch taller while the legion lives */
    }
    /* idle pairs in range but unlinked: faint threads with the clasp */
    const list = playerCompanies(m);
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const ca = companies.get(list[i].id), cb = companies.get(list[j].id);
        if (!ca || !cb) continue;
        if (ca.legionId != null && ca.legionId === cb.legionId) continue;
        const a1 = m.armies.get(ca.id), b1 = m.armies.get(cb.id);
        if (!a1 || !b1 || a1.boatId || b1.boatId) continue;
        const d = dist2d(ca.anchor.x, ca.anchor.z, cb.anchor.x, cb.anchor.z);
        if (d <= CFG.linkRange + CFG.formHalfD * 2 && !orderOf(a1) && !orderOf(b1) && !ca.engaged && !cb.engaged) {
          pairs.push({ a: ca, b: cb, kind: 'faint' });
        }
      }
    }
    for (const p of pairs) {
      const la = leaderOf(m.armies.get(p.a.id)), lb = leaderOf(m.armies.get(p.b.id));
      if (!la || !lb) continue;
      const key = p.a.id < p.b.id ? p.a.id + '|' + p.b.id : p.b.id + '|' + p.a.id;
      if (drawn.has(key)) continue;
      drawn.add(key);
      const fade = Math.min(p.a.unlinkFade ?? 1, p.b.unlinkFade ?? 1, 1);
      if (fade <= 0.02) continue;
      let width = p.kind === 'ribbon' ? 0.3 : 0.1;
      let alpha = (p.kind === 'faint' ? 0.28 : p.kind === 'thread' ? 0.5 : 0.85) * fade;
      if (p.kind === 'faint') {
        /* pulsing while they wait to dock */
        alpha *= 0.7 + 0.3 * Math.sin(t * 3 + idHash01(key, 17) * 6);
      }
      const geo = threadGeometry(T, wr, la.x, la.z, lb.x, lb.z, width);
      const mat = markerMat(GOLD, alpha);
      const mesh = new T.Mesh(geo, mat);
      mesh.renderOrder = 3;
      G.add(mesh);
      /* the clasp: a small pulsing diamond at the midpoint */
      const mx = (la.x + lb.x) / 2, mz = (la.z + lb.z) / 2;
      const my = wr.heightAt(mx, mz) + 0.45 + 0.12 * Math.sin(t * 4);
      const s = p.kind === 'ribbon' ? 0.34 : 0.22 + 0.06 * Math.sin(t * 4);
      const cb2 = builder();
      cb2.pushTri(0, s, 0, -s * 0.7, -s * 0.5, 0, s * 0.7, -s * 0.5, 0, 1, 1, 1);
      cb2.pushTri(-s * 0.7, -s * 0.5, 0, 0, -s * 1.3, 0, s * 0.7, -s * 0.5, 0, 1, 1, 1);
      const clasp = new T.Mesh(cb2.build(T), markerMat(GOLD, Math.min(1, alpha + 0.25)));
      clasp.position.set(mx, my, mz);
      clasp.rotation.y = t * 1.4;
      G.add(clasp);
    }

    /* the lock flash: dust puffs + gold rings while `tighten` pulses */
    for (const a of playerCompanies(m)) {
      const c = companies.get(a.id);
      if (!c) continue;
      if (c.tighten > 0.02) {
        /* the gold ring under the general */
        const ring = makeEngineRing(T, wr, 1.6 + (1 - c.tighten) * 0.8, GOLD, 0.8 * c.tighten);
        const L2 = leaderOf(a);
        if (L2) { ring.position.set(L2.x, wr.heightAt(L2.x, L2.z) + 0.09, L2.z); G.add(ring); }
        /* dust: small puffs at the men's feet (cheap quads) */
        if (c.tighten > 0.75) {
          for (let q = 0; q < 3; q++) {
            const s = c.slots[(q * 3 + 1) % 10];
            const man = s ? m.soldiers.get(s) : null;
            if (!man) continue;
            const puff = makeEngineRing(T, wr, 0.5 + (1 - c.tighten) * 1.2, 0xcbb894, 0.4 * c.tighten);
            puff.position.set(man.x, wr.heightAt(man.x, man.z) + 0.06, man.z);
            G.add(puff);
          }
        }
      }
    }
  }

  /* per-frame: selection rects, pennants, order markers, links, camps */
  function renderTick(dt) {
    const T = state.three, wr = state.warRender, m = state.military;
    if (!T || !wr || !m || !state.visuals) return;
    const V = state.visuals;
    state.vtime = (state.vtime || 0) + dt;
    const t = state.vtime;

    /* ONE GOLD RECT per selected company (not a ring under every man);
     * a selected LEGION gets the one big outline instead */
    let ri = 0;
    const sel = armies();
    const legionsSel = new Set();
    for (const a of sel) { const L = legionOf(a); if (L) legionsSel.add(L.id); }
    for (const L of legionsSel) {
      const leg = legions.get(L);
      if (!leg) continue;
      /* the legion outline: the commander's rect grown to the lattice */
      const cmd = companies.get(leg.commander);
      if (cmd) {
        const big = V.legionRect;
        while (big.children.length) { const ch = big.children[0]; big.remove(ch); try { if (ch.geometry) ch.geometry.dispose(); } catch (err) {} }
        let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
        for (const id of leg.members) {
          const c = companies.get(id);
          if (!c) continue;
          const hw = CFG.blockHalfW + 0.35, hd = CFG.formHalfD + 0.35;
          const sinH = Math.sin(c.heading), cosH = Math.cos(c.heading);
          for (const [lx, lz] of [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]) {
            const wx = c.anchor.x + lx * cosH + lz * sinH;
            const wz = c.anchor.z - lx * sinH + lz * cosH;
            minX = Math.min(minX, wx); maxX = Math.max(maxX, wx);
            minZ = Math.min(minZ, wz); maxZ = Math.max(maxZ, wz);
          }
        }
        const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
        const geo = frameGeometry(T, wr, (maxX - minX) / 2 + 0.5, (maxZ - minZ) / 2 + 0.5, cx, cz, cmd.heading);
        if (geo) {
          const mat = markerMat(GOLD, 0.95);
          const mesh = new T.Mesh(geo, mat);
          mesh.renderOrder = 5;
          big.add(mesh);
        }
        big.visible = true;
      }
    }
    if (!legionsSel.size) V.legionRect.visible = false;
    for (const a of sel) {
      if (legionOf(a)) continue;                  // covered by the big outline
      const c = companies.get(a.id);
      if (!c) continue;
      drawSelRect(V, ri++, c, wr, T, 0.9, GOLD);
    }
    for (let i = ri; i < V.selRects.length; i++) V.selRects[i].visible = false;

    /* pennants over every general (a small pole + flag, always visible) */
    const seenGenerals = new Set();
    for (const a of playerCompanies(m)) {
      const leader = leaderOf(a);
      if (!leader || leader.state === 'aboard') continue;
      seenGenerals.add(leader.id);
      let p = V.pennants.get(leader.id);
      if (!p) {
        p = flagMarker(T, wr, CRIMSON, 2.1);
        p.visible = true;
        V.group.add(p);
        V.pennants.set(leader.id, p);
      }
      const c = companies.get(a.id);
      const isCmd = c && c.legionId != null && legions.get(c.legionId) && legions.get(c.legionId).commander === a.id;
      p.visible = true;
      p.scale.setScalar(isCmd ? 1.35 : 1);
      p.position.set(leader.x, wr.heightAt(leader.x, leader.z) + 2.0 + 0.07 * Math.sin(t * 2.2 + (c ? c.stepPhase : 0)), leader.z);
      p.rotation.y = t * 0.7;
      p.userData.flag.rotation.y = 0.9 * Math.sin(t * 3.1);
    }
    for (const [id, p] of V.pennants) {
      if (!seenGenerals.has(id)) { p.visible = false; }
    }

    /* the commander's tall pennant (the old general marker, now only for
     * the first selected company's general) */
    const firstArmy = armies()[0];
    const leader = firstArmy ? leaderOf(firstArmy) : null;
    if (leader && leader.state !== 'aboard') {
      V.general.visible = true;
      V.general.position.set(leader.x, wr.heightAt(leader.x, leader.z) + 1.9 + 0.08 * Math.sin(t * 2.2), leader.z);
      V.general.rotation.y = t * 0.7;
    } else V.general.visible = false;

    /* order markers for the selected companies */
    V.dest.visible = false;
    V.foeRing.visible = false;
    V.guardRing.visible = false;
    let showRoute = null;
    for (const army of armies()) {
      const o = orderOf(army);
      if (!o) continue;
      if (o.type === 'move' || o.type === 'attackmove' || (o.type === 'camp' && o.phase !== 'camped')) {
        V.dest.visible = true;
        V.dest.position.set(o.x, wr.heightAt(o.x, o.z), o.z);
        V.dest.rotation.y = 0.4 * t;
        V.dest.userData.flag.rotation.y = 0.8 * Math.sin(t * 3);
      } else if (o.type === 'attack') {
        const foe = resolveAttackTarget(m, o);
        if (foe) {
          V.foeRing.visible = true;
          const pulse = 1 + 0.18 * Math.sin(t * 5);
          V.foeRing.scale.setScalar(pulse);
          V.foeRing.position.set(foe.x, wr.heightAt(foe.x, foe.z) + 0.1, foe.z);
          V.foeRing.rotation.y = t;
        }
      } else if (o.type === 'guard') {
        const radius = clamp(o.radius ?? 14, 8, 24);
        const key = o.x.toFixed(1) + ':' + o.z.toFixed(1) + ':' + radius;
        if (V.guardKey !== key) {
          V.guardKey = key;
          const geo = guardRingGeometry(T, wr, o.x, o.z, radius);
          if (geo) {
            try { if (V.guardRing.geometry && V.guardRing.__tcOwnedGeo) V.guardRing.geometry.dispose(); } catch (err) {}
            V.guardRing.geometry = geo;
            V.guardRing.__tcOwnedGeo = true;
          }
        }
        V.guardRing.visible = true;
        V.guardRing.position.set(0, 0, 0);
        V.guardRing.scale.setScalar(1);
      } else if (o.type === 'patrol') {
        showRoute = o;
      }
    }

    const armedRoute = state.armed && state.armed.order === 'patrol' && state.armed.waypoints.length
      ? { waypoints: state.armed.waypoints } : null;
    drawRoute(armedRoute || showRoute, t);

    /* the link layer (threads, ribbons, clasps, dust, rings) */
    drawLinks(V, m, dt, t);

    /* campfires flicker; banners sway */
    for (const camp of state.camps.values()) {
      const flames = camp.userData.flames || [];
      for (let i = 0; i < flames.length; i++) {
        const f = flames[i];
        const ph = t * (7 + i * 2.3) + i * 1.7;
        f.scale.set(1 + 0.1 * Math.sin(ph), 0.86 + 0.22 * Math.sin(ph * 1.31), 1 + 0.1 * Math.cos(ph * 0.83));
        f.rotation.y += dt * (1.1 + i * 0.4);
      }
      const glow = camp.userData.glow;
      if (glow) glow.material.opacity = 0.12 + 0.06 * Math.sin(t * 9.1);
      const banner = camp.userData.banner;
      if (banner) banner.rotation.y = 0.3 * Math.sin(t * 1.4);
    }
    if (V.general.visible) V.general.userData.flag.rotation.y = 0.9 * Math.sin(t * 3.1);
    if (V.dest.visible) V.dest.userData.flag.rotation.y = 0.8 * Math.sin(t * 2.7);

    state.__panelT = (state.__panelT || 0) + dt;
    if (state.__panelT > 0.3) { state.__panelT = 0; refreshPanel(); }
  }

  function guardRingGeometry(T, wr, x, z, radius) {
    const hAt = wr.heightAt;
    if (typeof hAt !== 'function') return null;
    const B = builder();
    const SEG = 72, w = 0.28, lift = 0.32;
    let prev = null;
    for (let s = 0; s <= SEG; s++) {
      const a = s / SEG * Math.PI * 2;
      const xi = x + Math.cos(a) * (radius - w), zi = z + Math.sin(a) * (radius - w);
      const xo = x + Math.cos(a) * (radius + w), zo = z + Math.sin(a) * (radius + w);
      const cur = { xi, yi: hAt(xi, zi) + lift, zi, xo, yo: hAt(xo, zo) + lift, zo };
      if (prev) {
        B.pushQuad(prev.xi, prev.yi, prev.zi, prev.xo, prev.yo, prev.zo,
          cur.xo, cur.yo, cur.zo, cur.xi, cur.yi, cur.zi, 1, 1, 1);
      }
      prev = cur;
    }
    return B.build(T);
  }

  /* waypoint flags + dashed trail between them (v6, kept) */
  function drawRoute(o, t) {
    const T = state.three, wr = state.warRender, V = state.visuals;
    if (!V) return;
    const need = o ? o.waypoints.length : 0;
    while (V.routeFlags.length < Math.max(need, 1)) {
      const f = flagMarker(T, wr, GOLD, 2.3);
      f.visible = false;
      V.route.add(f);
      V.routeFlags.push(f);
    }
    for (let i = 0; i < V.routeFlags.length; i++) {
      const f = V.routeFlags[i];
      if (o && i < o.waypoints.length) {
        const w = o.waypoints[i];
        f.visible = true;
        f.position.set(w.x, wr.heightAt(w.x, w.z), w.z);
        f.rotation.y = 0.5 * t + i;
        f.userData.flag.rotation.y = 0.7 * Math.sin(t * 2.5 + i);
      } else f.visible = false;
    }
    if (!o || o.waypoints.length < 1) { clearRouteSegs(); return; }
    const pts = [];
    const c0 = armies()[0] ? centroidOf(armies()[0]) : null;
    if (c0) pts.push(c0);
    for (const w of o.waypoints) pts.push(w);
    if (o.idx !== undefined && o.waypoints.length > 1) pts.push(o.waypoints[0]);
    const quads = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const d = dist2d(a.x, a.z, b.x, b.z);
      const n = Math.max(1, Math.floor(d / 2.6));
      for (let k = 0; k < n; k++) {
        const p0 = { x: a.x + (b.x - a.x) * (k / n), z: a.z + (b.z - a.z) * (k / n) };
        const p1 = { x: a.x + (b.x - a.x) * ((k + 0.55) / n), z: a.z + (b.z - a.z) * ((k + 0.55) / n) };
        quads.push([p0, p1]);
      }
    }
    const routeMat = V.routeMat || (V.routeMat = markerMat(GOLD, 0.55));
    while (V.routeSegs.length < quads.length) {
      const b = builder();
      b.pushQuad(-0.5, 0.45, -0.09, 0.5, 0.45, -0.09, 0.5, 0.45, 0.09, -0.5, 0.45, 0.09, 1, 1, 1);
      b.pushQuad(-0.5, -0.2, -0.09, -0.5, 0.45, -0.09, 0.5, 0.45, -0.09, 0.5, -0.2, -0.09, 1, 1, 1);
      b.pushQuad(0.5, -0.2, 0.09, 0.5, 0.45, 0.09, -0.5, 0.45, 0.09, -0.5, -0.2, 0.09, 1, 1, 1);
      const seg = new T.Mesh(b.build(T), routeMat);
      seg.visible = false;
      seg.renderOrder = 3;
      V.route.add(seg);
      V.routeSegs.push(seg);
    }
    for (let i = 0; i < V.routeSegs.length; i++) {
      const seg = V.routeSegs[i];
      if (i < quads.length) {
        const [p0, p1] = quads[i];
        seg.visible = true;
        const mx = (p0.x + p1.x) / 2, mz = (p0.z + p1.z) / 2;
        seg.position.set(mx, wr.heightAt(mx, mz), mz);
        seg.rotation.y = Math.atan2(p0.z - p1.z, p1.x - p0.x);
        seg.scale.x = dist2d(p0.x, p0.z, p1.x, p1.z);
      } else seg.visible = false;
    }
  }
  function clearRouteSegs() {
    for (const s of (state.visuals ? state.visuals.routeSegs : [])) s.visible = false;
  }

  /* ======================================================================
   * 6a. THE CAMPSITE — fire, tents, banner (v6, kept whole)
   * ==================================================================== */
  function ensureCamp(army, o) {
    const T = state.three, wr = state.warRender;
    if (!T || !wr) return;
    if (state.camps.has(army.id)) return;
    const g = new T.Group();
    g.name = 'tc_camp_' + army.id;
    const y = wr.heightAt(o.x, o.z);
    const yaw = o.h ?? 0;

    const hearth = new T.Group();
    const stoneB = builder();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const sx = Math.cos(a) * 0.62, sz = Math.sin(a) * 0.62;
      const s = 0.14 + (i % 3) * 0.02;
      stoneB.pushQuad(sx - s, 0, sz - s, sx + s, 0, sz - s, sx + s, 0.16, sz + s, sx - s, 0.16, sz + s, 1, 1, 1);
    }
    const hearthMesh = new T.Mesh(stoneB.build(T), markerMat(0x8f8f96, 1));
    hearth.add(hearthMesh);
    const logMat = markerMat(0x6d4a2c, 1);
    for (const [lx, lz, ry] of [[-0.28, -0.2, 0.5], [0.28, 0.16, -0.6], [0.05, 0.3, 0.2]]) {
      const lb = builder();
      lb.pushQuad(-0.32, 0.06, -0.05, 0.32, 0.06, -0.05, 0.32, 0.06, 0.05, -0.32, 0.06, 0.05, 1, 1, 1);
      const log = new T.Mesh(lb.build(T), logMat);
      log.position.set(lx, 0.12, lz);
      log.rotation.y = ry;
      log.rotation.z = 0.18;
      hearth.add(log);
    }
    const flames = [];
    const flameSpec = [[0, 0.5, 0, 0.55], [0.16, 0.32, 0.1, 0.34], [-0.15, 0.28, -0.08, 0.3]];
    for (let i = 0; i < flameSpec.length; i++) {
      const [fx, fh, fz, fr] = flameSpec[i];
      const fb = builder();
      const seg = 5;
      for (let k = 0; k < seg; k++) {
        const r0 = fr * (1 - k / seg), r1 = fr * (1 - (k + 1) / seg);
        const h0 = fh * (k / seg), h1 = fh * ((k + 1) / seg);
        for (let q = 0; q < 4; q++) {
          const a0 = (q / 4) * Math.PI * 2 + k * 0.35, a1 = ((q + 1) / 4) * Math.PI * 2 + k * 0.35;
          fb.pushQuad(Math.cos(a0) * r0, h0, Math.sin(a0) * r0, Math.cos(a1) * r1, h1, Math.sin(a1) * r1,
            Math.cos(a1) * r0, h0, Math.sin(a1) * r0, Math.cos(a0) * r1, h1, Math.sin(a0) * r1, 1, 1, 1);
        }
      }
      const mat = markerMat(i === 0 ? 0xff9a3c : i === 1 ? 0xffc95e : 0xff7a2e, 0.92);
      try { mat.blending = 2; mat.depthWrite = false; } catch (err) { /* additive may be unavailable */ }
      const flame = new T.Mesh(fb.build(T), mat);
      flame.position.set(fx, 0.16, fz);
      hearth.add(flame);
      flames.push(flame);
    }
    const glow = makeEngineRing(T, wr, 2.9, 0xff9a3c, 0.16);
    glow.position.y = 0.03;
    try { glow.material.blending = 2; glow.material.depthWrite = false; } catch (err) {}
    hearth.add(glow);
    hearth.position.set(o.x, y + 0.02, o.z);
    g.add(hearth);

    const tentMat = markerMat(0xd9c9a3, 1);
    for (const side of [-1, 1]) {
      const tb = builder();
      const w = 1.15, d2 = 1.7, h = 1.0;
      const ox = side * 2.7, oz = side * 2.0;
      const rot = yaw + side * 0.35;
      const cs = Math.cos(rot), sn = Math.sin(rot);
      const P = (px, py, pz) => [o.x + ox + px * cs - pz * sn, y + py, o.z + oz + px * sn + pz * cs];
      const apex = P(0, h, 0);
      const c0 = P(-w, 0, -d2 / 2), c1 = P(w, 0, -d2 / 2), c2 = P(w, 0, d2 / 2), c3 = P(-w, 0, d2 / 2);
      tb.pushTri(...c0, ...c1, ...apex, 1, 1, 1);
      tb.pushTri(...c1, ...c2, ...apex, 1, 1, 1);
      tb.pushTri(...c2, ...c3, ...apex, 1, 1, 1);
      tb.pushTri(...c3, ...c0, ...apex, 1, 1, 1);
      const tent = new T.Mesh(tb.build(T), tentMat);
      g.add(tent);
    }

    const banner = flagMarker(T, wr, CRIMSON, 3.1);
    banner.position.set(o.x + Math.sin(yaw + 1.9) * 1.5, y, o.z + Math.cos(yaw + 1.9) * 1.5);
    g.add(banner);

    const rollMat = markerMat(0x8a7355, 1);
    for (let i = 0; i < 4; i++) {
      const a = yaw + 0.7 + i * (Math.PI / 2.4);
      const rb = builder();
      rb.pushQuad(-0.3, 0, -0.14, 0.3, 0, -0.14, 0.3, 0.1, 0.14, -0.3, 0.1, 0.14, 1, 1, 1);
      const roll = new T.Mesh(rb.build(T), rollMat);
      roll.position.set(o.x + Math.cos(a) * 1.7, y + 0.02, o.z + Math.sin(a) * 1.7);
      roll.rotation.y = -a;
      g.add(roll);
    }

    g.userData.flames = flames;
    g.userData.glow = glow;
    g.userData.banner = banner;
    state.camps.set(army.id, g);
    (wr.group).add(g);
  }

  /* ======================================================================
   * 6b. THE DESERTION WATCH (v6.1, kept whole)
   * ==================================================================== */
  const dsafe = (fn) => { try { return fn(); } catch (err) { return undefined; } };

  const watchEl = () => {
    let el = window.__tcRail && window.__tcRail.claim('desert');
    if (el) {
      el.className = 'slot';
      el.style.backgroundColor = '#231316f2';
      el.style.borderColor = '#a24b4b90';
      el.style.color = '#f0dcd8';
      el.style.fontSize = '11px';
    }
    return el;
  };

  function desertionWatch() {
    dsafe(function () {
      const m = state.military;
      const R = window.__tcRail;
      /* [v7.0.1] the disposed window: during a world rebuild the live sim
       * has no military yet — the watch stands down instead of reading a
       * dead world's kingdom array.
       * [v7.0.2] THE ONE MAP: and off-world (lobby, title) there is no
       * alarm to raise at all — the coffers card is a world's own */
      const ui = window.__tcUI;
      if (ui && ui.zone() !== 'world') { if (R) R.hide('desert'); return; }
      const gp = state.gp;
      if (!gp || !gp.sim || !gp.sim.military || !gp.sim.military.kingdom) { if (R) R.hide('desert'); return; }
      if (!m || !m.kingdom) { if (R) R.hide('desert'); return; }
      const wk = m.kingdom && m.kingdom[0];
      const sk = state.sim && state.sim.kingdoms && state.sim.kingdoms[0];
      if (!wk || !sk || !wk.soldiers.length) { if (R) R.hide('desert'); return; }
      const men = wk.soldiers.length;
      const goldPerMin = men * 0.018 * 60;
      const foodPerMin = men * 2.2 * 0.022 * 60;
      const unpaid = (wk.unpaidTimer ?? 0) > 0.0001;
      const hungry = !!wk.hungry;
      if (!unpaid && !hungry) { if (R) R.hide('desert'); return; }
      const el = watchEl();
      if (!el || !R) return;
      const parts = [];
      if (unpaid) {
        const grace = 60;
        const unpaidFor = Math.max(0, Math.floor(wk.unpaidTimer));
        const desertIn = Math.max(0, Math.ceil(12 - ((wk.desertTimer ?? 0) % 12)));
        parts.push(
          '<b style="color:#ff9d94;letter-spacing:.12em">THE COFFERS STAND EMPTY</b>' +
          '<div style="margin-top:2px">' + men + ' men have gone <b>' + unpaidFor + 's</b> without pay' +
          (unpaidFor >= grace
            ? ' — <b style="color:#ff9d94">one leaves every 12s</b>, next in ~' + desertIn + 's.'
            : ' — desertions begin after ' + grace + 's.') + '</div>' +
          '<div style="margin-top:2px;color:#f4c9a0">They need <b>' + goldPerMin.toFixed(1) + ' gold/min</b>' +
          ' — the treasury holds <b>' + (sk.resources.gold ?? 0).toFixed(0) + '</b>.</div>' +
          '<div style="margin-top:2px;color:#c9a9a2;font-size:10px">Why they leave: <b>no gold for wages.</b> Trade at the Market, or release men from the War panel.</div>'
        );
      } else if (hungry) {
        parts.push(
          '<b style="color:#f4c9a0;letter-spacing:.12em">THE GRANARY IS BARE</b>' +
          '<div style="margin-top:2px">' + men + ' men fight hungry — their swings land at <b>65%</b> strength.</div>' +
          '<div style="margin-top:2px;color:#f4c9a0">They eat ~<b>' + foodPerMin.toFixed(0) + ' food/min</b>' +
          ' — the stores hold <b>' + ((sk.resources.food ?? 0) + (sk.resources.bread ?? 0) * 2.5).toFixed(0) + '</b>.</div>' +
          '<div style="margin-top:2px;color:#c9a9a2;font-size:10px">Why they weaken: <b>no food or bread.</b> Men do not leave over hunger — but they lose duels. Build farms; a Granary stores the autumn.</div>'
        );
      }
      el.innerHTML = parts.join('');
      R.show('desert', true);
    });
  }

  /* the desert() wrap: name the cause and the cure (v6.1, kept) */
  function patchDesert(m) {
    if (!m || m.__tcDesertWatch) return;
    m.__tcDesertWatch = true;
    const orig = m.desert && m.desert.bind(m);
    if (!orig) return;
    m.desert = function (k) {
      const r = orig(k);
      try {
        if (k === 0) {
          const sk = this.sim.kingdoms[0];
          const men = this.kingdom[0].soldiers.length;
          this.sim.addEvent(0, 'war',
            'The host thins to ' + men + ' — the coffers could not pay the wage. ' +
            'Men leave over GOLD, never food: the army costs ' + (Math.max(0, men) * 0.018 * 60).toFixed(1) +
            ' gold/min; the treasury held ' + (sk.resources.gold ?? 0).toFixed(0) +
            '. Trade at the Market or disband a host to stop the bleeding.');
        }
      } catch (err) { /* the watch must never stall a tick */ }
      return r;
    };
  }

  /* ======================================================================
   * 7. THE COMMAND PANEL — companies and the legion tree
   * ==================================================================== */
  const PANEL_CSS = [
    '#tc-armies { position: fixed; left: 50%; bottom: 132px; transform: translateX(-50%); z-index: 42; pointer-events: none; display: none;',
    '  font-family: Alegreya, "TC Naskh", Georgia, "Times New Roman", serif; }',
    '#tc-armies .panel { pointer-events: auto; border-radius: 9px; border: 1px solid #92b2d442;',
    '  background-color: #151f2ffa; background-image: linear-gradient(180deg, #ffffff0e 0%, #fff0 34%);',
    '  backdrop-filter: blur(12px); color: #dde8f4; padding: 8px 10px 9px;',
    '  box-shadow: inset 0 1px 0 #ffffff1a, inset 0 0 0 1px #92b2d412, 0 10px 28px rgba(3,8,18,.5);',
    '  min-width: 340px; max-width: min(620px, 94vw); }',
    '#tc-armies .head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 6px; }',
    '#tc-armies .head b { font-family: Cinzel, Alegreya, Georgia, serif; font-size: 10.5px;',
    '  letter-spacing: .18em; color: #f3f7fd; text-transform: uppercase; }',
    '#tc-armies .head .x { background: none; border: 1px solid #92b2d442; color: #9fb1c6; border-radius: 5px;',
    '  width: 18px; height: 18px; line-height: 16px; text-align: center; cursor: pointer; font-size: 11px; padding: 0; }',
    '#tc-armies .head .x:hover { color: #f0a0a0; border-color: #c45c5c94; }',
    '#tc-armies .rows { display: flex; flex-direction: column; gap: 3px; margin-bottom: 6px; max-height: 128px; overflow-y: auto; }',
    '#tc-armies .upkeep { border-radius: 6px; padding: 5px 8px; margin-bottom: 6px; font-size: 9.5px; line-height: 1.5; }',
    '#tc-armies .upkeep.red { border: 1px solid #a24b4b90; background-color: #2a1518d9; color: #f0d4ce; }',
    '#tc-armies .upkeep.amber { border: 1px solid #a2824b90; background-color: #2a2415d9; color: #f0e4ce; }',
    '#tc-armies .upkeep b { font-weight: 700; }',
    '#tc-armies .lrow { margin: 0 0 4px 0; padding: 3px 6px; border-radius: 6px; border: 1px solid #e8c56a54; background-color: #2a23137a; }',
    '#tc-armies .lrow .nm { color: #e8c56a; font-weight: 700; font-size: 10.5px; letter-spacing: .06em; }',
    '#tc-armies .lrow .sub { color: #9fb1c6; font-size: 9px; }',
    '#tc-armies .row { display: flex; align-items: center; gap: 7px; font-size: 10.5px; padding: 2px 6px;',
    '  border-radius: 5px; background-color: #24334a7a; border: 1px solid #92b2d429; }',
    '#tc-armies .row.legion { margin-left: 12px; }',
    '#tc-armies .row .dot { width: 8px; height: 8px; border-radius: 2px; background: #ff6568; flex: none; box-shadow: 0 0 5px rgba(255,101,104,.5); }',
    '#tc-armies .row .dot.cmd { background: #e8c56a; box-shadow: 0 0 5px rgba(232,197,106,.5); }',
    '#tc-armies .row .nm { color: #dde8f4; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 150px; }',
    '#tc-armies .row .gen { color: #9fb1c6; font-size: 9px; white-space: nowrap; }',
    '#tc-armies .row .men { font-variant-numeric: tabular-nums lining-nums; font-size: 9px; color: #9fb1c6; }',
    '#tc-armies .row .frm { font-size: 8.5px; letter-spacing: .05em; text-transform: uppercase; color: #bcd3ea;',
    '  border: 1px solid #86a8ce4d; border-radius: 4px; padding: 1px 4px; white-space: nowrap; }',
    '#tc-armies .row .mrl { font-variant-numeric: tabular-nums lining-nums; font-size: 9px; font-weight: 700; min-width: 34px; text-align: right; }',
    '#tc-armies .row .hpbar { flex: 1; min-width: 40px; max-width: 90px; height: 4px; border-radius: 999px; background: #1a2536; overflow: hidden; }',
    '#tc-armies .row .hpbar i { display: block; height: 100%; border-radius: 999px; background: linear-gradient(90deg,#3aa27c,#5ee9b5); }',
    '#tc-armies .row .ord { font-size: 8.5px; letter-spacing: .06em; text-transform: uppercase; color: #bcd3ea;',
    '  border: 1px solid #86a8ce4d; border-radius: 4px; padding: 1px 5px; white-space: nowrap; }',
    '#tc-armies .row .ord.none { color: #7e93ac; border-color: #92b2d433; }',
    '#tc-armies .row .st { font-size: 8.5px; letter-spacing: .06em; text-transform: uppercase; border-radius: 4px; padding: 1px 5px; white-space: nowrap; }',
    '#tc-armies .row .st.def { color: #5ee9b5; border: 1px solid #48b28c8c; }',
    '#tc-armies .row .st.aggr { color: #f0a0a0; border: 1px solid #ce64648c; }',
    '#tc-armies .cmds { display: grid; grid-template-columns: repeat(5, 1fr); gap: 4px; }',
    '#tc-armies button.cmd { font: inherit; font-size: 9.5px; font-weight: 700; letter-spacing: .05em; text-transform: uppercase;',
    '  border-radius: 6px; border: 1px solid #86a8ce4d; color: #f3f7fd; padding: 5px 4px; cursor: pointer;',
    '  background: #223a5a8c; box-shadow: inset 0 1px 0 #ffffff14;',
    '  transition: background .12s ease, border-color .12s ease, transform .12s ease; }',
    '#tc-armies button.cmd:hover { background: #3e74b0a8; border-color: #84c4ff6b; transform: translateY(-1px); }',
    '#tc-armies button.cmd:disabled { opacity: .38; cursor: not-allowed; transform: none; }',
    '#tc-armies button.cmd.war { border-color: #c45c5c94; background: #3a1c1ccc; color: #f6e9e9; }',
    '#tc-armies button.cmd.gold { border-color: #84c4ff6b; background-color: #34669e94; color: #d6ecff;',
    '  background-image: linear-gradient(180deg, #aad6ff29 0%, #fff0 42%);',
    '  box-shadow: inset 0 1px 0 #d6ecff47; }',
    '#tc-armies button.cmd.ghost { background: transparent; border-color: #92b2d447; color: #c2d0df; }',
    '#tc-armies button.cmd.link { border-color: #e8c56a94; background: #3a2f13cc; color: #f6e9c9; }',
    '#tc-armies .hint { margin-top: 5px; font-size: 9px; color: #9fb1c6; text-align: center; line-height: 1.45; }',
    '#tc-armies .hint b { color: #bcd3ea; font-weight: 600; }',
    '#tc-armies .k { font-variant-numeric: tabular-nums lining-nums; font-size: 8px; opacity: .6; margin-left: 3px; }',
  ].join('\n');

  const CMD_BUTTONS = [
    { id: 'move', label: 'March', key: 'M', cls: 'gold', title: 'March — the general leads the company to the ground you click; they arrive in formation and keep watch' },
    { id: 'attack', label: 'Attack', key: 'A', cls: 'war', title: 'Attack — click an enemy soldier; the whole company falls upon that foe' },
    { id: 'attackmove', label: 'Advance', key: 'K', cls: 'war', title: 'Attack-Move — advance to the ground you click, engaging every foe met on the way' },
    { id: 'hold', label: 'Hold', key: 'H', cls: '', title: 'Hold Position — plant the post; they stand their ground and never chase' },
    { id: 'guard', label: 'Guard', key: 'G', cls: '', title: 'Guard — shield the ground you click (snaps to a building if one is near); they chase within their watch and return' },
    { id: 'patrol', label: 'Patrol', key: 'P', cls: '', title: 'Patrol — click waypoints in order, then Esc / right-click to begin the rounds' },
    { id: 'scout', label: 'Scout', key: 'L', cls: '', title: 'Scout — sweep the realm looking for the enemy; alerts you at sightings' },
    { id: 'camp', label: 'Camp', key: 'C', cls: 'gold', title: 'Camp — march to open ground and raise fires and tents; they rest until ordered' },
    { id: 'link', label: 'Link', key: 'T', cls: 'link', title: 'Link — dock the selected companies into a LEGION: one banner, one march, one wheel' },
    { id: 'unlink', label: 'Unlink', key: 'U', cls: 'ghost', title: 'Unlink — the legion parts; each company takes its own road again' },
    { id: 'stop', label: 'Stop', key: 'X', cls: 'ghost', title: 'Stop — cancel all orders; the company halts where it stands' },
    { id: 'stance', label: 'Stance', key: 'D', cls: 'ghost', title: 'Stance — Defensive holds posts and keeps distance; Aggressive pursues the foe hotly' },
  ];

  function ensurePanel() {
    if (state.panelEl && document.getElementById('tc-armies')) return;
    let root = document.getElementById('tc-armies');
    if (!root) {
      root = document.createElement('div');
      root.id = 'tc-armies';
      if (!document.getElementById('tc-armies-style')) {
        const style = document.createElement('style');
        style.id = 'tc-armies-style';
        style.textContent = PANEL_CSS;
        document.head.appendChild(style);
      }
      document.body.appendChild(root);
      root.addEventListener('click', e => {
        const btn = e.target.closest('button.cmd');
        if (!btn) return;
        const id = btn.dataset.cmd;
        if (id === 'stop') { issueStop(); return; }
        if (id === 'stance') { cycleStance(); return; }
        if (id === 'link') { formLegion(state.military, [...state.selection], {}); return; }
        if (id === 'unlink') {
          const m = state.military;
          const seen = new Set();
          for (const id2 of [...state.selection]) {
            const c = companies.get(id2);
            if (c && c.legionId != null && !seen.has(c.legionId)) {
              seen.add(c.legionId);
              const L = legions.get(c.legionId);
              if (L) unlinkLegion(m, L, {});
            }
          }
          return;
        }
        arm(id);
      });
      root.addEventListener('click', e => {
        if (e.target.classList && e.target.classList.contains('x')) {
          state.selection = [];
          state.armed = null;
          try { state.gp.select(null); } catch (err) {}
          refreshPanel();
        }
      });
    }
    state.panelEl = root;
  }

  function panelSignature() {
    const m = state.military;
    if (!m) return 'none';
    const parts = [];
    for (const a of armies()) {
      const hp = a.soldiers.reduce((e, id) => e + Math.max(0, m.soldiers.get(id)?.hp ?? 0), 0);
      const mx = a.soldiers.reduce((e, id) => e + (m.soldiers.get(id)?.maxHp ?? 0), 0);
      const o = orderOf(a);
      const hh = companies.get(a.id);
      const L = hh && hh.legionId != null ? legions.get(hh.legionId) : null;
      parts.push(`${a.id}:${a.soldiers.length}:${Math.round(hp * 20 / Math.max(1, mx))}:${o ? o.type + (o.phase ?? '') + (o.idx ?? '') : 'q'}:${stanceOf(a)}:${a.boatId ? 1 : 0}:${hh ? hh.shape + ':' + Math.round(hh.morale / 8) + (hh.broken ? 'B' : hh.wavering ? 'W' : '') : ''}:${L ? L.id + (L.anim === 'locked' ? 'L' : '') : ''}`);
    }
    parts.push(state.armed ? state.armed.order + ':' + (state.armed.waypoints ? state.armed.waypoints.length : 0) : '-');
    const wk = m.kingdom && m.kingdom[0];
    parts.push(wk ? 'u' + Math.floor((wk.unpaidTimer ?? 0) / 5) + 'h' + (wk.hungry ? 1 : 0) : '-');
    return parts.join('|');
  }

  function refreshPanel() {
    ensurePanel();
    const root = state.panelEl;
    if (!root) return;
    const m = state.military;
    const list = armies();
    /* [v7.0.2] THE ONE MAP: the command panel is a world's own furniture;
     * it stands only while a world is on screen — never in the lobby,
     * never on the title, never over another world */
    const ui = window.__tcUI;
    if (!m || !list.length || (ui && ui.zone() !== 'world')) { root.style.display = 'none'; return; }
    root.style.display = 'block';
    try {
      const bar = document.querySelector('[aria-label="Build menu"]');
      if (bar) {
        const top = bar.getBoundingClientRect().top;
        if (isFinite(top) && top > 200) root.style.bottom = Math.round(window.innerHeight - top + 10) + 'px';
        else root.style.bottom = '178px';
      }
    } catch (err) { root.style.bottom = '178px'; }
    const sig = panelSignature();
    if (root.__tcSig === sig) return;
    root.__tcSig = sig;

    const allAboard = list.every(a => a.boatId);
    const decided = !!m.outcome;
    const totalMen = list.reduce((e, a) => e + a.soldiers.length, 0);

    /* the legion tree: Commander at top, companies below with men,
     * morale and formation; loose companies list plainly */
    const legionsShown = new Set();
    let rows = '';
    for (const a of list) {
      const c = companies.get(a.id);
      const L = c && c.legionId != null ? legions.get(c.legionId) : null;
      if (L && !legionsShown.has(L.id)) {
        legionsShown.add(L.id);
        const cmd = m.armies.get(L.commander);
        rows += `<div class="lrow"><span class="nm">⚑ ${L.name}</span> ` +
          `<span class="sub">${cmd ? esc(cmd.name) + ' commands' : ''} · ${L.members.length} companies · ${L.members.reduce((e, id) => e + (m.armies.get(id)?.soldiers.length ?? 0), 0)} men</span></div>`;
        for (const id of L.members) {
          const a2 = m.armies.get(id);
          if (!a2) continue;
          rows += companyRow(a2, m, true, id === L.commander);
        }
        continue;
      }
      if (L) continue;                      // already inside its tree
      rows += companyRow(a, m, false, false);
    }

    const btns = CMD_BUTTONS.map(b => {
      const dis = decided || allAboard || (state.armed && state.armed.order !== b.id && b.id !== 'stop' && b.id !== 'link' && b.id !== 'unlink') ? ' disabled' : '';
      const act = state.armed && state.armed.order === b.id ? ' gold' : b.cls;
      return `<button class="cmd${act}" data-cmd="${b.id}" title="${esc(b.title)}"${dis}>${b.label}<span class="k">${b.key}</span></button>`;
    }).join('');

    let hint;
    if (decided) hint = 'The war is decided — the chronicle is written.';
    else if (allAboard) hint = 'The company is aboard a ship — land them before ordering them.';
    else if (state.armed) {
      hint = state.armed.order === 'patrol'
        ? `<b>PATROL</b> — ${state.armed.waypoints.length} waypoint${state.armed.waypoints.length === 1 ? '' : 's'} set · click to add · <b>Esc</b> or right-click to begin`
        : `<b>${esc(ORDER_INFO[state.armed.order]?.verb ?? state.armed.order).toUpperCase()}</b> — click the ${state.armed.order === 'attack' ? 'enemy soldier' : 'open ground'} · <b>Alt</b> orders just this company · right-click or <b>Esc</b> to cancel`;
    } else {
      hint = `<b>Ctrl+drag</b> box-selects · click a soldier to command his company · <b>double-click</b> takes the legion · <b>right-click</b> marches or attacks · <b>Alt</b>+order = one company only · <b>T</b> link · <b>U</b> unlink · <b>Ctrl+1-9</b> groups · <b>1</b> block · <b>2-4/F</b> formations`;
    }

    let upkeep = '';
    try {
      const wk = m.kingdom && m.kingdom[0];
      const sk = state.sim && state.sim.kingdoms && state.sim.kingdoms[0];
      if (wk && sk && wk.soldiers.length) {
        const goldMin = wk.soldiers.length * 0.018 * 60;
        const foodMin = wk.soldiers.length * 2.2 * 0.022 * 60;
        const unpaid = (wk.unpaidTimer ?? 0) > 0.0001;
        const hungry = !!wk.hungry;
        if (unpaid) {
          const unpaidFor = Math.floor(wk.unpaidTimer ?? 0);
          upkeep = `<div class="upkeep red"><b>The coffers stand empty — pay overdue ${unpaidFor}s.</b> ` +
            (unpaidFor >= 60 ? `Men are deserting (one every 12s). ` : `Desertions start at 60s. `) +
            `Need <b>${goldMin.toFixed(1)} gold/min</b>; treasury holds ${(sk.resources.gold ?? 0).toFixed(0)}.</div>`;
        } else if (hungry) {
          upkeep = `<div class="upkeep amber"><b>The host goes hungry.</b> No food or bread in the stores — ` +
            `men stay but swing at 65% strength. They eat <b>${foodMin.toFixed(0)} food/min</b>. ` +
            `Men never desert over food — only over gold.</div>`;
        }
      }
    } catch (err) { /* the ledger never breaks the panel */ }

    root.innerHTML = `<div class="panel">
      <div class="head">
        <b>The Companies — ${list.length} · ${totalMen} men</b>
        <button class="x" title="Dismiss command panel" aria-label="Dismiss">✕</button>
      </div>
      ${upkeep}
      <div class="rows">${rows}</div>
      <div class="cmds">${btns}</div>
      <div class="hint">${hint}</div>
    </div>`;
  }

  function companyRow(a, m, inLegion, isCmd) {
    const men = soldiersOf(a);
    const leader = leaderOf(a);
    const hp = men.reduce((e, s) => e + Math.max(0, s.hp), 0);
    const mx = men.reduce((e, s) => e + s.maxHp, 0);
    const o = orderOf(a);
    const ordCls = o ? '' : ' none';
    const st = stanceOf(a);
    const h = companies.get(a.id);
    const mrl = h ? Math.round(h.morale) : 100;
    const mrlCol = mrl > 70 ? '#5ee9b5' : mrl > CFG.moraleWaver ? '#e8c56a' : '#ff8f8a';
    const mrlTxt = h ? (h.broken ? 'ROUTED' : h.wavering ? 'WAVER' : mrl) : mrl;
    return `<div class="row${inLegion ? ' legion' : ''}">
      <span class="dot${isCmd ? ' cmd' : ''}"></span>
      <span class="nm">${esc(a.name)}</span>
      <span class="gen">${leader ? 'Gen. ' + esc(leader.name) : '—'}</span>
      <span class="men">${men.length}</span>
      <span class="frm" title="Formation — 1 = block, 2-4 or F to cycle">${FORMATION_LABEL[formationOf(a)]}</span>
      <span class="hpbar"><i style="width:${Math.round(100 * hp / Math.max(1, mx))}%"></i></span>
      <span class="mrl" title="Morale — casualties, the general's fall and being outnumbered drain it" style="color:${mrlCol}">${mrlTxt}</span>
      <span class="ord${ordCls}">${esc(orderLabel(a))}</span>
      <span class="st ${st === 'aggressive' ? 'aggr' : 'def'}">${STANCE_LABEL[st]}</span>
    </div>`;
  }

  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* ======================================================================
   * 8. DEBUG / TEST API — window.__tcArmies
   * ==================================================================== */
  window.__tcArmies = {
    get version() { return VERSION; },
    get booted() { return state.booted; },
    get selection() { return [...state.selection]; },
    get armed() { return state.armed ? state.armed.order : null; },
    get camps() { return [...state.camps.keys()]; },
    get tickMs() { return Math.round((state.brainMs || state.tickMs || 0) * 100) / 100; },
    CFG, ORDER_INFO, FORMATIONS,

    armies(kingdomId = 0) {
      const m = state.military;
      if (!m) return [];
      return [...m.armies.values()].filter(a => a.kingdomId === kingdomId).map(a => ({
        id: a.id, name: a.name, soldiers: a.soldiers.length,
        leader: leaderOf(a)?.name ?? null,
        boatId: a.boatId ?? null,
        order: orderOf(a) ? { ...orderOf(a) } : null,
        stance: stanceOf(a),
        label: orderLabel(a),
        centroid: centroidOf(a),
      }));
    },

    select(...armyIds) {
      state.selection = armyIds.filter(Boolean);
      const army = state.military && state.military.armies.get(state.selection[0]);
      const leader = army && leaderOf(army);
      if (leader) {
        state.selectGuard = true;
        try { state.gp.select({ kind: 'soldier', id: leader.id }); } finally { state.selectGuard = false; }
      }
      refreshPanel();
      return [...state.selection];
    },

    order(type, data = {}) { return issueOrder(type, data); },
    move(x, z) { return issueOrder('move', { x, z }); },
    attackMove(x, z) { return issueOrder('attackmove', { x, z }); },
    hold(x, z) { return issueOrder('hold', { x, z }); },
    guard(x, z, radius) { return issueOrder('guard', { x, z, radius: radius ?? 14 }); },
    patrol(waypoints) { return issueOrder('patrol', { waypoints }); },
    scout(x, z) { return issueOrder('scout', { x, z }); },
    camp(x, z) { return issueOrder('camp', { x, z }); },
    attackSoldier(id) {
      const m = state.military;
      const foe = m && m.soldiers.get(id);
      if (!foe) return { ok: false, reason: 'no such soldier' };
      return issueOrder('attack', { targetId: foe.id, targetArmyId: foe.armyId, x: foe.x, z: foe.z });
    },
    stop() { return issueStop(); },
    stance(s) {
      const list = armies();
      for (const a of list) a.__tcStance = s === 'aggressive' ? 'aggressive' : 'defensive';
      refreshPanel();
      return true;
    },

    /* ---- v7 THE COMPANY test surface ---- */
    formation: (f) => setFormation(f),
    cycleFormation: () => cycleFormation(),
    link: (...ids) => formLegion(state.military, ids.length ? ids : [...state.selection], {}),
    unlink: (...ids) => {
      const m = state.military;
      const list = ids.length ? ids : [...state.selection];
      let n = 0;
      const seen = new Set();
      for (const id of list) {
        const c = companies.get(id);
        if (c && c.legionId != null && !seen.has(c.legionId)) {
          seen.add(c.legionId);
          const L = legions.get(c.legionId);
          if (L) { unlinkLegion(m, L, {}); n++; }
        }
      }
      return { ok: n > 0, unlinked: n };
    },
    companies() {
      const m = state.military;
      if (!m) return [];
      return playerCompanies(m).map(a => {
        const c = companies.get(a.id);
        const L = c && c.legionId != null ? legions.get(c.legionId) : null;
        return {
          id: a.id, name: a.name, no: c ? c.no : 0, men: a.soldiers.length,
          shape: c ? c.shape : null, narrow: c ? Math.round(c.narrow * 10) / 10 : 0,
          heading: c ? Math.round(c.heading * 100) / 100 : null,
          marching: c ? !!c.marching : false,
          slots: c ? c.slots.filter(Boolean).length : 0,
          swapCount: c ? c.swapCount : 0,
          legion: L ? { id: L.id, commander: L.commander, members: [...L.members], anim: L.anim } : null,
          cell: c && c.cell ? { ...c.cell } : null,
          morale: c ? Math.round(c.morale) : null,
          engaged: c ? c.engaged : false,
          broken: c ? c.broken : false,
        };
      });
    },
    legions() {
      return [...legions.values()].map(L => ({
        id: L.id, commander: L.commander, members: [...L.members],
        anim: L.anim, peeling: [...L.peeling],
      }));
    },
    /* slot diagnostics: every man, his cell, his drift */
    slotReport(armyId) {
      const m = state.military;
      const a = m && m.armies.get(armyId ?? state.selection[0]);
      const c = a && companies.get(a.id);
      if (!a || !c) return null;
      const slots = liveSlots(c);
      const out = [];
      let sum = 0, max = 0;
      for (let i = 0; i < c.slots.length; i++) {
        const id = c.slots[i];
        if (!id) { out.push({ cell: i, empty: true }); continue; }
        const s = m.soldiers.get(id);
        if (!s) continue;
        const sw = slotWorld(c, i, slots, null);
        const d = dist2d(s.x, s.z, sw.x, sw.z);
        sum += d; max = Math.max(max, d);
        out.push({ cell: i, id, type: s.type, leader: i === 0, drift: Math.round(d * 100) / 100, state: s.state });
      }
      return { company: a.id, men: c.slots.filter(Boolean).length, swapCount: c.swapCount,
        meanDrift: Math.round(sum / Math.max(1, c.slots.filter(Boolean).length) * 100) / 100,
        maxDrift: Math.round(max * 100) / 100, narrow: Math.round(c.narrow * 10) / 10, men: out };
    },
    serializeOrders() {
      const m = state.military;
      const war = m.serialize();
      return (war.armies || []).filter(a => a.tc && (a.tc.order || a.tc.slots || a.tc.legion)).map(a => ({ id: a.id, tc: a.tc }));
    },
    /* cohesion diagnostics: overlaps + slot drift across the crown */
    cohesion(armyId) {
      const m = state.military;
      const a = m && m.armies.get(armyId ?? state.selection[0]);
      const c = a && companies.get(a.id);
      if (!a || !c) return null;
      const rep = this.slotReport(a.id);
      const men = soldiersOf(a);
      let overlaps = 0;
      for (let i = 0; i < men.length; i++) for (let j = i + 1; j < men.length; j++) {
        if (dist2d(men[i].x, men[i].z, men[j].x, men[j].z) < CFG.bodyR * 2 * 0.95) overlaps++;
      }
      return { men: men.length, shape: c.shape, meanSlotDist: rep.meanDrift, maxDrift: rep.maxDrift, overlaps };
    },
    overlapAll() {
      const m = state.military;
      if (!m) return null;
      const all = [];
      for (const a of m.armies.values()) {
        if (a.kingdomId !== 0) continue;
        for (const id of a.soldiers) {
          const s = m.soldiers.get(id);
          if (s && s.hp > 0 && s.state !== 'aboard') all.push(s);
        }
      }
      let overlaps = 0;
      for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
        if (dist2d(all[i].x, all[i].z, all[j].x, all[j].z) < CFG.bodyR * 2 * 0.95) overlaps++;
      }
      return { soldiers: all.length, overlaps };
    },
    /* the acceptance meters: heading jitter (rad/tick while marching
     * straight) and max move ratio (step / (speed*dt)) */
    meters() {
      const m = state.military;
      if (!m) return null;
      const out = { companies: 0, jitterMax: 0, moveRatioMax: 0, tickMs: Math.round((state.brainMs || 0) * 100) / 100 };
      for (const a of playerCompanies(m)) {
        const c = companies.get(a.id);
        if (!c) continue;
        out.companies++;
        if (c.__lastHeading != null && c.marching) {
          const j = Math.abs(headingDelta(c.__lastHeading, c.heading));
          out.jitterMax = Math.max(out.jitterMax, j);
        }
        c.__lastHeading = c.heading;
        for (const id of a.soldiers) {
          const s = m.soldiers.get(id);
          if (!s || s.state === 'aboard') continue;
          const px = s.px ?? s.x, pz = s.pz ?? s.z;
          const step = dist2d(px, pz, s.x, s.z);
          const spd = (m.speedOf(s) || 3.2) * (__dt || 0.1) * CFG.catchUp;
          if (step > 1e-6 && spd > 1e-6) out.moveRatioMax = Math.max(out.moveRatioMax, step / spd);
        }
      }
      return out;
    },
    /* internal company state, for the playtest probes */
    _legions() {
      const out = [];
      for (const L of legions.values()) out.push({ id: L.id, commander: L.commander, members: [...L.members], anim: L.anim });
      return out;
    },
    _dbg(armyId) {
      const m = state.military;
      const a = m && m.armies.get(armyId ?? state.selection[0]);
      const c = a && companies.get(a.id);
      if (!c) return null;
      return { ax: Math.round(c.anchor.x * 10) / 10, az: Math.round(c.anchor.z * 10) / 10,
        heading: Math.round(c.heading * 100) / 100, path: c.path ? c.path.length : 0,
        pathIdx: c.pathIdx, queue: c.spawnQueue.length, wheeling: c.wheeling };
    },
    setMorale(armyId, v) {
      const m = state.military;
      const a = m && m.armies.get(armyId ?? state.selection[0]);
      if (!a) return false;
      companies.get(a.id).morale = Math.max(0, Math.min(100, v));
      return true;
    },
  };

  console.info('[tc_armies] THE COMPANY v' + VERSION + ' loaded — click a soldier to command the company');
})();
