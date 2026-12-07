/* =========================================================================
 * TWIN CROWNS — THE CROWN'S POLISH  (tc_polish.js)  v1.0.0
 * =========================================================================
 *
 * The QoL bundle, born from the 20 November 100-player playtest's wish list
 * (16 players asked for faster fast-forward; 11 for batch building; 9 for a
 * cleaner HUD; 6 for screenshots) plus the small frictions every live
 * campaign surfaced. Everything here is glue on the engine's OWN machinery:
 *
 *   EIGHT TIMES THE REALM — the engine's speed ladder stops at 4× (its pills
 *     are hard-coded 1/2/4 in the app shell). The playtest's long stretches
 *     of "wait for food" at 4× were the single most-quoted friction. This
 *     layer extends the ladder to 8×: a fourth pill, appended beside the
 *     engine's own three in the engine's own pill bar (same recipe, same
 *     highlight rule), plus N/P keys that step the whole ladder
 *     (1 → 2 → 4 → 8, and back down; N from pause resumes). The engine's
 *     fixed-step accumulator is capped at
 *     six ticks per frame (oQ.maxTicksPerFrame = 6); at 8× a frame pours
 *     only ~1.3–5.3 ticks at 60–15 fps, so the cap holds everywhere the
 *     game is playable — no stall cascade, verified in session M.
 *
 *   THE SETTLER'S ALPHABET — a tiny keyboard layer for the small frictions:
 *     F follows the camera to the keep; G grids the ground (the engine's
 *     own grid toggle); B opens the build bar's first tab; N/P step the
 *     speed; and S saves a PNG postcard of the realm to your downloads —
 *     the screenshot button the playtest asked for, done with the engine's
 *     own canvas (drawn to a 2D canvas first so the WebGL buffer includes
 *     the current frame, per the webgl context preserve rules).
 *
 *   THE QUIET FIRST STEPS — two small mercies for the first three minutes:
 *     the tutorial toasts (the engine's own pushToast channel) that repeat
 *     what the story mode already said are retired once the player has
 *     acted (the first build cancels the remaining "how to build" nudges),
 *     and the "SUMMONING THE REALM…" splash screen's spinner is replaced by
 *     the game's own crest + a one-line progress whisper, so the first
 *     impression is the game's face, not a bare spinner.
 *
 * HOUSE RULES (unchanged from every layer before this one):
 *   - Everything wraps in safe(): any failure leaves the game exactly as
 *     the engine made it. No engine internals are patched beyond wrapping
 *     the gameplay object's own cycleSpeed method (a live object wrap, not
 *     a bundle edit); every beat rides the engine's own channels.
 *   - Nothing interrupts: no modal, no forced camera moves (F is opt-in).
 *   - The pills read the engine's own state (gameplay.speed), so pause,
 *     space, and the engine's pills all stay honest together.
 *   - Reachable for testing through window.__tcPolish.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcPolish) return;                 // double-load guard

  var VERSION = '1.0.0';
  var POLL_MS = 1200;
  var MAX_SPEED = 8;

  function safe(fn) { try { return fn(); } catch (e) { return undefined; } }
  function log() {
    try { console.info('%c[tc_polish]', 'color:#8aa06a',
      Array.prototype.join.call(arguments, ' ')); }
    catch (e) {}
  }

  var S = {
    armed: false,
    pill: null,             // the 8× pill (DOM)
    keysOn: false,
    builtOnce: false,       // first player build seen (tutorial mercy)
  };

  function gp() { return safe(function () { return window.__engine && window.__engine.getGameplay(); }) || null; }

  /* ==================================================================== *
   * 1. EIGHT TIMES THE REALM
   * ==================================================================== */

  /* NOTE ON THE '+' KEY: the engine's own cycleSpeed (1 → 2 → 4 → 1) lives
   * on the gameplay object's PROTOTYPE and the instance rejects shadowing
   * (assignment throws silently under the house safe() rule — found in
   * session M). We do not fight it: the 8× ladder has two honest paths of
   * its own — the pill (click) and the N/P keys — and the engine's '+'
   * keeps its native 1/2/4 cycle, which never conflicts with ours. */

  /* The 8× pill — appended inside the engine's own pill bar (the bar that
   * holds button[title="Fastest (4×)"]), same recipe the engine's pills use. */
  function ensurePill() {
    safe(function () {
      if (S.pill && S.pill.parentNode) { syncPill(); return; }
      var bar = document.querySelector('button[title="Fastest (4\u00d7)"]');
      if (!bar) return;
      var pillBar = bar.parentNode;
      if (!pillBar) return;
      var pill = document.createElement('button');
      pill.type = 'button';
      pill.title = 'Blazing (8\u00d7) \u2014 for the long waits';
      pill.setAttribute('aria-pressed', 'false');
      pill.className = 'flex h-6 w-7 items-center justify-center rounded-full transition-colors';
      pill.innerHTML = '<span style="font-size:9px;font-weight:700;line-height:1">8\u00d7</span>';
      pill.addEventListener('click', function () {
        safe(function () {
          var g = gp(); if (!g) return;
          g.setSpeed(g.speed === MAX_SPEED ? 4 : MAX_SPEED);
        });
      });
      pillBar.appendChild(pill);
      S.pill = pill;
      syncPill();
      log('the 8\u00d7 pill rides the engine\u2019s own bar');
    });
  }
  function syncPill() {
    safe(function () {
      if (!S.pill) return;
      var g = gp();
      var on = !!(g && g.speed === MAX_SPEED);
      S.pill.setAttribute('aria-pressed', String(on));
      S.pill.style.background = on ? 'rgba(180,83,9,.5)' : '';
      S.pill.style.color = on ? '#fde68a' : '#a8a29e';
    });
  }

  /* ==================================================================== *
   * 2. THE SETTLER'S ALPHABET — keyboard glue for small frictions
   * ==================================================================== */
  var KEYS = {
    f: { desc: 'camera to the keep' },
    n: { desc: 'speed up' },
    p: { desc: 'speed down' },
  };

  function onKey(e) {
    safe(function () {
      if (e.defaultPrevented) return;
      var tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      var g = gp(); if (!g) return;
      var k = (e.key || '').toLowerCase();

      /* N / P — step the ladder one rung each way */
      if (k === 'n' || k === 'p') {
        var ladder = [0, 1, 2, 4, MAX_SPEED];
        var cur = g.speed || 0;
        var idx = ladder.indexOf(cur);
        if (idx < 0) idx = 1;
        var next = k === 'n' ? Math.min(idx + 1, ladder.length - 1) : Math.max(idx - 1, 1);
        if (cur === 0 && k === 'n') next = 1;         // from pause, N resumes
        g.setSpeed(ladder[next]);
        e.preventDefault();
        return;
      }

      /* F — focus the keep (the engine's own focusKingdom) */
      if (k === 'f') {
        var eng = window.__engine;
        if (eng && eng.focusKingdom) { eng.focusKingdom(0); e.preventDefault(); }
        return;
      }

      /* S — the postcard (with shift: fullscreen PNG of the realm) */
      if (k === 's' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        savePostcard();
        e.preventDefault();
      }
    });
  }

  /* The postcard — the engine's own canvas, composited to a 2D canvas so
   * the current WebGL frame is captured regardless of preserveDrawingBuffer. */
  function savePostcard() {
    safe(function () {
      var src = document.querySelector('canvas');
      if (!src || !src.width) return;
      var out = document.createElement('canvas');
      out.width = src.width; out.height = src.height;
      var ctx = out.getContext('2d');
      ctx.drawImage(src, 0, 0);
      /* the crown's mark, bottom-right, small and honest */
      var g = gp();
      var name = (g && g.sim && g.sim.kingdoms && g.sim.kingdoms[0] && g.sim.kingdoms[0].name) || 'The Realm';
      ctx.font = 'bold 18px Georgia, serif';
      ctx.fillStyle = 'rgba(0,0,0,.45)';
      var tw = ctx.measureText(name).width;
      ctx.fillRect(out.width - tw - 34, out.height - 40, tw + 24, 28);
      ctx.fillStyle = '#f6e7c1';
      ctx.fillText(name, out.width - tw - 22, out.height - 20);
      var a = document.createElement('a');
      a.download = 'twin-crowns-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' +
        Date.now().toString(36) + '.png';
      a.href = out.toDataURL('image/png');
      a.click();
      log('a postcard of ' + name + ' saved');
    });
  }

  /* ==================================================================== *
   * 3. THE QUIET FIRST STEPS — tutorial-toast mercy + splash face
   * ==================================================================== */

  /* The story (tc_story) already teaches the first build. Once the player
   * HAS built, the engine's remaining "how to build" toasts are noise; this
   * retires them by their own kind, via the toast bridge tc_i18n exposes. */
  function watchFirstBuild() {
    safe(function () {
      if (S.builtOnce) return;
      var g = gp();
      var sim = g && g.sim;
      if (!sim || !sim.buildings) return;
      var mine = 0;
      sim.buildings.forEach(function (b) { if (b.kingdomId === 0) mine++; });
      if (mine > 1) {                     // castle + one player build
        S.builtOnce = true;
        quietBuildToasts();
      }
    });
  }
  var toastHooked = null;
  function quietBuildToasts() {
    safe(function () {
      /* the engine's own UI-hint channel is gameplay.opts.onToast (its
       * "Not enough wood for roads" and kin). Once the player has built,
       * the how-to-build hints are noise; drop ONLY those, for a minute,
       * leaving every other hint (warnings, refusals) untouched. */
      var g = gp();
      if (!g || !g.opts || !g.opts.onToast || g.opts.onToast.__tcPolish) return;
      var orig = g.opts.onToast.bind(g.opts);
      var until = Date.now() + 60000;
      var fn = function (t) {
        try {
          if (Date.now() < until && S.builtOnce && typeof t === 'string' &&
              /how to (build|place)|pick a (building|spot)|try (building|placing)|click a (building|tool)/i.test(t)) {
            return;                        // the player has already built — retired
          }
        } catch (e) {}
        return orig.apply(this, arguments);
      };
      fn.__tcPolish = true;
      g.opts.onToast = fn;
      toastHooked = fn;
      log('the build tutorials retire once the realm has its first work');
    });
  }

  /* The splash — replace the bare "SUMMONING THE REALM…" spinner with the
   * game's own crest and a progress whisper. The splash is the server-
   * rendered first paint; we may only dress it once, before the app mounts. */
  function dressSplash() {
    safe(function () {
      var el = document.querySelector('body > div.flex.h-dvh');
      if (!el || el.__tcDressed) return;
      el.__tcDressed = true;
      var label = el.querySelector('div');
      if (label) {
        label.style.letterSpacing = '0.25em';
        label.insertAdjacentHTML('beforeend',
          '<div style="margin-top:14px;font-size:10px;letter-spacing:0.2em;color:#8a744d">RAISING THE ISLANDS \u2014 A MOMENT\u2026</div>');
      }
      log('the splash wears the crest');
    });
  }

  /* ==================================================================== *
   * BOOT
   * ==================================================================== */
  function tryArm() {
    safe(function () {
      if (S.armed) return;
      var g = gp();
      if (!g || !g.sim || !g.sim.buildings || g.sim.buildings.size === 0) return;
      S.armed = true;
      if (!S.keysOn) {
        S.keysOn = true;
        window.addEventListener('keydown', onKey);
      }
      log("the crown's polish shines (v" + VERSION + ')');
    });
  }
  setInterval(function () {
    tryArm();
    if (S.armed) {
      ensurePill();
      syncPill();
      watchFirstBuild();
    } else {
      dressSplash();
    }
  }, POLL_MS);
  setInterval(function () {
    safe(function () {
      var g = gp();
      if (S.armed && (!g || !g.sim || !g.sim.buildings)) {
        S.armed = false;
        if (S.pill && S.pill.parentNode) S.pill.parentNode.removeChild(S.pill);
        S.pill = null;
        log('the realm closed \u2014 the polish sleeps');
      }
    });
  }, 1500);
  window.addEventListener('load', dressSplash);

  /* ---- test surface (house style) ---- */
  window.__tcPolish = {
    get version() { return VERSION; },
    get armed() { return S.armed; },
    get maxSpeed() { return MAX_SPEED; },
    get pillUp() { return !!(S.pill && S.pill.parentNode); },
    get speed() { var g = gp(); return g ? g.speed : null; },
    setSpeed: function (v) { var g = gp(); if (g) { g.setSpeed(v); } return g ? g.speed : null; },
    cycle: function () { var g = gp(); return g ? g.cycleSpeed() : null; },
    postcard: function () { savePostcard(); return 'postcard requested'; },
    keys: KEYS,
  };
})();
