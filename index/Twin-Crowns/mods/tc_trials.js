/* =========================================================================
 * TWIN CROWNS — TRIALS OF THE REALM  (tc_trials.js)  v1.1.3
 * =========================================================================
 *
 * The living-dangerous-world layer, in the spirit of Kingdoms and Castles
 * (and its creators' Roman epic): the sea sends reavers, the sky sends
 * dragons, fever walks the lanes, fire leaps roof to roof — and the folk
 * ask things of their crown. Everything below rides the engine's own
 * systems (its soldiers, boats, arrows, pathfinder, chronicle, events and
 * saves), patched per-instance exactly like tc_walls.js / tc_armies.js —
 * nothing inside _next/ is touched.
 *
 *   THE TRIALS
 *   ----------
 *   REAVER RAIDS — waves of sea-reavers sail longboats to your richest
 *     shore, storm it, plunder your stores and torch what they cannot
 *     carry. Waves escalate; from the third, a WARLORD leads them; from
 *     the fifth, a hulking WAR-BEAST smashes walls three times as hard as
 *     a man. Repel them — or watch the granaries lighten. Your own
 *     soldiers, archer towers, wall towers, gates and walls all fight
 *     them through the engine's own combat, and the army-command orders
 *     of tc_armies work on them the moment you click.
 *
 *   THE DRAGON — after the realm has grown, a shadow may cross the sun.
 *     It circles, swoops and breathes fire that spreads roof to roof.
 *     Watch towers and archers bring it down (the engine's own arrows fly
 *     true at its wings); slay it and its hoard becomes yours.
 *
 *   FIRE — reaver torches and dragon breath light real fires. Fire
 *     spreads to neighbouring works, gutters them, and is beaten down by
 *     the wells of the quarter (a well within its reach starves a fire
 *     three times faster). Stone and wells do not burn.
 *
 *   THE GREY PLAGUE — a true sickness: it seeds in hearths, spreads
 *     house to house, slows the town's work and carries folk off. Wells
 *     and houses of prayer hasten recovery; the crown's choices (event
 *     card) shape how hard it bites. When it passes, the realm remembers.
 *
 *   PETITIONS — the folk ask things of their crown ("a tavern would lift
 *     our spirits", "the stores must hold sixty food", "twenty souls...").
 *     Grant them before their day passes for stores, gold and the folk's
 *     love; ignore them and the realm bears a small scar.
 *
 *   DEEDS — the chronicle of trials: repel raids, slay the dragon, end
 *     the fever with no deaths, keep the town unburned... each deed pays
 *     gold and experience when it is achieved.
 *
 *   EDICTS OF THE CROWN — realm-wide laws with real teeth (Nova Roma
 *     style): the Tithe of the Tenth, the Hearthwatch, the Open Gates,
 *     the Sabbath of Bells. One may stand at a time.
 *
 *   LOBBY-SAFE — nothing of this runs before a world is loaded; nothing
 *     runs in Creative unless its toggles are switched on inside the
 *     TRIALS panel; the "Peace" creative rule stills raiders and dragons
 *     in every mode; the sim's own pause, speed and save systems govern
 *     everything (trials freeze when the realm freezes, and ride along in
 *     every save — autosave, quick-save and named chronicle alike).
 *
 *   Everything is reachable for testing through window.__tcTrials (see
 *   the debug API at the foot of this file).
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcTrials) return;                 // double-load guard

  const VERSION = '1.2.0';
  const POLL_MS = 400;
  const DAY = 150;                               // engine's oQ.daySeconds
  const LS_KEY = 'twincrowns.save.';             // engine save key prefix

  /* ------------------------------------------------------------------ *
   * Tunables
   * ------------------------------------------------------------------ */
  const CFG = {
    raids: {
      firstDay: { relaxed: 20, standard: 16, fierce: 13 },
      interval: (wave) => Math.max(3 * DAY, (5.6 - wave * 0.22) * DAY),
      count: (wave) => Math.min(24, 4 + Math.floor(2.1 * wave)),
      archerShare: 0.34,
      warlordFromWave: 3,
      beastFromWave: 5,
      raiderHp: 112, raiderArcherHp: 64,
      warlordHp: 330, warlordDmgMult: 1.45,
      beastHp: 560, beastDmgMult: 3.0, beastScale: 1.5, warlordScale: 1.14,
      torchChance: 0.16, beastTorchChance: 0.8,
      plunderPerRaider: 0.55, plunderCap: (wave) => 14 + 6 * wave,
      maxAshore: 5.2 * DAY, maxSailing: 1.8 * DAY, withdrawRadius: 9,
      names: ['Grim', 'Hakon', 'Skarn', 'Ulf', 'Ragnvald', 'Bjorn', 'Thorgils', 'Eirik',
        'Ketil', 'Orm', 'Svein', 'Ivar', 'Gudrod', 'Halfdan', 'Sigtrygg', 'Rolf',
        'Thorbrand', 'Vigfus', 'Asgeir', 'Eystein', 'Flosi', 'Hrafn', 'Kol', 'Sten'],
      bands: ['Reaver Warband', 'The Tide-Wolves', 'The Red Oars', 'The Broken Banner',
        'The Salt-Crows', 'The Drowned Men', 'The Ash-Companions'],
    },
    dragon: {
      firstDay: 24, chancePerRoll: 0.5,          // per my crisis roll, after firstDay
      againAfter: () => (9 + Math.random() * 5) * DAY,
      hp: 700, hpPerWave: 22,
      speed: 7.2, circleR: [24, 40], flyY: 23,
      breathEvery: 8.5, breathDamage: 16,
      visitLen: () => (52 + Math.random() * 40),
      fleeAt: 0.28,                              // hp fraction
      hoardGold: (wave) => 40 + Math.min(60, wave * 6),
    },
    fire: {
      dps: (b) => Math.max(1.2, (b.maxHealth || 90) / 55),
      burn: [24, 46], spreadR: 8.6, spreadChance: 0.42, winterSpread: 0.15,
      spreadEvery: [9, 16], wellR: 12.5, wellQuench: 3.2, maxFires: 9,
    },
    plague: {
      firstDay: 20,
      spreadEvery: [14, 24], spreadR: 17, spreadChance: 0.34,
      deathEvery: [20, 32], deathChance: 0.17,
      wellR: 18, wellHeal: 2.2, chapelR: 20, chapelHeal: 2.0, churchR: 26, churchHeal: 2.6,
      baseHeal: 0.008,                           // fraction of recovery per second per house
      mods: { work: 0.74, immigration: 0.5 },
      duration: [1.6, 2.6] * 1,                  // days (floats scaled below)
    },
    masonry: {
      perDay: 260,                               // hp per day of mending (castle)
      stonePerDay: 2.6,                          // stone eaten per day of mending
      minStone: 4,                               // masons won't start below this stock
    },
    petitions: {
      firstDay: 7, every: [1.9, 3.2] * 1,        // days between offers
      deadline: [3.5, 6] * 1,                    // days to grant
    },
    events: {
      myShare: 0.38,                             // share of crisis rolls that use my cards
    },
  };
  // day-scaled floats (kept readable above)
  CFG.plague.duration = [1.6 * DAY, 2.6 * DAY];
  CFG.petitions.every = [1.9 * DAY, 3.2 * DAY];
  CFG.petitions.deadline = [3.5 * DAY, 6 * DAY];

  /* ------------------------------------------------------------------ *
   * State
   * ------------------------------------------------------------------ */
  const S = {
    engine: null, gameplay: null, sim: null, military: null, warRender: null,
    buildingRender: null, three: null,
    booted: false, ready: false,
    lastSim: null, lastRenderer: null,
    uiBuilt: false, panelOpen: false, tab: 'overview',
    banners: [], chipData: null,
    visual: { group: null, fires: new Map(), miasma: new Map(), dragon: null, breath: null, three: null },
    pendingRestore: null,                        // save payload waiting for world boot
    saveHooked: false,
    seq: { army: 0 },
    tickAcc: 0, slowAcc: 0,
    p: null,                                     // persistent (saved) trial state
  };

  function freshPersisted() {
    return {
      v: 1,
      wave: 0,
      nextRaidAt: null, raidWarned: false, raidMod: null,
      raid: null,
      dragonNextAt: null, dragon: null,
      plague: null,
      fires: [],
      petitions: [], petitionNextAt: null,
      petitionsDone: {},                        // [v1.1.2] each folk petition grants once, ever
      deeds: {},
      stats: { raidsRepelled: 0, raidsWithdrawn: 0, buildingsLost: 0, firesDoused: 0,
        petitionsDone: 0, plagueDeaths: 0, dragonsSlain: 0, dragonVisits: 0, burnedByDragon: 0 },
      edict: null, edictAt: -1e9,
      settings: null,                            // null = mode defaults
    };
  }

  /* ------------------------------------------------------------------ *
   * Small helpers
   * ------------------------------------------------------------------ */
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dist2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const rnd = (a, b) => a + Math.random() * (b - a);
  const now = () => (S.sim ? S.sim.time : 0);
  const dayOf = (t) => Math.floor((t == null ? now() : t) / DAY) + 1;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function log() { try { console.info.apply(console, ['[tc_trials]'].concat([].slice.call(arguments))); } catch (e) {} }
  function warn() { try { console.warn.apply(console, ['[tc_trials]'].concat([].slice.call(arguments))); } catch (e) {} }

  function safe(fn) { try { return fn(); } catch (err) { warn(err && err.message || err); return undefined; } }

  /* engine shortcuts ------------------------------------------------- */
  function sim() { return S.sim; }
  function mil() { return S.military; }
  function gp() { return S.gameplay; }

  function castleOf(k) {
    const s = sim(); if (!s) return null;
    for (const id of s.kingdoms[k].buildings) {
      const b = s.buildings.get(id);
      if (b && b.type === 'castle') return b;
    }
    return null;
  }

  function toast(msg) { safe(() => { const g = gp(); g && g.callbacks && g.callbacks.onToast && g.callbacks.onToast(msg); }); }
  function chron(k, type, msg) { safe(() => sim().addEvent(k, type, msg)); }
  function warSay(msg) { safe(() => sim().addEvent(0, 'war', msg)); }   // toast + war horn
  function focus(x, z) { safe(() => S.engine && S.engine.focusPoint && S.engine.focusPoint(x, z)); }

  /* ------------------------------------------------------------------ *
   * Feature gates
   * ------------------------------------------------------------------ */
  function featureSet() {
    const s = sim();
    if (!s || !s.rules) return null;
    const set = (S.p && S.p.settings) || null;
    const def = s.rules.mode === 'kingdom';       // kingdom: trials on; creative: off
    const on = (k) => (set && (k in set)) ? !!set[k] : def;
    const peace = !!(s.creative && s.creative.peace);
    return {
      raids: on('raids') && !peace,
      dragon: on('dragon') && !peace,
      plague: on('plague'),
      fire: on('fire'),
      petitions: on('petitions'),
      events: on('plague') || on('raids') || on('dragon') || on('petitions'),
    };
  }

  /* ==================================================================== *
   * SECTION 1 — BOOT & LIFECYCLE
   * ==================================================================== */
  function ensurePatched() {
    const engine = window.__engine;
    if (!engine || typeof engine.getGameplay !== 'function') { worldLeft(); return; }
    const g = engine.getGameplay();
    if (!g || !g.sim || !g.sim.military || !g.sim.worldEvents || !g.warRender || !g.buildingRender) { worldLeft(); return; }

    S.engine = engine; S.gameplay = g;
    if (lobbyShowing()) { worldLeft(); return; }
    if (S.sim !== g.sim) {
      // a world has (re)loaded — reset everything, then patch
      S.sim = g.sim; S.military = g.sim.military;
      S.warRender = g.warRender; S.buildingRender = g.buildingRender;
      S.lastSim = g.sim;
      S.p = freshPersisted();
      visualReset();
      try {
        patchSim(S.sim);
        patchMilitary(S.military);
        patchWorldEvents(S.sim.worldEvents);
        patchWarRenderer(S.warRender);
      } catch (err) { warn('patch failed', err); }

      // engine.loadSave may have stashed a trial payload for this world.
      // The engine sometimes re-creates the same match a second after the
      // first load (double mount) — the payload must survive that re-bind.
      let payload = null;
      if (S.pendingRestore) {
        if (S.pendingRestore.seed == null || S.pendingRestore.seed === g.sim.world.seed) {
          payload = S.pendingRestore.trials;
        }
        S.lastRestore = { trials: S.pendingRestore.trials, seed: S.pendingRestore.seed, time: S.pendingRestore.time };
        S.pendingRestore = null;
      } else if (S.lastRestore) {
        if (S.lastRestore.seed === g.sim.world.seed &&
            typeof S.lastRestore.time === 'number' &&
            Math.abs(g.sim.time - S.lastRestore.time) < 90) {
          /* same match re-created moments after the load — re-apply the trials */
          payload = S.lastRestore.trials;
        } else {
          /* a different world (or a truly fresh match) — the old payload is spent */
          S.lastRestore = null;
        }
      }
      log('world bind #' + (++S.__bindCount || (S.__bindCount = 1)) +
        ' — payload=' + !!payload + ' sim=' + (g.sim.__id || (g.sim.__id = 'S' + Math.floor(Math.random() * 1e6))) +
        ' mode=' + g.sim.rules.mode);
      if (payload) restoreState(payload);
      sweepOrphanReavers();
      scheduleInitial();
      log('world bound — trials of the realm watchful (mode ' + g.sim.rules.mode + ')');
    }
    if (S.warRender !== g.warRender) { S.warRender = g.warRender; patchWarRenderer(g.warRender); }

    hookSaves();
    ensureUI();
    S.booted = true;
    S.ready = true;
  }

  /* the title screen / lobby — the trials sleep until a world loads.
   * "Leave to title" keeps the engine alive behind the overlay, so the
   * signal must be the LOBBY's own state, not the world's absence.
   * [v1.1.3] THE STEADY GATE — the old scan read a Tailwind substring
   * off every div's className and, worse, treated ANY later full-screen
   * overlay with those classes as "the lobby" — a menu, a dialog, even
   * a portal's own wrapper could trip it and reset a live chronicle
   * mid-match (L10). Primary signal now: the engine's own matchBegun /
   * tc-lobby event state; the DOM scan survives only as a fallback. */
  var lobbySignal = null;                          // set by the engine's tc-lobby event
  window.addEventListener('tc-lobby', function (ev) {
    lobbySignal = !!(ev && ev.detail && ev.detail.visible);
  }, { capture: true });

  function lobbyShowing() {
    if (lobbySignal != null) return lobbySignal;   // the engine's own word
    try {
      const eng = window.__engine;
      if (eng && typeof eng.matchBegun === 'boolean') return !eng.matchBegun;
      const nav = document.querySelector('nav[aria-label="Main menu"]');
      if (nav && nav.offsetParent) return true;
      const divs = document.querySelectorAll('div');
      for (let i = 0; i < divs.length; i++) {
        const d = divs[i];
        const c = d.className;
        if (typeof c === 'string' &&
            c.indexOf('pointer-events-auto absolute inset-0 flex items-center justify-center') >= 0 &&
            d.offsetParent) {
          const b = d.getBoundingClientRect();
          if (b.width > 700 && b.height > 400) return true;
        }
      }
    } catch (err) {}
    return false;
  }

  function worldLeft() {
    if (!S.sim && !S.p) return;
    S.sim = null; S.p = null; S.military = null; S.gameplay = null;
    S.booted = false; S.ready = false;
    S.warRender = null; S.buildingRender = null; S.pendingRestore = null;
    S.panelOpen = false;
    visualReset();
    try {
      const chip = document.querySelector('#tc-trials .tct-chip');
      if (chip) chip.style.display = 'none';
      const holder = document.getElementById('tct-banners');
      if (holder) holder.innerHTML = '';
      const panel = document.getElementById('tc-trials-panel');
      if (panel) panel.style.display = 'none';
    } catch (err) {}
    syncUIVisible();
  }

  /* leftover reavers from older saves (or a save made mid-raid whose trial
   * bookkeeping was lost) must not haunt a loaded realm forever: any
   * kingdom-1 host under a reaver banner that this trial state does not
   * claim is swept away with its longboat. */
  function sweepOrphanReavers() {
    const m = mil(); if (!m) return;
    const claimedArmy = S.p && S.p.raid ? S.p.raid.armyId : null;
    const claimedBoat = S.p && S.p.raid ? S.p.raid.boatId : null;
    const orphanArmies = [], orphanSoldiers = [];
    for (const [id, a] of m.armies) {
      if (a && a.kingdomId === 1 && id !== claimedArmy && isReaverBandName(a.name)) {
        orphanArmies.push(id);
        for (const sid of a.soldiers) orphanSoldiers.push(sid);
      }
    }
    /* lone reaver-named soldiers whose host was lost (army split by the
     * engine's restore) — swept too, but never while a raid is mid-restore */
    if (!(S.p && S.p.raid && S.p.raid.restoring)) {
      const claimed = new Set(S.p && S.p.raid ? S.p.raid.soldiers : []);
      for (const [sid, sd] of m.soldiers) {
        if (sd && sd.kingdomId === 1 && !orphanSoldiers.includes(sid) &&
            !claimed.has(sid) && isReaverSoldierName(sd.name)) orphanSoldiers.push(sid);
      }
    }
    const orphanBoats = [];
    for (const [id, b] of m.boats) {
      if (b && b.kingdomId === 1 && id !== claimedBoat &&
          (b.__tcReaver || (typeof b.name === 'string' && b.name.indexOf('Reaver') === 0))) orphanBoats.push(id);
    }
    if (!orphanArmies.length && !orphanBoats.length && !orphanSoldiers.length) return;
    safe(() => {
      for (const sid of orphanSoldiers) {
        m.soldiers.delete(sid);
        const k = m.kingdom[1];
        if (k && Array.isArray(k.soldiers)) k.soldiers = k.soldiers.filter((x) => x !== sid);
      }
      for (const aid of orphanArmies) {
        m.armies.delete(aid);
        const k = m.kingdom[1];
        if (k && Array.isArray(k.armies)) k.armies = k.armies.filter((x) => x !== aid);
        if (k && k.armyId === aid) k.armyId = (k.armies && k.armies[0]) || null;
      }
      for (const bid of orphanBoats) {
        m.boats.delete(bid);
        const k = m.kingdom[1];
        if (k && Array.isArray(k.boats)) k.boats = k.boats.filter((x) => x !== bid);
      }
      m.soldierVersion++; m.boatVersion++;
      log('swept ' + orphanSoldiers.length + ' unclaimed reaver(s) from the chronicle');
    });
  }
  function isReaverSoldierName(name) {
    if (typeof name !== 'string') return false;
    return /^Reaver /.test(name) || /^Warlord /.test(name) || name === 'The War-Beast';
  }
  function isReaverBandName(name) {
    if (typeof name !== 'string') return false;
    if (name.indexOf(' (wave ') >= 0) return true;
    for (const b of CFG.raids.bands) if (name.indexOf(b) === 0) return true;
    return false;
  }

  /* first scheduling of raids/dragon/petitions for a fresh world */
  function scheduleInitial() {
    const s = sim(); if (!s) return;
    const f = featureSet(); if (!f) return;
    const pace = (s.rules && s.rules.rivalPace) || 'standard';
    const first = CFG.raids.firstDay[pace] || CFG.raids.firstDay.standard;
    if (S.p.nextRaidAt == null && f.raids) S.p.nextRaidAt = s.time + first * DAY;
    if (S.p.dragonNextAt == null && f.dragon) S.p.dragonNextAt = s.time + CFG.dragon.firstDay * DAY;
    if (S.p.petitionNextAt == null && f.petitions) S.p.petitionNextAt = s.time + CFG.petitions.firstDay * DAY;
  }

  /* ==================================================================== *
   * SECTION 2 — SAVE PERSISTENCE
   * ==================================================================== */
  function hookSaves() {
    if (S.saveHooked) return;
  /* [TC v5.13] THE ONE STRING: this layer once hooked localStorage.setItem
   * and merged its state into the finished save by parsing the WHOLE save
   * and re-stringifying it — and four layers chained on that same hook, so
   * one autosave paid five full JSON round-trips of the entire world. The
   * state now rides the save OBJECT itself: engine.saveGame hands its one
   * stringify a live object, and this layer's few fields are already on it.
   * Same bytes on disk; no parse, no extra stringify, no chained hooks. */
    S.saveHooked = true;
    hookEngineGlobal();
  }

  /* The engine's mount-to-loadSave window can be far shorter than our poll
   * tick, so wrap loadSave the instant React assigns window.__engine. */
  let engineCur = null;
  function wrapEngineLoadSave(e) {
    if (!e || e.__tcTrialsLoad || typeof e.loadSave !== 'function') return e;
    try {
      e.__tcTrialsLoad = true;
      const orig = e.loadSave.bind(e);
      e.loadSave = function (save) {
        try {
          if (save && save.tcTrials) {
            S.pendingRestore = {
              trials: save.tcTrials,
              seed: save.setup && save.setup.seed,
              time: save.sim && typeof save.sim.time === 'number' ? save.sim.time : null,
            };
            S.lastRestore = null;                    // superseded by a newer load
          }
        } catch (err) {}
        return orig(save);
      };
    } catch (err) {}
    return e;
  }
  function wrapEngineSaveGame(e) {
    if (!e || e.__tcTrialsSave || typeof e.saveGame !== 'function') return e;
    try {
      e.__tcTrialsSave = true;
      const orig = e.saveGame.bind(e);
      e.saveGame = function (label) {
        const r = orig(label);
        try {
          if (r && typeof r === 'object' && r.sim && S.sim && S.p) {
            r.tcTrials = serializeState();
          }
        } catch (err) { /* a save must never fail because of us */ }
        return r;
      };
    } catch (err) {}
    return e;
  }
  function hookEngineGlobal() {
    if (window.__tcTrialsEngineHooked) {
      if (engineCur) { wrapEngineLoadSave(engineCur); wrapEngineSaveGame(engineCur); }
      return;
    }
    window.__tcTrialsEngineHooked = true;
    try {
      engineCur = window.__engine || null;
      Object.defineProperty(window, '__engine', {
        configurable: true,
        get() { return engineCur; },
        set(v) { engineCur = wrapEngineSaveGame(wrapEngineLoadSave(v)); },
      });
      if (engineCur) { wrapEngineLoadSave(engineCur); wrapEngineSaveGame(engineCur); }
    } catch (err) { engineCur = window.__engine || null; }
  }

  function serializeState() {
    if (!S.p) return null;
    const p = JSON.parse(JSON.stringify(S.p));
    // live raid: keep only ids that still exist
    if (p.raid) {
      const m = mil();
      if (m) p.raid.soldiers = (p.raid.soldiers || []).filter((id) => m.soldiers.has(id));
    }
    return p;
  }

  function restoreState(payload) {
    safe(() => {
      if (!payload || typeof payload !== 'object') return;
      const p = freshPersisted();
      Object.assign(p, payload);
      p.stats = Object.assign(freshPersisted().stats, payload.stats || {});
      S.p = p;
      S.lastRestoreAppliedAt = now();

      const m = mil(); if (!m) return;

      /* an interrupted raid: the soldiers ride the engine's own save, but
       * their ids may not have settled yet (the engine re-creates the match
       * a heartbeat after load). Mark it RESTORING — raidTick resolves it
       * against the live war-band as soon as the soldiers stand. */
      if (p.raid && Array.isArray(p.raid.soldiers)) {
        p.raid.restoring = true;
        p.raid.restoreDeadline = now() + 20;
        /* a band caught mid-withdrawal keeps running for its longboat —
         * everything else resumes from the landing */
        if (p.raid.phase !== 'withdraw') p.raid.phase = 'sailing';
      } else p.raid = null;

      /* re-adopt the dragon by its soldier name (a heartbeat late is fine) */
      if (p.dragon && p.dragon.soldierId) {
        const d = m.soldiers.get(p.dragon.soldierId);
        if (d && d.kingdomId === 1 && d.name === 'The Dragon') d.__tcDragon = true;
        else { p.dragon.restoring = true; p.dragon.restoreDeadline = now() + 20; }
      } else p.dragon = null;

      /* fires: drop entries whose building is gone */
      if (Array.isArray(p.fires)) p.fires = p.fires.filter((f) => f && sim().buildings.has(f.id));
      else p.fires = [];

      /* petitions: drop entries with broken goals (keep as-is otherwise) */
      if (Array.isArray(p.petitions)) p.petitions = p.petitions.filter((q) => q && q.id && q.until > now());
      else p.petitions = [];

      /* re-assert sustained mods (plague, edict) */
      if (p.plague) { p.plague = sanitizePlague(p.plague); if (p.plague) sim().pushEventMods('plague walks the realm', CFG.plague.mods); }
      if (p.edict) applyEdictMods(p.edict, true);

      log('chronicle restored — wave ' + p.wave + ', ' +
        (p.raid ? 'raid afoot' : 'no raid') + (p.dragon ? ', dragon aloft' : ''));
    });
  }

  /* ==================================================================== *
   * SECTION 3 — SIM PATCHES (chronicle wording, building loss tracking)
   * ==================================================================== */
  function patchSim(s) {
    if (!s || s.__tcTrialsSim) return;
    s.__tcTrialsSim = true;

    /* the engine's landing cry says "Gildenhall's soldiers" — for OUR
     * reaver boats the words must be our own */
    const m = s.military;
    if (m && typeof m.disembark === 'function' && !m.__tcDisembarkWrap) {
      m.__tcDisembarkWrap = true;
      const orig = m.disembark.bind(m);
      m.disembark = function (boat, shore) {
        if (boat && boat.__tcReaver) {
          const origAdd = s.addEvent;
          s.addEvent = function (k, type, msg) {
            if (type === 'war' && typeof msg === 'string' &&
                (msg.indexOf('soldiers are landing') >= 0 || msg.indexOf('storms the shore') >= 0)) return;
            return origAdd.call(this, k, type, msg);
          };
          try { const r = orig(boat, shore); return r; }
          finally { s.addEvent = origAdd; }
        }
        return orig(boat, shore);
      };
    }
  }

  /* ==================================================================== *
   * SECTION 4 — MILITARY PATCHES
   * ==================================================================== */
  function patchMilitary(m) {
    if (!m || m.__tcTrialsMil) return;
    m.__tcTrialsMil = true;

    /* ---- the main driver: runs at sim rate, freezes with pause -------- */
    const origTick = m.tick.bind(m);
    m.tick = function (dt) {
      origTick(dt);
      try { trialsTick(dt); } catch (err) { warn('tick', err && err.message); }
    };

    /* ---- combat interception ---------------------------------------- */
    const origFight = m.tickFight.bind(m);
    m.tickFight = function (s, dt) {
      if (s && s.__tcDragon) return;              // the dragon fights on its own terms
      this.__tcAtt = s || null;
      try { return origFight(s, dt); } finally { this.__tcAtt = null; }
    };

    const origDamage = m.damageBuilding.bind(m);
    m.damageBuilding = function (b, amt, king) {
      try {
        const att = this.__tcAtt;
        /* v2.8.1 — THE MERCY HOLDS FOR EVERY BLOW THE KEEP TAKES. Reaver
         * ARCHERS strike from the arrow-resolver (tickArrows), which runs
         * outside the tickFight context this hook reads its attacker from —
         * their shafts sailed clean past the old guard and bled the keep
         * out below the mercy floor, ending the realm with a false crown.
         * While a reaver band stands ashore, EVERY blow against the keep
         * is floored — the band's own melee, their archers' arrows, all
         * of it. (The rival kingdom's own declared invasion still fights
         * the war on its own calendar, outside any raid.) */
        const raidAshore = S.p && S.p.raid && S.p.raid.phase === 'ashore';
        if (att && att.__tcReaver && b && b.kingdomId === 0 && b.health > 0) {
          if (att.__tcKind === 'beast') amt *= CFG.raids.beastDmgMult;
          else if (att.__tcKind === 'warlord') amt *= CFG.raids.warlordDmgMult;
          /* the keep is battered but never toppled by mere reavers — a
           * sack ends in plunder and smoke, not the fall of the realm.
           * (The rival kingdom's own invasion can still win the war.) */
          if (b.type === 'castle' && b.kingdomId === 0) {
            const dealt = capKeepDamage(b, amt);
            if (dealt < amt) {
              /* the floor is reached — the band cries its fill and turns
               * for the longboat. v2.8.1: the sate fires even when the
               * blow is blocked outright (dealt < 0); the old code
               * returned first and the band, never told the keep was
               * spent, lingered on the shore while their archers'
             * shafts found the last of it. */
              raidSatedTheKeep(Math.max(0, dealt));
              if (dealt < 0) return;                 // the keep stands — nothing left to take
              return origDamage(b, dealt, king);     // the blow lands only to the floor
            }
          }
          /* torching: raider blades carry fire */
          const f = featureSet();
          if (f && f.fire && isFlammable(b)) {
            const chance = att.__tcKind === 'beast' ? CFG.raids.beastTorchChance : CFG.raids.torchChance;
            if (Math.random() < chance) igniteBuilding(b, rnd(CFG.fire.burn[0], CFG.fire.burn[1]));
          }
          /* book-keeping for deeds */
          if (b.health - amt <= 0 && S.p && S.p.stats) S.p.stats.buildingsLost++;
        } else if (raidAshore && b && b.type === 'castle' && b.kingdomId === 0 && b.health > 0) {
          /* arrows and any other blow the band lands outside the melee
           * context — floored by the same mercy, sated the same way.
           * [TC v2.8.2] But the rival crown's own declared invasion still
           * fights the war as the war has always been fought (README): while
           * one of ITS hosts stands upon our shore, the floor steps aside so
           * the war can actually be decided; and the band only cries its fill
           * when its own reavers stand near the keep. */
          if (!rivalInvasionAshore()) {
            const dealt = capKeepDamage(b, amt);
            if (dealt < amt) {
              if (reaversNearKeep(b)) raidSatedTheKeep(Math.max(0, dealt));
              if (dealt < 0) return;
              return origDamage(b, dealt, king);
            }
          }
        }
      } catch (err) { /* never stall a siege */ }
      return origDamage(b, amt, king);
    };

    const origDamageSoldier = m.damageSoldier.bind(m);
    m.damageSoldier = function (s, amt, king) {
      try {
        if (s && s.__tcDragon && S.p && S.p.dragon) {
          const d = S.p.dragon;
          d.hpSeen = s.hp - amt;
          /* [TC v2.8.2] THE VANISHING HOARD — this hook used to mark the dragon
             "already handled" the instant a killing blow arrived, so the
             removeSoldier patch below (which fires the real dragonSlain: hoard
             gold, chronicle, deed, mesh cleanup, next-visit scheduling) always
             found the flag set and did nothing. The beast died, paid out nothing,
             froze on screen and never came again. hpSeen alone is all this hook
             needs; the guard in removeSoldier already prevents double-firing. */
        }
      } catch (err) {}
      return origDamageSoldier(s, amt, king);
    };

    /* ---- raiders never feed at the rival's trough -------------------- */
    const origUpkeep = m.tickUpkeep.bind(m);
    m.tickUpkeep = function (dt) {
      const hidden = hideMyUnitsFrom(this);
      try { return origUpkeep(dt); }
      finally { unhideMyUnits(this, hidden); }
    };

    /* ---- the rival's ledgers never count our reavers ----------------- */
    const origCount = m.soldierCount.bind(m);
    m.soldierCount = function (k) {
      const c = origCount(k);
      return k === 1 ? Math.max(0, c - countMyUnits()) : c;
    };
    if (typeof m.hostSnapshot === 'function') {
      const origHost = m.hostSnapshot.bind(m);
      m.hostSnapshot = function (k) {
        const r = origHost(k);
        try {
          if (k === 1 && r && typeof r.soldiers === 'number') {
            const mine = countMyUnits();
            if (mine > 0) {
              r.soldiers = Math.max(0, (r.soldiers || 0) - mine);
              if (typeof r.knights === 'number') r.knights = Math.max(0, r.knights - myKnights());
              if (typeof r.archers === 'number') r.archers = Math.max(0, r.archers - myArchers());
              if (r.queue) { /* the rival's own training queue stands */ }
            }
          }
        } catch (err) {}
        return r;
      };
    }
    if (typeof m.warHud === 'function') {
      const origWar = m.warHud.bind(m);
      m.warHud = function () {
        const r = origWar();
        try {
          const mine = countMyUnits();
          if (mine > 0 && r && Array.isArray(r.kingdoms) && r.kingdoms[1] &&
              typeof r.kingdoms[1].soldiers === 'number') {
            r.kingdoms[1].soldiers = Math.max(0, r.kingdoms[1].soldiers - mine);
          }
        } catch (err) {}
        return r;
      };
    }

    /* ---- arrows aim at the dragon's true height ---------------------- */
    const origResolve = m.resolveTarget.bind(m);
    m.resolveTarget = function (ref) {
      try {
        if (S.p && S.p.dragon && ref === 's:' + S.p.dragon.soldierId) {
          const d = this.soldiers.get(S.p.dragon.soldierId);
          if (d) return { x: d.x, y: (S.p.dragon.flyY || CFG.dragon.flyY) + 0.8, z: d.z };
        }
      } catch (err) {}
      return origResolve(ref);
    };

    /* ---- reaver deaths: no false war-bookkeeping -------------------- */
    const origRemove = m.removeSoldier.bind(m);
    m.removeSoldier = function (s, msg) {
      try {
        if (s && s.__tcReaver && s.armyId) {
          const a = this.armies.get(s.armyId);
          if (a && a.mission === 'invade') a.mission = 'garrison';   // no "lost upon the field" for reavers
        }
        if (s && s.__tcDragon && S.p && S.p.dragon && !S.p.dragon.slainHandled) {
          S.p.dragon.slainHandled = true;
          dragonSlain();
        }
      } catch (err) {}
      return origRemove(s, msg);
    };
  }

  function myUnitIds() {
    const out = [];
    if (S.p) {
      if (S.p.raid && S.p.raid.soldiers) for (const id of S.p.raid.soldiers) out.push(id);
      if (S.p.dragon && S.p.dragon.soldierId) out.push(S.p.dragon.soldierId);
    }
    return out;
  }
  /* [TC v2.8.2] a rival (non-reaver, non-dragon) host of the enemy crown
     actually standing on our island — its invasion must keep its teeth even
     while a reaver raid happens to overlap it. */
  function rivalInvasionAshore() {
    const m = mil(), s = sim();
    if (!m || !s || !s.grid) return false;
    for (const [, a] of m.armies) {
      if (!a || a.kingdomId !== 1 || (a.mission !== 'invade' && a.mission !== 'march')) continue;
      for (const id of a.soldiers) {
        const sd = m.soldiers.get(id);
        if (!sd || sd.__tcReaver || sd.__tcDragon) continue;
        if (sd.state === 'aboard' || sd.state === 'boarding') continue;
        try {
          const c = s.grid.cellIndex(sd.x, sd.z);
          if (c >= 0 && s.grid.island[c] === 0) return true;
        } catch (err) {}
      }
    }
    return false;
  }
  /* [TC v2.8.2] is the band itself within striking distance of the keep? */
  function reaversNearKeep(b) {
    const m = mil();
    if (!m || !b || !S.p || !S.p.raid) return false;
    for (const id of S.p.raid.soldiers) {
      const sd = m.soldiers.get(id);
      if (sd && dist2(sd.x, sd.z, b.x, b.z) < 48) return true;
    }
    return false;
  }
  function countMyUnits() {
    const m = mil(); if (!m || !S.p) return 0;
    let n = 0;
    if (S.p.raid) for (const id of S.p.raid.soldiers) { if (m.soldiers.has(id)) n++; }
    if (S.p.dragon && m.soldiers.has(S.p.dragon.soldierId)) n++;
    return n;
  }
  function myKnights() {
    const m = mil(); if (!m || !S.p) return 0;
    let n = 0;
    if (S.p.raid) for (const id of S.p.raid.soldiers) {
      const s = m.soldiers.get(id); if (s && s.type === 'knight') n++;
    }
    if (S.p.dragon && m.soldiers.has(S.p.dragon.soldierId)) n++;
    return n;
  }
  function myArchers() {
    const m = mil(); if (!m || !S.p) return 0;
    let n = 0;
    if (S.p.raid) for (const id of S.p.raid.soldiers) {
      const s = m.soldiers.get(id); if (s && s.type === 'archer') n++;
    }
    return n;
  }
  /* temporarily strip my units out of kingdom[1].soldiers (upkeep etc.) */
  function hideMyUnitsFrom(m) {
    const ids = myUnitIds();
    if (!ids.length) return null;
    const k = m.kingdom[1]; if (!k || !Array.isArray(k.soldiers)) return null;
    const set = new Set(ids);
    const removed = [];
    k.soldiers = k.soldiers.filter((id) => { if (set.has(id)) { removed.push(id); return false; } return true; });
    return removed;
  }
  function unhideMyUnits(m, removed) {
    if (!removed || !removed.length) return;
    const k = m.kingdom[1]; if (!k || !Array.isArray(k.soldiers)) return;
    for (const id of removed) if (k.soldiers.indexOf(id) < 0) k.soldiers.push(id);
  }

  /* ==================================================================== *
   * SECTION 5 — WORLD-EVENT PATCHES (crisis cards)
   * ==================================================================== */
  function patchWorldEvents(we) {
    if (!we || we.__tcTrialsWE) return;
    we.__tcTrialsWE = true;
    /* [TC v5.2.1] THE QUIET REALM: the trials' own crisis cards (longship
     * warning, the fever, the dragon's shadow) are retired with the engine's
     * choice cards — nothing with two options may interrupt the hand. The
     * raids, the dragon, the fires, the petitions and the deeds all still
     * come exactly as before. */
    return;
    const origMaybe = we.maybeStart.bind(we);
    we.maybeStart = function () {
      try {
        const f = featureSet();
        if (f && f.events && !this.pending && this.active.length < 2 && Math.random() < CFG.events.myShare) {
          const def = pickMyEvent();
          if (def) {
            this.pending = { def: def, expiresAt: sim().time + 90 };
            sim().addEvent(0, 'event', def.icon + ' ' + def.title + ' — the crown must answer');
            sim().versionBump('events');
            return;
          }
        }
      } catch (err) { warn('event roll', err && err.message); }
      return origMaybe();
    };
  }

  function pickMyEvent() {
    const s = sim();
    if (!s || !S.p) return null;
    const pop = s.kingdoms[0].citizens.length;
    const era = safe(() => s.eraOf(0)) || 0;
    const t = s.time;
    const pool = [];

    /* reaver warning — only when a raid is close on the calendar */
    const f = featureSet();
    if (f.raids && S.p.nextRaidAt != null && S.p.nextRaidAt - t < 1.2 * DAY &&
        S.p.nextRaidAt - t > 20 && !S.p.raid && !S.p.raidWarned) {
      pool.push({ def: EV.longships, w: 9 });
    }
    /* the fever — its own window, never atop an active plague */
    if (f.plague && !S.p.plague && pop >= 14 && era >= 1 && t > CFG.plague.firstDay * DAY * 0.6) {
      pool.push({ def: EV.fever, w: 6 });
    }
    /* dragon shadow — only once the dragon is possible */
    if (f.dragon && S.p.dragonNextAt != null && t > S.p.dragonNextAt - 1.4 * DAY &&
        t < S.p.dragonNextAt + 8 * DAY && !S.p.dragon) {
      pool.push({ def: EV.shadow, w: 4 });
    }
    /* petitions ride the event cards too */
    if (f.petitions && !S.p.petitions.length && pop >= 8) {
      pool.push({ def: EV.petition, w: 7 });
    }
    if (!pool.length) return null;
    let total = 0; for (const e of pool) total += e.w;
    let r = Math.random() * total;
    for (const e of pool) { r -= e.w; if (r <= 0) return e.def; }
    return pool[pool.length - 1].def;
  }

  /* ==================================================================== *
   * SECTION 6 — WAR RENDERER PATCHES (reaver look, dragon shape)
   * ==================================================================== */
  function patchWarRenderer(wr) {
    if (!wr || wr.__tcTrialsWR) return;
    wr.__tcTrialsWR = true;

    /* reaver tint: hide-brown ranks, blood-red warlords, black beasts */
    for (const mesh of [wr.knights, wr.archers]) {
      if (!mesh || mesh.__tcTintWrap) continue;
      mesh.__tcTintWrap = true;
      const orig = mesh.setColorAt.bind(mesh);
      mesh.setColorAt = function (idx, col) {
        try {
          const sid = this.userData && this.userData.slots ? this.userData.slots[idx] : null;
          if (sid != null && col && typeof col.setHex === 'function') {
            const hex = tintFor(sid);
            if (hex != null) col.setHex(hex);
          }
        } catch (err) {}
        return orig(idx, col);
      };
    }

    /* scale the heavies, hide the dragon's ground-shadow body */
    const origUpdate = wr.updateSoldiers.bind(wr);
    wr.updateSoldiers = function (alpha) {
      origUpdate(alpha);
      try { poseSpecials(this, alpha); } catch (err) { /* visuals only */ }
    };
  }

  function tintFor(sid) {
    const m = mil(); if (!m || !S.p) return null;
    const s = m.soldiers.get(sid);
    if (!s) return null;
    if (s.__tcDragon) return null;                // hidden anyway
    if (!s.__tcReaver) return null;
    if (s.__tcKind === 'warlord') return 0x8a2f1e;
    if (s.__tcKind === 'beast') return 0x241d16;
    return 0x584534;
  }

  function poseSpecials(wr, alpha) {
    const m = mil(); if (!m || !S.p) return;
    const specials = [];
    if (S.p.raid) {
      for (const id of S.p.raid.soldiers) {
        const s = m.soldiers.get(id); if (!s) continue;
        if (s.__tcKind === 'beast') specials.push({ s, scale: CFG.raids.beastScale, y: 0 });
        else if (s.__tcKind === 'warlord') specials.push({ s, scale: CFG.raids.warlordScale, y: 0 });
      }
    }
    if (S.p.dragon) {
      const s = m.soldiers.get(S.p.dragon.soldierId);
      if (s) specials.push({ s, scale: 0.0001, y: 0, hide: true });
    }
    if (!specials.length) return;

    const T = S.three;
    if (!T || !T.Matrix4 || !T.Quaternion || !T.Euler || !T.Vector3) return;
    const mat = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(),
      pos = new T.Vector3(0, 0, 0), scl = new T.Vector3(1, 1, 1);

    for (const spec of specials) {
      const s = spec.s;
      const mesh = s.type === 'archer' ? wr.archers : wr.knights;
      if (!mesh || !mesh.userData || !Array.isArray(mesh.userData.slots)) continue;
      const slots = mesh.userData.slots;
      let idx = -1;
      const cnt = mesh.count || 0;
      for (let i = 0; i < Math.min(slots.length, cnt); i++) if (slots[i] === s.id) { idx = i; break; }
      if (idx < 0) continue;
      const ix = s.px + (s.x - s.px) * (alpha || 0), iz = s.pz + (s.z - s.pz) * (alpha || 0);
      const y = (wr.heightAt ? wr.heightAt(ix, iz) : 0) + (spec.y || 0);
      let hd = s.heading;
      const sm = wr.soldierHeading ? wr.soldierHeading.get(s.id) : undefined;
      if (sm != null) hd = sm;
      e.set(0, hd, 0, 'YXZ'); q.setFromEuler(e);
      pos.set(ix, y, iz);
      const sc = 0.85 * (spec.scale || 1);
      scl.set(sc, sc, sc);
      mat.compose(pos, q, scl);
      mesh.setMatrixAt(idx, mat);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /* ==================================================================== *
   * SECTION 7 — THREE RECOVERY & VISUAL BUILDERS
   * ==================================================================== */
  function recoverThree() {
    if (S.three) return true;
    const wr = S.warRender, br = S.buildingRender, gp = S.gameplay;
    if (!wr || !br || !gp) return false;
    try {
      /* a TRUE Mesh (never an InstancedMesh — those render nothing without
       * an instance count): the war renderer's pooled hulls are plain meshes */
      let plainMesh = null;
      if (wr.boats) for (const b of wr.boats) { if (b && b.mesh && b.mesh.type === 'Mesh') { plainMesh = b.mesh; break; } }
      if (!plainMesh && wr.group) {
        wr.group.traverse(function (o) { if (!plainMesh && o && o.type === 'Mesh' && o.geometry) plainMesh = o; });
      }
      if (!plainMesh && br.group) {
        br.group.traverse(function (o) { if (!plainMesh && o && o.type === 'Mesh' && o.geometry) plainMesh = o; });
      }
      const aMesh = plainMesh || wr.knights;
      const aMat = (aMesh && aMesh.material) || wr.arrowMat;
      if (!aMesh || !aMesh.geometry || !aMat) return false;
      const T = {
        Group: (gp.interaction ? gp.interaction.ghostRoot : null) && gp.interaction.ghostRoot.constructor,
        Mesh: aMesh.constructor,
        BufferGeometry: aMesh.geometry.constructor,
        Material: aMat.constructor,
        BasicMaterial: (gp.interaction && gp.interaction.outlineMat ? gp.interaction.outlineMat.constructor : null) || aMat.constructor,
        Color: aMat.color ? aMat.color.constructor : null,
        Matrix4: null,
        Vector3: null,
      };
      /* Vector3 / Euler / Quaternion from a live matrix (decompose needs Vector3) */
      if (aMesh.instanceMatrix) {
        try {
          const mx = aMesh.instanceMatrix;
          if (typeof mx.decompose === 'function') {
            /* we can't build instances yet — grab from engine renderer props */
          }
        } catch (e) {}
      }
      /* engine keeps euler/quaternion/vector3/matrix on its renderer instances */
      const src = wr;
      if (src && src.e && src.q && src.pos && src.scl && src.m) {
        T.Euler = src.e.constructor;
        T.Quaternion = src.q.constructor;
        T.Vector3 = src.pos.constructor;
        T.Matrix4 = src.m.constructor || T.Matrix4;
      }
      if (!T.Group && gp.warRender && gp.warRender.group) T.Group = gp.warRender.group.constructor;
      if (!T.Group) return false;
      S.three = T;
      return !!(T.Mesh && T.Matrix4 && T.Vector3 && T.Quaternion && T.Euler);
    } catch (err) { warn('three recovery', err && err.message); return false; }
  }

  /* ---- vertex-colored box geometry (house style) -------------------- */
  function boxGeometry(T, x0, y0, z0, x1, y1, z1, r, g, b) {
    const geo = new T.BufferGeometry();
    const pos = [], nrm = [], col = [], idx = [];
    function quad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, nx, ny, nz) {
      const base = pos.length / 3;
      pos.push(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz);
      for (let i = 0; i < 4; i++) { nrm.push(nx, ny, nz); col.push(r, g, b); }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    quad(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, 0, 0, 1);
    quad(x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0, 0, 0, -1);
    quad(x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1, 1, 0, 0);
    quad(x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0, -1, 0, 0);
    quad(x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0, 0, 1, 0);
    quad(x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1, 0, -1, 0);
    const F = (T.Float32BufferAttribute ||
      (S.warRender.knights.geometry.attributes.position.constructor));
    geo.setAttribute('position', new F(new Float32Array(pos), 3));
    geo.setAttribute('normal', new F(new Float32Array(nrm), 3));
    geo.setAttribute('color', new F(new Float32Array(col), 3));
    geo.setIndex(idx);
    return geo;
  }

  function flatQuad(T, ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, r, g, b) {
    const geo = new T.BufferGeometry();
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const F = (T.Float32BufferAttribute ||
      (S.warRender.knights.geometry.attributes.position.constructor));
    geo.setAttribute('position', new F(new Float32Array([ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz]), 3));
    geo.setAttribute('normal', new F(new Float32Array([nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz]), 3));
    geo.setAttribute('color', new F(new Float32Array([r, g, b, r, g, b, r, g, b, r, g, b]), 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    return geo;
  }

  /* ---- visual root --------------------------------------------------- */
  function visualRoot() {
    const v = S.visual;
    if (v.group && v.group.parent) return v.group;
    if (!recoverThree()) return null;
    const gp = S.gameplay;
    if (!gp || !gp.warRender || !gp.warRender.group) return null;
    const T = S.three;
    const root = new T.Group();
    root.name = 'tc-trials-fx';
    gp.warRender.group.add(root);
    v.group = root; v.three = T;
    return root;
  }

  function visualReset() {
    const v = S.visual;
    try { if (v.group && v.group.parent) v.group.parent.remove(v.group); } catch (e) {}
    v.group = null;
    for (const f of v.fires.values()) { try { if (f.root && f.root.parent) f.root.parent.remove(f.root); } catch (e) {} }
    v.fires.clear();
    for (const f of v.miasma.values()) { try { if (f.root && f.root.parent) f.root.parent.remove(f.root); } catch (e) {} }
    v.miasma.clear();
    try { if (v.dragon && v.dragon.root && v.dragon.root.parent) v.dragon.root.parent.remove(v.dragon.root); } catch (e) {}
    v.dragon = null;
    try { if (v.breath && v.breath.mesh && v.breath.mesh.parent) v.breath.mesh.parent.remove(v.breath.mesh); } catch (e) {}
    v.breath = null;
    S.three = null;
  }

  /* ---- FIRE visuals: crossed flame billboards + smoke ---------------- */
  function makeFireVisual(building) {
    const root = visualRoot(); if (!root) return null;
    const T = S.three;
    const grp = new T.Group();
    const flames = [];
    const n = 3;
    for (let i = 0; i < n; i++) {
      const h = 1.5 + Math.random() * 1.4, w = 0.75 + Math.random() * 0.55;
      const hot = Math.random() < 0.5;
      const mat = new T.BasicMaterial({
        color: hot ? 0xff9a2a : 0xffc84e, transparent: true, opacity: 0.92, depthWrite: false, side: 2,
      });
      const geo = flatQuad(T, -w / 2, 0, 0, w / 2, 0, 0, w * 0.28, h, 0, -w * 0.28, h, 0,
        hot ? 1 : 1, hot ? 0.62 : 0.8, hot ? 0.16 : 0.28);
      const mesh = new T.Mesh(geo, mat);
      mesh.rotation.y = (i / n) * Math.PI + Math.random() * 0.6;
      mesh.position.set((Math.random() - 0.5) * 1.8, 0.35 + Math.random() * 0.7, (Math.random() - 0.5) * 1.8);
      mesh.renderOrder = 6;
      grp.add(mesh);
      flames.push(mesh);
    }
    /* smoke: three soft translucent blobs rising */
    const smoke = [];
    for (let i = 0; i < 3; i++) {
      const mat = new T.BasicMaterial({ color: 0x3d3835, transparent: true, opacity: 0.34, depthWrite: false });
      const s = 1.1 + Math.random() * 0.9;
      const geo = flatQuad(T, -s, 0, 0, s, 0, 0, s, s * 2, 0, -s, s * 2, 0, 0.26, 0.25, 0.24);
      const mesh = new T.Mesh(geo, mat);
      mesh.rotation.y = Math.random() * Math.PI;
      mesh.position.set((Math.random() - 0.5) * 1.4, 2.2 + i * 1.5, (Math.random() - 0.5) * 1.4);
      mesh.renderOrder = 7;
      grp.add(mesh);
      smoke.push(mesh);
    }
    const y = (building.y || 0) + 1.9;
    grp.position.set(building.x, y, building.z);
    root.add(grp);
    return { root: grp, flames, smoke, seed: Math.random() * 100 };
  }

  /* ---- PLAGUE visuals: green miasma wisps ---------------------------- */
  function makeMiasmaVisual(building) {
    const root = visualRoot(); if (!root) return null;
    const T = S.three;
    const grp = new T.Group();
    for (let i = 0; i < 2; i++) {
      const mat = new T.BasicMaterial({ color: 0x69b05a, transparent: true, opacity: 0.2, depthWrite: false });
      const w = 1.5 + Math.random();
      const geo = flatQuad(T, -w, 0, 0, w, 0, 0, w * 0.6, w * 1.6, 0, -w * 0.6, w * 1.6, 0, 0.42, 0.72, 0.38);
      const mesh = new T.Mesh(geo, mat);
      mesh.rotation.y = Math.random() * Math.PI;
      mesh.position.set((Math.random() - 0.5) * 1.6, 1.6 + Math.random() * 0.8, (Math.random() - 0.5) * 1.6);
      mesh.renderOrder = 5;
      grp.add(mesh);
    }
    grp.position.set(building.x, (building.y || 0) + 1.2, building.z);
    root.add(grp);
    return { root: grp, seed: Math.random() * 100 };
  }

  /* ---- THE DRAGON ----------------------------------------------------- */
  function buildDragonMesh() {
    const root = visualRoot(); if (!root) return null;
    const T = S.three;
    const grp = new T.Group();
    grp.name = 'tc-dragon';

    const scaleBody = 0x37493a, scaleBelly = 0x8a8f74, membrane = 0x74322a, horn = 0xd8cfb8;

    const seg = (x, y, z, w, h, d, col) => {
      const geo = boxGeometry(T, -w / 2, -h / 2, -d / 2, w / 2, h / 2, d / 2,
        (col >> 16 & 255) / 255, (col >> 8 & 255) / 255, (col & 255) / 255);
      const mesh = new T.Mesh(geo, new T.Material({ vertexColors: true }));
      mesh.position.set(x, y, z);
      return mesh;
    };

    /* body: tapering chain along +z (nose forward at -z? keep nose at +z... we use -z as tail) */
    const body = new T.Group();
    let z = 1.6, w = 1.15;
    const bodySegs = [];
    for (let i = 0; i < 5; i++) {
      const s = seg(0, 0, z, w, w * 0.72, 1.5, i === 0 ? scaleBody : scaleBody);
      body.add(s); bodySegs.push(s);
      z -= 1.28; w *= 0.86;
    }
    /* belly plates */
    for (let i = 0; i < 4; i++) {
      const s = seg(0, -w * 0.24, 1.6 - i * 1.28, 0.7, 0.12, 1.0, scaleBelly);
      body.add(s);
    }
    /* neck + head */
    const neck = seg(0, 0.32, 2.6, 0.62, 0.5, 1.4, scaleBody);
    const head = new T.Group();
    const skull = seg(0, 0.55, 3.75, 0.78, 0.6, 1.25, scaleBody);
    const snout = seg(0, 0.42, 4.5, 0.5, 0.36, 0.8, scaleBody);
    const jaw = seg(0, 0.18, 4.35, 0.42, 0.16, 0.9, scaleBelly);
    const hornL = seg(0.22, 0.95, 3.35, 0.14, 0.5, 0.14, horn);
    const hornR = seg(-0.22, 0.95, 3.35, 0.14, 0.5, 0.14, horn);
    const eyeL = seg(0.4, 0.66, 3.6, 0.1, 0.1, 0.1, 0xffc14d);
    const eyeR = seg(-0.4, 0.66, 3.6, 0.1, 0.1, 0.1, 0xffc14d);
    head.add(skull); head.add(snout); head.add(jaw); head.add(hornL); head.add(hornR); head.add(eyeL); head.add(eyeR);
    body.add(neck); body.add(head);

    /* tail */
    let tz = -4.4, tw = 0.55;
    for (let i = 0; i < 4; i++) {
      const s = seg(0, 0.05, tz, tw, tw * 0.7, 1.3, scaleBody);
      body.add(s);
      tz -= 1.05; tw *= 0.7;
    }
    const tailFin = seg(0, 0.1, tz - 0.5, 0.12, 0.9, 0.6, membrane);
    body.add(tailFin);

    /* wings: shoulder groups carry membrane quads */
    function makeWing(side) {
      const shoulder = new T.Group();
      shoulder.position.set(side * 0.7, 0.28, 1.3);
      const m = membrane;
      const r = (m >> 16 & 255) / 255, g = (m >> 8 & 255) / 255, b = (m & 255) / 255;
      /* one broad membrane quad per wing + two struts */
      const geo = flatQuad(T,
        side * 0.15, 0.1, 0.3, side * 3.4, 0.55, -0.4,
        side * 4.4, 0.1, -2.6, side * 0.2, -0.12, -1.6, r, g, b);
      const membraneMesh = new T.Mesh(geo, new T.Material({ vertexColors: true, side: 2 }));
      shoulder.add(membraneMesh);
      const strutA = seg(side * 1.8, 0.42, -0.2, 3.2, 0.12, 0.12, scaleBody);
      strutA.rotation.y = side * -0.12;
      shoulder.add(strutA);
      const strutB = seg(side * 1.9, 0.2, -1.2, 2.4, 0.1, 0.1, scaleBody);
      strutB.rotation.y = side * -0.5;
      shoulder.add(strutB);
      return shoulder;
    }
    const wingL = makeWing(1), wingR = makeWing(-1);
    body.add(wingL); body.add(wingR);

    /* tucked legs */
    body.add(seg(0.45, -0.42, 1.1, 0.28, 0.5, 0.9, scaleBody));
    body.add(seg(-0.45, -0.42, 1.1, 0.28, 0.5, 0.9, scaleBody));

    grp.add(body);
    root.add(grp);

    return { root: grp, body, wings: [wingL, wingR], head };
  }

  /* ---- dragon breath cone -------------------------------------------- */
  function showBreath(fromX, fromY, fromZ, toX, toZ) {
    const root = visualRoot(); if (!root) return;
    const T = S.three;
    const v = S.visual;
    try { if (v.breath && v.breath.mesh && v.breath.mesh.parent) v.breath.mesh.parent.remove(v.breath.mesh); } catch (e) {}
    const len = Math.hypot(toX - fromX, toZ - fromZ);
    const dirX = (toX - fromX) / (len || 1), dirZ = (toZ - fromZ) / (len || 1);
    const mat = new T.BasicMaterial({ color: 0xff8c1f, transparent: true, opacity: 0.55, depthWrite: false, side: 2 });
    const w0 = 0.7, w1 = 3.4;
    /* a horizontal fan quad from mouth to target (x/z plane at flight height) */
    const px = -dirZ, pz = dirX;   // perpendicular
    const geo = flatQuad(T,
      fromX + px * w0, fromY, fromZ + pz * w0,
      fromX - px * w0, fromY, fromZ - pz * w0,
      toX - px * w1, fromY - 1.5, toZ - pz * w1,
      toX + px * w1, fromY - 1.5, toZ + pz * w1,
      1, 0.55, 0.12);
    const mesh = new T.Mesh(geo, mat);
    mesh.renderOrder = 8;
    root.add(mesh);
    v.breath = { mesh, until: performance.now() + 900 };
  }

  /* ==================================================================== *
   * SECTION 8 — THE TRIALS TICK (driven by military.tick, sim-paced)
   * ==================================================================== */

  /* the king's masons: stone walls mend themselves while stone holds out.
   * A keep battered to its floor rises whole again in about a week — if
   * the quarries keep the scaffolds supplied. */
  function masonryTick(dt) {
    const s = sim(); if (!s || !s.kingdoms || !s.kingdoms[0]) return;
    const res = s.kingdoms[0].resources || {};
    let stone = Math.floor(res.stone || 0);
    if (stone <= CFG.masonry.minStone) return;
    const healable = (b) => b && (b.type === 'castle' || b.type === 'watchtower' ||
      b.type === 'walltower' || b.type === 'stone_wall' || b.type === 'gatehouse') &&
      b.state === 'complete' && b.health > 0 && b.health < b.maxHealth;
    let healed = 0;
    for (const id of s.kingdoms[0].buildings) {
      const b = s.buildings.get(id);
      if (!healable(b)) continue;
      if (stone <= CFG.masonry.minStone) break;
      const big = b.type === 'castle';
      const rate = (CFG.masonry.perDay / DAY) * (big ? 1 : 0.55) * dt;
      const want = Math.min(rate, b.maxHealth - b.health);
      const cost = (CFG.masonry.stonePerDay / DAY) * dt * (big ? 1 : 0.5);
      let paid = false;
      safe(() => { paid = s.spendResources(0, 'stone', Math.min(cost, stone - CFG.masonry.minStone)); });
      if (!paid) continue;
      stone -= Math.min(cost, stone - CFG.masonry.minStone);
      b.health = Math.min(b.maxHealth, b.health + want);
      healed++;
      if (b.type === 'castle' && b.health >= b.maxHealth) {
        chron(0, 'war', '🏰 The keep stands whole again — the masons strike their scaffold and drink to the king\u2019s health.');
      }
    }
    /* [TC v5.13] THE QUIET SCAFFOLD: each healed stone once bumped the
     * sim's buildingVersion by itself — and every watcher of that counter
     * (the walls layer rebuilds its whole watch list) resynced per healed
     * wall in the same pass. One bump per pass tells the same story. */
    if (healed > 0) s.buildingVersion = (s.buildingVersion || 0) + 1;
  }

  function trialsTick(dt) {
    if (!S.sim || !S.p || !S.military) return;
    if (S.military.outcome) { outcomesCleanup(); return; }

    const f = featureSet(); if (!f) return;
    S.tickAcc += dt; S.slowAcc += dt;

    /* fast lane (~2Hz): raids, dragon, fire damage */
    if (S.tickAcc >= 0.5) {
      const step = S.tickAcc; S.tickAcc = 0;
      if (f.raids) raidTick(step);
      if (f.dragon) dragonTick(step);
      if (f.fire) fireTick(step);
      /* [TC v5.5] the realm's pulse answers at 2 Hz: when a threat passes,
       * the chip is gone within half a breath — it used to linger a full
       * second on the slow lane, reading as a glitch. */
      syncChip();
    }

    /* slow lane (~1s): schedules, plague, petitions, deeds, edict */
    if (S.slowAcc >= 1) {
      const step = S.slowAcc; S.slowAcc = 0;
      if (f.raids) raidScheduleTick();
      if (f.dragon) dragonScheduleTick();
      if (f.plague) plagueTick(step);
      if (f.petitions) petitionTick(step);
      masonryTick(step);
      deedTick();
      edictTick(step);
    }
  }

  function outcomesCleanup() {
    /* the war is decided — trials go quiet, raiders melt away */
    if (S.p && S.p.raid) {
      removeRaid(false, 'The war is decided — the reavers slip away with the tide');
    }
    if (S.p && S.p.dragon) {
      removeDragon(false, 'The war is decided — the dragon wings away');
    }
    if (S.p && S.p.plague) endPlague(true);
    for (const fire of [...(S.p ? S.p.fires : [])]) endFire(fire, false);
  }

  /* ==================================================================== *
   * SECTION 9 — REAVER RAIDS
   * ==================================================================== */
  function raidScheduleTick() {
    const s = sim(); if (!s || !S.p) return;
    if (S.p.raid || S.p.nextRaidAt == null) return;
    const t = s.time;

    /* a warning card rides ahead of the landing; if the card never rolled
     * by the half-day mark, cry the sails directly so no raid ambushes */
    if (!S.p.raidWarned && S.p.nextRaidAt - t < 0.55 * DAY) {
      S.p.raidWarned = true;
      warSay('⚔ Word from the fishing boats — longships ride the tide toward your realm. Make ready!');
    }
    if (t >= S.p.nextRaidAt) spawnRaid();
  }

  function raidComposition(wave) {
    const mod = (S.p.raidMod || {});
    let count = CFG.raids.count(wave) + (mod.count || 0);
    count = clamp(count, 3, 26);
    const units = [];
    const warlord = wave >= CFG.raids.warlordFromWave && !mod.noWarlord;
    const beast = wave >= CFG.raids.beastFromWave && (wave % 2 === 1) && !mod.noBeast;
    let archers = Math.round(count * CFG.raids.archerShare);
    let knights = count - archers;
    if (warlord) knights = Math.max(1, knights - 1);
    if (beast) knights = Math.max(1, knights - 1);
    for (let i = 0; i < knights; i++) units.push('knight');
    for (let i = 0; i < archers; i++) units.push('archer');
    if (warlord) units.push('warlord');
    if (beast) units.push('beast');
    return { units, warlord, beast };
  }

  /* the engine's own planLanding stops at radius 104 — great islands defeat
   * it. This is the same recipe (shore cell on the player's island, deep
   * water just offshore, richest ground wins) with the ring opened wide. */
  function myLanding(castle) {
    const s = sim();
    if (!s || !s.grid || !s.world || !s.world.terrain) return null;
    const t = s.world.terrain, g = s.grid;
    const econ = (x, z) => {
      let v = 0;
      for (const b of s.buildings.values()) {
        if (b.kingdomId !== 0 || b.state !== 'complete') continue;
        const d = dist2(b.x, b.z, x, z);
        if (d > 26) continue;
        let w = 1;
        if (b.type === 'stockpile' || b.type === 'castle') w = 3.5;
        else if (b.type === 'port' || b.type === 'shipyard') w = 4;
        else if (b.type === 'farm' || b.type === 'orchard' || b.type === 'fishing_hut') w = 2.2;
        else if (b.type === 'market' || b.type === 'granary') w = 2.6;
        v += w * (1 - d / 26);
      }
      return v;
    };
    let best = null, bestScore = Infinity;
    for (let r = 18; r <= 268; r += 4) {
      const steps = Math.max(10, Math.min(64, Math.round(r / 3)));
      for (let o = 0; o < steps; o++) {
        const l = o / steps * Math.PI * 2 + (r % 8) * 0.13;
        const x = castle.x + Math.cos(l) * r, z = castle.z + Math.sin(l) * r;
        if (x < -276 || x > 276 || z < -276 || z > 276) continue;
        const c = g.cellIndex(x, z);
        if (c < 0 || g.island[c] !== 0) continue;
        if (!g.isWalkableAt(x, z)) continue;
        if (t.coastDistanceAt(x, z) > 7) continue;
        const wx = x + 7 * Math.cos(l), wz = z + 7 * Math.sin(l);
        if (t.heightAt(wx, wz) > -0.4) continue;
        const score = r - 20 * econ(x, z) + 0.01 * o;
        if (score < bestScore) { bestScore = score; best = { x, z, wx, wz }; }
      }
      /* once the ring has fully left the island, stop */
      if (best && r > 130) {
        /* keep scanning a while beyond, then break out early for perf */
        if (r > 200) break;
      }
    }
    if (!best) return null;
    return { shore: { x: best.x, z: best.z }, water: { x: best.wx, z: best.wz } };
  }

  function offshorePoint(water, castle) {
    const s = sim();
    const terrain = s.world.terrain;
    /* push straight out to sea along (water -> away from island centre) */
    let dx = water.x - castle.x, dz = water.z - castle.z;
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    for (let d = 14; d <= 110; d += 6) {
      const x = water.x + dx * d, z = water.z + dz * d;
      if (x < -276 || x > 276 || z < -276 || z > 276) break;
      if (terrain.heightAt(x, z) < -0.9) return { x, z };
    }
    /* fallback: spiral search for deep water */
    for (let a = 0; a < 24; a++) {
      const ang = a / 24 * Math.PI * 2;
      for (let d = 20; d <= 90; d += 10) {
        const x = water.x + Math.cos(ang) * d, z = water.z + Math.sin(ang) * d;
        if (x < -276 || x > 276 || z < -276 || z > 276) continue;
        if (terrain.heightAt(x, z) < -0.9) return { x, z };
      }
    }
    return { x: water.x, z: water.z };
  }

  /* the longboat's way home: deep-water waypoints leading away from the
   * isle, out past the world's edge — the same seas she sailed in on */
  function offshoreEscape(boat, r) {
    const s = sim(), m = mil();
    const castle = castleOf(0) || { x: 0, z: 0 };
    const from = { x: boat.x, z: boat.z };
    /* run straight out to sea, away from the isle's heart */
    let dx = from.x - castle.x, dz = from.z - castle.z;
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const edge = 268;
    let far = { x: clamp(from.x + dx * 300, -edge, edge), z: clamp(from.z + dz * 300, -edge, edge) };
    /* keep the far point in deep water — nudge along the rim if not */
    try {
      const terrain = s.world.terrain;
      if (terrain && terrain.heightAt(far.x, far.z) > -0.9) {
        for (let a = 0; a < 12; a++) {
          const ang = (a / 12) * Math.PI * 2;
          const cand = { x: clamp(from.x + Math.cos(ang) * 260, -edge, edge), z: clamp(from.z + Math.sin(ang) * 260, -edge, edge) };
          if (terrain.heightAt(cand.x, cand.z) < -0.9) { far = cand; break; }
        }
      }
    } catch (err) { /* terrain probe is a nicety, not a need */ }
    const course = safe(() => m.waterPath(from.x, from.z, far.x, far.z)) || [far];
    if (!course.length) course.push(far);
    return course;
  }

  function spawnRaid(debugOpts) {
    const s = sim(), m = mil();
    if (!s || !m || m.outcome) return false;
    if (S.p.raid) return false;
    const castle = castleOf(0);
    if (!castle) return false;

    let landing = safe(() => m.planLanding(0, castle));
    if (!landing || !landing.shore) landing = myLanding(castle);
    if (!landing || !landing.shore) return false;

    const wave = S.p.wave + 1;
    const comp = debugOpts && debugOpts.units ? { units: debugOpts.units, warlord: false, beast: false } : raidComposition(wave);
    const spawn = offshorePoint(landing.water, castle);

    /* the longboat */
    const boatId = 'w1-' + (++m.boatSeq[1]);
    const armyId = 'tca1-' + (++S.seq.army);
    const boat = {
      id: boatId, kingdomId: 1, type: 'longboat', name: 'Reaver Longboat',
      state: 'sailing', shipyardId: null, slot: 0, buildTimer: 0,
      x: spawn.x, z: spawn.z, heading: Math.atan2(landing.water.x - spawn.x, landing.water.z - spawn.z),
      berth: null, landing: { x: landing.water.x, z: landing.water.z },
      landingShore: { x: landing.shore.x, z: landing.shore.z },
      armies: [armyId], armyId, loadTimer: 0,
      course: (safe(() => m.waterPath(spawn.x, spawn.z, landing.water.x, landing.water.z)) || [landing.water]),
      courseIdx: 0, autoSail: false, autoDisembark: true, autoReturn: false,
      boardX: null, boardZ: null, __tcReaver: true,
    };
    m.boats.set(boatId, boat);
    m.kingdom[1].boats.push(boatId);

    /* the warband */
    const bandName = pick(CFG.raids.bands) + (wave > 1 ? ' (wave ' + wave + ')' : '');
    const army = {
      id: armyId, kingdomId: 1, name: bandName, leaderId: null, soldiers: [],
      mission: 'embark', customPost: false, anchor: null, anchorBuildingId: null,
      anchorOrdinal: 900 + S.seq.army, formHeading: 0, boatId, targetCastleId: null,
    };
    m.armies.set(armyId, army);
    m.kingdom[1].armies.push(armyId);

    const soldiers = [];
    let slot = 0;
    for (const kind of comp.units) {
      const isArcher = kind === 'archer';
      const id = 's1-' + (++m.soldierSeq[1]);
      let hp = isArcher ? CFG.raids.raiderArcherHp : CFG.raids.raiderHp;
      if (kind === 'warlord') hp = CFG.raids.warlordHp;
      if (kind === 'beast') hp = CFG.raids.beastHp;
      const name = kind === 'warlord' ? 'Warlord ' + pick(CFG.raids.names)
        : kind === 'beast' ? 'The War-Beast'
        : 'Reaver ' + pick(CFG.raids.names);
      const soldier = {
        id, kingdomId: 1, name, type: isArcher ? 'archer' : 'knight',
        hp, maxHp: hp, armyId, slot: slot++,
        x: spawn.x, z: spawn.z, px: spawn.x, pz: spawn.z,
        heading: boat.heading, state: 'aboard', path: null, pathIndex: 0,
        targetRef: null, attackTimer: 0, scanTimer: Math.random() * 0.5, stuckFor: 0,
        __tcReaver: true, __tcKind: kind,
      };
      m.soldiers.set(id, soldier);
      m.kingdom[1].soldiers.push(id);
      army.soldiers.push(id);
      if (kind === 'warlord' || !army.leaderId) {
        if (kind === 'warlord' || slot === 1) army.leaderId = id;
      }
      soldiers.push(id);
    }
    if (!army.leaderId) army.leaderId = soldiers[0] || null;
    m.soldierVersion++; m.boatVersion++;

    const cap = CFG.raids.plunderCap(wave) * ((S.p.raidMod && S.p.raidMod.plunderMult) || 1);
    S.p.raid = {
      wave, soldiers, armyId, boatId, phase: 'sailing',
      plundered: 0, cap: cap, startedAt: now(), landedAt: null,
      /* [TC v2.8.2] snapshot the loss counters at sighted — the repelled report
         used to read r.lostAtStart which was never written, so every repelled
         raid claimed "the realm holds" even in ashes. */
      lostAtStart: S.p.stats.buildingsLost,
      /* [TC v2.8.2] keep the crisis card's promise on the record */
      honor: !!(S.p.raidMod && S.p.raidMod.honor),
      /* [TC v2.8.2] warlord is pushed BEFORE the beast — on beast-less waves it
         is the LAST soldier, not the second-to-last. */
      warlord: comp.warlord ? soldiers[soldiers.length - (comp.beast ? 2 : 1)] : null,
      beast: comp.beast ? soldiers[soldiers.length - 1] : null,
      warnedByCard: !!(S.p.raidMod),
    };
    S.p.raidMod = null;
    S.p.wave = wave;

    warSay('⚔ Longboats on the horizon — a reaver war-band (' + soldiers.length +
      ' strong) makes for your shores!');
    banner('⚔', 'REAVERS SIGHTED', 'A war-band of ' + soldiers.length + ' sails for your realm — man the walls!',
      landing.shore.x, landing.shore.z);
    log('raid wave', wave, 'spawned', soldiers.length, 'reavers');
    return true;
  }

  /* find the war-band again by its banner: any kingdom-1 host under a
   * reaver name IS the raid (the engine preserves army names through saves),
   * plus the longboat it came on. */
  function resolveRestoringRaid(r) {
    const m = mil(); if (!m) return false;
    let army = null;
    if (r.armyId && m.armies.has(r.armyId)) army = m.armies.get(r.armyId);
    if (!army) {
      for (const [, a] of m.armies) {
        if (a && a.kingdomId === 1 && isReaverBandName(a.name)) { army = a; break; }
      }
    }
    if (!army) return false;

    const soldiers = [];
    let warlord = null, beast = null;
    for (const sid of army.soldiers) {
      const sd = m.soldiers.get(sid);
      if (!sd || sd.kingdomId !== 1) continue;
      sd.__tcReaver = true;
      if (/^Warlord /.test(sd.name)) sd.__tcKind = 'warlord';
      else if (sd.name === 'The War-Beast') sd.__tcKind = 'beast';
      else sd.__tcKind = sd.__tcKind || 'raider';
      if (sd.__tcKind === 'warlord') warlord = sid;
      if (sd.__tcKind === 'beast') beast = sid;
      soldiers.push(sid);
    }
    if (!soldiers.length) return false;

    /* the longboat */
    let boatId = null;
    if (r.boatId && m.boats.has(r.boatId)) boatId = r.boatId;
    if (!boatId) {
      for (const [bid, b] of m.boats) {
        if (b && b.kingdomId === 1 && typeof b.name === 'string' &&
            b.name.indexOf('Reaver') >= 0) { boatId = bid; b.__tcReaver = true; break; }
      }
    }

    r.armyId = army.id;
    r.boatId = boatId;
    r.soldiers = soldiers;
    r.warlord = warlord; r.beast = beast;
    r.restoring = false;
    r.cap = r.cap || CFG.raids.plunderCap(r.wave || 1);
    /* a band that was withdrawing when the realm was saved stays at it:
     * they are boarding (or aboard) the longboat, not invading anew */
    if (r.phase !== 'withdraw') {
      r.phase = (army.mission === 'embark' || soldiers.every((id) => (m.soldiers.get(id) || {}).state === 'aboard'))
        ? 'sailing' : 'ashore';
      if (r.phase === 'ashore' && !r.landedAt) r.landedAt = now();
    } else {
      /* if the engine re-created the war-band fresh at sea, the old
       * withdrawal is void — treat it as a landing instead */
      const anyAboard = soldiers.some((id) => (m.soldiers.get(id) || {}).state === 'aboard');
      const boat = boatId ? m.boats.get(boatId) : null;
      if (!anyAboard && boat && (boat.state === 'sailing') ) {
        r.phase = 'sailing';
      } else if (!r.withdrawAt) {
        r.withdrawAt = now();
      }
    }
    m.soldierVersion++;
    log('raid re-acquired after load — ' + soldiers.length + ' reavers, phase ' + r.phase);
    sweepOrphanReavers();
    return true;
  }

  function raidTick(dt) {
    const r = S.p.raid; if (!r) return;
    const s = sim(), m = mil();

    /* a raid restored from a save — re-acquire the living war-band */
    if (r.restoring) {
      if (resolveRestoringRaid(r)) return;
      if (now() > (r.restoreDeadline || 0)) {
        /* no war-band ever stood up — the raid is quietly gone */
        S.p.raid = null;
        S.p.nextRaidAt = now() + CFG.raids.interval(S.p.wave) * rnd(0.85, 1.25);
        S.p.raidWarned = false;
      }
      return;
    }

    /* prune the fallen */
    r.soldiers = r.soldiers.filter((id) => m.soldiers.has(id));
    const army = m.armies.get(r.armyId);
    const boat = m.boats.get(r.boatId);

    if (!r.soldiers.length) { raidRepelled(r, army, boat); return; }
    if (!army) { removeRaid(false); return; }

    /* landing transition */
    if (r.phase === 'sailing') {
      if (army.mission === 'invade' || army.mission === 'garrison') {
        r.phase = 'ashore'; r.landedAt = now();
        const b = nearestPlayerBuilding(army.anchor ? army.anchor.x : null,
          army.anchor ? army.anchor.z : null);
        warSay('⚔ REAVERS ASHORE — ' + bandWord(r, army) + ' storms your coast' +
          (b ? ' by the ' + labelOf(b) : '') + '! Guard your stores!');
        const first = m.soldiers.get(r.soldiers[0]);
        if (first) banner('⚔', 'REAVERS ASHORE', 'The war-band storms the shore — drive them back into the sea!',
          first.x, first.z);
      } else if (now() - r.startedAt > CFG.raids.maxSailing) {
        /* becalmed or blocked — force the landing */
        if (boat) {
          safe(() => { boat.x = boat.landing.x; boat.z = boat.landing.z; boat.state = 'anchored'; boat.course = null; m.boatVersion++; });
          safe(() => m.disembark(boat, boat.landingShore || boat.landing));
        }
      }
      return;
    }

    if (r.phase === 'withdraw') {
      /* gather at the longboat, board her, and sail into legend */
      if (!boat) { removeRaid(false, 'The reavers slip away with their plunder'); return; }
      const waited = now() - (r.withdrawAt || r.startedAt);
      unstrandReavers(dt, r);

      /* keep the host pressing for the gangplank (the engine's own
       * boarding walker gives up on some ground — re-issue the order) */
      if (boat.state === 'loading') {
        for (const id of r.soldiers) {
          const sd = m.soldiers.get(id);
          if (!sd || sd.state === 'aboard' || sd.state === 'fight') continue;
          if (sd.state !== 'boarding' || !sd.path) {
            sd.state = 'boarding'; sd.targetRef = null;
            const bxp = (boat.boardX != null) ? boat.boardX : boat.x;
            const bzp = (boat.boardZ != null) ? boat.boardZ : boat.z;
            if (typeof m.setPath === 'function') safe(() => m.setPath(sd, bxp, bzp));
          }
        }
      }

      /* the skiff hauls the last of them aboard before the tide turns */
      const allAboard = r.soldiers.every((id) => {
        const sd = m.soldiers.get(id);
        return !sd || sd.state === 'aboard';
      });
      if (!allAboard && waited > 0.45 * DAY) {
        for (const id of r.soldiers) {
          const sd = m.soldiers.get(id);
          if (sd && sd.state !== 'aboard') {
            sd.state = 'aboard'; sd.path = null; sd.targetRef = null;
          }
        }
        m.soldierVersion++;
      }

      /* all aboard (or the tide won't wait): put to sea along the
       * deep-water escape lane */
      if ((boat.state === 'anchored' || boat.state === 'moored') &&
          (allAboard || waited > 0.6 * DAY)) {
        safe(() => {
          const flee = offshoreEscape(boat, r);
          boat.state = 'sailing';
          boat.course = flee; boat.courseIdx = 0;
          boat.autoSail = false; boat.autoDisembark = false; boat.autoReturn = false;
          m.boatVersion++;
          r.sailedAt = now();
        });
      }

      /* under way? let her run — gone once she clears the world's edge */
      if (boat.state === 'sailing') {
        const gone = Math.hypot(boat.x, boat.z) > 252 || (r.sailedAt && now() - r.sailedAt > 1.2 * DAY);
        if (gone || waited > 2.2 * DAY) {
          removeRaid(true, 'The reavers take to their longboat and sail away with ' +
            Math.round(r.plundered) + ' of plunder — the tide runs red behind them');
        }
        return;
      }

      /* the last resort — the band vanishes with the tide */
      if (waited > 2.2 * DAY) {
        removeRaid(true, 'The reavers take to their longboat and sail away with ' +
          Math.round(r.plundered) + ' of plunder — the tide runs red behind them');
      }
      return;
    }

    /* ---- ashore: plunder, torch, decide -------------------------------- */
    const t = now();
    unstrandReavers(dt, r);
    let stealing = 0;
    const stores = storageBuildingsOf(0);
    for (const id of r.soldiers) {
      const sd = m.soldiers.get(id); if (!sd || sd.state === 'aboard') continue;
      for (const st of stores) {
        if (dist2(sd.x, sd.z, st.x, st.z) < 6.2) { stealing++; break; }
      }
    }
    if (stealing > 0 && r.plundered < r.cap) {
      const take = Math.min(r.cap - r.plundered, stealing * CFG.raids.plunderPerRaider * dt);
      stealMixed(take);
      r.plundered += take;
    }

    const timeUp = t - (r.landedAt || r.startedAt) > CFG.raids.maxAshore;
    const full = r.plundered >= r.cap;
    if (full || timeUp) beginWithdraw(r, army, boat, full ?
      'The reavers have their fill — they turn for their longboat, heavy with plunder' :
      'Enough blood and smoke — the reavers turn for their longboat');
  }

  function bandWord(r, army) { return (army && army.name) || 'The war-band'; }

  /* a reaver can come ashore into a shallow pool with not one walkable
   * neighbour — the landing search names a beach, but the engine's
   * dispersal rings can still seat a man in the shallows. Such a soldier
   * can never path anywhere and stands in the sea for the whole raid
   * (seen in play: a war-band of six where one never left the water).
   * Stranded-ness is orthogonal to orders — a man can hold a wall
   * target from the middle of a pool and be no closer to walking — so
   * the test runs for fighters, marchers and garrison alike. After a
   * grace period the sea gives them up: one snap to the nearest open
   * cell and the band fights at full strength. */
  function unstrandReavers(dt, r) {
    const s = sim(), m = mil();
    if (!s || !s.grid || !m) return;
    const grid = s.grid;
    for (const id of r.soldiers) {
      const sd = m.soldiers.get(id); if (!sd || sd.state === 'aboard') continue;
      const ci = grid.cellIndex(sd.x, sd.z);
      const bad = ci < 0 || !grid.isPassable(ci);
      if (!bad) { sd.__tcStrand = 0; continue; }
      sd.__tcStrand = (sd.__tcStrand || 0) + dt;
      if (sd.__tcStrand < 6) continue;                 // the tide gets a fair try first
      const open = grid.nearestOpenCell(sd.x, sd.z, 10);
      if (open < 0) continue;                         // deep water — nothing to be done
      const c = grid.cellCenter(open);
      sd.x = sd.px = c.x; sd.z = sd.pz = c.z;
      sd.path = null; sd.pathFailAt = null; sd.stuckFor = 0;
      if (sd.state !== 'boarding') {
        /* a fresh start on dry land — the wall-siege nudge re-adopts
         * the man from here (its fight-orphan check will not, for his
         * target may be a wall he can now actually walk to) */
        sd.state = 'march'; sd.targetRef = null;
        if (sd.__tcSiege != null) sd.__tcSiege = false;
      }
      sd.__tcStrand = 0;
      m.soldierVersion++;
    }
  }

  function storageBuildingsOf(k) {
    const s = sim(); const out = [];
    for (const id of s.kingdoms[k].buildings) {
      const b = s.buildings.get(id);
      if (b && b.state === 'complete' &&
          (b.type === 'castle' || b.type === 'stockpile' || b.type === 'granary' || b.type === 'warehouse')) out.push(b);
    }
    return out;
  }

  function stealMixed(amount) {
    const s = sim();
    const res = s.kingdoms[0].resources;
    const weights = [['food', 3], ['wood', 2], ['gold', 1.5], ['stone', 1], ['bread', 1.2], ['planks', 0.8]];
    const avail = weights.filter((w) => (res[w[0]] || 0) > 0.5);
    if (!avail.length) return;
    let total = 0; for (const w of avail) total += w[1];
    for (const w of avail) {
      const share = amount * (w[1] / total);
      if (share > 0.01) safe(() => s.stealResources(0, w[0], share));
    }
  }

  function nearestPlayerBuilding(x, z) {
    const s = sim(); if (x == null) return null;
    let best = null, bd = Infinity;
    for (const id of s.kingdoms[0].buildings) {
      const b = s.buildings.get(id);
      if (!b || b.state !== 'complete') continue;
      const d = dist2(b.x, b.z, x, z);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }

  function labelOf(b) {
    try { const o8 = buildingRegistry(); return (o8 && o8[b.type] && o8[b.type].label) || b.type; }
    catch (e) { return b.type; }
  }
  function buildingRegistry() {
    /* the registry object is reachable through a def lookup on any placed building panel —
     * simpler: hard map for the labels we cite (keep independent of internals) */
    return BUILDING_LABELS;
  }
  const BUILDING_LABELS = {
    castle: 'Keep', house: 'House', woodcutter: 'Woodcutter', farm: 'Farm', quarry: 'Quarry',
    stockpile: 'Stockpile', coal_mine: 'Coal Mine', iron_mine: 'Iron Mine', gold_mine: 'Gold Mine',
    port: 'Port', townhouse: 'Townhouse', manor: 'Manor', orchard: 'Orchard', fishing_hut: 'Fishing Hut',
    granary: 'Granary', bakery: 'Bakery', market: 'Market', sawmill: 'Sawmill', stonecutter: 'Stonecutter',
    blacksmith: 'Blacksmith', warehouse: 'Warehouse', well: 'Well', tavern: 'Tavern', townhall: 'Town Hall',
    chapel: 'Chapel', church: 'Church', bank: 'Bank', archery_range: 'Archery Range', shipyard: 'Shipyard',
    barracks: 'Barracks', wood_wall: 'Wood Wall', stone_wall: 'Stone Wall', gate: 'Gate',
    gatehouse: 'Gatehouse', watchtower: 'Watch Tower', walltower: 'Wall Tower',
  };

  /* the keep is battered but never toppled by trials of the realm — a
   * sack ends in plunder and smoke, not the fall of the realm. (The rival
   * kingdom's own declared invasion can still win the war.) Returns the
   * damage to actually deal, or -1 to block the blow entirely. */
  function capKeepDamage(b, amt) {
    if (!b || b.type !== 'castle' || b.kingdomId !== 0) return amt;
    const KEEP_FLOOR = Math.max(220, Math.round((b.maxHealth || 3200) * 0.18));
    if (b.health - amt <= KEEP_FLOOR) {
      const dealt = Math.max(0, b.health - KEEP_FLOOR);
      return dealt > 0 ? dealt : -1;
    }
    return amt;
  }

  /* the keep battered to its floor — the reavers cry their fill and turn
   * for the longboat, heavy with plunder (once per raid) */
  function raidSatedTheKeep(dealt) {
    const r = S.p && S.p.raid;
    if (!r || r.phase === 'withdraw' || r.keepSated) return;
    r.keepSated = true;
    const m = mil();
    const army = r.armyId ? m.armies.get(r.armyId) : null;
    const boat = r.boatId ? m.boats.get(r.boatId) : null;
    r.plundered = r.cap;                                 // the sack counts as full plunder
    warSay('The reavers have battered the keep to its stones — glutted and wary, they turn for their longboat with all they can carry.');
    beginWithdraw(r, army, boat, null);
  }

  function beginWithdraw(r, army, boat, msg) {
    r.phase = 'withdraw'; r.withdrawAt = now();
    r.sailedAt = null;
    warSay(msg);
    const m = mil();
    safe(() => {
      if (!army) return;
      /* march the host back aboard the longboat — the engine's own boarding
       * flow (mission 'embark', boat 'loading', soldiers walk the gangplank) */
      if (boat) {
        const board = r.landingShore || { x: boat.x, z: boat.z };
        army.mission = 'embark'; army.targetCastleId = null; army.boatId = boat.id;
        if (!boat.armies.includes(army.id)) boat.armies.push(army.id);
        boat.armyId = boat.armyId || army.id;
        boat.boardX = board.x; boat.boardZ = board.z;
        if (boat.state === 'anchored' || boat.state === 'moored') {
          boat.state = 'loading';
          boat.loadTimer = Math.max(40, 60 + 1.5 * r.soldiers.length);
        }
        boat.autoSail = false; boat.autoDisembark = false; boat.autoReturn = false;
        for (const id of r.soldiers) {
          const sd = m.soldiers.get(id); if (!sd) continue;
          if (sd.state === 'aboard') continue;
          sd.state = 'boarding'; sd.targetRef = null; sd.path = null;
          if (typeof m.setPath === 'function') m.setPath(sd, board.x, board.z);
        }
        m.soldierVersion++; m.boatVersion++;
      } else {
        /* no hull left to board — wander home as a stray band */
        army.mission = 'garrison'; army.targetCastleId = null; army.boatId = null;
        army.anchor = null; army.anchorBuildingId = null;
        for (const id of r.soldiers) {
          const sd = m.soldiers.get(id); if (!sd) continue;
          sd.state = 'garrison'; sd.path = null; sd.targetRef = null;
        }
        m.soldierVersion++;
      }
    });
  }

  function raidRepelled(r, army, boat) {
    const s = sim(), m = mil();
    S.p.stats.raidsRepelled++;
    const kept = buildingsKeptThisRaid();
    /* [TC v2.8.2] a repel with nothing lost earns the Unburned deed's condition */
    if (kept) S.p.stats.losslessRepels = (S.p.stats.losslessRepels || 0) + 1;
    safe(() => s.grantXp(0, 18 + r.wave * 6));
    /* [TC v2.8.2] the "Stand to arms" crisis card promised a deed's worth of
       honour for repelling the full war-band it summoned — now it pays out. */
    if (r.honor) {
      safe(() => { s.grantResources(0, 'gold', 25); s.grantXp(0, 30); });
      warSay('🎖 The realm stood to arms as it was — and held. Honour is paid: +25 gold, +30 renown.');
    }
    warSay('⚔ The ' + bandWord(r, army) + ' is BROKEN — not one reaver stands upon the shore!' +
      (kept ? ' The realm holds unbroken.' : ' The town bears scars.'));
    banner('🛡', 'RAID REPELLED', 'The war-band is broken upon your shore' +
      (kept ? ' — the realm holds!' : ' — but the town bears scars'), null, null);
    removeRaid(false, null);
    checkDeeds();
  }

  function buildingsKeptThisRaid() {
    /* [TC v2.8.2] compare the loss counters against the snapshot taken when the
       band was sighted — the old stub always returned true, so every repelled
       raid reported the realm unbroken whatever the ashes said. */
    const r = S.p && S.p.raid;
    if (!r) return true;
    if (typeof r.lostAtStart !== 'number') return true;   // older saves: assume kept
    return S.p.stats.buildingsLost <= r.lostAtStart;
  }

  function removeRaid(withdrew, msg) {
    const m = mil(); const r = S.p && S.p.raid; if (!r) return;
    if (withdrew) S.p.stats.raidsWithdrawn++;

    /* remove soldiers + army + boat from the engine cleanly */
    safe(() => {
      for (const id of r.soldiers) {
        const sd = m.soldiers.get(id);
        if (sd) {
          m.soldiers.delete(id);
          const k = m.kingdom[1];
          if (k && Array.isArray(k.soldiers)) k.soldiers = k.soldiers.filter((x) => x !== id);
        }
      }
      if (r.armyId) {
        m.armies.delete(r.armyId);
        const k = m.kingdom[1];
        if (k && Array.isArray(k.armies)) k.armies = k.armies.filter((x) => x !== r.armyId);
        if (k && k.armyId === r.armyId) k.armyId = (k.armies && k.armies[0]) || null;
      }
      if (r.boatId) {
        const b = m.boats.get(r.boatId);
        if (b) { b.armies = []; b.armyId = null; }
        m.boats.delete(r.boatId);
        const k = m.kingdom[1];
        if (k && Array.isArray(k.boats)) k.boats = k.boats.filter((x) => x !== r.boatId);
      }
      m.soldierVersion++; m.boatVersion++;
    });
    if (msg) chron(0, 'war', msg);

    /* next tide */
    S.p.raid = null;
    S.p.nextRaidAt = now() + CFG.raids.interval(S.p.wave) * rnd(0.85, 1.25);
    S.p.raidWarned = false;
    checkDeeds();
  }

  /* ==================================================================== *
   * SECTION 10 — THE DRAGON
   * ==================================================================== */
  function dragonScheduleTick() {
    const s = sim(); if (!s || !S.p || S.p.dragon) return;
    if (S.p.dragonNextAt == null) return;
    if (s.time >= S.p.dragonNextAt) {
      /* stagger against active raids — the dragon waits a day */
      if (S.p.raid && S.p.raid.phase !== 'withdraw') {
        S.p.dragonNextAt = s.time + 0.8 * DAY; return;
      }
      spawnDragon();
    }
  }

  function spawnDragon(debug) {
    const s = sim(), m = mil();
    if (!s || !m || m.outcome || S.p.dragon) return false;
    const castle = castleOf(0); if (!castle) return false;

    const mod = S.p.__dragonMod || {};
    S.p.__dragonMod = null;
    const hp = CFG.dragon.hp + CFG.dragon.hpPerWave * S.p.wave + rnd(-40, 80);
    const visitLen = (typeof CFG.dragon.visitLen === 'function' ? CFG.dragon.visitLen() : CFG.dragon.visitLen) * (mod.short ? 0.6 : 1);
    const id = 's1-' + (++m.soldierSeq[1]);
    /* approach from over the sea: pick a seaward bearing from the keep */
    const ang = Math.random() * Math.PI * 2;
    const x = castle.x + Math.cos(ang) * 150, z = castle.z + Math.sin(ang) * 150;
    const soldier = {
      id, kingdomId: 1, name: 'The Dragon', type: 'knight',
      hp, maxHp: hp, armyId: null, slot: 0,
      x, z, px: x, pz: z, heading: Math.atan2(castle.x - x, castle.z - z),
      state: 'garrison', path: null, pathIndex: 0,
      targetRef: null, attackTimer: 0, scanTimer: 9999, stuckFor: 0,
      __tcDragon: true,
    };
    m.soldiers.set(id, soldier);
    m.kingdom[1].soldiers.push(id);
    m.soldierVersion++;

    S.p.dragon = {
      soldierId: id, hp0: hp, hpSeen: hp, slainHandled: false,
      phase: 'approach', target: { x: castle.x, z: castle.z },
      angle: 0, radius: rnd(CFG.dragon.circleR[0], CFG.dragon.circleR[1]),
      breatheCd: 4, endsAt: now() + visitLen,
      flyY: CFG.dragon.flyY, startedAt: now(), burned: 0, mild: !!mod.mild,
    };
    S.p.stats.dragonVisits++;
    S.p.dragonNextAt = now() + CFG.dragon.againAfter();

    warSay('🐉 A SHADOW CROSSES THE SUN — a dragon wings toward the realm!');
    banner('🐉', 'A DRAGON COMES', 'Towers and archers — bring the beast down before it fires the town!',
      castle.x, castle.z);
    log('dragon spawned, hp', hp);
    return true;
  }

  function dragonTick(dt) {
    const d = S.p.dragon; if (!d) return;
    const m = mil();
    let s = m.soldiers.get(d.soldierId);
    if (!s && d.restoring) {
      /* the engine may stand the dragon up a heartbeat after our bind */
      for (const [, sd] of m.soldiers) {
        if (sd && sd.kingdomId === 1 && sd.name === 'The Dragon') { d.soldierId = sd.id; s = sd; break; }
      }
      if (!s) {
        if (now() > (d.restoreDeadline || 0)) S.p.dragon = null;
        return;
      }
      d.restoring = false;
    }
    if (!s) { /* died through some path we missed */
      if (!d.slainHandled) { d.slainHandled = true; dragonSlain(); }
      return;
    }
    s.__tcDragon = true;
    d.hpSeen = s.hp;

    const castle = castleOf(0);
    const cx = castle ? castle.x : 0, cz = castle ? castle.z : 0;
    const t = now();
    let speed = CFG.dragon.speed;

    /* flee when badly wounded or time elapsed */
    const frac = s.hp / (d.hp0 || 1);
    if (d.phase !== 'flee' && (frac <= CFG.dragon.fleeAt || t >= d.endsAt)) {
      d.phase = 'flee';
      warSay('The dragon, sorely wounded, beats its wings and claws out to sea!');
    }

    if (d.phase === 'flee') {
      const dx = s.x - cx, dz = s.z - cz;
      const l = Math.hypot(dx, dz) || 1;
      moveDragon(s, dt, s.x + dx / l * 20, s.z + dz / l * 20, speed * 1.35);
      d.flyY += dt * 2.2;
      if (dist2(s.x, s.z, cx, cz) > 210) removeDragon(false, 'The dragon dwindles to a speck over the deep sea');
      return;
    }

    if (d.phase === 'approach') {
      const arrived = moveDragon(s, dt, cx, cz, speed);
      if (arrived || dist2(s.x, s.z, cx, cz) < d.radius + 8) { d.phase = 'circle'; d.angle = Math.atan2(s.z - cz, s.x - cx); }
      return;
    }

    if (d.phase === 'circle') {
      d.angle += (speed / Math.max(16, d.radius)) * dt * 0.55;
      const wob = Math.sin(t * 0.35) * 6;
      const tx = cx + Math.cos(d.angle) * (d.radius + wob);
      const tz = cz + Math.sin(d.angle) * (d.radius + wob);
      moveDragon(s, dt, tx, tz, speed * 0.9);
      d.flyY = CFG.dragon.flyY + Math.sin(t * 0.5) * 3.5;
      d.breatheCd -= dt;
      if (d.breatheCd <= 0) {
        const target = pickBreathTarget();
        if (target) {
          d.phase = 'breathe';
          d.target = { x: target.x, z: target.z };
          d.breatheT = 0;
        } else {
          d.breatheCd = 3;
        }
      } else if (d.mild && d.breatheCd < 5) {
        /* herds driven to the hills — the worm circles hungrily, fires less often */
        d.breatheCd = Math.max(d.breatheCd, rnd(6, 10));
      }
      return;
    }

    if (d.phase === 'breathe') {
      d.breatheT += dt;
      const tx = d.target.x, tz = d.target.z;
      moveDragon(s, dt, tx, tz, speed * 1.15);
      d.flyY = Math.max(12, CFG.dragon.flyY - d.breatheT * 5);
      if (dist2(s.x, s.z, tx, tz) < 13 || d.breatheT > 6) {
        /* FURY: fire the target and its neighbours, scorch soldiers below */
        showBreath(s.x, d.flyY + 0.6, s.z, tx, tz);
        dragonBreathHits(tx, tz);
        d.burned += 1;
        S.p.stats.burnedByDragon += 1;
        d.breatheCd = CFG.dragon.breathEvery * rnd(0.75, 1.35);
        d.phase = 'circle';
      }
      return;
    }
  }

  function moveDragon(s, dt, tx, tz, speed) {
    const dx = tx - s.x, dz = tz - s.z;
    const l = Math.hypot(dx, dz);
    if (l < 2.5) return true;
    const step = Math.min(l, speed * dt);
    s.px = s.x; s.pz = s.z;
    s.x += (dx / l) * step; s.z += (dz / l) * step;
    const want = Math.atan2(dx, dz);
    let turn = want - s.heading;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    s.heading += clamp(turn, -2.4 * dt, 2.4 * dt);
    return false;
  }

  function pickBreathTarget() {
    const s = sim();
    const f = featureSet();
    const cands = [];
    for (const id of s.kingdoms[0].buildings) {
      const b = s.buildings.get(id);
      if (!b || b.state !== 'complete' || b.kingdomId !== 0) continue;
      if (f.fire && isFlammable(b)) cands.push(b);
      else if (!f.fire && b.type !== 'castle') cands.push(b);
    }
    if (!cands.length) {
      for (const id of s.kingdoms[0].buildings) {
        const b = s.buildings.get(id);
        if (b && b.state === 'complete' && b.type !== 'castle') cands.push(b);
      }
    }
    /* a starving worm ravages the keep itself — battered by flame, but
     * never toppled (capKeepDamage holds the floor) */
    if (!cands.length) {
      const c = castleOf(0);
      if (c && c.state === 'complete' && capKeepDamage(c, 34) >= 34) cands.push(c);
    }
    return cands.length ? pick(cands) : null;
  }

  function dragonBreathHits(x, z) {
    const s = sim(), m = mil();
    const f = featureSet();
    /* ignite the target and close neighbours */
    const hit = [];
    for (const id of s.kingdoms[0].buildings) {
      const b = s.buildings.get(id);
      if (!b || b.state !== 'complete') continue;
      if (dist2(b.x, b.z, x, z) < 7.5) hit.push(b);
    }
    for (const b of hit) {
      if (f.fire && isFlammable(b)) igniteBuilding(b, rnd(CFG.fire.burn[0], CFG.fire.burn[1]), true);
      else {
        /* fireless realms (or stone that will not catch): raw damage — but
         * the keep is battered, never toppled, by dragon flame */
        const dealt = capKeepDamage(b, 34);
        if (dealt >= 0) safe(() => m.damageBuilding(b, dealt, 1));
      }
    }
    /* soldiers caught beneath the flame */
    for (const sd of m.soldiers.values()) {
      if (sd.kingdomId !== 0) continue;
      if (dist2(sd.x, sd.z, x, z) < 6) safe(() => m.damageSoldier(sd, CFG.dragon.breathDamage, 1));
    }
    if (hit.length) warSay('🐉 FIRE FROM ABOVE — the dragon breathes upon the ' + labelOf(hit[0]).toLowerCase() + '!');
  }

  function dragonSlain() {
    const s = sim();
    const gold = CFG.dragon.hoardGold(S.p.wave);
    S.p.stats.dragonsSlain++;
    safe(() => { s.grantResources(0, 'gold', gold); s.grantXp(0, 60); });
    warSay('🐉 THE DRAGON IS SLAIN — it falls from the sky, and its hoard (' + gold +
      ' gold) belongs to the realm! Bards will sing of this day.');
    banner('🐉', 'THE DRAGON IS SLAIN', 'The beast tumbles from the sky — its hoard of ' + gold + ' gold is yours!',
      null, null);
    removeDragon(true, null);
    checkDeeds();
  }

  function removeDragon(slain, msg) {
    const d = S.p && S.p.dragon; if (!d) return;
    /* [TC v2.8.2] record how this visit went, for the Wyrm-Ward deeds — the
       old checks read the LIFETIME burn count, so one bad first visit locked
       "fewer than three fires" away forever even after mild later visits. */
    const burns = d.burned || 0;
    if (S.p.stats) {
      if (burns === 0) S.p.stats.zeroBurnVisits = (S.p.stats.zeroBurnVisits || 0) + 1;
      else if (burns < 3) S.p.stats.mildBurnVisits = (S.p.stats.mildBurnVisits || 0) + 1;
    }
    safe(() => {
      const m = mil();
      const s = m.soldiers.get(d.soldierId);
      if (s) {
        m.soldiers.delete(d.soldierId);
        const k = m.kingdom[1];
        if (k && Array.isArray(k.soldiers)) k.soldiers = k.soldiers.filter((x) => x !== d.soldierId);
      }
      m.soldierVersion++;
    });
    S.p.dragon = null;
    if (msg) chron(0, 'war', msg);
    if (!slain) checkDeeds();
  }

  /* ==================================================================== *
   * SECTION 11 — FIRE
   * ==================================================================== */
  const FLAMMABLE = {
    house: 1, townhouse: 0.85, manor: 0.6, woodcutter: 1, farm: 1.15, orchard: 0.9,
    fishing_hut: 1, granary: 0.95, bakery: 1.1, market: 1, sawmill: 1.25, blacksmith: 0.8,
    warehouse: 1, stockpile: 1, tavern: 1.1, townhall: 0.7, chapel: 0.55, church: 0.3,
    archery_range: 1, barracks: 0.7, wood_wall: 1.2, gate: 1.15, walltower: 0.9, port: 0.7,
    shipyard: 0.9, coal_mine: 0.5, iron_mine: 0.5, gold_mine: 0.5, quarry: 0.3,
    stonecutter: 0.35, bank: 0.35, watchtower: 0.25, castle: 0, stone_wall: 0,
    gatehouse: 0.15, well: 0,
  };
  function isFlammable(b) {
    const w = FLAMMABLE[b && b.type];
    return w != null && w > 0 && b.state === 'complete' && b.kingdomId === 0;
  }
  function flammability(b) { return FLAMMABLE[b && b.type] || 0; }

  function igniteBuilding(b, duration, certain) {
    if (!b || !isFlammable(b)) return false;
    if (S.p.fires.length >= CFG.fire.maxFires && !fireOf(b.id)) return false;
    const existing = fireOf(b.id);
    if (existing) { existing.until = Math.max(existing.until, now() + duration * 0.6); return true; }
    const f = { id: b.id, until: now() + duration, nextSpread: now() + rnd(...CFG.fire.spreadEvery), byWell: false };
    S.p.fires.push(f);
    ensureFireVisual(f, b);
    chron(0, 'war', '🔥 Fire breaks out at the ' + labelOf(b).toLowerCase() + '!');
    return true;
  }

  function fireOf(id) { return S.p.fires.find((f) => f.id === id) || null; }

  function ensureFireVisual(f, b) {
    const v = S.visual;
    if (v.fires.has(f.id)) return;
    const vis = safe(() => makeFireVisual(b));
    if (vis) v.fires.set(f.id, vis);
  }

  function fireTick(dt) {
    const s = sim(), m = mil();
    if (!S.p.fires.length) return;
    const t = now();
    const winter = seasonId() === 3;
    const edict = S.p.edict;

    for (const fire of [...S.p.fires]) {
      const b = s.buildings.get(fire.id);
      if (!b || b.state !== 'complete' || b.health <= 0) { endFire(fire, false); continue; }

      /* wells of the quarter beat the flames down */
      let wells = 0;
      for (const id of s.kingdoms[0].buildings) {
        const w = s.buildings.get(id);
        if (w && w.type === 'well' && w.state === 'complete' && dist2(w.x, w.z, b.x, b.z) < CFG.fire.wellR) wells++;
      }
      const quench = wells > 0 ? CFG.fire.wellQuench * (edict === 'hearthwatch' ? 1.4 : 1) : 1;
      fire.byWell = wells > 0;
      /* damage over time */
      const dps = CFG.fire.dps(b) * (wells > 0 ? 0.55 : 1);
      safe(() => m.damageBuilding(b, dps * dt, 1));
      if (!s.buildings.has(fire.id) || b.health <= 0) { endFire(fire, false, true); continue; }

      /* spread */
      if (t >= fire.nextSpread) {
        fire.nextSpread = t + rnd(...CFG.fire.spreadEvery) * (winter ? 1.8 : 1);
        const chance = (winter ? CFG.fire.winterSpread : CFG.fire.spreadChance) *
          (edict === 'hearthwatch' ? 0.6 : 1);
        if (Math.random() < chance) {
          let best = null, bd = CFG.fire.spreadR;
          for (const id of s.kingdoms[0].buildings) {
            const nb = s.buildings.get(id);
            if (!nb || nb.id === b.id || !isFlammable(nb)) continue;
            if (S.p.fires.some((ff) => ff.id === nb.id)) continue;
            const d = dist2(nb.x, nb.z, b.x, b.z) - flammability(nb) * 1.5;
            if (d < bd) { bd = d; best = nb; }
          }
          if (best) {
            igniteBuilding(best, rnd(...CFG.fire.burn));
            warSay('🔥 The fire leaps to the ' + labelOf(best).toLowerCase() + '!');
          }
        }
      }

      /* expiry — wells swallow the burn's remaining time */
      if (wells > 0) fire.until -= (CFG.fire.wellQuench - 1) * dt;
      if (t >= fire.until) { endFire(fire, true); continue; }
    }
  }

  function endFire(fire, doused, silentOut) {
    const idx = S.p.fires.indexOf(fire);
    if (idx < 0) return;
    S.p.fires.splice(idx, 1);
    /* [TC v2.8.2] a work the fire carried off counts as lost — deaths by fire
       never reached the counter, so towns burned to stumps still "held". */
    if (silentOut && S.p && S.p.stats) S.p.stats.buildingsLost++;
    const v = S.visual;
    const vis = v.fires.get(fire.id);
    if (vis) {
      safe(() => { if (vis.root && vis.root.parent) vis.root.parent.remove(vis.root); });
      v.fires.delete(fire.id);
    }
    if (doused) {
      S.p.stats.firesDoused++;
      const b = sim().buildings.get(fire.id);
      if (b) chron(0, 'event', 'The fire at the ' + labelOf(b).toLowerCase() + ' is beaten out' +
        (fire.byWell ? ' — the wells of the quarter did their work' : '') + '.');
    }
    checkDeeds();
  }

  function seasonId() {
    try { return Math.max(0, Math.min(3, Math.floor(now() / DAY) % 4)); } catch (e) { return 0; }
  }

  /* ==================================================================== *
   * SECTION 12 — THE GREY PLAGUE
   * ==================================================================== */
  function housesOf(k) {
    const s = sim(); const out = [];
    for (const id of s.kingdoms[k].buildings) {
      const b = s.buildings.get(id);
      if (b && b.state === 'complete' && b.type === 'house' && (b.residents || []).length > 0) out.push(b);
    }
    return out;
  }

  function startPlague(opts) {
    const s = sim();
    if (!s || S.p.plague) return false;
    const o = opts || {};
    const houses = housesOf(0);
    if (!houses.length) return false;
    const seeds = Math.min(houses.length, o.seeds || 2);
    const infected = [];
    const shuffled = houses.slice().sort(() => Math.random() - 0.5);
    for (let i = 0; i < seeds; i++) infected.push(shuffled[i].id);
    S.p.plague = {
      houses: infected, immune: (o.immune || {}),
      startedAt: now(),
      endsAt: now() + rnd(...CFG.plague.duration) * (o.durationMult || 1),
      severity: o.severity || 1,
      lethality: (o.lethality != null ? o.lethality : 1) *
        (S.p.edict === 'sabbath' ? 0.65 : 1),
      deaths: 0, nextSpread: now() + rnd(...CFG.plague.spreadEvery),
      nextDeath: now() + rnd(...CFG.plague.deathEvery),
      announcedIn: infected.slice(),
    };
    safe(() => s.pushEventMods('plague walks the realm', CFG.plague.mods));
    warSay('☠ THE GREY FEVER — sickness walks the lanes of ' + s.kingdoms[0].name +
      '. Wells and prayer hasten the passing; watch the green miasma over stricken hearths.');
    banner('☠', 'THE GREY FEVER', 'Sickness spreads house to house — wells and houses of prayer beat it back.',
      s.buildings.get(infected[0]) ? s.buildings.get(infected[0]).x : null,
      s.buildings.get(infected[0]) ? s.buildings.get(infected[0]).z : null);
    log('plague started', infected.length, 'houses');
    return true;
  }

  function sanitizePlague(pl) {
    if (!pl || !Array.isArray(pl.houses)) return null;
    const s = sim();
    pl.houses = pl.houses.filter((id) => s.buildings.has(id));
    if (!pl.houses.length) return null;
    pl.immune = pl.immune || {};
    return pl;
  }

  function plagueTick(dt) {
    const pl = S.p.plague; if (!pl) return;
    const s = sim(), m = mil();
    const t = now();

    /* prune healed-away houses (building destroyed etc.) */
    pl.houses = pl.houses.filter((id) => {
      const b = s.buildings.get(id);
      return b && b.state === 'complete';
    });

    /* recovery per house */
    for (const id of [...pl.houses]) {
      const b = s.buildings.get(id); if (!b) continue;
      let heal = CFG.plague.baseHeal / pl.severity;
      for (const wid of s.kingdoms[0].buildings) {
        const w = s.buildings.get(wid); if (!w || w.state !== 'complete') continue;
        if (w.type === 'well' && dist2(w.x, w.z, b.x, b.z) < CFG.plague.wellR) { heal *= CFG.plague.wellHeal; break; }
      }
      for (const wid of s.kingdoms[0].buildings) {
        const w = s.buildings.get(wid); if (!w || w.state !== 'complete') continue;
        if (w.type === 'chapel' && dist2(w.x, w.z, b.x, b.z) < CFG.plague.chapelR) { heal *= CFG.plague.chapelHeal; break; }
        if (w.type === 'church' && dist2(w.x, w.z, b.x, b.z) < CFG.plague.churchR) { heal *= CFG.plague.churchHeal; break; }
      }
      if (S.p.edict === 'sabbath') heal *= 1.5;
      if (Math.random() < heal * dt) {
        /* recovered */
        pl.houses = pl.houses.filter((x) => x !== id);
        pl.immune[id] = t + 2 * DAY;
        chron(0, 'life', 'The fever loosens its grip on a hearth by the lanes');
      }
    }

    /* spread */
    if (t >= pl.nextSpread) {
      pl.nextSpread = t + rnd(...CFG.plague.spreadEvery);
      if (Math.random() < CFG.plague.spreadChance * pl.severity) {
        const houses = housesOf(0);
        const targets = houses.filter((h) => pl.houses.indexOf(h.id) < 0 &&
          !(pl.immune[h.id] > t) &&
          pl.houses.some((iid) => {
            const a = s.buildings.get(iid);
            return a && dist2(a.x, a.z, h.x, h.z) < CFG.plague.spreadR;
          }));
        if (targets.length) {
          const tgt = pick(targets);
          pl.houses.push(tgt.id);
          chron(0, 'event', '☠ The fever spreads to another hearth');
        }
      }
    }

    /* deaths */
    if (t >= pl.nextDeath) {
      pl.nextDeath = t + rnd(...CFG.plague.deathEvery);
      const stricken = pl.houses.map((id) => s.buildings.get(id)).filter(Boolean);
      for (const b of stricken) {
        if (Math.random() < CFG.plague.deathChance * pl.lethality) {
          const cid = (b.residents || [])[Math.floor(Math.random() * (b.residents || []).length)];
          if (cid && killCitizen(cid, 'the grey fever')) {
            pl.deaths++; S.p.stats.plagueDeaths++;
            break;
          }
        }
      }
    }

    /* end conditions */
    if (!pl.houses.length || t >= pl.endsAt) endPlague(false);
  }

  function killCitizen(cid, cause) {
    const s = sim();
    const c = s.citizens.get(cid);
    if (!c) return false;
    safe(() => {
      const home = c.homeId ? s.buildings.get(c.homeId) : null;
      if (home) home.residents = (home.residents || []).filter((x) => x !== cid);
      const job = c.jobId ? s.buildings.get(c.jobId) : null;
      if (job) job.workers = (job.workers || []).filter((x) => x !== cid);
      for (const b of s.buildings.values()) if (b.builders) b.builders = b.builders.filter((x) => x !== cid);
      s.releaseTreeReservation(cid);
      s.citizens.delete(cid);
      const k = s.kingdoms[c.kingdomId];
      if (k) k.citizens = k.citizens.filter((x) => x !== cid);
      if (c.kingdomId === 0) k.scar = Math.min(0.85, (k.scar || 0) + 0.06);
      s.citizenVersion++;
      s.renderEvents.push({ type: 'settler-left', citizenId: cid });
      s.addEvent(0, 'life', '☠ ' + c.name + ' is carried to the churchyard — taken by ' + cause);
    });
    return true;
  }

  function endPlague(silent) {
    const pl = S.p.plague; if (!pl) return;
    S.p.plague = null;
    S.p.plagueEnded = { deaths: pl.deaths, at: now() };
    safe(() => sim().popEventMods('plague walks the realm'));
    if (!silent) {
      const msg = pl.deaths === 0
        ? 'The grey fever passes — not one soul was lost. The healers are owed a debt the town will remember.'
        : 'The grey fever passes — ' + pl.deaths + ' soul' + (pl.deaths === 1 ? ' was' : 's were') +
          ' carried to the churchyard. The lanes breathe again.';
      chron(0, 'event', msg);
      banner('☠', 'THE FEVER BREAKS', msg, null, null);
    }
    checkDeeds();
  }

  /* ==================================================================== *
   * SECTION 13 — PETITIONS OF THE FOLK
   * ==================================================================== */
  const PETITIONS = [
    { id: 'pet_well', title: 'Cool water near the hearths', kind: 'build', type: 'well', count: 2,
      ask: 'Two more wells among the houses — the buckets travel too far.', xp: 14, gold: 14, food: 12 },
    { id: 'pet_tavern', title: 'A mug at day\u2019s end', kind: 'build', type: 'tavern', count: 1,
      ask: 'A tavern would lift our spirits when the work is done.', xp: 18, gold: 20, wood: 8 },
    { id: 'pet_chapel', title: 'A quiet house of prayer', kind: 'build', type: 'chapel', count: 1,
      ask: 'Give us a chapel — we would pray within sight of our own roofs.', xp: 18, gold: 16, stone: 6 },
    { id: 'pet_market', title: 'Stalls for our surplus', kind: 'build', type: 'market', count: 1,
      ask: 'A market square, so cart and coin may meet.', xp: 18, gold: 22 },
    { id: 'pet_bakery', title: 'Bread, not grain', kind: 'build', type: 'bakery', count: 1,
      ask: 'A bakery — warm loaves would glad every table.', xp: 18, gold: 18, food: 10 },
    { id: 'pet_granary', title: 'Stores against winter', kind: 'build', type: 'granary', count: 1,
      ask: 'A granary, before winter finds our shelves bare.', xp: 16, gold: 16, wood: 10 },
    { id: 'pet_orchard', title: 'Blossom and fruit', kind: 'build', type: 'orchard', count: 1,
      ask: 'An orchard — let the children know fruit besides barley.', xp: 14, gold: 12, food: 10 },
    { id: 'pet_townhall', title: 'A hall for the town', kind: 'build', type: 'townhall', count: 1,
      ask: 'A town hall, where the town may gather and be heard.', xp: 22, gold: 26 },
    { id: 'pet_barracks', title: 'A watch for the night', kind: 'build', type: 'barracks', count: 1,
      ask: 'Reavers sail these seas — a barracks would let us sleep.', xp: 20, gold: 24, tools: 2 },
    { id: 'pet_watch', title: 'Eyes on the coast', kind: 'build', type: 'watchtower', count: 1,
      ask: 'A watch tower above the shore — we fear what sails at dusk.', xp: 20, gold: 22, stone: 8 },
    { id: 'pet_food60', title: 'The stores must hold', kind: 'stock', key: 'food', value: 60,
      ask: 'Hold sixty food in the stores — appetite never sleeps.', xp: 16, gold: 14, food: 0 },
    { id: 'pet_wood80', title: 'Timber against the storms', kind: 'stock', key: 'wood', value: 80,
      ask: 'Eighty wood in the yards — the gales take what they please.', xp: 16, gold: 14, wood: 0 },
    { id: 'pet_happy', title: 'A merrier town', kind: 'happy', value: 0.68,
      ask: 'The town asks for joy — gardens, faith, full shelves and quiet nights.', xp: 22, gold: 26 },
    { id: 'pet_pop20', title: 'Twenty good subjects', kind: 'pop', value: 20,
      ask: 'Twenty souls a-growing — beds and bread for every one.', xp: 20, gold: 24 },
    { id: 'pet_walls', title: 'A ring of timber', kind: 'walls', value: 14,
      ask: 'Fourteen blocks of wall — the folk would feel the town enclosed.', xp: 20, gold: 22, stone: 6 },
  ];

  function petitionTick(dt) {
    const s = sim(); if (!s) return;

    /* check active petitions */
    for (const q of [...S.p.petitions]) {
      if (petitionDone(q)) { grantPetition(q); continue; }
      if (now() > q.until) { failPetition(q); }
    }

    /* offer a new one */
    if (S.p.petitionNextAt == null) S.p.petitionNextAt = now() + CFG.petitions.firstDay * 0 + 0; // handled at init
    if (!S.p.petitions.length && S.p.petitionNextAt != null && now() >= S.p.petitionNextAt) {
      if (s.kingdoms[0].citizens.length >= 8) offerPetition();
      S.p.petitionNextAt = now() + rnd(...CFG.petitions.every);
    }
  }

  function petitionProgress(q) {
    const s = sim();
    const def = PETITIONS.find((p) => p.id === q.id);
    if (!def) return { cur: 0, max: 1 };
    /* [v1.1.2] THE HONEST ASK: 'build'/'walls'/'pop'/'stock' petitions
     * once read the realm's CURRENT standing — a petition offered over
     * eight standing houses was satisfied in the same breath it was
     * asked, and the same ask paid out again and again across offers.
     * Progress is now measured from the moment the folk ask (the base
     * snapshotted at offer), and every ask grants at most once. */
    const base = (typeof q.base === 'number' && q.base > 0) ? q.base : 0;
    if (def.kind === 'build') return { cur: Math.min(def.count, Math.max(0, (safe(() => s.countBuilt(0, def.type)) || 0) - base)), max: def.count };
    if (def.kind === 'stock') return { cur: Math.min(def.value, Math.max(0, Math.floor(s.kingdoms[0].resources[def.key] || 0) - base)), max: def.value };
    if (def.kind === 'happy') return { cur: Math.round(100 * (s.kingdoms[0].happiness || 0)), max: Math.round(100 * def.value) };
    if (def.kind === 'pop') return { cur: Math.min(def.value, Math.max(0, s.kingdoms[0].citizens.length - base)), max: def.value };
    if (def.kind === 'walls') {
      let n = 0;
      for (const id of s.kingdoms[0].buildings) {
        const b = s.buildings.get(id);
        if (b && (b.type === 'wood_wall' || b.type === 'stone_wall')) n++;
      }
      return { cur: Math.min(def.value, Math.max(0, n - base)), max: def.value };
    }
    return { cur: 0, max: 1 };
  }

  function petitionDone(q) {
    const p = petitionProgress(q);
    return p.cur >= p.max;
  }

  function offerPetition(forced) {
    const s = sim();
    /* [v1.1.2] the done set is WIRED: an ask the folk already granted is
     * never offered again (it was computed and dropped on the floor). */
    const done = new Set(Object.keys(S.p.petitionsDone || {}));
    const active = new Set(S.p.petitions.map((q) => q.id));
    const cands = PETITIONS.filter((p) => !active.has(p.id) && !done.has(p.id));
    if (!cands.length) return null;
    /* weight toward things the realm lacks */
    let best = null, bs = -1;
    for (const c of cands) {
      const pr = petitionProgress({ id: c.id });
      let score = Math.random();
      if (pr.cur > 0 && pr.cur < pr.max) score += 0.6;         // partially built = eager folk
      if (pr.cur === 0) score += 0.25;
      if (score > bs) { bs = score; best = c; }
    }
    const def = best;
    /* the ask counts from NOW — whatever already stands is the floor,
     * not the answer */
    const raw = petitionProgress({ id: def.id });
    const q = {
      id: def.id, title: def.title, ask: def.ask,
      base: raw.cur,
      until: now() + rnd(...CFG.petitions.deadline), granted: false,
    };
    S.p.petitions.push(q);
    chron(0, 'quest', '📜 PETITION OF THE FOLK — ' + def.ask + ' (grant it within ' +
      Math.ceil((q.until - now()) / DAY) + ' days)');
    banner('📜', 'THE FOLK PETITION', def.ask, null, null);
    return q;
  }

  function grantPetition(q) {
    const s = sim();
    const def = PETITIONS.find((p) => p.id === q.id); if (!def) return;
    S.p.petitions = S.p.petitions.filter((x) => x !== q);
    S.p.stats.petitionsDone++;
    if (!S.p.petitionsDone) S.p.petitionsDone = {};
    S.p.petitionsDone[q.id] = true;                // [v1.1.2] once, ever
    safe(() => {
      if (def.gold) s.grantResources(0, 'gold', def.gold);
      if (def.food) s.grantResources(0, 'food', def.food);
      if (def.wood) s.grantResources(0, 'wood', def.wood);
      if (def.stone) s.grantResources(0, 'stone', def.stone);
      if (def.tools) s.grantResources(0, 'tools', def.tools);
      s.grantXp(0, def.xp || 15);
      s.recoverSpirit(0.05);
    });
    const bits = [];
    if (def.gold) bits.push('+' + def.gold + ' gold');
    if (def.food) bits.push('+' + def.food + ' food');
    if (def.wood) bits.push('+' + def.wood + ' wood');
    if (def.stone) bits.push('+' + def.stone + ' stone');
    if (def.tools) bits.push('+' + def.tools + ' tools');
    warSay('📜 The folk\u2019s petition is granted — ' + def.title.toLowerCase() + '. ' +
      'The town cheers its crown' + (bits.length ? ' (' + bits.join(', ') + ')' : '') + '!');
    checkDeeds();
  }

  function failPetition(q) {
    const s = sim();
    const def = PETITIONS.find((p) => p.id === q.id); if (!def) return;
    S.p.petitions = S.p.petitions.filter((x) => x !== q);
    safe(() => { s.recoverSpirit(-0.04); });
    chron(0, 'event', '📜 The day of the folk\u2019s petition passes unmet — "' +
      def.title + '" — and the town remembers.');
  }

  /* ==================================================================== *
   * SECTION 14 — DEEDS
   * ==================================================================== */
  const DEEDS = [
    { id: 'deed_first_watch', name: 'First Watch', desc: 'Repel your first reaver raid.',
      check: (p) => p.stats.raidsRepelled >= 1, gold: 15, xp: 20 },
    { id: 'deed_reavers_bane', name: 'Reavers\u2019 Bane', desc: 'Repel three reaver raids.',
      check: (p) => p.stats.raidsRepelled >= 3, gold: 35, xp: 40 },
    { id: 'deed_scourge', name: 'Scourge of the Sea', desc: 'Repel eight reaver raids.',
      check: (p) => p.stats.raidsRepelled >= 8, gold: 80, xp: 90 },
    { id: 'deed_unburned', name: 'Unburned', desc: 'Repel a raid without losing a single work to raiders or fire.',
      check: (p) => (p.stats.losslessRepels || 0) >= 1, gold: 25, xp: 30 },
    { id: 'deed_dragonbane', name: 'Dragonbane', desc: 'Slay the dragon.',
      check: (p) => p.stats.dragonsSlain >= 1, gold: 90, xp: 100 },
    { id: 'deed_wyrmward', name: 'Wyrm-Ward', desc: 'See off a dragon visit with fewer than three fires set.',
      check: (p) => (p.stats.mildBurnVisits || 0) >= 1,
      gold: 30, xp: 35 },
    { id: 'deed_wyrmward2', name: 'The Unkindled', desc: 'See off a dragon that never once breathed fire upon the town.',
      check: (p) => (p.stats.zeroBurnVisits || 0) >= 1, gold: 45, xp: 50 },
    { id: 'deed_healer', name: 'The Healer', desc: 'End the grey fever with no more than two souls lost.',
      check: (p) => p.plagueEnded && p.plagueEnded.deaths <= 2, gold: 40, xp: 45 },
    { id: 'deed_physician', name: 'The Physician', desc: 'End the grey fever without losing a single soul.',
      check: (p) => p.plagueEnded && p.plagueEnded.deaths === 0, gold: 60, xp: 70 },
    { id: 'deed_fireguard', name: 'Fireguard', desc: 'Beat out ten fires before they guttered on their own.',
      check: (p) => p.stats.firesDoused >= 10, gold: 30, xp: 35 },
    { id: 'deed_voice', name: 'Voice of the Folk', desc: 'Grant five petitions of the folk.',
      check: (p) => p.stats.petitionsDone >= 5, gold: 40, xp: 45 },
    { id: 'deed_petitioner', name: 'The Petitioner\u2019s Crown', desc: 'Grant twelve petitions of the folk.',
      check: (p) => p.stats.petitionsDone >= 12, gold: 90, xp: 95 },
    { id: 'deed_lawgiver', name: 'Lawgiver', desc: 'Enact an edict of the crown.',
      check: (p) => !!p.edict, gold: 10, xp: 12 },
    { id: 'deed_walled', name: 'A Walled Realm', desc: 'Twenty blocks of wall standing at once.',
      check: (p) => countWalls() >= 20, gold: 35, xp: 40 },
    { id: 'deed_host', name: 'A Standing Host', desc: 'Twelve soldiers under your banner at once.',
      check: (p) => countMySoldiers() >= 12, gold: 30, xp: 35 },
    { id: 'deed_great_realm', name: 'A Great Realm', desc: 'Forty souls beneath your roof.',
      check: (p) => sim() && sim().kingdoms[0].citizens.length >= 40, gold: 50, xp: 60 },
  ];

  function countWalls() {
    const s = sim(); if (!s) return 0;
    let n = 0;
    for (const id of s.kingdoms[0].buildings) {
      const b = s.buildings.get(id);
      if (b && (b.type === 'wood_wall' || b.type === 'stone_wall')) n++;
    }
    return n;
  }
  function countMySoldiers() {
    const m = mil(); if (!m) return 0;
    return (m.kingdom && m.kingdom[0] && m.kingdom[0].soldiers.length) || 0;
  }

  let deedCd = 0;
  function deedTick() {
    if (now() < deedCd) return;
    deedCd = now() + 2;
    checkDeeds();
  }

  function checkDeeds() {
    const s = sim(); if (!s || !S.p) return;
    for (const d of DEEDS) {
      if (S.p.deeds[d.id]) continue;
      let ok = false;
      safe(() => { ok = !!d.check(S.p); });
      if (ok) {
        S.p.deeds[d.id] = true;
        safe(() => {
          if (d.gold) s.grantResources(0, 'gold', d.gold);
          s.grantXp(0, d.xp || 20);
        });
        warSay('🏅 DEED DONE — ' + d.name + ': ' + d.desc + (d.gold ? ' (+' + d.gold + ' gold)' : ''));
      }
    }
  }

  /* ==================================================================== *
   * SECTION 15 — EDICTS OF THE CROWN
   * ==================================================================== */
  const EDICTS = [
    { id: 'none', name: 'No Standing Edict', icon: '—',
      blurb: 'The crown issues no special law. Let the realm run as it runs.' },
    { id: 'tithe', name: 'Tithe of the Tenth', icon: '🪙',
      blurb: 'A tenth part of every hearth\u2019s coin comes to the crown: a slow trickle of gold, though word of it cools the feet of would-be settlers.',
      mods: { immigration: 0.85 } },
    { id: 'hearthwatch', name: 'The Hearthwatch', icon: '🔥',
      blurb: 'Every household keeps a bucket and a watch at the lamp: fires gutter far faster and fever crawls slower — but the rounds cost the town some work.',
      mods: { work: 0.93 } },
    { id: 'opengates', name: 'The Open Gates', icon: '🚪',
      blurb: 'Throw the gates wide and cry the town\u2019s plenty abroad: settlers come running and work flows easy — but bold news of wealth carries across the water to reaver ears.',
      mods: { immigration: 1.3, work: 1.06 } },
    { id: 'sabbath', name: 'Sabbath of Bells', icon: '🔔',
      blurb: 'One day in seven the forges cool and the bells ring: the fever carries off fewer souls and the town\u2019s spirit slowly mends — at a small cost to the week\u2019s work.',
      mods: { work: 0.97 } },
  ];

  function enactEdict(id) {
    const s = sim();
    const def = EDICTS.find((e) => e.id === id);
    if (!def) return false;
    if (S.p.edict === id) return true;
    /* cooldown between switches: half a day */
    if (now() - S.p.edictAt < 0.5 * DAY && S.p.edict) {
      toast('The heralds need a moment before another proclamation (switch again shortly)');
      return false;
    }
    clearEdictMods();
    S.p.edict = id === 'none' ? null : id;
    S.p.edictAt = now();
    applyEdictMods(S.p.edict, false);
    chron(0, 'event', '⚖ EDICT — ' + (S.p.edict ? def.name + ': ' + def.blurb : 'The crown sets aside its special laws; the realm runs as it runs.'));
    checkDeeds();
    return true;
  }

  function applyEdictMods(id, silent) {
    const s = sim(); if (!s) return;
    const def = EDICTS.find((e) => e.id === id);
    if (def && def.mods) safe(() => s.pushEventMods('an edict is in force', def.mods));
  }
  function clearEdictMods() {
    const s = sim(); if (s) safe(() => s.popEventMods('an edict is in force'));
  }

  function edictTick(dt) {
    const s = sim(); if (!s) return;
    /* tithe: gold trickle */
    if (S.p.edict === 'tithe') {
      const pop = s.kingdoms[0].citizens.length;
      if (pop > 0) {
        const rate = 0.006 * Math.min(pop, 60) * (S.p.__titheAcc == null ? 1 : 1);
        S.p.__titheAcc = (S.p.__titheAcc || 0) + rate * dt;
        if (S.p.__titheAcc >= 1) {
          const whole = Math.floor(S.p.__titheAcc);
          S.p.__titheAcc -= whole;
          safe(() => s.grantResources(0, 'gold', whole));
        }
      }
    }
    /* sabbath: slow spirit mending */
    if (S.p.edict === 'sabbath') {
      S.p.__sabAcc = (S.p.__sabAcc || 0) + dt;
      if (S.p.__sabAcc > 30) { S.p.__sabAcc = 0; safe(() => s.recoverSpirit(0.01)); }
    }
  }

  /* ==================================================================== *
   * SECTION 16 — CRISIS EVENT CARDS
   * ==================================================================== */
  const EV = {
    longships: {
      id: 'tc-longships', title: 'Longships on the Tide', icon: '⚔',
      body: 'Fishermen run up the strand with the same word on every mouth: longboats, hull to hull, riding the tide toward your realm. The reavers come — and the crown has a day, no more, to make ready.',
      weight: 0, gates: {},
      durationDays: 0.01, mods: {},
      choices: [
        {
          label: 'Drill the watch day and night',
          hint: 'The war-band lands smaller (−2 reavers)',
          default: true,
          apply() { setRaidMod({ count: -2 }); return 'Every spare hand drills at the palisade — when the reavers land, they land against readier blades.'; },
        },
        {
          label: 'Bury the stores and shutter the granaries',
          hint: 'Reavers carry off far less plunder',
          apply() { setRaidMod({ plunderMult: 0.55 }); return 'Sacks go under floorboards and grain into clay pits — let the reavers scratch at bare boards.'; },
        },
        {
          label: 'Stand to arms as we are',
          hint: 'The full war-band comes — but the realm gains a deed\u2019s worth of honour if it is repelled',
          apply() { setRaidMod({ honor: true }); return 'No panic, no buried stores — the town stands as it stands, and the chronicle will say so.'; },
        },
      ],
    },
    fever: {
      id: 'tc-fever', title: 'The Grey Fever', icon: '☠',
      body: 'A grey-faced trader took a bed at a wayside hearth and never rose. By morning the lane coughs as one. The healers want to know how the crown will meet it.',
      weight: 0, gates: {},
      durationDays: 0.01, mods: {},
      choices: [
        {
          label: 'Quarantine and clean the wells',
          hint: 'Fewer deaths, slower spread — but work slows hard for the fever\u2019s run',
          default: true,
          apply() { startPlague({ seeds: 2, severity: 1.35, lethality: 0.5, durationMult: 1.15 }); return 'Shuttered doors, boiled water, lime on the doorsteps — the fever will run longer but take fewer.'; },
        },
        {
          label: 'Burn herbs and keep the forges lit (−20 food)',
          hint: 'Work barely falters, but the fever bites harder',
          apply() { sim().spendResources(0, 'food', 20); startPlague({ seeds: 3, severity: 1, lethality: 1.1, durationMult: 0.85 }); return 'Rosemary smoke in every doorway — the work never stops, though the coughing does not either.'; },
        },
        {
          label: 'Pray, and let it pass as it will',
          hint: 'A shorter fever, with chapels and churches softening it',
          apply() { startPlague({ seeds: 2, severity: 0.8, lethality: 1.25, durationMult: 0.8 }); return 'Bells at every hour and psalms in the lanes — the fever burns hot and short.'; },
        },
      ],
    },
    shadow: {
      id: 'tc-shadow', title: 'A Shadow at Noon', icon: '🐉',
      body: 'At noon the square went dark for a breath — a wingspan slid over the rooftops and was gone out to sea. The old folk say the mountain-country worm has marked the town\u2019s smoke.',
      weight: 0, gates: {},
      durationDays: 0.01, mods: {},
      choices: [
        {
          label: 'Man every tower and wall',
          hint: 'The dragon tires sooner and leaves earlier',
          default: true,
          apply() { setDragonMod({ short: true }); return 'Every arrow slit filled, every brazier fed — the beast will find no rest above this town.'; },
        },
        {
          label: 'Drive the herds to the hills (−15 food)',
          hint: 'The dragon fires fewer buildings',
          apply() { sim().spendResources(0, 'food', 15); setDragonMod({ mild: true }); return 'The lowing columns climb into the high woods — the worm will find thin smoke below it.'; },
        },
        {
          label: 'Go about your business',
          hint: 'The visit runs its full course',
          apply() { setDragonMod({}); return 'The crown will not blink first. Let it circle — roofs have burned before, and the town stands yet.'; },
        },
      ],
    },
    petition: {
      id: 'tc-petition', title: 'A Deputation at the Gate', icon: '📜',
      body: 'The folk have gathered at the keep\u2019s stair with a paper of marks and a spokesman who will not be hurried. They ask a thing of their crown — and they ask it while the wax is warm.',
      weight: 0, gates: {},
      durationDays: 0.01, mods: {},
      choices: [
        {
          label: 'Hear them — and swear it done',
          hint: 'A petition is set; grant it before its day passes for stores, gold and the folk\u2019s love',
          default: true,
          apply() { const q = offerPetition(true); return q ? '"It shall be so," says the crown — and the spokesman bows over the seal. (' + q.ask + ')' : 'The town\u2019s wants are already met — the deputation disperses in good order.'; },
        },
        {
          label: 'The crown has other cares',
          hint: 'No petition — the town bears a small scar',
          apply() { safe(() => sim().recoverSpirit(-0.03)); return 'The spokesman folds the paper without a word. The crowd goes home slowly, and the lanes are quiet at supper.'; },
        },
      ],
    },
  };

  function setRaidMod(mod) {
    if (!S.p) return;
    S.p.raidMod = Object.assign(S.p.raidMod || {}, mod);
    S.p.raidWarned = true;
    warSay('⚔ Word runs through the town — the reavers come. Make ready.');
  }
  function setDragonMod(mod) {
    if (!S.p) return;
    S.p.__dragonMod = Object.assign(S.p.__dragonMod || {}, mod);
    warSay('🐉 The dragon has marked the realm — towers and bows ready.');
  }

  /* ==================================================================== *
   * SECTION 17 — UI (banner, threat chip, TRIALS panel)
   * ==================================================================== */
  const CSS = [
    '#tc-trials { position: fixed; inset: 0; pointer-events: none; z-index: 44; font-family: Alegreya, "TC Naskh", Georgia, "Times New Roman", serif; }',
    '#tc-trials * { box-sizing: border-box; }',
    '#tc-trials button { font-family: inherit; }',
    /* [TC v3.2] THE ONE VOICE: banners, buttons and the browser all wear
     * the engine's own cold-steel skin — its panel recipe, its red for
     * threat (the red the engine's own war cards wear), its accent blue
     * for action, its Alegreya/Cinzel faces. One voice, no clash. */
    /* [TC v3.3] THE CLEAR LANE: the chip and the banners ride below the
     * tool hint pill (engine, top 86) and above the toast lane (engine,
     * top 152) — the centre column no longer stacks its warnings one
     * atop another, and the ambition band has gone to the left rail.
     * [v7.3] THE ONE LANE: the chip and the banners live in ONE stacked
     * container (#tct-lane, top 118) — the threat chip first, event
     * banners beneath it — so the two can never cover one another, and
     * the lane tells the toast lane (tc_ui) how far it has grown by
     * raising --tc-lane-extra: the engine's toasts step down to clear
     * whatever stands. */
    '#tct-lane { position: absolute; left: 50%; top: 118px; transform: translateX(-50%);',
    '  display: flex; flex-direction: column; align-items: center; gap: 8px;',
    '  pointer-events: none; z-index: 44; max-width: min(560px, 92vw); }',
    '#tct-lane > * { pointer-events: auto; }',
    '.tct-banner { min-width: 300px; max-width: min(560px, 92vw); padding: 10px 16px; border-radius: 9px;',
    '  border: 1px solid #c45c5c94; background: linear-gradient(180deg, #3a1c1cf0, #241012f5);',
    '  box-shadow: inset 0 1px 0 #ffffff1a, 0 10px 36px rgba(3,8,18,0.55), 0 0 0 1px rgba(3,8,18,0.35); color: #f6e9e9; display: flex; gap: 12px; align-items: center;',
    '  animation: tctIn .28s ease-out; }',
    '.tct-banner.good { border-color: #92b2d44d; background: linear-gradient(180deg, #223a5af0, #0f1726f5); color: #dde8f4; }',
    '.tct-banner .ic { font-size: 26px; line-height: 1; }',
    '.tct-banner .tt { font-family: Cinzel, Alegreya, Georgia, serif;',
    '  font-size: 12px; font-weight: 700; letter-spacing: .18em; color: #f3f7fd; }',
    '.tct-banner .tx { font-size: 12.5px; color: #dde8f4; margin-top: 2px; }',
    '.tct-banner.good .tx { color: #dde8f4; }',
    '.tct-banner .lk { margin-left: auto; }',
    /* [TC v5.5] the banner's own × — the trials' own steel-and-blue voice */
    '.tct-banner .bx { flex: none; width: 20px; height: 20px; margin-left: 2px;',
    '  align-self: flex-start; border-radius: 5px; border: 1px solid transparent;',
    '  background: transparent; color: #9fb1c6; font-size: 13px; line-height: 1;',
    '  font-family: Geist, Inter, Arial, sans-serif; cursor: pointer; padding: 0;',
    '  transition: color .15s ease, border-color .15s ease, background-color .15s ease; }',
    '.tct-banner .bx:hover { color: #f3f7fd; border-color: #92b2d44d; background: #223a5a8c; }',
    '#tc-trials .btn, #tc-rail-left .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; border-radius: 7px;',
    '  border: 1px solid #86a8ce4d; background: #223a5a8c; color: #f3f7fd;',
    '  padding: 6px 11px; font-size: 11px; font-weight: 700; letter-spacing: .05em; cursor: pointer;',
    '  box-shadow: inset 0 1px 0 #ffffff14;',
    '  transition: background .15s ease, border-color .15s ease, transform .12s ease; }',
    '#tc-trials .btn:hover, #tc-rail-left .btn:hover { background: #3e74b0a8; border-color: #84c4ff6b; }',
    '#tc-trials .btn:active, #tc-rail-left .btn:active { transform: translateY(1px); }',
    '#tc-trials .btn.sm, #tc-rail-left .btn.sm { padding: 4px 9px; font-size: 10.5px; }',
    '#tc-trials .btn.gold, #tc-rail-left .btn.gold { border-color: #84c4ff6b; background-color: #34669e94; color: #d6ecff;',
    '  background-image: linear-gradient(180deg, #aad6ff29 0%, #fff0 42%);',
    '  box-shadow: inset 0 1px 0 #d6ecff47, inset 0 0 0 1px #84c4ff24, 0 4px 14px rgba(3,10,22,0.4); }',
    '#tc-trials .btn.ghost, #tc-rail-left .btn.ghost { background: transparent; }',
    '#tc-trials .btn[disabled], #tc-rail-left .btn[disabled] { opacity: .45; cursor: default; filter: none; }',
    '.tct-chip { display: flex; align-items: center; gap: 9px; padding: 5px 12px; border-radius: 999px;',
    '  border: 1px solid #c45c5c94; background: #2a1214f0; color: #f6e9e9; font-size: 11.5px;',
    '  box-shadow: inset 0 1px 0 #ffffff14, 0 6px 22px rgba(3,8,18,0.45); animation: tctPulse 2.2s ease-in-out infinite; }',
    '.tct-chip b { color: #f0a0a0; letter-spacing: .04em; }',
    /* [v7.3] THE TWO RAILS: the TRIALS button is a full-width row of the
     * shared left column — the same width as the strip above it and the
     * browser below it, one rail one voice. The .tc-lone rule is the
     * no-rail fallback (this layer's own root, the old fixed spot). */
    '.tct-btn { position: relative; width: 100%; pointer-events: auto; }',
    '.tct-btn .btn { position: relative; width: 100%; justify-content: flex-start; gap: 7px; }',
    '#tc-trials .tct-btn.tc-lone { position: absolute; left: 8px; top: calc(var(--tc-rail-top, 64px) + 55px); width: auto; }',
    '.tct-dot { position: absolute; right: 9px; top: 50%; transform: translateY(-50%); width: 9px; height: 9px; border-radius: 50%;',
    '  background: #ff6568; box-shadow: 0 0 0 2px #0f1726; display: none; }',
    '.tct-btn.noticed .tct-dot { display: block; }',
    /* [v7.3] the browser rides the rail like the pulse above it — one
     * width (the engine's own tall-panel width), one edge; the fallback
     * keeps the old fixed spot. */
    '.tct-panel { position: relative; width: 100%; max-height: min(430px, 66vh);',
    '  pointer-events: auto; border-radius: 9px; border: 1px solid #92b2d442; background-color: #151f2ffa;',
    '  background-image: linear-gradient(180deg, #ffffff0e 0%, #fff0 34%);',
    '  backdrop-filter: blur(12px); box-shadow: inset 0 1px 0 #ffffff1a, inset 0 0 0 1px #92b2d412,',
    '    0 12px 44px rgba(3,8,18,0.55); color: #dde8f4;',
    '  display: flex; flex-direction: column; overflow: hidden; animation: tctIn .2s ease-out; }',
    '.tct-head { display: flex; align-items: center; justify-content: space-between; padding: 9px 12px;',
    '  border-bottom: 1px solid #92b2d429; }',
    '.tct-head b { font-family: Cinzel, Alegreya, Georgia, serif;',
    '  font-size: 11px; letter-spacing: .22em; color: #f3f7fd; }',
    '.tct-tabs { display: flex; gap: 4px; padding: 8px 10px 0; }',
    '.tct-tabs .tab { flex: 1; padding: 5px 4px; border-radius: 6px 6px 0 0; border: 1px solid transparent;',
    '  background: transparent; color: #9fb1c6; font-size: 10px; font-weight: 700; letter-spacing: .1em; cursor: pointer; }',
    '.tct-tabs .tab.on { background: #26456e94; border-color: #92b2d44d; color: #f3f7fd; }',
    '.tct-body { padding: 10px 12px; overflow-y: auto; font-size: 11.5px; line-height: 1.5; }',
    '.tct-body::-webkit-scrollbar { width: 8px; }',
    '.tct-body::-webkit-scrollbar-thumb { background: #92b2d457; border-radius: 4px; }',
    '#tc-trials .row { display: flex; align-items: center; gap: 8px; }',
    '#tc-trials .sep { height: 1px; background: #92b2d429; margin: 9px 0; }',
    '#tc-trials .k { color: #bcd3ea; font-weight: 700; }',
    '#tc-trials .dim { color: #9fb1c6; }',
    '#tc-trials .deed { display: flex; gap: 9px; padding: 7px 8px; border-radius: 7px; margin-bottom: 5px;',
    '  background-color: #24334a7a; background-image: linear-gradient(180deg, #ffffff0a 0%, #fff0 40%);',
    '  border: 1px solid #92b2d429; box-shadow: inset 0 1px 0 #ffffff12; }',
    '#tc-trials .deed.done { background-color: #2c4a70a8; border-color: #84c4ff47;',
    '  box-shadow: inset 0 1px 0 #d6ecff33; }',
    '#tc-trials .deed .med { font-size: 15px; }',
    '#tc-trials .deed .nm { font-weight: 800; color: #dde8f4; font-size: 11px; }',
    '#tc-trials .deed.done .nm { color: #bcd3ea; }',
    '#tc-trials .deed .ds { color: #c2d0df; font-size: 10.5px; }',
    '#tc-trials .edict { padding: 8px 9px; border-radius: 7px; margin-bottom: 6px; background-color: #24334a7a;',
    '  background-image: linear-gradient(180deg, #ffffff0a 0%, #fff0 40%);',
    '  border: 1px solid #92b2d429; box-shadow: inset 0 1px 0 #ffffff12; }',
    '#tc-trials .edict.on { border-color: #84c4ff47; background-color: #2c4a70a8; }',
    '#tc-trials .edict .nm { font-weight: 800; color: #dde8f4; }',
    '#tc-trials .edict .bl { color: #c2d0df; font-size: 10.5px; margin: 3px 0 5px; }',
    '#tc-trials .pet { padding: 8px 9px; border-radius: 7px; margin-bottom: 6px; background-color: #24334a7a;',
    '  background-image: linear-gradient(180deg, #ffffff0a 0%, #fff0 40%);',
    '  border: 1px solid #92b2d433; box-shadow: inset 0 1px 0 #ffffff12; }',
    '#tc-trials .pet .bar { height: 5px; border-radius: 999px; background: #1a2536; margin-top: 6px; overflow: hidden; }',
    '#tc-trials .pet .bar i { display: block; height: 100%; background: linear-gradient(90deg, #3a76b8, #7ab5e8); }',
    '#tc-trials .switch { display: flex; align-items: center; justify-content: space-between; padding: 7px 8px;',
    '  border-radius: 7px; margin-bottom: 5px; background-color: #24334a7a;',
    '  background-image: linear-gradient(180deg, #ffffff0a 0%, #fff0 40%);',
    '  border: 1px solid #92b2d429; box-shadow: inset 0 1px 0 #ffffff12; }',
    '#tc-trials .sw { width: 34px; height: 18px; border-radius: 999px; background: #1a2536;',
    '  border: 1px solid #92b2d442; position: relative; cursor: pointer; flex: none; }',
    '#tc-trials .sw i { position: absolute; left: 2px; top: 2px; width: 12px; height: 12px; border-radius: 50%;',
    '  background: #556a83; transition: transform .15s ease, background .15s ease; }',
    '#tc-trials .sw.on i { transform: translateX(16px); background: #7ab5e8; }',
    '@keyframes tctIn { from { opacity: 0; transform: translateY(-8px); } to { opacity: 1; transform: none; } }',
    '@keyframes tctPulse { 0%,100% { box-shadow: inset 0 1px 0 #ffffff14, 0 6px 22px rgba(3,8,18,0.45); } 50% { box-shadow: inset 0 1px 0 #ffffff14, 0 6px 26px rgba(192,74,74,0.4); } }',
  ].join('\n');

  function uiRoot() {
    let r = document.getElementById('tc-trials');
    if (!r) {
      r = document.createElement('div');
      r.id = 'tc-trials';
      const style = document.createElement('style');
      style.textContent = CSS;
      r.appendChild(style);
      document.body.appendChild(r);
    }
    return r;
  }

  function ensureUI() {
    if (S.uiBuilt) { syncUIVisible(); return; }
    const root = uiRoot();
    root.innerHTML = '';
    const style = document.createElement('style');
    style.textContent = CSS;
    root.appendChild(style);

    /* [v7.3] THE ONE LANE — one stacked container for the centre column:
     * the threat chip first, event banners beneath it. The two can never
     * cover one another again, and syncLane() tells the toast lane
     * (tc_ui) how far down the lane has grown via --tc-lane-extra. */
    const lane = document.createElement('div');
    lane.id = 'tct-lane';
    root.appendChild(lane);

    /* banner holder */
    const banners = document.createElement('div');
    banners.id = 'tct-banners';
    banners.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:8px;';
    lane.appendChild(banners);

    /* threat chip */
    const chip = document.createElement('div');
    chip.className = 'tct-chip';
    chip.style.display = 'none';
    lane.appendChild(chip);

    /* trials button */
    const btn = document.createElement('div');
    btn.className = 'tct-btn';
    btn.innerHTML = '<button class="btn" id="tct-open">⚔ TRIALS</button><span class="tct-dot"></span>';

    /* panel */
    const panel = document.createElement('div');
    panel.className = 'tct-panel';
    panel.id = 'tc-trials-panel';
    panel.style.display = 'none';

    /* [v7.3] THE TWO RAILS: the button and the browser ride the shared
     * left column (tc_rail v2) — one edge, one width, one gap; they keep
     * their own display toggles (a hidden child collapses and the column
     * heals). Without the rail they stand in this layer's own root with
     * the .tc-lone fixed placement, exactly as they always did. */
    const rail = window.__tcRail;
    if (rail && rail.mountLeft) {
      rail.mountLeft('trials-btn', btn, 20);
      rail.mountLeft('trials-panel', panel, 22);
    } else {
      btn.classList.add('tc-lone');
      panel.classList.add('tc-lone');
      root.appendChild(btn);
      root.appendChild(panel);
    }

    document.getElementById('tct-open').addEventListener('click', () => togglePanel());
    S.uiBuilt = true;
    syncUIVisible();
  }

  /* [v7.3] THE LANE'S OWN RULER — called whenever the chip or a banner
   * changes: the lane's real bottom tells the toast lane how much room
   * it must leave. The chip alone fits the 118–148 gap the toasts'
   * baseline (152) already leaves; banners standing beneath it push the
   * toasts down by exactly their measure, never a fixed guess. */
  function syncLane() {
    safe(() => {
      const lane = document.getElementById('tct-lane');
      if (!lane) return;
      const chip = lane.querySelector('.tct-chip');
      const banners = document.getElementById('tct-banners');
      const chipUp = chip && chip.style.display !== 'none';
      const bannerUp = banners && banners.children.length > 0;
      if (!chipUp && !bannerUp) {
        document.body.style.setProperty('--tc-lane-extra', '0px');
        return;
      }
      const r = lane.getBoundingClientRect();
      const extra = Math.max(0, Math.round(r.bottom) - 148);
      document.body.style.setProperty('--tc-lane-extra', extra + 'px');
    });
  }

  function syncUIVisible() {
    const root = document.getElementById('tc-trials');
    if (!root) return;
    const inMatch = !!(S.sim && S.p);
    root.style.display = inMatch ? '' : 'none';
    if (!inMatch) {
      /* belt and braces: nothing of the trials may linger over the lobby */
      try {
        const chip = root.querySelector('.tct-chip');
        if (chip) chip.style.display = 'none';
        const banners = document.getElementById('tct-banners');
        if (banners) banners.innerHTML = '';
        const panel = document.getElementById('tc-trials-panel') || root.querySelector('.tct-panel');
        if (panel) panel.style.display = 'none';
        syncLane();
      } catch (err) {}
    }
  }

  function banner(icon, title, text, x, z) {
    try {
      const holder = document.getElementById('tct-banners');
      if (!holder) return;
      const b = document.createElement('div');
      b.className = 'tct-banner' + (/REPELLED|SLAIN|BREAKS|FEVER BREAKS|granted/i.test(title) ? ' good' : '');
      b.innerHTML = '<div class="ic">' + icon + '</div><div><div class="tt">' + esc(title) + '</div>' +
        '<div class="tx">' + esc(text) + '</div></div>' +
        (x != null ? '<div class="lk"><button class="btn sm">LOOK</button></div>' : '') +
        '<button class="bx" aria-label="Dismiss" title="Dismiss">×</button>';
      if (x != null) {
        b.querySelector('.lk .btn').addEventListener('click', () => { focus(x, z); dismiss(); });
      }
      /* [TC v5.5] the banner carries its own × — one click and it is gone at
       * once; a notice nobody asked to keep never outstays its welcome. */
      b.querySelector('.bx').addEventListener('click', (ev) => { ev.stopPropagation(); dismiss(); });
      holder.appendChild(b);
      const dismiss = () => { try { b.remove(); syncLane(); } catch (e) {} };
      /* stack: keep at most 2 banners */
      while (holder.children.length > 2) holder.removeChild(holder.firstChild);
      setTimeout(dismiss, 6000);
      syncLane();
      noticePanel();
    } catch (err) { /* visuals only */ }
  }

  function noticePanel() {
    const btn = document.querySelector('.tct-btn');
    if (btn) btn.classList.add('noticed');
  }

  function togglePanel(force) {
    S.panelOpen = force != null ? force : !S.panelOpen;
    const panel = document.getElementById('tc-trials-panel');
    if (panel) panel.style.display = S.panelOpen ? 'flex' : 'none';
    if (S.panelOpen) {
      const btn = document.querySelector('.tct-btn');
      if (btn) btn.classList.remove('noticed');
      renderPanel();
    }
  }

  function chipHTML() {
    const parts = [];
    if (S.p) {
      const r = S.p.raid;
      if (r) {
        const m = mil();
        const n = r.soldiers ? r.soldiers.filter((id) => m && m.soldiers.has(id)).length : 0;
        if (r.phase === 'sailing') parts.push({ ic: '⚔', t: '<b>REAVERS INBOUND</b> — ' + n + ' longboat raiders approach the shore' });
        else if (r.phase === 'withdraw') parts.push({ ic: '⚔', t: '<b>REAVERS WITHDRAW</b> — ' + n + ' left, carrying ' + Math.round(r.plundered) + ' plunder' });
        else parts.push({ ic: '⚔', t: '<b>REAVERS ASHORE</b> — ' + n + ' raiders · plunder taken: ' + Math.round(r.plundered) + ' / ' + Math.round(r.cap) });
      }
      const d = S.p.dragon;
      if (d) {
        const hp = Math.max(0, Math.round((d.hpSeen || 0) / (d.hp0 || 1) * 100));
        parts.push({ ic: '🐉', t: '<b>DRAGON ' + (d.phase === 'flee' ? 'FLEEING' : 'OVERHEAD') + '</b> — vitality ' + hp + '%' });
      }
      const pl = S.p.plague;
      if (pl) parts.push({ ic: '☠', t: '<b>GREY FEVER</b> — ' + pl.houses.length + ' hearths stricken' });
      if (S.p.fires && S.p.fires.length) parts.push({ ic: '🔥', t: '<b>FIRE</b> — ' + S.p.fires.length + ' burning' });
    }
    return parts;
  }

  let chipLook = null;
  function syncChip() {
    try {
      const chip = document.querySelector('.tct-chip');
      if (!chip) return;
      const parts = chipHTML();
      if (!parts.length) { chip.style.display = 'none'; chipLook = null; syncLane(); return; }
      chip.style.display = 'flex';
      const p = parts[0];
      chip.innerHTML = '<span>' + p.ic + '</span><span>' + p.t + '</span>' +
        (chipLook ? '<button class="btn sm">LOOK</button>' : '');
      const lookBtn = chip.querySelector('button');
      if (lookBtn && chipLook) lookBtn.addEventListener('click', () => focus(chipLook.x, chipLook.z));
      /* where does LOOK go? the most urgent thing */
      chipLook = lookPoint();
      syncLane();
    } catch (err) {}
  }

  function lookPoint() {
    const m = mil(); if (!m || !S.p) return null;
    if (S.p.raid && S.p.raid.soldiers.length) {
      const s = m.soldiers.get(S.p.raid.soldiers[0]);
      if (s) return { x: s.x, z: s.z };
    }
    if (S.p.dragon) {
      const s = m.soldiers.get(S.p.dragon.soldierId);
      if (s) return { x: s.x, z: s.z };
    }
    if (S.p.fires && S.p.fires.length) {
      const b = sim().buildings.get(S.p.fires[0].id);
      if (b) return { x: b.x, z: b.z };
    }
    if (S.p.plague && S.p.plague.houses.length) {
      const b = sim().buildings.get(S.p.plague.houses[0]);
      if (b) return { x: b.x, z: b.z };
    }
    return null;
  }

  /* ---- the panel ------------------------------------------------------ */
  function renderPanel() {
    const panel = document.getElementById('tc-trials-panel');
    if (!panel || !S.panelOpen || !S.p) return;
    const f = featureSet() || { raids: false, dragon: false, plague: false, fire: false, petitions: false };
    const s = sim();
    const p = S.p;

    const tabs = [
      ['overview', 'REALM'], ['deeds', 'DEEDS'], ['edicts', 'EDICTS'], ['laws', '…'],
    ];
    /* the 4th tab is settings */
    const tabDefs = [['overview', 'REALM'], ['deeds', 'DEEDS'], ['edicts', 'EDICTS'], ['settings', 'SET']];

    let head = '<div class="tct-head"><b>TRIALS OF THE REALM</b>' +
      '<button class="btn sm ghost" id="tct-close">✕</button></div>';
    let tabsHtml = '<div class="tct-tabs">' + tabDefs.map((t) =>
      '<div class="tab' + (S.tab === t[0] ? ' on' : '') + '" data-tab="' + t[0] + '">' + t[1] + '</div>').join('') + '</div>';

    let body = '';
    if (S.tab === 'overview') {
      const raidStatus = p.raid
        ? (p.raid.phase === 'sailing' ? '<span class="k">A war-band sails for your shores</span>'
          : p.raid.phase === 'withdraw' ? '<span class="k">The reavers are withdrawing to their longboat</span>'
          : '<span class="k">Reavers ashore — drive them into the sea</span>')
        : (f.raids && p.nextRaidAt != null
          ? 'The seas are quiet — scouts look for sails around <span class="k">day ' + dayOf(p.nextRaidAt) + '</span>'
          : 'The seas are quiet.');
      body += '<div>' + raidStatus + '</div>';
      if (p.raid) {
        body += '<div class="dim">Wave ' + p.raid.wave + ' · plunder taken ' + Math.round(p.raid.plundered) +
          ' / ' + Math.round(p.raid.cap) + ' · ' + (p.raid.soldiers.filter((id) => mil().soldiers.has(id)).length) + ' reavers afoot</div>';
      }
      body += '<div class="sep"></div>';

      const dragonStatus = p.dragon
        ? '<span class="k">A dragon wheels above the realm — vitality ' + Math.max(0, Math.round((p.dragon.hpSeen || 0) / (p.dragon.hp0 || 1) * 100)) + '%</span>'
        : (f.dragon && p.dragonNextAt != null && p.dragonNextAt < Infinity
          ? 'No shadow on the sun of late.' : 'No dragon has yet marked the town.');
      body += '<div>' + dragonStatus + '</div>';
      body += '<div class="sep"></div>';

      const plagueStatus = p.plague
        ? '<span class="k">The grey fever walks the lanes</span> — ' + p.plague.houses.length + ' hearths stricken, ' + p.plague.deaths + ' carried to the churchyard'
        : (p.plagueEnded ? 'The fever has passed (' + p.plagueEnded.deaths + ' lost). The lanes breathe again.' : 'The lanes are healthy.');
      body += '<div>☠ ' + plagueStatus + '</div>';
      body += '<div class="sep"></div>';

      if (p.fires && p.fires.length) {
        body += '<div>🔥 <span class="k">' + p.fires.length + ' fire' + (p.fires.length > 1 ? 's' : '') + ' burn' + (p.fires.length > 1 ? '' : 's') + '</span> — wells within reach beat them down</div>';
        body += '<div class="sep"></div>';
      }

      /* petitions */
      if (p.petitions && p.petitions.length) {
        for (const q of p.petitions) {
          const pr = petitionProgress(q);
          const pct = Math.min(100, Math.round(pr.cur / pr.max * 100));
          const daysLeft = Math.max(0, Math.ceil((q.until - now()) / DAY));
          body += '<div class="pet"><div class="row"><div style="flex:1"><b>📜 ' + esc(q.title) + '</b>' +
            '</div><span class="dim">' + daysLeft + 'd</span></div>' +
            '<div class="dim" style="font-size:10.5px">' + esc(q.ask) + '</div>' +
            '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
            '<div class="dim" style="font-size:10px">' + pr.cur + ' / ' + pr.max + '</div></div>';
        }
      } else if (f.petitions) {
        body += '<div class="dim">📜 No open petition — the folk know the crown listens.</div>';
      }

      body += '<div class="sep"></div>';
      body += '<div class="dim">Raids repelled: <span class="k">' + p.stats.raidsRepelled + '</span> · ' +
        'withdrawn with plunder: <span class="k">' + p.stats.raidsWithdrawn + '</span> · ' +
        'dragons slain: <span class="k">' + p.stats.dragonsSlain + '</span><br>' +
        'Fires doused: <span class="k">' + p.stats.firesDoused + '</span> · ' +
        'petitions granted: <span class="k">' + p.stats.petitionsDone + '</span> · ' +
        'deeds: <span class="k">' + Object.keys(p.deeds).length + ' / ' + DEEDS.length + '</span></div>';
      body += '<div class="sep"></div>';
      body += '<div class="dim" style="font-size:10.5px">How the trials work — reavers sail from the deep and land where your stores are richest; towers, walls, gates and hosts fight them with the realm\u2019s own steel. Fire leaps roof to roof; wells starve it. The fever passes between hearths; wells and houses of prayer hasten its end. Petitions and deeds are the folk\u2019s memory of their crown.</div>';
    }

    if (S.tab === 'deeds') {
      for (const d of DEEDS) {
        const done = !!p.deeds[d.id];
        body += '<div class="deed' + (done ? ' done' : '') + '"><div class="med">' + (done ? '🏅' : '▫') + '</div>' +
          '<div><div class="nm">' + esc(d.name) + '</div><div class="ds">' + esc(d.desc) + '</div>' +
          (done ? '' : '<div class="ds dim">reward: ' + (d.gold || 0) + ' gold, ' + (d.xp || 20) + ' xp</div>') + '</div></div>';
      }
    }

    if (S.tab === 'edicts') {
      body += '<div class="dim" style="margin-bottom:8px">One edict may stand at a time. Each shapes the realm in its own way — choose with care.</div>';
      for (const e of EDICTS) {
        const on = (p.edict || 'none') === e.id;
        body += '<div class="edict' + (on ? ' on' : '') + '"><div class="row"><div style="flex:1"><span>' + e.icon + '</span> <span class="nm">' + esc(e.name) + '</span></div>' +
          (on ? '<span class="k" style="font-size:10px">IN FORCE</span>'
            : '<button class="btn sm" data-edict="' + e.id + '">PROCLAIM</button>') + '</div>' +
          '<div class="bl">' + esc(e.blurb) + '</div></div>';
      }
    }

    if (S.tab === 'settings') {
      const isCreative = s.rules.mode === 'creative';
      body += '<div class="dim" style="margin-bottom:8px">' +
        (isCreative ? 'Creative realm — trials are off until switched on.' :
          'Kingdom realm — trials are on. Switch any off for a gentler reign.') + '</div>';
      const defs = [
        ['raids', 'Reaver raids', 'Longboat war-bands plunder and torch the realm'],
        ['dragon', 'The dragon', 'A fire-breathing wyrm may mark the town'],
        ['fire', 'Spreading fire', 'Fires leap roof to roof; wells beat them down'],
        ['plague', 'The grey fever', 'Sickness spreads hearth to hearth and carries folk off'],
        ['petitions', 'Petitions', 'The folk ask works of their crown'],
      ];
      for (const d of defs) {
        const on = !!f[d[0]];
        body += '<div class="switch"><div><b>' + d[1] + '</b><div class="dim" style="font-size:10px">' + d[2] + '</div></div>' +
          '<div class="sw' + (on ? ' on' : '') + '" data-set="' + d[0] + '"><i></i></div></div>';
      }
      if (s.creative && s.creative.peace) {
        body += '<div class="sep"></div><div class="dim">The creative rule "Peace" is in force — raiders and dragons hold off entirely while it stands.</div>';
      }
    }

    panel.innerHTML = head + tabsHtml + '<div class="tct-body">' + body + '</div>';

    /* wire */
    panel.querySelector('#tct-close').addEventListener('click', () => togglePanel(false));
    panel.querySelectorAll('.tab').forEach((el) => {
      el.addEventListener('click', () => { S.tab = el.getAttribute('data-tab'); renderPanel(); });
    });
    panel.querySelectorAll('[data-edict]').forEach((el) => {
      el.addEventListener('click', () => { enactEdict(el.getAttribute('data-edict')); renderPanel(); });
    });
    panel.querySelectorAll('[data-set]').forEach((el) => {
      el.addEventListener('click', () => {
        const key = el.getAttribute('data-set');
        const cur = featureSet() || {};
        const set = Object.assign({}, (S.p.settings || {}));
        set[key] = !cur[key];
        S.p.settings = set;
        /* a trial switched on mid-realm must still find its place on the calendar */
        scheduleInitial();
        renderPanel();
      });
    });
  }

  /* refresh the open panel every couple of seconds */
  let panelRefreshT = 0;
  setInterval(() => {
    if (S.panelOpen && S.sim && performance.now() - panelRefreshT > 2000) {
      panelRefreshT = performance.now();
      try { renderPanel(); } catch (e) {}
    }
  }, 900);

  /* ==================================================================== *
   * SECTION 18 — THE FRAME LOOP (visuals only; sim logic is sim-ticked)
   * ==================================================================== */
  let lastFrame = 0;
  function frameLoop(ts) {
    requestAnimationFrame(frameLoop);
    try {
      if (!S.sim || !S.p || !S.sim.military) { S.visual.three = null; return; }
      const dt = Math.min(0.1, (ts - lastFrame) / 1000 || 0.016);
      lastFrame = ts;
      const t = ts / 1000;

      /* dragon mesh follows its soldier */
      const d = S.p.dragon;
      if (d) {
        const m = mil();
        const s = m.soldiers.get(d.soldierId);
        if (s) {
          let vis = S.visual.dragon;
          if (!vis || !vis.root || !vis.root.parent) {
            vis = safe(() => buildDragonMesh());
            if (vis) S.visual.dragon = vis;
          }
          if (vis && vis.root) {
            /* smooth follow */
            const k = Math.min(1, dt * 6);
            vis.root.position.x += (s.x - vis.root.position.x) * k;
            vis.root.position.z += (s.z - vis.root.position.z) * k;
            vis.root.position.y += ((d.flyY || 23) - vis.root.position.y) * k;
            /* face travel; bank into turns */
            const want = s.heading;
            let turn = want - (vis.__hd || want);
            while (turn > Math.PI) turn -= 2 * Math.PI;
            while (turn < -Math.PI) turn += 2 * Math.PI;
            vis.__hd = (vis.__hd == null ? want : vis.__hd + turn * Math.min(1, dt * 4));
            vis.root.rotation.y = vis.__hd || 0;
            vis.root.rotation.z = clamp(-turn * 1.6, -0.5, 0.5) * 0.6;
            /* wings beat */
            const flap = Math.sin(t * 5.2);
            if (vis.wings[0]) vis.wings[0].rotation.z = 0.18 + flap * 0.42;
            if (vis.wings[1]) vis.wings[1].rotation.z = -0.18 - flap * 0.42;
            /* gentle head bob */
            if (vis.head) vis.head.rotation.x = Math.sin(t * 2.1) * 0.08;
            vis.root.visible = true;
          }
        }
      } else if (S.visual.dragon) {
        safe(() => { if (S.visual.dragon.root && S.visual.dragon.root.parent) S.visual.dragon.root.parent.remove(S.visual.dragon.root); });
        S.visual.dragon = null;
      }

      /* fire visuals: ensure every burning building carries its flames
       * (fires restored from a save arrive without them) */
      if (S.p.fires && S.p.fires.length) {
        for (const fire of S.p.fires) {
          if (S.visual.fires.has(fire.id)) continue;
          const b = sim().buildings.get(fire.id);
          if (!b) continue;
          const vis = safe(() => makeFireVisual(b));
          if (vis) S.visual.fires.set(fire.id, vis);
        }
      }

      /* fire visuals flicker */
      for (const [bid, vis] of S.visual.fires) {
        if (!vis.root) continue;
        const b = sim().buildings.get(bid);
        if (!b) continue;
        vis.root.position.x = b.x; vis.root.position.z = b.z;
        for (let i = 0; i < vis.flames.length; i++) {
          const f = vis.flames[i];
          const fl = 0.75 + 0.45 * Math.sin(t * 11 + vis.seed + i * 2.1);
          f.scale.set(fl, 0.85 + 0.3 * Math.sin(t * 9 + vis.seed + i), fl);
          if (f.material) f.material.opacity = 0.75 + 0.2 * Math.sin(t * 13 + i);
        }
        for (let i = 0; i < vis.smoke.length; i++) {
          const sm = vis.smoke[i];
          const ph = (t * 0.35 + i * 0.33 + vis.seed * 0.1) % 1;
          sm.position.y = 2.0 + ph * 4.4;
          if (sm.material) sm.material.opacity = 0.34 * (1 - ph);
          const sc = 0.7 + ph * 1.1;
          sm.scale.set(sc, sc, sc);
        }
      }

      /* plague miasma sync + bob */
      if (S.p.plague) {
        for (const id of S.p.plague.houses) {
          if (!S.visual.miasma.has(id)) {
            const b = sim().buildings.get(id);
            if (b) {
              const vis = safe(() => makeMiasmaVisual(b));
              if (vis) S.visual.miasma.set(id, vis);
            }
          }
        }
        for (const id of [...S.visual.miasma.keys()]) {
          if (S.p.plague.houses.indexOf(id) < 0) {
            const vis = S.visual.miasma.get(id);
            safe(() => { if (vis && vis.root && vis.root.parent) vis.root.parent.remove(vis.root); });
            S.visual.miasma.delete(id);
          }
        }
        for (const [, vis] of S.visual.miasma) {
          if (vis && vis.root) {
            vis.root.rotation.y = t * 0.4 + vis.seed;
            vis.root.position.y = Math.sin(t * 1.3 + vis.seed) * 0.25 + 1.2;
          }
        }
      } else if (S.visual.miasma.size) {
        for (const [, vis] of S.visual.miasma) safe(() => { if (vis && vis.root && vis.root.parent) vis.root.parent.remove(vis.root); });
        S.visual.miasma.clear();
      }

      /* breath fade */
      if (S.visual.breath) {
        const br = S.visual.breath;
        if (br.until < performance.now()) {
          safe(() => { if (br.mesh && br.mesh.parent) br.mesh.parent.remove(br.mesh); });
          S.visual.breath = null;
        } else if (br.mesh && br.mesh.material) {
          br.mesh.material.opacity = 0.55 * ((br.until - performance.now()) / 900);
        }
      }
    } catch (err) { /* visuals never stall the frame */ }
  }
  requestAnimationFrame(frameLoop);

  /* ==================================================================== *
   * SECTION 19 — DEBUG / TEST API + BOOT
   * ==================================================================== */
  window.__tcTrials = {
    get version() { return VERSION; },
    get booted() { return S.booted; },
    get state() { return S.p; },
    get visual() { return { group: !!S.visual.group, attached: !!(S.visual.group && S.visual.group.parent), fires: S.visual.fires.size, dragon: !!S.visual.dragon, three: !!S.three }; },
    get features() { return featureSet(); },
    /* force-spawn a raid with optional wave number */
    raid(wave) {
      if (!S.sim) return 'no world';
      if (wave != null && S.p) S.p.wave = Math.max(0, wave - 1);
      S.p.nextRaidAt = now();
      S.p.raidWarned = true;
      return spawnRaid() ? 'raid launched' : 'raid failed to launch';
    },
    dragon() {
      if (!S.sim) return 'no world';
      return spawnDragon() ? 'dragon summoned' : 'dragon could not be summoned';
    },
    plague(sev) {
      if (!S.sim) return 'no world';
      return startPlague({ seeds: 2, severity: sev || 1, lethality: 1 }) ? 'plague started' : 'plague failed';
    },
    testFire(x, z) {
      const root = visualRoot();
      if (!root) return 'no visual root';
      try {
        const vis = makeFireVisual({ x: x || 0, y: 6, z: z || 0 });
        return vis ? 'fire visual created (' + vis.flames.length + ' flames)' : 'makeFireVisual returned null';
      } catch (err) { return 'THREW: ' + (err && err.message) + ' stack: ' + (err && err.stack ? String(err.stack).split('\n').slice(0, 3).join(' | ') : ''); }
    },
    ignite() {
      if (!S.sim) return 'no world';
      const cands = [];
      for (const id of sim().kingdoms[0].buildings) {
        const b = sim().buildings.get(id);
        if (b && isFlammable(b)) cands.push(b);
      }
      if (!cands.length) return 'nothing flammable';
      const b = pick(cands);
      return igniteBuilding(b, rnd(...CFG.fire.burn)) ? 'fired: ' + b.type : 'could not ignite';
    },
    petition() { return offerPetition(true) ? 'petition offered' : 'no petition available'; },
    edict(id) { return enactEdict(id); },
    save() { return serializeState(); },
    healDragon(hp) {
      const d = S.p && S.p.dragon; if (!d) return 'no dragon';
      const s = mil().soldiers.get(d.soldierId); if (!s) return 'no dragon soldier';
      s.hp = clamp(hp, 1, s.maxHp); mil().soldierVersion++;
      return 'dragon hp now ' + s.hp;
    },
  };

  /* ---- boot ---------------------------------------------------------- */
  /* the __engine interceptor must be armed before the first engine ever
   * mounts, so a save loaded the instant a match starts is not missed */
  hookEngineGlobal();

  const boot = () => { try { ensurePatched(); } catch (err) { warn('boot', err && err.message); } };
  boot();
  setInterval(boot, POLL_MS);
  window.addEventListener('load', boot);

  log('Trials of the Realm v' + VERSION + ' loaded — waiting for a world to watch over');
})();
