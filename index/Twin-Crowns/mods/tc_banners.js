/* =========================================================================
 * TWIN CROWNS — THE QUIET VILLAGE  (tc_banners.js)  v1.0.0
 * =========================================================================
 *
 * THE USER'S WORD: "remove the banners of the village structures — the
 * manor, the town hall and the like — but NEVER the castle's, and never
 * the banners of anything connected to war."
 *
 * WHERE BANNERS COME FROM. The engine's renderer raises a cloth banner
 * for a building only when BOTH are true:
 *   1. the building's GEOMETRY RECIPE registers a flag pole (addPole),
 *   2. the building's DEFINITION carries flag: true in the registry.
 * Exactly five definitions carry the flag: the castle (keep), the manor,
 * the town hall, the church and the bank. Of these:
 *   - the CASTLE is the seat of the crown — its banners STAY (the user's
 *     own word: "the castle needs to have banners");
 *   - the BANK is a war-category work in the engine's own build menu
 *     (barracks, archery range, shipyard, bank) — its banner STAYs;
 *   - the MANOR, the TOWN HALL and the CHURCH are village works — their
 *     banners GO.
 * The walls mod's own towers (wall towers, gates, gatehouses) fly the
 * kingdom's colours as defence works — untouched here.
 *
 * HOW THE REMOVAL WORKS (no engine file is edited):
 *   1. the registry definitions of the three village works have their
 *      `flag` field cleared, so no cloth is ever raised for them again —
 *      new buildings AND restored saves alike;
 *   2. standing buildings are re-raised by a buildingVersion bump (the
 *      engine's own resync rebuilds every entry through createEntry,
 *      which now finds no flag on the three types);
 *   3. a watcher hides any cloth that somehow survives (a renderer that
 *      was patched before this mod, an exotic load path) — the flag
 *      meshes of the three types are plucked out of their entries and
 *      hidden, the engine's update loop never sees them again.
 *
 * The banner RODS the recipes build (the town hall's porch rod, the
 * church's spire cross, the manor's pediment staff) remain as quiet
 * architectural finials — the CLOTH is what spoke of kingdoms at war,
 * and the cloth is what goes.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcBanners) return;                      // double-load guard

  var QUIET_TYPES = ['manor', 'townhall', 'church'];
  var state = {
    booted: false,
    appliedToSim: null,                                 // sim whose registry we quieted
    lastRenderer: null,
    hidden: 0,                                          // cloth meshes plucked (diagnostics)
  };

  /* the registry leak — the same trick the walls mod uses: a probe key the
   * registry lacks, so the prototype getter captures the registry itself */
  function leakRegistry(sim) {
    var captured = null;
    var key = '__tcBannerProbe__';
    try {
      Object.defineProperty(Object.prototype, key, {
        get: function () { if (captured === null) captured = this; return undefined; },
        configurable: true, enumerable: false,
      });
      try { sim.canPlace(key, 0, 70, 70, 0); } catch (err) {}
    } finally {
      try { delete Object.prototype[key]; } catch (err) {}
    }
    return captured;
  }

  /* clear the flag field on the three village definitions. Idempotent:
   * returns true when at least one def actually changed. */
  function quietRegistry(reg) {
    var changed = false;
    if (!reg) return false;
    for (var i = 0; i < QUIET_TYPES.length; i++) {
      var def = reg[QUIET_TYPES[i]];
      if (def && def.flag) {
        def.flag = false;
        changed = true;
      }
    }
    return changed;
  }

  /* belt and braces: hide any cloth already standing on the three types —
   * entries raised before this mod's patch, or by an exotic load path that
   * skipped the registry read. The meshes stay in the scene graph (the
   * engine owns disposal) but invisible, detached from the wind loop's
   * visible set. */
  function hideStandingCloth(render, sim) {
    if (!render || !render.entries) return 0;
    var n = 0;
    render.entries.forEach(function (entry, id) {
      var b = entry.building || (sim && sim.buildings && sim.buildings.get(id));
      if (!b || QUIET_TYPES.indexOf(b.type) === -1) return;
      var flags = entry.flags;
      if (!flags || !flags.length) return;
      for (var i = 0; i < flags.length; i++) {
        var f = flags[i];
        if (f && f.visible !== false) { f.visible = false; n++; }
      }
    });
    return n;
  }

  function ensurePatched() {
    var engine = window.__engine;
    if (!engine || typeof engine.getGameplay !== 'function') return;
    var gp = engine.getGameplay && engine.getGameplay();
    if (!gp || !gp.sim) return;

    var sim = gp.sim;
    if (state.appliedToSim !== sim) {
      var reg = leakRegistry(sim);
      if (!reg) return;                                 // try again next tick
      quietRegistry(reg);
      state.appliedToSim = sim;
      /* re-raise every standing building: the resync runs each entry
       * through createEntry, which now finds no flag on the three types.
       * (If the renderer has not caught up yet, the watcher below still
       * hides the old cloth the first time it sees the renderer.) */
      try { if (typeof sim.buildingVersion === 'number') sim.buildingVersion++; } catch (err) {}
    }

    var render = gp.buildingRender;
    if (render && render !== state.lastRenderer) {
      state.lastRenderer = render;
    }
    if (render) {
      var hidden = hideStandingCloth(render, sim);
      if (hidden) state.hidden += hidden;
    }
    state.booted = true;
  }

  /* the boot pace: fast until the first patch lands, then the same
   * relaxed 600ms walk every other layer uses — a handful of property
   * reads once patched, nothing the realm ever feels */
  (function pace() {
    var iv = setInterval(function () {
      ensurePatched();
      if (state.booted) { clearInterval(iv); setInterval(ensurePatched, 600); }
    }, 150);
  })();
  window.addEventListener('load', ensurePatched);

  /* debug / test seam */
  window.__tcBanners = {
    get version() { return '1.0.0'; },
    get booted() { return state.booted; },
    get quietTypes() { return QUIET_TYPES.slice(); },
    get hiddenCloth() { return state.hidden; },
    get registryQuieted() { return !!state.appliedToSim; },
    /* live probe for the QA harness: does the given type's def still carry
     * a flag? (castle and bank must answer true forever) */
    defHasFlag: function (type) {
      var gp = window.__engine && window.__engine.getGameplay && window.__engine.getGameplay();
      if (!gp || !gp.sim) return null;
      var reg = leakRegistry(gp.sim);
      return !!(reg && reg[type] && reg[type].flag);
    },
    /* live probe: cloth meshes currently visible on a type's entries */
    visibleCloth: function (type) {
      var gp = window.__engine && window.__engine.getGameplay && window.__engine.getGameplay();
      if (!gp || !gp.buildingRender || !gp.buildingRender.entries) return null;
      var n = 0;
      gp.buildingRender.entries.forEach(function (entry, id) {
        var b = entry.building || (gp.sim.buildings && gp.sim.buildings.get(id));
        if (!b || b.type !== type) return;
        (entry.flags || []).forEach(function (f) { if (f && f.visible !== false) n++; });
      });
      return n;
    },
  };
})();
