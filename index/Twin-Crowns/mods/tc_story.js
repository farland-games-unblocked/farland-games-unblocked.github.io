/* =========================================================================
 * TWIN CROWNS — THE STEWARD'S TALE  (tc_story.js)  v3.3.0
 * =========================================================================
 *
 * ONE popup. ONE button. A hand-drawn steward of the realm.
 *
 * THE FACE — Aldous, drawn by the chronicle's own pen: an illustrated
 *   storybook portrait, generated as real character art (not coder
 *   SVG, not 3D), art-directed by a vision-model judge until it
 *   shipped: warm flat-shaded rendering that sits beside the game's
 *   flat lowpoly world, a big-head villager silhouette, terracotta
 *   tunic over a dark vest, brown belt with brass buckle, feathered
 *   medieval cap, kind expressive face, open welcoming arms with
 *   real hands. He stands mid-screen on a TRANSPARENT stage — no
 *   background, no box, just him over the living realm — gently
 *   bobbing as he speaks. A small speech bubble carries his words.
 *
 * THE WORDS — fourteen SHORT greetings, and the GOAL OF THE GAME
 *   comes FIRST: beat one says plainly what you are here to do —
 *   grow this realm, and either fell the rival's keep or, if you
 *   seek peace, never sail against them and compare the two realms
 *   as they grow. Then the land in one breath; the stores; the
 *   chronicle; woodcutter, road, house, farm, well, the hearts
 *   view, sawmill — each with a live goal chip that reads the
 *   realm's own truth and lights DONE; the rival and the fleets;
 *   the endings; and the steward's last breath.
 *
 * THE PATIENCE RULES — [v3.3.0] the courtesy is now unconditional:
 *   • a small SKIP rides the bubble's corner from the FIRST beat of the
 *     FIRST realm — a portal that wipes storage between sessions used
 *     to re-cage every visitor in an unskippable first telling, and an
 *     unskippable minute is a first impression lost. Skipping marks the
 *     tale done for THIS realm only; nothing else changes.
 *   • veteran saves are never ambushed; mid-tale saves resume;
 *   • the small book on The Realm's Pulse rail replays the tale,
 *     for every realm, forever.
 *
 * All state round-trips through every save. Everything wraps in
 * safe(): any failure leaves the game exactly as the engine made it.
 * Reachable for testing through window.__tcStory.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcStory) return;                  // double-load guard

  const VERSION = '3.5.0';
  const POLL_MS = 400;
  const LS_KEY = 'twincrowns.story';             // cross-realm courtesy

  /* ------------------------------------------------------------------ *
   * The thirteen greetings — SHORT. *stars* bold; {ruler}/{food}/
   * {supply} drawn live from the realm.
   * ------------------------------------------------------------------ */
  const BEATS = [
    { title: 'The Point of the Crown', hl: null, goal: null, body: [
      'Welcome, *{ruler}* — I am *Aldous*, your steward.',
      'This land is yours to *grow*: homes, fields and works,',
      'from a lone keep to a *kingdom*.',
    ] },

    { title: 'The Neighbour', hl: null, goal: null, body: [
      'Across the sea, *Gildenhall* grows too — reach the *Kingdom era* first',
      'and the crown is yours. Steel can settle it later, if it must;',
      'for now, *build*.',
    ] },

    { title: 'The Land', hl: null, goal: null, body: [
      '*Dark grass* feeds farms, *trees* give timber, *grey rock* gives stone.',
      '*Drag* to look, *scroll* to zoom, *Q/E* to turn.',
    ] },

    { title: 'The Ambition', hl: 'quest', goal: null, body: [
      'Top left: the *Charter* — your chapter and its goal,',
      'one at a time. Finish it and the next one follows,',
      'with its reward. *Rest on it* for the whole story.',
    ] },

    { title: 'Roads', hl: 'tools', goal: 'Lay your first road', goalCheck: 'road', body: [
      '*ROAD* tile — hold and drag from the keep. Roads claim ground and speed folk.',
    ] },

    { title: 'Wood', hl: 'tabs', goal: 'Raise a Woodcutter', goalCheck: 'woodcutter', body: [
      '*INDUSTRY → WOODCUTTER* beside the trees — raise it *first*:',
      'every road and every work is built from its timber.',
    ] },

    { title: 'Homes', hl: 'tabs', goal: 'House your subjects', goalCheck: 'house', body: [
      '*HOUSING → HOUSE* beside a road — five souls each.',
    ] },

    { title: 'Bread', hl: 'tabs', goal: 'Till a Farm', goalCheck: 'farm', body: [
      '*FOOD → FARM* on the darkest grass — the Charter wants its first harvest.',
      'One farm feeds about *ten* — raise a second as folk arrive.',
    ] },

    { title: 'Stone', hl: 'tabs', goal: 'Cut a Quarry', goalCheck: 'quarry', body: [
      '*INDUSTRY → QUARRY* on *grey rock* — stone lies farther out,',
      'so *run a road* to it first. Wells and finer works need stone.',
    ] },

    { title: 'Water', hl: 'tabs', goal: 'Dig a Well', goalCheck: 'well', body: [
      '*TOWN → WELL* — fresh water lifts every spirit.',
    ] },

    { title: 'The Hearts', hl: null, goal: 'See the hearts of the realm', goalCheck: 'hearts', body: [
      'Click the *heart* at the top (or press *H*) — every hearth glows',
      'its mood on the land: *bright green* thrives, *red* suffers.',
    ] },

    { title: 'Craft', hl: 'tabs', goal: 'Raise a Sawmill', goalCheck: 'sawmill', body: [
      'The *Village* era opens the *SAWMILL* — planks for finer homes.',
      'Eras grow from *works and souls*.',
    ] },

    { title: 'The Rival', hl: 'map', goal: null, body: [
      'Mind the sea all the same: Gildenhall’s fleets may come about *day 26* —',
      'walls, a gate and a barracks keep the keep.',
    ] },

    { title: 'The Ending', hl: 'quest', goal: null, body: [
      'Three endings: *fell their keep*, *outgrow them to the Kingdom era*,',
      'or turn on *Peace* and build for beauty alone.',
    ] },

    { title: 'Farewell', hl: null, goal: null, body: [
      'Feed them, road them, roof them — *the realm is yours*.',
      '*B* opens the *Book of Works* — every work and what it is for.',
      'Press *F1* whenever you want me again.',
    ] },
  ];

  /* the small goal-chip icons (lucide's own, drawn inline) */
  const GOAL_ICONS = {
    'Raise a Woodcutter': '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m14 12-8.5 8.5a2.12 2.12 0 1 1-3-3L11 9"/><path d="M15 13 9 7l4-4 6 6h3a8 8 0 0 1-7 7z"/></svg>',
    'Lay your first road': '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/></svg>',
    'House your subjects': '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
    'Till a Farm': '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 22 16 8"/><path d="M3.47 12.53 5 11l1.53 1.53a3.5 3.5 0 0 1 0 4.94L5 19l-1.53-1.53a3.5 3.5 0 0 1 0-4.94Z"/></svg>',
    'Dig a Well': '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 16.3c2.2 0 4-1.83 4-4.05 0-1.16-.57-2.26-1.71-3.19S7.29 6.75 7 5.3c-.29 1.45-1.14 2.84-2.29 3.76S3 11.1 3 12.25c0 2.22 1.8 4.05 4 4.05z"/><path d="M12.56 6.6A10.97 10.97 0 0 0 14 3.02c.5 2.5 2 4.9 4 6.5s3 3.5 3 5.5a6.98 6.98 0 0 1-11.91 4.97"/></svg>',
    'Cut a Quarry': '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.531 12.469 6.619 20.38a1 1 0 1 1-3-3l7.912-7.912"/><path d="M15.686 4.314A12.5 12.5 0 0 0 5.461 2.958 1 1 0 0 0 5.58 4.71a22 22 0 0 1 6.318 3.393"/><path d="M17.7 3.7a1 1 0 0 0-1.4 0l-4.6 4.6a1 1 0 0 0 0 1.4l2.6 2.6a1 1 0 0 0 1.4 0l4.6-4.6a1 1 0 0 0 0-1.4z"/><path d="M19.686 8.314a12.501 12.501 0 0 1 1.356 10.225 1 1 0 0 1-1.751-.119 22 22 0 0 0-3.393-6.319"/></svg>',
    'Raise a Sawmill': '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 12-8.373 8.373a1 1 0 1 1-3-3L12 9"/><path d="m18 15 4-4"/><path d="m21.5 11.5-1.914-1.914A2 2 0 0 1 19 8.172V7l-2.26-2.26a6 6 0 0 0-4.202-1.756L9 2.96l.92.82A6.18 6.18 0 0 1 12 8.4V10l2 2h1.172a2 2 0 0 1 1.414.586L18.5 14.5"/></svg>',
    'See the hearts of the realm': '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.04 3 5.5l7 7Z"/><path d="M3.22 12H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27"/></svg>',
  };

  /* ------------------------------------------------------------------ *
   * State
   * ------------------------------------------------------------------ */
  const S = {
    engine: null, sim: null,
    ready: false, saveHooked: false, loadHookedFor: null,
    restoredFor: null, pendingRestore: null,
    uiBuilt: false, open: false, figBuilt: false,
    lobbyUp: null,                                // tc-lobby signal
    askTries: 0,                                 // book-icon injection attempts
    courtesyCounted: false,
  };

  /* persisted with every save */
  const P = { done: false, step: 0 };

  /* cross-realm courtesy: how many realms this browser has met the steward */
  function realmsMet() {
    let n = 0;
    try { n = parseInt(localStorage.getItem(LS_KEY) || '0', 10) || 0; } catch (err) { n = 0; }
    return n;
  }
  function countRealm() {
    try { localStorage.setItem(LS_KEY, String(realmsMet() + 1)); } catch (err) {}
  }

  /* ------------------------------------------------------------------ *
   * Small helpers
   * ------------------------------------------------------------------ */
  function safe(fn) { try { return fn(); } catch (err) { return undefined; } }
  function log() { try { console.info('[tc-story]', ...arguments); } catch (err) {} }
  function warn(tag, err) { try { console.warn('[tc-story]', tag, err); } catch (e) {} }
  function sim() { return S.sim; }
  const clampStep = (n) => Math.max(0, Math.min(BEATS.length - 1, Math.round(n || 0)));

  function rulerName() {
    const k = safe(() => sim().kingdoms[0]);
    return safe(() => {
      const t = (k && (k.rulerTitle || '')) || '';
      const n = (k && (k.rulerName || '')) || '';
      if (!n) return 'Your Majesty';
      return (t ? t + ' ' : '') + n;
    }) || 'Your Majesty';
  }

  /* live realm numbers for the {tokens} */
  function realmNumbers() {
    const k = safe(() => sim().kingdoms[0]);
    return safe(() => {
      const res = (k && k.resources) || {};
      const souls = k ? k.citizens.length : 5;
      const food = Math.round(res.food || 0);
      const supply = souls > 0 ? Math.round(food / souls) : 0;
      return { food: food, souls: souls, supply: supply };
    }) || { food: 0, souls: 5, supply: 0 };
  }

  /* the live goal chip — reads the realm's own truth */
  function goalState(beat) {
    if (!beat || !beat.goalCheck) return null;
    const s = sim();
    return safe(() => {
      if (beat.goalCheck === 'road') {
        const roads = s && s.kingdoms && s.kingdoms[0] && s.kingdoms[0].roadCells
          ? s.kingdoms[0].roadCells.size : 0;
        return { done: roads > 0 };
      }
      if (beat.goalCheck === 'hearts') {
        const needs = window.__tcNeeds;
        const st = safe(() => needs && needs.state);
        return { done: !!(st && st.heartsOn) };
      }
      const types = { woodcutter: 'woodcutter', house: 'house', farm: 'farm',
        well: 'well', sawmill: 'sawmill', quarry: 'quarry' };
      const t = types[beat.goalCheck];
      if (!t || !s || typeof s.countBuilt !== 'function') return null;
      return { done: s.countBuilt(0, t) > 0 };
    }) || null;
  }

  /* ==================================================================== *
   * SECTION 1 — CSS (character mid-screen, bubble under him, one OK)
   * ==================================================================== */
  const CSS = [
    '#tc-story * { box-sizing: border-box; }',
    '#tc-story { font-family: Alegreya, "TC Naskh", Georgia, "Times New Roman", serif; }',

    /* ---- the popup, dead centre of the screen ---- */
    '#tcs-pop { position: fixed; left: 50%; top: 46%; transform: translate(-50%, -50%);',
    '  z-index: 41; width: 340px; user-select: none; pointer-events: none;',
    '  display: flex; flex-direction: column; align-items: center;',
    '  animation: tcsIn .25s ease-out both; }',
    '@keyframes tcsIn { from { opacity: 0; } to { opacity: 1; } }',

    /* ---- the stage: the illustrated steward sprite, transparent background ---- */
    '#tcs-pop .tcs-stage { position: relative; width: 240px; height: 250px;',
    '  pointer-events: none; display: flex; align-items: flex-end;',
    '  justify-content: center; }',
    '#tcs-pop .tcs-stage img { width: 100%; height: 100%; object-fit: contain;',
    '  object-position: bottom center; pointer-events: none;',
    '  filter: drop-shadow(0 10px 14px rgba(8,14,24,.30));',
    '  animation: tcsBob 3.4s ease-in-out infinite; }',
    '@keyframes tcsBob { 0%, 100% { transform: translateY(0); }',
    '  50% { transform: translateY(-9px); } }',

    /* ---- the small bubble directly underneath ---- */
    '#tcs-pop .tcs-bubble { position: relative; margin-top: -6px; pointer-events: auto;',
    '  background: #f6ead2; border: 2px solid #a97c3f; border-radius: 14px;',
    '  padding: 10px 12px 10px; color: #3a2a16; width: 100%;',
    '  box-shadow: 0 8px 22px rgba(3,8,18,0.38), inset 0 1px 0 #fffdf566; }',
    '#tcs-pop .tcs-bubble::before { content: ""; position: absolute; top: -9px;',
    '  left: calc(50% - 9px); width: 16px; height: 16px; background: #f6ead2;',
    '  border-left: 2px solid #a97c3f; border-top: 2px solid #a97c3f;',
    '  transform: rotate(45deg); border-top-left-radius: 4px; }',

    /* skip — the bubble's top right corner (never on the first realm) */
    '#tcs-pop .tcs-skip { position: absolute; top: 4px; right: 5px; z-index: 2;',
    '  background: #f6ead2; border: 1px solid #a97c3f88; color: #8a6a3a;',
    '  font-family: Cinzel, Alegreya, Georgia, serif; font-size: 8px; font-weight: 700;',
    '  letter-spacing: .12em; line-height: 1; cursor: pointer; padding: 3px 7px;',
    '  border-radius: 6px; }',
    '#tcs-pop .tcs-skip:hover { color: #3a2a16; border-color: #a97c3f; }',
    '#tcs-pop .tcs-skip.off { display: none; }',

    /* who speaks — tiny, every beat */
    '#tcs-pop .tcs-who { font-family: Cinzel, Alegreya, Georgia, serif; font-size: 8px;',
    '  font-weight: 700; letter-spacing: .2em; color: #8a6a3a; margin: 0 0 4px 0;',
    '  padding-right: 44px; }',

    /* the words — short */
    '#tcs-pop .tcs-ln { font-size: 13.5px; line-height: 1.45; color: #3a2a16;',
    '  margin: 0 0 5px 0; text-align: center; }',
    '#tcs-pop .tcs-ln:last-child { margin-bottom: 0; }',
    '#tcs-pop .tcs-ln b { color: #241806; font-weight: 700; }',

    /* the live goal chip */
    '#tcs-pop .tcs-goal { display: flex; align-items: center; justify-content: center;',
    '  gap: 7px; margin-top: 8px; padding: 5px 9px; border: 1px dashed #a97c3f77;',
    '  border-radius: 9px; background: #efdfc0; }',
    '#tcs-pop .tcs-goal .ic { color: #8a6a3a; display: flex; flex: 0 0 auto; }',
    '#tcs-pop .tcs-goal .tx { font-size: 11.5px; color: #6a4d24; }',
    '#tcs-pop .tcs-goal .tx b { color: #3a2a16; font-weight: 700; }',
    '#tcs-pop .tcs-goal .ok { font-family: Cinzel, Alegreya, Georgia, serif;',
    '  font-size: 9px; font-weight: 700; letter-spacing: .1em; color: #2c7d4f;',
    '  white-space: nowrap; }',
    '#tcs-pop .tcs-goal.done { border-style: solid; border-color: #2c7d4f88;',
    '  background: #d9e8c9; }',
    '#tcs-pop .tcs-goal.done .ic, #tcs-pop .tcs-goal.done .tx { color: #2c7d4f; }',
    '#tcs-pop .tcs-goal.done .tx b { color: #1e5c39; }',

    /* the one button */
    '#tcs-pop .tcs-ok { font-family: Cinzel, Alegreya, Georgia, serif; font-size: 12px;',
    '  font-weight: 700; letter-spacing: .22em; color: #241806; cursor: pointer;',
    '  margin-top: 10px; pointer-events: auto;',
    '  padding: 6px 26px 6px 28px; border: 2px solid #8a6a3a; border-radius: 9px;',
    '  background: linear-gradient(180deg, #dcb75f 0%, #c9a45c 55%, #b08a3e 100%);',
    '  box-shadow: inset 0 1px 0 #fffdf580, 0 3px 8px rgba(3,8,18,0.30);',
    '  transition: filter .12s ease, transform .06s ease; }',
    '#tcs-pop .tcs-ok:hover { filter: brightness(1.07); }',
    '#tcs-pop .tcs-ok:active { transform: translateY(1px); filter: brightness(.97); }',

    /* small screens */
    '@media (max-height: 760px) { #tcs-pop .tcs-stage { width: 190px; height: 198px; } }',

    /* ---- the book icon on the pulse rail ---- */
    '#tcn-panel .tcs-ask { background: none; border: none; color: #7e93ac;',
    '  font-size: 10px; font-weight: 700; line-height: 1; cursor: pointer;',
    '  padding: 0 3px; font-family: inherit; display: inline-flex; }',
    '#tcn-panel .tcs-ask:hover { color: #dde8f4; }',

    /* ---- the highlights, the game's own guide idiom ---- */
    'body.tcs-hl-tabs [role="toolbar"][aria-label="Build menu"] > div:nth-child(2) {',
    '  outline: 2px solid rgba(147,178,212,.95); outline-offset: 3px; border-radius: 6px;',
    '  animation: tcsGlow 1.6s ease-in-out infinite; }',
    'body.tcs-hl-tools [role="toolbar"][aria-label="Build menu"] > div:nth-child(1) {',
    '  outline: 2px solid rgba(147,178,212,.95); outline-offset: 3px; border-radius: 8px;',
    '  animation: tcsGlow 1.6s ease-in-out infinite; }',
    'body.tcs-hl-stores [aria-label="Kingdom resources"] {',
    '  outline: 2px solid rgba(147,178,212,.95); outline-offset: 4px;',
    '  animation: tcsGlow 1.6s ease-in-out infinite; }',
    'body.tcs-hl-quest #tct-hud {',
    '  outline: 2px solid rgba(147,178,212,.95); outline-offset: 4px; border-radius: 8px;',
    '  animation: tcsGlow 1.6s ease-in-out infinite; }',
    'body.tcs-hl-map canvas[aria-label^="World minimap"] {',
    '  outline: 2px solid rgba(147,178,212,.95); outline-offset: 4px; border-radius: 8px;',
    '  animation: tcsGlow 1.6s ease-in-out infinite; }',
    '@keyframes tcsGlow {',
    '  0%, 100% { box-shadow: 0 0 12px rgba(62,134,207,.30); }',
    '  50% { box-shadow: 0 0 26px rgba(62,134,207,.60); } }',
    '@media (prefers-reduced-motion: reduce) { #tcs-pop { animation: none; }',
    '  #tcs-pop .tcs-stage img { animation: none; } }',
  ].join('\n');

  function injectCss() {
    safe(() => {
      if (document.getElementById('tc-story-css')) return;
      const st = document.createElement('style');
      st.id = 'tc-story-css';
      st.textContent = CSS;
      document.head.appendChild(st);
    });
  }

  function uiRoot() {
    let r = document.getElementById('tc-story');
    if (!r) {
      r = document.createElement('div');
      r.id = 'tc-story';
      document.body.appendChild(r);
    }
    return r;
  }

  /* ==================================================================== *
   * SECTION 2 - THE ILLUSTRATED STEWARD SPRITE
   * ==================================================================== *
   * Real character art, generated and art-directed (tc_steward.png
   * alongside this file): warm flat-shaded storybook rendering, big-head
   * villager proportions, terracotta tunic over a dark vest, feathered
   * medieval cap, open welcoming arms, real hands, transparent ground.
   * Shown with object-fit: contain so nothing ever crops, bobbing gently.
   * ==================================================================== */
  const FIGURE_SRC = 'mods/tc_steward.png';
  function ensureFigure() {
    if (S.figBuilt) return true;
    const host = document.querySelector('#tcs-pop .tcs-stage');
    if (!host) return false;
    safe(() => {
      if (host.querySelector('img')) return;
      const img = document.createElement('img');
      img.src = FIGURE_SRC + '?v=3.1';
      img.alt = 'Aldous, the steward';
      img.draggable = false;
      host.appendChild(img);
    });
    S.figBuilt = !!safe(() => host.querySelector('img'));
    if (S.figBuilt) log('the illustrated steward stands mid-screen');
    return S.figBuilt;
  }

  /* ==================================================================== *
   * SECTION 3 — BOOT, PATCHING, SAVES
   * ==================================================================== */
  function ensurePatched() {
    const e = window.__engine;
    if (!e) return;
    S.engine = e;
    hookEngineWorld(e);
    const lobbyUp = S.lobbyUp === true || (S.lobbyUp == null && !e.matchBegun);
    const gp = safe(() => e.getGameplay());
    if (!gp || !gp.sim || lobbyUp) {
      if (S.ready) teardown();
      return;
    }
    const sm = gp.sim;
    if (S.sim === sm && S.ready) return;

    S.sim = sm;
    S.ready = true;
    S.askTries = 0;

    if (S.pendingRestore && S.restoredFor !== sm) {
      S.restoredFor = sm;
      restoreState(S.pendingRestore.payload);
      S.pendingRestore = null;
    } else if (S.restoredFor !== sm) {
      S.restoredFor = sm;
      S.pendingRestore = null;
      P.done = false;
      P.step = 0;
      log('a fresh kingdom');
      /* [v3.5.0] every NEW Kingdom realm opens with the steward's tale (the full first-game
       * tutorial) a breath after the land appears. Creative and Online realms do not; SKIP
       * is always on the bubble, and the book on the rail replays it. */
      const mode = safe(() => (sm.rules && sm.rules.mode) || e.mode) || '';
      S.autoOpenAt = (mode === 'kingdom' && !/online|court/i.test(String(e.mode || ''))) ? performance.now() + 2500 : 0;
    }

    hookSaves();
    ensureUI();
  }

  function teardown() {
    S.ready = false;
    S.sim = null;
    S.open = false;
    S.courtesyCounted = false;
    safe(() => {
      const pop = document.getElementById('tcs-pop');
      if (pop) pop.style.display = 'none';
      setHl(null);
    });
  }

  /* ---- save round-trip (the One String: state rides the save object) -- */
  function serializeState() {
    return { v: 1, done: !!P.done, step: clampStep(P.step) };
  }

  function restoreState(payload) {
    if (!payload || typeof payload !== 'object') return;
    safe(() => {
      P.done = !!payload.done;
      P.step = clampStep(typeof payload.step === 'number' ? payload.step : 0);
    });
  }

  function hookSaves() {
    if (S.saveHooked) return;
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
            r.tcStory = serializeState();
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
      /* the engine's loadSave CALLS loadWorld inside itself, so the
       * restore is pinned only AFTER it returns. */
      const origLoad = eng.loadSave.bind(eng);
      eng.loadSave = function (save) {
        const out = origLoad(save);
        try {
          if (save && save.tcStory) {
            S.pendingRestore = { payload: save.tcStory };
          } else if (save && save.sim) {
            /* an older save met no steward: a veteran's realm, never ambushed */
            S.pendingRestore = { payload: { v: 1, done: true, step: 0 } };
          }
        } catch (err) { /* never block a load */ }
        return out;
      };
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
   * SECTION 4 — THE POPUP (hand-drawn steward, bubble, one OK)
   * ==================================================================== */
  function ensureUI() {
    if (S.uiBuilt) return;
    injectCss();
    const root = uiRoot();

    const pop = document.createElement('div');
    pop.id = 'tcs-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'The steward\u2019s tale');

    /* the stage: the hand-drawn steward, transparent background */
    const stage = document.createElement('div');
    stage.className = 'tcs-stage';
    pop.appendChild(stage);

    /* the small bubble directly underneath */
    const bub = document.createElement('div');
    bub.className = 'tcs-bubble';

    const skip = document.createElement('button');
    skip.type = 'button';
    skip.className = 'tcs-skip off';
    skip.id = 'tcs-skip';
    skip.textContent = 'SKIP';
    skip.setAttribute('aria-label', 'Skip the steward\u2019s tale for this realm');
    skip.title = 'Skip the rest (this realm only — the book on the rail replays it)';
    skip.addEventListener('click', (e) => { e.stopPropagation(); closeStory(true); });
    bub.appendChild(skip);

    const who = document.createElement('div');
    who.className = 'tcs-who';
    who.textContent = 'ALDOUS \u00b7 YOUR STEWARD';
    bub.appendChild(who);

    const lines = document.createElement('div');
    lines.className = 'tcs-lines';
    bub.appendChild(lines);

    /* the live goal chip */
    const goal = document.createElement('div');
    goal.className = 'tcs-goal';
    goal.style.display = 'none';
    const gi = document.createElement('span');
    gi.className = 'ic';
    goal.appendChild(gi);
    const gt = document.createElement('span');
    gt.className = 'tx';
    goal.appendChild(gt);
    const gk = document.createElement('span');
    gk.className = 'ok';
    goal.appendChild(gk);
    bub.appendChild(goal);

    pop.appendChild(bub);

    /* the one button */
    const ok = document.createElement('button');
    ok.type = 'button';
    ok.className = 'tcs-ok';
    ok.id = 'tcs-ok';
    ok.textContent = 'OKAY';
    ok.setAttribute('aria-label', 'Okay — next');
    ok.addEventListener('click', (e) => {
      e.stopPropagation();
      if (P.step >= BEATS.length - 1) closeStory(true);
      else goTo(P.step + 1);
    });
    pop.appendChild(ok);

    pop.style.display = 'none';
    root.appendChild(pop);
    S.uiBuilt = true;
  }

  function openStory(step) {
    if (!S.ready) return;
    S.open = true;
    P.step = clampStep(step != null ? step : P.step);
    const pop = document.getElementById('tcs-pop');
    if (pop) pop.style.display = '';
    ensureFigure();
    render();
  }

  function closeStory(markDone) {
    S.open = false;
    if (markDone) P.done = true;
    safe(() => {
      const pop = document.getElementById('tcs-pop');
      if (pop) pop.style.display = 'none';
    });
    setHl(null);
  }

  function goTo(step) {
    const n = clampStep(step);
    if (n === P.step && S.open) return;
    P.step = n;
    render();
  }

  /* ---- render ---- */
  function render() {
    const pop = document.getElementById('tcs-pop');
    if (!pop) return;
    const beat = BEATS[P.step];
    const nums = realmNumbers();
    const ruler = rulerName();

    /* skip: always offered — even on the first realm. A portal that
     * wipes storage between sessions would otherwise trap every new
     * visitor in an unskippable first telling. (v3.3.0) */
    const skip = document.getElementById('tcs-skip');
    if (skip) skip.classList.remove('off');

    /* the words — {tokens} live, *stars* bold */
    const lines = pop.querySelector('.tcs-lines');
    if (lines) {
      lines.innerHTML = '';
      for (const text of beat.body) {
        const p = document.createElement('p');
        p.className = 'tcs-ln';
        let s = String(text)
          .replace(/\{ruler\}/g, ruler)
          .replace(/\{food\}/g, String(nums.food))
          .replace(/\{souls\}/g, String(nums.souls))
          .replace(/\{supply\}/g, String(nums.supply));
        const parts = s.split('*');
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

    /* the live goal chip */
    const goal = pop.querySelector('.tcs-goal');
    if (goal) {
      const g = beat.goal ? goalState(beat) : null;
      if (beat.goal && g) {
        goal.style.display = '';
        goal.classList.toggle('done', !!g.done);
        const gi = goal.querySelector('.ic');
        if (gi) gi.innerHTML = GOAL_ICONS[beat.goal] || '';
        const gt = goal.querySelector('.tx');
        if (gt) {
          gt.innerHTML = '';
          gt.appendChild(document.createTextNode('This hour: '));
          const b = document.createElement('b');
          b.textContent = beat.goal;
          gt.appendChild(b);
        }
        const gk = goal.querySelector('.ok');
        if (gk) gk.textContent = g.done ? 'DONE \u2713' : '';
      } else {
        goal.style.display = 'none';
      }
    }

    setHl(S.open ? beat.hl : null);
  }

  /* ring the thing this beat speaks of */
  function setHl(which) {
    safe(() => {
      for (const k of ['tabs', 'tools', 'stores', 'rail', 'quest', 'map']) {
        document.body.classList.toggle('tcs-hl-' + k, which === k);
      }
    });
  }

  /* ==================================================================== *
   * SECTION 5 — THE BOOK ON THE RAIL (the way back, forever)
   * ==================================================================== */
  function ensureAskButton() {
    if (S.askTries > 40) return;
    S.askTries++;
    safe(() => {
      const hd = document.querySelector('#tcn-panel .tcn-hd');
      if (!hd || hd.querySelector('.tcs-ask')) return;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tcs-ask';
      b.setAttribute('aria-label', 'Replay the steward\u2019s tale');
      b.title = 'The steward\u2019s tale — the story of your first realm';
      b.innerHTML = '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 12h-5"/><path d="M15 8h-5"/><path d="M19 17V5a2 2 0 0 0-2-2H4"/><path d="M8 21h12a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1H11a1 1 0 0 0-1 1v1a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2a1 1 0 0 0 1 1h3"/></svg>';
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        if (S.open) closeStory(false);
        else openStory(0);
      });
      const fold = hd.querySelector('.fold');
      if (fold) hd.insertBefore(b, fold);
      else hd.appendChild(b);
    });
  }

  /* ==================================================================== *
   * SECTION 6 — LOBBY COURTESY + TICK
   * ==================================================================== */
  window.addEventListener('tc-lobby', function (ev) {
    S.lobbyUp = !!(ev && ev.detail && ev.detail.visible);
    if (S.lobbyUp) {
      safe(() => {
        const pop = document.getElementById('tcs-pop');
        if (pop) pop.style.display = 'none';
        setHl(null);
      });
    } else if (S.ready && S.open) {
      safe(() => {
        const pop = document.getElementById('tcs-pop');
        if (pop) pop.style.display = '';
      });
    }
  });

  function tick() {
    if (!S.ready) return;
    ensureAskButton();
    if (S.autoOpenAt && performance.now() > S.autoOpenAt) {
      S.autoOpenAt = 0;
      if (!S.open && !P.done && !S.lobbyUp) openStory(0);
    }
    if (S.open) {
      /* the goal chip answers to the realm while the bubble stands */
      const beat = BEATS[P.step];
      if (beat && beat.goal) {
        const goal = document.querySelector('#tcs-pop .tcs-goal');
        if (goal && goal.style.display !== 'none') {
          const g = goalState(beat);
          if (g) {
            goal.classList.toggle('done', !!g.done);
            const gk = goal.querySelector('.ok');
            if (gk) gk.textContent = g.done ? 'DONE \u2713' : '';
          }
        }
      }
      /* the realm's numbers, kept honest on any beat that speaks them
       * ({food}/{souls}/{supply} live in several greetings — v3.3.0:
       * this used to test for a beat titled "The Stores", which never
       * existed, so the numbers never refreshed mid-tale at all) */
      if (beat && /\{(food|souls|supply)\}/.test(beat.body.join(' '))) render();
    }
  }

  /* ==================================================================== *
   * SECTION 7 — TEST API + BOOT
   * ==================================================================== */
  window.__tcStory = {
    get version() { return VERSION; },
    get booted() { return S.ready; },
    get state() { return { done: P.done, step: P.step, open: S.open }; },
    get beats() { return BEATS.length; },
    get realmsMet() { return realmsMet(); },
    get hasFigure() { return !!safe(() => document.querySelector('#tcs-pop .tcs-stage img')); },
    open(step) { openStory(step != null ? step : 0); return 'story open at ' + P.step; },
    close(done) { closeStory(!!done); return 'story closed' + (done ? ' (done)' : ''); },
    step(n) { openStory(clampStep(n)); return 'greeting ' + (P.step + 1) + ' / ' + BEATS.length; },
    ok() {
      if (P.step >= BEATS.length - 1) { closeStory(true); return 'the realm is yours'; }
      goTo(P.step + 1); return 'greeting ' + (P.step + 1) + ' / ' + BEATS.length;
    },
    highlight(which) { setHl(which); return 'ring ' + which; },
    reset() { P.done = false; P.step = 0; return 'story reset — will show on next open'; },
    forget() {
      safe(() => localStorage.removeItem(LS_KEY));
      return 'courtesy forgotten — next realm cannot skip';
    },
  };

  /* [v3.5.0] F1 calls the steward back (the rail that held his book is gone from the HUD) */
  window.addEventListener('keydown', function (ev) {
    if (ev.key !== 'F1') return;
    ev.preventDefault();
    safe(() => { if (!S.ready) return; if (S.open) closeStory(false); else openStory(0); });
  });

  /* ---- boot ---------------------------------------------------------- */
  hookEngineWorld();
  injectCss();

  const boot = () => { try { ensurePatched(); } catch (err) { warn('boot', err && err.message); } };
  boot();
  setInterval(() => { safe(boot); safe(tick); }, POLL_MS);
  window.addEventListener('load', boot);

  /* [v3.3.0] the cross-realm courtesy counter fed the old skip gate,
   * which is gone — the skip is unconditional now. The counter is kept
   * (harmless, and the test API still reports it) but no longer spends
   * an interval of its own on it. */
  const armCourtesy = () => {
    safe(() => {
      if (S.ready && S.sim && !S.courtesyCounted) {
        S.courtesyCounted = true;
        countRealm();
        log('realm #' + realmsMet() + ' on this browser');
      } else if (!S.ready) {
        S.courtesyCounted = false;
      }
    });
  };
  window.addEventListener('load', armCourtesy);
  const courtesyTimer = setInterval(armCourtesy, POLL_MS * 3);
  setTimeout(() => { clearInterval(courtesyTimer); }, 60000);   // the count settles in a minute

  log('The Steward\u2019s Tale v' + VERSION + ' loaded \u2014 the hand-drawn steward waits in the wings');
})();
