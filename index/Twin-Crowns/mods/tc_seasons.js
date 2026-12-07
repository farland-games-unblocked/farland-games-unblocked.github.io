/* =========================================================================
 * TWIN CROWNS — THE LIVING REALM  (tc_seasons.js)  v1.0.0
 * =========================================================================
 *
 * The fun-of-peace layer, born from the 19 November playtest's clearest
 * finding: the first hour is structurally QUIET. The quest chain ends
 * around day 8, the trials wake at day 13–24, and between them the realm
 * merely grows — every one of ten simulated players reported the same
 * "mid-hour lull". Yet the engine already SIMULATES a living world: four
 * seasons turn every four days (winter cuts farms to 45% and raises
 * appetite 30%), merchant ships call at ports, settlers arrive, harvests
 * land, and the town's spirits rise and fall. None of it speaks. This
 * layer makes the world TALK — and gives the crown small, gentle things
 * to DO in the calm, without a single interruption:
 *
 *   THE TURNING YEAR — every season flip is named in the chronicle with a
 *     line of atmosphere (the engine's own addEvent channel; no new UI).
 *     Spring's return after a winter survived is a small celebration
 *     (the engine's own confetti burst). The first spring ALSO teaches
 *     the year's shape: "four days, four seasons, and winter always
 *     returns — keep the granary deep".
 *
 *   THE FIRST WINTER — winter's bite is real (farms ×0.45, appetite
 *     ×1.30) but arrives unannounced on day 4, ten minutes into a new
 *     realm, before any player has a granary. The first winter now gets
 *     its own teaching beat when it lands: what it does, that the
 *     stores will dip, that farms sleep but fishing huts still fish and
 *     the bakers still bake, and that spring is ONE day away. If the
 *     stores are thin (< 40 food), a one-time gift of the king's own
 *     pantry (25 food) keeps the first winter a lesson, not a famine.
 *
 *   THE COURT OF THE CROWN — the missing interactivity, shaped by the
 *     engine's own hard rule ("THE QUIET REALM": nothing with two
 *     options may interrupt the hand — the engine retired its own
 *     crisis cards for exactly that sin). So the court does NOT
 *     interrupt: every few days a small matter waits on the realm's
 *     rail — a parchment chip, always visible, never modal, no timer
 *     ticking on screen. Grant it or decline it at leisure; either way
 *     the realm answers (small stores, a spirit lift or a small scar,
 *     sometimes a named folk gift: a wandering troupe that lifts the
 *     town, a woodcutter's gift, a merchant's early call). Six authored
 *     matters, each with real-but-gentle consequences, chosen to fit
 *     the realm's actual state (a realm without a quarry is not offered
 *     stone matters).
 *
 *   THE REALM'S MOMENTS — every 5 souls and every 5 works the realm
 *     passes a named threshold (5 souls: "Five hearths burn"; 10 souls:
 *     "A true village"; 20 works: "A working town"...). Each is a
 *     chronicle beat; every second one carries the engine's own
 *     confetti burst. The count-up of a growing realm becomes the
 *     reward loop the calm stretches lacked.
 *
 *   THE WELCOME WAGON — the first settlers of a realm arrive by name
 *     ("Marta the weaver and her boy arrive at the keep — the realm is
 *     7 souls strong"). The engine fires settler-arrived silently; the
 *     first three arrivals of a realm are named and welcomed, turning
 *     population growth — the core progression — into a moment.
 *
 * HOUSE RULES (unchanged from every layer before this one):
 *   - Everything wraps in safe(): any failure leaves the game exactly
 *     as the engine made it. No engine internals are patched; every
 *     beat rides the engine's own channels (addEvent, renderEvents,
 *     the toast bridge) and every state rides the save object itself
 *     (the v5.13 ONE STRING pattern — no localStorage parsing).
 *   - Nothing interrupts: no modal, no clock, no forced choice. The
 *     court chip is a DOM sibling like tc_fixes' key, click-optional.
 *   - The Quiet Realm rule is honoured: the court matters are patient
 *     petitions, never crises with countdowns.
 *   - Creative mode is left untouched (moments and seasons still speak
 *     — they are atmosphere, not challenge).
 *   - Reachable for testing through window.__tcSeasons.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcSeasons) return;                 // double-load guard

  var VERSION = '1.2.0';
  var POLL_MS = 900;
  var DAY = 150;                                  // the engine's own day length

  function safe(fn) { try { return fn(); } catch (e) { return undefined; } }
  function esc(t) {
    return String(t == null ? '' : t).replace(/[&<>"']/g,
      function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function log() {
    try { console.info('%c[tc_seasons]', 'color:#7aa06a',
      Array.prototype.join.call(arguments, ' ')); }
    catch (e) {}
  }

  /* ---- state, riding the save object (v5.13 ONE STRING pattern) -------- */
  var S = {
    armed: false,
    lastSeason: null,
    lastDay: -1,
    chip: null, chipTimer: null,
  };
  /* persisted on the save object as save.tcSeasons */
  function freshPersisted() {
    return {
      v: 1,
      seasonsSeen: 0,
      wintersSeen: 0,
      firstWinterTaught: false,
      firstSpringTaught: false,
      popMoment: 0,          // last passed population threshold
      worksMoment: 0,        // last passed works threshold
      settlersWelcomed: 0,   // named welcomes given (first 3 only)
      firstHarvestNamed: false,
      harvestBurstAt: null,
      heartsMomentDone: false,
      courtDone: {},         // matter id -> true (granted or declined)
      courtNextAt: null,     // sim time of next court matter
      courtActive: null,     // { id, ... } while a matter waits on the rail
      pantryGiven: false,
      rareDone: {},          // rare event id -> true (once per realm)
      royalVisitAt: null,    // scheduled sim-time
      buriedRuinAt: null,    // scheduled sim-time
    };
  }
  function P() { return S.p || (S.p = freshPersisted()); }

  /* ---- engine shortcuts ------------------------------------------------ */
  function gp() { return safe(function () { return window.__engine && window.__engine.getGameplay(); }) || null; }
  function sim() { var g = gp(); return (g && g.sim) || null; }
  function say(kind, msg) {
    safe(function () { sim().addEvent(0, kind, msg); });
  }
  function burst(msg) {
    safe(function () {
      var s = sim();
      var c = s.castlePos(0);
      s.renderEvents.push({ type: 'quest-claimed', kingdomId: 0, x: c.x, z: c.z, label: msg || '\u2726' });
    });
  }

  /* ==================================================================== *
   * SAVE ROUND-TRIP — ride the engine's own save object
   * ==================================================================== */
  var saveHooked = false;
  function hookSaves() {
    if (saveHooked) return;
    saveHooked = true;
    safe(function () {
      var eng = window.__engine;
      if (!eng || eng.__tcSeasonsHook) return;
      eng.__tcSeasonsHook = true;
      var origSave = eng.saveGame.bind(eng);
      eng.saveGame = function (label) {
        var sv = origSave(label);
        try {
          if (sv && S.p) sv.tcSeasons = JSON.parse(JSON.stringify(S.p));
        } catch (e) {}
        return sv;
      };
      var origLoad = eng.loadSave.bind(eng);
      eng.loadSave = function (sv) {
        try {
          S.p = (sv && sv.tcSeasons) ? sv.tcSeasons : freshPersisted();
        } catch (e) { S.p = freshPersisted(); }
        return origLoad(sv);
      };
      log('riding the save object');
    });
    /* a fresh world (begin) gets fresh state too */
    safe(function () {
      var m = window.__tcMatch;
      if (m && !m.__tcSeasonsBegin) {
        m.__tcSeasonsBegin = true;
        var origBegin = m.begin.bind(m);
        m.begin = function (opts) {
          S.p = freshPersisted();
          S.lastSeason = null; S.lastDay = -1;
          removeChip();
          return origBegin(opts);
        };
      }
    });
  }

  /* ==================================================================== *
   * 1. THE TURNING YEAR — season flips, named
   * ==================================================================== */
  var SEASON_LINES = {
    spring: [
      'The ice loosens its hold — SPRING returns. Fields wake, the planting begins, and every farm works a fifth again.',
    ],
    summer: [
      'SUMMER settles over the realm — long light, heavy harvests, and the folk eat well but thirst more.',
    ],
    autumn: [
      'AUTUMN gilds the island — the year\u2019s richest harvest is at hand. Fill the granary; the quiet season follows.',
    ],
    winter: [
      'WINTER comes off the sea — the fields sleep and the hearths burn double. The granary carries the realm until spring.',
    ],
  };
  function seasonTick() {
    var s = sim(); if (!s || !s.worldEvents || !s.worldEvents.season) return;
    var season = s.worldEvents.season().id;
    if (season === S.lastSeason) return;
    var flipped = S.lastSeason != null;
    S.lastSeason = season;
    var p = P();
    p.seasonsSeen++;
    if (!flipped) { log('season observed:', season); return; }  // boot observation, not a flip

    if (season === 'spring') {
      var first = !p.firstSpringTaught;
      p.firstSpringTaught = true;
      if (p.wintersSeen > 0) {
        say('event', first
          ? '\u2740 Spring returns \u2014 the first winter is weathered. THE YEAR TURNS EVERY FOUR DAYS: four seasons, and winter always comes back. Keep the granary deep by autumn, and winter becomes a rest, not a famine.'
          : '\u2740 Spring returns \u2014 the realm breathes again. The fields wake.');
        burst('Spring!');
      } else {
        say('event', SEASON_LINES.spring[0]);
      }
    } else if (season === 'winter') {
      p.wintersSeen++;
      firstWinter(p);
    } else {
      say('event', SEASON_LINES[season][0]);
    }
  }

  /* ==================================================================== *
   * 2. THE FIRST WINTER — the teach moment + the king's pantry
   * ==================================================================== */
  function firstWinter(p) {
    var s = sim(); if (!s) return;
    var k = s.kingdoms[0];
    var food = k ? Math.floor(k.resources.food) : 0;
    var lines = [];
    lines.push('\u2744 WINTER \u2014 the first frost of the realm. For one full day the fields sleep (farms \u00d70.45) and the folk eat a third more (\u00d71.30).');
    lines.push('Fishing huts still fish, bakers still bake, and SPRING IS ONE DAY AWAY \u2014 the dip you see is the winter, not a failing realm.');
    if (food < 40 && !p.pantryGiven) {
      p.pantryGiven = true;
      safe(function () {
        s.grantResources(0, 'food', 25);
      });
      lines.push('The stores were thin, so the keep\u2019s own pantry opens: +25 food from the crown\u2019s table. Next autumn, fill the granary first.');
    } else if (food < 40) {
      lines.push('The stores are thin \u2014 ride the day, and let the bakers work.');
    } else {
      lines.push('The granary holds ' + food + ' food \u2014 this winter is a rest, not a trial.');
    }
    p.firstWinterTaught = true;
    say('event', lines.join(' '));
  }

  /* ==================================================================== *
   * 3. THE COURT OF THE CROWN — patient matters on the rail
   * ==================================================================== */
  /* Each matter: { id, icon, title, body, grant: {label, hint, fn}, decline: {label, hint, fn},
   * fit(p, s) — may the realm be offered this? } Consequences are gentle by design. */
  var MATTERS = [
    {
      id: 'troupe',
      icon: '\ud83c\udfad',
      title: 'A wandering troupe',
      body: 'Players and singers ask leave to camp in the square through the evening. The folk would love it; the watch would rather they moved on.',
      fit: function (s) { return s.kingdoms[0].citizens.length >= 8; },
      grant: { label: 'Let them play', hint: 'Spirits lift all evening; they pass the hat for the crown', fn: function (s) {
        safe(function () { s.pushEventMods('the troupe plays', { work: 1.06 }); setTimeout(function () { safe(function () { s.clearEventMods('the troupe plays'); }); }, 60000); });
        safe(function () { s.grantResources(0, 'gold', 12); });
        return 'The square fills with music and laughter \u2014 the hat yields 12 gold for the crown.';
      } },
      decline: { label: 'Move them along', hint: 'A quiet night; the folk shrug', fn: function () {
        return 'The troupe moves on into the dusk. The town is quiet \u2014 some say too quiet.';
      } },
    },
    {
      id: 'woodcutter-gift',
      icon: '\ud83e\ude93',
      title: 'The woodcutter\u2019s pride',
      body: 'The woodcutters ask for a fresh axe head each \u2014 a small cost to the stores, and the timber would flow a little freer.',
      fit: function (s) { return s.kingdoms[0].resources.wood >= 30; },
      grant: { label: 'Buy the axes', hint: '\u221220 wood now; timber works faster for a day', fn: function (s) {
        var k = s.kingdoms[0];
        if (k.resources.wood < 20) return 'The stores were too thin by evening \u2014 the axes wait.';
        k.resources.wood -= 20;
        safe(function () { s.pushEventMods('sharp axes', { work: 1.08 }); setTimeout(function () { safe(function () { s.clearEventMods('sharp axes'); }); }, 90000); });
        return 'Fresh steel bites the trunks \u2014 the timber flows freer all day (\u221220 wood spent).';
      } },
      decline: { label: 'Not this season', hint: 'The old axes do', fn: function () {
        return 'The woodcutters nod and shoulder the old axes. The work goes on.';
      } },
    },
    {
      id: 'merchant-early',
      icon: '\u26f5',
      title: 'A merchant\u2019s letter',
      body: 'A merchant writes ahead: he will call at the quay with grain, if the crown will promise a fair price in gold.',
      fit: function (s) { return s.kingdoms[0].resources.gold >= 15; },
      grant: { label: 'Promise the gold', hint: '\u221215 gold now; +40 food when his ship docks', fn: function (s) {
        var k = s.kingdoms[0];
        if (k.resources.gold < 15) return 'The gold was spent by the time his ship raised sail.';
        k.resources.gold -= 15;
        safe(function () { s.grantResources(0, 'food', 40); });
        return 'His ship docks with the morning tide \u2014 forty food lands at the quay.';
      } },
      decline: { label: 'Send regrets', hint: 'The stores feed our own', fn: function () {
        return 'The letter goes back with the tide. The merchant will call again, another season.';
      } },
    },
    {
      id: 'family-plea',
      icon: '\ud83c\udfe0',
      title: 'A family at the gate',
      body: 'A family of four asks to settle \u2014 a mason, a baker, and two strong children. The houses are few; the welcome could be warm.',
      fit: function (s) {
        var k = s.kingdoms[0];
        return k.citizens.length >= 6 && k.resources.food >= 60;
      },
      grant: { label: 'Welcome them', hint: '+4 souls, \u221230 food from the welcome feast', fn: function (s) {
        var k = s.kingdoms[0];
        if (k.resources.food < 30) return 'The feast could not be laid \u2014 the family shelters elsewhere tonight.';
        k.resources.food -= 30;
        safe(function () {
          /* settle them at any house with room (the engine's own path) */
          var k = s.kingdoms[0];
          var home = null;
          for (var bi = 0; bi < k.buildings.length && !home; bi++) {
            var b = s.buildings.get(k.buildings[bi]);
            if (b && b.type === 'house' && b.state === 'complete') home = b;
          }
          if (!home) home = s.buildings.get(k.buildings[0]);
          for (var i = 0; i < 4 && home; i++) {
            var cit = s.spawnCitizen(0, home);
            if (cit) s.renderEvents.push({ type: 'settler-arrived', citizenId: cit.id });
          }
        });
        return 'A fire is lit and bread is broken \u2014 four souls join the realm (\u221230 food).';
      } },
      decline: { label: 'The realm is full', hint: 'They pass on; no harm done', fn: function () {
        return 'The family takes the coast road south. Perhaps they return when the town is grander.';
      } },
    },
    {
      id: 'baker-oath',
      icon: '\ud83c\udf5e',
      title: 'The bakers\u2019 oath',
      body: 'The bakers propose an oath: bake through every night, so no hearth in the realm ever wants bread.',
      fit: function (s) { return s.kingdoms[0].resources.food >= 80; },
      grant: { label: 'Swear them to it', hint: 'The realm eats easier; bakers\u2019 ovens eat a little more', fn: function (s) {
        safe(function () { s.pushEventMods('the bakers\u2019 oath', { foodDemand: 0.94 }); setTimeout(function () { safe(function () { s.clearEventMods('the bakers\u2019 oath'); }); }, 120000); });
        return 'The ovens glow through the night \u2014 the folk eat easier for two days.';
      } },
      decline: { label: 'Let them rest', hint: 'Bread enough as it is', fn: function () {
        return 'The bakers smile, blow the flour from their hands, and rest.';
      } },
    },
    {
      id: 'shepherd-dog',
      icon: '\ud83d\udc15',
      title: 'The shepherd\u2019s dog',
      body: 'A shepherd offers her finest bitch to the realm \u2014 a herd dog, sharp as winter. The flock would flourish; the dog eats from the stores.',
      fit: function (s) { return s.kingdoms[0].resources.food >= 45; },
      grant: { label: 'Take the dog', hint: '\u221215 food; farms work a little better for two days', fn: function (s) {
        var k = s.kingdoms[0];
        if (k.resources.food < 15) return 'The stores were bare by morning \u2014 the shepherd moves on.';
        k.resources.food -= 15;
        safe(function () { s.pushEventMods('a fine herd dog', { farmGrowth: 1.06 }); setTimeout(function () { safe(function () { s.clearEventMods('a fine herd dog'); }); }, 150000); });
        return 'The dog works the folds like a whip \u2014 the flocks and fields do better for days.';
      } },
      decline: { label: 'We have no flocks', hint: 'The shepherd keeps her', fn: function () {
        return 'The shepherd whistles; the dog falls in behind. They take the hill road north.';
      } },
    },
    {
      id: 'bellfounder',
      icon: '\ud83d\udd14',
      title: 'The bellfounder\u2019s offer',
      body: 'A bellfounder passes with bronze to spare: a bell for the realm, cast today, rung at every feast hereafter. His price is gold.',
      fit: function (s) { return s.kingdoms[0].resources.gold >= 20; },
      grant: { label: 'Cast the bell', hint: '\u221220 gold; spirits lift every feast day to come', fn: function (s) {
        var k = s.kingdoms[0];
        if (k.resources.gold < 20) return 'The bronze went to another town \u2014 the bellfounder\u2019s cart rolls on.';
        k.resources.gold -= 20;
        safe(function () { s.pushEventMods('the great bell', { work: 1.03 }); setTimeout(function () { safe(function () { s.clearEventMods('the great bell'); }); }, 180000); });
        return 'The bell is cast at dusk and hung by dark \u2014 its voice will ring over every feast from tonight.';
      } },
      decline: { label: 'Not this year', hint: 'Bronze is dear', fn: function () {
        return 'The bellfounder nods \u2014 bells keep, he says, and so does bronze. He will pass again.';
      } },
    },
    {
      id: 'pilgrims',
      icon: '\ud83d\ude4b',
      title: 'Pilgrims at the bridge',
      body: 'A dozen pilgrims ask shelter for a night \u2014 they walk the coast road to the holy isle and carry nothing but faith and hunger.',
      fit: function (s) { return s.kingdoms[0].resources.food >= 50; },
      grant: { label: 'Feed and shelter them', hint: '\u221220 food; the folk\u2019s spirits rise with the giving', fn: function (s) {
        var k = s.kingdoms[0];
        if (k.resources.food < 20) return 'There was not bread enough \u2014 the pilgrims bless the realm anyway and walk on.';
        k.resources.food -= 20;
        safe(function () { s.pushEventMods('the pilgrims\u2019 blessing', { immigration: 1.25 }); setTimeout(function () { safe(function () { s.clearEventMods('the pilgrims\u2019 blessing'); }); }, 150000); });
        return 'The pilgrims sleep in the square and sing at dawn \u2014 word of the realm\u2019s kindness travels the coast road.';
      } },
      decline: { label: 'The stores are ours', hint: 'They pass on unhindered', fn: function () {
        return 'The pilgrims cross the bridge at dusk. No curse follows them \u2014 only the road.';
      } },
    },
    {
      id: 'almoner',
      icon: '\ud83e\uded1',
      title: 'The almoner\u2019s rounds',
      body: 'The crown\u2019s almoner proposes a round of the poorest hearths \u2014 bread and small coin from the treasury, and the realm\u2019s worst-off fed for a week.',
      fit: function (s) { return s.kingdoms[0].resources.gold >= 10 && s.kingdoms[0].citizens.length >= 10; },
      grant: { label: 'Open the almonry', hint: '\u221210 gold; the spirits of the poor lift', fn: function (s) {
        var k = s.kingdoms[0];
        if (k.resources.gold < 10) return 'The treasury was bare \u2014 the almoner bows and goes.';
        k.resources.gold -= 10;
        safe(function () { s.pushEventMods('the almonry opens', { foodDemand: 0.96 }); setTimeout(function () { safe(function () { s.clearEventMods('the almonry opens'); }); }, 150000); });
        return 'Bread and coin reach the poorest hearths \u2014 the whole town stands a little taller.';
      } },
      decline: { label: 'Another time', hint: 'The coin stays coffered', fn: function () {
        return 'The almoner closes his ledger. The poor hearths keep their patience.';
      } },
    },
    {
      id: 'falconer',
      icon: '\ud83e\udd85',
      title: 'The falconer\u2019s cast',
      body: 'A falconer offers to fly her birds over the realm\u2019s fields \u2014 hawks at the sparrows means more grain in every sheaf.',
      fit: function (s) { return s.kingdoms[0].citizens.length >= 12; },
      grant: { label: 'Let the hawks fly', hint: 'The fields keep more of their grain', fn: function (s) {
        safe(function () { s.pushEventMods('hawks over the fields', { farmGrowth: 1.08 }); setTimeout(function () { safe(function () { s.clearEventMods('hawks over the fields'); }); }, 150000); });
        return 'The hawks turn slow circles over the fields \u2014 the sparrows scatter, and the sheaves come in heavier.';
      } },
      decline: { label: 'The sky is free', hint: 'The falconer moves on', fn: function () {
        return 'The falconer hooded her birds and took the coast road. The sparrows keep the sky.';
      } },
    },
    {
      id: 'market-day',
      icon: '\ud83c\udf6f',
      title: 'A market day',
      body: 'The traders propose a market day in the square \u2014 stalls, sweets for the children, and the realm\u2019s surplus sold at festival prices.',
      fit: function (s) { var k = s.kingdoms[0]; return k.citizens.length >= 10 && k.resources.wood >= 20; },
      grant: { label: 'Proclaim the market', hint: '\u221215 wood for the stalls; gold and spirits both rise', fn: function (s) {
        var k = s.kingdoms[0];
        if (k.resources.wood < 15) return 'There was no timber for stalls \u2014 the market waits for another day.';
        k.resources.wood -= 15;
        safe(function () { s.grantResources(0, 'gold', 15); });
        safe(function () { s.pushEventMods('market day', { work: 1.05 }); setTimeout(function () { safe(function () { s.clearEventMods('market day'); }); }, 120000); });
        return 'The square fills with stalls and sugar-smoke \u2014 the realm takes 15 gold and an afternoon of joy.';
      } },
      decline: { label: 'Keep the peace', hint: 'The traders pack up', fn: function () {
        return 'The traders shrug, fold their awnings, and take the road to Gildenhall.';
      } },
    },
    {
      id: 'stone-road',
      icon: '\ud83e\udebf',
      title: 'The masons\u2019 road',
      body: 'The masons offer to bed the main road in stone \u2014 the walkers would fly along it, for a price in cut stone.',
      fit: function (s) { return (s.kingdoms[0].resources.stone || 0) >= 10; },
      grant: { label: 'Lay the stone', hint: '\u221210 stone; everyone walks faster for a day', fn: function (s) {
        var k = s.kingdoms[0];
        if ((k.resources.stone || 0) < 10) return 'The stone ran short \u2014 the masons keep their offer.';
        k.resources.stone -= 10;
        safe(function () { s.pushEventMods('a stone-bed road', { work: 1.05 }); setTimeout(function () { safe(function () { s.clearEventMods('a stone-bed road'); }); }, 120000); });
        return 'The main way gleams with new stone \u2014 the whole realm walks quicker for a day.';
      } },
      decline: { label: 'Keep the stone', hint: 'Walls before roads', fn: function () {
        return 'The masons shrug \u2014 stone enough for walls, they say, and go back to them.';
      } },
    },
    /* ---- COURT SEASON TWO (v1.2.0) — the 20 Nov playtest asked for MORE of
     * the court (25 wishes, the #2 want in the game) and for teaching the two
     * unseen mechanics (the granary, the trading port). Eighteen new matters. */
    {
      id: 'census-taker',
      icon: '\ud83d\udcd1',
      title: 'The census taker',
      body: 'A clerk of the crown proposes a counting of souls and hearths \u2014 a day\u2019s nuisance, and the realm\u2019s true size known to its ruler.',
      fit: function (s) { return s.kingdoms[0].citizens.length >= 8; },
      grant: { label: 'Count the realm', hint: 'The chronicle names your true strength', fn: function (s) {
        var k = s.kingdoms[0];
        var houses = 0, farms = 0;
        for (var bi = 0; bi < k.buildings.length; bi++) {
          var b = s.buildings.get(k.buildings[bi]);
          if (!b) continue;
          if (b.type === 'house') houses++;
          if (b.type === 'farm' || b.type === 'orchard' || b.type === 'fishing_hut') farms++;
        }
        return 'The count is taken: ' + k.citizens.length + ' souls in ' + houses + ' houses, fed by ' + farms + ' food works. (Two farms feed three houses \u2014 the count keeps the balance honest.)';
      } },
      decline: { label: 'We know our folk', hint: 'No counting today', fn: function () {
        return 'The clerk packs his ledger. The realm knows its own, says the crown.';
      } },
    },
    {
      id: 'harvest-fair',
      icon: '\ud83c\udfaa',
      title: 'The harvest fair',
      body: 'The traders and the town both ask leave for a harvest fair \u2014 three days of stalls and contests. The stores dip; the spirits soar.',
      fit: function (s) { var k = s.kingdoms[0]; return k.citizens.length >= 12 && k.resources.food >= 60; },
      grant: { label: 'Proclaim the fair', hint: '\u221225 food; spirits lift for two days', fn: function (s) {
        var k = s.kingdoms[0];
        if (k.resources.food < 25) return 'The stores were too thin for feasting \u2014 the fair waits for a fatter year.';
        k.resources.food -= 25;
        safe(function () { s.pushEventMods('the harvest fair', { work: 1.07 }); setTimeout(function () { safe(function () { s.clearEventMods('the harvest fair'); }); }, 150000); });
        return 'Stalls line the square and the pies win ribbons \u2014 three days the realm will remember (\u221225 food).';
      } },
      decline: { label: 'The stores are for winter', hint: 'Prudent, if grey', fn: function () {
        return 'The fair is cancelled. The granary thanks the crown; the children do not.';
      } },
    },
    {
      id: 'wandering-knight',
      icon: '\ud83d\udee1\ufe0f',
      title: 'A wandering knight',
      body: 'A knight errant asks lodging at the keep \u2014 her sword is for hire, her tales are free, and her manners are better than her armour.',
      fit: function (s) { return s.kingdoms[0].citizens.length >= 10; },
      grant: { label: 'Give her the guest room', hint: 'Her tales lift spirits; her watch keeps the night', fn: function (s) {
        safe(function () { s.pushEventMods('the knight\u2019s tales', { work: 1.04 }); setTimeout(function () { safe(function () { s.clearEventMods('the knight\u2019s tales'); }); }, 120000); });
        return 'She sleeps in the guest room and stands the dawn watch \u2014 the town feels safer with a knight at the table.';
      } },
      decline: { label: 'The keep is small', hint: 'She rides on', fn: function () {
        return 'She bows from the saddle and takes the coast road. Her tale of your realm will be short, she says.';
      } },
    },
    {
      id: 'beekeeper',
      icon: '\ud83d\udc1d',
      title: 'The beekeeper\u2019s hives',
      body: 'A beekeeper offers to set her hives at the realm\u2019s field edges \u2014 the bees work the blossoms, and every orchard nearby yields a little more.',
      fit: function (s) { var k = s.kingdoms[0]; return k.citizens.length >= 10 && k.resources.wood >= 15; },
      grant: { label: 'Set the hives', hint: '\u221212 wood for the skeps; farms grow better for days', fn: function (s) {
        var k = s.kingdoms[0];
        if (k.resources.wood < 12) return 'There was no spare timber for the skeps \u2014 the beekeeper moves on.';
        k.resources.wood -= 12;
        safe(function () { s.pushEventMods('bees at the blossoms', { farmGrowth: 1.07 }); setTimeout(function () { safe(function () { s.clearEventMods('bees at the blossoms'); }); }, 180000); });
        return 'The skeps stand at the field edges and the orchards hum \u2014 the harvest will be the sweeter for it.';
      } },
      decline: { label: 'The folk fear stings', hint: 'She takes her bees elsewhere', fn: function () {
        return 'The beekeeper loads her skeps. Somewhere else\u2019s orchards will hum.';
      } },
    },
    {
      id: 'glassblower',
      icon: '\ud83e\uddf0',
      title: 'The glassblower\u2019s offer',
      body: 'A glassblower offers panes for the chapel windows \u2014 light the colour of the sea, for a price in gold and a place in the chronicle.',
      fit: function (s) { return s.kingdoms[0].resources.gold >= 25; },
      grant: { label: 'Commission the glass', hint: '\u221225 gold; spirits lift wherever folk gather', fn: function (s) {
        var k = s.kingdoms[0];
        if (k.resources.gold < 25) return 'The gold ran short \u2014 the glassblower\u2019s furnace cools.';
        k.resources.gold -= 25;
        safe(function () { s.pushEventMods('sea-coloured glass', { work: 1.05 }); setTimeout(function () { safe(function () { s.clearEventMods('sea-coloured glass'); }); }, 180000); });
        return 'The panes go in and the morning light comes through green and gold \u2014 the whole town stands taller.';
      } },
      decline: { label: 'Plain glass serves', hint: 'Gold kept for the walls', fn: function () {
        return 'The glassblower packs her pipes. Plain light is still light, says the crown.';
      } },
    },
    {
      id: 'twins-quarrel',
      icon: '\u2696\ufe0f',
      title: 'The twins\u2019 quarrel',
      body: 'Two miller brothers quarrel over the water-rights of the stream \u2014 each has a case, each has a temper, and the whole lane is taking sides.',
      fit: function (s) { return s.kingdoms[0].citizens.length >= 10; },
      grant: { label: 'Judge it fairly', hint: 'One small scar, one small gift \u2014 the lane calms', fn: function (s) {
        safe(function () { s.pushEventMods('the water-rights settled', { work: 1.03 }); setTimeout(function () { safe(function () { s.clearEventMods('the water-rights settled'); }); }, 90000); });
        return 'The crown splits the water by hours and the brothers by pride \u2014 half the lane grumbles, the whole lane calms.';
      } },
      decline: { label: 'Let them settle it', hint: 'They will, eventually', fn: function () {
        return 'The crown stays out of it. By autumn the brothers share a mill again \u2014 neither will say who yielded.';
      } },
    },
    {
      id: 'mapmaker',
      icon: '\ud83d\uddfa\ufe0f',
      title: 'The mapmaker\u2019s survey',
      body: 'A mapmaker offers to chart the island\u2019s far corners \u2014 every stream and hill named, for a fee and the fame of the map\u2019s margins.',
      fit: function (s) { return s.kingdoms[0].resources.gold >= 18; },
      grant: { label: 'Fund the survey', hint: '\u221218 gold; travellers find the realm more easily', fn: function (s) {
        var k = s.kingdoms[0];
        if (k.resources.gold < 18) return 'The treasury could not fund the survey \u2014 the mapmaker folds his tables.';
        k.resources.gold -= 18;
        safe(function () { s.pushEventMods('a charted island', { immigration: 1.2 }); setTimeout(function () { safe(function () { s.clearEventMods('a charted island'); }); }, 180000); });
        return 'The survey takes a season and the map is beautiful \u2014 folk find their way here from far along the coast.';
      } },
      decline: { label: 'We know our island', hint: 'The corners keep their quiet', fn: function () {
        return 'The mapmaker shrugs \u2014 the best corners are the uncharted ones, he admits, and moves on.';
      } },
    },
    {
      id: 'old-soldier',
      icon: '\ud83c\udff1',
      title: 'The old soldier',
      body: 'A grey-haired veteran of the mainland wars asks for a cottage and a small plot \u2014 he asks nothing else, but the boys follow him to the yard to learn the spear.',
      fit: function (s) { return s.kingdoms[0].citizens.length >= 14; },
      grant: { label: 'Welcome the veteran', hint: 'The realm steadies \u2014 and someday, its host will remember him', fn: function (s) {
        safe(function () { s.pushEventMods('the veteran\u2019s yard', { work: 1.04 }); setTimeout(function () { safe(function () { s.clearEventMods('the veteran\u2019s yard'); }); }, 210000); });
        return 'He takes the cottage at the lane\u2019s end and drills the boys at dawn \u2014 the realm stands a little straighter. (The day fleets sail, this yard will matter.)';
      } },
      decline: { label: 'No soldiers here', hint: 'Peace, while it lasts', fn: function () {
        return 'He nods slowly \u2014 peace is the better garrison, he allows, and takes the road.';
      } },
    },
    {
      id: 'granary-warden',
      icon: '\ud83c\udfed',
      title: 'The granary warden\u2019s plea',
      body: 'The keeper of the stores asks for a proper granary \u2014 the harvest spoils in the open sheds, and winter is only two seasons off.',
      fit: function (s) { var k = s.kingdoms[0]; return k.citizens.length >= 9 && !countType(s, 'granary'); },
      grant: { label: 'He\u2019s right \u2014 build it', hint: 'The Food tab, Village era: +260 food, +180 bread', fn: function () {
        return 'The warden bows. A GRANARY (Food tab, Village era) holds 260 more food and 180 more bread \u2014 build it this season and the autumn will not be wasted.';
      } },
      decline: { label: 'The sheds will do', hint: 'For now', fn: function () {
        return 'The warden bows lower. The sheds will do, he agrees, until the first hard winter.';
      } },
    },
    {
      id: 'harbour-master',
      icon: '\u2693',
      title: 'The harbour master\u2019s dream',
      body: 'A retired harbour master dreams of a trading port for the realm \u2014 \u201cgranaries fill and overflow,\u201d he says, \u201cports turn the overflow into gold.\u201d',
      fit: function (s) { var k = s.kingdoms[0]; return k.citizens.length >= 12 && !countType(s, 'port'); },
      grant: { label: 'Hear him out', hint: 'The Industry tab: a quay facing open water', fn: function () {
        return 'He sketches the quay on the back of a bill: a TRADING PORT (Industry tab) sells your surplus for gold automatically \u2014 the merchant reads the stores and pays fair.';
      } },
      decline: { label: 'We are farmers, not traders', hint: 'The sea keeps its silver', fn: function () {
        return 'The harbour master folds his sketch. The sea will keep its silver a while longer.';
      } },
    },
    {
      id: 'gift-to-gildenhall',
      icon: '\ud83c\udf81',
      title: 'A gift for Gildenhall',
      body: 'The court asks: shall we send a gift across the water \u2014 salt, timber and a kind word \u2014 to the rival crown? Peace is cheap at the price.',
      fit: function (s) { var k = s.kingdoms[0]; return k.citizens.length >= 12 && (k.resources.wood >= 20 || k.resources.gold >= 12); },
      grant: { label: 'Send the gift', hint: '\u221215 wood or \u221210 gold; the rival\u2019s gaze softens', fn: function (s) {
        var k = s.kingdoms[0];
        if (k.resources.wood >= 15) k.resources.wood -= 15;
        else if (k.resources.gold >= 10) k.resources.gold -= 10;
        else return 'By evening there was nothing spare to send \u2014 the gift waits on a fatter store.';
        return 'The boat crosses at dawn with its ribboned crates \u2014 and returns with a courteous letter. The sea feels a degree warmer.';
      } },
      decline: { label: 'They are the rival', hint: 'The crown keeps its gifts', fn: function () {
        return 'The gift stays home. Across the water, Gildenhall\u2019s bells ring as always.';
      } },
    },
    {
      id: 'trade-pact',
      icon: '\ud83e\uddf1',
      title: 'A trade pact proposed',
      body: 'A Gildenhall envoy proposes a season\u2019s trade pact \u2014 their grain against your timber, sealed before witnesses at the bridge.',
      fit: function (s) { var k = s.kingdoms[0]; return k.citizens.length >= 15 && (k.resources.gold >= 10 || k.resources.wood >= 25); },
      grant: { label: 'Seal the pact', hint: '\u221210 gold or \u221220 wood now; merchants pay better for a season', fn: function (s) {
        var k = s.kingdoms[0];
        if (k.resources.gold >= 10) k.resources.gold -= 10;
        else if (k.resources.wood >= 20) k.resources.wood -= 20;
        else return 'The seal needs its wax and its wine \u2014 the pact waits on the treasury.';
        safe(function () { s.pushEventMods('the bridge pact', { tradePrice: 1.15 }); setTimeout(function () { safe(function () { s.clearEventMods('the bridge pact'); }); }, 240000); });
        return 'Witnesses watch the wax cool \u2014 for a season, the merchant pays a shade better at your quay.';
      } },
      decline: { label: 'No pacts with rivals', hint: 'The bridge stays quiet', fn: function () {
        return 'The envoy bows and recrosses the bridge. There will be other seasons, and other pacts.';
      } },
    },
    {
      id: 'royal-marriage',
      icon: '\ud83d\udc90',
      title: 'A wedding across the water',
      body: 'A cousin of the Gildenhall crown has fallen for your realm\u2019s finest singer \u2014 a wedding is proposed, and half the coast would come to dance.',
      fit: function (s) { var k = s.kingdoms[0]; return k.citizens.length >= 20 && k.resources.gold >= 30; },
      grant: { label: 'Proclaim the wedding', hint: '\u221230 gold for the feast; a season of joy and new faces', fn: function (s) {
        var k = s.kingdoms[0];
        if (k.resources.gold < 30) return 'A wedding of two crowns cannot be done on bread alone \u2014 the treasury says no.';
        k.resources.gold -= 30;
        safe(function () { s.pushEventMods('the wedding year', { immigration: 1.35 }); setTimeout(function () { safe(function () { s.clearEventMods('the wedding year'); }); }, 240000); });
        return 'The bells ring across both harbours \u2014 the coast dances, and folk speak of nothing else. New faces are already on the boats.';
      } },
      decline: { label: 'Our singer stays', hint: 'The heart keeps its own counsel', fn: function () {
        return 'The singer keeps the town\u2019s square and its evenings. Gildenhall\u2019s cousin writes one sad letter, then no more.';
      } },
    },
    {
      id: 'sheep-drive',
      icon: '\ud83d\udc11',
      title: 'The hill shepherd\u2019s drive',
      body: 'A hill shepherd drives forty sheep through the realm to the southern market \u2014 he offers a ram and two ewes in thanks for the passage.',
      fit: function (s) { return s.kingdoms[0].citizens.length >= 8; },
      grant: { label: 'Take the flock\u2019s thanks', hint: '+25 food; the lanes smell of wool for a day', fn: function (s) {
        safe(function () { s.grantResources(0, 'food', 25); });
        return 'The ram and his ewes crop the common \u2014 mutton and wool for the stores (+25 food).';
      } },
      decline: { label: 'Pass on, shepherd', hint: 'The common stays cropped short', fn: function () {
        return 'The flock flows through like a grey river and is gone south by dusk.';
      } },
    },
    {
      id: 'well-diggers',
      icon: '\ud83d\udcb1',
      title: 'The well-diggers\u2019 rounds',
      body: 'A crew of well-diggers offers a stone well for the square \u2014 cleaner water than the stream, and the fires fight better for it.',
      fit: function (s) { var k = s.kingdoms[0]; return k.citizens.length >= 10 && (k.resources.stone || 0) >= 8; },
      grant: { label: 'Dig the well', hint: '\u22128 stone; the town works easier for a day', fn: function (s) {
        var k = s.kingdoms[0];
        if ((k.resources.stone || 0) < 8) return 'The stone ran short \u2014 the crew moves on to the next town.';
        k.resources.stone -= 8;
        safe(function () { s.pushEventMods('a well in the square', { work: 1.05 }); setTimeout(function () { safe(function () { s.clearEventMods('a well in the square'); }); }, 120000); });
        return 'The well goes down to sweet water and the square gets its crown of stone \u2014 the whole town drinks better.';
      } },
      decline: { label: 'The stream serves', hint: 'The crew digs elsewhere', fn: function () {
        return 'The well-diggers shoulder their tools. Another town gets its sweet water.';
      } },
    },
    {
      id: 'midwife',
      icon: '\ud83d\udc76',
      title: 'The midwife\u2019s fee',
      body: 'The realm\u2019s midwife asks a small retainer \u2014 her work is at all hours and all weathers, and the town\u2019s youngest are her fee\u2019s proof.',
      fit: function (s) { var k = s.kingdoms[0]; return k.citizens.length >= 12 && k.resources.gold >= 8; },
      grant: { label: 'Pay the retainer', hint: '\u22128 gold; the young families flourish', fn: function (s) {
        var k = s.kingdoms[0];
        if (k.resources.gold < 8) return 'The treasury was empty \u2014 the midwife keeps her rounds anyway, as she always has.';
        k.resources.gold -= 8;
        safe(function () { s.pushEventMods('the midwife\u2019s rounds', { immigration: 1.15 }); setTimeout(function () { safe(function () { s.clearEventMods('the midwife\u2019s rounds'); }); }, 180000); });
        return 'She pins the coin to her shawl and takes the hill path \u2014 word of well-kept mothers travels fast.';
      } },
      decline: { label: 'The town will thank her', hint: 'In kind, as ever', fn: function () {
        return 'The midwife waves the talk away \u2014 the town\u2019s thanks has always been bread and boots, and it will do.';
      } },
    },
    {
      id: 'clockmaker',
      icon: '\u23f0',
      title: 'The clockmaker\u2019s tower',
      body: 'A clockmaker offers a tower clock for the keep \u2014 the realm would keep one hour together, for a price in gold and a season of scaffolding.',
      fit: function (s) { return s.kingdoms[0].resources.gold >= 35 && s.kingdoms[0].citizens.length >= 16; },
      grant: { label: 'Raise the clock', hint: '\u221235 gold; the whole realm keeps better time', fn: function (s) {
        var k = s.kingdoms[0];
        if (k.resources.gold < 35) return 'The gold fell short \u2014 the clockmaker\u2019s crate stays nailed.';
        k.resources.gold -= 35;
        safe(function () { s.pushEventMods('the tower clock', { work: 1.08 }); setTimeout(function () { safe(function () { s.clearEventMods('the tower clock'); }); }, 240000); });
        return 'At noon the whole town hears the first strike \u2014 and somehow, everyone\u2019s day runs truer from that hour.';
      } },
      decline: { label: 'The sun tells time', hint: 'It always has', fn: function () {
        return 'The clockmaker smiles \u2014 the sun is the older clock, he allows, and takes his crates to Gildenhall.';
      } },
    },
    {
      id: 'singers-visit',
      icon: '\ud83c\udfb6',
      title: 'The choir of the holy isle',
      body: 'The choir of the holy isle asks to sing the autumn vespers here \u2014 their voices, the town says, make the walls seem taller.',
      fit: function (s) { return s.kingdoms[0].citizens.length >= 14; },
      grant: { label: 'Let them sing', hint: 'An evening the town will talk of for years', fn: function (s) {
        safe(function () { s.pushEventMods('vespers in the square', { work: 1.05 }); setTimeout(function () { safe(function () { s.clearEventMods('vespers in the square'); }); }, 120000); });
        return 'They sing as the light goes gold, and the whole town stands still for it \u2014 even the gulls seem to listen.';
      } },
      decline: { label: 'Another autumn', hint: 'The isle keeps its choir', fn: function () {
        return 'The choir sings at home instead. The wind brings a little of it across the water, or the town imagines it does.';
      } },
    },
  ];
  /* count a kingdom's buildings of one type (court helpers) */
  function countType(s, type) {
    var k = s.kingdoms[0];
    var n = 0;
    for (var i = 0; i < k.buildings.length; i++) {
      var b = s.buildings.get(k.buildings[i]);
      if (b && b.type === type) n++;
    }
    return n;
  }

  /* ==================================================================== *
   * 3c. THE RARE EVENTS (court season two) — one-shot per realm, scheduled
   * once the realm can hold them, fired between the court's matters. The
   * playtest asked for "bigger rare events" (20 of 100 wishes).
   * ==================================================================== */
  function rareTick() {
    var s = sim(); if (!s) return;
    var p = P();
    var now = s.time;
    var k = s.kingdoms[0];
    if (!k) return;

    /* schedule: the royal visit once the realm has 12 souls and a chapel OR
     * the mood is high (day 6-10); the buried ruin once masons work (day 8-14) */
    if (p.royalVisitAt == null && k.citizens.length >= 12) {
      p.royalVisitAt = now + (6 + Math.floor(Math.random() * 4)) * DAY;
    }
    if (p.buriedRuinAt == null && k.citizens.length >= 14) {
      p.buriedRuinAt = now + (8 + Math.floor(Math.random() * 6)) * DAY;
    }

    /* THE ROYAL VISIT — a cousin of the crown tours the realm. Joy if the
     * folk are content; an awkward season if not. Either way: gold. */
    if (!p.rareDone['royal-visit'] && p.royalVisitAt != null && now >= p.royalVisitAt) {
      p.rareDone['royal-visit'] = true;
      var mood = (k.happiness != null) ? k.happiness : 0.5;
      if (mood >= 0.7) {
        safe(function () { s.grantResources(0, 'gold', 25); });
        safe(function () { s.pushEventMods('the royal visit', { immigration: 1.3 }); setTimeout(function () { safe(function () { s.clearEventMods('the royal visit'); }); }, 180000); });
        say('event', '\ud83d\udc8c THE ROYAL VISIT \u2014 a cousin of the crown tours the realm, and the town turns out in its best. Bells, banners, and a purse of 25 gold for the realm\u2019s keep. Word of a happy realm crosses the sea, and new faces come with the next tide.');
        burst('\ud83d\udc8c');
      } else {
        safe(function () { s.grantResources(0, 'gold', 10); });
        say('event', '\ud83d\udc8c THE ROYAL VISIT \u2014 a cousin of the crown comes, sees the lanes, and says little. The purse is lighter (10 gold) and so is the praise. The realm will do better, says the letter that follows, and it can.');
      }
      log('rare event: the royal visit');
    }

    /* THE BURIED RUIN — a digger strikes old stone. A one-time gold find and
     * a chronicle mystery that pays off when the fleets finally sail. */
    if (!p.rareDone['buried-ruin'] && p.buriedRuinAt != null && now >= p.buriedRuinAt) {
      p.rareDone['buried-ruin'] = true;
      safe(function () { s.grantResources(0, 'gold', 20); });
      say('event', '\u2699\ufe0f THE BURIED RUIN \u2014 a digger strikes old stone behind the hill: a wall older than the realm, a ring of bronze, and a door no one has opened. The crown takes the bronze (20 gold); the door is left sealed, and the old folk say it leads down to an ancient fleetyard. Perhaps, when ships of war are built again, someone will open it.');
      burst('\u2699\ufe0f');
      log('rare event: the buried ruin');
    }
  }

  function courtTick() {
    var s = sim(); if (!s) return;
    var p = P();
    var now = s.time;
    if (p.courtNextAt == null) { p.courtNextAt = now + 2.5 * DAY; return; }  // first matter at day ~2.5
    if (p.courtActive) {
      /* a matter already waits — but if the standing chip is STALE (a different
       * matter, from an interrupted cadence), swap it for the living one */
      if (S.chip && S.chip.dataset.matterId !== p.courtActive.id) { removeChip(); }
      ensureChip();
      return;
    }
    if (now < p.courtNextAt) return;
    /* pick a fitting matter not yet done */
    var open = MATTERS.filter(function (m) { return !p.courtDone[m.id] && m.fit(s); });
    if (!open.length) { p.courtNextAt = now + 1.5 * DAY; return; }
    var m = open[Math.floor(Math.random() * open.length)];
    p.courtActive = { id: m.id };
    say('event', m.icon + ' ' + m.title + ' \u2014 a matter waits on the rail. The court is patient; answer when you will.');
    ensureChip();
    log('court matter offered:', m.id);
  }

  /* ---- the rail chip: a parchment on the left rail, click-optional ---- */
  function ensureChip() {
    var s = sim(); if (!s) return;
    var p = P();
    if (!p.courtActive || S.chip) return;
    var m = MATTERS.find(function (x) { return x.id === p.courtActive.id; });
    if (!m) { p.courtActive = null; return; }
    safe(function () {
      /* [v6.1] ONE RAIL, ONE VOICE: the court chip (and the market-day
       * matter it carries) rides the shared rail (tc_rail.js) \u2014 the same
       * cold-steel recipe as every other card, never overlapping the
       * engine's panels, gone at the title. */
      var chip = window.__tcRail && window.__tcRail.claim('court');
      if (!chip) return;
      chip.dataset.matterId = m.id;
      chip.className = 'slot clickable';
      chip.innerHTML =
        '<div class="kicker">The Court Asks</div>' +
        '<div style="font-weight:bold;font-size:13px;margin-bottom:3px;color:#f3f7fd">' + m.icon + ' ' + esc(m.title) + '</div>' +
        '<div style="font-size:11px;color:#a8bacd">' + esc(m.body) + '</div>' +
        '<div style="margin-top:7px;font-size:10.5px;font-weight:bold;color:#e8c56a">CLICK \u2014 the court awaits</div>';
      chip.addEventListener('click', function () { openCourtCard(m); });
      S.chip = chip;
      if (window.__tcRail) window.__tcRail.show('court', true);
      log('court chip mounted on the rail');
    });
  }
  function removeChip() {
    if (window.__tcRail) window.__tcRail.release('court');
    S.chip = null;
  }

  function openCourtCard(m) {
    safe(function () {
      var card = document.createElement('div');
      card.id = 'tc-court-card';
      card.setAttribute('style',
        'position:fixed;inset:0;z-index:52;pointer-events:auto;display:flex;' +
        'align-items:center;justify-content:center;background:rgba(8,6,3,.55);');
      card.innerHTML =
        '<div style="max-width:430px;width:88%;padding:26px 30px;border-radius:14px;' +
        'background:linear-gradient(165deg,#f6ecd2,#ead9b2);color:#3a2f1d;' +
        'border:1px solid #b39a5e;box-shadow:0 18px 50px rgba(0,0,0,.5);font-family:Alegreya,\"TC Naskh\",Georgia,\"Times New Roman\",serif;">' +
        '<div style="font-size:22px;font-weight:bold;margin-bottom:4px">' + m.icon + ' ' + esc(m.title) + '</div>' +
        '<div style="font-size:14px;line-height:1.55;margin-bottom:18px">' + esc(m.body) + '</div>' +
        '<div id="tc-court-btns" style="display:flex;flex-direction:column;gap:10px"></div>' +
        '</div>';
      document.body.appendChild(card);
      var btns = card.querySelector('#tc-court-btns');
      function mkBtn(opt, granted) {
        var b = document.createElement('button');
        b.setAttribute('style',
          'text-align:left;padding:11px 14px;border-radius:9px;cursor:pointer;font-family:inherit;' +
          'font-size:13.5px;background:' + (granted ? '#5d7a44' : '#8a7a54') + ';color:#f6ecd2;border:1px solid rgba(0,0,0,.25);');
        b.innerHTML = '<b>' + esc(opt.label) + '</b><br><span style="font-size:11.5px;opacity:.85">' + esc(opt.hint) + '</span>';
        b.addEventListener('click', function () {
          var result = safe(function () { return opt.fn(sim()); }) || 'The matter settles itself.';
          var p = P();
          p.courtDone[m.id] = true;
          p.courtActive = null;
          p.courtNextAt = sim().time + (2.5 + Math.random() * 1.5) * DAY;
          removeChip();
          card.parentNode && card.parentNode.removeChild(card);
          say('event', m.icon + ' ' + result);
          if (granted) burst('\u2726');
          log('court matter resolved:', m.id, granted ? 'granted' : 'declined');
        });
        return b;
      }
      btns.appendChild(mkBtn(m.grant, true));
      btns.appendChild(mkBtn(m.decline, false));
      /* click outside dismisses back to the chip (never forced) */
      card.addEventListener('click', function (e) {
        if (e.target === card) { card.parentNode && card.parentNode.removeChild(card); }
      });
    });
  }

  /* ==================================================================== *
   * 3b. THE HARVEST NAMED — the autumn harvest is the year's biggest
   * moment of plenty; the engine reports it as bare text. This makes
   * the FIRST autumn harvest of a realm a named moment, and every
   * harvest over 150 food a small celebration (burst).
   * ==================================================================== */
  var harvestHooked = null;
  function hookHarvest() {
    safe(function () {
      var s = sim(); if (!s || !s.addEvent) return;
      if (harvestHooked === s && s.addEvent.__tcSeasonsHarvest) return;
      if (s.addEvent.__tcSeasonsHarvest) { harvestHooked = s; return; }
      var orig = s.addEvent;
      var fn = function (kid, kind, text) {
        try {
          if (kid === 0 && kind === 'harvest') {
            var m = /brought in (\d+) food/.exec(String(text));
            var amount = m ? parseInt(m[1], 10) : 0;
            var p = P();
            var we = s.worldEvents;
            var autumn = we && we.season ? we.season().id === 'autumn' : false;
            if (!p.firstHarvestNamed) {
              p.firstHarvestNamed = true;
              if (amount > 0) {
                text = '\ud83c\udf3e The first harvest \u2014 ' + amount + ' food comes in from the fields. THIS is the realm\u2019s engine: autumn feeds the winter, and winter always comes. Granary before grandeur.';
                burst('\ud83c\udf3e');
              }
            } else if (autumn && amount >= 150 && !p.harvestBurstAt) {
              p.harvestBurstAt = Math.floor(s.time / DAY);
              text = '\ud83c\udf3e The autumn harvest \u2014 ' + amount + ' food, the year\u2019s richest day. The granary swells.';
              burst('\ud83c\udf3e');
            } else if (p.harvestBurstAt != null && Math.floor(s.time / DAY) > p.harvestBurstAt) {
              p.harvestBurstAt = null;   // one burst per day at most
            }
          }
        } catch (e) {}
        return orig.apply(this, arguments);
      };
      fn.__tcSeasonsHarvest = true;
      s.addEvent = fn;
      harvestHooked = s;
    });
  }

  /* ==================================================================== *
   * 4. THE REALM'S MOMENTS — named thresholds
   * ==================================================================== */
  var POP_MOMENTS = [
    [5, 'Five hearths burn \u2014 the founding has taken root'],
    [10, 'Ten souls \u2014 a true village grows here now'],
    [15, 'Fifteen souls \u2014 the sound of children in the lanes'],
    [25, 'Twenty-five souls \u2014 the realm is a township in all but name'],
    [40, 'Forty souls \u2014 travellers speak of this place by name now'],
    [60, 'Sixty souls \u2014 a market town, alive from dawn bell to dusk'],
    [80, 'Eighty souls \u2014 the realm of the second crown is a city'],
    [100, 'One hundred souls \u2014 the chronicle will remember this day'],
  ];
  var WORKS_MOMENTS = [
    [5, 'Five works stand \u2014 the realm builds'],
    [8, 'Eight works \u2014 saw and hammer both find work'],
    [12, 'Twelve works \u2014 a working village'],
    [18, 'Eighteen works \u2014 the skyline of a town'],
    [25, 'Twenty-five works \u2014 masons and sawyers both are busy'],
    [35, 'Thirty-five works \u2014 a town of real weight'],
    [50, 'Fifty works \u2014 grandeur takes stone and time'],
  ];
  function momentsTick() {
    var s = sim(); if (!s) return;
    var p = P();
    var k = s.kingdoms[0];
    /* the hearts moment — the realm's mood first crosses four in five.
     * The engine keeps the town's mood on the kingdom itself (recomputed
     * live by recomputeHappiness); that value IS what the hearts veil paints. */
    if (!p.heartsMomentDone && k.citizens.length >= 8) {
      var mood = (k.happiness != null) ? k.happiness : null;
      if (mood != null && mood >= 0.8) {
        p.heartsMomentDone = true;
        say('event', '\u2764 The town sings \u2014 four souls in five are content. Press H to see it on the land: the green glow IS the realm\u2019s happiness.');
        burst('\u2764');
      }
    }
    var pop = k.citizens.length;
    var works = k.buildings.length;
    var popIdx = -1;
    for (var i = 0; i < POP_MOMENTS.length; i++) if (pop >= POP_MOMENTS[i][0]) popIdx = i;
    if (popIdx > p.popMoment) {
      var first = p.popMoment === 0 && popIdx === 0;
      p.popMoment = popIdx;
      say('event', '\u2726 ' + POP_MOMENTS[popIdx][1]);
      if (popIdx % 2 === 1) burst('\u2726');
      log('population moment', POP_MOMENTS[popIdx][0]);
    }
    var worksIdx = -1;
    for (var j = 0; j < WORKS_MOMENTS.length; j++) if (works >= WORKS_MOMENTS[j][0]) worksIdx = j;
    if (worksIdx > p.worksMoment) {
      p.worksMoment = worksIdx;
      say('event', '\u2726 ' + WORKS_MOMENTS[worksIdx][1]);
      if (worksIdx % 2 === 1) burst('\u2726');
      log('works moment', WORKS_MOMENTS[worksIdx][0]);
    }
  }

  /* ==================================================================== *
   * 5. THE WELCOME WAGON — named settlers for a young realm
   * ==================================================================== */
  var NAMES = ['Marta', 'Jon', 'Edda', 'Bran', 'Sela', 'Owin', 'Hild', 'Tam', 'Ruth', 'Aldis'];
  var ROLES = ['the weaver', 'the mason', 'the baker', 'the fisher', 'the cooper', 'the fletcher', 'the tanner', 'with her boy', 'and his daughter', 'the young smith'];
  var welcomeHooked = null;   // the sim object we last wrapped
  function hookWelcomes() {
    safe(function () {
      var s = sim(); if (!s || !s.addEvent) return;
      if (welcomeHooked === s && s.addEvent.__tcSeasonsWelcome) return;  // still ours
      if (s.addEvent.__tcSeasonsWelcome) { welcomeHooked = s; return; }  // already wrapped
      var orig = s.addEvent;
      var fn = function (kid, kind, text) {
        try {
          if (kid === 0 && kind === 'settler-arrived') {
            var p = P();
            if (p.settlersWelcomed < 3) {
              p.settlersWelcomed++;
              var name = NAMES[(p.settlersWelcomed - 1) * 3 % NAMES.length];
              var role = ROLES[(p.settlersWelcomed - 1) * 2 % ROLES.length];
              var pop = s.kingdoms[0].citizens.length;
              text = name + ' ' + role + ' arrives at the keep \u2014 the realm is ' + pop + ' souls strong';
            }
          }
        } catch (e) {}
        return orig.apply(this, arguments);
      };
      fn.__tcSeasonsWelcome = true;
      s.addEvent = fn;
      welcomeHooked = s;
      log('riding settler arrivals');
    });
  }

  /* ==================================================================== *
   * BOOT — arm when a realm stands, stand down when it closes
   * ==================================================================== */
  function tryArm() {
    safe(function () {
      if (S.armed) return;
      /* [v7.0.2] THE ONE MAP: the court arms only in a world that is ON
       * SCREEN — the engine's title-menu backdrop world (a living sim
       * with buildings) must never convene the court */
      var ui = window.__tcUI;
      if (ui && ui.zone() !== 'world') return;
      var s = sim();
      if (!s || !s.buildings || s.buildings.size === 0) return;
      S.armed = true;
      /* [v7.0.2] THE WORLD'S OWN: the court is armed against ONE world;
       * its seed is remembered so a world switched underneath retires
       * the court chip until it is re-armed in the world on screen */
      var ui = window.__tcUI;
      S.seed = ui ? ui.worldSeed() : null;
      hookSaves();
      hookWelcomes();
      seasonTick();      // observe the current season without a beat
      momentsTick();     // observe current thresholds without a beat
      log('the living realm wakes (v' + VERSION + ')');
    });
  }
  var bootIv = setInterval(function () {
    tryArm();
    if (S.armed) hookWelcomes();   /* the engine may rebuild the sim; re-ride */
    if (S.armed) hookHarvest();    /* same for the harvest beat */
    if (S.armed) {
      var s = sim();
      if (s) {
        var day = Math.floor(s.time / DAY);
        if (day !== S.lastDay) {
          S.lastDay = day;
          seasonTick();
        }
        courtTick();
        momentsTick();
        rareTick();
      }
    }
  }, POLL_MS);
  setInterval(function () {
    safe(function () {
      var s = sim();
      /* [v7.0.2] THE ONE MAP: the court sleeps when its world is not on
       * screen \u2014 the lobby, the title, or another world entirely */
      var ui = window.__tcUI;
      var offWorld = ui ? !ui.worldOwnsScreen(S.seed) : false;
      if (S.armed && (!s || !s.buildings || offWorld)) {
        S.armed = false; removeChip();
        log('the realm closed \u2014 the living realm sleeps');
      }
    });
  }, 1500);

  /* ---- test surface (house style) ---- */
  window.__tcSeasons = {
    get version() { return VERSION; },
    get armed() { return S.armed; },
    get state() { return P(); },
    forceSeasonBeat: function () { S.lastSeason = '__none'; seasonTick(); return 'season beat forced'; },
    forceMoment: function () { var p = P(); p.popMoment = -1; p.worksMoment = -1; momentsTick(); return 'moments forced'; },
    forceCourt: function () { var p = P(); p.courtNextAt = 0; p.courtActive = null; courtTick(); return p.courtActive ? 'matter offered: ' + p.courtActive.id : 'no fitting matter'; },
    resolve: function (granted) {
      var p = P(); if (!p.courtActive) return 'no active matter';
      var m = MATTERS.find(function (x) { return x.id === p.courtActive.id; });
      if (!m) return 'unknown matter';
      var opt = granted ? m.grant : m.decline;
      var r = safe(function () { return opt.fn(sim()); }) || 'settled';
      p.courtDone[m.id] = true; p.courtActive = null;
      p.courtNextAt = sim().time + 2 * DAY;
      removeChip();
      say('event', m.icon + ' ' + r);
      return 'resolved: ' + r;
    },
    matters: MATTERS.map(function (m) { return m.id; }),
    forceRare: function (which) {
      var p = P();
      if (which === 'royal') { p.rareDone['royal-visit'] = false; p.royalVisitAt = 0; rareTick(); return 'royal visit forced'; }
      if (which === 'ruin') { p.rareDone['buried-ruin'] = false; p.buriedRuinAt = 0; rareTick(); return 'buried ruin forced'; }
      return 'which? royal|ruin';
    },
    forceHarvest: function () {
      var s = sim(); if (!s) return 'no world';
      s.addEvent(0, 'harvest', 'Day X \u2014 the harvest brought in 160 food');
      return 'harvest beat forced';
    },
    forceHearts: function () {
      var p = P(); p.heartsMomentDone = false;
      var s = sim();
      var k = s.kingdoms[0];
      /* the town's mood lives on the kingdom (the engine's own field) */
      k.happiness = 0.85;
      momentsTick();
      return 'hearts moment forced (kingdom.happiness 0.85)';
    },
  };
})();
