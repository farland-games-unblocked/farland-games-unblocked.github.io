/* =========================================================================
 * TWIN CROWNS — tc_fix_pause.js — THE STALE BREATH  (v1.4.0)
 * =========================================================================
 *
 * One bug, one fix. The player's report, reproduced and measured:
 *   pause → leave to title → NEW KINGDOM → the new realm is born
 *   ALREADY PAUSED, the pause menu standing open over a realm that
 *   has never taken a breath. The only escape was closing the tab.
 *
 * The cause: the HUD's pause-menu React state (tcPause) survives
 * leaving to the title — the realm tears down, the flag does not —
 * and when the next realm mounts, the stale flag re-opens the menu
 * and its effect re-pauses the engine. (Measured: the engine, the
 * gameplay, the sim, the world, even the realm's clock keep their
 * identities across the exit — NEW KINGDOM reloads the world in
 * place — so no object identity marks the new realm. The HUD does
 * not unmount either: the title subscreen lives in the same tree,
 * which is exactly why the stale state never resets.)
 *
 * THE HONEST SIGNAL [v1.4.0]: the title screen's own NEW KINGDOM
 * button is the realm's birth certificate. The watch polls it:
 *   gone           → a realm stands (birth time recorded);
 *   back           → title again (watch disarmed).
 * A pause dialog standing within the first seconds of a realm's
 * life, when the player has pressed no Escape since the button
 * vanished, is impossible state — nobody can pause a realm they
 * entered half a breath ago without touching the keyboard. That,
 * and only that, is healed: the game's own RESUME button is
 * clicked, React runs its own tcResume path (the menu closes
 * through its own state machine, speed restores through its own
 * callback), and the layer keeps clicking (one per 400 ms) until
 * the dialog is truly gone — a single click can race the HUD's
 * re-render and lose.
 *
 * GUARDRAILS — the house rules: everything in safe(); the birth
 * window is 15 seconds (enough for any honest first pause, too
 * short for the stale flag to linger unnoticed); any Escape since
 * birth disarms the heal for that realm forever (the player spoke);
 * every heal click is logged; when the dialog is gone the watch
 * idles.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcFixPause) return;                // double-load guard

  var VERSION = '1.4.3';
  var POLL_MS = 400;
  var BIRTH_WINDOW_MS = 20000;

  function safe(fn) { try { return fn(); } catch (e) { return undefined; } }
  function log() {
    try { console.info('%c[tc_fix_pause]', 'color:#86efac',
      Array.prototype.join.call(arguments, ' ')); } catch (e) {}
  }

  var st = {
    bornAt: 0,                                    // when the title screen last vanished
    escaped: false,                               // the player pressed Escape this realm
    tries: 0, lastHealAt: 0
  };

  /* the realm's birth certificate: the title screen's own button,
   * found by its exact uppercase label (the wizard shares it, and the
   * wizard is the doorway INTO the realm — both count as title) */
  function titleVisible() {
    var btns = document.querySelectorAll('button');
    for (var i = 0; i < btns.length; i++) {
      if ((btns[i].textContent || '').trim().toUpperCase().indexOf('NEW KINGDOM') !== -1) {
        return true;
      }
    }
    return false;
  }

  /* [v1.4.2/v1.4.3] the title AND the wizard are 'not yet a realm': the title
   * shows its NEW KINGDOM button, the wizard its own CHOOSE THE WORLD /
   * TAKE THE CROWN buttons (never a bare input check — the pause dialog
   * itself owns an input, and that false positive disarmed the watch
   * exactly when it was needed). The gameplay object survives the exit
   * (measured — NEW KINGDOM reloads the world in place), so 'engine up'
   * cannot mark the boundary either. A realm stands only when no title
   * button, no wizard, and the engine breathes. */
  function wizardVisible() {
    var btns = document.querySelectorAll('button');
    for (var i = 0; i < btns.length; i++) {
      var t = (btns[i].textContent || '').trim().toUpperCase();
      if (t.indexOf('CHOOSE THE WORLD') !== -1 || t.indexOf('TAKE THE CROWN') !== -1) {
        return true;
      }
    }
    return false;
  }

  function watchBirth() {
    var title = titleVisible() || wizardVisible();
    if (title) {
      if (st.bornAt) {
        st.bornAt = 0;
        st.escaped = false;
        st.tries = 0;
        log('title shown — stale-watch disarmed');
      }
      return;
    }
    if (!st.bornAt && !!window.__engine && !!window.__engine.gameplay) {
      st.bornAt = Date.now();
      st.escaped = false;                          // a new realm: nobody has spoken
      st.tries = 0;
      log('realm born — stale-watch armed');
    }
  }

  /* the player's own act: Escape anywhere (capture phase, before any
   * handler can swallow the key) disarms the heal for this realm. */
  document.addEventListener('keydown', function (e) {
    safe(function () { if (e.key === 'Escape') st.escaped = true; });
  }, true);

  function pauseDialog() {
    return document.querySelector('[role="dialog"][aria-label="Game paused"], [aria-label="Game paused"]');
  }

  function resumeButton() {
    var dlg = pauseDialog();
    if (!dlg) return null;
    var btns = dlg.querySelectorAll('button');
    for (var i = 0; i < btns.length; i++) {
      if ((btns[i].textContent || '').trim() === 'RESUME') return btns[i];
    }
    return null;
  }

  function counsel() {
    safe(function () {
      watchBirth();
      if (!st.bornAt) return;                      // no realm: nothing to heal
      var dlg = pauseDialog();
      if (!dlg) return;                             // nothing to heal
      if (st.escaped) return;                       // the player asked: never touch
      if (Date.now() - st.bornAt > BIRTH_WINDOW_MS) return;   // the realm is lived-in
      var btn = resumeButton();
      if (!btn) return;
      st.tries++;
      st.lastHealAt = Date.now();
      btn.click();
      log('stale pause healed on a newborn realm (try ' + st.tries + ') — the realm breathes');
    });
  }

  setInterval(counsel, POLL_MS);

  window.__tcFixPause = {
    get version() { return VERSION; },
    get healed() { return st.tries > 0; },
    get tries() { return st.tries; },
    get bornAt() { return st.bornAt; },
    get escaped() { return st.escaped; },
    get lastHealAt() { return st.lastHealAt; },
    /* test seam */
    counsel: counsel
  };

  log('the stale breath v' + VERSION + ' — watching');
})();
