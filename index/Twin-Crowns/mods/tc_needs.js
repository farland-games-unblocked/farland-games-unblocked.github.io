/* =========================================================================
 * TWIN CROWNS — THE WEIGHT OF THE CROWN  (tc_needs.js)  v1.2.4
 * =========================================================================
 *
 * The game-feel layer, v1.2.0 — THE ONE VOICE. v1.1.0 cleared the screen;
 * v1.2.0 makes what remains speak with the engine's own voice. The game
 * skins its own HUD in cold steel — dark slate-blue panels, pale-ice text,
 * steel-blue borders, the Alegreya serif and Cinzel display face — and
 * every layer we add now wears that same skin, read rule by rule from the
 * engine's own stylesheet: the pulse panel, the store-card notes, the
 * ambition band, the trials browser, the army board. One screen, one
 * voice, nothing clashing. The pulse also steps aside when the engine's
 * own tall left-rail panels (jobs, the ledger, the god dials) open over
 * its place, and returns the moment they close.
 *
 * v1.1.0 — THE CLEAR SIGHT — had rebuilt the layer's whole face after
 * v1.0.0 crowded the screen: a nine-cell stores bar sat across the kingdom
 * banner AND the ambition HUD, twice telling stores the engine already
 * shows, while two dozen floating "no faith · no guard" chips rained over
 * the town. Every one of those is gone; what remains is a single quiet
 * voice:
 *
 *   THE REALM'S PULSE — one compact panel under the TRIALS button on the
 *     left rail, styled like the engine's own HUD. It carries the four
 *     things the crown weighs on: SPIRITS (the town's mood — click to
 *     raise the hearts veil), BREAD (days of supply), THE FOLK (the wants
 *     of the homes, counted in a box — click a want and the camera flies
 *     to the worst-suffering hearth) and THE CROWN (the pressure dial and
 *     the gold the works take each day). The header chevron folds it away;
 *     the fold round-trips through saves.
 *
 *   THE STORE CARDS, ANNOTATED — the engine's own resource cards (top
 *     right) stay the ONE home for stores; this layer only annotates them
 *     in place, engine-styled: a per-day trend rides each card (rising
 *     green, falling red), FOOD carries the number that rules them all —
 *     DAYS OF SUPPLY — and a bare woodpile calls out. No duplication, no
 *     second bar, nothing covered.
 *
 *   THE HEARTS OVERLAY — press H (or click SPIRITS): every hearth lays its
 *     happiness on the land — a bright, deep green disc where the folk
 *     thrive, amber where they want, red where they suffer — with green
 *     halos around wells, markets and bells, and red smears of din around
 *     sawmills, quarries and forges. Nothing else changes: the world keeps
 *     its own colour and light, and only the hearths' happiness radii
 *     glow. [v1.2.3] THE CLEAN VEIL — the grey bed that once dimmed the
 *     whole land (and read as "the world goes black") and the text chips
 *     that once rode every roof are gone; H shows the happiness radius
 *     alone. [v1.2.1] THE PAINT THAT NEVER LANDED — the guard bug is
 *     healed (see paintOverlay), the veil holds steady frame to frame,
 *     and a save made with the hearts up raises them again on arrival.
 *
 *   THE CROWN COSTS — the works of a real kingdom do not run themselves:
 *     taverns, markets, halls, barracks, ports and churches take gold
 *     every day. Gold that is not there becomes misery the town
 *     remembers — the spirit itself drains (the engine's own scar).
 *
 *   THE CROWN'S PRESSURE — a three-way dial, GENTLE / HARD / SAVAGE
 *     (HARD by default): how heavy the crown rests. Food demand rises,
 *     settlers grow warier, and on SAVAGE the realm must be near-perfect
 *     just to hold its ground. The weight reads in the kingdom banner's
 *     circumstance line — in plain words, never a raw key.
 *
 *   THE ADVISOR — low granaries, empty woodpiles and unpaid costs speak
 *     through the realm's own chronicle feed, with numbers, while there
 *     is still time to act.
 *
 *   Everything reads the engine's own truth (its per-hearth aura
 *   coverage, its happiness factors, its seasons, its resources,
 *   capacities, events and camera) and writes only through its public
 *   ways (event mods, the chronicle feed, scar) — the engine's own
 *   behaviours are untouched. Nothing runs before a world is loaded;
 *   the lobby stays pure. All state round-trips through every save.
 *
 *   Everything is reachable for testing through window.__tcNeeds.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcNeeds) return;                    // double-load guard

  const VERSION = '1.3.2';
  const POLL_MS = 400;
  const DAY = 150;                                 // engine's oQ.daySeconds
  const LS_KEY = 'twincrowns.save.';               // engine save key prefix
  const TILE = 4, WORLD = 560, N = 140;            // 140 tiles of 4 paces

  /* ------------------------------------------------------------------ *
   * Tunables
   * ------------------------------------------------------------------ */
  const CFG = {
    /* how strongly each part of a hearth's life weighs in its mood —
     * kept in step with the engine's own happiness weights (o0) so the
     * overlay and the panel never disagree. */
    mood: {
      aura: 0.50,        // water .22 + joy .20 + faith .13 + safety .15 (engine l1)
      food: 0.25,        // ~ engine's food factor (days of supply / variety)
      comfort: 0.15,     // ~ engine's housing factor
      spirit: 0.10,      // ~ engine's scar factor
    },
    overlay: {
      radius: 22,        // paces a hearth's mood carries
      alpha: 0.62,       // base strength of the veil
      halo: 0.35,        // green mood added under services
      nuisance: 0.30,    // red mood subtracted under industry
      paintMs: 500,      // repaint cadence while visible
      lift: 0.35,        // world-units above the ground
    },
    /* the engine's own aura table (o5), mirrored so the overlay can
     * paint service halos and nuisance smears without poking engine
     * internals. If the engine ever changes a radius, the halos drift
     * a little — the hearth moods themselves are always read live. */
    services: {
      well:     { r: 18 }, castle: { r: 20 }, orchard: { r: 15 },
      market:   { r: 26 }, tavern: { r: 20 }, townhall: { r: 22 },
      chapel:   { r: 16 }, church: { r: 24 }, barracks: { r: 20 },
    },
    nuisances: {
      sawmill: { r: 12, p: 0.70 }, stonecutter: { r: 10, p: 0.60 },
      blacksmith: { r: 12, p: 1.00 }, quarry: { r: 14, p: 0.80 },
      coal_mine: { r: 13, p: 0.75 }, iron_mine: { r: 13, p: 0.75 },
      gold_mine: { r: 12, p: 0.70 }, port: { r: 10, p: 0.50 },
    },
    /* the crown costs — gold per day for the works that serve the town */
    upkeep: {
      tavern: 1, market: 1, townhall: 1, church: 2,
      chapel: 0.5, barracks: 2, port: 2,
    },
    pressure: {                                   // the weight of the crown
      gentle:  { foodDemand: 1.00, immigration: 1.10, label: 'GENTLE' },
      hard:    { foodDemand: 1.15, immigration: 0.85, label: 'HARD' },
      savage:  { foodDemand: 1.30, immigration: 0.65, label: 'SAVAGE' },
      order: ['gentle', 'hard', 'savage'],
      default: 'hard',
    },
    advisor: {                                    // chronicle-feed cooldowns (sec)
      foodDays: 40, wood: 60, gold: 90, unpaid: 40, heartsHint: 600,
      unhappy: 90,
    },
    trend: {
      sampleSec: 2, windowSec: 40,
    },
    panel: {                                    // The Realm's Pulse
      updateMs: 500,                            // panel + card-note cadence
    },
  };

  /* need vocabulary — order = importance for display */
  const NEEDS = [
    { key: 'water',   label: 'no well',    hint: 'Build a well within 18 paces' },
    { key: 'food',    label: 'hungry',     hint: 'The granaries thin — farms, orchards or nets' },
    { key: 'comfort', label: 'crowded',    hint: 'Every bed is taken — raise homes' },
    { key: 'joy',     label: 'no cheer',   hint: 'A market or tavern within reach' },
    { key: 'faith',   label: 'no faith',   hint: 'A chapel or church within its bells' },
    { key: 'safety',  label: 'no guard',   hint: 'A barracks within the guard\u2019s care' },
  ];

  /* ------------------------------------------------------------------ *
   * State
   * ------------------------------------------------------------------ */
  const S = {
    engine: null, gameplay: null, sim: null,
    ready: false, saveHooked: false, loadHooked: false,
    restoredFor: null, pendingRestore: null,
    uiBuilt: false,
    lobbyUp: null,                                // tc-lobby signal (null = unknown)
    /* persisted */
    p: null,
    /* runtime */
    houses: [], services: [], nuisances: [],
    realm: null,                        // last realm snapshot (see readRealm)
    trend: { samples: [], forcedWindow: 0 },
    lastDayPaid: -1,
    advisorNext: 0,
    overlay: { mesh: null, tex: null, canvas: null, ctx: null, meshReady: false, lastPaint: 0, lastHeights: 0, mood: null, cov: null },
    cards: { nextAt: 0 },               // native store-card annotation cadence
    pressureKey: null,                   // circumstance key currently pushed
    folkSig: null,                       // last-rendered folk-box signature
    heartsHinted: false,
    three: null,
    t0: Date.now(),
  };

  /* The engine's own [TC v2.8.4] signal: the Lobby component fires
   * "tc-lobby" on mount/unmount. While any lobby screen is up (title,
   * naming, world setup, load, how-to) the Weight of the Crown shows
   * NOTHING and touches NOTHING — the lobby stays pure. Fails safe both
   * ways: if a stale cache serves a chunk without the event, matchBegun
   * stands in for it. */
  window.addEventListener('tc-lobby', function (ev) {
    S.lobbyUp = !!(ev && ev.detail && ev.detail.visible);
    if (S.lobbyUp) {
      safe(() => {
        const panel = document.getElementById('tcn-panel');
        if (panel) panel.style.display = 'none';
        clearCardNotes();
      });
    }
  });

  function freshPersisted() {
    return {
      v: 1,
      heartsOn: false,
      pressure: CFG.pressure.default,
      folded: false,
      stats: { alerts: 0, costsPaid: 0, scarHits: 0, chipsShown: 0 },
      hinted: {},
    };
  }

  /* ------------------------------------------------------------------ *
   * Small helpers
   * ------------------------------------------------------------------ */
  function safe(fn) { try { return fn(); } catch (err) { return undefined; } }
  function log() { try { console.info('[tc-needs]', ...arguments); } catch (err) {} }
  function warn(tag, err) { try { console.warn('[tc-needs]', tag, err); } catch (e) {} }
  function sim() { return S.sim; }
  function eng() { return S.engine; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function fmt1(n) { return (Math.round(n * 10) / 10).toString(); }

  /* ==================================================================== *
   * SECTION 1 — THE REALM, READ LIVE
   * ==================================================================== */
  /* Everything the layer knows, it knows from the engine's own state —
   * houses (by their engine-set aura), services, nuisances, stores,
   * capacities, season and the happiness factors. */
  function readRealm() {
    const s = sim();
    if (!s) return null;
    const k = s.kingdoms && s.kingdoms[0];
    if (!k) return null;
    const r = {
      pop: k.citizens ? k.citizens.length : 0,
      housing: 0, foodEq: 0, foodDays: Infinity, comfort: 1, foodFactor: 1,
      scar: k.scar || 0, happiness: k.happiness || 0,
      winter: false, mods: null,
      houses: [], services: [], nuisances: [],
      counts: { water: 0, food: 0, comfort: 0, joy: 0, faith: 0, safety: 0 },
      worst: null,
    };
    safe(() => { r.housing = s.housingOf(0) || 0; });
    safe(() => { r.foodEq = (k.resources.food || 0) + (k.resources.bread || 0) * 2.5; });
    if (r.pop > 0) {
      /* [v1.2] THE TRUE POT: the headline once divided by the base rate
       * alone — ignoring the pressure dial this very layer installs
       * (1.3x on SAVAGE) and the soldiers' 2.2x upkeep — so the panel's
       * core number overstated the days of supply by exactly that much
       * on the very realms that could least afford the lie. */
      let demand = 1;
      safe(() => {
        const m = s.worldEvents && s.worldEvents.mods;
        if (m && typeof m.foodDemand === 'number') demand = m.foodDemand;
      });
      let soldiers = 0;
      safe(() => {
        const mk = s.military && s.military.kingdom && s.military.kingdom[0];
        if (mk && mk.soldiers) soldiers = mk.soldiers.length;
      });
      const mouths = r.pop + 2.2 * soldiers;
      r.foodDays = r.foodEq / (mouths * 0.022 * demand * DAY);
    }
    r.comfort = r.pop > 0 ? clamp(r.housing / r.pop / 1.25, 0, 1) : 1;
    r.foodFactor = clamp(r.foodDays / 3, 0, 1);
    safe(() => {
      const we = s.worldEvents;
      if (we) {
        const season = we.season && we.season();
        r.winter = !!season && season.id === 'winter';
        r.mods = we.mods || null;
      }
    });

    /* houses = buildings the engine has given an aura (it sets .aura on
     * every completed residence each recompute, every 2 game-seconds);
     * fall back to the sim's own ghost probe for residences the engine
     * has not reached yet — on the SIM, where the engine keeps it (the
     * interaction object carries no such probe; v1.1.0 found the v1.0.0
     * fallback silently dead, pointing at the wrong object). */
    const RESIDENCES = ['house', 'town_house', 'manor'];
    /* [v1.2] THE PATIENT CENSUS: the scan once re-minted the whole town
     * — every house, service and nuisance object — every 400 ms, at any
     * realm size, feeding the very GC churn this game works to avoid.
     * The census is now remembered per building version (a house's
     * aura and a service's reach are settled facts — they move only
     * when a work rises or falls), and the per-pass needs/mood are
     * refreshed in place on the remembered objects. Passes that had to
     * fall back to the ghost probe (a residence the engine's own
     * recompute has not reached yet) are never remembered — the next
     * pass rescans until the true aura arrives. */
    const census = S.__realmCensus;
    if (census && census.sim === s && census.ver === s.buildingVersion && !census.fallbackUsed) {
      r.houses = census.houses; r.services = census.services; r.nuisances = census.nuisances;
    } else {
      let fallbackUsed = false;
      const inter = S.gameplay && S.gameplay.interaction;
      for (const id of k.buildings) {
        const b = s.buildings.get(id);
        if (!b || b.state !== 'complete') continue;
        const a = b.aura;
        if (a && typeof a.desirability === 'number') {
          r.houses.push({ id: b.id, x: b.x, z: b.z, aura: a });
        } else if (RESIDENCES.indexOf(b.type) >= 0) {
          const ga = safe(() => sim().houseAuraForGhost(0, b.x, b.z));
          if (ga) { r.houses.push({ id: b.id, x: b.x, z: b.z, aura: ga }); fallbackUsed = true; }
        }
        if (CFG.services[b.type]) r.services.push({ type: b.type, x: b.x, z: b.z, r: CFG.services[b.type].r });
        if (CFG.nuisances[b.type]) {
          const nu = CFG.nuisances[b.type];
          r.nuisances.push({ type: b.type, x: b.x, z: b.z, r: nu.r, p: nu.p });
        }
      }
      S.__realmCensus = { sim: s, ver: s.buildingVersion, fallbackUsed,
        houses: r.houses, services: r.services, nuisances: r.nuisances };
    }
    S.houses = r.houses; S.services = r.services; S.nuisances = r.nuisances;

    /* per-house needs and the town's worst want */
    let worst = null;
    for (const h of r.houses) {
      h.needs = [];
      const a = h.aura;
      if (!a.water) { h.needs.push('water'); r.counts.water++; }
      if (r.foodFactor < 0.75) { h.needs.push('food'); r.counts.food++; }
      if (r.comfort < 0.7) { h.needs.push('comfort'); r.counts.comfort++; }
      if (!a.joy) { h.needs.push('joy'); r.counts.joy++; }
      if (!a.faith) { h.needs.push('faith'); r.counts.faith++; }
      if (!a.safety) { h.needs.push('safety'); r.counts.safety++; }
      h.mood = clamp(
        CFG.mood.aura * (a.desirability != null ? a.desirability : 0.5) +
        CFG.mood.food * r.foodFactor +
        CFG.mood.comfort * r.comfort +
        CFG.mood.spirit * (1 - r.scar), 0, 1);
      if (h.needs.length > 0 && (!worst || r.counts[worst] < r.counts[h.needs[0]])) worst = h.needs[0];
    }
    /* the worst-suffering hearth per want, for the folk box's fly-to */
    r.worstBy = {};
    for (const h of r.houses) {
      for (const nk of h.needs) {
        const cur = r.worstBy[nk];
        if (!cur || h.mood < cur.mood) r.worstBy[nk] = h;
      }
    }
    r.worst = worst;
    S.realm = r;
    S.realmSim = s;
    return r;
  }

  function needDef(key) { return NEEDS.find(n => n.key === key) || null; }

  /* ==================================================================== *
   * SECTION 2 — BOOT, PATCHING, SAVES
   * ==================================================================== */
  function ensurePatched() {
    const e = window.__engine;
    if (!e) return;
    S.engine = e;
    /* [v1.2.1] THE EARLY HOOK: the save/load wrappers once installed only
     * when a live sim was first seen — but the lobby's LOAD CHRONICLE
     * calls loadSave BEFORE any sim exists, so a save made with the
     * hearts up restored everything EXCEPT the veil (the payload was
     * never captured). The hooks now go in the moment the engine exists;
     * both are idempotent, and the lobby is otherwise untouched. */
    hookSaves();
    const lobbyUp = S.lobbyUp === true || (S.lobbyUp == null && !e.matchBegun);
    const gp = safe(() => e.gameplay);
    if (!gp || !gp.sim || lobbyUp) {
      if (S.ready) teardown();
      return;
    }
    const sm = gp.sim;
    if (S.sim === sm && S.ready) { tick(); return; }

    /* a FRESH sim (new world or the engine's post-load remount) */
    S.gameplay = gp;
    S.sim = sm;
    S.ready = true;
    S.lastDayPaid = -1;
    S.advisorNext = 0;
    S.trend.samples = [];

    if (S.pendingRestore && S.restoredFor !== sm) {
      S.restoredFor = sm;
      restoreState(S.pendingRestore.payload);
    } else if (S.restoredFor !== sm) {
      S.restoredFor = sm;
      S.p = freshPersisted();
      onFreshWorld();
    }

    hookSaves();
    ensureUI();
    applyPressure();
    tick();
  }

  function teardown() {
    S.ready = false;
    S.sim = null; S.gameplay = null;
    S.houses = []; S.services = []; S.nuisances = []; S.realm = null;
    S.trend.samples = [];
    safe(() => {
      const panel = document.getElementById('tcn-panel');
      if (panel) panel.style.display = 'none';
      clearCardNotes();
    });
    disposeOverlay();
  }

  function onFreshWorld() {
    const p = S.p;
    safe(() => {
      const s = sim();
      if (!s) return;
      s.addEvent(0, 'event', 'Hard times: the crown weighs heavier now — food is dearer and settlers warier (the pressure dial in The Realm\u2019s Pulse panel, left rail, can soften or sharpen it)');
    });
    log('the Weight of the Crown watches a new realm');
  }

  /* ---- save round-trip (chained after tc_triumphs' own hooks) ------- */
  function serializeState() {
    const p = S.p;
    return {
      v: 1,
      heartsOn: !!(p && p.heartsOn),
      pressure: (p && p.pressure) || CFG.pressure.default,
      folded: !!(p && p.folded),
      stats: p ? { ...p.stats } : {},
      hinted: p ? { ...p.hinted } : {},
    };
  }

  function restoreState(payload) {
    if (!payload || typeof payload !== 'object') return;
    S.p = freshPersisted();
    safe(() => {
      if (CFG.pressure[payload.pressure]) S.p.pressure = payload.pressure;
      S.p.heartsOn = !!payload.heartsOn;
      S.p.folded = !!payload.folded;
      if (payload.stats) Object.assign(S.p.stats, payload.stats);
      if (payload.hinted) Object.assign(S.p.hinted, payload.hinted);
    });
  }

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
    hookEngineLoadSave();
    hookEngineSaveGame();
  }

  function hookEngineSaveGame(e) {
    const eng = e || window.__engine;
    if (!eng || S.saveGameHooked || typeof eng.saveGame !== 'function') return;
    try {
      S.saveGameHooked = true;
      const orig = eng.saveGame.bind(eng);
      eng.saveGame = function (label) {
        const r = orig(label);
        try {
          if (r && typeof r === 'object' && r.sim && S.sim && S.p) {
            r.tcNeeds = serializeState();
          }
        } catch (err) { /* a save must never fail because of us */ }
        return r;
      };
    } catch (err) { warn('save hook failed', err); }
  }

  function hookEngineLoadSave(e) {
    const eng = e || window.__engine;
    if (!eng || S.loadHooked || typeof eng.loadSave !== 'function') return;
    try {
      S.loadHooked = true;
      const orig = eng.loadSave.bind(eng);
      eng.loadSave = function (save) {
        try {
          if (save && save.tcNeeds) {
            S.pendingRestore = { payload: save.tcNeeds };
            S.restoredFor = null;
          }
        } catch (err) { /* never block a load */ }
        return orig(save);
      };
    } catch (err) { warn('load hook failed', err); }
  }

  /* ==================================================================== *
   * SECTION 3 — THE CROWN'S PRESSURE (difficulty)
   * ==================================================================== */
  /* The engine renders the FIRST active event-mod key as the banner's
   * "circumstance" line (its pushEventMods pins label = key), so the keys
   * are written as plain words — the banner reads "Day 3 · Spring · the
   * crown weighs heavy · Morning", never "tcn-pressure". */
  const PRESSURE_KEYS = {
    gentle: 'the crown rests easy',
    hard: 'the crown weighs heavy',
    savage: 'the crown grinds fierce',
  };

  function applyPressure() {
    safe(() => {
      const s = sim();
      if (!s || !S.p) return;
      const key = CFG.pressure[S.p.pressure] ? S.p.pressure : CFG.pressure.default;
      const cfg = CFG.pressure[key];
      const nextKey = PRESSURE_KEYS[key] || PRESSURE_KEYS[CFG.pressure.default];
      if (S.pressureKey && S.pressureKey !== nextKey) {
        safe(() => s.clearEventMods && s.clearEventMods(S.pressureKey));
      }
      S.pressureKey = nextKey;
      s.pushEventMods(nextKey, {
        foodDemand: cfg.foodDemand,
        immigration: cfg.immigration,
      });
    });
  }

  function cyclePressure() {
    const p = S.p;
    if (!p) return;
    const cur = CFG.pressure[p.pressure] ? p.pressure : CFG.pressure.default;
    const idx = CFG.pressure.order.indexOf(cur);
    p.pressure = CFG.pressure.order[(idx + 1) % CFG.pressure.order.length];
    applyPressure();
    safe(() => {
      const c = CFG.pressure[p.pressure];
      sim().addEvent(0, 'event', 'The crown\u2019s weight turns ' + c.label.toLowerCase() +
        ' — food demand \u00d7' + c.foodDemand + ', settlers \u00d7' + c.immigration);
    });
    updatePanel();
  }

  /* ==================================================================== *
   * SECTION 4 — THE HEARTS OVERLAY (green to red, on the land)
   * ==================================================================== */
  /* A terrain-conforming mesh (one vertex per tile, lifted a hair off
   * the ground) wearing a 560\u00d7560 canvas — the same projection the
   * engine's claim veil uses, so what we paint lands exactly where the
   * claim lands. Every hearth splats its mood; services add green
   * halos; industry smears red. */
  function recoverThree() {
    if (S.three) return S.three;
    const got = safe(() => {
      const inter = S.gameplay && S.gameplay.interaction;
      const br = S.gameplay && S.gameplay.buildingRender;
      if (!inter || !br) return null;
      const entry = br.entries && br.entries.size > 0 ? br.entries.values().next().value : null;
      const aMesh = entry ? entry.body : (br.group.children.find(c => c && c.geometry) || null);
      if (!aMesh || !aMesh.geometry || !aMesh.geometry.attributes.position) return null;
      if (!inter.claimTex) return null;
      const T = {
        Group: inter.ghostRoot.constructor,
        Mesh: aMesh.constructor,
        BufferGeometry: aMesh.geometry.constructor,
        Float32BufferAttribute: aMesh.geometry.attributes.position.constructor,
        CanvasTexture: inter.claimTex.constructor,
        Material: inter.outlineMat.constructor,
      };
      S.three = T;
      return T;
    });
    return got || null;
  }

  function buildOverlay() {
    /* [v5.14] the veil rides the engine's own claim post-fx now (see the
     * COLOUR VEIL shader above) — no mesh of our own is needed, only the
     * mood/coverage beds and the claim canvas handle. */
    const ok = safe(() => {
      const inter = S.gameplay && S.gameplay.interaction;
      if (!inter || !inter.claimCtx || !inter.claimTex) return false;
      S.overlay.ctx = inter.claimCtx;
      S.overlay.tex = inter.claimTex;
      S.overlay.mood = new Float32Array(N * N);
      S.overlay.cov = new Float32Array(N * N);
      S.overlay.meshReady = true;
      return true;
    });
    return ok === true;
  }

  /* [v1.2.4] THE SWEPT CELLAR — the v1.2.0 mesh path (__unused_buildOverlay_mesh,
   * ~70 lines) and the no-op rebuildHeights it served were dead weight:
   * buildOverlay() has ridden the engine's own claim canvas since v5.14,
   * so neither could ever run. Both are gone; the veil plays as before. */

  function disposeOverlay() {
    safe(() => {
      const o = S.overlay;
      if (o.mesh) {
        const e = eng();
        if (e && e.scene) e.scene.remove(o.mesh);
        if (o.mesh.geometry) o.mesh.geometry.dispose();
        if (o.mesh.material) o.mesh.material.dispose();
        if (o.tex) o.tex.dispose();
      }
      o.mesh = null; o.tex = null; o.canvas = null; o.ctx = null;
      o.meshReady = false; o.mood = null; o.cov = null;
      S.three = null;
    });
  }

  /* [v1.2.4] rebuildHeights: gone with the mesh path — the claim-canvas
   * veil has no vertices to lift (see THE SWEPT CELLAR above). */

  function splat(cx, cz, radius, mood, weight, moodArr, covArr) {
    /* add a radial mood splat into the tile buffers */
    const x0 = Math.max(0, Math.floor((cx - radius + WORLD / 2) / TILE));
    const x1 = Math.min(N - 1, Math.ceil((cx + radius + WORLD / 2) / TILE));
    const z0 = Math.max(0, Math.floor((cz - radius + WORLD / 2) / TILE));
    const z1 = Math.min(N - 1, Math.ceil((cz + radius + WORLD / 2) / TILE));
    for (let tz = z0; tz <= z1; tz++) {
      const wz = -WORLD / 2 + (tz + 0.5) * TILE;
      for (let tx = x0; tx <= x1; tx++) {
        const wx = -WORLD / 2 + (tx + 0.5) * TILE;
        const d = Math.hypot(wx - cx, wz - cz);
        if (d >= radius) continue;
        const f = 1 - d / radius;
        const w = weight * f * f;
        const c = tz * N + tx;
        moodArr[c] += mood * w;
        covArr[c] += w;
      }
    }
  }

  /* [v1.2.2] THE SHORE LINE — the engine reads water as terrain heightAt
   * <= -0.25 (the same line its own boat and dock logic uses), so the
   * veil asks the same question before painting a pixel: is this LAND?
   * The mood discs stay off the ocean entirely — the water keeps its own
   * colour and its own light, and the veil reads as it should: the world
   * unchanged, with the hearths' happiness glowing on the land alone.
   * Mirrors the shader's own mapping exactly
   * (u = (x+280)/560, v = (280-z)/560). */
  function isLandAt(worldX, worldZ) {
    const e = eng();
    if (!e || typeof e.heightAtWorld !== 'function') return true;   // engine unsure → paint (the old look)
    return e.heightAtWorld(worldX, worldZ) > -0.25;
  }

  /* land mask on the 140×140 tile grid, rebuilt only when the veil
   * rises (buildOverlay paints it once); paintOverlay then samples
   * it with the same bilinear step the mood beds use. */
  function buildLandMask() {
    const o = S.overlay;
    if (!o.land || o.land.length !== N * N) o.land = new Float32Array(N * N);
    let misses = 0;
    for (let tz = 0; tz < N; tz++) {
      const wz = -WORLD / 2 + (tz + 0.5) * TILE;
      for (let tx = 0; tx < N; tx++) {
        const wx = -WORLD / 2 + (tx + 0.5) * TILE;
        if (isLandAt(wx, wz)) o.land[tz * N + tx] = 1;
        else { o.land[tz * N + tx] = 0; misses++; }
      }
    }
    return misses;                                                   // how many tiles are ocean
  }

  function paintOverlay() {
    const o = S.overlay, r = S.realm;
    /* [v1.2.1] THE PAINT THAT NEVER LANDED: this guard once demanded
     * o.mesh — but the v5.14 veil rides the engine's own claim canvas
     * (buildOverlay sets ctx/tex/mood/cov only, no mesh), so every pass
     * aborted on the first line and H painted nothing at all. The
     * canvas IS the veil now; that is all we need. */
    if (!o.ctx || !r) return;
    const mood = o.mood, cov = o.cov;
    mood.fill(0); cov.fill(0);

    for (const h of r.houses) {
      splat(h.x, h.z, CFG.overlay.radius, h.mood, 1, mood, cov);
    }
    for (const s of r.services) {
      splat(s.x, s.z, s.r * 0.75, CFG.overlay.halo, 0.4, mood, cov);
    }
    for (const n of r.nuisances) {
      splat(n.x, n.z, n.r, -CFG.overlay.nuisance * n.p, 0.5 * n.p, mood, cov);
    }

    /* colour map — the mood (coverage-weighted) becomes the land's colour */
    /* [v1.2.3] THE CLEAN VEIL: the veil once laid a grey bed over every land
     * pixel and a text chip over every roof — on the engine's two veil
     * shaders a grayscale pixel (r==g==b) MULTIPLIES the scene toward that
     * value and an opaque near-black chip tints the land black, so H read
     * as "the world goes black with weird text on the island". The report
     * asked for the one thing the veil was meant to show: the happiness
     * radius, alone. The engine's veil contract is honoured exactly:
     *   * a pixel with chroma and alpha > 0.5 TINTS the land toward its
     *     colour — the hearth's mood disc, bright green where the folk
     *     thrive, red where they suffer;
     *   * any other pixel (grayscale, or alpha <= 0.5) MULTIPLIES the
     *     scene by its red channel — so a "do nothing" pixel must be
     *     OPAQUE WHITE (255,255,255): the multiply lands on 1.0 and the
     *     world keeps its own colour and light. An alpha-0 pixel would
     *     un-premultiply to rgb(0,0,0) and black the whole sea — the
     *     "black world" of the report. The discs ramp their alpha from
     *     132 to 219 with coverage so the edge softens a little without
     *     ever falling under the 0.5 tint gate (a sub-gate disc edge
     *     would darken through the multiply path instead). */
    const img = o.__img || (o.__img = o.ctx.createImageData(560, 560));
    const px = img.data;
    const sample = (arr, tx, tz) => {
      const i = clamp(Math.floor(tx), 0, N - 1), j = clamp(Math.floor(tz), 0, N - 1);
      return arr[j * N + i];
    };
    let q = 0;
    for (let row = 0; row < 560; row++) {
      const tz = (row + 0.5) / 4 - 0.5;
      for (let col = 0; col < 560; col++) {
        const tx = (col + 0.5) / 4 - 0.5;
        const w = sample(cov, tx, tz);
        let R = 255, G = 255, B = 255, A = 255;
        /* [v1.2.2] THE SHORE LINE: the moods paint LAND ONLY — sampling
         * the tile-grid land mask at this pixel's world position mirrors
         * the engine's own water test (heightAt <= -0.25) at veil
         * resolution. */
        const land = sample(o.land, tx, tz) > 0.35;
        if (land && w > 0.04) {
          const m = clamp(sample(mood, tx, tz) / w, 0, 1);
          /* stops (K&C-style, 5 bands): 0 deep red \u2192 .3 red \u2192 .5 amber
           * \u2192 .7 light green \u2192 .85 green \u2192 1 bright glowing green */
          if (m < 0.3) {
            const t = m / 0.3;
            R = 200 + (224 - 200) * t; G = 32 + (62 - 32) * t; B = 30 + (52 - 30) * t;
          } else if (m < 0.5) {
            const t = (m - 0.3) / 0.2;
            R = 224 + (214 - 224) * t; G = 62 + (168 - 62) * t; B = 52 + (66 - 52) * t;
          } else if (m < 0.7) {
            const t = (m - 0.5) / 0.2;
            R = 214 + (158 - 214) * t; G = 168 + (216 - 168) * t; B = 66 + (120 - 66) * t;
          } else if (m < 0.85) {
            const t = (m - 0.7) / 0.15;
            R = 158 + (72 - 158) * t; G = 216 + (224 - 216) * t; B = 120 + (104 - 120) * t;
          } else {
            const t = (m - 0.85) / 0.15;
            R = 72 + (36 - 72) * t; G = 224 + (238 - 224) * t; B = 104 + (70 - 104) * t;
          }
          /* the disc's alpha ramps with coverage, always above the shader's
           * 0.5 tint gate (132..219) so the mood always TINTS, never dims */
          A = Math.round(132 + 87 * clamp(CFG.overlay.alpha * Math.min(1, w), 0, 1));
        }
        /* [v1.2.3] everywhere else — land outside a hearth's reach and all
         * ocean — opaque white: the engine's veil multiplies the scene by
         * 1.0 there and the world keeps exactly its own colour and light. */
        px[q++] = Math.round(R); px[q++] = Math.round(G); px[q++] = Math.round(B); px[q++] = A;
      }
    }
    o.ctx.putImageData(img, 0, 0);
    o.tex.needsUpdate = true;
  }

  function setHearts(on) {
    const p = S.p;
    if (!p) return;
    p.heartsOn = !!on;
    if (p.heartsOn) {
      if (!S.overlay.meshReady && !buildOverlay()) return;
      holdClaimPaint();
      /* [v1.2.1] THE STEADY VEIL: interaction.update() resets claimOn from
       * the tool mode EVERY frame, and this layer's own poll only re-lit
       * it every 400 ms — so between polls the engine read claimOn=false,
       * the post-fx veil faded out, and the hearts flickered (or, with
       * the guard bug above, never showed at all). The veil now wraps
       * interaction.update() itself: the flag is re-raised immediately
       * after every engine frame, so it never falls while the hearts
       * stand. Unwrapped on hide — the tool's own claim returns. */
      wrapInteractionUpdate();
      safe(() => { const inter = S.gameplay && S.gameplay.interaction; if (inter) inter.claimOn = true; });
      readRealm();
      buildLandMask();                              // [v1.2.2] the shore line: land only
      paintOverlay();                                 // visible the instant it is asked for
      S.overlay.lastPaint = performance.now();
      if (!p.hinted.hearts) {
        p.hinted.hearts = true;
        safe(() => sim().addEvent(0, 'event', 'The hearts of the town lie bare on the land — every hearth\u2019s happiness glows around it, bright green where the folk thrive, red where they suffer (SPIRITS or H hides the veil)'));
      }
    } else {
      releaseClaimPaint();
      unwrapInteractionUpdate();
      safe(() => {
        const inter = S.gameplay && S.gameplay.interaction;
        if (inter) {
          inter.claimOn = false;
          /* wipe our colour mask so the land reads clean again, then let
           * the engine's own claim veil return when a tool is armed */
          if (inter.claimCtx) inter.claimCtx.clearRect(0, 0, 560, 560);
          if (inter.claimTex) inter.claimTex.needsUpdate = true;
        }
      });
      if (S.overlay.mesh) S.overlay.mesh.visible = false;
    }
    updatePanel();
  }

  /* ---- [v1.2.1] the steady-veil wrapper around interaction.update ---- */
  function wrapInteractionUpdate() {
    safe(() => {
      const inter = S.gameplay && S.gameplay.interaction;
      if (!inter || typeof inter.update !== 'function' || inter.__tcHeartsWrap) return;
      inter.__tcHeartsOrig = inter.update.bind(inter);
      inter.__tcHeartsWrap = true;
      inter.update = function () {
        try { inter.__tcHeartsOrig.apply(this, arguments); } catch (err) { /* never break the engine's frame */ }
        /* the engine's own line: claimOn = (mode is build|wall|road) —
         * raise it back the instant the frame is done, while heartsOn */
        if (S.p && S.p.heartsOn) inter.claimOn = true;
      };
    });
  }

  function unwrapInteractionUpdate() {
    safe(() => {
      const inter = S.gameplay && S.gameplay.interaction;
      if (!inter || !inter.__tcHeartsWrap) return;
      inter.update = inter.__tcHeartsOrig;
      inter.__tcHeartsWrap = false;
      inter.__tcHeartsOrig = null;
    });
  }

  function overlayTick(now) {
    const p = S.p, o = S.overlay;
    if (!p || !p.heartsOn || !o.meshReady) return;
    /* [v1.2.4] the heights pass is gone with the mesh path (THE SWEPT
     * CELLAR) — only the repaint cadence remains: the moods are live
     * and the land must follow them. */
    if (now - o.lastPaint >= CFG.overlay.paintMs) {
      o.lastPaint = now;
      paintOverlay();
    }
  }

  /* while the hearts veil stands, the engine's own claim repaint must not
   * overwrite our mood canvas — swap in a no-op and restore it on hide. */
  function holdClaimPaint() {
    safe(() => {
      const inter = S.gameplay && S.gameplay.interaction;
      if (!inter || inter.__tcHeartsHeld) return;
      inter.__tcHeartsOrigPaint = inter.paintClaimOverlay;
      inter.__tcHeartsHeld = true;
      inter.paintClaimOverlay = function () { /* hearts own the veil */ };
    });
  }

  function releaseClaimPaint() {
    safe(() => {
      const inter = S.gameplay && S.gameplay.interaction;
      if (!inter || !inter.__tcHeartsHeld) return;
      inter.paintClaimOverlay = inter.__tcHeartsOrigPaint;
      inter.__tcHeartsHeld = false;
    });
  }

  /* ==================================================================== *
   * SECTION 5 — THE REALM'S PULSE (one quiet panel, left rail)
   *           + THE STORE CARDS, ANNOTATED (in place, engine-styled)
   * ==================================================================== */
  /* v1.2.0: the nine-cell stores bar, the floating legend and the want
   * chips are gone. What remains is ONE panel below the TRIALS button —
   * sized to the empty left rail so it covers nothing the engine or the
   * triumphs layer already shows — plus small notes that ride the
   * engine's own store cards. Colors and type now follow the engine's
   * own skin to the digit: its cold-steel panels (#151f2f at 62% with
   * the faint top sheen, steel-blue #92b2d4 borders, 9px rounds, the
   * inset highlight + soft drop shadow, 12px backdrop blur), its inner
   * cards (#24334a at 48%), its accent (the vivid steel blue its
   * amber-600 becomes), its Alegreya body and Cinzel display faces,
   * and its status tongue — emerald for good, red for ill — so the
   * screen speaks with a single voice. */
  const CSS = [
    '#tc-needs * { box-sizing: border-box; }',
    /* ---- the panel: the engine's own panel recipe, verbatim. [v7.3]
     * THE TWO RAILS: the pulse rides the shared left column (tc_rail
     * v2) — the rail owns the geometry (one edge, one width, one gap);
     * the panel keeps its skin and may shrink inside the column (its
     * body scrolls). The .tc-lone rule is the no-rail fallback: the
     * old fixed spot, the rail's own width. ---- */
    '#tcn-panel { position: relative; width: 100%; flex: 0 1 auto; min-height: 0; z-index: 41;',
    '  border-radius: 9px; border: 1px solid #92b2d442;',
    '  background-color: #151f2f9e;',
    '  background-image: linear-gradient(180deg, #ffffff0e 0%, #fff0 34%);',
    '  backdrop-filter: blur(12px);',
    '  box-shadow: inset 0 1px 0 #ffffff1a, inset 0 0 0 1px #92b2d412,',
    '    0 10px 28px rgba(3,8,18,0.38);',
    '  color: #dde8f4; overflow: hidden;',
    '  font-family: Alegreya, "TC Naskh", Georgia, "Times New Roman", serif;',
    '  user-select: none; }',
    '#tc-needs .tcn-panel.tc-lone, #tcn-panel.tc-lone { position: fixed; left: 8px;',
    '  top: calc(var(--tc-rail-top, 64px) + 90px); width: 252px; max-width: calc(100vw - 16px); }',
    '#tcn-panel .tcn-hd { display: flex; align-items: center; justify-content: space-between;',
    '  padding: 6px 9px; border-bottom: 1px solid #92b2d429; cursor: pointer; }',
    '#tcn-panel .tcn-hd .tt { font-family: Cinzel, Alegreya, Georgia, serif;',
    '  font-size: 9.5px; font-weight: 700; letter-spacing: .18em; color: #f3f7fd; }',
    '#tcn-panel .tcn-hd .fold { background: none; border: none; color: #7e93ac; font-size: 9px;',
    '  cursor: pointer; padding: 0 1px; line-height: 1; }',
    '#tcn-panel .tcn-hd .fold:hover { color: #dde8f4; }',
    '#tcn-panel.folded .tcn-bd { display: none; }',
    '#tcn-panel.folded .tcn-hd { border-bottom: none; }',
    '#tcn-panel .tcn-bd { padding: 8px 9px 9px; max-height: calc(100vh - 216px);',
    '  overflow-y: auto; }',
    '#tcn-panel .tcn-bd::-webkit-scrollbar { width: 6px; }',
    '#tcn-panel .tcn-bd::-webkit-scrollbar-thumb { background: #92b2d457; border-radius: 3px; }',
    /* a metered row: SPIRITS / BREAD */
    '#tcn-panel .row { margin-bottom: 8px; }',
    '#tcn-panel .row.click { cursor: pointer; }',
    '#tcn-panel .row .r1 { display: flex; align-items: baseline; justify-content: space-between; gap: 6px; }',
    '#tcn-panel .row .lb { font-size: 8.5px; font-weight: 600; letter-spacing: .14em; color: #9fb1c6; }',
    '#tcn-panel .row .vl { font-size: 13px; font-weight: 700;',
    '  font-variant-numeric: tabular-nums lining-nums; color: #f3f7fd; }',
    '#tcn-panel .row .vl.ok { color: #5ee9b5; }',
    '#tcn-panel .row .vl.low { color: #bcd3ea; }',
    '#tcn-panel .row .vl.bad { color: #ff6568; animation: tcnPulse 1.2s ease-in-out infinite; }',
    '#tcn-panel .row .bar { height: 4px; margin-top: 4px; border-radius: 999px;',
    '  background: #1a2536; overflow: hidden; }',
    '#tcn-panel .row .bar i { display: block; height: 100%; border-radius: 999px;',
    '  background: #3e86cf; transition: width .5s ease, background .5s ease; }',
    '#tcn-panel .row.ok .bar i { background: #5ee9b5; }',
    '#tcn-panel .row.low .bar i { background: #a3c8ee; }',
    '#tcn-panel .row.bad .bar i { background: #ff6568; }',
    '#tcn-panel .row .hint { font-size: 8px; color: #9fb1c6; margin-top: 3px; }',
    /* the hearts veil legend, inline while the veil is up */
    '#tcn-panel .veilrow { display: none; margin-top: 5px; font-size: 8.5px; color: #9fb1c6;',
    '  align-items: center; gap: 6px; }',
    '#tcn-panel .veilrow.up { display: flex; }',
    '#tcn-panel .veilrow .sw { display: inline-block; width: 7px; height: 7px; border-radius: 2px;',
    '  margin-right: 3px; vertical-align: -1px; }',
    '#tcn-panel .hearts-btn { display: block; width: 100%; margin-top: 6px; padding: 5px 7px;',
    '  border-radius: 7px; border: 1px solid #92b2d429; cursor: pointer;',
    '  background-color: #24334a7a; color: #bcd3ea; text-align: center;',
    '  font-family: inherit; font-size: 9.5px; font-weight: 700; letter-spacing: .12em;',
    '  transition: background-color .15s, color .15s; }',
    '#tcn-panel .hearts-btn:hover { background-color: #3e74b0a8; color: #f3f7fd; }',
    '#tcn-panel .hearts-btn.on { background-color: #1d5c33; border-color: #5ee9b555;',
    '  color: #a9f2d3; }',
    /* the two boxes: THE FOLK, THE CROWN — the engine's inner-card recipe */
    '#tcn-panel .box { margin-top: 4px; padding: 6px 7px 7px; border-radius: 7px;',
    '  border: 1px solid #92b2d429; background-color: #24334a7a;',
    '  background-image: linear-gradient(180deg, #ffffff0a 0%, #fff0 40%);',
    '  box-shadow: inset 0 1px 0 #ffffff12; }',
    '#tcn-panel .box .cap { font-size: 8px; font-weight: 700; letter-spacing: .16em;',
    '  color: #9fb1c6; margin-bottom: 4px; }',
    '#tcn-panel .need { display: flex; align-items: center; justify-content: space-between;',
    '  gap: 6px; width: 100%; padding: 2px 4px; margin: 0 0 2px; border: none; border-radius: 5px;',
    '  background: transparent; color: #dde8f4; font-size: 10px; line-height: 1.25;',
    '  cursor: pointer; text-align: left; font-family: inherit; }',
    '#tcn-panel .need:last-child { margin-bottom: 0; }',
    '#tcn-panel .need:hover { background: #3e74b0a8; color: #f3f7fd; }',
    '#tcn-panel .need b { font-weight: 700; font-variant-numeric: tabular-nums; color: #bcd3ea; }',
    '#tcn-panel .need.win { color: #9fb1c6; cursor: default; }',
    '#tcn-panel .allgood { color: #5ee9b5; font-size: 10px; font-style: italic; padding: 1px 4px; }',
    /* the pressure dial — the engine's accent blue, with its inset gleam */
    '#tcn-panel .segs { display: flex; border: 1px solid #92b2d442; border-radius: 7px;',
    '  overflow: hidden; margin-bottom: 4px; }',
    '#tcn-panel .segs button { flex: 1; padding: 3px 0 2px; border: none; background: transparent;',
    '  color: #9fb1c6; font-size: 8px; font-weight: 700; letter-spacing: .09em; cursor: pointer;',
    '  font-family: inherit; }',
    '#tcn-panel .segs button + button { border-left: 1px solid #92b2d429; }',
    '#tcn-panel .segs button:hover { color: #dde8f4; background: #26456e94; }',
    '#tcn-panel .segs button.on { background: #34669e94; color: #f3f7fd;',
    '  box-shadow: inset 0 1px 0 #d6ecff47; }',
    '#tcn-panel .upk { font-size: 8.5px; color: #9fb1c6; }',
    '@keyframes tcnPulse { 0%,100% { opacity: 1; } 50% { opacity: .45; } }',
    /* ---- notes riding the engine's own store cards (top right) ----
     * absolute, so the cards never change size and nothing shifts */
    '[aria-label="Kingdom resources"] > div { position: relative; }',
    '[aria-label="Kingdom resources"] .tcn-cardnote { position: absolute; right: 4px; bottom: 3px;',
    '  font-size: 8px; font-weight: 700; line-height: 1; letter-spacing: .02em;',
    '  font-variant-numeric: tabular-nums lining-nums; pointer-events: none; white-space: nowrap; }',
    '.tcn-cardnote .ok { color: #5ee9b5; }',
    '.tcn-cardnote .low { color: #bcd3ea; }',
    '.tcn-cardnote .bad { color: #ff6568; animation: tcnPulse 1.2s ease-in-out infinite; }',
    '.tcn-cardnote .up { color: #5ee9b5; }',
    '.tcn-cardnote .dn { color: #eb8f8f; }',
  ].join('\n');

  /* stores the trend watches — the same keys the engine's cards carry,
   * so a note can ride any card that is up */
  const TREND_KEYS = ['wood', 'food', 'stone', 'planks', 'cutstone', 'tools', 'coal', 'iron', 'gold'];

  /* the engine's card labels, lower-cased, mapped to resource keys;
   * 'pop' carries no note */
  const CARD_TREND = {
    wood: 'wood', stone: 'stone', food: 'food', planks: 'planks',
    'cut stone': 'cutstone', tools: 'tools', coal: 'coal', iron: 'iron', gold: 'gold',
  };

  function uiRoot() {
    let r = document.getElementById('tc-needs');
    if (!r) {
      r = document.createElement('div');
      r.id = 'tc-needs';
      const style = document.createElement('style');
      style.textContent = CSS;
      r.appendChild(style);
      document.body.appendChild(r);
    }
    return r;
  }

  function ensureUI() {
    if (S.uiBuilt) return;
    const root = uiRoot();

    const panel = document.createElement('div');
    panel.id = 'tcn-panel';

    /* header — click folds the panel away (kept in saves) */
    const hd = document.createElement('div');
    hd.className = 'tcn-hd';
    hd.innerHTML = '<span class="tt">THE REALM\u2019S PULSE</span>';
    const fold = document.createElement('button');
    fold.type = 'button';
    fold.className = 'fold';
    fold.setAttribute('aria-label', 'Fold The Realm\u2019s Pulse away');
    fold.textContent = '\u25be';
    fold.title = 'Fold the panel away (click the title to unfold)';
    hd.appendChild(fold);
    const setFolded = (on) => {
      const pn = document.getElementById('tcn-panel');
      if (!pn || !S.p) return;
      S.p.folded = !!on;
      pn.classList.toggle('folded', S.p.folded);
      fold.textContent = S.p.folded ? '\u25b8' : '\u25be';
    };
    fold.addEventListener('click', (e) => { e.stopPropagation(); setFolded(!(S.p && S.p.folded)); });
    hd.addEventListener('click', () => setFolded(!(S.p && S.p.folded)));
    panel.appendChild(hd);

    const bd = document.createElement('div');
    bd.className = 'tcn-bd';

    /* SPIRITS — the town's mood; click raises the hearts veil */
    const spirits = document.createElement('div');
    spirits.className = 'row click';
    spirits.id = 'tcn-spirits';
    spirits.title = 'The town\u2019s spirits, read from the engine\u2019s own happiness — click to lay the hearts veil on the land (every hearth\u2019s happiness glows on the land, bright green where it thrives, red where it suffers; H hides it)';
    spirits.innerHTML =
      '<div class="r1"><span class="lb">SPIRITS</span><span class="vl">\u2013</span></div>' +
      '<div class="bar"><i style="width:0%"></i></div>' +
      '<div class="veilrow">' +
      '<span><span class="sw" style="background:#24ee46"></span>joyful</span>' +
      '<span><span class="sw" style="background:#9ed87a"></span>content</span>' +
      '<span><span class="sw" style="background:#d6a342"></span>wanting</span>' +
      '<span><span class="sw" style="background:#e03e32"></span>misery</span>' +
        '<span>\u00b7 H hides the veil</span>' +
      '</div>';
    spirits.addEventListener('click', (e) => { e.stopPropagation(); setHearts(!(S.p && S.p.heartsOn)); });
    const heartsBtn = document.createElement('button');
    heartsBtn.className = 'hearts-btn';
    heartsBtn.type = 'button';
    heartsBtn.id = 'tcn-hearts-btn';
    heartsBtn.title = 'Every hearth\u2019s happiness glows around it on the land — bright green where the folk thrive, red where they suffer; the world keeps its own colour (H toggles)';
    heartsBtn.textContent = 'Lay the hearts on the land';
    heartsBtn.addEventListener('click', (e) => { e.stopPropagation(); setHearts(!(S.p && S.p.heartsOn)); });
    spirits.appendChild(heartsBtn);
    bd.appendChild(spirits);

    /* BREAD — days of supply, the number that rules them all */
    const bread = document.createElement('div');
    bread.className = 'row';
    bread.id = 'tcn-bread';
    bread.title = 'The granaries hold this many days of food for every soul — farms, orchards and nets refill them';
    bread.innerHTML =
      '<div class="r1"><span class="lb">BREAD</span><span class="vl">\u2013</span></div>' +
      '<div class="bar"><i style="width:0%"></i></div>' +
      '<div class="hint"></div>';
    bd.appendChild(bread);

    /* THE FOLK — the wants of the homes, counted in a box */
    const folk = document.createElement('div');
    folk.className = 'box';
    folk.id = 'tcn-folk';
    folk.innerHTML = '<div class="cap">THE FOLK</div>';
    const folkLines = document.createElement('div');
    folkLines.id = 'tcn-folk-lines';
    folk.appendChild(folkLines);
    bd.appendChild(folk);

    /* THE CROWN — the pressure dial and the gold the works take */
    const crown = document.createElement('div');
    crown.className = 'box';
    crown.id = 'tcn-crownbox';
    crown.innerHTML = '<div class="cap">THE CROWN</div>';
    const segs = document.createElement('div');
    segs.className = 'segs';
    segs.id = 'tcn-segs';
    for (const mode of CFG.pressure.order) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.p = mode;
      b.textContent = CFG.pressure[mode].label;
      const cfg = CFG.pressure[mode];
      b.title = cfg.label + ' — food demand \u00d7' + cfg.foodDemand + ', settlers \u00d7' + cfg.immigration +
        (mode === 'gentle' ? ' (a kind crown: the realm breathes)' :
         mode === 'savage' ? ' (a grinding crown: near-perfect rule is needed to hold ground)' :
         ' (the default weight)');
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!S.p || S.p.pressure === mode) return;
        S.p.pressure = mode;
        applyPressure();
        safe(() => {
          sim().addEvent(0, 'event', 'The crown\u2019s weight turns ' + cfg.label.toLowerCase() +
            ' — food demand \u00d7' + cfg.foodDemand + ', settlers \u00d7' + cfg.immigration);
        });
        updatePanel();
      });
      segs.appendChild(b);
    }
    crown.appendChild(segs);
    const upk = document.createElement('div');
    upk.className = 'upk';
    upk.id = 'tcn-upk';
    crown.appendChild(upk);
    bd.appendChild(crown);

    panel.appendChild(bd);

    /* [v7.3] THE TWO RAILS: the pulse rides the shared left column
     * (tc_rail v2) under the TRIALS button — the rail owns the geometry,
     * the pulse keeps its skin, its fold and its display toggles.
     * Without the rail it stands in this layer's own root at the old
     * fixed spot (the .tc-lone rule), exactly as it always did. */
    const rail = window.__tcRail;
    if (rail && rail.mountLeft) {
      rail.mountLeft('pulse', panel, 30);
    } else {
      panel.classList.add('tc-lone');
      root.appendChild(panel);
    }

    document.addEventListener('keydown', onHotkey, true);

    S.uiBuilt = true;

    /* small screens start folded — the build menu needs the width */
    if (S.p && (S.p.folded || window.innerWidth < 960)) setFolded(true);
  }

  function onHotkey(ev) {
    try {
      if (!S.ready || !S.p) return;
      if (ev.defaultPrevented) return;
      const tag = (ev.target && ev.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (ev.target && ev.target.isContentEditable)) return;
      if (ev.key === 'h' || ev.key === 'H') {
        setHearts(!S.p.heartsOn);
        ev.preventDefault();
      }
    } catch (err) { /* a hotkey must never break the game */ }
  }

  /* ---- trend per day, measured from the realm itself ---------------- */
  function trendTick(nowSec) {
    const s = sim(), r = S.realm;
    if (!s || !r) return;
    const k = s.kingdoms[0];
    const sample = { t: nowSec, food: r.foodEq };
    for (const key of TREND_KEYS) {
      if (key !== 'food') sample[key] = k.resources[key] || 0;
    }
    const tr = S.trend;
    tr.samples.push(sample);
    const win = tr.forcedWindow > 0 ? tr.forcedWindow : CFG.trend.windowSec;
    while (tr.samples.length > 2 && nowSec - tr.samples[0].t > win) tr.samples.shift();
  }

  function trendOf(key) {
    const tr = S.trend;
    if (tr.samples.length < 2) return null;
    const a = tr.samples[0], b = tr.samples[tr.samples.length - 1];
    const dt = b.t - a.t;
    if (dt < 0.5) return null;
    const perDay = (b[key] - a[key]) / dt * DAY;
    if (Math.abs(perDay) < 0.05) return null;
    return perDay;
  }

  /* v1.2.0 — THE ONE VOICE: the engine's own tall left-rail panels (the
   * jobs board, the steward's ledger, the god dials) open from the top
   * of the rail and reach down across the pulse's place. While one of
   * them stands over the pulse's slot, the pulse steps aside — and the
   * moment it closes, the pulse returns. The slot is remembered from
   * the last time the panel stood visible, so a hidden panel never
   * flaps. Full-screen modal scrims are ignored — they sit over
   * everything, ours and the engine's alike. */
  function nativeOverSlot(slot) {
    try {
      for (const nat of document.querySelectorAll('aside[aria-label], [role="dialog"][aria-label]')) {
        if (nat.closest && nat.closest('[id^="tc-"]')) continue;   // our own layers
        const nr = nat.getBoundingClientRect();
        if (nr.width < 80 || nr.height < 40) continue;
        if (nr.width >= innerWidth * 0.95 && nr.height >= innerHeight * 0.9) continue;  // modal scrim
        const cs = getComputedStyle(nat);
        if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') continue;
        const ox = Math.min(nr.right, slot.right) - Math.max(nr.left, slot.left);
        const oy = Math.min(nr.bottom, slot.bottom) - Math.max(nr.top, slot.top);
        if (ox > 24 && oy > 24) return true;
      }
    } catch (err) { /* a probe must never break the panel */ }
    return false;
  }

  function updatePanel() {
    const r = S.realm, p = S.p;
    if (!r || !p) return;
    const s = sim();
    const panel = document.getElementById('tcn-panel');
    if (!panel) return;

    /* the left rail is shared with the trials browser and the triumphs'
     * chronicle (their panels open at this very spot) — two panels may
     * never cover one another, so the pulse yields while either is being
     * read; and v1.2.0 adds the engine's own tall rail panels to that
     * courtesy (tc_ui extends it to the whole rail) */
    const trialsOpen = safe(() => {
      const tp = document.getElementById('tc-trials-panel');
      return !!tp && tp.style.display !== 'none' && getComputedStyle(tp).display !== 'none';
    });
    const chronicleOpen = safe(() => {
      const tp = document.getElementById('tct-panel');
      return !!tp && tp.style.display !== 'none' && getComputedStyle(tp).display !== 'none';
    });
    /* remember the slot while the panel stands visible (never while
     * hidden — measuring a hidden panel would flap it forever).
     * [v1.4.1] THE PATIENT RULE — this measurement once rode every tick
     * (2.5 Hz), and each read forced a synchronous layout of the whole
     * HUD tree; on a weak machine the forced reflows stacked into the
     * multi-second "every now and then" freezes. The slot only moves
     * when the rail's geometry changes (a tall panel opens or closes),
     * so it is now re-measured at most every 5 s — and at once whenever
     * tc-ui flags that the rail moved. */
    const railMoved = safe(() => document.body.dataset.tcRailDirty === '1');
    if (railMoved) { S.panelSlotAt = 0; safe(() => { delete document.body.dataset.tcRailDirty; }); }
    const nowMs = performance.now();
    if (panel.style.display !== 'none' && nowMs - (S.panelSlotAt || 0) > 5000) {
      S.panelSlotAt = nowMs;
      const pr = panel.getBoundingClientRect();
      if (pr.height > 40) S.panelSlot = { left: pr.left, top: pr.top, right: pr.right, bottom: pr.bottom };
    }
    const slot = S.panelSlot || { left: 8, top: 154, right: 224, bottom: 429 };  /* fallback; the panel's own top rides --tc-rail-top */
    const nativeOver = safe(() => nativeOverSlot(slot));
    if (trialsOpen || chronicleOpen || nativeOver) { panel.style.display = 'none'; return; }
    panel.style.display = '';

    /* SPIRITS — the engine's own happiness, green to red */
    const spirits = document.getElementById('tcn-spirits');
    if (spirits) {
      const h = clamp(r.happiness, 0, 1);
      const pct = Math.round(h * 100);
      const vl = spirits.querySelector('.vl');
      vl.textContent = pct + '%';
      vl.className = 'vl ' + (h >= 0.65 ? 'ok' : h >= 0.4 ? 'low' : 'bad');
      const bar = spirits.querySelector('.bar i');
      if (bar) bar.style.width = pct + '%';
      spirits.classList.toggle('ok', h >= 0.65);
      spirits.classList.toggle('low', h < 0.65 && h >= 0.4);
      spirits.classList.toggle('bad', h < 0.4);
      const veil = spirits.querySelector('.veilrow');
      if (veil) veil.classList.toggle('up', !!p.heartsOn);
      const hb = document.getElementById('tcn-hearts-btn');
      if (hb) {
        hb.classList.toggle('on', !!p.heartsOn);
        hb.textContent = p.heartsOn ? 'Hide the hearts (\u00b7H)' : 'Lay the hearts on the land';
      }
      spirits.title = 'The town\u2019s spirits, read from the engine\u2019s own happiness (' + pct +
        ') — click to lay the hearts veil on the land (every hearth\u2019s happiness glows green to red; H hides it)';
    }

    /* BREAD — days of supply for the souls that eat */
    const bread = document.getElementById('tcn-bread');
    if (bread) {
      const vl = bread.querySelector('.vl');
      const bar = bread.querySelector('.bar i');
      const hint = bread.querySelector('.hint');
      const days = isFinite(r.foodDays) ? r.foodDays : null;
      const td = trendOf('food');
      if (days == null) {
        vl.textContent = '\u2014';
        vl.className = 'vl';
        if (bar) bar.style.width = '100%';
        if (hint) { hint.textContent = r.pop > 0 ? '' : 'no mouths to feed yet'; hint.style.color = ''; }
      } else {
        const d = Math.min(99, days);
        vl.textContent = fmt1(d) + 'd';
        vl.className = 'vl ' + (d < 1 ? 'bad' : d < 2.5 ? 'low' : 'ok');
        if (bar) bar.style.width = Math.round(clamp(d / 10, 0, 1) * 100) + '%';
        bread.classList.toggle('ok', d >= 2.5);
        bread.classList.toggle('low', d < 2.5 && d >= 1);
        bread.classList.toggle('bad', d < 1);
        if (hint) {
          if (d < 2.5) { hint.textContent = 'the granaries thin — farms, orchards, nets'; hint.style.color = '#bcd3ea'; }
          else if (td != null) {
            hint.textContent = (td > 0 ? '\u2191 +' : '\u2193 ') + fmt1(Math.abs(td)) + ' a day';
            hint.style.color = td > 0 ? '#5ee9b5' : '#eb8f8f';
          } else { hint.textContent = ''; hint.style.color = ''; }
        }
        bread.title = 'The granaries hold ' + fmt1(days) + ' days of food for ' + r.pop + ' souls';
      }
    }

    /* THE FOLK — the wants of the homes, counted in a box.
     * The lines are rebuilt only when what they say changes — the
     * panel ticks several times a second, and churning the DOM would
     * break hovers (and any finger mid-tap). */
    const lines = document.getElementById('tcn-folk-lines');
    if (lines) {
      const parts = NEEDS.filter(n => r.counts[n.key] > 0)
        .sort((a, b) => r.counts[b.key] - r.counts[a.key]);
      const sig = parts.map(n => n.key + ':' + r.counts[n.key]).join('|') + (r.winter ? '|w' : '') +
        '|' + (r.houses.length > 0 ? 1 : 0);
      if (sig !== S.folkSig) {
        S.folkSig = sig;
        const frag = document.createDocumentFragment();
        for (const n of parts.slice(0, 5)) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'need';
          b.innerHTML = '<span>' + n.label + '</span><b>\u00d7' + r.counts[n.key] + '</b>';
          b.title = n.hint + ' — click to fly to the worst-suffering hearth';
          b.addEventListener('click', (ev) => {
            ev.stopPropagation();
            const w = S.realm && S.realm.worstBy && S.realm.worstBy[n.key];
            if (w) safe(() => eng().strategicCamera.focus({ targetX: w.x, targetZ: w.z, distance: 70, pitch: 0.55 }));
          });
          frag.appendChild(b);
        }
        if (r.winter) {
          const w = document.createElement('div');
          w.className = 'need win';
          w.innerHTML = '<span>winter holds the fields</span>';
          w.title = 'Winter: farms sleep and appetites grow — see the stores through';
          frag.appendChild(w);
        }
        if (parts.length === 0 && !r.winter) {
          const g = document.createElement('div');
          g.className = 'allgood';
          g.textContent = r.houses.length > 0 ? 'every hearth content' : 'no hearths yet — raise homes';
          frag.appendChild(g);
        }
        lines.innerHTML = '';
        lines.appendChild(frag);
        const folk = document.getElementById('tcn-folk');
        if (folk) folk.title = r.houses.length + ' homes read house by house' +
          (parts.length ? ' — click a want to fly to its worst hearth' : '');
      }
    }

    /* THE CROWN — pressure dial + upkeep */
    const segs = document.getElementById('tcn-segs');
    if (segs) {
      for (const b of segs.querySelectorAll('button')) {
        b.classList.toggle('on', b.dataset.p === p.pressure);
      }
    }
    const upk = document.getElementById('tcn-upk');
    if (upk) {
      if (s && s.rules && s.rules.freeBuilds) upk.textContent = 'a creative realm \u2014 the works are free';
      else if ((S.lastUpkeepTotal || 0) > 0) upk.textContent = 'the works take ' + fmt1(S.lastUpkeepTotal) + ' gold a day';
      else upk.textContent = '';
    }
  }

  /* ---- notes riding the engine's own store cards --------------------
   * The cards are the engine's; the notes are ours. React re-renders the
   * cards as stores change, so each pass re-verifies and re-adds whatever
   * the re-render swept away. The notes are absolutely positioned — the
   * cards never change size, and nothing on the screen shifts. */
  function clearCardNotes() {
    safe(() => {
      document.querySelectorAll('.tcn-cardnote').forEach(n => n.remove());
    });
  }

  function annotateCards(now) {
    if (now < S.cards.nextAt) return;
    S.cards.nextAt = now + CFG.panel.updateMs;
    const r = S.realm, s = sim();
    if (!r || !s) return;
    const k = s.kingdoms && s.kingdoms[0];
    if (!k) return;
    const aside = document.querySelector('[aria-label="Kingdom resources"]');
    if (!aside) return;
    for (const card of aside.children) {
      if (!card || card.tagName !== 'DIV') continue;
      const spans = card.querySelectorAll(':scope > span');
      const label = spans.length ? spans[spans.length - 1].textContent.trim().toLowerCase() : '';
      const key = CARD_TREND[label];
      let note = card.querySelector(':scope > .tcn-cardnote');
      if (!key) { if (note) note.remove(); continue; }

      if (key === 'food') {
        const days = isFinite(r.foodDays) ? Math.min(99, r.foodDays) : null;
        const td = trendOf('food');
        let html, title;
        if (days == null) {
          html = '<span class="ok">fields rest</span>';
          title = 'No mouths to feed yet';
        } else {
          const cls = days < 1 ? 'bad' : days < 2.5 ? 'low' : 'ok';
          html = '<b class="' + cls + '">' + fmt1(days) + 'd</b>';
          if (td != null) html += ' <span class="' + (td > 0 ? 'up' : 'dn') + '">' +
            (td > 0 ? '+' : '\u2193') + fmt1(Math.abs(td)) + '/d</span>';
          title = 'The granaries hold ' + fmt1(days) + ' days of food for ' + r.pop + ' souls' +
            (k.resources.bread > 0.5 ? ' (bread counts)' : '');
        }
        if (!note) { note = document.createElement('div'); note.className = 'tcn-cardnote'; card.appendChild(note); }
        note.innerHTML = html;
        note.title = title;
      } else {
        const v = k.resources[key] || 0;
        const td = trendOf(key);
        const bare = key === 'wood' && v < 8 && r.pop > 3;
        if (td == null && !bare) { if (note) note.remove(); continue; }
        if (!note) { note = document.createElement('div'); note.className = 'tcn-cardnote'; card.appendChild(note); }
        note.innerHTML = bare
          ? '<b class="bad">bare</b>'
          : '<span class="' + (td > 0 ? 'up' : 'dn') + '">' + (td > 0 ? '\u2191+' : '\u2193') + fmt1(Math.abs(td)) + '/d</span>';
        note.title = key + ' \u2014 ' + Math.floor(v) + ' in store' +
          (td == null ? '' : ', ' + (td > 0 ? 'rising ' : 'falling ') + fmt1(Math.abs(td)) + ' a day');
      }
    }
  }

  /* ==================================================================== *
   * SECTION 7 — THE CROWN COSTS + THE ADVISOR
   * ==================================================================== */
  function crownCostsTick() {
    const s = sim(), r = S.realm, p = S.p;
    if (!s || !r || !p) return;
    const k = s.kingdoms[0];
    const day = Math.floor(s.time / DAY);
    if (day === S.lastDayPaid) return;
    S.lastDayPaid = day;

    /* creative realms owe nothing */
    if (s.rules && s.rules.freeBuilds) return;

    let total = 0;
    const lines = [];
    for (const id of k.buildings) {
      const b = s.buildings.get(id);
      if (!b || b.state !== 'complete') continue;
      const cost = CFG.upkeep[b.type];
      if (cost) { total += cost; lines.push(b.type); }
    }
    if (total <= 0) { S.lastUpkeepTotal = 0; return; }
    S.lastUpkeepTotal = total;

    const gold = k.resources.gold || 0;
    if (gold >= total) {
      k.resources.gold = gold - total;
      if (p.stats) p.stats.costsPaid += Math.round(total);
    } else {
      const deficit = total - Math.max(0, gold);
      k.resources.gold = 0;
      /* unpaid costs become misery the town remembers (the engine's own
       * scar, which its happiness recompute already weighs) */
      k.scar = clamp((k.scar || 0) + 0.012 * clamp(deficit / Math.max(1, total), 0, 1), 0, 0.85);
      if (p.stats) p.stats.scarHits++;
      safe(() => s.cooldownEvent(0, 'tcn-unpaid', CFG.advisor.unpaid,
        'The crown cannot pay its keep \u2014 the tavern goes dark and the bells fall silent (' + fmt1(deficit) + ' gold short)'));
    }
  }

  function advisorTick() {
    const s = sim(), r = S.realm, p = S.p;
    if (!s || !r || !p) return;
    const k = s.kingdoms[0];
    const sinceStart = (Date.now() - S.t0) / 1000;
    if (sinceStart < 8) return;                     // let the world settle first

    if (isFinite(r.foodDays) && r.foodDays < 2 && r.pop > 0) {
      safe(() => s.cooldownEvent(0, 'tcn-fooddays', CFG.advisor.foodDays,
        'The granaries thin \u2014 ' + fmt1(r.foodDays) + (r.foodDays < 1 ? ' day' : ' days') + ' of food for ' + r.pop + ' souls' +
        (r.winter ? ', and winter holds the fields asleep' : '')));
      if (p.stats) p.stats.alerts++;
    }
    if ((k.resources.wood || 0) < 10 && r.pop > 4) {
      safe(() => s.cooldownEvent(0, 'tcn-wood', CFG.advisor.wood,
        'The woodpile is nearly bare \u2014 ' + Math.floor(k.resources.wood || 0) + ' timber left; the woodcutters must go deeper'));
      if (p.stats) p.stats.alerts++;
    }
    if ((k.resources.gold || 0) < 1 && (S.lastUpkeepTotal || 0) > 0) {
      safe(() => s.cooldownEvent(0, 'tcn-gold', CFG.advisor.gold,
        'The treasury is empty \u2014 the works of the town want their keep (markets and taverns earn gold)'));
      if (p.stats) p.stats.alerts++;
    }
    if (r.happiness < 0.4 && r.pop > 3 && !p.heartsOn && !p.hinted.heartsHint) {
      p.hinted.heartsHint = true;
      safe(() => s.cooldownEvent(0, 'tcn-hearts-hint', CFG.advisor.heartsHint,
        'Spirits are low \u2014 press H to see the town\u2019s hearts, and read where the misery lives'));
    }
  }

  /* ==================================================================== *
   * SECTION 8 — THE TICK
   * ==================================================================== */
  function tick() {
    if (!S.sim || !S.p) return;
    const now = performance.now();
    const nowSec = now / 1000;
    const r = readRealm();
    if (!r) return;
    trendTick(nowSec);
    crownCostsTick();
    advisorTick();
    overlayTick(now);
    updatePanel();
    annotateCards(now);
    if (S.p.heartsOn) {
      /* [v1.2.1] THE LIVE CANVAS: the engine may remount gameplay after a
       * load (its post-load remount) — if it does, the veil must follow
       * the NEW claim canvas, or it keeps painting into a dead one while
       * the post-fx reads the fresh one (invisible hearts, claimOn stuck
       * false on the old interaction). Identity-checked every tick; when
       * the canvas is current this is a no-op — the steady state the
       * wrapper already holds. */
      const inter = S.gameplay && S.gameplay.interaction;
      const liveCtx = inter && inter.claimCtx;
      if (S.overlay.ctx !== liveCtx) {
        S.overlay.meshReady = false;
        if (liveCtx && buildOverlay()) setHearts(true);
      }
    }
  }

  /* ==================================================================== *
   * SECTION 9 — DEBUG / TEST API + BOOT
   * ==================================================================== */
  window.__tcNeeds = {
    get version() { return VERSION; },
    get booted() { return S.ready; },
    get state() { return S.p; },
    realm() { return readRealm(); },
    latestRealm(expectedSim) { return expectedSim === S.realmSim ? S.realm : null; },
    overlayInfo() {
      const o = S.overlay;
      return {
        meshReady: o.meshReady,
        /* [v1.2.1] the v5.14 veil has no mesh of its own — the truth is
         * the claim canvas and the flag the engine's post-fx reads */
        visible: !!(o.ctx && S.p && S.p.heartsOn),
        claimOn: !!(S.gameplay && S.gameplay.interaction && S.gameplay.interaction.claimOn),
        sampleAt(x, z) {
          const tx = (x + WORLD / 2) / TILE - 0.5, tz = (z + WORLD / 2) / TILE - 0.5;
          const i = clamp(Math.floor(tz), 0, N - 1) * N + clamp(Math.floor(tx), 0, N - 1);
          return { mood: o.mood ? o.mood[i] : null, cov: o.cov ? o.cov[i] : null };
        },
        paintedAt(x, z) {
          if (!o.ctx) return null;
          /* the canvas is flipY: row 0 sits at world z = -280, so a world
           * point's row is z + 280 (u needs no flip) */
          const cX = Math.round(x + 280);
          const rY = Math.round(z + 280);
          const d = safe(() => o.ctx.getImageData(clamp(cX, 0, 559), clamp(rY, 0, 559), 1, 1).data);
          return d ? { r: d[0], g: d[1], b: d[2], a: d[3] } : null;
        },
      };
    },
    hearts(on) { setHearts(on); return 'hearts ' + (!!on); },
    repaint() {
      readRealm();
      paintOverlay();
      S.overlay.lastPaint = performance.now();
      return 'veil repainted';
    },
    debugCosts() {
      const s = sim();
      return {
        lastDayPaid: S.lastDayPaid, day: s ? Math.floor(s.time / DAY) : null,
        upkeepTotal: S.lastUpkeepTotal || 0,
        gold: s ? s.kingdoms[0].resources.gold : null,
        scar: s ? s.kingdoms[0].scar || 0 : null,
        freeBuilds: !!(s && s.rules && s.rules.freeBuilds),
      };
    },
    pressure(mode) {
      if (mode && CFG.pressure[mode]) { S.p.pressure = mode; applyPressure(); updatePanel(); }
      return S.p.pressure;
    },
    trendDebug() {
      const out = {};
      for (const key of TREND_KEYS) out[key] = trendOf(key);
      return out;
    },
    setTrendWindow(sec) { S.trend.forcedWindow = Math.max(0.5, sec || 0); return 'window ' + S.trend.forcedWindow + 's'; },
    forceCostTick() { S.lastDayPaid = -1; crownCostsTick(); return 'cost tick forced'; },
    debugChips() { return 'retired — v1.1.0 folded the want-chips into THE FOLK box of the pulse panel'; },
    refreshCards() { S.cards.nextAt = 0; annotateCards(performance.now()); return 'store-card notes refreshed'; },
    debug() {
      const r = readRealm();
      return {
        realm: r && {
          pop: r.pop, housing: r.housing, foodDays: isFinite(r.foodDays) ? Math.round(r.foodDays * 10) / 10 : null,
          happiness: Math.round(r.happiness * 100) / 100, scar: Math.round(r.scar * 100) / 100,
          houses: r.houses.length, counts: r.counts, winter: r.winter,
        },
        pressure: S.p && S.p.pressure,
        heartsOn: !!(S.p && S.p.heartsOn),
        meshReady: S.overlay.meshReady,
      };
    },
  };

  /* ---- boot ---------------------------------------------------------- */
  hookEngineLoadSave();

  const boot = () => { try { ensurePatched(); } catch (err) { warn('boot', err && err.message); } };
  boot();
  setInterval(boot, POLL_MS);
  window.addEventListener('load', boot);

  log('The Weight of the Crown v' + VERSION + ' loaded \u2014 waiting for a realm to burden');
})();
