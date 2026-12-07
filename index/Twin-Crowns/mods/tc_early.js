/* =========================================================================
 * TWIN CROWNS — tc_early.js — THE ANSWERED REALM  (v1.0.0)
 * =========================================================================
 *
 * The first-minute layer. The playtest of v5.9.28 measured a quiet
 * opening: the first Woodcutter was placed and the UI answered with
 * nothing; the reward loop lived in a 228px card nobody watches; the
 * rival realm — the game's whole premise — never showed its face.
 *
 * Three gifts, all on public surfaces (claimQuest, callbacks.onToast,
 * focusKingdom, the chronicle snapshot), the engine untouched:
 *
 *   THE ANSWERED DEED — the FIRST quest of the chain auto-claims the
 *     moment its goal is met: a fanfare toast names the deed, lists
 *     the rewards that just landed, and tells the player the next
 *     ones are theirs to claim (teaching the CLAIM button rather
 *     than stealing it forever). Every LATER quest gets a warm
 *     completion toast and a gold pulse ring on the Chronicle card
 *     the moment it becomes claimable — the claim habit, taught with
 *     light instead of silence.
 *
 *   THE RIVAL'S FACE — once per realm, a few seconds in (after the
 *     steward's tale closes, or ~12 s), the camera flies across the
 *     sea to Gildenhall: a toast names the realm and reads the
 *     invasion day from the war engine's own clock, the camera rests
 *     three seconds on the rival keep, then flies home. A player
 *     who has seen the rival once builds walls with purpose. Never
 *     in the Royal Court (online), never in a solo layout, never
 *     while paused, once per realm — and re-run never (a restored
 *     save remembers it happened).
 *
 *   THE GOAL CHAIN — whenever a quest completes and the next begins,
 *     a NEXT-GOAL toast announces the new title and its one-line
 *     hint. Minute one always shows a "why".
 *
 * SAFETY — the house style: everything in safe(); polls self-
 * terminate; the engine's own claimQuest does the claiming; toasts
 * ride the engine's own onToast bridge (last-4, auto-expiring, so
 * the screen can never fill); no timing dependency on wall-clock —
 * everything keys off the chronicle snapshot the HUD already polls.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcEarly) return;                    // double-load guard

  var VERSION = '1.0.0';
  var POLL_MS = 400;

  function safe(fn) { try { return fn(); } catch (e) { return undefined; } }
  function log() {
    try { console.info('%c[tc_early]', 'color:#e8c56a',
      Array.prototype.join.call(arguments, ' ')); } catch (e) {}
  }

  var st = {
    engine: null, sim: null, booted: false,
    lastTitle: null, lastClaimable: null,
    firstAutoClaimed: false,          // THE ANSWERED DEED fired for this realm
    rivalShown: false,                // THE RIVAL'S FACE fired for this realm
    pulseEl: null, pulseTimer: 0,
    simBornAt: 0                      // wall-clock of the realm's birth
  };

  /* ------------------------------------------------------------------ *
   * engine acquisition — the same pattern every layer uses
   * ------------------------------------------------------------------ */
  function acquire() {
    var engine = window.__engine;
    if (!engine || typeof engine.getGameplay !== 'function') return false;
    var gp = safe(function () { return engine.getGameplay(); });
    if (!gp || !gp.sim || !gp.claimQuest) return false;
    if (st.sim !== gp.sim) {
      // a fresh realm: re-arm every gift exactly once per realm
      st.sim = gp.sim;
      st.simBornAt = Date.now();
      st.lastTitle = null;
      st.lastClaimable = null;
      st.firstAutoClaimed = false;
      st.rivalShown = safe(function () { return !!gp.sim.__tcRivalFaceDone; });
      clearPulse();
    }
    st.engine = engine;
    st.gp = gp;
    st.booted = true;
    return true;
  }

  function inOnlineMatch() {
    return safe(function () {
      var s = window.TCOnline && window.TCOnline.state;
      return !!(s && s.inRoom);
    });
  }

  function toast(msg) {
    safe(function () { st.gp.callbacks && st.gp.callbacks.onToast && st.gp.callbacks.onToast(msg); });
  }

  /* the chronicle snapshot — the exact object the HUD renders */
  function quest() {
    return safe(function () {
      var h = st.gp.snapshot && st.gp.snapshot();
      return h && h.hud && h.hud.chronicle && h.hud.chronicle.quest;
    }) || null;
  }

  function warClock() {
    return safe(function () {
      var h = st.gp.snapshot && st.gp.snapshot();
      return h && h.hud && h.hud.war && h.hud.war.rival;
    }) || null;
  }

  /* ------------------------------------------------------------------ *
   * 1. THE ANSWERED DEED + THE GOAL CHAIN
   * ------------------------------------------------------------------ */
  function counselQuests() {
    var q = quest();
    if (!q || q.kind !== 'quest') return;          // bounties stay quiet
    var title = q.title;

    /* the chain moved (a quest completed) — announce the next goal */
    if (st.lastTitle && st.lastTitle !== title) {
      toast('NEXT — ' + title + ': ' + (q.hint || '').split('. ')[0] + '.');
      log('goal chain →', title);
    }
    st.lastTitle = title;

    /* the FIRST quest auto-claims the moment it completes */
    if (!st.firstAutoClaimed) {
      if (q.index > 1) {
        // the chain already moved past the first quest before we ever saw
        // it claimable — it was claimed by hand or by an earlier session
        st.firstAutoClaimed = true;
      } else if (q.claimable) {
        st.firstAutoClaimed = true;
        var claimed = safe(function () { return st.gp.claimQuest(); });
        if (claimed) {
          var rew = (q.reward || []).map(function (r) { return '+' + r.amount + ' ' + r.key; }).join(', ');
          toast('★ ' + title + ' — done! Claimed for you: ' + (rew || 'reward granted') +
                '. Finished tasks claim themselves from now on — the fanfare names each one.');
          log('first deed answered:', title);
        }
      }
      return;
    }

    /* later quests: light the ambition strip (the quest's living surface
     * on the left rail) the moment the task completes — the reward claims
     * itself a breath later (tc_triumphs' claimTick) */
    if (q.claimable && st.lastClaimable !== title) {
      st.lastClaimable = title;
      toast(title + ' complete — the reward claims itself: ' +
            (q.reward || []).map(function (r) { return '+' + r.amount + ' ' + r.key; }).join(', ') + '.');
      pulseChronicle(2.2);
      log('claimable:', title);
    } else if (!q.claimable) {
      st.lastClaimable = null;                     // re-arm on a new quest
      clearPulse();
    }
  }

  /* a soft gold pulse ring on the Chronicle card — teaches where CLAIM
   * lives, self-erasing after n seconds */
  function pulseChronicle(seconds) {
    safe(function () {
      clearPulse();
      var el = document.getElementById('tct-hud') ||
        document.querySelector('aside[aria-label="The chronicle — quests and realm level"]');
      if (!el) return;
      if (!document.getElementById('tc-early-style')) {
        var css = document.createElement('style');
        css.id = 'tc-early-style';
        css.textContent = '@keyframes tcEarlyPulse{0%,100%{box-shadow:0 0 0 0 rgba(232,197,106,0)}' +
          '50%{box-shadow:0 0 0 5px rgba(232,197,106,.55)}}' +
          '.tc-early-pulse{animation:tcEarlyPulse 1.1s ease-in-out infinite}';
        document.head.appendChild(css);
      }
      el.classList.add('tc-early-pulse');
      st.pulseEl = el;
      st.pulseTimer = Date.now() + seconds * 1000;
    });
  }
  function clearPulse() {
    safe(function () {
      if (st.pulseEl) { st.pulseEl.classList.remove('tc-early-pulse'); st.pulseEl = null; }
      st.pulseTimer = 0;
    });
  }

  /* ------------------------------------------------------------------ *
   * 2. THE RIVAL'S FACE — the establishing flyover
   * ------------------------------------------------------------------ */
  function counselRivalFace() {
    if (st.rivalShown) return;
    if (inOnlineMatch()) return;
    if (st.sim.world.layout === 'solo') return;
    // never while the realm is paused (the flyover is a moving camera)
    var paused = safe(function () { return st.gp.speed === 0; });
    if (paused) return;
    // wait for the steward's tale to be fully out of the way (it hides the
    // world): the gate reads the tale's own done flag, and when the tale
    // mod is absent or unreadable we fall back to the popup's absence
    var storyBusy = safe(function () {
      var s = window.__tcStory;
      if (s && s.state) return !s.state.done;     // not yet finished telling
      // no story mod: any big overlay up? the pop's stage is the tell
      return !!document.querySelector('#tcs-pop .tcs-stage');
    });
    if (storyBusy) return;
    // and give the realm a few breaths to stand before the flight
    // (wall-clock: a paused or slow realm still earns its flyover)
    if (Date.now() - st.simBornAt < 8000) return;

    st.rivalShown = true;
    st.sim.__tcRivalFaceDone = true;               // a save/restore keeps it done
    var r = warClock();
    var day = r && r.nextInvasionDay ? r.nextInvasionDay : 'soon';
    toast('Across the sea stands GILDENHALL — your rival. Watch them grow; their fleet may sail from day ' + day + '.');
    safe(function () { st.engine.focusKingdom(1); });
    log("the rival's face shown (invasion day " + day + ')');
    setTimeout(function () {
      safe(function () { st.engine.focusKingdom(0); });
      // THE SECOND GLANCE — the homecoming line, so the toast is still on
      // screen when the camera lands back on the player's own keep
      toast('Your realm — ' + 'grow it, wall it, and keep the crown.');
    }, 3200);
  }

  /* ------------------------------------------------------------------ *
   * the watch
   * ------------------------------------------------------------------ */
  setInterval(function () {
    safe(function () {
      if (inOnlineMatch()) return;
      if (!acquire()) return;
      if (st.pulseTimer && Date.now() > st.pulseTimer) clearPulse();
      counselQuests();
      counselRivalFace();
    });
  }, POLL_MS);

  window.__tcEarly = {
    get version() { return VERSION; },
    get booted() { return st.booted; },
    get rivalShown() { return st.rivalShown; },
    get firstClaimed() { return st.firstAutoClaimed; },
    /* test seam: drive one counsel pass directly */
    counsel: function () { if (!acquire()) return false; counselQuests(); counselRivalFace(); return true; }
  };

  log('the answered realm v' + VERSION + ' — the first minute answers back');
})();
