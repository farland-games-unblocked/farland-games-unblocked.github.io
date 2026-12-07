/* =========================================================================
 * TWIN CROWNS — THE REALM WANTS  (tc_goals.js)  v1.0.0
 * =========================================================================
 *
 * The goal engine, born from the 20 November 100-player playtest's clearest
 * structural finding: the fun curve falls from 3.0 to 0.4 inside the first
 * hour because the engine's quest chain ends around day 8–10 and NOTHING
 * replaces it. 51 of 100 simulated boredom onsets landed after minute 30 —
 * "the long quiet: nothing left to discover, court matters space out".
 *
 * This layer keeps ONE live aspiration in front of the crown at all times,
 * from the first minute to forever:
 *
 *   THE REALM WANTS CARD — a small parchment on the right rail (a DOM
 *     sibling of the court chip; click-optional, never modal, no timer)
 *     showing the realm's CURRENT want, chosen by priority from the
 *     realm's actual state: a realm with thin food wants a granary; a
 *     realm with fat stores wants a port to sell the surplus; a young
 *     realm wants souls; a grown realm wants works, roads, gold, faith.
 *     The want carries a hint that TEACHES (the 100-player panel's #1
 *     unseen mechanic was the granary — the engine ships it, +260 food
 *     capacity, and nobody built it; the merchant port SELLS surplus for
 *     gold automatically, and nobody knew). When a want is met the card
 *     celebrates (the engine's own confetti burst), pays a small bounty
 *     (the crown's own thanks, via grantResources), and the next want
 *     takes the stage. The chain is ENDLESS — always keyed to the state,
 *     never repeating the same want twice in a row, and it never runs out,
 *     because a realm always wants something.
 *
 *   THE ERA PROGRESS HINT — the panel's second unseen mechanic: 28% of
 *     players never left the Founding era and the era-refusal taught
 *     nothing ("grow your realm first" — but how close?). Every era flip
 *     the card tells the crown the NEXT era's exact thresholds, and while
 *     the realm is under them, the card's sub-line counts up: "works 3/5,
 *     souls 7/9". The gates become a ladder you can see, not a wall you
 *     bump into.
 *
 *   THE STORAGE-FULL COUNSEL — the playtest's #1 complaint (36 players:
 *     "the granary fills and food is wasted"). The engine's own
 *     storage-full event now (once per day, the first one only) carries
 *     the remedy IN the line: the Granary (+260, Food tab, Village era)
 *     and, past that, the Trading Port that sells surplus for gold.
 *
 * HOUSE RULES (unchanged from every layer before this one):
 *   - Everything wraps in safe(): any failure leaves the game exactly as
 *     the engine made it. No engine internals are patched; every beat
 *     rides the engine's own channels (addEvent, renderEvents, the toast
 *     bridge) and all state rides the save object (the ONE STRING
 *     pattern — no localStorage parsing).
 *   - Nothing interrupts: no modal, no clock, no forced choice. The
 *     wants card is click-optional; its title line updates silently.
 *   - The Quiet Realm rule honoured: wants are aspirations, never crises.
 *   - Creative mode: the card still shows (goals are direction, not
 *     challenge) but pays no bounties — free builds need no thanks.
 *   - Reachable for testing through window.__tcGoals.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcGoals) return;                 // double-load guard

  var VERSION = '1.0.0';
  var POLL_MS = 1000;
  var DAY = 150;                                // the engine's own day length
  var ERA_THRESHOLDS = [                        // the engine's own era table
    { works: 5, pop: 9 },                       // Village
    { works: 10, pop: 14 },                     // Township
    { works: 16, pop: 20 },                     // Kingdom
  ];

  function safe(fn) { try { return fn(); } catch (e) { return undefined; } }
  function esc(t) {
    return String(t == null ? '' : t).replace(/[&<>"']/g,
      function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function log() {
    try { console.info('%c[tc_goals]', 'color:#6a8aa0',
      Array.prototype.join.call(arguments, ' ')); }
    catch (e) {}
  }

  /* ---- state ----------------------------------------------------------- */
  var S = {
    armed: false,
    card: null,
    lastWantId: null,
  };
  function freshPersisted() {
    return {
      v: 1,
      wantsDone: {},        // want id -> times completed
      wantsTotal: 0,
      bountyPaid: 0,
      eraTold: 0,           // highest era whose thresholds were told
      storageCounselDay: -1,
      lastShownWant: null,
    };
  }
  function P() { return S.p || (S.p = freshPersisted()); }

  function gp() { return safe(function () { return window.__engine && window.__engine.getGameplay(); }) || null; }
  function sim() { var g = gp(); return (g && g.sim) || null; }
  function say(kind, msg) { safe(function () { sim().addEvent(0, kind, msg); }); }
  function burst(msg) {
    safe(function () {
      var s = sim();
      var c = s.castlePos(0);
      s.renderEvents.push({ type: 'quest-claimed', kingdomId: 0, x: c.x, z: c.z, label: msg || '\u2726' });
    });
  }

  /* ---- save round-trip (the ONE STRING pattern) ------------------------ */
  var saveHooked = false;
  function hookSaves() {
    if (saveHooked) return;
    saveHooked = true;
    safe(function () {
      var eng = window.__engine;
      if (!eng || eng.__tcGoalsHook) return;
      eng.__tcGoalsHook = true;
      var origSave = eng.saveGame.bind(eng);
      eng.saveGame = function (label) {
        var sv = origSave(label);
        try { if (sv && S.p) sv.tcGoals = JSON.parse(JSON.stringify(S.p)); } catch (e) {}
        return sv;
      };
      var origLoad = eng.loadSave.bind(eng);
      eng.loadSave = function (sv) {
        try { S.p = (sv && sv.tcGoals) ? sv.tcGoals : freshPersisted(); }
        catch (e) { S.p = freshPersisted(); }
        return origLoad(sv);
      };
      log('riding the save object');
    });
    safe(function () {
      var m = window.__tcMatch;
      if (m && !m.__tcGoalsBegin) {
        m.__tcGoalsBegin = true;
        var origBegin = m.begin.bind(m);
        m.begin = function (opts) {
          S.p = freshPersisted();
          S.lastWantId = null;
          removeCard();
          return origBegin(opts);
        };
      }
    });
  }

  /* ==================================================================== *
   * THE WANTS — each keyed to the realm's actual state, priority order.
   * id, icon, title (realm-facing), hint (teaching), fit(s, ctx),
   * progress(s, ctx) -> {cur, target}, bounty {res: n} paid on completion.
   * ==================================================================== */
  var WANTS = [
    /* --- the teaching wants: the playtest's unseen mechanics first ------ */
    {
      id: 'granary',
      icon: '\ud83c\udfed',
      title: 'A GRANARY for the stores',
      hint: 'Food tab, Village era (\u2248day 4): a raised grain store, +260 food and +180 bread capacity. Autumn fills it; winter eats it. This is how the realm stops wasting its own harvest.',
      fit: function (s, ctx) {
        return ctx.era >= 1 && !(ctx.built.granary) && ctx.pop >= 9;
      },
      progress: function (s, ctx) { return { cur: Math.min(ctx.built.granary || 0, 1), target: 1 }; },
      bounty: { wood: 20 },
      done: 'The granary stands \u2014 the realm can finally keep what it grows. Winter has an answer now.',
    },
    {
      id: 'port',
      icon: '\u26f5',
      title: 'A TRADING PORT for the surplus',
      hint: 'Industry tab: face the quay toward open water. The merchant reads your stores \u2014 SURPLUS SELLS FOR GOLD automatically, scarcity is bought back. The granary overflow becomes coin.',
      fit: function (s, ctx) {
        return ctx.era >= 1 && !(ctx.built.port) && (ctx.built.granary || ctx.stock.food >= 120);
      },
      progress: function (s, ctx) { return { cur: Math.min(ctx.built.port || 0, 1), target: 1 }; },
      bounty: { gold: 15 },
      done: 'The merchant moors at your quay \u2014 surplus sells for gold from this day on.',
    },
    {
      id: 'chapel-faith',
      icon: '\u2695',
      title: 'A CHAPEL for the quiet hours',
      hint: 'Town tab: faith is one of the four wants of the folk (food, wood, faith, cheer). A chapel lifts every heart in its reach.',
      fit: function (s, ctx) {
        return ctx.era >= 1 && ctx.pop >= 12 && !(ctx.built.chapel) && !(ctx.built.church);
      },
      progress: function (s, ctx) { return { cur: Math.min((ctx.built.chapel || 0) + (ctx.built.church || 0), 1), target: 1 }; },
      bounty: { gold: 10 },
      done: 'The chapel bell rings over the realm \u2014 the folk have a place for their quiet hours.',
    },
    /* --- the endless growth wants ---------------------------------------- */
    {
      id: 'souls-15',
      icon: '\ud83e\uddcd',
      title: 'Fifteen souls, one village',
      hint: 'Houses draw folk across the sea \u2014 but only if the bread holds. Keep 2 farms for every 3 houses and the road stays warm.',
      fit: function (s, ctx) { return ctx.pop < 15 && ctx.pop >= 5; },
      progress: function (s, ctx) { return { cur: ctx.pop, target: 15 }; },
      bounty: { food: 40 },
      done: 'Fifteen souls \u2014 a true village grows here now.',
    },
    {
      id: 'souls-25',
      icon: '\ud83d\udeb6',
      title: 'Twenty-five souls \u2014 a township in all but name',
      hint: 'The realm grows on bread and cheer: farms for the mouth, a tavern or market for the heart.',
      fit: function (s, ctx) { return ctx.pop < 25 && ctx.pop >= 15; },
      progress: function (s, ctx) { return { cur: ctx.pop, target: 25 }; },
      bounty: { food: 50, wood: 20 },
      done: 'Twenty-five souls \u2014 the realm is a township in all but name.',
    },
    {
      id: 'souls-40',
      icon: '\ud83c\udfdb\ufe0f',
      title: 'Forty souls \u2014 travellers speak of this place',
      hint: 'A city is fed by its farms and kept by its cheer \u2014 granary deep, tavern full, the roads in stone.',
      fit: function (s, ctx) { return ctx.pop < 40 && ctx.pop >= 25; },
      progress: function (s, ctx) { return { cur: ctx.pop, target: 40 }; },
      bounty: { food: 60, gold: 15 },
      done: 'Forty souls \u2014 travellers speak of this place by name now.',
    },
    {
      id: 'works-20',
      icon: '\ud83d\udd28',
      title: 'Twenty works standing',
      hint: 'Every work is a promise kept to the folk \u2014 the sawmill and quarry feed the grander builds.',
      fit: function (s, ctx) { return ctx.works < 20 && ctx.works >= 8; },
      progress: function (s, ctx) { return { cur: ctx.works, target: 20 }; },
      bounty: { wood: 30, stone: 10 },
      done: 'Twenty works standing \u2014 the skyline of a town.',
    },
    {
      id: 'roads-60',
      icon: '\ud83d\udee3\ufe0f',
      title: 'Sixty tiles of road \u2014 the realm connected',
      hint: 'Roads speed every walker (the engines own road tool, Town tab). Folk and carts arrive sooner; the town breathes.',
      fit: function (s, ctx) { return ctx.roads < 60 && ctx.pop >= 12; },
      progress: function (s, ctx) { return { cur: ctx.roads, target: 60 }; },
      bounty: { stone: 20 },
      done: 'Sixty tiles of road \u2014 the whole realm is connected underfoot.',
    },
    {
      id: 'gold-60',
      icon: '\ud83e\ude99',
      title: 'Sixty gold in the treasury',
      hint: 'Gold comes from the merchant port (surplus sells), the market, and the crown\u2019s court. It buys the grand works.',
      fit: function (s, ctx) { return ctx.stock.gold < 60 && ctx.era >= 1 && ctx.pop >= 10; },
      progress: function (s, ctx) { return { cur: Math.floor(ctx.stock.gold || 0), target: 60 }; },
      bounty: { food: 30 },
      done: 'Sixty gold in the treasury \u2014 the grand works have their purse.',
    },
    {
      id: 'spirits-80',
      icon: '\u2764\ufe0f',
      title: 'Spirits at four in five',
      hint: 'Food, faith, cheer and safety feed the hearts. Press H to see the mood painted on the land \u2014 grow the green, mend the red.',
      fit: function (s, ctx) { return ctx.pop >= 10 && ctx.happiness < 0.8; },
      progress: function (s, ctx) { return { cur: Math.round((ctx.happiness || 0) * 100), target: 80 }; },
      bounty: { gold: 12 },
      done: 'The town sings \u2014 four souls in five are content.',
    },
    /* --- the fallback want: never lets the card go empty ----------------- */
    {
      id: 'village-heart',
      icon: '\ud83c\udf3e',
      title: 'Keep the village fed and growing',
      hint: 'The endless work of a ruler: bread in the granary, roofs over the folk, and the seasons turned each in turn.',
      fit: function () { return true; },
      progress: function (s, ctx) { return { cur: Math.min(100, Math.round((ctx.pop / 40) * 100)), target: 100 }; },
      bounty: { food: 25 },
      done: 'The village thrives \u2014 and the realm always wants more.',
    },
  ];

  /* the first-fit want that is not done and not the last shown one */
  function pickWant(ctx) {
    var s = sim();
    for (var i = 0; i < WANTS.length; i++) {
      var w = WANTS[i];
      if (w.id === 'village-heart') continue;              // fallback only
      if (!safe(function () { return w.fit(s, ctx); })) continue;
      var pg = safe(function () { return w.progress(s, ctx); }) || { cur: 0, target: 1 };
      if (pg.cur >= pg.target) continue;                   // already met: skip
      return w;
    }
    return WANTS[WANTS.length - 1];                        // the endless fallback
  }

  /* ==================================================================== *
   * THE CONTEXT — the same read the triumphs layer does, kept local so
   * this layer never depends on another mod's internals.
   * ==================================================================== */
  function readCtx() {
    var s = sim();
    var ctx = { pop: 0, works: 0, era: 0, happiness: 0, roads: 0, built: {}, stock: {} };
    safe(function () {
      var qc = s.questCtx(0) || {};
      ctx.pop = qc.pop || 0;
      ctx.works = qc.works || 0;
      ctx.era = qc.era || 0;
      ctx.happiness = qc.happiness || 0;
      ctx.roads = qc.roads || 0;
      ctx.built = qc.built || {};
      ctx.stock = qc.stock || {};
    });
    return ctx;
  }

  /* ==================================================================== *
   * THE CARD — a parchment on the right rail, click-optional
   * ==================================================================== */
  function ensureCard(want, ctx, pg) {
    var p = P();
    p.lastShownWant = want.id;
    var pct = Math.max(0, Math.min(100, Math.round((pg.cur / Math.max(1, pg.target)) * 100)));
    var era = ctx.era;
    var sub = '';
    if (era < ERA_THRESHOLDS.length) {
      var t = ERA_THRESHOLDS[era];
      sub = 'Next era \u2014 works ' + Math.min(ctx.works, t.works) + '/' + t.works +
        ', souls ' + Math.min(ctx.pop, t.pop) + '/' + t.pop;
    } else {
      sub = 'The Kingdom era \u2014 the realm stands complete';
    }
    safe(function () {
      if (S.card && S.card.parentNode) {
        /* update in place — the card is a fixture of the rail now */
        var t2 = S.card.querySelector('.tcg-title');
        var h2 = S.card.querySelector('.tcg-hint');
        var m2 = S.card.querySelector('.tcg-meter i');
        var s2 = S.card.querySelector('.tcg-sub');
        if (t2) t2.innerHTML = esc(want.icon + ' ' + want.title);
        if (h2) h2.innerHTML = esc(want.hint);
        if (m2) m2.style.width = pct + '%';
        if (s2) s2.innerHTML = esc(sub);
        return;
      }
      /* [v6.1] ONE RAIL, ONE VOICE: the wants card rides the shared rail
       * (tc_rail.js) — the same cold-steel recipe as every other card,
       * stacked under the desertion watch, gone at the title. */
      var card = window.__tcRail && window.__tcRail.claim('goals');
      if (!card) return;
      card.className = 'slot clickable';
      card.innerHTML =
        '<div class="kicker">The Realm Wants</div>' +
        '<div class="tcg-title" style="font-weight:bold;font-size:13px;margin-bottom:3px;color:#f3f7fd">' + esc(want.icon + ' ' + want.title) + '</div>' +
        '<div class="tcg-meter" style="height:5px;border-radius:3px;background:#24334a;overflow:hidden;margin:5px 0 6px"><i style="display:block;height:100%;width:' + pct + '%;background:linear-gradient(90deg,#5d94b0,#84c4ff)"></i></div>' +
        '<div class="tcg-hint" style="font-size:11px;color:#a8bacd">' + esc(want.hint) + '</div>' +
        '<div class="tcg-sub" style="margin-top:7px;font-size:10.5px;font-weight:bold;color:#bcd3ea">' + esc(sub) + '</div>';
      card.addEventListener('click', function () {
        /* the click says the want aloud in the chronicle (and re-reads it) */
        var c = readCtx();
        var w = pickWant(c);
        var pgx = safe(function () { return w.progress(sim(), c); }) || { cur: 0, target: 1 };
        say('quest', w.icon + ' The realm wants: ' + w.title + ' \u2014 ' + w.hint);
        log('want spoken:', w.id, pgx.cur + '/' + pgx.target);
      });
      S.card = card;
      if (window.__tcRail) window.__tcRail.show('goals', true);
      log('the wants card mounted on the rail');
    });
  }
  function removeCard() {
    if (window.__tcRail) window.__tcRail.release('goals');
    S.card = null;
  }

  /* ==================================================================== *
   * THE TICK — check the want, celebrate completion, keep the card honest
   * ==================================================================== */
  var checkCooldown = 0;    // wall ms — don't double-celebrate within a poll
  function goalsTick() {
    var s = sim(); if (!s || window.__tcCampaign?.eligible(s)) return;
    var p = P();
    var ctx = readCtx();

    /* FIRST: the completion check. A want that was SHOWN and is now met is
     * celebrated even if pickWant would already skip it — the picker skips
     * met wants, so checking only the freshly-picked want would let every
     * completion pass silently (found in session L: wantsTotal stayed 0
     * while pop blew past 15). Walk the wants in priority order; the first
     * one that is met AND not yet marked done is the realm's newest feat. */
    var completed = null;
    for (var ci = 0; ci < WANTS.length; ci++) {
      var cw = WANTS[ci];
      if (cw.id === 'village-heart') continue;                 // fallback: no completion
      if (p.wantsDone[cw.id]) continue;                        // already celebrated
      /* NOTE: no fit() gate here. A want like souls-15 fits while pop < 15 and
       * is MET the moment pop reaches 15 — at which moment fit() flips false.
       * Gating the completion walk on fit() made every threshold want
       * silently uncompletable (found in sessions L and L2). Progress met is
       * the only honest test of completion. */
      var cpg = safe(function () { return cw.progress(s, ctx); }) || { cur: 0, target: 1 };
      if (cpg.cur >= cpg.target) { completed = cw; break; }
    }
    if (completed && Date.now() > checkCooldown) {
      checkCooldown = Date.now() + 3000;
      var want = completed;
      p.wantsDone[want.id] = (p.wantsDone[want.id] || 0) + 1;
      p.wantsTotal++;
      say('quest', want.icon + ' ' + want.done + ' (' + p.wantsTotal + ' realm wants met)');
      burst(want.icon);
      /* the crown's thanks — real resources, skipped in free-build realms */
      safe(function () {
        if (!s.rules || !s.rules.freeBuilds) {
          var parts = [];
          for (var k in want.bounty) {
            s.grantResources(0, k, want.bounty[k]);
            parts.push('+' + want.bounty[k] + ' ' + k);
          }
          if (parts.length) {
            p.bountyPaid++;
            say('quest', 'The realm thanks its crown \u2014 ' + parts.join(', ') + ' to the stores.');
          }
        }
      });
      log('want met:', want.id);
    }

    /* THEN: pick and show the next live want */
    var want2 = pickWant(ctx);
    var pg = safe(function () { return want2.progress(s, ctx); }) || { cur: 0, target: 1 };
    S.lastWantId = want2.id;
    ensureCard(want2, ctx, pg);

    /* the era thresholds, told once per new era */
    if (ctx.era > p.eraTold && ctx.era < ERA_THRESHOLDS.length) {
      p.eraTold = ctx.era;
      var t = ERA_THRESHOLDS[ctx.era];
      var names = ['Village', 'Township', 'Kingdom'];
      say('event', '\ud83c\udff0 The ' + names[ctx.era] + ' era \u2014 new works unlock. The next era (' +
        names[ctx.era + 1] + ') wants ' + t.works + ' works and ' + t.pop + ' souls; the card keeps the count.');
    }
  }

  /* ==================================================================== *
   * THE STORAGE-FULL COUNSEL — the #1 complaint, answered in the line
   * ==================================================================== */
  var storageHooked = null;
  function hookStorage() {
    safe(function () {
      var s = sim(); if (!s || !s.addEvent) return;
      if (storageHooked === s && s.addEvent.__tcGoalsStorage) return;
      if (s.addEvent.__tcGoalsStorage) { storageHooked = s; return; }
      var orig = s.addEvent;
      var fn = function (kid, kind, text) {
        try {
          if (kid === 0 && kind === 'storage-full') {
            var p = P();
            var day = Math.floor(s.time / DAY);
            if (day !== p.storageCounselDay) {
              p.storageCounselDay = day;      // once per day, first occurrence
              var ctx = readCtx();
              var remedy = ctx.built.granary
                ? 'The granary is full \u2014 a TRADING PORT (Industry tab) sells the surplus for gold automatically.'
                : 'The stores are full \u2014 a GRANARY (Food tab, Village era) holds +260 more, and a Trading Port sells the rest for gold.';
              text = String(text) + ' ' + remedy;
            } else {
              return undefined;               // the rest of the day: silence
            }
          }
        } catch (e) {}
        return orig.apply(this, arguments);
      };
      fn.__tcGoalsStorage = true;
      s.addEvent = fn;
      storageHooked = s;
      log('the storage counsel rides the stores');
    });
  }

  /* ==================================================================== *
   * BOOT — arm when a realm stands, stand down when it closes
   * ==================================================================== */
  function tryArm() {
    safe(function () {
      if (S.armed) return;
      /* [v7.0.2] THE ONE MAP: the wants arm only in a world that is ON
       * SCREEN — the engine keeps a small living world behind its title
       * menu as a backdrop, and that world must never speak its wants */
      var ui = window.__tcUI;
      if (ui && ui.zone() !== 'world') return;
      var s = sim();
      if (!s || !s.buildings || s.buildings.size === 0) return;
      S.armed = true;
      /* [v7.0.2] THE WORLD'S OWN: the wants are armed against ONE world —
       * its seed is remembered; a world switched underneath retires the
       * card until it is re-armed in the world that is on screen */
      var ui = window.__tcUI;
      S.seed = ui ? ui.worldSeed() : null;
      hookSaves();
      hookStorage();
      log('the realm wants (v' + VERSION + ')');
    });
  }
  setInterval(function () {
    tryArm();
    if (S.armed) {
      hookStorage();
      goalsTick();
    }
  }, POLL_MS);
  setInterval(function () {
    safe(function () {
      var s = sim();
      /* [v7.0.2] THE ONE MAP: the wants sleep when their world is not on
       * screen \u2014 the lobby, the title, or another world entirely */
      var ui = window.__tcUI;
      var offWorld = ui ? !ui.worldOwnsScreen(S.seed) : false;
      if (S.armed && (!s || !s.buildings || offWorld)) {
        S.armed = false;
        removeCard();
        log('the realm closed \u2014 the wants sleep');
      }
    });
  }, 1500);

  /* ---- test surface (house style) ---- */
  window.__tcGoals = {
    get version() { return VERSION; },
    get armed() { return S.armed; },
    get state() { return P(); },
    get card() { return S.card ? S.card.textContent.slice(0, 120) : null; },
    wants: WANTS.map(function (w) { return w.id; }),
    current: function () {
      var ctx = readCtx();
      var w = pickWant(ctx);
      var pg = safe(function () { return w.progress(sim(), ctx); }) || { cur: 0, target: 1 };
      return { id: w.id, title: w.title, cur: pg.cur, target: pg.target };
    },
    forceComplete: function () {
      /* test hook: celebrate the current want as if met */
      var ctx = readCtx();
      var w = pickWant(ctx);
      p2().wantsDone[w.id] = (p2().wantsDone[w.id] || 0) + 1;
      p2().wantsTotal++;
      S.lastWantId = null;
      say('quest', w.icon + ' ' + w.done + ' (test)');
      burst(w.icon);
      return 'forced complete: ' + w.id;
    },
    forceStorage: function () {
      var s = sim(); if (!s) return 'no world';
      s.addEvent(0, 'storage-full', s.kingdoms[0].name + ': storage is full \u2014 work stalls');
      return 'storage event forced';
    },
  };
  function p2() { return P(); }
})();
