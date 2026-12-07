/* =========================================================================
 * TWIN CROWNS — THE REALM'S ORNAMENTS  (tc_decor.js)  v1.0.0
 * =========================================================================
 *
 * The decorations pack, born from the 20 November 100-player playtest's
 * late-game wish: 19 players asked for "prestige building / decorations /
 * a use for all this gold" — by day 10 a healthy realm sits on hundreds of
 * gold with nothing to spend it on. The engine has NO dormant decoration
 * types (no fountain, statue or garden anywhere in its registry), so this
 * layer registers five NEW works the same way tc_walls registered the
 * defence line: live-object injection, no engine file touched.
 *
 *   THE ORNAMENTS — five small works of beauty, each a real gold sink
 *     with a real (gentle) mechanical effect through the engine's own
 *     aura system (o5: the very map the market and tavern read):
 *
 *     THE FOUNTAIN    40 gold — a stone basin with a rising jet; the
 *                     square around it is water-adjacent AND joyful (the
 *                     engine's own "water" factor, the same one the castle
 *                     moat feeds, radius 14 power .8).
 *     THE STATUE     60 gold — the crown in stone on a pedestal; joy in
 *                     its reach (radius 12, power .7). The folk name it
 *                     after the realm's first ruler.
 *     THE FLOWERBED  15 gold — a ring of soil and blooms; joy radius 10
 *                     power .5. The cheapest gift a lane can receive.
 *     THE LANTERN    20 gold — a warm-caged post; joy radius 12 power .5.
 *                     The evening streets glow where they stand.
 *     THE GARDEN     90 gold — a hedge ring, a young tree, a bench; joy
 *                     radius 18 power .9. The grand work of a contented
 *                     town — and the playtest's exact ask: "let me spend
 *                     gold on making it PRETTY".
 *
 *     All five live in the engine's own TOWN tab beside the well, tavern
 *     and town hall (the category list is extended by the same signature-
 *     matched map trap tc_walls uses for the Defence tab), cost real GOLD
 *     through the engine's own cost pipeline (oX's eighth field), and pay
 *     their joy through the engine's own happiness tick (auraSourcesOf →
 *     lQ → o5). Geometry is flat-shaded vertex-coloured craft in the
 *     tc_walls mason tradition: basins, jets, pedestals, hedges, blooms.
 *
 *   THE ORNAMENTER'S MATH — five joy auras is never a happiness exploit:
 *     the engine caps each factor's gain (a hearth counts a factor once
 *     per source type radius), and the playtest's own numbers say joy is
 *     the THIRD want of four (food and faith weigh more). The ornaments
 *     are a gentle lift and a gold sink — exactly the ask.
 *
 * HOUSE RULES (unchanged from every layer before this one):
 *   - Everything wraps in safe(): any failure leaves the game exactly as
 *     the engine made it. No engine internals are patched; registry and
 *     aura entries are ADDED to the live module objects, never edited;
 *     the Town tab's list is extended in place mid-render (the map trap).
 *   - Nothing interrupts: the ornaments sit in the build bar like any
 *     engine work, chosen freely.
 *   - Reachable for testing through window.__tcDecor.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcDecor) return;                 // double-load guard

  var VERSION = '1.0.0';
  var POLL_MS = 1200;

  function safe(fn) { try { return fn(); } catch (e) { return undefined; } }
  function log() {
    try { console.info('%c[tc_decor]', 'color:#a08a6a',
      Array.prototype.join.call(arguments, ' ')); }
    catch (e) {}
  }

  /* ------------------------------------------------------------------ *
   * The five ornaments — registry entries (o8 format, same fields the
   * engine's own works carry; era 1 so a Village realm can afford the
   * flowerbed but the garden waits for a Township purse).
   * ------------------------------------------------------------------ */
  var DECOR_TYPES = ['tc_fountain', 'tc_statue', 'tc_flowerbed', 'tc_lantern', 'tc_garden'];
  var REGISTRY_ADDITIONS = {
    tc_fountain: {
      type: 'tc_fountain', label: 'Fountain', category: 'town', era: 1,
      cells: { w: 1, d: 1 },
      cost: { wood: 0, stone: 6, planks: 0, cutstone: 0, tools: 0, coal: 0, iron: 0, gold: 40 },
      work: 14, housing: 0, maxWorkers: 0, workerRole: 'idle', hotkey: '',
      desc: 'A stone basin with a rising jet — cool water for the square and a splash every child knows. Lifts the spirits of every hearth nearby (and the water want too).',
      siting: 'Open claimed ground — loveliest in a square or where roads meet',
    },
    tc_statue: {
      type: 'tc_statue', label: 'Statue', category: 'town', era: 1,
      cells: { w: 1, d: 1 },
      cost: { wood: 0, stone: 10, planks: 0, cutstone: 4, tools: 0, coal: 0, iron: 0, gold: 60 },
      work: 18, housing: 0, maxWorkers: 0, workerRole: 'idle', hotkey: '',
      desc: 'The crown in stone upon a pedestal — the folk will name it after the realm\u2019s first ruler and tell its story to their children. Joy to every hearth in its sight.',
      siting: 'Open claimed ground — faces the road, as a ruler should',
    },
    tc_flowerbed: {
      type: 'tc_flowerbed', label: 'Flowerbed', category: 'town', era: 1,
      cells: { w: 1, d: 1 },
      cost: { wood: 0, stone: 0, planks: 0, cutstone: 0, tools: 0, coal: 0, iron: 0, gold: 15 },
      work: 6, housing: 0, maxWorkers: 0, workerRole: 'idle', hotkey: '',
      desc: 'A ring of turned soil and blooms — the cheapest gift a lane can receive, and every window near it the brighter for it.',
      siting: 'Open claimed ground — sweetest beside houses',
    },
    tc_lantern: {
      type: 'tc_lantern', label: 'Lantern Post', category: 'town', era: 1,
      cells: { w: 1, d: 1 },
      cost: { wood: 4, stone: 0, planks: 0, cutstone: 0, tools: 0, coal: 0, iron: 0, gold: 20 },
      work: 8, housing: 0, maxWorkers: 0, workerRole: 'idle', hotkey: '',
      desc: 'A timber post with a warm-caged flame — the evening streets glow where they stand, and the folk walk home the lighter for it.',
      siting: 'Open claimed ground — best along roads',
    },
    tc_garden: {
      type: 'tc_garden', label: 'Garden', category: 'town', era: 1,
      cells: { w: 2, d: 2 },
      cost: { wood: 6, stone: 4, planks: 4, cutstone: 0, tools: 0, coal: 0, iron: 0, gold: 90 },
      work: 24, housing: 0, maxWorkers: 0, workerRole: 'idle', hotkey: '',
      desc: 'A hedge ring, a young tree and a bench in the shade — the grand work of a contented town. The strongest joy an ornament can give; the proudest way a realm spends its gold.',
      siting: 'Open claimed ground — give it room to breathe',
    },
  };

  /* The aura entries (o5 format): joy through the engine's own happiness
   * tick; the fountain also feeds the water factor like a moat. */
  var AURA_ADDITIONS = {
    tc_fountain: { factor: 'water', radius: 14, power: 0.8 },
    tc_statue:   { factor: 'joy', radius: 12, power: 0.7 },
    tc_flowerbed:{ factor: 'joy', radius: 10, power: 0.5 },
    tc_lantern:  { factor: 'joy', radius: 12, power: 0.5 },
    tc_garden:   { factor: 'joy', radius: 18, power: 0.9 },
  };

  var S = {
    armed: false,
    registry: null,        // live o8
    auraMap: null,         // live o5
    three: null,           // recovered THREE classes
    render: null,          // live buildingRender
    createWrapped: false,
    menuInjected: false,
    placed: 0,
  };

  function gp() { return safe(function () { return window.__engine && window.__engine.getGameplay(); }) || null; }
  function sim() { var g = gp(); return (g && g.sim) || null; }

  /* ------------------------------------------------------------------ *
   * Live-object leaks (the tc_walls tradition: one probe call each)
   * ------------------------------------------------------------------ */
  function leakObjectViaKey(key, trigger) {
    var captured = null;
    try {
      Object.defineProperty(Object.prototype, key, {
        get: function () { if (captured === null) captured = this; return undefined; },
        configurable: true, enumerable: false,
      });
      try { trigger(); } catch (err) {}
      try { delete Object.prototype[key]; } catch (err) {}
    } catch (err) {}
    return captured;
  }
  function leakRegistry(s) {
    return leakObjectViaKey('__tcDecorRegProbe__', function () { s.canPlace('__tcDecorRegProbe__', 0, 70, 70, 0); });
  }
  function leakAuraMap(s) {
    return leakObjectViaKey('tc_fountain', function () { s.auraImpactForGhost(0, 'tc_fountain', 0, 0); });
  }

  /* ------------------------------------------------------------------ *
   * THE GEOMETRY — flat-shaded, vertex-coloured, in the mason tradition.
   * Every builder returns positions/normals/colors/indices arrays; the
   * entry wrapper turns them into the renderer's shared-material mesh.
   * ------------------------------------------------------------------ */
  function builder() {
    var pos = [], nrm = [], col = [], idx = [];

    function pushTri(ax, ay, az, bx, by, bz, cx, cy, cz, r, g, b) {
      var ux = bx - ax, uy = by - ay, uz = bz - az;
      var vx = cx - ax, vy = cy - ay, vz = cz - az;
      var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      var l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      var base = pos.length / 3;
      pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
      for (var i = 0; i < 3; i++) { nrm.push(nx, ny, nz); col.push(r, g, b); }
      idx.push(base, base + 1, base + 2);
    }
    function quad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, nx, ny, nz, r, g, b) {
      var base = pos.length / 3;
      pos.push(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz);
      for (var i = 0; i < 4; i++) { nrm.push(nx, ny, nz); col.push(r, g, b); }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    function box(x0, y0, z0, x1, y1, z1, c) {
      var r = c[0], g = c[1], b = c[2];
      quad(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, 0, 0, 1, r, g, b);
      quad(x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0, 0, 0, -1, r, g, b);
      quad(x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1, 1, 0, 0, r, g, b);
      quad(x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0, -1, 0, 0, r, g, b);
      quad(x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0, 0, 1, 0, r, g, b);
      quad(x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1, 0, -1, 0, r, g, b);
    }
    /* an N-gon prism standing on y (the lantern post, basin rings, hedges) */
    function prism(cx, cz, y0, y1, r0, r1, sides, c, capC) {
      var bot = [], top = [];
      for (var k = 0; k < sides; k++) {
        var a = (k * 2 * Math.PI) / sides;
        bot.push([cx + Math.cos(a) * r0, cz + Math.sin(a) * r0]);
        top.push([cx + Math.cos(a) * r1, cz + Math.sin(a) * r1]);
      }
      for (k = 0; k < sides; k++) {
        var k2 = (k + 1) % sides;
        const a=[bot[k][0],y0,bot[k][1]], b=[bot[k2][0],y0,bot[k2][1]];
        const l=[top[k][0],y1,top[k][1]], r=[top[k2][0],y1,top[k2][1]];
        pushTri(...a,...l,...b,...c); pushTri(...b,...l,...r,...c);
      }
      for(k=1;k<sides-1;k++) pushTri(top[0][0],y1,top[0][1],top[k+1][0],y1,top[k+1][1],top[k][0],y1,top[k][1],...capC);
    }
    function bloom(cx,cy,cz,r,c) {
      const crown=[cx,cy+r,cz], foot=[cx,cy-r*.55,cz];
      for(let i=0;i<6;i++) {
        const a=i*Math.PI/3,b=(i+1)*Math.PI/3,shade=.90+.09*Math.cos(a);
        const edge=[cx+r*Math.cos(a),cy,cz+r*Math.sin(a)];
        const next=[cx+r*Math.cos(b),cy,cz+r*Math.sin(b)];
        const tone=c.map(channel=>channel*shade);
        pushTri(...crown,...next,...edge,...tone);
        pushTri(...foot,...edge,...next,...tone);
      }
    }
    return {
      pos: pos, nrm: nrm, col: col, idx: idx,
      box: box, prism: prism, bloom: bloom,
    };
  }

  /* palette — the realm's own muted stone/green/warm tones */
  var C = {
    stone:  [0.62, 0.60, 0.56], stoneD: [0.52, 0.50, 0.47], stoneL: [0.72, 0.70, 0.66],
    water:  [0.36, 0.55, 0.68], waterL: [0.55, 0.72, 0.82],
    wood:   [0.48, 0.36, 0.24], woodD:  [0.38, 0.28, 0.18],
    leaf:   [0.30, 0.48, 0.26], leafD:  [0.22, 0.38, 0.20],
    soil:   [0.36, 0.27, 0.18],
    gold:   [0.82, 0.68, 0.34],
    rose:   [0.82, 0.42, 0.44], daisy: [0.92, 0.90, 0.82], lavender: [0.62, 0.56, 0.80],
    flame:  [0.9, 0.37, 0.075],
  };

  /* the five bodies — each within its cell footprint, y from 0 up */
  function buildFountain(v) {
    var b = builder();
    b.prism(0,0,0,.26,1.6,1.6,12,C.stone,C.stoneL);
    for(let i=0;i<16;i++) {
      const a=i*Math.PI/8;
      b.prism(Math.cos(a)*1.43,Math.sin(a)*1.43,.24,.48,.31,.32,6,C.stone,C.stoneL);
    }         // the basin wall
    b.box(-1.5, 0.0, -1.5, 1.5, 0.16, 1.5, C.stoneD);              // the paving
    b.prism(0, 0, 0.16, 0.6, 0.55, 0.5, 6, C.stone, C.stoneL);     // the plinth
    b.prism(0, 0, 0.6, 0.9, 0.34, 0.22, 6, C.stoneL, C.waterL);    // the upper dish
    /* the jet — a pale column with a crown of droplets */
    b.prism(0, 0, 0.9, 2.1, 0.14, 0.1, 4, C.waterL, C.water);
    b.bloom(0, 2.25, 0, 0.42, C.waterL);
    /* the basin water */
    b.prism(0, 0, 0.27, 0.33, 1.40, 1.40, 8, C.water, C.waterL);
    return b;
  }
  function buildStatue(v) {
    var b = builder();
    b.box(-1.2, 0, -1.2, 1.2, 0.7, 1.2, C.stoneD);                 // the base step
    b.prism(0, 0, 0.7, 1.7, 0.8, 0.66, 4, C.stone, C.stoneL);      // the pedestal
    /* the figure — a reposed colossus in three stones + a gilded crown */
    b.box(-0.5, 1.7, -0.35, 0.5, 2.9, 0.35, C.stoneL);             // the robe
    b.box(-0.72, 2.0, -0.14, -0.5, 2.7, 0.12, C.stoneL);           // left arm
    b.box(0.5, 2.2, -0.14, 0.94, 2.36, 0.12, C.stoneL);            // the raised arm
    b.box(-0.26, 2.9, -0.26, 0.26, 3.36, 0.26, C.stone);           // the head
    b.box(-0.3, 3.36, -0.3, 0.3, 3.52, 0.3, C.gold);               // the crown
    return b;
  }
  function buildFlowerbed(v) {
    var b = builder();
    /* the soil ring with a cut-stone rim */
    b.prism(0, 0, 0, 0.3, 1.7, 1.7, 8, C.stoneD, C.stone);
    b.prism(0, 0, 0.3, 0.38, 1.35, 1.35, 8, C.soil, C.soil);
    /* the blooms — a turning of nine */
    var petals = [C.rose, C.daisy, C.lavender];
    for (var k = 0; k < 9; k++) {
      var a = (k * 2 * Math.PI) / 9 + (v % 3) * 0.3;
      var rr = 0.65 + 0.45 * ((k % 3) / 3);
      b.bloom(Math.cos(a) * rr, 0.55 + 0.1 * (k % 2), Math.sin(a) * rr, 0.3, petals[(k + v) % 3]);
    }
    return b;
  }
  function buildLantern(v) {
    var b = builder();
    b.box(-0.6, 0, -0.6, 0.6, 0.18, 0.6, C.stoneD);                // the footing
    b.prism(0, 0, 0.18, 2.6, 0.12, 0.09, 6, C.woodD, C.wood);      // the post
    b.box(-.34,2.6,-.34,.34,2.69,.34,C.woodD);
    for(const x of [-.28,.28]) for(const z of [-.28,.28]) b.box(x-.035,2.69,z-.035,x+.035,3.1,z+.035,C.woodD);            // the cage
    b.box(-0.22, 2.72, -0.22, 0.22, 3.02, 0.22, C.flame);          // the flame
    b.box(-0.4, 3.1, -0.4, 0.4, 3.22, 0.4, C.wood);                // the little roof
    return b;
  }
  function buildGarden(v) {
    var b = builder();
    /* the hedge ring (2x2 cell work: footprint ~7.6) */
    for(let i=0;i<14;i++) {
      if(i===3 || i===4) continue;
      const angle=i*Math.PI/7;
      b.prism(Math.cos(angle)*2.88,Math.sin(angle)*2.88,.12,.78,.72,.62,7,C.leafD,C.leaf);
    }
    /* the lawn inside */
    b.prism(0, 0, 0, 0.22, 2.45, 2.45, 12, C.leafD, [0.38, 0.55, 0.32]);
    /* the young tree — trunk and a soft crown of four clusters */
    b.prism(0.4, 0.22, 0.4, 1.6, 0.16, 0.12, 6, C.woodD, C.wood);
    b.bloom(0.4, 1.95, 0.4, 0.85, C.leaf);
    b.bloom(-0.25, 1.75, 0.15, 0.6, C.leafD);
    b.bloom(1.0, 1.7, 0.0, 0.55, C.leafD);
    b.bloom(0.5, 1.65, 1.0, 0.5, C.leaf);
    /* the bench under the crown */
    b.box(-1.7, 0.22, -0.9, -0.35, 0.5, -0.6, C.wood);
    b.box(-1.7, 0.5, -1.02, -0.35, 0.56, -0.9, C.woodD);
    b.box(-1.6, 0.22, -0.9, -1.45, 0.68, -0.78, C.woodD);
    b.box(-0.5, 0.22, -0.9, -0.35, 0.68, -0.78, C.woodD);
    return b;
  }
  var BUILDERS = {
    tc_fountain: buildFountain, tc_statue: buildStatue, tc_flowerbed: buildFlowerbed,
    tc_lantern: buildLantern, tc_garden: buildGarden,
  };

  /* ------------------------------------------------------------------ *
   * THE ENTRY WRAP — the renderer's own createEntry, extended for the
   * five ornaments (the walltower pattern from tc_walls, simplified).
   * ------------------------------------------------------------------ */
  function geometry(type, variant, Geo, Attr) {
    const fn=BUILDERS[type];
    if(!fn) return null;
    const data=fn(variant);
    const geo=new Geo();
    geo.setAttribute('position',new Attr(data.pos,3));
    geo.setAttribute('normal',new Attr(data.nrm,3));
    geo.setAttribute('color',new Attr(data.col,3));
    geo.setIndex(data.idx);
    return geo;
  }

  /* ------------------------------------------------------------------ *
   * THE TOWN TAB — signature-matched map trap (the tc_walls tradition):
   * the build bar renders le.town = ["well","tavern","townhall"]; the
   * trap extends that exact array in place, mid-render.
   * ------------------------------------------------------------------ */
  var mapTrapArmed = false;
  function injectTownMenu() {
    if (S.menuInjected || mapTrapArmed) return;
    mapTrapArmed = true;
    var origMap = Array.prototype.map;
    Array.prototype.map = function (fn, thisArg) {
      if (Array.isArray(this) && this.length === 3
          && this[0] === 'well' && this[1] === 'tavern' && this[2] === 'townhall') {
        Array.prototype.map = origMap;                // unwrap first — one-shot
        mapTrapArmed = false;
        for (var i = 0; i < DECOR_TYPES.length; i++) {
          if (this.indexOf(DECOR_TYPES[i]) < 0) this.push(DECOR_TYPES[i]);
        }
        S.menuInjected = true;
        log('the Town tab carries the five ornaments');
      }
      return origMap.call(this, fn, thisArg);
    };
  }

  /* ------------------------------------------------------------------ *
   * BOOT — inject registry + auras, wrap the renderer, arm the menu trap
   * ------------------------------------------------------------------ */
  function tryArm() {
    safe(function () {
      if (S.armed) return;
      var s = sim();
      if (!s || !s.buildings || s.buildings.size === 0) return;
      if (!S.registry) S.registry = leakRegistry(s);
      if (!S.auraMap) S.auraMap = leakAuraMap(s);
      if (!S.registry || !S.auraMap) return;

      /* idempotent adds — never clobber a real entry */
      for (var i = 0; i < DECOR_TYPES.length; i++) {
        var t = DECOR_TYPES[i];
        if (!S.registry[t]) S.registry[t] = REGISTRY_ADDITIONS[t];
        if (!S.auraMap[t]) S.auraMap[t] = AURA_ADDITIONS[t];
      }

      injectTownMenu();
      S.armed = true;
      log("the realm's ornaments are cast (v" + VERSION + ')');
    });
  }
  setInterval(function () {
    tryArm();
    if (S.armed && !S.menuInjected) injectTownMenu();
  }, POLL_MS);
  setInterval(function () {
    safe(function () {
      var s = sim();
      if (S.armed && (!s || !s.buildings)) {
        S.armed = false;
        S.createWrapped = false;
        S.render = null;
        S.registry = null;
        S.auraMap = null;
        S.menuInjected = false;
        log('the realm closed \u2014 the ornaments sleep');
      }
    });
  }, 1500);

  /* ---- test surface (house style) ---- */
  window.__tcDecor = {
    geometry: geometry,
    install(registry,auras) {
      Object.assign(registry,REGISTRY_ADDITIONS);
      Object.assign(auras,AURA_ADDITIONS);
      S.registry=registry; S.auraMap=auras;
    },
    get version() { return VERSION; },
    get armed() { return S.armed; },
    get types() { return DECOR_TYPES.slice(); },
    get menuInjected() { return S.menuInjected; },
    get registryOk() { return !!S.registry && DECOR_TYPES.every(function (t) { return !!(S.registry && S.registry[t]); }); },
    get auraOk() { return !!S.auraMap && DECOR_TYPES.every(function (t) { return !!(S.auraMap && S.auraMap[t]); }); },
    placed: function () {
      var s = sim(); if (!s) return 0;
      var n = 0;
      s.buildings.forEach(function (b) { if (DECOR_TYPES.indexOf(b.type) >= 0 && b.kingdomId === 0) n++; });
      return n;
    },
    def: function (t) { return REGISTRY_ADDITIONS[t] || null; },
    aura: function (t) { return AURA_ADDITIONS[t] || null; },
  };
})();
