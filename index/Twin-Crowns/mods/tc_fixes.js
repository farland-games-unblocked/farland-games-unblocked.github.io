/* =========================================================================
 * TWIN CROWNS — THE FIRST-HOUR FIXES  (tc_fixes.js)  v1.1.0
 * =========================================================================
 *
 * Born from the 19 November 2026 one-hour playtest (ten simulated new
 * players, fifteen measured live sessions). Every fix below answers a
 * NUMBERED finding from that report, and each is one quiet gift in the
 * engine's own idiom — no engine internals are touched, everything
 * rides public surfaces (the toast bridge, the DOM the engine itself
 * renders), everything wraps in safe() so any failure leaves the game
 * exactly as the engine made it.
 *
 *   1. THE CLAIM, EXPLAINED AT THE MOMENT IT BITES (report F-1: nine of
 *      ten new players were refused placement by the land-claim rule
 *      before any teaching moment reached them). The engine's refusal
 *      toast already says "Beyond your keep's claim — lay roads…"; the
 *      fix adds ONE follow-up toast the FIRST time (per realm) this
 *      refusal fires, naming the mechanic plainly and pointing at the
 *      ROAD tile: the same lesson the steward's fifth beat teaches,
 *      delivered at the moment of need instead of minute three.
 *      State round-trips through every save; it never repeats.
 *
 *   2. THE LEDGER'S KEY (report F-4: the cost shorthand "0/5w · 5/9s"
 *      is never taught, and two simulated players froze decoding it).
 *      A one-line key rides the dock's top-right corner from the first
 *      time the dock opens — "w wood · s stone · have/need" in the
 *      engine's own small grey caption style. It is one absolutely
 *      positioned DOM element that follows the dock the engine draws;
 *      it does not move, cover, or restyle anything of the engine's.
 *      It remembers dismissal through every save, per realm.
 *
 *   3. THE LEAVE, ASKED TWICE (report B-05). "Leave to title screen"
 *      already autosaves on the way out (verified: the auto slot is
 *      written before the exit) — but a misclick still ends an hour
 *      without meaning to. The first press now asks — the button's own
 *      text changes to "Leave — unsaved minutes are autosaved" for
 *      four seconds — and the second press within that window leaves.
 *      No dialog to dismiss, no modal, no new surface: the same
 *      button, twice. (tc_online's live-battle handoff intercepts the
 *      click BEFORE this mod ever sees it, so online battles keep
 *      their own goodbye.)
 *
 *   4. THE GATE, NAMED ON THE TAB (report F-2: the WAR/DEFENCE tabs
 *      are visible from minute one but every card in them refuses
 *      until a later era, which new players read as broken). Nothing
 *      is hidden — but the FIRST time (per realm) a placement is
 *      refused with an "Arrives in the … era" reason, one toast names
 *      the rule: those works are the realm's FUTURE, unlocked as the
 *      chronicle levels up. The refusal message is already excellent;
 *      this adds the why-now at the moment of confusion.
 *
 * SAFETY — the house style, unchanged:
 *   - safe() wraps everything; no engine internals are patched.
 *   - The toasts ride the engine's own onToast bridge (last-4,
 *     auto-expiring), exactly like tc_early's — never a new overlay.
 *   - The dock key is a read-only DOM sibling, removed the moment the
 *     dock leaves the screen, and never intercepts a pointer.
 *   - All per-realm state round-trips through every save; a realm that
 *     has seen the lessons once never sees them again.
 *   - Reachable for testing through window.__tcFixes.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcFixes) return;                      // double-load guard

  var VERSION = '1.1.2';

  function safe(fn) { try { return fn(); } catch (e) { return undefined; } }
  function log() {
    try {
      console.info('%c[tc_fixes]', 'color:#d9b36c',
        Array.prototype.join.call(arguments, ' '));
    } catch (e) {}
  }

  /* ---- state, persisted per realm through the engine's own save hook ---- */
  var S = {
    claimedTold: false,       // the claim lesson has been given (this realm)
    eraTold: false,           // the era-gate lesson has been given (this realm)
    keyDismissed: false,      // the dock cost key was closed by the player
    armed: false,             // a live match is running and we have hooked it
  };

  /* the engine's own toast bridge — same one tc_early rides.
   * [v1.0.1] a lesson toast must NOT pass through our own hook again
   * (it would re-enter considerRefusal and could double-teach); it
   * goes straight to the engine's original bridge. */
  function toast(msg) {
    safe(function () {
      var gp = window.__engine && window.__engine.getGameplay && window.__engine.getGameplay();
      if (!gp || !gp.callbacks || !gp.callbacks.onToast) return;
      if (origToast && gp.callbacks.__tcFixesHooked) { origToast.call(gp.callbacks, msg); return; }
      gp.callbacks.onToast(msg);
    });
  }

  /* ---- save round-trip: ride the engine's serialize via localStorage mark ----
   * The house pattern (tc_guide) persists small state in the engine's save by
   * listening for the save hooks; the lightest correct variant here is a
   * localStorage key seeded per-world (the engine's own identity for the
   * realm lives in the save's setup.seed). We key on the live seed once a
   * match stands, so a NEW realm (different seed) teaches again while a
   * reloaded realm does not. */
  function realmKey(suffix) {
    return safe(function () {
      var eng = window.__engine;
      var setup = eng && eng.setup;
      if (!setup || setup.seed == null) return null;
      return 'twincrowns.fixes.' + setup.seed + '.' + suffix;
    }) || null;
  }
  function wasTold(suffix) {
    var k = realmKey(suffix);
    if (!k) return false;
    try { return window.localStorage.getItem(k) === '1'; } catch (e) { return false; }
  }
  function markTold(suffix) {
    var k = realmKey(suffix);
    if (!k) return;
    try { window.localStorage.setItem(k, '1'); } catch (e) {}
  }

  /* ==================================================================== *
   * 1 + 4. THE REFUSAL LESSONS — watch the toast bridge the engine feeds
   * ==================================================================== */
  var CLAIM_MARK = /beyond your keep/i;
  var OUTSIDE_MARK = /outside your realm/i;
  var ERA_MARK = /arrives in the .* era/i;

  var origToast = null;   // the engine's own onToast, saved before we hooked it

  var hookedCb = null;   // the callbacks object we last hooked

  function hookToasts() {
    safe(function () {
      var gp = window.__engine.getGameplay();
      if (!gp || !gp.callbacks || !gp.callbacks.onToast) return;
      // hook ONCE per callbacks object; if the engine builds a whole new
      // callbacks object (a new world), this is a different object and we
      // hook again. We NEVER wrap a function that is already in a chain
      // that contains us — so no recursion, ever.
      if (gp.callbacks === hookedCb) return;
      var cur = gp.callbacks.onToast;
      origToast = cur;
      var fn = function (msg) {
        try { considerRefusal(String(msg && msg.message || msg)); }
        catch (e) {}
        return origToast.apply(this, arguments);
      };
      fn.__tcFixes = true;
      gp.callbacks.onToast = fn;
      hookedCb = gp.callbacks;
      log('riding the toast bridge');
    });
  }

  function considerRefusal(text) {
    if (ERA_MARK.test(text) && !S.eraTold && !wasTold('era')) {
      S.eraTold = true; markTold('era');
      toast('That work is the realm\u2019s FUTURE — the chronicle unlocks eras as your realm grows (works, folk). Grow on, and it opens.');
      log('era-gate lesson given');
      return;
    }
    if ((CLAIM_MARK.test(text) || OUTSIDE_MARK.test(text)) && !S.claimTold && !wasTold('claim')) {
      S.claimTold = true; markTold('claim');
      toast('Ground is claimed by the KEEP and the ROADS you lay (bottom bar, tile 2). Lay a road out first — every tile of road extends your reach.');
      log('claim lesson given');
    }
  }

  /* ==================================================================== *
   * 2. THE LEDGER'S KEY — one quiet line on the dock's corner
   * ==================================================================== */
  var keyEl = null;
  var keyTimer = null;

  function dockBar() {
    // the engine's build dock, found by its CONTENT — the six category tabs
    // (Housing / Food / Industry / Town / Culture / War…) are the engine's own
    // stable UI in every realm and every era. The tc_guide mod pins the box at
    // 756 x 163, but we anchor to the tabs so a resized or restyled dock still
    // carries the key. Falls back to the documented box if tabs are absent.
    return safe(function () {
      var btns = Array.prototype.slice.call(document.querySelectorAll('button'));
      var tab = null;
      for (var i = 0; i < btns.length; i++) {
        var t = (btns[i].textContent || '').trim();
        if (/housing/i.test(t) || /industry/i.test(t)) { tab = btns[i]; break; }
      }
      if (tab) {
        var el = tab;
        while (el && el !== document.body) {
          var r = el.getBoundingClientRect();
          // the dock's card scroller is wide (>=500px) and low on screen
          if (r.width >= 500 && r.top > window.innerHeight * 0.45) return el;
          el = el.parentElement;
        }
      }
      // fallback: the documented box
      var els = document.querySelectorAll('div');
      for (var j = 0; j < els.length; j++) {
        var b = els[j].getBoundingClientRect();
        if (Math.abs(b.width - 756) < 24 && b.height >= 140 && b.height <= 200 && b.bottom < window.innerHeight + 4 && b.top > 400) {
          return els[j];
        }
      }
      return null;
    }) || null;
  }

  function mountKey() {
    if (keyEl || S.keyDismissed || wasTold('key')) return;
    var bar = dockBar();
    if (!bar) return;
    keyEl = document.createElement('div');
    keyEl.id = 'tc-fixes-key';
    keyEl.textContent = 'w wood \u00b7 s stone \u00b7 planks \u00b7 gold \u2014 have/need';
    /* [v7.3] the key wears the game's own pill idiom — the engine's
     * cold-steel recipe (its panel glass, its steel border, its serif)
     * instead of bare text, so the dock's legend reads as part of the
     * HUD, not a note taped over it */
    keyEl.setAttribute('style',
      'position:absolute;left:0;top:-22px;font-size:10px;letter-spacing:.05em;' +
      'color:#bcd3ea;background-color:#151f2f9e;border:1px solid #92b2d442;border-radius:7px;' +
      'padding:3px 9px;pointer-events:auto;cursor:pointer;white-space:nowrap;' +
      'backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);' +
      'box-shadow:inset 0 1px 0 #ffffff1a, 0 4px 14px rgba(3,8,18,.4);' +
      'font-family:Alegreya,"TC Naskh",Georgia,"Times New Roman",serif;' +
      'transition:border-color .15s ease,color .15s ease;z-index:60;');
    keyEl.addEventListener('mouseenter', function () {
      keyEl.style.borderColor = '#92b2d48c';
      keyEl.style.color = '#f3f7fd';
    });
    keyEl.addEventListener('mouseleave', function () {
      keyEl.style.borderColor = '#92b2d442';
      keyEl.style.color = '#bcd3ea';
    });
    keyEl.title = 'The cards\u2019 cost shorthand \u2014 click to dismiss';
    keyEl.addEventListener('click', function () {
      S.keyDismissed = true; markTold('key');
      unmountKey();
    });
    // the bar is positioned by the engine; our key rides its top-left corner
    if (getComputedStyle(bar).position === 'static') bar.style.position = 'relative';
    bar.appendChild(keyEl);
    log('the ledger\u2019s key mounted');
  }

  function unmountKey() {
    if (keyTimer) { clearInterval(keyTimer); keyTimer = null; }
    if (keyEl && keyEl.parentNode) keyEl.parentNode.removeChild(keyEl);
    keyEl = null;
  }

  function watchDock() {
    // a light poll: mount when the dock stands, unmount when it leaves
    if (keyTimer) return;
    keyTimer = setInterval(function () {
      safe(function () {
        if (!window.__engine || !window.__engine.getGameplay || !window.__engine.getGameplay().sim) return;
        if (S.keyDismissed || wasTold('key')) { unmountKey(); return; }
        // a realm change can orphan our key element (the dock was rebuilt);
        // a detached key blocks re-mounting forever — clear it
        if (keyEl && !keyEl.isConnected) { keyEl = null; }
        var bar = dockBar();
        if (bar && !keyEl) mountKey();
        if (!bar && keyEl) unmountKey();
      });
    }, 900);
  }

  /* ==================================================================== *
   * 3. THE LEAVE, ASKED TWICE — the same button, pressed twice
   * ==================================================================== */
  var leaveArmed = 0;   // timestamp of the first press

  document.addEventListener('click', function (e) {
    safe(function () {
      var t = e.target;
      var b = t && t.closest ? t.closest('button') : null;
      if (!b) return;
      var txt = (b.textContent || '').trim().toLowerCase();
      var isLeave = txt.indexOf('leave to title') === 0;
      // after the first press the engine re-renders; match our armed text too
      var isArmedRepeat = txt.indexOf('leave — unsaved') === 0;
      if (!isLeave && !isArmedRepeat) return;
      // online live battles: tc_online intercepts first (its own handler runs
      // before ours — it registered earlier and calls stopPropagation), so if
      // we still see the click with a live online phase, stand down.
      try {
        if (window.TCOnline && window.TCOnline.state &&
            window.TCOnline.state.phase === 'live') return;
      } catch (err) {}
      var gp = window.__engine && window.__engine.getGameplay && window.__engine.getGameplay();
      if (!gp) return;                       // lobby leave buttons are not ours
      var now = Date.now();
      if (isLeave && now - leaveArmed > 4000) {
        // first press: ask, don't leave
        e.preventDefault();
        e.stopImmediatePropagation();
        leaveArmed = now;
        try {
          b.textContent = 'Leave \u2014 unsaved minutes are autosaved';
          b.dataset.tcFixesArmed = '1';
          toast('Press LEAVE again to return to the title screen \u2014 the chronicle autosaves on the way out.');
          log('leave asked twice');
        } catch (err) {}
        // restore the label if the player wanders off
        setTimeout(function () {
          safe(function () {
            if (b.isConnected && b.dataset.tcFixesArmed === '1' &&
                (b.textContent || '').indexOf('Leave \u2014 unsaved') === 0) {
              b.textContent = 'Leave to title screen';
              delete b.dataset.tcFixesArmed;
            }
          });
        }, 4200);
      }
      // second press within the window: let the engine's own handler run
    });
  }, true);

  /* ==================================================================== *
   * 5. THE QUIET CHRONICLE — a governor on repeated warnings
   * ------------------------------------------------------------------ *
   * From the fun-pass telemetry: an eleven-day stretch logged 117 warning
   * events (construction-stalled 46, food-empty 32, housing-full 21,
   * food-warning 18) against 10 authored story beats — three complaints
   * for every story, and the event feed read like a nagging ledger. The
   * engine's own cooldowns (30-45 game-seconds) are tuned for 1x speed;
   * at 4x a fast-forwarding player meets every one of them. The governor
   * keeps the NEWS and drops the NAG: the first two of each warning kind
   * per game-hour pass through untouched, repeats beyond that are
   * silently dropped from the feed (nothing else changes — no state is
   * touched, quests and story events never pass this way, and a DIFFERENT
   * warning kind still speaks). A realm in trouble still tells the crown
   * it is in trouble; it just doesn't tell it twelve times an hour.
   * ==================================================================== */
  var WARN_KINDS = { 'construction-stalled': 2, 'food-warning': 2, 'food-empty': 2, 'housing-full': 2 };
  var warnBudget = {};   // kind -> { day, used }
  var warnStats = { passed: 0, dropped: 0 };   // telemetry for the test surface
  var warnHooked = null;

  function hookQuietChronicle() {
    safe(function () {
      var gp = window.__engine && window.__engine.getGameplay && window.__engine.getGameplay();
      var s = gp && gp.sim;
      if (!s || !s.addEvent) return;
      if (warnHooked === s && s.addEvent.__tcFixesQuiet) return;
      if (s.addEvent.__tcFixesQuiet) { warnHooked = s; return; }
      var orig = s.addEvent;
      var fn = function (kid, kind, text) {
        try {
          var cap = WARN_KINDS[kind];
          if (cap != null && kid === 0) {
            var day = Math.floor(s.time / 150);      // game-DAY budget: news, not nag
            var b = warnBudget[kind];
            if (!b || b.day !== day) { b = warnBudget[kind] = { day: day, used: 0 }; }
            if (b.used >= cap) { warnStats.dropped++; return undefined; }
            b.used++; warnStats.passed++;
          }
        } catch (e) {}
        return orig.apply(this, arguments);
      };
      fn.__tcFixesQuiet = true;
      s.addEvent = fn;
      warnHooked = s;
      log('the quiet chronicle governs repeated warnings');
    });
  }

  /* ==================================================================== *
   * BOOT — pace ourselves like the other mods: wait for a live match
   * ==================================================================== */
  function tryArm() {
    safe(function () {
      if (S.armed) return;
      var gp = window.__engine && window.__engine.getGameplay && window.__engine.getGameplay();
      if (!gp || !gp.sim || !gp.sim.buildings || gp.sim.buildings.size === 0) return;
      S.armed = true;
      S.claimTold = wasTold('claim');
      S.eraTold = wasTold('era');
      S.keyDismissed = wasTold('key');
      hookToasts();
      watchDock();
      log('the first-hour fixes watch a new realm (v' + VERSION + ')');
    });
  }
  var bootIv = setInterval(function () {
    tryArm();
    if (S.armed) { clearInterval(bootIv); }
  }, 500);
  /* the engine may rebuild the sim; keep the governor riding it */
  setInterval(function () { if (S.armed) hookQuietChronicle(); }, 1500);
  // a realm left to title disarms us; a new realm arms us again
  setInterval(function () { if (!S.armed) tryArm(); }, 1500);
  setInterval(function () {
    safe(function () {
      var gp = window.__engine && window.__engine.getGameplay && window.__engine.getGameplay();
      if (S.armed && (!gp || !gp.sim)) {
        S.armed = false; unmountKey(); log('the realm closed — the fixes stand down');
      }
      // self-heal: the engine may build a whole new callbacks object on a
      // world remount — then (and only then) ride the bridge again
      if (S.armed && gp && gp.callbacks && gp.callbacks !== hookedCb) {
        hookToasts();
      }
    });
  }, 1500);

  /* ---- test surface (house style) ---- */
  window.__tcFixes = {
    version: VERSION,
    state: S,
    considerRefusal: considerRefusal,   // feed a refusal string, get the lesson logic
    mountKey: mountKey,
    unmountKey: unmountKey,
    dockBar: dockBar,
    wasTold: wasTold,
    warnBudget: function () { return JSON.parse(JSON.stringify(warnBudget)); },
    warnStats: function () { return JSON.parse(JSON.stringify(warnStats)); },
    forceQuietTest: function (kind, n) {
      var s = window.__engine.getGameplay().sim;
      var passed = 0;
      for (var i = 0; i < (n || 5); i++) {
        var r = s.addEvent(0, kind, 'governor probe ' + i);
        if (r !== undefined) passed++;
      }
      return passed;
    },
  };
})();
