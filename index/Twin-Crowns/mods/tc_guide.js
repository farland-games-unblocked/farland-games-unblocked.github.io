/* =========================================================================
 * TWIN CROWNS — THE FIRST STEPS, MADE CONSTANT  (tc_guide.js)  v1.4.0
 * =========================================================================
 *
 * Three quiet gifts for the player's first hour:
 *
 *   THE STEADY DOCK — the build menu no longer changes its whole shape
 *     when you change your mind. The engine's build bar sizes itself to
 *     whatever it holds, so picking the INDUSTRY tab stretched the bar
 *     from 536 to 756 pixels and slid it 110 paces left — every other
 *     tab snapped back — and the "whole UI changed" under the player's
 *     cursor with every click. The dock now wears ONE fixed width — the
 *     widest the bar ever grows for itself (the industry row) — so every
 *     tab, every tool, every era of the realm lives inside the very same
 *     box, in the very same place, forever. Cards centre themselves
 *     inside it; nothing covers anything that was not already covered.
 *
 *   [v1.1.0] THE CONSTANT HEIGHT — width alone was not the whole promise:
 *     the bar's HEIGHT still breathed with its content (a taller card, a
 *     hungrier era) and the box under the player's cursor moved again.
 *     Now the dock also wears ONE fixed height — 163px, the height the
 *     engine itself gives the fully-grown bar — and each of its three
 *     rows (tools, tabs, cards) is pinned to the height the engine gives
 *     it there. The card scroller keeps its own sideways scroll (as the
 *     engine always had) and quietly absorbs anything taller INSIDE the
 *     row, so no tab, no era, no unlock can ever grow the box. The dock
 *     is now constant in width AND height: x 164, y 549, 756 x 163 —
 *     today, at era five, forever.
 *
 *   THE FIRST STEPS — a small guide, in the engine's own voice, for the
 *     player who does not yet know what he is doing. One compact card,
 *     cold steel and Cinzel like every other panel on the screen, sits
 *     under the store cards (a corner nothing else claims) and walks
 *     nine short steps: how to HOLD THE LAND (the camera itself,
 *     [v1.2.0] the lesson every earlier kingdom was left to guess),
 *     where to CHOOSE what to build (the dock, its
 *     categories, roads and timber), what it COSTS (the cards, the
 *     stores, days of supply), and what the realm ASKS of you (the
 *     left rail, the folk's wants, the hearts veil). While a step is
 *     up, the thing it speaks of is softly ringed in steel blue — the
 *     dock, the tabs, the store cards, the rail — so the eye is led,
 *     not told. Back, dots and Next walk it; the cross closes it; a
 *     small "?" in The Realm's Pulse header brings it back forever.
 *     The guide shows once for every fresh kingdom, remembers its step
 *     through saves, and never shows again once it is finished — unless
 *     the player asks.
 *
 *   Everything wraps in safe(): any failure leaves the game exactly as
 *   the engine made it. Nothing runs before a world is loaded; the
 *   lobby stays pure. All state round-trips through every save. The
 *   module is reachable for testing through window.__tcGuide.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcGuide) return;                    // double-load guard

  const VERSION = '1.6.0';
  const POLL_MS = 400;
  const LS_KEY = 'twincrowns.save.';               // engine save key prefix

  /* The one width the dock ever needs — the width the engine's own
   * industry tab already grows the bar to (756px at full type). Below
   * the engine's own 92vw ceiling (small windows) it simply follows the
   * ceiling, exactly as the bar always has. */
  const DOCK_W = 756;

  /* [v1.1.0] The one HEIGHT the dock ever needs — the height the engine
   * itself gives the fully-grown bar (tools 64 + tabs 17 + cards 62 +
   * the bar's own padding and gaps). Each row is pinned to its own
   * engine-given height so no content, era or unlock can stretch the
   * box; the card row keeps its sideways scroll and quietly absorbs
   * anything taller inside itself. */
  const DOCK_H = 163;
  const ROW_H = { tools: 64, tabs: 17, cards: 62 };

  /* ------------------------------------------------------------------ *
   * The nine steps of the guide. Body lines are plain text in which
   * *stars* mark the words render() bolds, so a hurried reader can
   * skim one line and still act.
   * ------------------------------------------------------------------ */
  const STEPS = [
    {
      title: 'THE LAND ITSELF',
      hl: null,
      body: [
        '*Drag* the ground to look around, and *scroll* the wheel to come closer or draw away.',
        '*Right-drag* (or the *Q* and *E* keys) turns the realm under your feet; *W A S D* walks the camera too. Try each once \u2014 the realm waits.',
        'When you want only the realm and no interface at all: press *V* or the small *eye* beside the speed controls \u2014 THE KING\'S HOUR. Every bar and panel, even this note, steps out of the frame while the village keeps living behind them. *V* or *Esc* brings it all back, and any menu that opens ends the hour on its own.',
      ],
    },
    {
      title: 'BUILD HERE',
      hl: 'bar',
      body: [
        'The bar along the bottom of the screen is where everything is built. *Click a card* to take up its work, then *click the ground* to place it.',
        'Hover a card first to read its cost and its story. *R* — or a *wheel-click* — turns a work while you place it, eight turnings now, even the half-turn; *Esc* or a *right click* puts the tool down.',
      ],
    },
    {
      title: 'THE CATEGORIES',
      hl: 'tabs',
      body: [
        'The small tabs above the cards \u2014 *Housing, Food, Industry, Town, Culture, War, Defence, Navy* \u2014 choose which cards the bar shows.',
        'The bar itself never moves: whatever tab you pick, its box stays exactly where it is.',
      ],
    },
    {
      title: 'DRAWING ROADS',
      hl: 'tools',
      body: [
        'Take the *ROAD* tile at the bar\u2019s left, then *hold the left button* and drag: small *square pavers* follow your cursor exactly, square for square, at *any* camera angle. A single *click* lays one square.',
        'Only the ground your cursor actually crosses is paved \u2014 flick the pen ahead and the run simply *resumes* under your hand; drag *back* over the tail and the squares you cross are *picked up again*. The *REMOVE* tile beside it takes road back up \u2014 click or sweep it over your roads, walls and works (the castle stands forever). Each square costs *1 wood*.',
      ],
    },
    {
      title: 'RAISING HOUSES',
      hl: 'tabs',
      body: [
        'Open the *HOUSING* tab above the cards and take the *HOUSE* card: a ghost follows your cursor \u2014 *click* the ground to set it down, *R* or a *wheel-click* to turn it (eight ways, even corner-wise), *Esc* or a *right click* to put it away.',
        'Souls want a roof *beside a road* \u2014 draw the lane first and the houses rise along it. Wood pays for the walls; the folk pay you back in work.',
      ],
    },
    {
      title: 'FELLING TIMBER',
      hl: 'tools',
      body: [
        '*CUT TREES*, the second land tile, takes a box drawn over the forest \u2014 your idle folk walk out, fell the trees and haul the wood home.',
        '*REMOVE*, the third land tile, takes anything of yours back down \u2014 roads, walls and works alike, with a click or a sweep (the castle stands forever). *X* is its key.',
        'Wood feeds the sawmills, the *roads* and the *houses*. When the yards run low, the stores at the top right will say so.',
      ],
    },
    {
      title: 'WATCH THE STORES',
      hl: 'stores',
      body: [
        'Every card names its cost before you commit. The store cards at the *top right* are the treasury of the realm \u2014 and the *FOOD* card counts *days of supply*.',
        'Under two days the town hungers. Wood feeds the sawmills and the roads; stone, tools and gold come into their own as the eras turn.',
      ],
    },
    {
      title: 'THE REALM ASKS',
      hl: 'rail',
      body: [
        'The left rail carries the realm\u2019s pulse \u2014 *SPIRITS, BREAD, THE FOLK\u2019s wants* (click one to fly to its worst hearth) and *THE CROWN\u2019s weight*.',
        'Press *H* to lay the town\u2019s hearts on the land \u2014 green where they thrive, red where they suffer. Wells, food, cheer, faith and safety answer the folk\u2019s wants.',
      ],
    },
    {
      title: 'THE CROWN\u2019S AMBITION',
      hl: 'quest',
      body: [
        'Your first task waits in *The Crown\u2019s Ambition*, the strip at the *top left*. It names one clear step at a time, and the thin blue line beneath it fills as you work.',
        'Finish a task and the reward is *claimed for you* with a fanfare \u2014 rest the hand on the strip to read the whole story, click it for the chronicle of the age. The realm is yours now, Your Majesty.',
      ],
    },
  ];

  /* ------------------------------------------------------------------ *
   * State
   * ------------------------------------------------------------------ */
  const S = {
    engine: null, sim: null,
    ready: false, saveHooked: false, loadHookedFor: null,
    restoredFor: null, pendingRestore: null,
    uiBuilt: false, open: false,
    lobbyUp: null,                                // tc-lobby signal
    cardTop: null,                                // measured under the store cards
    askTries: 0,                                  // "?" injection attempts
    t0: Date.now(),
  };

  /* persisted with every save */
  const P = { done: false, step: 0, folded: false };

  /* ------------------------------------------------------------------ *
   * Small helpers (the module layer's own conventions)
   * ------------------------------------------------------------------ */
  function safe(fn) { try { return fn(); } catch (err) { return undefined; } }
  function log() { try { console.info('[tc-guide]', ...arguments); } catch (err) {} }
  function warn(tag, err) { try { console.warn('[tc-guide]', tag, err); } catch (e) {} }
  function sim() { return S.sim; }

  /* ==================================================================== *
   * SECTION 1 — THE STEADY DOCK (fixed build menu)
   * ==================================================================== */
  /* One rule each for width and height: the dock keeps the box its widest
   * and tallest tab already demands, so no tab can ever change its shape.
   * The engine's own max-width (92vw) still stands beneath it for small
   * windows. Everything the engine renders inside — tools row, tabs row,
   * cards row — centres itself exactly as it already does on the industry
   * tab; nothing covers anything new. The three rows are pinned to their
   * engine-given heights; the card scroller keeps its sideways scroll and
   * clips anything taller inside the row, so the bar's height is constant
   * whatever the era, the unlocks or the tab throw at it. */
  const DOCK_CSS = [
    '@media (min-width: 700px) {',
    '  [role="toolbar"][aria-label="Build menu"] {',
    '    width: ' + DOCK_W + 'px;',
    '    height: ' + DOCK_H + 'px;',
    '    max-height: ' + DOCK_H + 'px;',
    '  }',
    '  [role="toolbar"][aria-label="Build menu"] > div:nth-child(1) {',
    '    height: ' + ROW_H.tools + 'px; max-height: ' + ROW_H.tools + 'px;',
    '  }',
    '  [role="toolbar"][aria-label="Build menu"] > div:nth-child(2) {',
    '    height: ' + ROW_H.tabs + 'px; max-height: ' + ROW_H.tabs + 'px;',
    '  }',
    '  [role="toolbar"][aria-label="Build menu"] > div:nth-child(3) {',
    '    height: ' + ROW_H.cards + 'px; max-height: ' + ROW_H.cards + 'px;',
    '    overflow-y: hidden;',
    '  }',
    '}',
    /* while the guide points at the dock, ring it in steel blue */
    'body.tcg-hl-bar [role="toolbar"][aria-label="Build menu"] {',
    '  outline: 2px solid rgba(147,178,212,.95); outline-offset: 4px;',
    '  animation: tcgGlow 1.6s ease-in-out infinite; }',
    'body.tcg-hl-tabs [role="toolbar"][aria-label="Build menu"] > div:nth-child(2) {',
    '  outline: 2px solid rgba(147,178,212,.95); outline-offset: 3px; border-radius: 6px;',
    '  animation: tcgGlow 1.6s ease-in-out infinite; }',
    'body.tcg-hl-tools [role="toolbar"][aria-label="Build menu"] > div:nth-child(1) {',
    '  outline: 2px solid rgba(147,178,212,.95); outline-offset: 3px; border-radius: 8px;',
    '  animation: tcgGlow 1.6s ease-in-out infinite; }',
    'body.tcg-hl-stores [aria-label="Kingdom resources"] {',
    '  outline: 2px solid rgba(147,178,212,.95); outline-offset: 4px;',
    '  animation: tcgGlow 1.6s ease-in-out infinite; }',
    'body.tcg-hl-rail #tcn-panel, body.tcg-hl-rail .tct-btn {',
    '  outline: 2px solid rgba(147,178,212,.95); outline-offset: 3px; border-radius: 8px;',
    '  animation: tcgGlow 1.6s ease-in-out infinite; }',
    /* [v1.2.0] the last step hands the player to the chronicle card */
    'body.tcg-hl-quest #tct-hud {',
    '  outline: 2px solid rgba(147,178,212,.95); outline-offset: 4px; border-radius: 8px;',
    '  animation: tcgGlow 1.6s ease-in-out infinite; }',
    '@keyframes tcgGlow {',
    '  0%, 100% { box-shadow: 0 0 12px rgba(62,134,207,.30); }',
    '  50% { box-shadow: 0 0 26px rgba(62,134,207,.60); } }',
  ].join('\n');

  /* ==================================================================== *
   * SECTION 2 — THE GUIDE CARD (the engine's own skin, v3.2 one voice)
   * ==================================================================== */
  const CARD_CSS = [
    '#tc-guide * { box-sizing: border-box; }',
    '#tcg-card { position: fixed; right: 8px; top: 96px; width: 271px; z-index: 41;',
    '  border-radius: 9px; border: 1px solid #92b2d442;',
    '  background-color: #151f2f9e;',
    '  background-image: linear-gradient(180deg, #ffffff0e 0%, #fff0 34%);',
    '  backdrop-filter: blur(12px);',
    '  box-shadow: inset 0 1px 0 #ffffff1a, inset 0 0 0 1px #92b2d412,',
    '    0 10px 28px rgba(3,8,18,0.38);',
    '  color: #dde8f4; overflow: hidden; user-select: none;',
    '  font-family: Alegreya, "TC Naskh", Georgia, "Times New Roman", serif;',
    '  animation: tcgIn .22s cubic-bezier(.22,.61,.36,1) both; }',
    '@keyframes tcgIn { from { opacity: 0; transform: translateY(10px); }',
    '  to { opacity: 1; transform: none; } }',
    '#tcg-card .tcg-hd { display: flex; align-items: center; gap: 7px;',
    '  padding: 6px 9px; border-bottom: 1px solid #92b2d429; }',
    '#tcg-card .tcg-hd .tt { font-family: Cinzel, Alegreya, Georgia, serif;',
    '  font-size: 9.5px; font-weight: 700; letter-spacing: .18em; color: #f3f7fd;',
    '  flex: 1 1 auto; }',
    '#tcg-card .tcg-hd .n { font-size: 9px; color: #9fb1c6;',
    '  font-variant-numeric: tabular-nums lining-nums; letter-spacing: .08em; }',
    /* [TC v1.1] the fold — the card takes a quarter of its room when the
     * player is done reading but not done needing it; one click back */
    '#tcg-card .tcg-hd .fd { background: none; border: none; color: #7e93ac;',
    '  font-size: 10px; line-height: 1; cursor: pointer; padding: 0 1px;',
    '  font-family: inherit; }',
    '#tcg-card .tcg-hd .fd:hover { color: #dde8f4; }',
    '#tcg-card.folded .tcg-bd, #tcg-card.folded .tcg-ft { display: none; }',
    '#tcg-card.folded .tcg-hd { border-bottom: none; cursor: pointer; }',
    '#tcg-card .tcg-hd .x { background: none; border: none; color: #7e93ac;',
    '  font-size: 11px; line-height: 1; cursor: pointer; padding: 0 1px;',
    '  font-family: inherit; }',
    '#tcg-card .tcg-hd .x:hover { color: #dde8f4; }',
    '#tcg-card .tcg-bd { padding: 8px 10px 9px; }',
    '#tcg-card .tcg-tt { font-family: Cinzel, Alegreya, Georgia, serif;',
    '  font-size: 11px; font-weight: 700; letter-spacing: .14em; color: #f3f7fd;',
    '  margin-bottom: 5px; }',
    '#tcg-card .tcg-ln { font-size: 11.5px; line-height: 1.45; color: #c7d5e8;',
    '  margin: 0 0 5px; text-align: left; }',
    '#tcg-card .tcg-ln:last-child { margin-bottom: 0; }',
    '#tcg-card .tcg-ln b { color: #f3f7fd; font-weight: 700; }',
    '#tcg-card .tcg-ft { display: flex; align-items: center; gap: 6px;',
    '  padding: 7px 9px 8px; border-top: 1px solid #92b2d429; }',
    '#tcg-card .tcg-btn { font-family: inherit; font-size: 9.5px; font-weight: 700;',
    '  letter-spacing: .1em; color: #cfe0f2; cursor: pointer; padding: 3px 9px;',
    '  border: 1px solid #92b2d442; border-radius: 7px; background: transparent;',
    '  transition: background .15s ease, color .15s ease; }',
    '#tcg-card .tcg-btn:hover { background: #26456e94; color: #f3f7fd; }',
    '#tcg-card .tcg-btn.pri { background: #34669e94; color: #f3f7fd;',
    '  box-shadow: inset 0 1px 0 #d6ecff47; border-color: #92b2d46b; }',
    '#tcg-card .tcg-btn.pri:hover { background: #3e74b0b8; }',
    '#tcg-card .tcg-btn:disabled { opacity: .35; cursor: default; }',
    '#tcg-card .tcg-btn:disabled:hover { background: transparent; color: #cfe0f2; }',
    '#tcg-card .tcg-dots { flex: 1 1 auto; display: flex; align-items: center;',
    '  justify-content: center; gap: 4px; }',
    '#tcg-card .tcg-dots i { width: 5px; height: 5px; border-radius: 999px;',
    '  background: #3e86cf55; }',
    '#tcg-card .tcg-dots i.on { background: #7fb2e8; }',
    '@media (max-width: 960px) { #tcg-card { width: min(271px, calc(100vw - 16px)); top: 90px; } }',
    /* the "?" the guide leaves behind in The Realm's Pulse header */
    '#tcn-panel .tcg-ask { background: none; border: none; color: #7e93ac;',
    '  font-size: 10px; font-weight: 700; line-height: 1; cursor: pointer;',
    '  padding: 0 3px; font-family: inherit; }',
    '#tcn-panel .tcg-ask:hover { color: #dde8f4; }',
  ].join('\n');

  function injectCss() {
    safe(() => {
      if (document.getElementById('tc-guide-css')) return;
      const st = document.createElement('style');
      st.id = 'tc-guide-css';
      st.textContent = DOCK_CSS + '\n' + CARD_CSS;
      document.head.appendChild(st);
    });
  }

  function uiRoot() {
    let r = document.getElementById('tc-guide');
    if (!r) {
      r = document.createElement('div');
      r.id = 'tc-guide';
      document.body.appendChild(r);
    }
    return r;
  }

  /* ==================================================================== *
   * SECTION 3 — BOOT, PATCHING, SAVES
   * ==================================================================== */
  function ensurePatched() {
    const e = window.__engine;
    if (!e) return;
    S.engine = e;
    /* the world hooks go on the MOMENT the engine exists — the lobby's own
     * load screen calls loadSave before any sim runs, and the title's NEW
     * KINGDOM calls loadWorld; both must be seen, or a cold boot could not
     * tell a loaded realm (guide stays as it was saved) from a fresh one
     * (guide shows anew). Re-hooked per engine instance, so an engine
     * rebuilt behind us is caught too. */
    hookEngineWorld(e);
    const lobbyUp = S.lobbyUp === true || (S.lobbyUp == null && !e.matchBegun);
    const gp = safe(() => e.gameplay);
    if (!gp || !gp.sim || lobbyUp) {
      if (S.ready) teardown();
      return;
    }
    const sm = gp.sim;
    if (S.sim === sm && S.ready) return;

    /* a fresh sim — a new world, or the engine's post-load remount */
    S.sim = sm;
    S.ready = true;
    S.askTries = 0;                              // the pulse header may be new

    if (S.pendingRestore && S.restoredFor !== sm) {
      S.restoredFor = sm;
      restoreState(S.pendingRestore.payload);
      /* [v1.2] consumed — never carried into a third world (a fresh
       * kingdom after a load once inherited the loaded guide's step) */
      S.pendingRestore = null;
    } else if (S.restoredFor !== sm) {
      S.restoredFor = sm;
      S.pendingRestore = null;                  // an older stash is spent
      P.done = false;
      P.step = 0;
      log('a fresh kingdom waits for its first steps');
    }

    hookSaves();
    ensureUI();
    /* [v1.4.0] THE STEWARD'S TALE — the story layer (tc_story.js, loaded
     * right after this one) now owns the fresh realm's onboarding: the
     * guide's card no longer opens by itself on a new kingdom. It stays
     * reachable forever through its "?" in The Realm's Pulse header and
     * window.__tcGuide.open(), exactly as before. */
  }

  function teardown() {
    S.ready = false;
    S.sim = null;
    S.cardTop = null;
    S.open = false;
    safe(() => document.body.classList.remove('tcg-open'));                             // [v1.2] a card left open at the title once ate the next match's first "?" click
    safe(() => {
      const card = document.getElementById('tcg-card');
      if (card) card.style.display = 'none';
      setHl(null);
    });
  }

  /* ---- save round-trip (chained after the other layers' hooks) ------- */
  function serializeState() {
    return { v: 1, done: !!P.done, step: clampStep(P.step), folded: !!P.folded };
  }

  function restoreState(payload) {
    if (!payload || typeof payload !== 'object') return;
    safe(() => {
      P.done = !!payload.done;
      P.step = clampStep(typeof payload.step === 'number' ? payload.step : 0);
      P.folded = !!payload.folded;
    });
  }

  function clampStep(n) { return Math.max(0, Math.min(STEPS.length - 1, Math.round(n || 0))); }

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
    hookEngineWorld();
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
          if (r && typeof r === 'object' && r.sim && S.sim) {
            r.tcGuide = serializeState();
          }
        } catch (err) { /* a save must never fail because of us */ }
        return r;
      };
    } catch (err) { warn('save hook failed', err); }
  }

  function hookEngineWorld(e) {
    const eng = e || window.__engine;
    if (!eng || S.loadHookedFor === eng) return;
    safe(() => {
      if (typeof eng.loadSave !== 'function') return;
      S.loadHookedFor = eng;
      /* NOTE the order: the engine's own loadSave CALLS loadWorld inside
       * itself (probed: both fire in the same tick) — so the restore is
       * pinned only AFTER the original loadSave returns, where the
       * loadWorld hook below can no longer retire it. The loaded world's
       * sim appears seconds later; the pin always beats it. */
      const origLoad = eng.loadSave.bind(eng);
      eng.loadSave = function (save) {
        const out = origLoad(save);
        try {
          if (save && save.tcGuide) {
            S.pendingRestore = { payload: save.tcGuide };
          } else if (save && save.sim) {
            /* an older save carries no guide state: treat as seen,
             * so veterans are never ambushed by a tutorial */
            S.pendingRestore = { payload: { v: 1, done: true, step: 0 } };
          }
        } catch (err) { /* never block a load */ }
        return out;
      };
      /* loadWorld is how every FRESH realm is born (TAKE THE CROWN on a new
       * setup, NEW KINGDOM from the title, a reroll behind the setup
       * screen) — whatever restore an old world left pending is retired
       * with it, and the new kingdom gets its first steps back. The call
       * loadSave makes into it lands BEFORE the pin above, so a load is
       * never mistaken for a new realm. */
      if (typeof eng.loadWorld === 'function') {
        const origWorld = eng.loadWorld.bind(eng);
        eng.loadWorld = function (setup) {
          S.pendingRestore = null;
          return origWorld(setup);
        };
      }
    });
  }

  /* ==================================================================== *
   * SECTION 4 — THE CARD, ITS STEPS, ITS HIGHLIGHTS
   * ==================================================================== */
  function ensureUI() {
    if (S.uiBuilt) return;
    injectCss();
    const root = uiRoot();

    const card = document.createElement('div');
    card.id = 'tcg-card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'The first steps');

    /* header — title, step count, fold, close */
    const hd = document.createElement('div');
    hd.className = 'tcg-hd';
    hd.innerHTML = '<span class="tt">THE FIRST STEPS</span><span class="n"></span>';
    const fd = document.createElement('button');
    fd.type = 'button';
    fd.className = 'fd';
    fd.id = 'tcg-fold';
    fd.setAttribute('aria-label', 'Fold the first steps away');
    fd.title = 'Fold the card to its title line (click the title to unfold)';
    fd.textContent = '\u25be';
    fd.addEventListener('click', (e) => { e.stopPropagation(); setFolded(!P.folded); });
    hd.appendChild(fd);
    const x = document.createElement('button');
    x.type = 'button';
    x.className = 'x';
    x.setAttribute('aria-label', 'Close the first steps');
    x.title = 'Close the guide (the "?" in The Realm\u2019s Pulse brings it back)';
    x.textContent = '\u2715';
    x.addEventListener('click', (e) => { e.stopPropagation(); closeGuide(true); });
    hd.appendChild(x);
    card.appendChild(hd);

    const bd = document.createElement('div');
    bd.className = 'tcg-bd';
    bd.innerHTML = '<div class="tcg-tt"></div><div class="tcg-lines"></div>';
    card.appendChild(bd);

    /* footer — back, dots, next */
    const ft = document.createElement('div');
    ft.className = 'tcg-ft';
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'tcg-btn';
    back.id = 'tcg-back';
    back.textContent = '\u2039 BACK';
    back.addEventListener('click', (e) => { e.stopPropagation(); goTo(P.step - 1); });
    ft.appendChild(back);
    const dots = document.createElement('div');
    dots.className = 'tcg-dots';
    dots.id = 'tcg-dots';
    ft.appendChild(dots);
    const next = document.createElement('button');
    next.type = 'button';
    next.className = 'tcg-btn pri';
    next.id = 'tcg-next';
    next.addEventListener('click', (e) => {
      e.stopPropagation();
      if (P.step >= STEPS.length - 1) closeGuide(true);
      else goTo(P.step + 1);
    });
    ft.appendChild(next);
    card.appendChild(ft);

    card.style.display = 'none';
    root.appendChild(card);

    /* clicking the folded title line unfolds the card */
    hd.addEventListener('click', () => { if (P.folded) setFolded(false); });

    document.addEventListener('keydown', onHotkey, true);

    S.uiBuilt = true;
  }

  function onHotkey(ev) {
    try {
      if (!S.ready || !S.open) return;
      if (ev.defaultPrevented) return;
      const tag = (ev.target && ev.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (ev.target && ev.target.isContentEditable)) return;
      if (ev.key === 'ArrowRight') { goTo(P.step + 1); ev.preventDefault(); }
      else if (ev.key === 'ArrowLeft') { goTo(P.step - 1); ev.preventDefault(); }
      else if (ev.key === 'Escape') { closeGuide(true); }
    } catch (err) { /* a hotkey must never break the game */ }
  }

  function openGuide(step) {
    if (!S.ready) return;
    S.open = true;
    /* [v7.3] the right rail stands down while the guide teaches in its
     * corner (tc_rail carries the body-class rule) */
    safe(() => document.body.classList.add('tcg-open'));
    P.step = clampStep(step != null ? step : P.step);
    const card = document.getElementById('tcg-card');
    if (card) { card.style.display = ''; positionCard(); }
    setFolded(P.folded);                       // the fold rides the save
    render();
  }

  function closeGuide(markDone) {
    S.open = false;
    if (markDone) P.done = true;
    safe(() => document.body.classList.remove('tcg-open'));
    safe(() => {
      const card = document.getElementById('tcg-card');
      if (card) card.style.display = 'none';
    });
    setHl(null);
  }

  /* [TC v1.1] THE FOLD — the card keeps its place on the rail but takes
   * only its title line; one click (or a click on the title) brings the
   * whole card back. The fold rides the save, like the step itself. */
  function setFolded(on) {
    P.folded = !!on;
    safe(() => {
      const card = document.getElementById('tcg-card');
      if (card) card.classList.toggle('folded', P.folded);
      const fd = document.getElementById('tcg-fold');
      if (fd) {
        fd.textContent = P.folded ? '\u25b8' : '\u25be';
        fd.setAttribute('aria-label', P.folded ? 'Unfold the first steps' : 'Fold the first steps away');
      }
    });
  }

  function goTo(step) {
    const n = clampStep(step);
    if (n === P.step && S.open) return;
    P.step = n;
    render();
  }

  /* the card sits under the store cards, in the corner nothing claims.
   * Re-measured on every tick while the card stands: the HUD renders
   * progressively in a fresh match (the store cluster drifts down as it
   * lays out), and the cluster grows when new resources unlock — the card
   * follows, never cached on a half-laid-out snapshot. */
  function positionCard() {
    safe(() => {
      let top = 96;
      const stores = document.querySelector('[aria-label="Kingdom resources"]');
      if (stores) {
        const r = stores.getBoundingClientRect();
        if (r.height > 30 && r.bottom > 8) top = Math.round(r.bottom) + 10;
      }
      top = Math.max(8, Math.min(top, Math.round(innerHeight * 0.6)));
      if (top !== S.cardTop) {
        S.cardTop = top;
        const card = document.getElementById('tcg-card');
        if (card) card.style.top = top + 'px';
      }
    });
  }

  function render() {
    const card = document.getElementById('tcg-card');
    if (!card) return;
    const st = STEPS[P.step];
    const n = card.querySelector('.tcg-hd .n');
    if (n) n.textContent = (P.step + 1) + ' / ' + STEPS.length;
    const tt = card.querySelector('.tcg-tt');
    if (tt) tt.textContent = st.title;
    const lines = card.querySelector('.tcg-lines');
    if (lines) {
      lines.innerHTML = '';
      for (const text of st.body) {
        const p = document.createElement('p');
        p.className = 'tcg-ln';
        /* *stars* mark bold words; every other part is a plain text
         * node, so nothing unsanitised is ever parsed as markup */
        const parts = String(text).split('*');
        for (let i = 0; i < parts.length; i++) {
          if (!parts[i]) continue;
          if (i % 2 === 1) {
            const b = document.createElement('b');
            b.textContent = parts[i];
            p.appendChild(b);
          } else {
            p.appendChild(document.createTextNode(parts[i]));
          }
        }
        lines.appendChild(p);
      }
    }
    const back = document.getElementById('tcg-back');
    if (back) back.disabled = P.step === 0;
    const next = document.getElementById('tcg-next');
    if (next) next.textContent = P.step >= STEPS.length - 1 ? 'BEGIN \u203a' : 'NEXT \u203a';
    const dots = document.getElementById('tcg-dots');
    if (dots) {
      dots.innerHTML = '';
      for (let i = 0; i < STEPS.length; i++) {
        const d = document.createElement('i');
        if (i === P.step) d.className = 'on';
        dots.appendChild(d);
      }
    }
    setHl(S.open ? st.hl : null);
  }

  /* ring the thing this step speaks of — body classes, nothing else */
  function setHl(which) {
    safe(() => {
      for (const k of ['bar', 'tabs', 'tools', 'stores', 'rail', 'quest']) {
        document.body.classList.toggle('tcg-hl-' + k, which === k);
      }
    });
  }

  /* ==================================================================== *
   * SECTION 5 — THE "?" IN THE REALM'S PULSE (the guide's way back)
   * ==================================================================== */
  /* A small steel "?" rides The Realm's Pulse header, beside the fold
   * chevron, for as long as that panel stands — one quiet way back to
   * the steps, forever. It is added by hand to the needs layer's own
   * header (its ids are this delivery's stable contract); if that
   * panel is ever absent, the guide is still reachable through the
   * Esc menu's How to play and window.__tcGuide.open(). */
  function ensureAskButton() {
    if (S.askTries > 40) return;                    // ~40 s of patience
    S.askTries++;
    safe(() => {
      const hd = document.querySelector('#tcn-panel .tcn-hd');
      if (!hd || hd.querySelector('.tcg-ask')) return;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tcg-ask';
      b.setAttribute('aria-label', 'Open the first steps guide');
      b.title = 'The first steps — where to choose what to build';
      b.textContent = '?';
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        if (S.open) closeGuide(false);
        else openGuide(0);
      });
      /* before the fold chevron, at the header's right hand */
      const fold = hd.querySelector('.fold');
      if (fold) hd.insertBefore(b, fold);
      else hd.appendChild(b);
    });
  }

  /* ==================================================================== *
   * SECTION 6 — LOBBY COURTESY + TICK
   * ==================================================================== */
  /* While any lobby screen is up (title, naming, world setup, load,
   * how-to) the guide hides itself and its rings — the lobby stays
   * pure. Fails safe if a stale cache serves a chunk without the
   * event: matchBegun stands in for it. */
  window.addEventListener('tc-lobby', function (ev) {
    S.lobbyUp = !!(ev && ev.detail && ev.detail.visible);
    if (S.lobbyUp) {
      safe(() => {
        const card = document.getElementById('tcg-card');
        if (card) card.style.display = 'none';
        setHl(null);
      });
    } else if (S.ready && S.open) {
      safe(() => {
        const card = document.getElementById('tcg-card');
        if (card) card.style.display = '';
      });
    }
  });

  function tick() {
    if (!S.ready) return;
    ensureAskButton();
    /* the card keeps clear of the store cards on any window size */
    if (S.open) positionCard();
  }

  /* ==================================================================== *
   * SECTION 7 — DEBUG / TEST API + BOOT
   * ==================================================================== */
  window.__tcGuide = {
    get version() { return VERSION; },
    get booted() { return S.ready; },
    get state() { return { done: P.done, step: P.step, open: S.open }; },
    get steps() { return STEPS.length; },
    open(step) { openGuide(step != null ? step : 0); return 'guide open at ' + P.step; },
    close(done) { closeGuide(!!done); return 'guide closed' + (done ? ' (done)' : ''); },
    step(n) { goTo(clampStep(n)); return 'step ' + (P.step + 1) + ' / ' + STEPS.length; },
    next() { goTo(P.step + 1); return 'step ' + (P.step + 1) + ' / ' + STEPS.length; },
    back() { goTo(P.step - 1); return 'step ' + (P.step + 1) + ' / ' + STEPS.length; },
    highlight(which) { setHl(which); return 'ring ' + which; },
    dockWidth() {
      const bar = document.querySelector('[role="toolbar"][aria-label="Build menu"]');
      if (!bar) return null;
      const r = bar.getBoundingClientRect();
      return { x: Math.round(r.left), y: Math.round(r.top),
               w: Math.round(r.width), h: Math.round(r.height) };
    },
    reset() { P.done = false; P.step = 0; return 'guide reset — will show on next open'; },
  };

  /* ---- boot ---------------------------------------------------------- */
  hookEngineWorld();
  injectCss();

  const boot = () => { try { ensurePatched(); } catch (err) { warn('boot', err && err.message); } };
  boot();
  setInterval(() => { safe(boot); safe(tick); }, POLL_MS);
  window.addEventListener('load', boot);

  log('The First Steps v' + VERSION + ' loaded \u2014 waiting for a kingdom to teach');
})();
