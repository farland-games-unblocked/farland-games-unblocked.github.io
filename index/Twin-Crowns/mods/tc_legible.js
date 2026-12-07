/* =========================================================================
 * TWIN CROWNS — THE LEGIBLE COURT (tc_legible.js)  v1.0.0
 * =========================================================================
 * The interface layer the playtest asked for: nothing a player must read is
 * smaller than 12 points, build names are never cut off, and the title
 * screen's "about" board no longer lies across the ONLINE button.
 *
 *   THE FLOOR     Every engine label that ships at 8 to 11 px (resource caps,
 *                 the kingdom's status line, speed marks, costs, tab names)
 *                 is raised to 12 px through the engine's own size classes.
 *                 The mods' own panels get the same floor through a small
 *                 measuring pass that only touches elements outside the
 *                 engine's React tree, so no engine node is ever rewritten.
 *   THE ONE WHISPER THAT STAYS SMALL  the "press V" note (tc_watch) is left
 *                 exactly as its own layer made it — the player asked for a
 *                 tiny, unobtrusive note.
 *   THE BUILD BAR Cards grow to fit their names instead of truncating them;
 *                 the row scrolls sideways as before, the tab row may wrap.
 *   THE BANNER    The kingdom banner may wrap its status line instead of
 *                 pushing into the right-hand column.
 *   THE TITLE     The about board arrives folded (one click opens it), so
 *                 the menu is clear. A player who already folded or opened
 *                 it keeps that choice — the choice is only seeded once.
 *   THE SWITCH    Shift+U turns the larger text off and on; the choice is
 *                 remembered per browser. It applies only inside a realm.
 *
 * HOUSE RULES: everything runs inside safe(); nothing of the engine's DOM
 * is created, moved or removed. Reachable through window.__tcLegible.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcLegible) return;

  var VERSION = '1.0.0';
  var POLL_MS = 400;
  var KEY = 'tc-legible';
  var ON = 'tcl-on';
  var FLOOR = 12;
  var ABOUT_KEY = 'tc-info-folded';
  /* the engine's live React tree (the in-game HUD root) and the whisper are never measured or rewritten */
  var SKIP = '.pointer-events-none.absolute.inset-0,#tc-watch-note,#tc-watch-pill,svg,script,style,noscript';

  var S = { on: true, inWorld: false, dirty: true, last: 0, seeded: false, touched: [], forced: 0 };

  function safe(fn, dflt) { try { return fn(); } catch (e) { return dflt; } }
  function log() { try { console.info('%c[tc_legible]', 'color:#9ec5e8', Array.prototype.join.call(arguments, ' ')); } catch (e) {} }

  function gameplay() {
    return safe(function () {
      var e = window.__engine;
      if (!e) return null;
      if (e.getGameplay) return e.getGameplay();
      return e.gameplay || null;
    }) || null;
  }
  function toast(msg) {
    safe(function () {
      var gp = gameplay();
      if (gp && gp.callbacks && typeof gp.callbacks.onToast === 'function') gp.callbacks.onToast(msg);
    });
  }
  function stored() { return safe(function () { return localStorage.getItem(KEY); }, null); }

  var CSS = [
    /* 1 — the floor: the engine's own size classes, only under the body switch */
    'body.' + ON + ' [class~="text-[8px]"], body.' + ON + ' [class~="text-[8.5px]"], body.' + ON + ' [class~="text-[9px]"],',
    'body.' + ON + ' [class~="text-[9.5px]"], body.' + ON + ' [class~="text-[10px]"], body.' + ON + ' [class~="text-[10.5px]"],',
    'body.' + ON + ' [class~="text-[11px]"] { font-size: 12px !important; }',
    'body.' + ON + ' [class~="text-[8px]"][class~="leading-none"], body.' + ON + ' [class~="text-[9px]"][class~="leading-none"],',
    'body.' + ON + ' [class~="text-[9.5px]"][class~="leading-none"], body.' + ON + ' [class~="text-[10px]"][class~="leading-none"] { line-height: 1.15 !important; }',
    /* 2 — the build bar: a card is as wide as its name; names never truncate; the tab row may wrap */
    'body.' + ON + ' [role="toolbar"][aria-label="Build menu"] button[title] { width: auto !important; min-width: 96px !important; }',
    'body.' + ON + ' [role="toolbar"][aria-label="Build menu"] button[title] span.truncate { white-space: nowrap !important; overflow: visible !important;',
    '  text-overflow: clip !important; max-width: none !important; }',
    'body.' + ON + ' [role="toolbar"][aria-label="Build menu"] > div:nth-child(2) { flex-wrap: wrap; row-gap: 2px; }',
    /* 3 — the banner may wrap its status line instead of crowding the right-hand column */
    'body.' + ON + ' aside[aria-label="Kingdom status"] { max-width: max(300px, calc(100vw - 440px)); }',
    'body.' + ON + ' aside[aria-label="Kingdom status"] [class~="flex"][class~="text-[9.5px]"] { flex-wrap: wrap; row-gap: 1px; }',
  ];
  function injectCss() {
    safe(function () {
      if (document.getElementById('tc-legible-style')) return;
      var st = document.createElement('style');
      st.id = 'tc-legible-style';
      st.textContent = CSS.join('\n');
      document.head.appendChild(st);
    });
  }

  /* ---- the measuring pass for the mods' own panels (plain DOM, outside the engine's tree) ---- */
  function pass() {
    if (!S.on || !S.inWorld || !document.body) return;
    var i;
    for (i = 0; i < S.touched.length; i++) { try { S.touched[i].style.removeProperty('font-size'); } catch (e) {} }
    S.touched.length = 0;
    var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    var node, el, seen = new Set(), list = [];
    while ((node = walker.nextNode())) {
      if (!node.nodeValue || !node.nodeValue.trim()) continue;
      el = node.parentElement;
      if (!el || seen.has(el)) continue;
      seen.add(el);
      if (el.closest(SKIP)) continue;
      list.push(el);
    }
    for (i = 0; i < list.length; i++) {
      el = list[i];
      var cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.position === 'fixed' && el.id === ABOUT_KEY) continue;
      var fs = parseFloat(cs.fontSize);
      if (!(fs > 0) || fs >= FLOOR - 0.05) continue;
      el.style.setProperty('font-size', FLOOR + 'px', 'important');
      if (/px$/.test(cs.lineHeight) && parseFloat(cs.lineHeight) < FLOOR) el.style.setProperty('line-height', '1.2', 'important');
      S.touched.push(el);
      S.forced++;
    }
  }

  /* ---- the title screen: seed the fold once; a returning player's own choice is never touched ---- */
  function seedAboutFold() {
    if (S.seeded) return;
    var about = safe(function () { return localStorage.getItem(ABOUT_KEY); }, 'x');
    if (about !== null) { S.seeded = true; return; }        /* a returning player keeps the choice already made */
    /* first visit: the board arrives folded, so the menu stays clear (one click opens it) */
    var root = document.getElementById('tc-info-card');
    if (!root) return;                                      /* not built yet: look again on the next pass */
    if (!root.classList.contains('folded')) {
      var badge = root.querySelector('.tci-badge');
      if (!badge) return;
      safe(function () { localStorage.setItem(ABOUT_KEY, '1'); });
      badge.click();
      log('the about board arrives folded');
    }
    S.seeded = true;
  }

  function apply(on, announce) {
    if (S.on === on && document.body && document.body.classList.contains(ON) === (on && S.inWorld)) return;
    S.on = on;
    safe(function () { localStorage.setItem(KEY, on ? '1' : '0'); });
    safe(function () { document.body.classList.toggle(ON, !!(on && S.inWorld)); });
    if (!on) { for (var i = 0; i < S.touched.length; i++) { try { S.touched[i].style.removeProperty('font-size'); } catch (e) {} } S.touched.length = 0; }
    S.dirty = true;
    if (announce) toast(on ? 'Larger interface text: on (Shift+U switches it off)' : 'Larger interface text: off');
  }

  function ensure() {
    if (!document.body) return;
    injectCss();
    var gp = gameplay();
    var world = !!(gp && gp.sim && gp.sim.buildings && gp.sim.buildings.size > 0);
    if (world !== S.inWorld) {
      S.inWorld = world;
      safe(function () { document.body.classList.toggle(ON, !!(S.on && world)); });
      S.dirty = true;
    }
    if (!world) { safe(seedAboutFold); return; }
    var now = Date.now();
    if (S.dirty && now - S.last > 350) { S.last = now; S.dirty = false; safe(pass); }
  }

  safe(function () {
    var v = stored();
    S.on = v === null ? true : v === '1';
  });
  safe(function () {
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'U' || !e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (!S.inWorld) return;
      e.preventDefault();
      apply(!S.on, true);
    }, true);
  });
  safe(function () {
    if (typeof MutationObserver !== 'function') return;
    new MutationObserver(function () { S.dirty = true; }).observe(document.documentElement, { childList: true, subtree: true });
  });

  function boot() { try { ensure(); } catch (err) { try { console.warn('[tc_legible] boot', err && err.message); } catch (e) {} } }
  if (typeof document !== 'undefined') {
    boot();
    setInterval(boot, POLL_MS);
    window.addEventListener('load', boot);
  }

  window.__tcLegible = {
    get version() { return VERSION; },
    get on() { return S.on; },
    get inWorld() { return S.inWorld; },
    get active() { return !!(S.on && S.inWorld); },
    get forced() { return S.touched.length; },
    stats: function () { return { on: S.on, inWorld: S.inWorld, forcedNow: S.touched.length, forcedTotal: S.forced, seeded: S.seeded }; },
    set: function (on) { apply(!!on, false); },
  };
  log('The Legible Court v' + VERSION + ' loaded');
})();
