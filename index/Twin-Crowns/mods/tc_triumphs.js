/* =========================================================================
 * TWIN CROWNS — THE AGE OF TRIUMPHS  (tc_triumphs.js)  v1.1.0
 * =========================================================================
 *
 * The fun-of-ruling layer. The realm already had a chronicle of quests,
 * experience and levels — but it lived in a quiet corner card, waited on
 * a manual claim button, paid pennies, and fell silent after the
 * twenty-second goal. Building a kingdom felt like tending a spreadsheet:
 * hard work, no music. This layer makes the realm ANSWER every step of
 * its own growth, out loud, all game long:
 *
 *   THE CROWN'S AMBITIONS — every goal auto-gathers the moment it is met
 *     (engine chain of 22 quests, then a GLORY ARC of 16 authored
 *     ambitions of the Kingdom era), each paying the engine's own reward
 *     PLUS a TRIUMPH BONUS that scales with the realm's progress.
 *
 *   THE FESTIVALS — every triumph, every realm level and every feast day
 *     breaks the town into celebration: a gold banner over the realm,
 *     confetti and acclaim bursting over keep and quarters (the engine's
 *     own juice), and a day's boon — the realm works a fifth faster and
 *     settlers come more gladly.
 *
 *   EXPERIENCE FOR EVERYTHING — works finished, roads laid and souls
 *     settled all feed the realm's level now (not just quests): the
 *     level bar is the living pulse of the kingdom, and every level pays
 *     the crown's own gift of stores.
 *
 *   THE FOUNDING FERVOUR — the first hour is the hardest hour; while the
 *     realm is young (under eight works) the folk labor a quarter faster
 *     and settlers arrive half again as gladly, and the founding wagons
 *     bring a stipend of timber and bread to the first camp.
 *
 *   THE HUD — the current ambition rides front and center atop the
 *     screen: title, progress, rewards, realm level — always visible,
 *     always moving. Click it for the full chronicle of the age.
 *
 *   Everything rides the engine's own systems (its quests, XP, levels,
 *   resource grants, settlers, happiness, event mods, juice renderer and
 *   chronicle feed), patched per-instance exactly like tc_walls.js /
 *   tc_armies.js / tc_trials.js — the engine chunk's own behaviours are
 *   untouched by this file. Nothing runs before a world is loaded; the
 *   lobby stays pure. All state round-trips through every save.
 *
 *   Everything is reachable for testing through window.__tcTriumphs.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcTriumphs) return;                // double-load guard

  const VERSION = '1.2.0';
  const POLL_MS = 400;
  const DAY = 150;                                // engine's oQ.daySeconds
  const LS_KEY = 'twincrowns.save.';              // engine save key prefix
  const ENGINE_CHAIN = 22;                        // quests in the engine's lN chain

  /* ------------------------------------------------------------------ *
   * Tunables
   * ------------------------------------------------------------------ */
  const CFG = {
    xp: {
      perWork: 3,                                 // realm XP per completed work
      perRoadTile: 1,                             // per tile of road laid
      perCitizen: 4,                              // per new soul settled
      perFestival: 5,                             // each celebration held
    },
    bonus: {                                      // TRIUMPH BONUS on each claim
      quest: (idx, era) => Math.round(10 + 2.2 * idx + 6 * era),
      bounty: (idx, era) => Math.round(6 + 1.2 * idx + 3 * era),
      pools: [
        ['wood', 'food'],
        ['wood', 'stone', 'planks', 'food'],
        ['planks', 'cutstone', 'food', 'gold'],
        ['cutstone', 'tools', 'gold', 'planks'],
      ],
    },
    festival: {
      boonSec: 90,                                // ~0.6 day of celebration
      work: 1.2,                                  // realm works +20%
      immigration: 1.35,                          // settlers +35%
      farmGrowth: 1.1,
      spirit: 0.07,                               // happiness healed
      cooldownSec: 55,                            // between full festivals
      bursts: { quest: 6, level: 7, glory: 10, feast: 4, grand: 22, bounty: 2 },
      labels: ['The town feasts', 'Triumph!', 'Glory to the crown', 'The realm rejoices', 'All bells ring'],
    },
    fervour: {
      maxWorks: 8,                                // while under this many works…
      maxPop: 12,                                 // …and this many souls
      work: 1.25,                                 // …the founding fervour holds
      immigration: 1.5,
      stipend: { wood: 30, food: 20 },            // the founding wagons
    },
    feast: {
      everyDays: 6,                               // recurring feast days
      spirit: 0.05,
    },
    claimDelayMs: 900,                            // the green pulse breathes before the fanfare
  };

  /* ------------------------------------------------------------------ *
   * THE GLORY ARC — sixteen authored ambitions of the Kingdom era.
   * The engine's own chain of twenty-two quests ends at "Forty souls,
   * one realm"; the Age of Triumphs carries the crown onward.
   * ------------------------------------------------------------------ */
  const GLORY = [
    { id: 'fifty', title: 'Fifty souls, one banner', xp: 60,
      hint: 'Grow the realm to fifty souls — houses, bread and kept spirits draw folk across the sea.',
      goal: { kind: 'pop', n: 50 }, reward: { food: 60, wood: 40 } },
    { id: 'granary', title: 'The full granaries', xp: 40,
      hint: 'Raise a Granary — deep stores carry the realm through the hungry months.',
      goal: { kind: 'build', type: 'granary', n: 1 }, reward: { wood: 30, stone: 20 } },
    { id: 'market', title: 'Where the carts meet', xp: 45,
      hint: 'Build a Market — trade turns the town\u2019s surplus into the crown\u2019s coin.',
      goal: { kind: 'build', type: 'market', n: 1 }, reward: { gold: 15, planks: 10 } },
    { id: 'barracks', title: 'Steel in the yard', xp: 50,
      hint: 'Raise the Barracks — a realm of fifty souls must teach its sons the spear.',
      goal: { kind: 'build', type: 'barracks', n: 1 }, reward: { gold: 20, planks: 12 } },
    { id: 'host', title: 'A host of your own', xp: 60,
      hint: 'Muster twenty soldiers — recruits from the barracks and archery range, banner by banner.',
      goal: { kind: 'army', n: 20 }, reward: { food: 50, gold: 15 } },
    { id: 'ring', title: 'The ring of stone', xp: 70,
      hint: 'Thirty wall blocks standing in a line — raise the wall tool and click cube to cube.',
      goal: { kind: 'walls', n: 30 }, reward: { stone: 40, cutstone: 10 } },
    { id: 'raid', title: 'The reavers repelled', xp: 80,
      hint: 'Blood a raid to its longboats — towers, gates and hosts all count. (Needs the trials on.)',
      goal: { kind: 'raids', n: 1 }, reward: { gold: 30, food: 30 } },
    { id: 'townhall', title: 'A hall for the town', xp: 55,
      hint: 'Raise the Town Hall — a realm this size deserves a roof for its councils.',
      goal: { kind: 'build', type: 'townhall', n: 1 }, reward: { cutstone: 12, tools: 6 } },
    { id: 'tavern', title: 'Merriment and song', xp: 45,
      hint: 'Build a Tavern — full bellies want fiddles; the folk repay cheer with cheer.',
      goal: { kind: 'build', type: 'tavern', n: 1 }, reward: { food: 40, gold: 10 } },
    { id: 'sixty', title: 'Sixty souls a-city', xp: 70,
      hint: 'Grow the realm to sixty souls — the town becomes a city in more than name.',
      goal: { kind: 'pop', n: 60 }, reward: { food: 70, wood: 50 } },
    { id: 'avenue', title: 'The processional avenue', xp: 60,
      hint: 'Lay one hundred twenty tiles of road — draw the grand way your realm will parade down.',
      goal: { kind: 'roads', n: 120 }, reward: { stone: 30, wood: 30 } },
    { id: 'manor', title: 'A manor of the realm', xp: 65,
      hint: 'Raise a Manor — the great houses look across lawns the commons built.',
      goal: { kind: 'build', type: 'manor', n: 1 }, reward: { cutstone: 14, gold: 12 } },
    { id: 'dragon', title: 'The wyrm laid low', xp: 90,
      hint: 'Slay the dragon when its shadow crosses the sun — bows and towers bring it down. (Needs the trials on.)',
      goal: { kind: 'dragons', n: 1 }, reward: { gold: 40, tools: 8 } },
    { id: 'bank', title: 'The treasury of kings', xp: 70,
      hint: 'Found the Bank — a vaulted realm turns coin to more coin.',
      goal: { kind: 'build', type: 'bank', n: 1 }, reward: { gold: 35, cutstone: 10 } },
    { id: 'goldenage', title: 'The golden age', xp: 80,
      hint: 'Hold the folk at nine spirits in ten — food, faith, safety and cheer all kept.',
      goal: { kind: 'happiness', n: 0.9 }, reward: { food: 60, gold: 20 } },
    { id: 'grand', title: 'THE GRAND TRIUMPH', xp: 150, grand: true,
      hint: 'Seventy souls, forty-five works and spirits at eight in ten — the realm stands complete, and all of it celebrates.',
      goal: { kind: 'all', of: [{ kind: 'pop', n: 70 }, { kind: 'works', n: 45 }, { kind: 'happiness', n: 0.85 }] },
      reward: { food: 90, wood: 70, stone: 50, gold: 40, tools: 8, settlers: 5 } },
  ];

  /* ------------------------------------------------------------------ *
   * State
   * ------------------------------------------------------------------ */
  const S = {
    engine: null, gameplay: null, sim: null, military: null,
    booted: false, ready: false,
    uiBuilt: false, panelOpen: false,
    lobbyUp: null,                                // tc-lobby signal (null = unknown)
    pendingRestore: null,
    restoreKey: null, restoredFor: null,
    saveHooked: false,
    festival: null,                                // live celebration {bursts, boonUntil, ...}
    claimPending: null,                            // {title, kind, at} awaiting fanfare
    p: null,                                       // persistent (saved) triumph state
  };

  /* The engine's own [TC v2.8.4] signal: the Lobby component fires
   * "tc-lobby" on mount/unmount. While any lobby screen is up (title,
   * naming, world setup, load, how-to) the Age of Triumphs shows NOTHING
   * and touches NOTHING — the lobby stays pure, exactly as the house
   * rules demand. Fails safe both ways: if a stale cache serves a chunk
   * without the event, matchBegun stands in for it. */
  window.addEventListener('tc-lobby', function (ev) {
    S.lobbyUp = !!(ev && ev.detail && ev.detail.visible);
    if (S.lobbyUp) {
      S.claimPending = null;
      S.festival = null;
      safe(() => {
        const hud = document.getElementById('tct-hud');
        if (hud) hud.style.display = 'none';
        const pn = document.getElementById('tct-panel');
        if (pn) pn.style.display = 'none';
      });
    }
  });

  function freshPersisted() {
    return {
      v: 1,
      gloryIndex: 0,
      grandDone: false,
      levelSeen: 1,
      questIndexSeen: 0,
      stipendDone: false,
      feastNextAt: null,
      festivalCooldownUntil: 0,
      boonsUntil: 0,
      baselines: { works: -1, roads: -1, pop: -1 },
      stats: { festivals: 0, triumphs: 0, bounties: 0, xpEarned: 0 },
    };
  }

  /* ------------------------------------------------------------------ *
   * Small helpers
   * ------------------------------------------------------------------ */
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const now = () => (S.sim ? S.sim.time : 0);
  const wallNow = () => performance.now();
  function safe(fn) { try { return fn(); } catch (err) { return undefined; } }
  function log(...a) { try { console.log('%c[tc_triumphs]', 'color:#9cc3e8', ...a); } catch {} }
  function warn(...a) { try { console.warn('[tc_triumphs]', ...a); } catch {} }
  const sim = () => S.sim;
  const mil = () => S.military || (S.sim && S.sim.military);
  function trials() { return (window.__tcTrials && window.__tcTrials.state) || null; }

  /* [v1.1.0] THE OPEN GATE — is a given trial armed for THIS world? Reads
   * the same rules the trials layer itself reads (its persisted settings,
   * the match mode, the peace dial), so the glory chain can know when an
   * ambition's trial is dark and can never be satisfied. */
  function trialArmed(kind) {
    const t = trials();
    const s = sim();
    if (!t || !s || !s.rules) return false;
    const set = t.settings || null;
    const def = s.rules.mode === 'kingdom';
    const on = (set && (kind in set)) ? !!set[kind] : def;
    if (kind === 'raids' || kind === 'dragon') return on && !(s.creative && s.creative.peace);
    return on;
  }

  /* ==================================================================== *
   * SECTION 1 — SAVE PERSISTENCE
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

  /* Chain onto whatever already guards window.__engine (tc_trials hooks
   * it the same way) so a save loaded the instant a match starts is not
   * missed by our 400 ms poll. */
  let engineCur = null;
  function wrapEngineLoadSave(e) {
    if (!e || e.__tcTriumphsLoad || typeof e.loadSave !== 'function') return e;
    try {
      e.__tcTriumphsLoad = true;
      const orig = e.loadSave.bind(e);
      e.loadSave = function (save) {
        try {
          if (save && save.tcTriumphs) {
            S.pendingRestore = {
              payload: save.tcTriumphs,
              seed: save.setup && save.setup.seed,
              time: save.sim && typeof save.sim.time === 'number' ? save.sim.time : null,
            };
            S.restoredFor = null;                 // a new world is coming
          }
        } catch (err) {}
        return orig(save);
      };
    } catch (err) {}
    return e;
  }
  function wrapEngineSaveGame(e) {
    if (!e || e.__tcTriumphsSave || typeof e.saveGame !== 'function') return e;
    try {
      e.__tcTriumphsSave = true;
      const orig = e.saveGame.bind(e);
      e.saveGame = function (label) {
        const r = orig(label);
        try {
          if (r && typeof r === 'object' && r.sim && S.sim && S.p) {
            r.tcTriumphs = serializeState();
          }
        } catch (err) { /* a save must never fail because of us */ }
        return r;
      };
    } catch (err) {}
    return e;
  }
  function hookEngineGlobal() {
    if (window.__tcTriumphsEngineHooked) {
      if (engineCur) { wrapEngineLoadSave(engineCur); wrapEngineSaveGame(engineCur); }
      return;
    }
    window.__tcTriumphsEngineHooked = true;
    try {
      const desc = Object.getOwnPropertyDescriptor(window, '__engine');
      engineCur = window.__engine || null;
      Object.defineProperty(window, '__engine', {
        configurable: true,
        get() { return engineCur; },
        set(v) {
          /* chain onto the previous guard (tc_trials hooks the same
           * property): let it wrap first, then take ITS value from ITS
           * getter — never from window.__engine, which is OUR getter and
           * still holds the old value at this instant. */
          if (desc && desc.set) {
            try { desc.set(v); } catch {}
            try { if (desc.get) v = desc.get(); } catch {}
          }
          engineCur = wrapEngineSaveGame(wrapEngineLoadSave(v));
        },
      });
      if (engineCur) { wrapEngineLoadSave(engineCur); wrapEngineSaveGame(engineCur); }
    } catch (err) { engineCur = window.__engine || null; }
  }

  function serializeState() {
    if (!S.p) return null;
    return JSON.parse(JSON.stringify(S.p));
  }

  function restoreState(payload) {
    return safe(() => {
      if (!payload || typeof payload !== 'object') return false;
      const p = freshPersisted();
      Object.assign(p, payload);
      p.stats = Object.assign(freshPersisted().stats, payload.stats || {});
      p.baselines = Object.assign(freshPersisted().baselines, payload.baselines || {});
      S.p = p;
      /* the engine restores the chronicle itself (level, quest index);
       * re-true our seen-markers so no triumph fires twice */
      const ch = sim() && sim().chronicle && sim().chronicle[0];
      if (ch) {
        p.levelSeen = ch.level || 1;
        p.questIndexSeen = ch.index || 0;
      }
      log('chronicle of the age restored — glory ' + p.gloryIndex + '/' + GLORY.length +
          ', ' + p.stats.triumphs + ' triumphs, ' + p.stats.festivals + ' festivals');
      return true;
    }) || false;
  }

  /* ==================================================================== *
   * SECTION 2 — BOOT & PATCHING
   * ==================================================================== */
  function ensurePatched() {
    const e = window.__engine;
    if (!e) return;
    S.engine = e;
    const lobbyUp = S.lobbyUp === true || (S.lobbyUp == null && !e.matchBegun);
    const gp = safe(() => e.gameplay);
    if (!gp || !gp.sim || lobbyUp) {
      /* lobby / world torn down — the Age of Triumphs keeps the lobby
       * pure: no HUD, no overlay, no panel outside a living match. */
      if (S.ready) {
        S.ready = false;
        S.sim = null;
        S.claimPending = null;
        S.festival = null;
        safe(() => {
          const hud = document.getElementById('tct-hud');
          if (hud) hud.style.display = 'none';
          const pn = document.getElementById('tct-panel');
          if (pn) pn.style.display = 'none';
          document.body.classList.remove('tc-drag-tool');
        });
      }
      return;
    }
    const sm = gp.sim;
    if (S.sim === sm && S.ready) { tick(); return; }

    /* a FRESH sim (new world or the engine's post-load remount) */
    S.gameplay = gp;
    S.sim = sm;
    S.military = safe(() => sm.military) || null;
    S.ready = true;
    S.claimPending = null;
    S.festival = null;
    ensureUI();
    hookInteraction();

    if (S.pendingRestore || S.lastRestore) {
      if (S.restoredFor !== sm) {
        S.restoredFor = sm;
        /* [v1.1.0] THE TRUE CHRONICLE: the stash once rode ANY next world.
         * "New Kingdom" and Forge go through loadWorld, not loadSave, so
         * nothing ever replaced it — chronicle B's glory index, stats,
         * baselines, stipend and feast clock silently governed a
         * brand-new realm, and then rode ITS saves, forever. The stash
         * now answers only the world it was taken from: the seed first,
         * and the save's own clock within a breath of this world's (the
         * same double-mount guard tc_trials proved). Anything else is a
         * different world — the stash is spent, and the new realm starts
         * its own chronicle. */
        let payload = null;
        if (S.pendingRestore) {
          const st = S.pendingRestore;
          const seedOk = st.seed == null || (sm.world && st.seed === sm.world.seed);
          const timeOk = st.time == null || (typeof sm.time === 'number' && Math.abs(sm.time - st.time) < 90);
          if (seedOk && timeOk) payload = st.payload;
          S.lastRestore = { payload: st.payload, seed: st.seed, time: st.time };
          S.pendingRestore = null;
        } else if (S.lastRestore) {
          if (S.lastRestore.seed != null && sm.world && S.lastRestore.seed === sm.world.seed &&
              typeof S.lastRestore.time === 'number' && typeof sm.time === 'number' &&
              Math.abs(sm.time - S.lastRestore.time) < 90) {
            /* the same match re-created moments after the load — re-apply */
            payload = S.lastRestore.payload;
          } else {
            S.lastRestore = null;              /* a different world — spent */
          }
        }
        if (payload) restoreState(payload);
        else { S.p = freshPersisted(); onFreshWorld(); }
      }
    } else if (S.restoredFor !== sm) {
      S.restoredFor = sm;
      S.p = freshPersisted();
      onFreshWorld();
    }

    hookSaves();                               // latches once, then rides every save
    tick();
  }

  function onFreshWorld() {
    const p = S.p;
    safe(() => {
      const s = sim();
      p.questIndexSeen = (s.chronicle && s.chronicle[0] && s.chronicle[0].index) || 0;
      p.levelSeen = (s.chronicle && s.chronicle[0] && s.chronicle[0].level) || 1;
      p.feastNextAt = s.time + CFG.feast.everyDays * DAY;
      const ctx = readCtx();
      p.baselines = { works: ctx.works, roads: ctx.roads, pop: ctx.pop };
    });
    /* THE FOUNDING WAGONS — the first camp gets a stipend (realms with
     * free builds need no wagons). */
    safe(() => {
      const s = sim();
      if (!p.stipendDone && s.rules && !s.rules.freeBuilds) {
        p.stipendDone = true;
        for (const [k, v] of Object.entries(CFG.fervour.stipend)) s.grantResources(0, k, v);
        s.addEvent(0, 'quest', 'The founding wagons arrive — timber and bread for the first camp');
        showOverlay('THE FOUNDING WAGONS', 'timber and bread for the first camp — the Age of Triumphs begins', 3800);
      } else if (!p.stipendDone) {
        p.stipendDone = true;
      }
    });
    log('the Age of Triumphs watches a new realm');
  }

  /* ==================================================================== *
   * SECTION 3 — CONTEXT
   * ==================================================================== */
  function readCtx() {
    const s = sim();
    const ctx = { works: 0, pop: 0, era: 0, happiness: 0, roads: 0, built: {}, houseTier: 0,
                  stock: {}, walls: 0, army: 0, raids: 0, dragons: 0, level: 1, xp: 0,
                  xpNext: 60, quest: null, gloryIndex: S.p ? S.p.gloryIndex : 0 };
    safe(() => {
      const qc = s.questCtx(0) || {};
      ctx.works = qc.works || 0;
      ctx.pop = qc.pop || 0;
      ctx.era = qc.era || 0;
      ctx.happiness = qc.happiness || 0;
      ctx.roads = qc.roads || 0;
      ctx.built = qc.built || {};
      ctx.houseTier = qc.houseTier || 0;
      ctx.stock = qc.stock || {};
    });
    safe(() => { ctx.walls = 0; for (const b of s.wallAt.values()) b.kingdomId === 0 && ctx.walls++; });
    safe(() => {
      ctx.army = 0;
      const m = mil();
      if (m && m.soldiers) for (const sd of m.soldiers.values()) sd.kingdomId === 0 && ctx.army++;
    });
    safe(() => {
      const t = trials();
      if (t && t.stats) { ctx.raids = t.stats.raidsRepelled || 0; ctx.dragons = t.stats.dragonsSlain || 0; }
    });
    safe(() => {
      const ch = s.chronicle && s.chronicle[0];
      if (ch) { ctx.level = ch.level || 1; ctx.xp = ch.xp || 0; ctx.questIndex = ch.index || 0; }
      ctx.xpNext = 30 * ctx.level * (ctx.level + 1);
    });
    ctx.snapshot = safe(() => s.chronicleSnapshot(0)) || null;
    return ctx;
  }

  /* goal progress — returns {current, target, done} */
  function goalProgress(goal, ctx) {
    switch (goal.kind) {
      case 'pop': return { current: ctx.pop, target: goal.n };
      case 'works': return { current: ctx.works, target: goal.n };
      case 'roads': return { current: ctx.roads, target: goal.n };
      case 'era': return { current: ctx.era, target: goal.n };
      case 'happiness': return { current: Math.round((ctx.happiness || 0) * 100) / 100, target: goal.n };
      case 'walls': return { current: ctx.walls, target: goal.n };
      case 'army': return { current: ctx.army, target: goal.n };
      case 'raids': return { current: ctx.raids, target: goal.n };
      case 'dragons': return { current: ctx.dragons, target: goal.n };
      case 'stock': return { current: Math.floor(ctx.stock[goal.key] || 0), target: goal.n };
      case 'build': return { current: (ctx.built[goal.type] || 0), target: goal.n };
      case 'houseTier': return { current: ctx.houseTier, target: goal.n };
      case 'all': {
        let cur = 0, worst = 1;
        for (const g of goal.of) {
          const p = goalProgress(g, ctx);
          const f = clamp(p.current / Math.max(1, p.target), 0, 1);
          if (f < worst) worst = f;
          cur += f;
        }
        return { current: Math.round(cur * 100) / 100, target: goal.of.length, frac: worst };
      }
      default: return { current: 0, target: 1 };
    }
  }

  /* ==================================================================== *
   * SECTION 4 — EXPERIENCE FOR EVERYTHING
   * ==================================================================== */
  function xpTick(ctx) {
    const p = S.p;
    safe(() => {
      const s = sim();
      let gain = 0;
      if (p.baselines.works < 0) p.baselines.works = ctx.works;
      if (p.baselines.roads < 0) p.baselines.roads = ctx.roads;
      if (p.baselines.pop < 0) p.baselines.pop = ctx.pop;
      if (ctx.works > p.baselines.works) { gain += (ctx.works - p.baselines.works) * CFG.xp.perWork; p.baselines.works = ctx.works; }
      if (ctx.roads > p.baselines.roads) { gain += (ctx.roads - p.baselines.roads) * CFG.xp.perRoadTile; p.baselines.roads = ctx.roads; }
      if (ctx.pop > p.baselines.pop) { gain += (ctx.pop - p.baselines.pop) * CFG.xp.perCitizen; p.baselines.pop = ctx.pop; }
      if (ctx.pop < p.baselines.pop) p.baselines.pop = ctx.pop;   // souls lost: no refund, no debt
      if (gain > 0) { s.grantXp(0, gain); p.stats.xpEarned += gain; }
    });
  }

  /* ==================================================================== *
   * SECTION 5 — AUTO-CLAIM, TRIUMPH BONUSES, THE GLORY ARC
   * ==================================================================== */
  function claimTick(ctx) {
    const p = S.p;
    safe(() => {
      const s = sim();
      const q = ctx.snapshot && ctx.snapshot.quest;
      if (!q) return;
      if (!q.claimable) { S.claimPending = null; return; }

      /* let the green pulse breathe once before the fanfare */
      if (!S.claimPending || S.claimPending.title !== q.title) {
        S.claimPending = { title: q.title, kind: q.kind, at: wallNow() + CFG.claimDelayMs, reward: q.reward || [] };
        return;
      }
      if (wallNow() < S.claimPending.at) return;

      const pend = S.claimPending;
      S.claimPending = null;
      const ok = s.claimQuest(0);
      if (!ok) return;

      const idx = p.questIndexSeen;
      p.questIndexSeen = (s.chronicle && s.chronicle[0] && s.chronicle[0].index) || idx + 1;
      const isQuest = pend.kind === 'quest';
      if (isQuest) p.stats.triumphs++; else p.stats.bounties++;

      /* the TRIUMPH BONUS — the realm pays its own thanks, scaled to the age */
      const bonus = triumphBonus(isQuest ? idx : ENGINE_CHAIN, ctx.era, isQuest);
      const parts = [];
      for (const [k, v] of Object.entries(bonus)) { s.grantResources(0, k, v); parts.push('+' + v + ' ' + k); }
      s.grantXp(0, isQuest ? 14 : 6);

      const label = isQuest ? 'TRIUMPH — ' + pend.title : 'Bounty collected — ' + pend.title;
      s.addEvent(0, 'quest', label + (parts.length ? ' (' + parts.join(', ') + ')' : ''));

      if (isQuest) {
        startFestival('quest', pend.title,
          'the realm gathers its own reward' + (parts.length ? ' — ' + parts.join(', ') : ''));
      } else {
        /* bounties: a cheer, not a feast */
        burstAtCastle('Bounty claimed');
      }
    });
  }

  function triumphBonus(idx, era, isQuest) {
    const out = {};
    const total = isQuest ? CFG.bonus.quest(idx, era) : CFG.bonus.bounty(idx, era);
    const pool = CFG.bonus.pools[clamp(era, 0, 3)];
    const a = pool[Math.floor(Math.random() * pool.length)];
    let b = a;
    while (pool.length > 1 && b === a) b = pool[Math.floor(Math.random() * pool.length)];
    out[a] = Math.round(total * (isQuest ? 1 : 0.8));
    if (b !== a) out[b] = Math.round(total * 0.55);
    return out;
  }

  function gloryTick(ctx) {
    const p = S.p;
    if (p.gloryIndex >= GLORY.length) return;
    const chainDone = ctx.questIndex >= ENGINE_CHAIN;
    if (!chainDone) return;
    const g = GLORY[p.gloryIndex];
    /* [v1.1.0] a trials-dependent ambition (repel a raid, lay the wyrm
     * low) once hard-locked the whole glory chain when that trial was
     * switched off — every ambition after it, town hall to THE GRAND
     * TRIUMPH, stood unreachable forever. When the trial is dark, its
     * ambition is granted outright and the chain reads on. */
    const trialDark = (g.goal.kind === 'raids' && !trialArmed('raids')) ||
                      (g.goal.kind === 'dragons' && !trialArmed('dragon'));
    const pr = goalProgress(g.goal, ctx);
    const done = trialDark || (pr.frac != null ? pr.frac >= 1 : pr.current >= pr.target);
    if (!done) return;

    /* pay the glory */
    safe(() => {
      const s = sim();
      const parts = [];
      for (const [k, v] of Object.entries(g.reward)) {
        if (k === 'settlers') { s.summonSettlers(0, v); parts.push('+' + v + ' souls'); continue; }
        s.grantResources(0, k, v);
        parts.push('+' + v + ' ' + k);
      }
      s.grantXp(0, g.xp || 40);
      s.recoverSpirit(g.grand ? 0.15 : 0.05);
      p.gloryIndex++;
      p.stats.triumphs++;

      if (g.grand) {
        p.grandDone = true;
        s.addEvent(0, 'quest', 'THE GRAND TRIUMPH — seventy souls, forty-five works, spirits high: the realm stands complete');
        startFestival('grand', 'THE GRAND TRIUMPH',
          'the realm stands complete — every bell rings, and all of it celebrates');
      } else {
        s.addEvent(0, 'quest', (trialDark ? 'GLORY GRANTED — the trial is dark in this realm; '
          : 'GLORY — ') + g.title + (trialDark ? '' : ' (' + parts.join(', ') + ')'));
        startFestival('glory', g.title, trialDark
          ? 'the trial is dark — the crown claims its glory anyway'
          : 'glory to the crown — ' + parts.join(', '));
      }
    });
  }

  /* ==================================================================== *
   * SECTION 6 — FESTIVALS
   * ==================================================================== */
  function startFestival(kind, title, text) {
    const p = S.p;
    safe(() => {
      const s = sim();
      const at = now();
      /* cooldown: a lesser feast yields to a grand one — and THE GRAND
       * TRIUMPH itself never yields to anything. */
      const heavy = kind !== 'feast' && kind !== 'bounty';
      if (heavy && kind !== 'grand' && at < (p.festivalCooldownUntil || 0)) {
        showOverlay(title.toUpperCase(), text, 3400, true);
        burstAtCastle(title);
        return;
      }
      p.festivalCooldownUntil = at + CFG.festival.cooldownSec;
      p.stats.festivals++;
      s.grantXp(0, CFG.xp.perFestival);

      /* the day's boon */
      s.pushEventMods('a festival fills the streets', {
        work: CFG.festival.work,
        immigration: CFG.festival.immigration,
        farmGrowth: CFG.festival.farmGrowth,
      });
      p.boonsUntil = at + CFG.festival.boonSec;
      s.recoverSpirit(CFG.festival.spirit);

      /* confetti across the realm — staggered bursts over the next ticks */
      const n = CFG.festival.bursts[kind] || 5;
      S.festival = { queue: buildBurstQueue(n), label: 0 };

      showOverlay(kind === 'grand' ? 'THE GRAND TRIUMPH' : '✦ ' + title.toUpperCase() + ' ✦', text, kind === 'grand' ? 6500 : 4600);
      s.addEvent(0, 'quest', 'The realm keeps a festival — ' + title.toLowerCase());
    });
  }

  function buildBurstQueue(n) {
    const spots = [];
    safe(() => {
      const s = sim();
      const c = s.castlePos(0);
      spots.push({ x: c.x, z: c.z });
      const done = [];
      for (const id of s.kingdoms[0].buildings) {
        const b = s.buildings.get(id);
        if (b && b.state === 'complete' && b.type !== 'castle') done.push(b);
      }
      for (let i = 0; i < n; i++) {
        if (!done.length) break;
        const b = done.splice(Math.floor(Math.random() * done.length), 1)[0];
        spots.push({ x: b.x, z: b.z });
      }
    });
    return spots;
  }

  function festivalTick() {
    const p = S.p;
    safe(() => {
      const s = sim();
      /* one or two bursts per poll while the celebration runs */
      if (S.festival && S.festival.queue.length) {
        for (let i = 0; i < 2 && S.festival.queue.length; i++) {
          const spot = S.festival.queue.shift();
          const label = CFG.festival.labels[S.festival.label++ % CFG.festival.labels.length];
          s.renderEvents.push({ type: 'quest-claimed', kingdomId: 0, x: spot.x, z: spot.z, label });
        }
        if (!S.festival.queue.length) S.festival = null;
      }
      /* the boon lapses with the day */
      if (p.boonsUntil && now() > p.boonsUntil) {
        p.boonsUntil = 0;
        s.clearEventMods('a festival fills the streets');
      }
    });
  }

  function burstAtCastle(label) {
    safe(() => {
      const s = sim();
      const c = s.castlePos(0);
      s.renderEvents.push({ type: 'quest-claimed', kingdomId: 0, x: c.x, z: c.z, label: label || '✦' });
    });
  }

  /* ==================================================================== *
   * SECTION 7 — REALM LEVELS, FEAST DAYS, FOUNDING FERVOUR
   * ==================================================================== */
  function levelTick(ctx) {
    const p = S.p;
    if (ctx.level > p.levelSeen) {
      const gained = ctx.level - p.levelSeen;
      p.levelSeen = ctx.level;
      safe(() => {
        const s = sim();
        s.addEvent(0, 'level-up', 'The realm rises to level ' + ctx.level + ' — the age grows grander');
      });
      if (gained >= 1) startFestival('level', 'THE REALM RISES', 'level ' + ctx.level + ' — a gift of stores arrives with the feasting');
    }
  }

  function feastTick(ctx) {
    const p = S.p;
    safe(() => {
      const s = sim();
      if (p.feastNextAt == null) p.feastNextAt = s.time + CFG.feast.everyDays * DAY;
      if (s.time >= p.feastNextAt) {
        p.feastNextAt = s.time + CFG.feast.everyDays * DAY;
        s.recoverSpirit(CFG.feast.spirit);
        startFestival('feast', 'FEAST DAY', 'the realm keeps its table — a day of rest, roast and song');
      }
    });
  }

  function fervourTick(ctx) {
    const p = S.p;
    safe(() => {
      const s = sim();
      const young = ctx.works < CFG.fervour.maxWorks && ctx.pop < CFG.fervour.maxPop;
      const key = 'founding fervour';
      const has = s.eventModStack && s.eventModStack().has(key);
      if (young && !has) {
        s.pushEventMods(key, { work: CFG.fervour.work, immigration: CFG.fervour.immigration });
      } else if (!young && has) {
        s.clearEventMods(key);
      }
      p.fervourOn = !!young;
    });
  }

  /* [TC v2.9] while a drag tool is up, the info dialogs pass clicks
   * through to the map (see the CSS note above).
   *
   * Two layers, so the very FIRST drag a player draws is never swallowed:
   *   1. hookInteraction() — the engine's own setBuildMode is wrapped per
   *      instance (after tc_walls' wrapper, so wall tools ride too); the
   *      body class flips in the same JS task as the tool click, with no
   *      wait for any poll.
   *   2. toolPassThrough() — the 400ms poll remains as the safety net for
   *      any mode change that bypasses setBuildMode.
   * Both write through the same lastDragTool latch, so they never fight. */
  let lastDragTool = null;
  function syncDragToolClass(dragTool) {
    lastDragTool = !!dragTool;
    document.body.classList.toggle('tc-drag-tool', lastDragTool);
  }
  function hookInteraction() {
    safe(() => {
      const i = S.gameplay && S.gameplay.interaction;
      if (!i || !i.setBuildMode || i.__tcDragToolHooked) return;
      i.__tcDragToolHooked = true;
      const orig = i.setBuildMode.bind(i);
      i.setBuildMode = function (e) {
        const r = orig(e);
        try {
          const dragTool = this.mode === 'road' || this.mode === 'wall' || this.mode === 'cut';
          if (dragTool !== lastDragTool) syncDragToolClass(dragTool);
        } catch (err) { /* the map must never know */ }
        return r;
      };
    });
  }
  function toolPassThrough() {
    safe(() => {
      const i = S.gameplay && S.gameplay.interaction;
      const dragTool = !!(i && (i.mode === 'road' || i.mode === 'wall' || i.mode === 'cut'));
      if (dragTool !== lastDragTool) syncDragToolClass(dragTool);
    });
  }

  /* ==================================================================== *
   * SECTION 8 — THE TICK
   * ==================================================================== */
  function tick() {
    if (!S.sim || !S.p) return;
    const ctx = readCtx();
    xpTick(ctx);
    claimTick(ctx);
    gloryTick(ctx);
    festivalTick();
    levelTick(ctx);
    feastTick(ctx);
    fervourTick(ctx);
    toolPassThrough();
    uiTick(ctx);
  }

  /* ==================================================================== *
   * SECTION 9 — UI
   * ==================================================================== */
  const CSS = [
    '#tc-triumphs { position: fixed; inset: 0; pointer-events: none; z-index: 43;',
    '  font-family: Alegreya, "TC Naskh", Georgia, "Times New Roman", serif; }',
    '#tc-triumphs * { box-sizing: border-box; }',
    /* HUD — [TC v3.3] THE CLEAR CORNER: the band once rode the centre
     * of the screen, across the very lane where the engine's warnings
     * rise and, on narrower windows, over the store cards themselves.
     * It now rides the left rail under the kingdom banner — the crown's
     * own column — as one slim strip: label, level pulse and title, with
     * the ambition's progress for its very underline. Hover and it tells
     * the whole story (count, hint, reward, fervour); click and the
     * chronicle panel opens in its place. [TC v3.2] THE ONE VOICE: the
     * strip wears the engine's own cold-steel panel recipe, so it reads
     * as the engine's own HUD. While the engine's own tall rail panels
     * (trades, ledger, settings) stand open, tc_ui's courtesy hides it.
     * [v7.3] THE TWO RAILS: the strip rides the shared left column
     * (tc_rail v2) — the rail owns the geometry (one left edge, one
     * width, one gap), the strip owns only its skin. The .tc-lone rule
     * is the no-rail fallback: the strip stands in this layer's own
     * root, fixed to the rail-top line, exactly as it always did. */
    '.tcth { position: relative; width: 100%;',
    '  pointer-events: auto; cursor: pointer; border-radius: 9px;',
    '  border: 1px solid #92b2d442; background-color: #151f2f9e;',
    '  background-image: linear-gradient(180deg, #ffffff0e 0%, #fff0 34%);',
    '  backdrop-filter: blur(12px);',
    '  box-shadow: inset 0 1px 0 #ffffff1a, inset 0 0 0 1px #92b2d412, 0 10px 28px rgba(3,8,18,0.38);',
    '  color: #dde8f4; padding: 6px 10px 9px; animation: tctRail .3s ease-out; overflow: hidden; }',
    '#tc-triumphs .tcth.tc-lone { position: absolute; left: 8px; top: var(--tc-rail-top, 64px);',
    '  width: min(252px, calc(100vw - 16px)); }',
    '.tcth:hover { border-color: #84c4ff6b; }',
    '.tcth .r1 { display: flex; align-items: center; justify-content: space-between; gap: 8px; }',
    '.tcth .lab { font-family: Cinzel, Alegreya, Georgia, serif;',
    '  font-size: 8.5px; font-weight: 700; letter-spacing: .16em; color: #f3f7fd;',
    '  white-space: nowrap; }',
    '.tcth .lv { font-size: 9px; font-weight: 700; color: #9fb1c6; display: flex; align-items: center; gap: 5px; white-space: nowrap; }',
    '.tcth .lv .xb { width: 44px; height: 3px; border-radius: 999px; background: #1a2536; overflow: hidden; }',
    '.tcth .lv .xb i { display: block; height: 100%; background: linear-gradient(90deg, #3a76b8, #7ab5e8); }',
    '.tcth .r2 { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-top: 3px; }',
    '.tcth .tt { font-size: 11.5px; font-weight: 800; color: #f3f7fd; letter-spacing: .01em;',
    '  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
    '.tcth .nm { font-size: 9px; font-weight: 700; color: #9fb1c6; font-variant-numeric: tabular-nums lining-nums; white-space: nowrap; }',
    /* the ambition's progress is the strip's very underline */
    '.tcth .pbline { position: absolute; left: 1px; right: 1px; bottom: 1px; height: 3px;',
    '  border-radius: 999px; background: #1a2536; overflow: hidden; }',
    '.tcth .pbline i { display: block; height: 100%; width: 0%;',
    '  background: linear-gradient(90deg, #3a76b8, #84c4ff); transition: width .5s ease; }',
    '.tcth .pbline.full i { background: linear-gradient(90deg, #3aa27c, #5ee9b5); }',
    /* the whole story, told only while the hand rests on the strip */
    '.tcth .more { display: none; margin-top: 5px; }',
    '.tcth:hover .more { display: block; }',
    '.tcth .more .cnt { font-size: 8.5px; font-weight: 700; color: #9fb1c6; letter-spacing: .1em; }',
    '.tcth .more .hint { font-size: 10px; color: #c2d0df; margin-top: 3px; line-height: 1.4; }',
    '.tcth .more .rw { font-size: 9.5px; color: #9fb1c6; margin-top: 4px; }',
    '.tcth .more .rw b { color: #bcd3ea; font-weight: 700; }',
    '.tcth .more .lvl2 { font-size: 9px; font-weight: 700; color: #9fb1c6; margin-top: 5px;',
    '  font-variant-numeric: tabular-nums lining-nums; }',
    '.tcth .more .ferv { font-size: 9px; color: #5ee9b5; margin-top: 3px; }',
    /* overlay — a triumph is a celebration: the cold steel, lit from
     * within with the engine's own accent blue. [TC v3.3] it rises below
     * the toast lane (top 152+), where no warning ever waits behind it */
    '#tc-triumphs .tcto { position: absolute; left: 50%; top: 310px; transform: translateX(-50%);',
    '  pointer-events: none; text-align: center; min-width: 300px; max-width: min(640px, 92vw); padding: 14px 26px;',
    '  border-radius: 12px; border: 1px solid #84c4ff6b;',
    '  background: linear-gradient(180deg, #223a5af2, #0f1726f5);',
    '  box-shadow: 0 14px 48px rgba(3,8,18,0.6), 0 0 34px rgba(76,142,204,0.18),',
    '    inset 0 1px 0 #d6ecff47;',
    '  animation: tctPop .5s cubic-bezier(.2,1.4,.4,1); }',
    '#tc-triumphs .tcto .h { font-family: Cinzel, Alegreya, Georgia, serif;',
    '  font-size: 17px; font-weight: 700; letter-spacing: .2em; color: #f3f7fd;',
    '  text-shadow: 0 2px 12px rgba(76,142,204,0.45); }',
    '#tc-triumphs .tcto .s { font-size: 11.5px; color: #dde8f4; margin-top: 5px; }',
    '#tc-triumphs .tcto.fade { animation: tctPop .5s cubic-bezier(.2,1.4,.4,1), tctOut .6s ease forwards; }',
    /* detail panel — [TC v3.3] opens in the strip's own place on the left
     * rail (the rail residents step aside for it); the whole chronicle of
     * the age, scrolled, with its own close. [v7.3] rides the shared left
     * column like the strip; the .tc-lone rule is the no-rail fallback. */
    '.tctp { position: relative; width: 100%;',
    '  max-height: min(440px, 66vh); pointer-events: auto; overflow: hidden;',
    '  border-radius: 9px; border: 1px solid #92b2d442; background-color: #151f2ffa;',
    '  background-image: linear-gradient(180deg, #ffffff0e 0%, #fff0 34%);',
    '  backdrop-filter: blur(12px); box-shadow: inset 0 1px 0 #ffffff1a, inset 0 0 0 1px #92b2d412,',
    '    0 12px 44px rgba(3,8,18,0.55); color: #dde8f4;',
    '  display: flex; flex-direction: column; animation: tctRail .2s ease-out; }',
    '#tc-triumphs .tctp.tc-lone { position: absolute; left: 8px; top: var(--tc-rail-top, 64px);',
    '  width: min(252px, calc(100vw - 16px)); }',
    '.tctp .hd { display: flex; align-items: center; justify-content: space-between;',
    '  padding: 9px 12px; border-bottom: 1px solid #92b2d429; }',
    '.tctp .hd b { font-family: Cinzel, Alegreya, Georgia, serif;',
    '  font-size: 11px; letter-spacing: .22em; color: #f3f7fd; }',
    '.tctp .bd { padding: 10px 12px; overflow-y: auto; font-size: 11.5px; line-height: 1.55; }',
    '.tctp .bd::-webkit-scrollbar { width: 8px; }',
    '.tctp .bd::-webkit-scrollbar-thumb { background: #92b2d457; border-radius: 4px; }',
    '#tc-triumphs .k { color: #bcd3ea; font-weight: 700; }',
    '#tc-triumphs .dim { color: #9fb1c6; }',
    '#tc-triumphs .sep { height: 1px; background: #92b2d429; margin: 9px 0; }',
    '#tc-triumphs .gl { display: flex; gap: 9px; padding: 7px 8px; border-radius: 7px; margin-bottom: 5px;',
    '  background-color: #24334a7a; background-image: linear-gradient(180deg, #ffffff0a 0%, #fff0 40%);',
    '  border: 1px solid #92b2d429; box-shadow: inset 0 1px 0 #ffffff12; }',
    '#tc-triumphs .gl.on { background-color: #2c4a70a8; border-color: #84c4ff47;',
    '  box-shadow: inset 0 1px 0 #d6ecff33; }',
    '#tc-triumphs .gl .nm2 { font-weight: 800; color: #dde8f4; font-size: 11px; }',
    '#tc-triumphs .gl.on .nm2 { color: #bcd3ea; }',
    '#tc-triumphs .gl .ds { color: #c2d0df; font-size: 10.5px; }',
    /* retire the engine's own quiet chronicle card — the Age of Triumphs
     * HUD carries everything it said, loudly. Reversible via
     * window.__tcTriumphs.showChronicleCard(true). */
    'aside[aria-label="The chronicle — quests and realm level"] { display: none !important; }',
    'button[aria-label="Show the chronicle"] { display: none !important; }',
    'body.tc-keep-chronicle aside[aria-label="The chronicle — quests and realm level"] { display: revert !important; }',
    'body.tc-keep-chronicle button[aria-label="Show the chronicle"] { display: revert !important; }',
    /* [TC v2.9] ROADS OF FREEDOM, UI side: while a drag tool (road, wall,
     * cut) is up, the tool's information card and the selection dialogs
     * let clicks and drags pass through to the map — the card used to sit
     * right over the keep and swallow the first road drag a player drew.
     * The moment the tool is set down (Esc, right-click, another mode),
     * the dialogs take their clicks again. */
    'body.tc-drag-tool [role="dialog"][aria-label$=" information"],',
    'body.tc-drag-tool [role="dialog"][aria-label$=" information"] * { pointer-events: none !important; }',
    '@keyframes tctRail { from { opacity: 0; transform: translateY(-8px); } to { opacity: 1; transform: none; } }',
    '@keyframes tctDown { from { opacity: 0; transform: translateX(-50%) translateY(-10px); } to { opacity: 1; transform: translateX(-50%) translateY(0); } }',
    '@keyframes tctPop { from { opacity: 0; transform: translateX(-50%) translateY(10px) scale(.94); } to { opacity: 1; transform: translateX(-50%) translateY(0) scale(1); } }',
    '@keyframes tctOut { to { opacity: 0; transform: translateX(-50%) translateY(-12px); } }',
  ].join('\n');

  function uiRoot() {
    let r = document.getElementById('tc-triumphs');
    if (!r) {
      r = document.createElement('div');
      r.id = 'tc-triumphs';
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
    root.style.display = '';
    const hud = document.createElement('div');
    hud.className = 'tcth';
    hud.id = 'tct-hud';
    hud.title = 'The chronicle of the age — click for details';
    hud.addEventListener('click', (e) => { e.stopPropagation(); S.panelOpen = !S.panelOpen; renderPanel(); });

    const overlays = document.createElement('div');
    overlays.id = 'tct-overlays';
    root.appendChild(overlays);

    const panel = document.createElement('div');
    panel.className = 'tctp';
    panel.id = 'tct-panel';
    panel.style.display = 'none';

    /* [v7.3] THE TWO RAILS: the strip and the chronicle panel ride the
     * shared left column (tc_rail v2) — the rail owns the geometry, they
     * keep their ids, skins and display toggles. Without the rail (a
     * broken zip, a missed script) they stand in this layer's own root
     * with the .tc-lone fixed placement, exactly as they always did. */
    const rail = window.__tcRail;
    if (rail && rail.mountLeft) {
      rail.mountLeft('triumphs-hud', hud, 10);
      rail.mountLeft('triumphs-panel', panel, 12);
    } else {
      hud.classList.add('tc-lone');
      panel.classList.add('tc-lone');
      root.appendChild(hud);
      root.appendChild(panel);
    }
    S.uiBuilt = true;
  }

  function showOverlay(head, sub, ms, quiet) {
    safe(() => {
      const holder = document.getElementById('tct-overlays');
      if (!holder) return;
      const o = document.createElement('div');
      o.className = 'tcto';
      o.innerHTML = '<div class="h"></div><div class="s"></div>';
      o.querySelector('.h').textContent = head;
      o.querySelector('.s').textContent = sub;
      holder.appendChild(o);
      setTimeout(() => { o.classList.add('fade'); }, ms);
      setTimeout(() => { o.remove(); }, ms + 700);
      while (holder.children.length > 2) holder.firstChild.remove();
    });
  }

  function fmtNum(n) { return Math.floor(n).toString(); }

  function rewardText(list, bonus) {
    const parts = (list || []).slice(0, 3).map(r => '+' + r.amount + ' ' + r.key);
    if (bonus) parts.push('✦ bonus');
    return parts.join(' · ');
  }

  function currentGoal(ctx) {
    /* which ambition fronts the HUD right now? */
    if (ctx.questIndex < ENGINE_CHAIN) {
      const q = ctx.snapshot && ctx.snapshot.quest;
      if (q) {
        const prog = { current: q.current, target: Math.max(1, q.target) };
        return {
          scope: 'chain', label: 'AMBITION ' + q.index + '/' + ENGINE_CHAIN,
          title: q.title, hint: q.hint, prog, rewards: q.reward, claimable: !!q.claimable,
        };
      }
    }
    const gi = clamp(ctx.gloryIndex, 0, GLORY.length - 1);
    const g = GLORY[gi];
    if (!g) return null;
    const pr = goalProgress(g.goal, ctx);
    const prog = pr.frac != null
      ? { current: Math.round(pr.frac * 100), target: 100 }
      : { current: pr.current, target: pr.target };
    return {
      scope: 'glory', label: 'GLORY ' + (gi + 1) + '/' + GLORY.length,
      title: g.title, hint: g.hint, prog,
      rewards: Object.entries(g.reward).map(([k, v]) => ({ key: k, amount: v })),
      claimable: false,
    };
  }

  let hudSig = '';
  function uiTick(ctx) {
    safe(() => {
      const hud = document.getElementById('tct-hud');
      if (!hud) return;
      const visible = !!sim();
      /* the strip stands down while its own chronicle panel is open —
       * the panel replaces it in the rail (same slot, same voice) */
      hud.style.display = (visible && !S.panelOpen) ? '' : 'none';
      if (!visible) { hudSig = ''; const pn = document.getElementById('tct-panel'); if (pn) pn.style.display = 'none'; return; }

      const goal = currentGoal(ctx);
      const p = S.p;
      const xpInto = clamp((ctx.xp - 30 * (ctx.level - 1) * ctx.level) / Math.max(1, 30 * ctx.level * (ctx.level + 1) - 30 * (ctx.level - 1) * ctx.level), 0, 1);
      const frac = goal ? clamp(goal.prog.current / Math.max(1, goal.prog.target), 0, 1) : 0;
      const sig = [goal ? goal.label + goal.title + goal.prog.current + goal.prog.target : 'none',
        ctx.level, Math.round(xpInto * 100), Math.round(ctx.xp), p && p.fervourOn].join('|');
      if (sig === hudSig) return;
      hudSig = sig;

      /* THE CLEAR CORNER strip: two quiet rows, the progress for an
       * underline, and the whole story held back for the hovering hand */
      hud.innerHTML =
        '<div class="r1"><span class="lab">\u2726 THE CROWN\u2019S AMBITION</span>' +
        '<span class="lv">L' + ctx.level +
        ' <span class="xb"><i style="width:' + Math.round(xpInto * 100) + '%"></i></span></span></div>' +
        (goal
          ? '<div class="r2"><span class="tt"></span><span class="nm"></span></div>' +
            '<div class="pbline' + (goal.claimable || frac >= 1 ? ' full' : '') + '"><i style="width:' + Math.round(frac * 100) + '%"></i></div>'
          : '<div class="r2"><span class="tt">The age is won</span></div>') +
        '<div class="more">' +
        '<div class="cnt"></div>' +
        '<div class="hint"></div>' +
        '<div class="rw"></div>' +
        '<div class="lvl2">Realm L' + ctx.level + ' \u00b7 ' + Math.round(ctx.xp) + ' xp</div>' +
        (p && p.fervourOn ? '<div class="ferv">founding fervour holds \u2014 works +25%, settlers +50%</div>' : '') +
        '</div>';
      if (goal) {
        hud.querySelector('.tt').textContent = goal.title;
        hud.querySelector('.nm').textContent = fmtNum(goal.prog.current) + '/' + fmtNum(goal.prog.target);
        hud.querySelector('.cnt').textContent = goal.label;
        hud.querySelector('.hint').textContent = goal.hint;
        hud.querySelector('.rw').innerHTML = '<b>Reward</b> ' + rewardText(goal.rewards, true);
      }
      if (S.panelOpen) renderPanel();
    });
  }

  function renderPanel() {
    safe(() => {
      const panel = document.getElementById('tct-panel');
      if (!panel) return;
      if (!S.panelOpen || !sim()) { panel.style.display = 'none'; return; }
      panel.style.display = 'flex';
      const ctx = readCtx();
      const p = S.p;
      const goal = currentGoal(ctx);

      let body = '';
      if (goal) {
        body += '<div class="gl on"><div><div class="nm2"></div>' +
          '<div class="ds"></div></div></div>';
      }
      body += '<div class="sep"></div>';
      body += '<div class="row"><span class="dim">Realm level</span> <span class="k">L' + ctx.level + '</span>' +
        ' <span class="dim">·</span> <span class="k">' + Math.round(ctx.xp) + ' xp</span></div>';
      body += '<div class="row"><span class="dim">The realm:</span> <span class="k">' + ctx.pop + '</span> souls ·' +
        ' <span class="k">' + ctx.works + '</span> works · <span class="k">' + ctx.roads + '</span> road tiles ·' +
        ' <span class="k">' + ctx.walls + '</span> wall blocks · <span class="k">' + ctx.army + '</span> soldiers</div>';
      if (p.fervourOn) body += '<div class="row dim">Founding fervour holds — works +25%, settlers +50%, while the realm is young.</div>';
      body += '<div class="sep"></div>';
      body += '<div><span class="dim">Festivals held</span> <span class="k">' + p.stats.festivals + '</span>' +
        ' <span class="dim">· triumphs</span> <span class="k">' + p.stats.triumphs + '</span>' +
        ' <span class="dim">· bounties</span> <span class="k">' + p.stats.bounties + '</span>' +
        ' <span class="dim">· xp earned</span> <span class="k">' + Math.round(p.stats.xpEarned) + '</span></div>';
      body += '<div class="sep"></div>';
      body += '<div class="dim" style="font-size:10.5px">Rewards gather themselves the moment a goal is met — the realm celebrates on its own, and every triumph pays a scaling bonus of stores on top. Feast days come each ' + CFG.feast.everyDays + ' days; realm levels, glory and the grand triumph bring the bigger feasts.</div>';

      /* upcoming ambitions */
      const up = [];
      if (ctx.questIndex < ENGINE_CHAIN) {
        const q = ctx.snapshot && ctx.snapshot.quest;
        if (q) {
          /* show the next chain quests from the engine's own ordering:
           * current + total are known; titles of future quests stay the
           * engine's secret until they arrive — count them instead. */
          up.push({ on: true, name: goal ? goal.title : '', desc: goal ? goal.hint : '' });
          up.push({ on: false, name: (ENGINE_CHAIN - ctx.questIndex - 1) + ' authored ambitions remain', desc: 'the engine\u2019s own chain, ending at Forty souls, one realm' });
        }
      }
      for (let i = clamp(ctx.gloryIndex, 0, GLORY.length); i < GLORY.length && up.length < 6; i++) {
        const g = GLORY[i];
        const pr = goalProgress(g.goal, ctx);
        const done = pr.frac != null ? pr.frac >= 1 : pr.current >= pr.target;
        up.push({ on: false, glory: true, name: g.title, desc: g.hint + ' — ' + fmtNum(pr.frac != null ? Math.round(pr.frac * 100) + '%' : pr.current) + ' / ' + (pr.frac != null ? '100%' : fmtNum(pr.target)) + (done ? ' (ready)' : '') });
      }

      panel.innerHTML = '<div class="hd"><b>THE AGE OF TRIUMPHS</b>' +
        '<span class="dim" style="font-size:10px;cursor:pointer" id="tct-close">close ✕</span></div>' +
        '<div class="bd">' + body +
        up.map(u => '<div class="gl' + (u.on ? ' on' : '') + '"><div><div class="nm2">' + (u.glory ? '✦ ' : '') + u.name + '</div><div class="ds">' + u.desc + '</div></div></div>').join('') +
        '</div>';
      const close = panel.querySelector('#tct-close');
      if (close) close.addEventListener('click', () => { S.panelOpen = false; renderPanel(); });
    });
  }

  /* ==================================================================== *
   * SECTION 10 — DEBUG / TEST API + BOOT
   * ==================================================================== */
  window.__tcTriumphs = {
    get version() { return VERSION; },
    get booted() { return S.ready; },
    get state() { return S.p; },
    debug() {
      const ctx = readCtx();
      return {
        ctx: { works: ctx.works, pop: ctx.pop, era: ctx.era, roads: ctx.roads, walls: ctx.walls, army: ctx.army, level: ctx.level, xp: ctx.xp, questIndex: ctx.questIndex },
        goal: currentGoal(ctx),
        festival: S.festival ? S.festival.queue.length : 0,
        panelOpen: S.panelOpen,
      };
    },
    /* force the current engine quest to be claimable-checked and claimed now */
    claimNow() {
      if (!sim()) return 'no world';
      const ctx = readCtx();
      const q = ctx.snapshot && ctx.snapshot.quest;
      if (!q) return 'no quest live';
      S.claimPending = { title: q.title, kind: q.kind, at: 0, reward: q.reward };
      claimTick(ctx);
      return 'claimed: ' + q.title;
    },
    festival(kind) { return startFestival(kind || 'glory', 'A PROCESSION', 'the realm celebrates on command'), 'festival started'; },
    xp(n) { if (!sim()) return 'no world'; sim().grantXp(0, n || 25); return 'granted'; },
    glory(i) { if (!S.p) return 'no world'; S.p.gloryIndex = clamp(i | 0, 0, GLORY.length); return 'glory index ' + S.p.gloryIndex; },
    fervour(on) {
      if (!sim()) return 'no world';
      const s = sim();
      if (on) s.pushEventMods('founding fervour', { work: CFG.fervour.work, immigration: CFG.fervour.immigration });
      else s.clearEventMods('founding fervour');
      return 'fervour ' + (!!on);
    },
    showChronicleCard(keep) {
      document.body.classList.toggle('tc-keep-chronicle', !!keep);
      return keep ? 'engine chronicle card restored' : 'engine chronicle card hidden';
    },
    save() { return serializeState(); },
  };

  /* ---- boot ---------------------------------------------------------- */
  hookEngineGlobal();

  const boot = () => { try { ensurePatched(); } catch (err) { warn('boot', err && err.message); } };
  boot();
  setInterval(boot, POLL_MS);
  window.addEventListener('load', boot);

  log('The Age of Triumphs v' + VERSION + ' loaded — waiting for a realm to crown');
})();
