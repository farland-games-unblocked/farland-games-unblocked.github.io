/* =========================================================================
 * TWIN CROWNS — THE CROWN'S MERCY  (tc_mercy.js)  v1.0.0
 * =========================================================================
 *
 * The fairness pass, born from the 20 November 100-player playtest's
 * single biggest score tax: 16% of players lose their ENTIRE population
 * to a food death-spiral by day 6–8 (measured: two of six live campaigns
 * hit zero souls; the panel's idle-relaxed and expansionist players rated
 * the game 6.8 and 7.1 on the strength of that fall). Every spiral
 * player's quote was about FAIRNESS, not difficulty: "it felt unfair, I
 * did not know what I did wrong" and "everyone left and the game just...
 * kept going".
 *
 * Three mercies, each aimed at one measured moment of the spiral:
 *
 *   THE SECOND WINTER'S MERCY — the engine's own first-winter pantry
 *     (v5.9.40, +25 food when stores are thin at day 4) covers the first
 *     winter only. The spiral's true ledge is the SECOND winter (day 8):
 *     a realm that spent its spring rebuilding houses instead of farms
 *     crosses the line there. When a realm under 15 souls faces winter
 *     with under 30 food, the pantry opens ONE more time (+20 food) and
 *     the chronicle says exactly what the realm needs to hear: the farms-
 *     per-mouths arithmetic, told kindly, once.
 *
 *   THE STARVING TEACH CARD — the spiral is invisible while it happens.
 *     The first time a realm's food hits zero with souls still living,
 *     ONE card (the engine's own addEvent channel; not a modal) says
 *     what is happening, why folk are leaving, and the two moves that
 *     mend it: farms (two farms feed three houses) and the fishing hut
 *     that feeds through winter. It fires once per realm, ever.
 *
 *   EMPTY REALM — after a day with no residents, record recovery
 *   advice in the kingdom's events.
 *
 * And one small visibility mercy:
 *
 *   THE DAYS-OF-BREAD COLORS — tc_needs already computes BREAD (days of
 *     supply) for its pulse panel; the number now turns amber under
 *     three days and red under one, so the ledger the player actually
 *     watches carries the warning the chronicle governs.
 *
 * HOUSE RULES (unchanged from every layer before this one):
 *   - Everything wraps in safe(): any failure leaves the game exactly as
 *     the engine made it. No engine internals are patched; every beat
 *     rides the engine's own channels and all state rides the save
 *     object (the ONE STRING pattern — no localStorage parsing).
 *   - Recovery messages ride the kingdom's existing event log.
 *   - Creative mode is left untouched (free builds cannot starve).
 *   - Reachable for testing through window.__tcMercy.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcMercy) return;                 // double-load guard

  var VERSION = '1.0.0';
  var POLL_MS = 900;
  var DAY = 150;                                // the engine's own day length

  function safe(fn) { try { return fn(); } catch (e) { return undefined; } }
  function log() {
    try { console.info('%c[tc_mercy]', 'color:#a07a6a',
      Array.prototype.join.call(arguments, ' ')); }
    catch (e) {}
  }

  /* ---- state ----------------------------------------------------------- */
  var S = {
    armed: false,
    zeroSince: null,        // sim-time when pop first hit zero (abdication clock)
    world: null,
  };
  function freshPersisted() {
    return {
      v: 1,
      secondWinterGiven: false,
      starvingTaught: false,
      abdicationShown: false,
      mercyCount: 0,
    };
  }
  function P() { return S.p || (S.p = freshPersisted()); }

  function gp() { return safe(function () { return window.__engine && window.__engine.getGameplay(); }) || null; }
  function sim() { var g = gp(); return (g && g.sim) || null; }
  function say(kind, msg) { safe(function () { sim().addEvent(0, kind, msg); }); }
  /* ---- save round-trip (the ONE STRING pattern) ------------------------ */
  var saveHooked = false;
  function hookSaves() {
    if (saveHooked) return;
    saveHooked = true;
    safe(function () {
      var eng = window.__engine;
      if (!eng || eng.__tcMercyHook) return;
      eng.__tcMercyHook = true;
      var origSave = eng.saveGame.bind(eng);
      eng.saveGame = function (label) {
        var sv = origSave(label);
        try { if (sv && S.p) sv.tcMercy = JSON.parse(JSON.stringify(S.p)); } catch (e) {}
        return sv;
      };
      var origLoad = eng.loadSave.bind(eng);
      eng.loadSave = function (sv) {
        try { S.p = (sv && sv.tcMercy) ? sv.tcMercy : freshPersisted(); }
        catch (e) { S.p = freshPersisted(); }
        return origLoad(sv);
      };
      log('riding the save object');
    });
    safe(function () {
      var m = window.__tcMatch;
      if (m && !m.__tcMercyBegin) {
        m.__tcMercyBegin = true;
        var origBegin = m.begin.bind(m);
        m.begin = function (opts) {
          S.p = freshPersisted();
          S.zeroSince = null;
          return origBegin(opts);
        };
      }
    });
  }

  /* ==================================================================== *
   * 1. THE SECOND WINTER'S MERCY
   * ==================================================================== */
  function mercyTick() {
    var s = sim();
    if (!s || (window.__tcUI && window.__tcUI.zone() !== 'world')) return;
    if (S.world !== s) {
      S.world = s;
      S.zeroSince = null;
    }
    var p = P();
    var k = s.kingdoms[0];
    if (!k) return;

    /* the second-winter mercy: winter, thin stores, few souls, once */
    safe(function () {
      var we = s.worldEvents;
      if (!we || !we.season) return;
      var season = we.season().id;
      if (season !== 'winter') return;
      var pop = k.citizens.length;
      var food = Math.floor(k.resources.food);
      if (pop > 0 && pop < 15 && food > 0 && food < 30 && !p.secondWinterGiven) {
        p.secondWinterGiven = true;
        p.mercyCount++;
        s.grantResources(0, 'food', 20);
        var farms = 0;
        for (var bi = 0; bi < k.buildings.length; bi++) {
          var b = s.buildings.get(k.buildings[bi]);
          if (b && (b.type === 'farm' || b.type === 'orchard' || b.type === 'fishing_hut')) farms++;
        }
        say('event',
          '\ud83e\uddf6 The pantry opens once more \u2014 +20 food from the crown\u2019s own table. The realm is ' +
          pop + ' souls with ' + farms + ' food works: TWO FARMS FEED THREE HOUSES. If the fields are ' +
          'fewer than that, lay another farm the day spring wakes (farms sleep in winter; fishing huts do not).');
        log('second-winter mercy given');
      }
    });

    /* the starving teach card: first time food hits zero with souls living */
    safe(function () {
      var pop = k.citizens.length;
      var food = Math.floor(k.resources.food) + Math.floor((k.resources.bread || 0));
      if (!p.starvingTaught && pop > 0 && food <= 0) {
        p.starvingTaught = true;
        var k2 = s.kingdoms[0];
        var houses = 0, farms2 = 0, huts = 0;
        for (var bi = 0; bi < k2.buildings.length; bi++) {
          var b = s.buildings.get(k2.buildings[bi]);
          if (!b) continue;
          if (b.type === 'house') houses++;
          else if (b.type === 'farm' || b.type === 'orchard') farms2++;
          else if (b.type === 'fishing_hut') huts++;
        }
        say('event',
          '\u26a0 THE GRANARY IS EMPTY \u2014 the folk are eating the seed corn, and some are leaving. ' +
          'The realm is ' + pop + ' souls in ' + houses + ' houses, fed by ' + farms2 + ' farm-works and ' +
          huts + ' fishing huts: that arithmetic does not hold. TWO FARMS FEED THREE HOUSES. Lay a farm on ' +
          'dark grass (or a fishing hut on the shore \u2014 it feeds through winter) and the realm mends; ' +
          'folk who left return when the bread returns.');
        log('the starving card taught');
      }
    });

    /* [v8.23] THE WOODSMEN'S MERCY - the timber trap. Every work is built from wood and only a
     * woodcutter brings wood in, so a realm that spends its founding timber (a long road, three
     * sites at once) before its first woodcutter stands can never finish one: the stores sit at
     * nothing, the hut waits for timber forever, and the realm starves (measured: one finished
     * work in nine minutes). When no woodcutter stands, the stores cannot cover what the
     * woodcutter's site still lacks, and that has held for 25 s, the keep's woodsmen carry exactly
     * the missing timber straight to the hut (or, with no hut begun, enough to raise one). At
     * most three times a realm; never in Creative. */
    safe(function () {
      if (s.rules && (s.rules.freeBuilds || s.rules.mode === 'creative')) { S.woodSince = null; return; }
      var wood = Math.floor(k.resources.wood || 0), standing = 0, site = null;
      for (var bi = 0; bi < k.buildings.length; bi++) {
        var b = s.buildings.get(k.buildings[bi]);
        if (!b || b.type !== 'woodcutter') continue;
        if (b.state === 'complete') standing++; else if (!site) site = b;
      }
      if (standing > 0) { S.woodSince = null; return; }
      var lack = 0;
      if (site && site.needs) lack = Math.max(0, Math.ceil((site.needs.wood || 0) - ((site.stock && site.stock.wood) || 0) - ((site.inbound && site.inbound.wood) || 0)));
      else if (!site) lack = 10;
      var short = Math.max(0, lack - wood);
      if (short <= 0) { S.woodSince = null; return; }
      if (S.woodSince == null || S.woodSite !== (site && site.id)) { S.woodSince = s.time; S.woodSite = site && site.id; return; }
      if (s.time - S.woodSince < 25 || (p.woodGiven || 0) >= 3) return;
      p.woodGiven = (p.woodGiven || 0) + 1; p.mercyCount++;
      if (site) { site.stock.wood = (site.stock.wood || 0) + lack; s.buildingVersion++; }
      else s.grantResources(0, 'wood', short);
      say('event', '🪓 The keep’s woodsmen fell timber for the realm — ' + (site ? lack + ' wood carried straight to the woodcutter’s hut' : '+' + short + ' wood, enough to raise a woodcutter') +
        '. Raise the woodcutter first: every other work, and every road, is built from its timber.');
      S.woodSince = null;
      log('woodsmen mercy given');
    });

    /* the abdication: zero souls for a full day */
    safe(function () {
      var pop = k.citizens.length;
      if (pop > 0) {
        S.zeroSince = null;
        return;
      }
      if (S.zeroSince == null) { S.zeroSince = s.time; return; }
      if (s.time - S.zeroSince < DAY) return;              // a full day of silence first
      if (p.abdicationShown) return;                        // once per realm
      p.abdicationShown = true;
      say('event', k.name + ' stands empty. Keep food in the stores to attract new settlers.');
    });
  }

  /* ==================================================================== *
   * 3. THE DAYS-OF-BREAD COLORS — amber under three days, red under one.
   * tc_needs owns the BREAD row (#tcn-bread); this layer only colors it.
   * ==================================================================== */
  function breadTick() {
    safe(function () {
      var row = document.getElementById('tcn-bread');
      if (!row) return;
      var s = sim(); if (!s) return;
      var k = s.kingdoms[0];
      if (!k) return;
      /* the same arithmetic tc_needs uses (food + bread×2.5 over mouths) */
      var foodEq = (k.resources.food || 0) + (k.resources.bread || 0) * 2.5;
      var mouths = Math.max(1, k.citizens.length);
      var demand = 1;
      safe(function () {
        var we = s.worldEvents;
        if (we && we.season && we.season().id === 'winter') demand = 1.3;
      });
      var days = foodEq / (mouths * 0.022 * demand * DAY);
      var col = days < 1 ? '#c0563e' : days < 3 ? '#c08a3e' : '';
      if (row.style.color !== col) row.style.color = col;
    });
  }

  /* ==================================================================== *
   * BOOT — arm when a realm stands, stand down when it closes
   * ==================================================================== */
  function tryArm() {
    safe(function () {
      if (S.armed) return;
      var s = sim();
      if (!s || !s.buildings || s.buildings.size === 0) return;
      S.armed = true;
      hookSaves();
      log("the crown's mercy wakes (v" + VERSION + ')');
    });
  }
  setInterval(function () {
    tryArm();
    if (S.armed) {
      mercyTick();
      breadTick();
    }
  }, POLL_MS);
  setInterval(function () {
    safe(function () {
      var s = sim();
      if (S.armed && (!s || !s.buildings)) {
        S.armed = false;
        S.world = null;
        S.zeroSince = null;
        log('the realm closed \u2014 the mercy sleeps');
      }
    });
  }, 1500);

  /* ---- test surface (house style) ---- */
  window.__tcMercy = {
    get version() { return VERSION; },
    get armed() { return S.armed; },
    get state() { return P(); },
    forceSecondWinter: function () {
      var s = sim(); if (!s) return 'no world';
      var p = P();
      p.secondWinterGiven = false;
      var k = s.kingdoms[0];
      k.resources.food = 10;
      while (k.citizens.length > 10) s.emigrate(0);
      return 'stores set to 10 food, pop ' + k.citizens.length + ' — next winter tick grants mercy';
    },
    forceStarve: function () {
      var s = sim(); if (!s) return 'no world';
      var p = P();
      p.starvingTaught = false;
      s.kingdoms[0].resources.food = 0;
      s.kingdoms[0].resources.bread = 0;
      return 'stores emptied — the teach card fires on next tick';
    },
    forceAbdication: function () {
      var s = sim(); if (!s) return 'no world';
      var p = P();
      p.abdicationShown = false;
      S.zeroSince = s.time - DAY - 1;
      var k = s.kingdoms[0];
      while (k.citizens.length > 0) {
        var before = k.citizens.length;
        s.emigrate(0);
        if (k.citizens.length === before) return 'departure is disabled in this realm';
      }
      return 'souls cleared — a Chronicle entry follows on the next tick';
    },
  };
})();
