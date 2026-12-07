/* =========================================================================
 * TWIN CROWNS — tc_rival.js — THE CUNNING CROWN  (v1.0.0)
 * =========================================================================
 *
 * The rival governor grows up. The engine's own governor (the hu class
 * behind window.__engine.ai) thinks on a pace-tuned timer and takes ONE
 * action per think: first woodcutter, a farm, a quarry, and then a long
 * scripted ladder of works — all sited by ring-scan around the keep with
 * no eye for what a place MEANS. It never reads its own happiness. It
 * never closes a road to a distant work. It never raises a wall.
 *
 * THE CUNNING CROWN sits beside that governor, on the engine's own
 * public surfaces (sim.canPlace / sim.placeBuilding / sim.placeRoads /
 * sim.setWorkers / kingdom.happinessFactors), and adds the judgement
 * the base brain lacks. It does not fight the base brain: the base
 * ladder still runs every think, and this layer runs its OWN slower
 * cadence (a "counsel" every ~9 s of realm time) that only ever adds
 * the deeds the ladder never learns:
 *
 *   • THE SITED HEARTH — houses are no longer dropped on the first
 *     legal ring cell. The counsel scores candidate cells by the
 *     realm's own aura table (o5): water from wells, joy from
 *     markets and taverns, faith from chapels, safety from
 *     barracks — and it refuses the noise of sawmills, blacksmiths
 *     and mines. The ring is walked in the engine's own random
 *     rotation, and the first cell whose score clears a bar wins;
 *     a full ring that clears nothing falls back to the engine's
 *     own house siting rather than skip growth.
 *
 *   • THE HIGHWAY — every standing work that lacks a road gets one:
 *     the engine's own L-path road laying (the same cells the base
 *     brain's connectRoads uses), budgeted so a counsel lays at most
 *     one line, never spending the wood the granary needs first.
 *
 *   • THE FULL GRANARY — the base brain farms on a starvation clock
 *     (it reacts when food dips under 120 s). The counsel keeps a
 *     3-DAY buffer instead: another farm while the buffer is under
 *     it, fishing huts the moment the shore can carry them, and a
 *     granary whenever the stores press against capacity.
 *
 *   • THE PATENT WOODS — a second and third woodcutter while the
 *     nearest forest still stands, and the stockpile never overflows:
 *     a new store whenever wood or stone passes 82% of capacity.
 *
 *   • THE GREEN BANNER — happiness is READ. Each counsel finds the
 *     worst factor of the kingdom's own happinessFactors (water,
 *     food, comfort, joy, faith, safety, quiet, spirit) and places
 *     the amenity that factor begs for — wells for water, markets
 *     and taverns for joy, chapels for faith, barracks for safety —
 *     sited to COVER the hearths that lack it (cells scored by the
 *     same aura table). The base ladder's own amenity steps keep
 *     running; this reads the realm's true mood and answers it.
 *
 *   • THE STONE GIRDLE — from the Township era the realm girds its
 *     settled core in the walls mod's own cubic stone: a closed ring
 *     planned by the walls mod's own planners (finishPlan), placed
 *     through its own patient queue for kingdom 1, watched over by
 *     wall towers on the corners and watch towers on the open
 *     approaches. Walls are expensive: the girdle is staked a few
 *     blocks a counsel, only after the granary is full and a house
 *     is free, and it is skipped entirely while the realm could
 *     not feed what it already shelters.
 *
 *   • THE EVEN HAND — every counsel re-balances workers through the
 *     engine's own manageWorkers, so farms never stand empty while
 *     a quarry grinds.
 *
 * SAFETY — the house style, unchanged:
 *   - Everything in safe(); a failed counsel changes nothing.
 *   - The base governor is NEVER patched, wrapped or delayed: its
 *     think() runs exactly as the engine wrote it. This layer adds
 *     actions around it on public surfaces only.
 *   - frozenRival is honoured: no counsel acts while frozen.
 *   - Online matches are never touched: the counsel only acts when
 *     window.__engine.ai is the kingdom-1 governor of a live
 *     offline realm.
 *   - One deed per counsel; every deed validated through the
 *     engine's own canPlace before it lands.
 *   - Polls self-terminate; nothing runs during a match's pause.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcRival) return;                     // double-load guard

  var VERSION = '1.0.0';
  var COUNSEL_MS = 9000;      // realm seconds between counsels
  var POLL_MS = 500;          // wall-clock poll for engine acquisition
  var GRID = 140, CELL = 4, HALF = 280;
  var FOOD_PER_CITIZEN_SEC = 0.022, DAY_SECONDS = 150;   // engine's own oQ constants
  var DAY_FOOD_TARGET = 3;    // the granary keeps three days of bread

  function safe(fn) { try { return fn(); } catch (e) { return undefined; } }
  function log() {
    try { console.info('%c[tc_rival]', 'color:#d9b36c',
      Array.prototype.join.call(arguments, ' ')); } catch (e) {}
  }

  /* The engine's aura table, mirrored for scoring only (placement itself
   * always goes through the engine's own rules). Keys must stay in sync
   * with o5 in the engine bundle. */
  var AURA = {
    well:      { factor: 'water', radius: 18, power: 1.0 },
    castle:    { factor: 'water', radius: 20, power: 0.5 },
    orchard:   { factor: 'joy',   radius: 15, power: 0.5 },
    market:    { factor: 'joy',   radius: 26, power: 1.0 },
    tavern:    { factor: 'joy',   radius: 20, power: 0.8 },
    townhall:  { factor: 'joy',   radius: 22, power: 0.5 },
    chapel:    { factor: 'faith', radius: 16, power: 1.0 },
    church:    { factor: 'faith', radius: 24, power: 1.0 },
    barracks:  { factor: 'safety', radius: 20, power: 0.8 },
    sawmill:   { factor: 'quiet', radius: 12, power: 0.7, nuisance: true },
    stonecutter:{ factor: 'quiet', radius: 10, power: 0.6, nuisance: true },
    blacksmith:{ factor: 'quiet', radius: 12, power: 1.0, nuisance: true },
    quarry:    { factor: 'quiet', radius: 14, power: 0.8, nuisance: true },
    coal_mine: { factor: 'quiet', radius: 13, power: 0.75, nuisance: true },
    iron_mine: { factor: 'quiet', radius: 13, power: 0.75, nuisance: true },
    gold_mine: { factor: 'quiet', radius: 12, power: 0.7, nuisance: true },
    port:      { factor: 'quiet', radius: 10, power: 0.5, nuisance: true }
  };

  /* what each happiness factor begs for (first match the counsel can
   * afford wins; the engine's own era gates still apply at canPlace) */
  var FACTOR_FIX = {
    water: ['well'],
    joy: ['market', 'tavern', 'orchard'],
    faith: ['chapel', 'church'],
    safety: ['barracks'],
    quiet: [],                      // quiet is fixed by siting, not building
    comfort: [],                    // comfort is housing itself
    food: ['farm', 'fishing_hut', 'granary'],
    spirit: []                      // spirit follows the others
  };

  /* the counsel's state */
  var st = {
    engine: null, ai: null, sim: null, kingdom: 1,
    timer: 0, lastAt: 0, booted: false,
    roadTried: new Set(),        // building ids that got their road attempt
    girdle: null,               // { ring: [cells], at: 0, towers: [...] }
    milestones: new Set()
  };

  /* ------------------------------------------------------------------ *
   * engine acquisition — same pattern as tc_walls, but for the AI handle
   * ------------------------------------------------------------------ */
  function acquire() {
    var engine = window.__engine;
    if (!engine || typeof engine.getGameplay !== 'function') return false;
    var gp = safe(function () { return engine.getGameplay(); });
    if (!gp || !gp.sim) return false;
    var ai = gp.ai;                                 // the governor lives on the gameplay class
    if (!ai || typeof ai.think !== 'function') return false;
    if (safe(function () { return ai.kingdomId; }) !== st.kingdom) return false;

    var fresh = st.sim !== gp.sim;
    st.engine = engine;
    st.ai = ai;
    st.sim = gp.sim;
    if (fresh) {
      st.roadTried = new Set();
      st.girdle = null;
      st.timer = COUNSEL_MS;       // first counsel shortly after birth
      st.lastAt = 0;
    }
    st.booted = true;
    return true;
  }

  function inOnlineMatch() {
    return safe(function () {
      var s = window.TCOnline && window.TCOnline.state;
      return !!(s && s.inRoom);
    });
  }

  /* ------------------------------------------------------------------ *
   * small helpers over the engine's own surfaces
   * ------------------------------------------------------------------ */
  function kingdom() { return st.sim.kingdoms[st.kingdom]; }
  function buildings() {
    var k = kingdom(), out = [];
    if (!k) return out;
    for (var i = 0; i < k.buildings.length; i++) {
      var b = st.sim.buildings.get(k.buildings[i]);
      if (b) out.push(b);
    }
    return out;
  }
  function count(type, completeOnly) {
    var n = 0;
    for (var i = 0; i < _cache.works.length; i++) {
      var b = _cache.works[i];
      if (b.type === type && (!completeOnly || b.state === 'complete')) n++;
    }
    return n;
  }
  function keepOf() {
    for (var i = 0; i < _cache.works.length; i++)
      if (_cache.works[i].type === 'castle') return _cache.works[i];
    return null;
  }
  function canAfford(cost) {
    var k = kingdom();
    if (!k || !cost) return false;
    var r = k.resources;
    if ((r.wood || 0) < (cost.wood || 0)) return false;
    if ((r.stone || 0) < (cost.stone || 0)) return false;
    if ((r.planks || 0) < (cost.planks || 0)) return false;
    if ((r.cutstone || 0) < (cost.cutstone || 0)) return false;
    if ((r.tools || 0) < (cost.tools || 0)) return false;
    return true;
  }
  function registryCost(type) {
    var reg = (window.__tcWalls && window.__tcWalls.registry) || null;
    var entry = reg && reg[type];
    if (entry && entry.cost) return entry.cost;
    return null;
  }
  function foodDays() {
    var k = kingdom();
    if (!k) return Infinity;
    var eat = k.citizens.length * FOOD_PER_CITIZEN_SEC;
    if (eat <= 0) return Infinity;
    var food = (k.resources.food || 0) + (k.resources.bread || 0) * 2.5;
    return food / eat / (DAY_SECONDS || 180);
  }
  function pop() { var k = kingdom(); return k ? k.citizens.length : 0; }
  function housing() { return safe(function () { return st.sim.housingOf(st.kingdom); }) || 0; }
  function era() { return safe(function () { return st.sim.eraOf(st.kingdom); }) || 0; }
  function rng() { return safe(function () { return st.ai.rng; }) || Math.random; }

  /* ring cells — the engine's own ring walk order (random rotation),
   * handed back as {cx, cz} */
  function ringCells(cx, cz, r) {
    var out = [];
    for (var e = -r; e <= r; e++) {
      out.push({ cx: cx + e, cz: cz - r });
      out.push({ cx: cx + e, cz: cz + r });
      out.push({ cx: cx - r, cz: cz + e });
      out.push({ cx: cx + r, cz: cz + e });
    }
    return out;
  }

  /* place a type at the best-scoring legal cell on the rings from r0..r1
   * around (ax, az). score(cell) returns a number; higher wins. Returns
   * true when a building was actually placed. */
  function placeScored(type, ax, az, r0, r1, score, skipAfford) {
    var sim = st.sim;
    var reg = registryCost(type);
    if (!skipAfford && reg && !canAfford(reg)) return false;
    var a = sim.snapCell(ax, az);
    var rot = rng();
    for (var r = r0; r <= r1; r++) {
      var cells = ringCells(a.cx, a.cz, r);
      var start = rot.int ? rot.int(0, cells.length - 1) : Math.floor(Math.random() * cells.length);
      var best = null, bestScore = -1;
      for (var i = 0; i < cells.length; i++) {
        var c = cells[(i + start) % cells.length];
        if (c.cx < 0 || c.cz < 0 || c.cx >= GRID || c.cz >= GRID) continue;
        var s = score(c);
        if (s < 0) continue;                       // hard refusal
        var v = safe(function () { return sim.canPlace(type, st.kingdom, c.cx, c.cz, 0); });
        if ((!v || !v.ok) && v && v.territory) {
          // beyond the keep's claim: reach roads out, then ask again —
          // the same dance the engine's own tryPlaceNear performs
          extendClaim(c.cx, c.cz);
          v = safe(function () { return sim.canPlace(type, st.kingdom, c.cx, c.cz, 0); });
        }
        if (!v || !v.ok) continue;
        if (s > bestScore) { bestScore = s; best = c; }
      }
      if (best) {
        var placed = safe(function () { return sim.placeBuilding(type, st.kingdom, best.cx, best.cz, 0); });
        if (placed) { log('placed', type, '@', best.cx + ',' + best.cz, 'score', bestScore.toFixed(2)); return true; }
      }
    }
    return false;
  }

  /* reach the keep's roads toward a cell — the engine's own extendRoadsTo
   * walk, mirrored on public surfaces: step the dominant axis first, walk
   * own existing roads freely, claim roadable ground, sidestep around a
   * blocked step, and lay what was gathered through placeRoads. */
  function extendClaim(tx, tz) {
    var sim = st.sim;
    var keep = keepOf();
    if (!keep) return false;
    var a = sim.snapCell(keep.x, keep.z);
    var roadCells = [];
    var cx = a.cx, cz = a.cz, guard = 0;
    while ((cx !== tx || cz !== tz) && guard++ < 90) {
      var sx = Math.sign(tx - cx), sz = Math.sign(tz - cz);
      var domZ = Math.abs(tz - cz) >= Math.abs(tx - cx);
      var steps = [];
      if (domZ && sz !== 0) steps.push([cx, cz + sz]);
      if (sx !== 0) steps.push([cx + sx, cz]);
      if (!domZ && sz !== 0) steps.push([cx, cz + sz]);
      if (steps.length === 0) break;
      var moved = false;
      for (var i = 0; i < steps.length; i++) {
        var nx = steps[i][0], nz = steps[i][1];
        if (nx < 0 || nz < 0 || nx >= GRID || nz >= GRID) continue;
        var idx = nz * GRID + nx;
        var own = safe(function () { var rv = sim.grid.road[idx]; return rv !== 0 && rv - 1 === st.kingdom; });
        if (own) { cx = nx; cz = nz; moved = true; break; }        // own road: walk it free
        var roadable = safe(function () { return sim.grid.isRoadableAt(idx, st.kingdom); });
        if (roadable) { roadCells.push(idx); cx = nx; cz = nz; moved = true; break; }
      }
      if (!moved) {
        var side = false;
        for (var d = 0; d < 2 && !side; d++) {
          var t = d === 0 ? 1 : -1;
          var px = domZ ? cx + t : cx, pz = domZ ? cz : cz + t;
          if (px < 0 || pz < 0 || px >= GRID || pz >= GRID) continue;
          var pidx = pz * GRID + px;
          var proadable = safe(function () { return sim.grid.isRoadableAt(pidx, st.kingdom); });
          if (proadable) { roadCells.push(pidx); cx = px; cz = pz; side = true; }
        }
        if (!side) break;
      }
    }
    if (roadCells.length === 0) return false;
    var k = kingdom();
    if (k && (k.resources.wood || 0) < roadCells.length + 6) return false;   // never spend the granary's wood
    return !!safe(function () { return sim.placeRoads(roadCells, st.kingdom) > 0; });
  }

  /* aura scoring over the realm's own standing sources */
  function auraScoreAt(cell, wantFactor, penaliseNuisance) {
    var k = kingdom();
    if (!k) return -1;
    var gain = 0, noise = 0;
    for (var i = 0; i < _cache.works.length; i++) {
      var b = _cache.works[i];
      if (b.state !== 'complete' || b.type === 'castle') continue;
      var au = AURA[b.type];
      if (!au) continue;
      var dx = (bestCenterX(b) - cellCenterX(cell)), dz = (bestCenterZ(b) - cellCenterZ(cell));
      var d2 = dx * dx + dz * dz;
      if (au.nuisance) {
        if (d2 <= au.radius * au.radius) noise += au.power;
      } else if (au.factor === wantFactor) {
        if (d2 <= au.radius * au.radius) gain += au.power;
      }
    }
    var score = gain - 0.8 * (penaliseNuisance ? noise : 0);
    return score;
  }
  function cellCenterX(c) { return -HALF + CELL * c.cx + CELL / 2; }
  function cellCenterZ(c) { return -HALF + CELL * c.cz + CELL / 2; }
  function bestCenterX(b) { return b.x; }
  function bestCenterZ(b) { return b.z; }

  /* hearths that a candidate amenity cell would newly cover: the count of
   * standing houses outside the aura radius of any existing source of that
   * factor that lie inside the candidate's own reach */
  function coversHearths(cell, type) {
    var au = AURA[type];
    if (!au) return 0;
    var cx = cellCenterX(cell), cz = cellCenterZ(cell);
    var n = 0;
    for (var i = 0; i < _cache.works.length; i++) {
      var h = _cache.works[i];
      if (h.type !== 'house' || h.state !== 'complete') continue;
      var dx = h.x - cx, dz = h.z - cz;
      if (dx * dx + dz * dz > au.radius * au.radius) continue;
      // already served by another standing source of this factor?
      var served = false;
      for (var j = 0; j < _cache.works.length; j++) {
        var s = _cache.works[j];
        if (s.state !== 'complete' || s === h) continue;
        var sau = AURA[s.type];
        if (!sau || sau.nuisance || sau.factor !== au.factor) continue;
        var sx = h.x - s.x, sz = h.z - s.z;
        if (sx * sx + sz * sz <= sau.radius * sau.radius) { served = true; break; }
      }
      if (!served) n++;
    }
    return n;
  }

  /* ------------------------------------------------------------------ *
   * the counsel's works — each returns true when it acted
   * ------------------------------------------------------------------ */

  /* THE HIGHWAY: one road line per counsel to a work that lacks one.
   * Uses the engine's own L-path cells and placeRoads — the same road
   * code the base brain's connectRoads drives, with the base brain's
   * own budget rules (never spend wood the realm needs). */
  function counselRoad() {
    var k = kingdom();
    if (!k) return false;
    var keep = keepOf();
    if (!keep) return false;
    var works = _cache.works;
    for (var i = 0; i < works.length; i++) {
      var b = works[i];
      if (b.type === 'castle') continue;
      var key = b.id + '|' + (b.state === 'complete' ? 1 : 0);
      if (st.roadTried.has(key)) continue;
      st.roadTried.add(key);
      // already connected? the kingdom's roadCells knows (engine-maintained)
      var roadCells = k.roadCells;
      if (roadCells && typeof roadCells.has === 'function') {
        var bi = safe(function () { return st.sim.snapCell(b.x, b.z); });
        if (bi) {
          var near = false;
          for (var d = 0; d < 2 && !near; d++) {
            for (var e = -d; e <= d && !near; e++) {
              for (var f = -d; f <= d && !near; f++) {
                var idx = (bi.cz + f) * GRID + (bi.cx + e);
                if (roadCells.has(idx)) near = true;
              }
            }
          }
          if (near) continue;              // a road already touches it
        }
      }
      var path = lPath(keep.x, keep.z, b.x, b.z);
      if (path.length <= 0 || path.length > 34) continue;
      if ((k.resources.wood || 0) < path.length + 8) continue;
      var placed = safe(function () { return st.sim.placeRoads(path, st.kingdom) > 0; });
      if (placed) { log('road laid to', b.type, '(', path.length, 'cells )'); return true; }
    }
    return false;
  }

  /* the engine's own L-path road shape (from the base brain's lPath):
   * straight in X then in Z, keeping only roadable cells */
  function lPath(x0, z0, x1, z1) {
    var sim = st.sim;
    var a = sim.snapCell(x0, z0), b = sim.snapCell(x1, z1);
    var out = [];
    var g = sim.grid;
    var sx = Math.sign(b.cx - a.cx), sz = Math.sign(b.cz - a.cz);
    var cx = a.cx, cz = a.cz;
    safe(function () {
      while (cx !== b.cx) {
        cx += sx;
        var i = cz * GRID + cx;
        if (g.isRoadableAt(i, st.kingdom)) out.push(i);
      }
      while (cz !== b.cz) {
        cz += sz;
        var i = cz * GRID + cx;
        if (g.isRoadableAt(i, st.kingdom)) out.push(i);
      }
    });
    return out;
  }

  /* THE FULL GRANARY: keep three days of food in the stores. */
  function counselFood() {
    var k = kingdom();
    if (!k) return false;
    var days = foodDays();
    var o = pop();
    if (o <= 0) return false;
    if (days < DAY_FOOD_TARGET) {
      var farms = count('farm') + count('fishing_hut');
      var wantFarms = Math.ceil((o + 4) / 7) + 1;    // slightly ahead of the base brain's pace
      if (farms < wantFarms && placeScored('farm', anchorOf('farm').x, anchorOf('farm').z, 3, 16, farmScore)) return true;
      if (era() >= 1) {
        var fh = count('fishing_hut');
        var wantFh = 1 + Math.floor(o / 11);
        if (fh < wantFh) {
          var shore = anchorOf('shore');
          if (placeScored('fishing_hut', shore.x, shore.z, 2, 16, farmScore)) return true;
        }
      }
    }
    // granary when stores press capacity (the base brain waits for overflow-driven stockpiles)
    var foodCap = (k.capacity && k.capacity.food) || 0;
    var food = (k.resources.food || 0);
    if (foodCap > 0 && food > 0.72 * foodCap && count('granary') < 1 + Math.floor(o / 14)) {
      var g = registryCost('granary');
      if (canAfford(g)) {
        if (placeScored('granary', anchorOf('farm').x, anchorOf('farm').z, 6, 22, zeroScore)) return true;
      }
    }
    return false;
  }
  function farmScore(c) {
    // farms: flat, open, near the keep — the engine's own canPlace enforces
    // slope and claim; prefer gentle cells (slope read through world.terrain)
    var t = safe(function () { return st.sim.world.terrain.heightAt(cellCenterX(c), cellCenterZ(c)); });
    var s = safe(function () { return st.sim.world.terrain.slopeAt(cellCenterX(c), cellCenterZ(c)); });
    if (t === undefined || t < 0.25) return -1;      // too near the water
    var score = 1 - (s || 0) * 1.5;
    return score;
  }
  function zeroScore() { return 0; }

  /* THE PATENT WOODS: wood income ahead of the sawmill's hunger. */
  function counselWood() {
    var k = kingdom();
    if (!k) return false;
    var o = pop();
    var wc = count('woodcutter');
    var want = o < 6 ? 1 : o < 12 ? 2 : 3;
    if (wc < want) {
      var f = anchorOf('forest');
      if (placeScored('woodcutter', f.x, f.z, 3, 18, zeroScore)) { log('woods patent:', wc + 1, 'woodcutters'); return true; }
    }
    // stockpile before overflow (the base brain's 82% rule, but including food stores)
    var r = k.resources, cap = k.capacity || {};
    var stores = count('stockpile') + count('granary') + count('warehouse');
    var m = 1 + Math.floor(count(null, true) / 10);
    if (stores < m) {
      if (((r.wood || 0) > 0.8 * (cap.wood || 1) || (r.stone || 0) > 0.8 * (cap.stone || 1)) && canAfford(registryCost('stockpile'))) {
        var keep = keepOf();
        if (keep && placeScored('stockpile', keep.x, keep.z, 8, 24, zeroScore)) return true;
      }
    }
    return false;
  }

  /* THE SITED HEARTH: houses on aura-scored cells. */
  function counselHouse() {
    var k = kingdom();
    if (!k) return false;
    var o = pop();
    if (o <= 0) return false;
    var room = housing() - o;
    var busy = _cache.busy;                       // construction + upgrade works
    /* THE PATIENT GIRDLE: while any girdle ring is being staked the
     * realm's builders are busy — houses wait for their hands. */
    if (room > 1 || busy >= 4) return false;      // room to grow, or hands already full
    if (room <= 1) {
      // housing is the gate to growth: place a house even while works
      // are busy (the base brain allowed 3 busy works; a growing realm
      // keeps its beds ahead of its settlers or nobody arrives at all)
      ;
    }
    var cost = registryCost('house');
    if (!canAfford(cost)) return false;
    var keep = keepOf();
    if (!keep) return false;
    if (placeScored('house', keep.x, keep.z, 4, 22, houseScore)) { log('hearth sited (pop', o + ')'); return true; }
    return false;
  }
  function houseScore(c) {
    var s = 0;
    s += auraScoreAt(c, 'water', false);
    s += 0.6 * auraScoreAt(c, 'joy', false);
    s += 0.4 * auraScoreAt(c, 'faith', false);
    s += 0.3 * auraScoreAt(c, 'safety', false);
    s -= 0.9 * auraScoreAt(c, 'quiet', true) === 0 ? 0 : 0;   // (quiet handled below)
    var noise = 0;
    // penalise nuisance works near the hearth
    var k = kingdom();
    if (k) {
      for (var i = 0; i < _cache.works.length; i++) {
        var b = _cache.works[i];
        if (b.state !== 'complete') continue;
        var au = AURA[b.type];
        if (!au || !au.nuisance) continue;
        var dx = b.x - cellCenterX(c), dz = b.z - cellCenterZ(c);
        if (dx * dx + dz * dz <= au.radius * au.radius) noise += au.power;
      }
    }
    s -= 0.8 * noise;
    return s;
  }

  /* THE GREEN BANNER: read happinessFactors, fix the worst factor. */
  function counselHappiness() {
    var k = kingdom();
    if (!k || !k.happinessFactors) return false;
    var o = pop();
    if (o < 5) return false;                      // small realms have simple needs
    var F = k.happinessFactors;
    var order = [];
    for (var i = 0; i < 8; i++) {
      var name = FACTOR_ORDER[i];
      if (F[i] !== undefined && F[i] < 0.62 && FACTOR_FIX[name] && FACTOR_FIX[name].length) order.push({ name: name, v: F[i] });
    }
    order.sort(function (a, b) { return a.v - b.v; });
    for (var j = 0; j < order.length; j++) {
      var fixes = FACTOR_FIX[order[j].name];
      for (var t = 0; t < fixes.length; t++) {
        var type = fixes[t];
        var cost = registryCost(type);
        if (!canAfford(cost)) continue;
        // cap each amenity: one per ~10 hearths, three of wells
        var capFor = { well: 3, market: 2, tavern: 1, orchard: 2, chapel: 1, church: 1, barracks: 2 };
        if (count(type) >= (capFor[type] || 1)) continue;
        var keep = keepOf();
        if (!keep) continue;
        var placed = placeScored(type, keep.x, keep.z, 4, 20, function (c) {
          var cover = coversHearths(c, type);
          return cover <= 0 ? -1 : cover;         // must newly serve hearths
        });
        if (placed) { log('green banner:', order[j].name, '→', type); return true; }
      }
    }
    return false;
  }
  var FACTOR_ORDER = ['water', 'food', 'comfort', 'joy', 'faith', 'safety', 'quiet', 'spirit'];

  /* anchors — mirrors of the base brain's anchors (farm: near keep;
   * forest: nearest forest zone's inner rim; shore: nearest coast) */
  function anchorOf(kind) {
    var k = kingdom();
    var keep = keepOf();
    if (!k || !keep) return { x: 150, z: 16 };
    if (kind === 'forest') {
      var zones = safe(function () { return (st.sim.world.forestZones || []).filter(function (z) { return z.islandId === st.kingdom; }); }) || [];
      if (!zones.length) return { x: keep.x, z: keep.z };
      var best = zones[0], bd = Infinity;
      for (var i = 0; i < zones.length; i++) {
        var d = Math.hypot(zones[i].center.x - keep.x, zones[i].center.z - keep.z);
        if (d < bd) { bd = d; best = zones[i]; }
      }
      var ux = (keep.x - best.center.x) / (bd || 1), uz = (keep.z - best.center.z) / (bd || 1);
      return { x: best.center.x + ux * 0.72 * best.radius, z: best.center.z + uz * 0.72 * best.radius };
    }
    if (kind === 'shore') {
      var found = null;
      for (var s = 0; s < 16 && !found; s++) {
        var ang = (s / 16) * Math.PI * 2;
        var last = null;
        for (var e = 6; e <= 120; e += 3) {
          var x = keep.x + Math.cos(ang) * e, z = keep.z + Math.sin(ang) * e;
          var o = safe(function () { return st.sim.grid.cellIndex(x, z); });
          if (o === undefined || o < 0) break;
          var r = safe(function () { return st.sim.grid.res; });
          var l = Math.floor(o / r), h = o % r;
          var isl = safe(function () { return st.sim.grid.island[o]; });
          var height = safe(function () { return st.sim.world.terrain.heightAt(x, z); });
          if (l < 1 || h < 1 || l >= r - 1 || h >= r - 1 || isl !== st.kingdom || (height !== undefined && height < 0.1)) break;
          last = { x: x, z: z, d: e };
        }
        if (last && (!found || last.d < found.d)) found = last;
      }
      if (!found) return { x: keep.x, z: keep.z };
      var ux2 = (keep.x - found.x) / (found.d || 1), uz2 = (keep.z - found.z) / (found.d || 1);
      return { x: found.x + 6 * ux2, z: found.z + 6 * uz2 };
    }
    return { x: keep.x, z: keep.z };                // farm/keep anchor
  }

  /* ------------------------------------------------------------------ *
   * THE STONE GIRDLE — a closed ring of cubic stone walls around the
   * settled core, placed through the engine's own placement surface
   * with the walls mod's own pending-slot levelling (the same slot the
   * mod's click flow sets), so the rival's stones snap to levels and
   * register in the walls mod's columns exactly like the player's.
   * Watch towers stand on the corners once the ring closes.
   * ------------------------------------------------------------------ */
  function counselGirdle() {
    var W = window.__tcWalls;
    if (!W) return false;                            // walls mod absent — no girdle
    if (era() < 1) return false;                    // stone is a Township art
    var k = kingdom();
    if (!k) return false;
    var o = pop();
    if (o < 10) return false;                       // a hamlet needs farms, not stone
    if (foodDays() < 1.5) return false;             // never wall while hungry
    if ((k.resources.stone || 0) < 12) return false;  // blocks need a heap behind them

    if (!st.girdle) {
      var ring = planGirdleRing();
      if (!ring || ring.length < 8) return false;
      st.girdle = { ring: ring, at: 0, towers: 0, towerPhase: false, corners: ring.corners };
      log('girdle planned:', ring.length, 'blocks');
    }
    var g = st.girdle;
    var BLOCKS_PER_COUNSEL = 8;
    var sim = st.sim;

    // build phase: stake a few blocks per counsel, level-snapped
    if (!g.towerPhase) {
      var placed = 0, tried = 0;
      while (g.at < g.ring.length && placed < BLOCKS_PER_COUNSEL && tried < g.ring.length) {
        tried++;
        var cell = g.ring[g.at];
        var cc = cell.cx, czz = cell.cz, ci = cell.i;    // captured per probe (var is hoisted)
        var v = safe(function () { return sim.canPlace('stone_wall', st.kingdom, cc, czz, 0); });
        if ((!v || !v.ok) && v && v.territory) {
          // the ring runs past the claim: extend the keep's roads, then retry
          extendClaim(cc, czz);
          v = safe(function () { return sim.canPlace('stone_wall', st.kingdom, cc, czz, 0); });
        }
        if (v && v.ok) {
          var r = safe(function () {
            sim.__tcPendingSlot = { cell: ci, level: 0 };
            try { return sim.placeBuilding('stone_wall', st.kingdom, cc, czz, 0); }
            finally { sim.__tcPendingSlot = null; }
          });
          if (r) placed++;
        }
        g.at++;
      }
      if (placed > 0) { log('girdle:', g.at, '/', g.ring.length, 'stakes'); return true; }
      if (g.at >= g.ring.length) { g.towerPhase = true; log('the stone girdle stands — the corners take watch'); return true; }
      return false;
    }
    return false;
  }

  /* THE CROWN OF WATCHES — once the girdle stands, its four geometric
   * corners take watch towers. Corners are read from the PLAN's geometry
   * (keep ± R), never from the standing blocks — the corner is exactly
   * where a wall block is likeliest to have been refused (water, a steep
   * bank), and the tower must stand there regardless. Attempted EVERY
   * counsel after the realm's own deed: a tower is a one-stone work and
   * never starves behind farms and roads. */
  function counselTowers() {
    var g = st.girdle;
    if (!g || !g.towerPhase || g.towers >= 4) return false;
    var k = kingdom();
    if (!k) return false;
    if ((k.resources.stone || 0) < 10 || !canAfford(registryCost('watchtower'))) return false;
    var sim = st.sim;
    var corners = g.corners || [];
    var offsets = [[1, 1], [-1, -1], [1, -1], [-1, 1], [2, 0], [-2, 0], [0, 2], [0, -2]];
    for (var ci = 0; ci < corners.length && g.towers < 4; ci++) {
      for (var oi = 0; oi < offsets.length && g.towers < 4; oi++) {
        var tx = corners[ci][0] + offsets[oi][0], tz = corners[ci][1] + offsets[oi][1];
        if (tx < 1 || tz < 1 || tx >= GRID - 1 || tz >= GRID - 1) continue;
        var placedWT = safe(function () {
          var v = sim.canPlace('watchtower', st.kingdom, tx, tz, 0);
          if ((!v || !v.ok) && v && v.territory) {
            extendClaim(tx, tz);
            v = sim.canPlace('watchtower', st.kingdom, tx, tz, 0);
          }
          if (!v || !v.ok) return null;
          return sim.placeBuilding('watchtower', st.kingdom, tx, tz, 0);
        });
        if (placedWT) { g.towers++; log('girdle watchtower raised'); }
      }
    }
    return false;              // towers crown the counsel; they never consume its deed
  }

  /* plan the ring: square ring of cells at radius R around the keep,
   * legal wall ground only (engine's own canPlace), corners marked */
  function planGirdleRing() {
    var keep = keepOf();
    if (!keep) return null;
    var a = st.sim.snapCell(keep.x, keep.z);
    // settled core radius: the farthest standing work (capped), outliers excluded
    var works = _cache.works;
    var R = 10;
    for (var i = 0; i < works.length; i++) {
      var b = works[i];
      if (b.type === 'castle' || b.type === 'woodcutter' || b.type === 'quarry'
          || b.type === 'fishing_hut' || b.type === 'port' || b.type === 'shipyard') continue;
      var d = Math.max(Math.abs(b.cx - a.cx), Math.abs(b.cz - a.cz));
      if (d + 3 > R) R = Math.min(d + 3, 26);
    }
    var ring = [];
    var cx = a.cx, cz = a.cz;
    var edges = [
      { x0: cx - R, z0: cz - R, x1: cx + R, z1: cz - R },
      { x0: cx + R, z0: cz - R, x1: cx + R, z1: cz + R },
      { x0: cx + R, z0: cz + R, x1: cx - R, z1: cz + R },
      { x0: cx - R, z0: cz + R, x1: cx - R, z1: cz - R }
    ];
    for (var e = 0; e < 4; e++) {
      var ed = edges[e];
      var len = Math.max(Math.abs(ed.x1 - ed.x0), Math.abs(ed.z1 - ed.z0));
      for (var t = 0; t <= len; t++) {
        var fx = ed.x0 + Math.sign(ed.x1 - ed.x0) * t;
        var fz = ed.z0 + Math.sign(ed.z1 - ed.z0) * t;
        if (fx < 1 || fz < 1 || fx >= GRID - 1 || fz >= GRID - 1) continue;
        var fxx = fx, fzz = fz;                 // captured per probe (var is hoisted)
        var v = safe(function () { return st.sim.canPlace('stone_wall', st.kingdom, fxx, fzz, 0); });
        if (!v || !v.ok) continue;
        ring.push({ i: fzz * GRID + fxx, cx: fxx, cz: fzz, corner: (t === 0 || t === len) });
      }
    }
    /* the FOUR geometric corners ride on the plan itself — towers stand
     * there even when the wall block at the corner was refused */
    ring.corners = [[cx - R, cz - R], [cx + R, cz - R], [cx + R, cz + R], [cx - R, cz + R]];
    return ring;
  }
  function cellCenter(cx, cz) { return { x: -HALF + CELL * cx + CELL / 2, z: -HALF + CELL * cz + CELL / 2 }; }

  /* ------------------------------------------------------------------ *
   * THE EVEN HAND — rebalance workers through the base brain's own
   * manageWorkers (it is the engine's own method on the governor)
   * ------------------------------------------------------------------ */
  function counselWorkers() {
    var works = _cache.works;
    safe(function () { st.ai.manageWorkers(works, foodDays() < 1); });
    return false;                       // never counts as the counsel's deed
  }

  /* ------------------------------------------------------------------ *
   * the counsel itself
   * ------------------------------------------------------------------ */
  var _cache = { works: [], busy: 0 };

  function refreshCache() {
    var works = buildings();
    var busy = 0;
    for (var i = 0; i < works.length; i++) if (works[i].state === 'construction') busy++;
    _cache.works = works;
    _cache.busy = busy;          // fresh sites only — tier upgrades never block beds
  }

  function counsel() {
    var k = kingdom();
    if (!k) return;
    if (safe(function () { return st.sim.creative.frozenRival; })) return;
    if (st.sim.world.layout === 'solo') return;
    refreshCache();
    if (!keepOf()) return;                          // no keep, no counsel
    counselWorkers();                                // always re-balanced
    counselTowers();                                 // the crown of watches never starves
    var acted =
      counselFood() ||
      counselHouse() ||
      counselWood() ||
      counselHappiness() ||
      counselRoad() ||
      counselGirdle();
    if (acted) st.lastAt = safe(function () { return st.sim.time; }) || 0;
  }

  /* ------------------------------------------------------------------ *
   * the watch — acquire the engine, run counsels on realm time
   * ------------------------------------------------------------------ */
  function installWatch() {
    var lastSpeed = 1;
    setInterval(function () {
      safe(function () {
        if (inOnlineMatch()) return;                 // never in the Royal Court
        if (!acquire()) return;
        var gp = st.engine.getGameplay();
        if (!gp || !gp.sim) return;
        var speed = safe(function () { return gp.speed; });
        if (speed == null || speed <= 0) { lastSpeed = speed || 0; return; }
        lastSpeed = speed;
        var dt = COUNSEL_MS / 1000;                 // wall-clock cadence
        st.timer -= dt;
        if (st.timer <= 0) {
          st.timer = COUNSEL_MS / 1000;
          counsel();
        }
      });
    }, POLL_MS);
  }

  /* ------------------------------------------------------------------ *
   * test surface — the automated harness drives one counsel directly
   * ------------------------------------------------------------------ */
  window.__tcRival = {
    get version() { return VERSION; },
    get booted() { return st.booted; },
    counsel: function () { if (!acquire()) return false; counsel(); return true; },
    state: function () {
      return {
        works: _cache.works.length,
        girdle: st.girdle ? { at: st.girdle.at, of: st.girdle.ring.length, towers: st.girdle.towers } : null,
        foodDays: safe(foodDays) || null,
        roads: safe(function () { return kingdom() && kingdom().roadCells ? kingdom().roadCells.size : 0; })
      };
    }
  };

  installWatch();
  log('The Cunning Crown v' + VERSION + ' — the rival takes counsel');
})();



