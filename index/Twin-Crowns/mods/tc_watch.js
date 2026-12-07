/* =========================================================================
 * TWIN CROWNS — tc_watch.js — THE KING'S HOUR  (v2.1.0)
 * =========================================================================
 *
 * The ask: "when I click, the UI hides from the game so I can watch
 * my village alive."
 *
 * v2.1.0 — THE PURE FRAME. v2.0.0 seated a gold "THE KING'S HOUR"
 * chip at the bottom-centre as the visible way out. The maker looked
 * at it and asked for the frame to be PURE: when the hour stands, no
 * interface at all — not even the way out. The chip is gone; the way
 * out is the key that opened the hour (V — you pressed it to get
 * here), Esc, and the standing courtesy that any dialog or menu which
 * opens ends the hour on its own. What v2.1.0 adds in its place is a
 * WHISPER: one tiny note in the bottom-left corner of the match —
 * "to remove the HUD, press V" — nine pixels, half-opacity, never a
 * button, never in anything's way:
 *
 *   * it exists only inside a match (never at the title or lobby);
 *   * it stands down while any dialog or menu is up (the pause card,
 *     the steward's tale, the guide — nothing is ever overlapped);
 *   * it stands down with the hour itself (the frame stays pure);
 *   * it is pointer-events:none at the very bottom of the z-ladder —
 *     it cannot catch a click, and every panel that ever opens near
 *     it (the left rail ends 178px above the bottom by its own cap)
 *     draws above it;
 *   * on windows narrower than 800px it simply does not exist (there
 *     the dock owns the corner).
 *
 * v2.0.0 — THE EYE FINDS ITS PLACE. v1.0.0 pinned a lone eye button to
 * the top-left corner of EVERY screen — the lobby included, where no
 * interface yet stood to hide, and in the game it sat squarely over the
 * kingdom banner's own crest. Worse: the blanket's own rules hid that
 * eye for the whole hour, so the "always-visible way out" was in fact
 * invisible and unclickable. The hour now has a proper home:
 *
 *   THE PILL — the hour is a VIEW of the realm, so its switch rides the
 *     engine's own speed-pill bar (beside the pause and fast-forward
 *     pills, the same round-pill recipe tc_polish's 8× pill wears). It
 *     exists only where that bar exists: inside a living match. The
 *     lobby never sees it; the kingdom banner keeps its crest; V still
 *     works anywhere.
 *
 * HOW IT WORKS (v1.0.0's surveyed mechanics, kept):
 *   * a body-level rule `body.tc-watch > *` hides every direct child
 *     EXCEPT the shell that carries the canvas —
 *     and inside the shell, every sibling EXCEPT the canvas mount.
 *   * NO engine code is touched. The HUD stays mounted and ticking
 *     behind the blanket — remove the class and everything returns,
 *     with all its live state intact.
 *   * The sim is untouched and KEEPS RUNNING.
 *
 * THE FAIL-SAFES (a hidden HUD must never strand the player):
 *   1. THE PURE FRAME, BUT NEVER A TRAP — the maker's choice: while the
 *      hour stands, NOTHING shows. The way out is the key that opened
 *      it (V toggles — the player pressed it to enter), Esc, and the
 *      standing courtesy below; the tiny corner note that teaches "V"
 *      returns the moment the hour ends.
 *   2. V toggles (capture phase, first say; never while typing).
 *   3. ESCAPE ESCAPES — Esc exits the hour; the engine's own Esc
 *      behavior is untouched while the hour is off.
 *   4. A STAGE ABORTS THE HOUR — a dialog (pause menu, save screen),
 *      the title, the wizard: the hour steps aside so a modal never
 *      appears behind the blanket — and the player is handed back
 *      their interface, V note and all.
 *   5. NEVER A BLACK SCREEN — the blanket hides with visibility (+
 *     opacity); display stays, layout holds, the canvas keeps its size.
 *   6. NO TRAP ON BOOT — the hour starts OFF, only the player's own
 *      click or V can raise it, and a page replacement resets it.
 *   7. The blanket's CSS itself carries the exit: the class can be
 *      dropped by hand, and everything returns.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcWatch) return;                   // double-load guard
  window.__tcWatch = true;

  var VERSION = '2.1.1';
  var PILL_ID = 'tc-watch-pill';                  // the switch, in the speed bar
  var NOTE_ID = 'tc-watch-note';                  // the whisper: "press V"
  var STYLE_ID = 'tc-watch-style';
  var BODY_CLASS = 'tc-watch';
  var POLL_MS = 400;

  function safe(fn) { try { return fn(); } catch (e) { return undefined; } }
  function log() {
    try {
      console.info('%c[tc_watch]', 'color:#86efac',
        Array.prototype.join.call(arguments, ' '));
    } catch (e) {}
  }

  var st = {
    on: false,                                    // the hour is on
    armedAt: 0,                                   // when it was entered (ms)
  };

  /* ------------------------------------------------------------------
   * THE STAGE DETECTOR — anything that must abort the hour: a modal
   * dialog (pause menu, save/load), the title screen's NEW KINGDOM
   * button, the wizard's CHOOSE THE WORLD button.
   * ---------------------------------------------------------------- */
  function stageUp() {
    /* every dialog in the page, not only the first: the first one in the
     * document may be a pop-up that is switched off and waiting for a
     * click (the steward's tale waits for OKAY for as long as the realm
     * runs) — such a pop-up must never end the hour. A pop-up of the old
     * interface sits inside a body-level layer of its own (#tc-story,
     * #tc-guide…); the game's own dialogs do not. */
    var dlgs = document.querySelectorAll('[role="dialog"]'), i, d;
    for (i = 0; i < dlgs.length; i++) {
      d = dlgs[i];
      if (d.getClientRects().length === 0) continue;
      if (d.closest('#tc-hud') || d.closest('body > [id^="tc-"]')) continue;
      return 'dialog';
    }
    var btns = document.querySelectorAll('button');
    for (var i = 0; i < btns.length; i++) {
      var t = (btns[i].textContent || '').trim().toUpperCase();
      if (t.indexOf('NEW KINGDOM') !== -1 || t.indexOf('TAKE THE CROWN') !== -1
          || t.indexOf('CHOOSE THE WORLD') !== -1) {
        return 'title';
      }
    }
    return null;
  }

  /* ------------------------------------------------------------------
   * THE BLANKET — one class on <body>, two scopes of hiding:
   *   A. body > everything except the shell carrying the canvas and
   *      the whisper note, every mod panel, every HUD overlay, anything
   *   B. inside the shell: every element except the canvas mount.
   * Hiding is `visibility: hidden` + `opacity: 0` — layout is kept,
   * the canvas keeps its size, the HUD stays mounted and ticking.
   * ---------------------------------------------------------------- */
  function shellNode() {
    var mount = document.querySelector('div[aria-label="3D world viewport"]');
    return mount ? (mount.parentElement || null) : null;
  }

  function rules() {
    return [
      /* A. body-level: hide every visible child that is not the shell
       *    carrying the canvas — the pill, the panels, the note, all of
       *    it. The frame is PURE: nothing of ours is exempt. */
      'body.' + BODY_CLASS + ' > *:not(script):not(style):not(.tc-watch-keep) {',
      '  visibility: hidden !important; opacity: 0 !important; pointer-events: none !important;',
      '}',
      /* the shell itself stays visible… */
      'body.' + BODY_CLASS + ' > .tc-watch-keep { visibility: visible !important; opacity: 1 !important; }',
      /* B. …but inside it, every element hides except the canvas mount. */
      'body.' + BODY_CLASS + ' .tc-watch-keep * { visibility: hidden !important; opacity: 0 !important; }',
      'body.' + BODY_CLASS + ' .tc-watch-keep div[aria-label="3D world viewport"] {',
      '  visibility: visible !important; opacity: 1 !important;',
      '}',
      'body.' + BODY_CLASS + ' .tc-watch-keep div[aria-label="3D world viewport"] * {',
      '  visibility: visible !important; opacity: 1 !important;',
      '}',

      /* THE PILL — the hour's switch, riding the engine's own speed
       * bar. Same recipe the bar's own pills wear (the 8× pill's):
       * a round, quiet pill that lights amber while the hour stands. */
      '#' + PILL_ID + ' { position: relative; width: 28px; height: 24px; border-radius: 999px;',
      '  display: inline-flex; align-items: center; justify-content: center;',
      '  border: 1px solid transparent; background: transparent; color: #a8a29e;',
      '  cursor: pointer; padding: 0; font-family: Geist, Inter, Arial, sans-serif;',
      '  transition: background .15s ease, color .15s ease, border-color .15s ease; }',
      '#' + PILL_ID + ' svg { width: 13px; height: 13px; }',
      '#' + PILL_ID + ':hover { color: #f5f5f4; background: rgba(255,255,255,.06); }',
      '#' + PILL_ID + '.on { background: rgba(180,83,9,.5); color: #fde68a; }',
      '#' + PILL_ID + ':focus-visible { outline: 2px solid #84c4ff99; outline-offset: 1px; }',

      /* THE WHISPER — one tiny note in the match's quietest corner: the
       * bottom-left. Nine pixels, half-opacity, never a button, never
       * a click caught; it stands down with the hour, at the title and
       * whenever any dialog or menu is up, and below 800px windows it
       * does not exist at all (the dock owns the corner there). It is
       * the whole on-screen manual for the hour: "press V". */
      '#' + NOTE_ID + ' { position: fixed; left: 12px; bottom: 4px; z-index: 35;',
      '  display: none; pointer-events: none; user-select: none;',
      '  font-family: Geist, Inter, Arial, sans-serif; font-size: 9px; font-weight: 500;',
      '  letter-spacing: .05em; color: #b9c6d8; opacity: .55; white-space: nowrap;',
      '  text-shadow: 0 1px 2px rgba(6,10,18,.65); }',
      '#' + NOTE_ID + '.show { display: block; }',
      '@media (max-width: 800px) { #' + NOTE_ID + ' { display: none !important; } }',
    ].join('\n');
  }

  function seatStyle() {
    safe(function () {
      if (document.getElementById(STYLE_ID)) return;
      var s = document.createElement('style');
      s.id = STYLE_ID;
      s.textContent = '/* tc_watch ' + VERSION + ' */\n' + rules();
      (document.head || document.documentElement).appendChild(s);
    });
  }

  /* ------------------------------------------------------------------
   * THE PILL — a plain DOM button appended to the engine's own speed
   * bar (the bar that holds button[title="Fastest (4×)"]). The bar only
   * exists inside a match, so the switch exists only inside a match:
   * the lobby never sees it. Re-seated by the poll if React re-renders
   * the bar out from under it.
   * ---------------------------------------------------------------- */
  var EYE_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></svg>';

  function buildPill() {
    var b = document.createElement('button');
    b.id = PILL_ID;
    b.type = 'button';
    b.className = 'flex h-6 items-center justify-center rounded-full transition-colors';
    b.title = 'Watch the realm (V) \u2014 every panel steps out of the frame; the realm runs on';
    b.setAttribute('aria-label', 'Watch the realm \u2014 hide the interface');
    b.setAttribute('aria-pressed', 'false');
    b.innerHTML = EYE_SVG;
    b.addEventListener('click', function (e) {
      e.stopPropagation();
      toggle(true);
    });
    return b;
  }

  function seatPill() {
    safe(function () {
      if (document.getElementById(PILL_ID) && document.getElementById(PILL_ID).parentNode) return;
      /* the engine's own pill bar — it stands only inside a match; the
       * 8× pill (tc_polish) may or may not have arrived yet; either way
       * the bar is the same bar */
      var anchor = document.querySelector('button[title="Fastest (4\u00d7)"]');
      if (!anchor || !anchor.parentNode) return;
      var bar = anchor.parentNode;
      if (bar.querySelector('#' + PILL_ID)) return;
      bar.appendChild(buildPill());
      refreshPill();
    });
  }

  function refreshPill() {
    safe(function () {
      var b = document.getElementById(PILL_ID);
      if (!b) return;
      b.classList.toggle('on', st.on);
      b.setAttribute('aria-pressed', st.on ? 'true' : 'false');
      b.setAttribute('aria-label', st.on
        ? 'Return the interface'
        : 'Watch the realm \u2014 hide the interface');
    });
  }

  /* ------------------------------------------------------------------
   * THE WHISPER — one tiny div at the bottom-left of the match, seated
   * once at body level. It is never a button, never pointer-events'd;
   * the poll decides whether it shows at all (in a match, hour off,
   * no dialog standing).
   * ---------------------------------------------------------------- */
  function seatNote() {
    safe(function () {
      if (document.getElementById(NOTE_ID)) return;
      var n = document.createElement('div');
      n.id = NOTE_ID;
      n.setAttribute('aria-hidden', 'true');
      n.textContent = 'to remove the HUD, press V';
      (document.body || document.documentElement).appendChild(n);
    });
  }

  function refreshNote() {
    safe(function () {
      var n = document.getElementById(NOTE_ID);
      if (!n) return;
      /* the note stands only inside a living match, only while the hour
       * is off, and only while no stage stands over the frame (a pause
       * card, the steward's tale, the guide, a save screen) — in every
       * other state it simply is not there. */
      var inMatch = !!document.getElementById(PILL_ID)
        || !!(window.__engine && window.__engine.getGameplay
              && window.__engine.getGameplay && window.__engine.getGameplay().sim);
      var show = inMatch && !st.on && !stageUp();
      n.classList.toggle('show', show);
    });
  }

  /* ------------------------------------------------------------------
   * THE HOUR itself: enter (hide all), exit (restore), toggle.
   * ---------------------------------------------------------------- */
  function markShell() {
    var shell = shellNode();
    if (!shell) return false;
    shell.classList.add('tc-watch-keep');
    return true;
  }

  function enter(source) {
    if (st.on) return;
    if (!markShell()) return;                     // no canvas yet — no hour
    st.on = true;
    st.armedAt = Date.now();
    document.body.classList.add(BODY_CLASS);
    refreshPill();
    refreshNote();
    log('THE KING\'S HOUR begins (' + source + ') — the frame is pure;',
      'the realm runs on. Return: V or Esc.');
  }

  function exit(source) {
    if (!st.on) return;
    st.on = false;
    document.body.classList.remove(BODY_CLASS);
    refreshPill();
    refreshNote();
    log('the hour ends (' + source + ') — the interface returns.');
  }

  function toggle(fromPlayer) {
    st.on ? exit(fromPlayer ? 'player' : 'poll') : enter(fromPlayer ? 'player' : 'poll');
  }

  /* ------------------------------------------------------------------
   * THE WATCHDOG — one poll every 400ms:
   *   * re-seat the style, the pill and the note if a re-render
   *     dropped them;
   *   * keep the whisper honest (in a match, hour off, no stage);
   *   * re-mark the shell if the world re-mounted;
   *   * STAGE ABORT: if a dialog or the title stands up while the hour
   *     is on, the hour steps aside. A 1.5s grace after entering: the
   *     click that BEGAN the hour must not be read as a stage.
   * ---------------------------------------------------------------- */
  function poll() {
    safe(function () {
      seatStyle();
      seatPill();
      seatNote();
      if (st.on) {
        if (Date.now() - st.armedAt > 1500) {
          var stage = stageUp();
          if (stage) exit('stage: ' + stage);
        }
        /* the shell mark must persist — re-assert cheaply */
        if (!document.body.classList.contains(BODY_CLASS)) {
          /* someone removed our class: respect it and stand down */
          st.on = false;
          refreshPill();
        } else {
          markShell();
        }
      }
      refreshNote();
    });
  }

  /* ------------------------------------------------------------------
   * THE HOTKEYS — V toggles (capture phase, first say; only when no
   * input is focused); Esc exits the hour (capture, first say, and we
   * stop it ONLY when the hour is on).
   * ---------------------------------------------------------------- */
  function onKey(e) {
    safe(function () {
      if (e.defaultPrevented) return;
      /* a key HELD DOWN repeats its keydown: without this guard a V held
       * for a moment flipped the hour on and off several times a second,
       * and the interface that stood there when the key came up was a
       * matter of luck */
      if (e.repeat) return;
      var tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
          || (e.target && e.target.isContentEditable)) return;
      var k = e.key;
      if (k === 'v' || k === 'V') {
        if (!e.ctrlKey && !e.altKey && !e.metaKey) { toggle(true); e.preventDefault(); }
      } else if (k === 'Escape' || k === 'Esc') {
        if (st.on) { exit('player Esc'); e.preventDefault(); e.stopPropagation(); }
      }
    });
  }

  document.addEventListener('keydown', onKey, true);

  /* boot: seat the style and the whisper at once; the pill arrives
   * with the poll (it needs the engine's own bar). The note is
   * display:none until the poll finds a match with the hour off and
   * no stage standing. */
  function boot() { safe(seatStyle); safe(seatNote); }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
  setInterval(poll, POLL_MS);

  log('THE KING\'S HOUR v' + VERSION + ' seated — the eye pill rides the',
    'speed bar (in-match only); the pure frame answers only to V and',
    'Esc while it stands. A dialog or the title ends the hour on its own.');
})();
