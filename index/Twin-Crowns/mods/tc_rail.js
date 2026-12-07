/* =========================================================================
 * TWIN CROWNS — THE TWO RAILS  (tc_rail.js, v2.0)
 *
 * ONE SCREEN, TWO COLUMNS, ONE RECIPE. v1.0 gave the right side one
 * shared home for every fixed card; v2.0 finishes the map: the LEFT
 * side — once three private fiefdoms stacked by hard-coded offsets
 * (the ambition strip at rail-top, the TRIALS button at +55, the pulse
 * panel at +90, each its own width, each its own guess) — becomes one
 * flex column, and every resident keeps its own element, its own skin
 * and its own show/hide logic while the RAIL owns the geometry:
 * one left edge (8px, the banner's own), one width (252px, the width
 * the engine's own tall rail panels wear), one gap (8px), one z-plane.
 * Nothing can ever overlap inside the column again — the browser does
 * the stacking — and the strip's hover story now pushes the rail down
 * instead of covering the button beneath it.
 *
 * THE RIGHT RAIL, ALIGNED: the cards once floated at right:12px — four
 * pixels off the store cards' own right edge — 244px wide beside the
 * rival's 271. They now stand at the store cluster's exact right edge
 * (8px), 271px wide like the rival panel above them, and their top is
 * MEASURED from the right column's own bottom (the rival panel's), so
 * a growing store cluster pushes the cards down the way the world
 * does — no formula to drift.
 *
 * THE CONTRACT (any mod may ride):
 *   RIGHT (v1, unchanged — goals, the court, the desertion watch):
 *     window.__tcRail.claim(id)            -> slot element (yours to fill)
 *     window.__tcRail.release(id)          -> give the slot back
 *     window.__tcRail.show(id) / hide(id)  -> visibility (hidden by default)
 *   LEFT (v2 — the ambition strip, the TRIALS button, the trials
 *     browser, the realm's pulse):
 *     window.__tcRail.mountLeft(id, el)    -> el itself is seated in the
 *                                             column (keep your element,
 *                                             your ids, your display
 *                                             toggles — display:none
 *                                             children collapse and the
 *                                             gap heals on its own)
 *     window.__tcRail.unmountLeft(id)      -> take el back out
 *   Slots stack top-to-bottom in claim order; each rail hides itself
 *   when nothing stands in it. THE TITLE RULE: when the game returns to
 *   the title (no live canvas match) both rails unmount — cards live
 *   only inside the game.
 *
 * THE COURTESIES THE RAIL ITSELF CARRIES (so no other layer has to):
 *   * while the engine's own tall left-rail panels (the trades, the
 *     ledger, the settings) stand open, the whole left column steps
 *     aside and returns the moment they close (tc_ui raises the same
 *     flag; this is the belt to its braces);
 *   * while the first-steps guide's card is open under the store
 *     cards, the right rail stands down (the guide is teaching; the
 *     corner is its stage while it lasts);
 *   * every button the layers pin to the screen carries one focus
 *     ring, so a keyboard never lands blind.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcRail) return;

  var VERSION = '2.0';
  var RAIL_ID = 'tc-rail';
  var LEFT_ID = 'tc-rail-left';
  var POLL_MS = 400;
  var MEASURE_MS = 4000;             // the ruler's slow heartbeat

  function safe(fn) { try { return fn(); } catch (e) { return undefined; } }
  function log() {
    try { console.info('%c[tc_rail]', 'color:#7fa8c9',
      Array.prototype.join.call(arguments, ' ')); }
    catch (e) {}
  }

  var slots = new Map();        // right id -> { el, shown }
  var left = new Map();         // left  id -> el
  var railEl = null;
  var leftEl = null;
  var measuredAt = 0;           // last right-column measurement

  /* the shared skin: the engine's own panel recipe, read to the digit
   * (its #151f2f at 62%, its steel border, its 9px rounds, its inset
   * gleam, its 12px blur) — one voice for every card on the screen */
  var CSS = [
    /* ---- the right rail: the store cluster's own alignment ---- */
    '#' + RAIL_ID + ' { position: fixed; right: 8px; top: var(--tc-rail-right-top, 158px);',
    '  z-index: 40; display: flex; flex-direction: column; gap: 8px;',
    '  width: 271px; max-width: calc(100vw - 16px); pointer-events: none;',
    '  font-family: Alegreya, "TC Naskh", Georgia, "Times New Roman", serif; }',
    '#' + RAIL_ID + ' .slot { pointer-events: auto; border-radius: 9px; padding: 9px 12px;',
    '  border: 1px solid #92b2d442; background-color: #151f2f9e;',
    '  background-image: linear-gradient(180deg, #ffffff0e 0%, #fff0 34%);',
    '  backdrop-filter: blur(12px); color: #dde8f4;',
    '  box-shadow: inset 0 1px 0 #ffffff1a, inset 0 0 0 1px #92b2d412, 0 10px 28px rgba(3,8,18,.5);',
    '  font-size: 12px; line-height: 1.5; cursor: default; }',
    '#' + RAIL_ID + ' .slot .kicker { font-family: Cinzel, Alegreya, Georgia, serif;',
    '  font-size: 9.5px; font-weight: 700; letter-spacing: .16em; color: #9fb1c6;',
    '  text-transform: uppercase; margin-bottom: 3px; }',
    '#' + RAIL_ID + ' .slot.clickable { cursor: pointer; transition: border-color .15s ease, transform .15s ease; }',
    '#' + RAIL_ID + ' .slot.clickable:hover { border-color: #92b2d48c; transform: translateX(-1px); }',

    /* ---- the left rail: one column under the kingdom banner ---- */
    '#' + LEFT_ID + ' { position: fixed; left: 8px; top: var(--tc-rail-top, 64px);',
    '  z-index: 41; display: none; flex-direction: column; gap: 8px;',
    '  width: 252px; max-width: calc(100vw - 16px); pointer-events: none;',
    '  font-family: Alegreya, "TC Naskh", Georgia, "Times New Roman", serif; }',
    '#' + LEFT_ID + ' > * { pointer-events: auto; }',
    /* the column never runs under the dock: it stops short of the
     * bottom band and the tallest resident scrolls inside itself */
    '#' + LEFT_ID + ' { max-height: calc(100vh - var(--tc-rail-top, 64px) - 178px); }',
    '#' + LEFT_ID + ' > * { flex: 0 0 auto; min-height: 0; }',
    '@media (max-width: 700px) { #' + LEFT_ID + ' { width: min(252px, 60vw); }',
    '  #' + RAIL_ID + ' { width: min(271px, calc(100vw - 16px)); } }',

    /* ---- the courtesies (kept here so every cache-state gets them) ---- */
    /* the engine's tall rail panels stand over the column's place */
    'body.tc-engine-rail-open #' + LEFT_ID + ' { display: none !important; }',
    /* the guide's card teaches in the right corner while it stands */
    'body.tcg-open #' + RAIL_ID + ' { display: none !important; }',

    /* ---- one focus ring for every button the layers pin ---- */
    '#' + RAIL_ID + ' button:focus-visible, #' + LEFT_ID + ' button:focus-visible,',
    '#tcn-panel button:focus-visible, #tcg-card button:focus-visible,',
    '#tc-armies button:focus-visible, #tcs-pop button:focus-visible {',
    '  outline: 2px solid #84c4ff99; outline-offset: 1px; }',
  ].join('\n');

  function ensureCSS() {
    if (document.getElementById('tc-rail-style')) return;
    var s = document.createElement('style');
    s.id = 'tc-rail-style';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  function ensureRail() {
    ensureCSS();
    if (railEl && document.getElementById(RAIL_ID)) return railEl;
    railEl = document.getElementById(RAIL_ID);
    if (!railEl) {
      railEl = document.createElement('div');
      railEl.id = RAIL_ID;
      document.body.appendChild(railEl);
    }
    return railEl;
  }

  function ensureLeft() {
    ensureCSS();
    if (leftEl && document.getElementById(LEFT_ID)) return leftEl;
    leftEl = document.getElementById(LEFT_ID);
    if (!leftEl) {
      leftEl = document.createElement('div');
      leftEl.id = LEFT_ID;
      document.body.appendChild(leftEl);
    }
    return leftEl;
  }

  function layout() {
    safe(function () {
      var rail = ensureRail();
      var any = false;
      slots.forEach(function (s) {
        s.el.style.display = s.shown ? 'block' : 'none';
        if (s.shown) any = true;
      });
      rail.style.display = any ? 'flex' : 'none';
      /* the left column shows whenever it holds a visible child — the
       * residents keep their own display toggles, so we only read their
       * INLINE display (never a computed style: no forced reflow on
       * the HUD tree, the house perf rule). Empty string = the CSS
       * default = visible. A display:none child collapses and the
       * column's gap heals on its own. */
      var lany = false;
      left.forEach(function (el) {
        if (el.parentNode && el.style.display !== 'none') lany = true;
      });
      var lef = document.getElementById(LEFT_ID);
      if (lef) lef.style.display = lany ? 'flex' : 'none';
    });
  }

  /* THE TITLE TELL (the house convention): the title screen renders
   * nav[aria-label="Main menu"]; inside a match it does not. The pause
   * menu is NOT the title. [v7.0.2] THE ONE MAP: ask the shared zone
   * oracle when it lives; the old tell stays as the fallback. */
  var hudCache = 0;
  function inGame() {
    return safe(function () {
      var ui = window.__tcUI;
      if (ui) return ui.zone() === 'world';
      var now = performance.now();
      if (now - hudCache > 120) {
        hudCache = now;
        var titleNav = document.querySelector('nav[aria-label="Main menu"]');
        var hubOpen = document.getElementById('tc-ol-hubwrap');
        var g = window.__engine && window.__engine.getGameplay && window.__engine.getGameplay();
        var live = !!(g && g.sim && g.sim.buildings);
        inGame.hudOk = !titleNav && !hubOpen && live;
      }
      return inGame.hudOk !== false;
    }) || false;
  }

  /* ---- the right column's own bottom, measured (no formula to drift).
   * The store cluster grows as resources unlock and the rival panel
   * rides beneath it; the cards follow the rival's real bottom edge.
   * The ruler comes out on the slow heartbeat, on a resize, whenever
   * tc-ui flags that the HUD moved, and whenever a card arrives. */
  function measureRight(force) {
    safe(function () {
      var now = performance.now();
      if (!force && now - measuredAt < MEASURE_MS) return;
      measuredAt = now;
      var rival = document.querySelector('aside[aria-label="Rival kingdom"], div[aria-label="Rival kingdom"]');
      var top = null;
      if (rival) {
        var r = rival.getBoundingClientRect();
        if (r.height > 8 && r.bottom > 8) top = Math.round(r.bottom) + 8;
      }
      if (top == null) {
        /* the fallback: the old fixed offset from the banner's line */
        var rt = parseInt(getComputedStyle(document.body).getPropertyValue('--tc-rail-top') || '', 10);
        top = (isFinite(rt) ? rt : 64) + 96;
      }
      top = Math.max(64, Math.min(top, Math.round(innerHeight * 0.55)));
      document.body.style.setProperty('--tc-rail-right-top', top + 'px');
    });
  }

  var railVisible = true;
  var leftVisible = true;
  function tick() {
    safe(function () {
      var inside = inGame();
      if (inside !== railVisible) {
        railVisible = inside;
        var rail = document.getElementById(RAIL_ID);
        if (rail) rail.style.display = inside ? 'flex' : 'none';
        log(inside ? 'the rail stands (in game)' : 'the rail sleeps (title)');
      }
      if (inside !== leftVisible) {
        leftVisible = inside;
        var lef = document.getElementById(LEFT_ID);
        if (lef && !inside) lef.style.display = 'none';
      }
      if (railVisible) layout();
      measureRight(false);
    });
  }
  setInterval(tick, POLL_MS);
  safe(function () {
    window.addEventListener('resize', function () { measureRight(true); layout(); });
    /* tc-ui flags a moved banner with this dataset flag; the right
     * column deserves the same promptness when the HUD shifts */
    var mo = new MutationObserver(function () {
      safe(function () {
        if (document.body.dataset.tcRailDirty === '1') {
          delete document.body.dataset.tcRailDirty;
          measureRight(true);
        }
      });
    });
    mo.observe(document.body, { attributes: true, attributeFilter: ['data-tc-rail-dirty'] });
  });

  /* ---- the contract ---- */
  window.__tcRail = {
    get version() { return VERSION; },
    /* the right rail (v1 API, byte-compatible) */
    claim: function (id) {
      if (!id) return null;
      if (slots.has(id)) return slots.get(id).el;
      var rail = ensureRail();
      var el = document.createElement('div');
      el.className = 'slot';
      el.id = 'tc-rail-' + String(id).replace(/[^a-z0-9-]/gi, '-');
      el.style.display = 'none';
      rail.appendChild(el);
      slots.set(id, { el: el, shown: false });
      layout();
      measureRight(true);
      return el;
    },
    release: function (id) {
      var s = slots.get(id);
      if (!s) return;
      safe(function () { s.el.remove(); });
      slots.delete(id);
      layout();
    },
    show: function (id, on) {
      var s = slots.get(id);
      if (!s) return false;
      s.shown = on !== false;
      layout();
      return true;
    },
    hide: function (id) { return this.show(id, false); },
    /* the left rail (v2) — the element itself is the slot. `order` sets
     * the column's reading order (the ambition strip headlines, the
     * TRIALS button and browser follow, the pulse sits beneath);
     * same-order claims stack in arrival order, like the right rail */
    mountLeft: function (id, el, order) {
      if (!id || !el) return false;
      if (left.has(id)) return false;
      ensureLeft();
      el.dataset.tcRailOrder = isFinite(order) ? order : 50;
      left.set(id, el);
      safe(function () {
        var myOrder = parseFloat(el.dataset.tcRailOrder) || 50;
        var before = null;
        for (var i = 0; i < leftEl.children.length; i++) {
          var c = leftEl.children[i];
          var co = parseFloat(c.dataset && c.dataset.tcRailOrder) || 50;
          if (co > myOrder) { before = c; break; }
        }
        leftEl.insertBefore(el, before);
      });
      layout();
      return true;
    },
    unmountLeft: function (id) {
      var el = left.get(id);
      if (!el) return;
      safe(function () { el.remove(); });
      left.delete(id);
      layout();
    },
    inGame: function () { return railVisible && inGame(); },
    measureRight: function () { measureRight(true); },
    /* test surface */
    _slots: function () { return [...slots.keys()]; },
    _left: function () { return [...left.keys()]; },
    _visible: function () { return railVisible; },
  };

  log('the two rails stand ready (v' + VERSION + ')');
})();
