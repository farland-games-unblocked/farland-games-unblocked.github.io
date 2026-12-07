/* =========================================================================
 * TWIN CROWNS — tc_quick.js — THE QUIET WATCH  (v1.1.0)
 * =========================================================================
 *
 * [v1.1.0 — THE CLOSED DOOR] The PLAY NOW button is gone, at the
 * maker's request. The strategy changed: the game now carries itself
 * as ONE considered experience — the title screen's own wizard (NEW
 * KINGDOM → name the ruler → choose the world → TAKE THE CROWN) is
 * the single, deliberate entrance again, which suits the sell-side of
 * the plan (itch.io first, portals as the free funnel). The mod keeps
 * everything else it quietly stood for, and the test surface survives
 * so automated checks (and a future reopening of the door, should a
 * portal's QA ever ask for it) can summon a realm without the wizard.
 *
 * WHAT REMAINS — THE QUIET WATCH:
 *   - AUTO-PAUSE ON TAB BLUR — an offline player who tabs away used
 *     to lose an hour of food and raids; the engine's own speed dial
 *     is set to 0 the moment the tab hides and back to 1 on return
 *     (online realms are never touched — the other monarch's clock
 *     is not ours to stop).
 *   - THE FAILED SUMMONS — if the engine's own scripts never wake
 *     (a CDN hiccup, a blocked chunk), the static "SUMMONING THE
 *     REALM…" veil gets an honest apology and a RELOAD button after
 *     25 s instead of waiting forever.
 *
 * SAFETY — the house style, unchanged:
 *   - Everything in safe(); any failure leaves the game exactly as
 *     the engine made it.
 *   - No engine internals are touched; __tcMatch.begin IS the
 *     engine's own documented match surface.
 *   - No intervals run while a match lives.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcQuick) return;                    // double-load guard

  var VERSION = '1.1.0';
  var BOOT_GRACE_MS = 25000;

  function safe(fn) { try { return fn(); } catch (e) { return undefined; } }
  function log() {
    try { console.info('%c[tc_quick]', 'color:#d9b36c',
      Array.prototype.join.call(arguments, ' ')); } catch (e) {}
  }

  /* the wizard's own defaults, verbatim: kingdom mode, both isles,
   * standard pace and treasury, a fresh random seed. Kept as the test
   * surface (window.__tcQuick.begin) — no UI rides on it. */
  function freshSetup() {
    return {
      seed: (Math.random() * 2147483647) | 0,
      mode: 'kingdom',
      layout: 'duo',
      rivalPace: 'standard',
      treasury: 'standard',
      rulerName: '',
      rulerTitle: 'Monarch'
    };
  }

  function beginMatch() {
    return safe(function () {
      if (!window.__tcMatch || typeof window.__tcMatch.begin !== 'function') return false;
      window.__tcMatch.begin(freshSetup());
      return true;
    });
  }

  /* ------------------------------------------------------------------ *
   * THE QUIET WATCH — auto-pause on tab blur (offline realms only)
   * ------------------------------------------------------------------ */
  var wasRunning = false;

  function inOnlineMatch() {
    return safe(function () {
      var s = window.TCOnline && window.TCOnline.state;
      return !!(s && s.inRoom);
    });
  }

  function installWatch() {
    safe(function () {
      document.addEventListener('visibilitychange', function () {
        var eng = window.__engine;
        var gp = eng && eng.gameplay;
        if (!gp || typeof gp.setSpeed !== 'function') return;
        var hidden = document.visibilityState === 'hidden';
        if (hidden) {
          if (inOnlineMatch()) return;             // the other crown keeps its clock
          var spd = safe(function () {
            return (gp.speed != null) ? gp.speed : (gp.getSpeed ? gp.getSpeed() : null);
          });
          wasRunning = (spd == null) ? true : spd > 0;
          if (wasRunning) safe(function () { gp.setSpeed(0); });
          log('the tab slept — the realm waits');
        } else {
          if (wasRunning && !inOnlineMatch()) {
            safe(function () { gp.setSpeed(1); });
            log('the tab woke — the realm carries on');
          }
          wasRunning = false;
        }
      });
    });
  }
  installWatch();

  /* ------------------------------------------------------------------ *
   * THE FAILED SUMMONS — an honest apology if the engine never wakes
   * ------------------------------------------------------------------ */
  function watchBoot() {
    safe(function () {
      var t0 = Date.now();
      var iv = setInterval(function () {
        var veil = document.querySelector('div.flex.h-dvh');   // the static veil
        var eng = window.__engine;
        if (eng || !veil) { clearInterval(iv); return; }
        if (Date.now() - t0 > BOOT_GRACE_MS) {
          clearInterval(iv);
          apologize(veil);
        }
      }, 500);
    });
  }

  function apologize(veil) {
    safe(function () {
      if (document.getElementById('tc-boot-fail')) return;
      var box = document.createElement('div');
      box.id = 'tc-boot-fail';
      box.style.cssText =
        'margin-top:18px;display:flex;flex-direction:column;align-items:center;gap:12px;';
      var msg = document.createElement('div');
      msg.style.cssText = 'font-size:12px;color:#b39a6d;max-width:340px;text-align:center;' +
        'line-height:1.6;font-family:Alegreya,Georgia,serif;';
      msg.textContent =
        'The realm took too long to summon \u2014 a file may have failed to load. ' +
        'Reload the page to try again.';
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = 'RELOAD';
      btn.style.cssText =
        'padding:8px 22px;border-radius:6px;cursor:pointer;font-size:11px;' +
        'letter-spacing:.18em;color:#f2d492;border:1px solid rgba(231,168,64,.55);' +
        'background:rgba(48,35,18,.8);font-family:inherit;';
      btn.addEventListener('click', function () { safe(function () { location.reload(); }); });
      box.appendChild(msg);
      box.appendChild(btn);
      veil.appendChild(box);
      log('the failed summons confessed after ' + (BOOT_GRACE_MS / 1000) + 's');
    });
  }
  watchBoot();

  /* the test surface: summon a realm exactly as the wizard would —
   * used by automated checks; no interface element rides on it. */
  window.__tcQuick = {
    version: VERSION,
    begin: function () { return beginMatch(); }
  };

  log('The Quiet Watch v' + VERSION + ' loaded \u2014 the realm keeps its own counsel');
})();
