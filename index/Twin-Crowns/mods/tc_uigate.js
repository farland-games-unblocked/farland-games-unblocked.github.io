/* =========================================================================
 * TWIN CROWNS — tc_uigate.js — THE ONE MAP (v1.0)
 *
 * Every overlay in this game once decided FOR ITSELF whether it belonged
 * on screen — and each used a different guess: the friends pill watched
 * nothing (it stood on every screen, title included), the rail watched
 * for the title nav only (so it stood tall inside the online lobby,
 * over a world that was no longer the player's), and the story cards
 * disarmed only when the sim vanished entirely (so a world switched
 * underneath them left their old words on the new sea).
 *
 * THE ONE MAP is the single authority every overlay now asks:
 *
 *   window.__tcUI.zone()          -> 'title' | 'lobby' | 'world'
 *   window.__tcUI.worldSeed()     -> the live world's seed, or null
 *   window.__tcUI.inLobby()       -> true only while the Royal Court hub
 *                                    (the lobby) stands open
 *   window.__tcUI.world()         -> { zone, seed, lobby } one read
 *
 * The rules, as the players asked for them:
 *   TITLE  — the engine's main menu stands; no overlay belongs here.
 *   LOBBY  — the Royal Court hub (online lobby) stands; the lobby's own
 *            social furniture (the friends pill) may stand, and nothing
 *            of any world's.
 *   WORLD  — a live world runs; a world's own cards may stand while the
 *            world that birthed them is the world on screen.
 *
 * Zoning is read-only observation: nothing moves, nothing is torn down.
 * Each overlay polls the zone and shows or hides ITSELF (the house
 * style — every layer owns its own DOM).
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcUI) return;                     // double-load guard
  var VERSION = '1.0.1';

  function engine() {
    try { return window.__engine || null; } catch (e) { return null; }
  }
  function gameplay() {
    try {
      var eng = engine();
      return (eng && eng.getGameplay && eng.getGameplay()) || null;
    } catch (e) { return null; }
  }

  /* the title screen: the engine's own main-menu nav. Same tell the
   * rail always used — one querySelector, cached a quarter-second so
   * the many askers never pay more than one lookup per tick */
  var cache = { at: 0, zone: 'title', seed: null, lobby: false };
  function compute() {
    var now = Date.now();
    /* a 60ms breath: short enough that a hub opening is seen by the
     * very next asker (the pill must appear the moment the lobby
     * stands), long enough to collapse a frame's worth of askers */
    if (now - cache.at < 60) return cache;
    cache.at = now;

    var titlePanel = null;
    try {
      titlePanel = document.querySelector(
        '[aria-label="Twin Crowns title"], [aria-label="Name your ruler"], [aria-label="Match setup"], [aria-label="Load chronicle"]'
      ) || (!document.querySelector('[role="toolbar"][aria-label="Build menu"]') &&
        document.querySelector('[role="dialog"][aria-label="How to play"]'));
    } catch (e) {}
    var lobbyEl = null;
    try { lobbyEl = document.getElementById('tc-ol-hubwrap'); } catch (e) {}
    var gp = gameplay();
    var sim = gp && gp.sim;
    var live = !!(sim && sim.buildings);
    var seed = null;
    try {
      var w = engine && engine() && engine().getWorld && engine().getWorld();
      if (w && typeof w.seed === 'number') seed = w.seed;
      else if (sim && sim.world && typeof sim.world.seed === 'number') seed = sim.world.seed;
    } catch (e) { seed = null; }

    /* order matters, and every rule was earned in testing:
     * 1. THE LOBBY wins — the Royal Court hub stands over whatever runs
     *    beneath it (a title or a live world): while it stands, the
     *    player is in the lobby, nowhere else.
     * 2. THE TITLE NAV wins over a live sim — the engine keeps a small
     *    living world running BEHIND its main menu as a backdrop
     *    (2 buildings, found in session T): a sim alone never proves a
     *    world is on screen.
     * 3. A LIVE WORLD, when neither the nav nor the hub stands — the
     *    match a player is actually playing.
     * 4. Otherwise: the title (page load, the between-worlds breath). */
    if (lobbyEl) cache.zone = 'lobby';
    else if (titlePanel || !engine()?.matchBegun) cache.zone = 'title';
    else if (live) cache.zone = 'world';
    else cache.zone = 'title';
    cache.seed = (live && cache.zone === 'world') ? seed : null;
    cache.lobby = !!lobbyEl;
    return cache;
  }

  window.addEventListener('tc-lobby', function () { cache.at = 0; });

  window.__tcUI = {
    get version() { return VERSION; },
    zone: function () { return compute().zone; },
    worldSeed: function () { return compute().seed; },
    inLobby: function () { return compute().lobby; },
    world: function () { var c = compute(); return { zone: c.zone, seed: c.seed, lobby: c.lobby }; },
    /* the askers' one question, answered: does a WORLD's own UI belong
     * on screen right now — and is it THIS world's? */
    worldOwnsScreen: function (seed) {
      var c = compute();
      return c.zone === 'world' && (seed == null || c.seed == null || c.seed === seed);
    },
    _compute: compute,                          // test surface
  };

  try { console.info('%c[tc_uigate] The One Map v' + VERSION + ' — every overlay asks one question', 'color:#d9b36c'); } catch (e) {}
})();
