/* =========================================================================
 * TWIN CROWNS — tc_menu.js — THE GRAND PROCESSION  (v2.8.6)
 * =========================================================================
 *
 * The cinematic title screen, take two.
 *
 * v2.8.4 (THE LIVING COURT) taught the lobby to move: a stately orbit
 * around the keep. But a tour of one monument is not a tour of a realm.
 * The wish this time: "I leave to the title screen and the world stays
 * right where I stopped it — I like that. But then, after a couple
 * seconds, the camera should start moving and show off everything —
 * the map, the kingdom — like Kingdoms and Castles."
 *
 * WHAT THIS DOES
 *   - THE HOLD. The instant the lobby appears (fresh boot, or Leave to
 *     title), the driver touches NOTHING for 2.6 seconds. The realm sits
 *     exactly where the player left it — their framing, their corner of
 *     the map, their light. Only then does the procession begin. What
 *     the player loved is preserved to the frame; what follows earns it.
 *
 *   - THE GRAND PROCESSION. A six-act tour through the whole kingdom,
 *     aimed at the player's OWN works (a fresh scan of the living sim
 *     every 2 s — leave-to-title shows off YOUR kingdom, act by act):
 *         the keep      — the heart, framed stately and wide,
 *         the town      — a low, close pass over hearth and market,
 *         the fields    — the farms and orchards in their gold,
 *         the works     — quarries, sawmills, mines: the busy realm,
 *         the shores    — piers and fishing huts against the sea,
 *         the rival     — one wide establishing shot across the water
 *                         at the other crown's castle,
 *         ...and back to the keep, forever, as the world slowly turns.
 *     Acts cross-fade into one another like a slow dolly between
 *     throne and field; there are no cuts, ever. All the while the
 *     camera itself keeps the v2.8.4 stately orbit (one revolution in
 *     about five minutes), so every act is seen in slowly changing
 *     light — dawn-side, sea-side, dusk-side.
 *
 *   - THE HAND-OFF IS STILL THE MAGIC. The camera is never seized: the
 *     driver only writes the same public goal a player drag writes, so
 *     the engine's own exponential smoothing renders every move as
 *     silk. The moment a match begins the lobby unmounts, the driver
 *     stops mid-breath, and the engine's focusKingdom() glides down to
 *     your keep — menu-to-match stays ONE CONTINUOUS CAMERA MOVE. On
 *     Leave-to-title the driver blends from wherever the player's
 *     camera was left into the procession. Worlds rerolled behind the
 *     setup screen are re-scanned and followed without a jump.
 *
 *   - A filmic scrim (vignette + gentle bands + a whisper of low gold)
 *     fades in OVER THE HOLD (2.4 s), so the first impression is the
 *     world exactly as it was left, and the film look arrives as the
 *     motion begins. It sits under the menu, never over it. Pure CSS,
 *     pointer-events:none. The title keeps its v2.8.4 theatre (rise,
 *     breathing crown, slow glow), and prefers-reduced-motion is
 *     honoured: the procession slows to a near-still drift and the CSS
 *     theatre is skipped entirely.
 *
 * SAFETY
 *   - Everything is wrapped defensively; any failure leaves the game
 *     exactly as it was. No engine internals are replaced — only the
 *     public camera goal is written, and only while the lobby is
 *     visible, and only after the hold.
 *   - If the browser serves an older cached engine chunk (which does
 *     not emit "tc-lobby"), this file simply stays dormant.
 *   - If this file fails to load, the lobby behaves exactly as before.
 *   - window.__tcMenuCam.setEnabled(false) still returns the authored
 *     static lobby; state() now also reports the phase (hold / blend /
 *     procession), the current act, and the acts discovered in the
 *     player's realm.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcMenuCam) return; // double-load guard

  /* ---- tuning ----------------------------------------------------------- */
  var HOLD = 2.6;             // seconds of perfect stillness after the lobby appears
  var BLEND_IN = 10;          // seconds from the player's framing into the procession
  var YAW_RATE = 0.021;       // rad/s — one revolution ≈ 5 minutes
  var YAW_EASE = 8;           // seconds to ease the orbit up to full speed
  var XFADE = 12;             // seconds of cross-fade between acts
  var TAU = Math.PI * 2;

  /* The acts of the procession. dist/pitch are the framing of each act;
   * dAmp/pAmp its slow breathing; wander the gaze's soft travel (world
   * units) with its own period. All distances sit well inside the
   * engine's own camera clamps (26..480, pitch 0.18..1.35). */
  var GROUP_DEFS = [
    { name: 'keep',   mine: true,  dist: 240, dAmp: 30, dPer: 97,  pitch: 0.62, pAmp: 0.035, pPer: 83,  wander: 12, wPer: 71,  dur: 46,
      types: { castle: 1 } },
    { name: 'town',   mine: true,  dist: 158, dAmp: 26, dPer: 113, pitch: 0.46, pAmp: 0.030, pPer: 71,  wander: 14, wPer: 89,  dur: 46,
      types: { house: 1, townhouse: 1, manor: 1, market: 1, tavern: 1, church: 1, chapel: 1, well: 1, townhall: 1, granary: 1, warehouse: 1 } },
    { name: 'fields', mine: true,  dist: 235, dAmp: 30, dPer: 127, pitch: 0.55, pAmp: 0.035, pPer: 97,  wander: 16, wPer: 103, dur: 40,
      types: { farm: 1, orchard: 1 } },
    { name: 'works',  mine: true,  dist: 205, dAmp: 26, dPer: 109, pitch: 0.60, pAmp: 0.030, pPer: 79,  wander: 14, wPer: 83,  dur: 40,
      types: { quarry: 1, woodcutter: 1, sawmill: 1, stonecutter: 1, coal_mine: 1, iron_mine: 1, gold_mine: 1, blacksmith: 1, bakery: 1, stockpile: 1 } },
    { name: 'shores', mine: true,  dist: 300, dAmp: 34, dPer: 131, pitch: 0.68, pAmp: 0.030, pPer: 89,  wander: 18, wPer: 97,  dur: 38,
      types: { fishing_hut: 1, port: 1, shipyard: 1 } },
    { name: 'rival',  mine: false, dist: 400, dAmp: 28, dPer: 139, pitch: 0.74, pAmp: 0.030, pPer: 101, wander: 10, wPer: 79,  dur: 52,
      types: { castle: 1 } }
  ];
  var LOOP = 0;
  for (var i = 0; i < GROUP_DEFS.length; i++) LOOP += GROUP_DEFS[i].dur; // 262 s

  /* prefers-reduced-motion: a near-still world — alive, but calm. */
  var RM = { yaw: 1, amp: 1, drift: 1 };
  try {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      RM = { yaw: 0.12, amp: 0.25, drift: 0.15 };
    }
  } catch (e) {}

  /* ---- state ------------------------------------------------------------ */
  var lobbyOn = false;       // is the Lobby (any of its screens) mounted?
  var userOff = false;       // window.__tcMenuCam.setEnabled(false)
  var running = false;
  var raf = 0;
  var T = 0;                 // seconds since the lobby appeared
  var last = 0;
  var entry = null;          // camera goal the procession blends out of
  var entryLive = false;     // re-captured at hold end (engine settle at boot)
  var groups = [];           // live act state (spots, scans)
  var scanTimer = 0;
  var scrim = null;
  var curAct = 0, curNext = 0, curBlend = 0;  // for state() reporting

  function engine() {
    try {
      var e = window.__engine;
      return e && !e.disposed && e.strategicCamera ? e : null;
    } catch (e) { return null; }
  }

  /* ---- the living scan: what does THIS realm have to show off? ----------- */
  function makeGroups() {
    var gs = [];
    for (var i = 0; i < GROUP_DEFS.length; i++) {
      var d = GROUP_DEFS[i];
      gs.push({
        def: d, has: false, wide: false,
        rawX: 0, rawZ: 0,   // latest scan (centroid or fallback)
        sx: 0, sz: 0,       // smoothed spot the camera aims at
        ph: i * 1.7         // per-act phase so the wander never syncs
      });
    }
    return gs;
  }

  function scanGroups(eng) {
    try {
      var sims = eng.gameplay && eng.gameplay.sim;
      if (!sims || !sims.buildings || typeof sims.buildings.forEach !== 'function') return;
      var sums = {};
      sims.buildings.forEach(function (b) {
        if (!b || typeof b.x !== 'number' || typeof b.z !== 'number') return;
        for (var i = 0; i < groups.length; i++) {
          var d = groups[i].def;
          if (!d.types[b.type]) continue;
          var mineOk = d.mine ? b.kingdomId === 0 : b.kingdomId !== 0;
          if (!mineOk) continue;
          var s = sums[d.name] || (sums[d.name] = { x: 0, z: 0, n: 0 });
          s.x += b.x; s.z += b.z; s.n++;
        }
      });
      /* the keep is everyone's fallback anchor */
      var keep = sums.keep;
      var fx = keep && keep.n ? keep.x / keep.n : 0;
      var fz = keep && keep.n ? keep.z / keep.n : 0;
      for (var j = 0; j < groups.length; j++) {
        var g = groups[j];
        var s = sums[g.def.name];
        g.has = !!(s && s.n);
        /* no works of this kind? the act simply portraits the keep
         * (or the isle's heart) — the framing still varies, the yaw
         * still turns, so even a young realm gets a full procession. */
        g.rawX = g.has ? s.x / s.n : fx;
        g.rawZ = g.has ? s.z / s.n : fz;
        g.wide = (g.def.name === 'keep') && !g.has; // no keep yet: show the isle
      }
    } catch (e) {}
  }

  /* ---- the driver -------------------------------------------------------- */
  function start() {
    if (running || userOff || !lobbyOn) return;
    var eng = engine();
    if (!eng) return; // self-heal interval retries once the engine is up
    try {
      var g = eng.strategicCamera.getGoal();
      entry = {
        yaw: g.yaw, pitch: g.pitch, distance: g.distance,
        targetX: g.targetX, targetZ: g.targetZ
      };
    } catch (e) { return; }
    groups = makeGroups();
    scanGroups(eng);
    for (var i = 0; i < groups.length; i++) { groups[i].sx = groups[i].rawX; groups[i].sz = groups[i].rawZ; }
    T = 0; scanTimer = 0; curAct = 0; curNext = 0; curBlend = 0;
    entryLive = false;
    last = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    running = true;
    raf = requestAnimationFrame(frame);
  }

  function stop() {
    running = false;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    /* Nothing else: the engine's own damping turns whatever goal the game
     * writes next (focusKingdom, a save restore, the player's hand) into a
     * smooth hand-off. The cinematic never has to be "released". */
  }

  function smooth(u) { return u * u * (3 - 2 * u); }

  /* one act's framing at tour time tt */
  function actGoal(idx, tt) {
    var g = groups[idx]; if (!g) return null;
    var d = g.def;
    var tx = g.sx + d.wander * RM.drift * Math.sin(TAU * tt / d.wPer + g.ph);
    var tz = g.sz + d.wander * RM.drift * Math.sin(TAU * tt / (d.wPer * 1.31) + g.ph * 2.3);
    var dist = d.dist + (g.wide ? 120 : 0) + d.dAmp * RM.amp * Math.sin(TAU * tt / d.dPer + g.ph * 0.7);
    var pitch = d.pitch + d.pAmp * RM.amp * Math.sin(TAU * tt / d.pPer + g.ph * 1.9);
    return { tx: tx, tz: tz, dist: dist, pitch: pitch };
  }

  /* where in the procession are we at tour time tt? */
  function tourAt(tt) {
    var p = ((tt % LOOP) + LOOP) % LOOP;
    var k = 0;
    while (p >= groups[k].def.dur) { p -= groups[k].def.dur; k = (k + 1) % groups.length; }
    var dur = groups[k].def.dur;
    var nxt = (k + 1) % groups.length;
    var u = 0;
    if (p > dur - XFADE) u = smooth((p - (dur - XFADE)) / XFADE);
    var a = actGoal(k, tt), b = actGoal(nxt, tt);
    curAct = k; curNext = nxt; curBlend = u;
    return {
      tx: a.tx + (b.tx - a.tx) * u,
      tz: a.tz + (b.tz - a.tz) * u,
      dist: a.dist + (b.dist - a.dist) * u,
      pitch: a.pitch + (b.pitch - a.pitch) * u
    };
  }

  function frame() {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    try {
      var eng = engine();
      if (!eng) { stop(); return; }
      var now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
      /* clamp: survives a hidden-tab resume without leaping the procession
       * two loops ahead (T gains at most 1 s), yet keeps real-time pace on
       * slow frames — software GL can render this world at a frame a
       * second, and the procession must still breathe at human speed */
      var dt = Math.min(1, Math.max(0, (now - last) / 1000));
      last = now;
      T += dt;

      /* keep scanning the realm — worlds are rerolled behind the setup
       * screen and the procession must follow the player's own works. */
      scanTimer += dt;
      if (scanTimer >= 2) {
        scanTimer = 0;
        scanGroups(eng);
      }
      /* every act's aim eases toward its landmark: re-rolls and re-scans
       * become a slow pan, never a jump */
      var k = 1 - Math.exp(-0.5 * dt);
      for (var i = 0; i < groups.length; i++) {
        groups[i].sx += (groups[i].rawX - groups[i].sx) * k;
        groups[i].sz += (groups[i].rawZ - groups[i].sz) * k;
      }

      /* THE HOLD — the world sits exactly where the player left it.
       * No writes at all; the engine holds the frame for us. */
      if (T < HOLD) return;

      /* first frame past the hold: re-capture the entry from the LIVE
       * goal. At fresh boot the engine may still be finishing its own
       * authored world-reveal focus after the lobby mounted — blending
       * from the mount-time goal would rewind that reveal. On
       * Leave-to-title the engine writes nothing during the hold, so
       * this equals the player's framing exactly. */
      if (!entryLive) {
        entryLive = true;
        try {
          var g0 = eng.strategicCamera.getGoal();
          entry.yaw = g0.yaw; entry.pitch = g0.pitch; entry.distance = g0.distance;
          entry.targetX = g0.targetX; entry.targetZ = g0.targetZ;
        } catch (e) {}
      }

      var tt = T - HOLD;                 // procession time
      var tour = tourAt(tt);

      /* the orbit: eased up from zero velocity so the hold ends not with
       * a jerk but with a breath */
      var ease = smooth(Math.min(1, tt / YAW_EASE));
      var yaw = entry.yaw + YAW_RATE * RM.yaw * ease * tt;

      /* settle from the player's framing into the procession */
      var fTx = tour.tx, fTz = tour.tz, fDist = tour.dist, fPitch = tour.pitch;
      if (tt < BLEND_IN) {
        var s = smooth(tt / BLEND_IN);
        fPitch = entry.pitch + (fPitch - entry.pitch) * s;
        fDist = entry.distance + (fDist - entry.distance) * s;
        fTx = entry.targetX + (fTx - entry.targetX) * s;
        fTz = entry.targetZ + (fTz - entry.targetZ) * s;
      }

      eng.strategicCamera.focus({
        targetX: fTx, targetZ: fTz,
        yaw: yaw, pitch: fPitch, distance: fDist
      });
    } catch (e) { stop(); }
  }

  /* ---- the filmic scrim (under the menu, over the world) ------------------ */
  function ensureScrim() {
    if (scrim && scrim.parentNode) return scrim;
    try {
      var vp = document.querySelector('div[aria-label="3D world viewport"]');
      if (!vp || !vp.parentNode) return null;
      scrim = document.createElement('div');
      scrim.id = 'tc-menu-scrim';
      scrim.setAttribute('aria-hidden', 'true');
      /* the 2.4 s fade spans the hold: the world first reads exactly as
       * the player left it, and the film look arrives with the motion */
      scrim.style.cssText = 'position:absolute;inset:0;pointer-events:none;' +
        'transition:opacity 2.4s ease;opacity:0;' +
        'background:' +
        'radial-gradient(130% 100% at 50% 42%, rgba(0,0,0,0) 40%, rgba(15,10,5,.20) 68%, rgba(10,7,4,.46) 100%),' +
        'linear-gradient(180deg, rgba(8,6,3,.34) 0%, rgba(0,0,0,0) 24%, rgba(0,0,0,0) 72%, rgba(8,6,3,.38) 100%),' +
        'linear-gradient(115deg, rgba(255,196,110,.075) 0%, rgba(0,0,0,0) 42%)';
      /* inserted between the 3D viewport and the lobby overlay, so it dims
       * the kingdom but never the menu itself */
      vp.parentNode.insertBefore(scrim, vp.nextSibling);
      return scrim;
    } catch (e) { return null; }
  }

  function applyScrim() {
    try {
      var el = ensureScrim();
      if (!el) return;
      el.style.opacity = (lobbyOn && !userOff) ? '1' : '0';
    } catch (e) {}
  }

  /* ---- the title's small theatre (pure CSS) ------------------------------- */
  function injectCss() {
    try {
      if (document.getElementById('tc-menu-css')) return;
      var st = document.createElement('style');
      st.id = 'tc-menu-css';
      st.textContent = [
        '@keyframes tcRise{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}',
        '@keyframes tcFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}',
        '@keyframes tcGlow{0%,100%{text-shadow:0 2px 16px rgba(0,0,0,.62),0 0 26px rgba(231,168,64,.20)}' +
          '50%{text-shadow:0 2px 16px rgba(0,0,0,.62),0 0 46px rgba(231,168,64,.38)}}',
        /* focus rings are not motion — they stay for everyone */
        '[role="dialog"] button:focus-visible,[role="alertdialog"] button:focus-visible{outline:2px solid rgba(231,168,64,.65);outline-offset:2px}',
        '@media (prefers-reduced-motion: no-preference){',
        'div[aria-label="Twin Crowns title"]>*{animation:tcRise .8s cubic-bezier(.22,.61,.36,1) both}',
        'div[aria-label="Twin Crowns title"]>*:nth-child(1){animation-delay:.05s}',
        'div[aria-label="Twin Crowns title"]>*:nth-child(2){animation-delay:.16s}',
        'div[aria-label="Twin Crowns title"]>*:nth-child(3){animation-delay:.30s}',
        'div[aria-label="Twin Crowns title"]>*:nth-child(4){animation-delay:.42s}',
        'div[aria-label="Twin Crowns title"]>*:nth-child(5){animation-delay:.56s}',
        'div[aria-label="Twin Crowns title"]>*:nth-child(6){animation-delay:.66s}',
        'div[aria-label="Twin Crowns title"]>svg{animation:tcRise .8s cubic-bezier(.22,.61,.36,1) .05s both,tcFloat 7s ease-in-out 1.6s infinite}',
        'div[aria-label="Twin Crowns title"]>div.font-display{animation:tcRise .8s cubic-bezier(.22,.61,.36,1) .16s both,tcGlow 7s ease-in-out 2.2s infinite}',
        '}'
      ].join('\n');
      document.head.appendChild(st);
    } catch (e) {}
  }

  /* ---- wiring -------------------------------------------------------------- */
  window.addEventListener('tc-lobby', function (ev) {
    try { lobbyOn = !!(ev && ev.detail && ev.detail.visible); }
    catch (e) { lobbyOn = false; }
    applyScrim();
    if (lobbyOn) start(); else stop();
  });

  /* self-heal: engines are rebuilt behind us, worlds rerolled, scripts
   * loaded in any order — one quiet check a second keeps the court lit. */
  setInterval(function () {
    try {
      if (lobbyOn && !running && !userOff) start();
      if (lobbyOn) applyScrim(); // re-insert if React ever drops it
    } catch (e) {}
  }, 1000);

  injectCss();

  /* ---- the courier (v2.8.6): the Herald's Board must reach the court ---
   * The lobby's about-the-game card is carried by TWO scripts, loaded by
   * index.html. But a browser may serve a stale cached index.html from an
   * earlier zip — one that never lists them — and to that player
   * "nothing was added", because truly nothing was. tc_menu.js is the
   * ONE mod every index.html since the first cut has always loaded, so
   * it now carries the pair itself: if the data file is not here within
   * 1.5 s of tc_menu waking up, append both script tags to the head and
   * let the browser fetch them. Idempotent (the card double-loads
   * safely, never renders twice), silent on failure, and it never runs
   * when index.html did its job. */
  (function courier() {
    try {
      if (window.__tcGameInfo) return;
      setTimeout(function () {
        try {
          if (window.__tcGameInfo || !document.head) return;
          var base = (document.baseURI || '').replace(/[^/]*$/, '');
          /* [v2.8.7] the courier's parcels now carry cache-busters of
           * their own — a stale cached index.html fell back to these
           * tags WITHOUT the ?v= that index.html itself uses, so the
           * browser happily served a months-old info card to a player
           * whose zip was brand new. */
          var mk = function (src) {
            var s = document.createElement('script');
            s.src = src + '?v=' + '20261123';
            document.head.appendChild(s);
          };
          mk(base + 'data/gameinfo.js');
          mk(base + 'mods/tc_info.js');
        } catch (e) {}
      }, 1500);
    } catch (e) {}
  })();

  window.__tcMenuCam = {
    version: '2.8.7',
    setEnabled: function (b) {
      userOff = !b;
      if (userOff) stop();
      else if (lobbyOn) start();
      applyScrim();
    },
    isEnabled: function () { return !userOff; },
    state: function () {
      var phase = !running ? 'off'
        : T < HOLD ? 'hold'
        : T < HOLD + BLEND_IN ? 'blend'
        : 'procession';
      return {
        running: running,
        lobby: lobbyOn,
        t: Math.round(T * 10) / 10,
        phase: phase,
        act: groups[curAct] && groups[curAct].def.name,
        next: groups[curNext] && groups[curNext].def.name,
        blend: Math.round(curBlend * 100) / 100,
        acts: (groups || []).filter(function (g) { return g.has; })
              .map(function (g) { return g.def.name; }),
        engine: !!engine()
      };
    }
  };
})();
