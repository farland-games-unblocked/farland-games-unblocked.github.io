/* =========================================================================
 * TWIN CROWNS — tc_audio.js — THE SINGING REALM  (v1.4.0 — THE OBEYED REALM)
 * =========================================================================
 *
 * The realm finds its voice. A complete sound system for Twin Crowns,
 * built the way the rest of this build is built: it watches the engine's
 * own public state, speaks only through documented surfaces, and fails
 * silent and total the moment anything is not where it expects — the
 * game plays on untouched if every line in here dies.
 *
 * WHAT THIS IS
 *   - REAL SOUND, NOT SYNTHESIS — every cue is a genuine recording, gathered
 *     from Kenney's CC0 game-audio packs, OpenGameArt's CC0/CC-BY library,
 *     Wikimedia and Kevin MacLeod's incompetech library — all embedded as
 *     MP3 inside tc_audio_data.js so the build stays fully offline. Nothing
 *     is fetched, nothing leaves the folder, file:// works. (Full credits:
 *     AUDIO-CREDITS.txt.)
 *
 *   - THE LIVING AIR — ambience is not one loop: it is a small mixing desk
 *     whose channels (waves, wind, birds, night insects, rain, storm, snow
 *     hush, fire, dawn mist, evening calm) answer the CAMERA. Look at the
 *     sea and the surf swells; climb toward the peaks and the wind hardens;
 *     pan over deep forest and the birds come with you; night falls and the
 *     crickets take the shift; winter empties the song and sharpens the
 *     wind; a storm rolls in and the rain channel opens. Zoom close and the
 *     world becomes intimate — single gulls, single waves, a rooster, a
 *     hammer; pull back to survey height and it becomes one wide hush.
 *
 *   - MUSIC WITH TASTE — a gentle playlist that follows the realm's state:
 *     harp on the title screen (Enchanted Valley), folk and soft piano
 *     while the sun is up, a quieter ambient piece at night. Tracks
 *     crossfade slowly, duck under important moments, and never interrupt.
 *     The title screen is the realm's breathing room: MUSIC ONLY — the
 *     air (birds, surf, wind) waits for the living realm of play.
 *
 *   - EVERY DEED ANSWERED — the engine's own event pump (which used to
 *     squeeze out synthesized beeps) now routes to real recordings: wood
 *     and stone knock when plots are laid, finished works answer with
 *     hammers, each tree that falls lands its crack
 *     exactly where it fell (panned and faded by the camera's distance),
 *     roads tick gravel under the cursor, the axe speaks while trees are
 *     marked, the chronicle murmurs a quill for every entry,
 *     the dragon has a voice, fires crackle
 *     while they burn, coins chime at the works, boats creak. The old synth
 *     notes are retired — nothing anywhere in the realm beeps anymore, and
 *     the engine's own HUD mute button now mutes this whole soundscape.
 *     [v1.1.1 — THE QUIET WARS] war horns, battle clangs, victory fanfares
 *     and every church bell are silenced by request: wars are fought and
 *     churches are built in peace and quiet now.
 *
 *   - A QUIET HAND, v1.1.0 — researched and rebalanced. Pro mixes sit far
 *     below fatigue so hours of play never grate: ambience is a whisper
 *     under the music, detail moments are SPARSE and randomized (no
 *     metronome ever ticks), every bed swells and breathes so none
 *     becomes noise, and important moments duck the whole mix. UI ticks
 *     are near-subliminal. The volume controls live INSIDE the game's own
 *     Options panel (Esc — "World settings"), dressed in that panel's own
 *     stone and amber; a small speaker toggle keeps the title screen
 *     company, and M still mutes anywhere. Everything starts only after
 *     the first click or key — the browser's autoplay law is obeyed
 *     exactly.
 *
 *   - THE OBEYED REALM, v1.4.0 — the portal's word is law. On CrazyGames
 *     the site itself offers a mute (game.settings.muteAudio) that a
 *     full SDK integration MUST honour: it overrides the in-game toggle
 *     while it stands, and the tc_cloud layer relays it here the moment
 *     it changes. The player's own preference is preserved underneath
 *     (mute stays mute; unmute restores whatever the player chose), the
 *     icons always tell the truth about what is actually heard, and away
 *     from the portal nothing exists at all.
 *
 * HOW IT READS THE WORLD (all defensive, all public surfaces)
 *   engine.strategicCamera.cur   — where the eye rests (targetX/Z, distance, pitch)
 *   engine.heightAt / terrain    — water, shores, mountains under the view
 *   sim.trees / sim.buildings    — forest density, towns, works, churches
 *   engine.sky.state             — dayFrac, night, twilight, overcast
 *   engine.weather.getState()    — clear / cloudy / rain / storm / snow
 *   sim.worldEvents.season()     — spring / summer / autumn / winter
 *   sim.addEvent (wrapped)       — the chronicle, stingers by keyword
 *   'tc-lobby' (the engine's)    — title screen vs. living realm
 *
 * SAFETY
 *   No engine internals are replaced. addEvent is wrapped call-through,
 *   one wrapper per sim instance, exactly like the save hooks the other
 *   layers use. Every read is inside safe(). If Web Audio or the data
 *   module is missing, the layer logs one line and vanishes.
 * ========================================================================= */
(function () {
  'use strict';

  if (window.__tcAudio) return;                     // double-load guard

  var VERSION = '1.4.1';
  var POLL_MS = 1200;
  var LS_KEY = 'tcAudio.v2';
  /* [v1.2.0] THE POLITE PARADE — the realm's voice arrives in six small
   * chunks (~4.7 MB each) instead of one 23 MB wall: each is parsed in the
   * browser's idle time with a breath between, so the world never stops to
   * listen. Chunk 1 carries the title music and every interface cue. */
  var DATA_SCRIPTS = [
    'data/audio/tc_audio_data.js', 'data/audio/tc_audio_data_2.js',
    'data/audio/tc_audio_data_3.js', 'data/audio/tc_audio_data_4.js',
    'data/audio/tc_audio_data_5.js', 'data/audio/tc_audio_data_6.js'
  ];

  /* ------------------------------------------------------------------ *
   * helpers
   * ------------------------------------------------------------------ */
  function safe(fn) { try { return fn(); } catch (err) { return undefined; } }
  function log() { try { console.info('[tc-audio]', ...arguments); } catch (err) {} }
  function warn(tag, err) { try { console.warn('[tc-audio]', tag, err); } catch (e) {} }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }
  function now() { return performance.now(); }

  /* [v1.4.0] the realm is silent when EITHER the player or the portal
   * has asked for silence — the portal's word simply stands above the
   * player's while it lasts. One truth, read by every gate. */
  function effectiveMuted() { return !!(S.settings && S.settings.muted) || S.portalMuted; }

  /* ------------------------------------------------------------------ *
   * state
   * ------------------------------------------------------------------ */
  var S = {
    engine: null, gameplay: null, sim: null,
    ready: false,
    unlocked: false,               // first user gesture happened
    dataLoaded: false,             // tc_audio_data.js parsed
    dataRequested: false,
    ctx: null,                     // Web Audio (one-shots only)
    buses: null,                   // {master, sfx, ui} GainNodes
    buffers: {},                   // decoded one-shot cache
    decoding: {},                  // in-flight decodes
    elements: {},                  // name -> HTMLAudio (music + ambience)
    chans: {},                     // ambience channel state
    music: { mode: 'menu', current: null, idx: 0, duck: 1, duckUntil: 0, pending: null },
    ambDuck: 1,                    /* the air steps back under stingers too */
    settings: null,
    /* [v1.4.0] the portal's mute (CrazyGames game.settings.muteAudio,
     * relayed by tc_cloud): while it stands it overrides everything —
     * the player's own muted preference sleeps underneath it */
    portalMuted: false,
    lobbyUp: null,
    /* world scan snapshot */
    scan: null,
    /* watchers */
    prevBuild: null, eventsPatchedFor: null, prevSeason: null, prevDay: -1,
    lastQuill: 0, battleUntil: 0, fireUntil: 0, victoryAt: 0,
    lastCamera: null, lastWhoosh: 0,
    addEventPatchedFor: null,
    uiHoverAt: 0, roadTickAt: 0, chopTickAt: 0,
    detailNext: 0,
    lastPlayed: {},                // cue -> time (throttle)
    activeVoices: 0,
    t0: Date.now(),
  };

  /* default volumes — a whisper, not a wall. The whole realm sits far
   * below fatigue so hours of play never grate; raise the sliders to
   * taste. (The LS key was bumped so returning players inherit the calm.) */
  var DEFAULTS = { master: 0.55, music: 0.34, ambience: 0.38, sfx: 0.5, ui: 0.3, muted: false };

  function loadSettings() {
    var s = {};
    try {
      var raw = window.localStorage.getItem(LS_KEY);
      if (raw) s = JSON.parse(raw) || {};
    } catch (err) { /* private mode etc. */ }
    var out = {};
    for (var k in DEFAULTS) out[k] = (typeof s[k] === 'number' && isFinite(s[k])) ? clamp(s[k], 0, 1) : DEFAULTS[k];
    out.muted = !!s.muted;
    return out;
  }
  function saveSettings() {
    try { window.localStorage.setItem(LS_KEY, JSON.stringify(S.settings)); } catch (err) {}
  }

  /* ------------------------------------------------------------------ *
   * SECTION 1 — the data module (lazy) + unlock
   * ------------------------------------------------------------------ */
  /* [v1.2.0] THE UNHURRIED VOICE — the data module is 23 MB of real
   * recordings, and parsing it costs the main thread about half a second
   * (more on a slower machine). Asked for at the very first click it used
   * to land square in the middle of a world being summoned — the HUD came
   * up late and the first frames stuttered. It is now asked for politely:
   * at least 2.2 s after that first gesture, and only when the browser
   * itself reports an idle moment (with a timeout so the realm never
   * waits too long for its voice). Music fades in over ~11 s anyway —
   * the ear cannot tell the difference; the eye always could. */
  function scheduleDataRequest() {
    if (S.dataRequested || S.dataLoaded) return;
    var wait = Math.max(0, 2200 - (now() - (S.unlockAt || 0)));
    setTimeout(function () {
      if (S.dataRequested || S.dataLoaded) return;
      var go = function () { requestData(); };
      if (window.requestIdleCallback) {
        try { window.requestIdleCallback(go, { timeout: 3800 }); return; } catch (err) {}
      }
      setTimeout(go, 250);
    }, wait);
  }

  function requestData() {
    if (S.dataRequested || S.dataLoaded) return;
    S.dataRequested = true;
    loadChunk(0);
    /* the first chunk carries the title music and every interface cue —
     * the realm may speak as soon as it lands; the rest walks in politely */
    var tries = 0;
    var iv = setInterval(function () {
      var D = window.__tcAudioData;
      if (D && D.__chunksDone >= 1) { S.dataLoaded = true; clearInterval(iv); onReady(); return; }
      if (++tries > 300) { clearInterval(iv); }
    }, 100);
  }

  function loadChunk(i) {
    if (i >= DATA_SCRIPTS.length) return;
    safe(function () {
      var s = document.createElement('script');
      s.src = DATA_SCRIPTS[i] + '?v=20261201';
      s.async = true;
      s.onload = function () {
        /* a breath between chunks — the main thread renders a frame or two
         * before the next few MB of the realm arrive */
        var next = function () { loadChunk(i + 1); };
        if (window.requestIdleCallback) { try { window.requestIdleCallback(next, { timeout: 1200 }); return; } catch (err) {} }
        setTimeout(next, 140);
      };
      s.onerror = function () { warn('audio chunk ' + (i + 1) + ' failed to load — the realm speaks with what it has'); };
      document.head.appendChild(s);
    });
  }

  function unlock() {
    if (S.unlocked) { ensureRunning(); return; }
    S.unlocked = true;
    S.unlockAt = now();
    scheduleDataRequest();
    safe(function () {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        S.ctx = new AC();
        var master = S.ctx.createGain();
        var sfx = S.ctx.createGain();
        var ui = S.ctx.createGain();
        sfx.connect(master); ui.connect(master);
        master.connect(S.ctx.destination);
        S.buses = { master: master, sfx: sfx, ui: ui };
      }
      if (S.ctx && S.ctx.state === 'suspended') S.ctx.resume();
    });
    log('the realm may speak — first gesture received');
  }

  /* any later gesture: if the browser suspended us (autoplay law, tab
   * switch, OS interrupt), this is the moment we may come back */
  function ensureRunning() {
    safe(function () {
      if (S.ctx && S.ctx.state === 'suspended') S.ctx.resume();
    });
  }

  function onReady() { /* data present + unlocked → start the air */
    if (!S.unlocked || !S.dataLoaded) return;
    startAmbience();
    musicTick();
  }

  ['pointerdown', 'keydown', 'touchstart'].forEach(function (evName) {
    window.addEventListener(evName, unlock, { capture: true, once: false, passive: true });
  });
  safe(function () {
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && S.ctx && S.ctx.state === 'suspended') safe(function () { S.ctx.resume(); });
    });
  });

  /* ------------------------------------------------------------------ *
   * SECTION 2 — one-shots (Web Audio, lazily decoded)
   * ------------------------------------------------------------------ */
  function decode(name) {
    if (S.buffers[name] || S.decoding[name]) return S.buffers[name] || null;
    var D = window.__tcAudioData;
    if (!D || !D[name]) return null;
    var uri = D[name];
    S.decoding[name] = true;
    try {
      var b64 = uri.slice(uri.indexOf(',') + 1);
      var bin = atob(b64);
      var len = bin.length;
      var bytes = new Uint8Array(len);
      for (var i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
      var p = S.ctx.decodeAudioData(bytes.buffer, function (buf) {
        S.buffers[name] = buf;
        delete S.decoding[name];
        safe(function () { D[name] = null; });   // free the base64 string
      }, function () { delete S.decoding[name]; });
      if (p && p.then) p.then(function (buf) {
        S.buffers[name] = buf; delete S.decoding[name];
        safe(function () { D[name] = null; });
      }, function () { delete S.decoding[name]; });
    } catch (err) { delete S.decoding[name]; }
    return null;
  }

  var THROTTLE = {
    /* v1.1.0 — the nuisance score, paid down: anything the ear meets
     * often now waits longer before it may speak again. */
    default: 70, ui_click: 90, ui_hover: 400, chronicle: 2600,
    chop1: 180, chop2: 180, chop3: 180, place_road: 150,
    hammer: 2200, chicken: 14000, sheep: 20000, coin: 9000,
    clash1: 350, clash2: 350, sword1: 300, sword2: 300,
    bird1: 900, bird2: 900, bird3: 900, gull1: 1600, gull2: 1600, gull3: 1600, gull4: 1600,
    owl: 22000, wave1: 4000, wave2: 4000, wave3: 4000, boat_creak: 12000,
    /* stingers never machine-gun, even if two systems notice at once */
    horn: 6000, dragon: 10000, victory: 20000, fanfare: 12000,
    era_up: 8000, bell_doom: 15000, fire_burst: 6000,
  };

  /* play a one-shot. opts: {gain, rate, pan, bus('sfx'|'ui'), throttle} */
  function play(name, opts) {
    if (!S.unlocked || !S.dataLoaded || !S.ctx || !S.buses) return;
    var o = opts || {};
    var set = S.settings;
    if (effectiveMuted()) return;
    var t = now();
    var min = o.throttle != null ? o.throttle : (THROTTLE[name] != null ? THROTTLE[name] : THROTTLE.default);
    if (min > 0 && S.lastPlayed[name] && t - S.lastPlayed[name] < min) return;
    S.lastPlayed[name] = t;
    if (S.activeVoices > 16) return;              // voice cap

    var buf = decode(name);
    if (!buf) {                                    // maybe still decoding — fine, skip
      return;
    }
    safe(function () {
      var src = S.ctx.createBufferSource();
      src.buffer = buf;
      if (o.rate) src.playbackRate.value = clamp(o.rate, 0.25, 4);
      var g = S.ctx.createGain();
      var gain = (o.gain != null ? o.gain : 1);
      g.gain.value = clamp(gain, 0, 4);
      var bus = S.buses[o.bus === 'ui' ? 'ui' : 'sfx'];
      var tail = g;
      if (o.pan != null && S.ctx.createStereoPanner) {
        var p = S.ctx.createStereoPanner();
        p.pan.value = clamp(o.pan, -1, 1);
        g.connect(p); tail = p;
      }
      tail.connect(bus);
      src.connect(g);
      S.activeVoices++;
      src.onended = function () { S.activeVoices--; };
      src.start(0);
    });
  }

  /* ------------------------------------------------------------------ *
   * SECTION 3 — element voices (music + ambience loops)
   * HTMLAudio streams the embedded MP3 — light on memory, immune to the
   * file:// CORS taint that silences MediaElementSource, loopable, and
   * volume-ramped by our own mixer tick.
   * ------------------------------------------------------------------ */
  function element(name) {
    if (S.elements[name]) return S.elements[name];
    var D = window.__tcAudioData;
    if (!D || !D[name]) return null;
    var el = null;
    safe(function () {
      el = document.createElement('audio');
      el.src = D[name];
      el.loop = true;
      el.preload = 'none';
      el.volume = 0;
      /* the air moves like weather: ambience ramps in over ~3 s and out
       * over ~5 s (never a switch); music keeps its own crossfade rates */
      var isAmb = name.indexOf('amb_') === 0;
      var isMus = name.indexOf('music_') === 0;
      el._tca = {
        level: 0, target: 0,
        up: isAmb ? 0.10 : (isMus ? 0.032 : 0.55),
        down: isAmb ? 0.055 : 0.30,
        zeroSince: now(),
      };
      S.elements[name] = el;
    });
    return el;
  }

  /* mixer tick — ramps every element's volume toward its target */
  setInterval(function () {
    if (!S.settings) return;
    var set = S.settings;
    var master = effectiveMuted() ? 0 : set.master;
    /* music duck recovers here, smoothly — and the air with it */
    var m = S.music;
    if (m.duck < 1 && now() > m.duckUntil) m.duck = Math.min(1, m.duck + 0.004);
    if (S.ambDuck < 1 && now() > m.duckUntil) S.ambDuck = Math.min(1, S.ambDuck + 0.003);
    for (var name in S.elements) {
      var el = S.elements[name];
      if (!el) continue;
      var st = el._tca;
      var k = st.target > st.level ? st.up : st.down;
      st.level = st.level + (st.target - st.level) * k;
      if (Math.abs(st.target - st.level) < 0.002) st.level = st.target;
      var isMusic = name.indexOf('music_') === 0;
      var busG = isMusic ? set.music : set.ambience;
      var duck = isMusic ? S.music.duck : S.ambDuck;
      var v = clamp(master * busG * duck * st.level, 0, 1);
      safe(function () { el.volume = v; });
      if (st.target > 0.02) {
        st.zeroSince = 0;
        /* autoplay may have been refused before the first REAL gesture —
         * keep asking as long as the channel wants to be heard */
        if (el.paused) {
          safe(function () { var pr = el.play(); if (pr && pr.catch) pr.catch(function () {}); });
        }
      } else if (st.target <= 0.005 && st.level <= 0.005) {
        /* silent for a while → stop the decoder, save the CPU */
        if (!st.zeroSince) st.zeroSince = now();
        if (el && !el.paused && now() - st.zeroSince > 8000) {
          safe(function () { el.pause(); });
        }
      }
    }
  }, 90);

  function setLevel(name, target) {
    target = clamp(target, 0, 1);
    if (target > 0.02) {
      var el = element(name);
      if (!el) return;
      el._tca.target = target;
    } else if (S.elements[name]) {
      S.elements[name]._tca.target = target;
    }
  }

  /* ------------------------------------------------------------------ *
   * SECTION 4 — the world, read live (the camera-reactive scan)
   * ------------------------------------------------------------------ */
  function eng() { return S.engine; }
  function sim() { return S.sim; }

  var CATEGORY = {
    house: 'housing', townhouse: 'housing', manor: 'housing',
    castle: 'town', well: 'town', tavern: 'town', townhall: 'town', market: 'town', port: 'town',
    chapel: 'church', church: 'church',
    woodcutter: 'industry', quarry: 'industry', coal_mine: 'industry', iron_mine: 'industry',
    gold_mine: 'industry', sawmill: 'industry', stonecutter: 'industry', blacksmith: 'industry',
    warehouse: 'industry', stockpile: 'industry', shipyard: 'industry', bank: 'industry',
    archery_range: 'industry',
    farm: 'food', orchard: 'food', fishing_hut: 'food', granary: 'food', bakery: 'food',
    barracks: 'military', wood_wall: 'defense', stone_wall: 'defense',
  };

  function treeGrid(trees) {
    /* bucket alive trees into 20-unit cells for cheap radius counts */
    var g = {};
    for (var i = 0; i < trees.length; i++) {
      var t = trees[i];
      if (!t || t.alive === false) continue;
      var kx = (t.x / 20) | 0, kz = (t.z / 20) | 0;
      var k = kx + ',' + kz;
      (g[k] = g[k] || []).push(t);
    }
    return g;
  }
  function countTrees(g, x, z, r) {
    var n = 0;
    var kx0 = ((x - r) / 20) | 0, kx1 = ((x + r) / 20) | 0;
    var kz0 = ((z - r) / 20) | 0, kz1 = ((z + r) / 20) | 0;
    for (var kx = kx0; kx <= kx1; kx++) for (var kz = kz0; kz <= kz1; kz++) {
      var arr = g[kx + ',' + kz];
      if (arr) n += arr.length;
    }
    return n;
  }

  function scanWorld() {
    var e = eng();
    if (!e) return null;
    var cam = safe(function () { return e.strategicCamera && e.strategicCamera.cur; });
    if (!cam) return null;
    var gp = S.gameplay;
    var sm = S.sim;

    var r = {
      t: now(),
      x: cam.targetX || 0, z: cam.targetZ || 0,
      dist: clamp(cam.distance || 445, 26, 480),
      pitch: cam.pitch || 0.78,
      water: 0, mountain: 0, forest: 0, treesGrid: null,
      town: 0, industry: 0, farms: 0, churches: 0, houses: 0,
      townX: null, townZ: null,
      dayFrac: 0.3, night: 0, twilight: 0, overcast: 0,
      weather: 'clear', season: 'spring',
      boats: 0,
    };

    /* sky + weather */
    safe(function () {
      var st = e.sky && e.sky.state;
      if (st) {
        r.dayFrac = typeof st.dayFrac === 'number' ? st.dayFrac : 0.3;
        r.night = st.night || 0; r.twilight = st.twilight || 0; r.overcast = st.overcast || 0;
      }
    });
    safe(function () {
      var w = e.weather && e.weather.getState && e.weather.getState();
      if (w && w.state) r.weather = w.state;
    });

    /* season + trees + buildings from the sim */
    safe(function () {
      if (sm && sm.worldEvents && sm.worldEvents.season) {
        var se = sm.worldEvents.season();
        if (se && se.id) r.season = se.id;
      }
    });
    if (sm) {
      safe(function () {
        if (sm.trees && sm.trees.length) {
          /* [TC v5.13] THE STILL WOOD: the grid was re-binned over every
           * tree in the realm six hundred times a minute; the wood only
           * changes when a tree falls or stands. A quick count of the
           * living tells whether the binning must be done again. */
          var alive = 0;
          for (var ti = 0; ti < sm.trees.length; ti++) {
            var tt = sm.trees[ti];
            if (tt && tt.alive !== false) alive++;
          }
          if (S.__treeSig !== alive + ':' + sm.trees.length) {
            S.__treeSig = alive + ':' + sm.trees.length;
            S.__treeGrid = treeGrid(sm.trees);
          }
          r.treesGrid = S.__treeGrid;
        }
      });
      safe(function () {
        var bs = sm.buildings;
        if (bs && bs.size != null) {
          /* [TC v5.13] THE LAID TABLE: the realm's earshot counts were
           * recounted over every building every call — they only move when
           * a work rises, falls, or the view slides well away. Remembered
           * by view-cell and buildingVersion. */
          var k = (Math.round(r.x / 60) + ',' + Math.round(r.z / 60)) + ':' + (sm.buildingVersion || 0) + ':' + bs.size;
          if (S.__townKey !== k) {
            S.__townKey = k;
            var c = { churches: 0, houses: 0, industry: 0, farms: 0, town: 0, tx: 0, tz: 0, tn: 0 };
            bs.forEach(function (b) {
              if (!b || b.kingdomId !== 0) return;
              var cat = CATEGORY[b.type] || '';
              var dx = b.x - r.x, dz = b.z - r.z;
              var inView = (dx * dx + dz * dz) < 360000; /* 600u — a generous earshot */
              if (cat === 'church') c.churches++;
              if (!inView) return;
              if (cat === 'housing') { c.houses++; c.tx += b.x; c.tz += b.z; c.tn++; }
              else if (cat === 'industry') c.industry++;
              else if (cat === 'food') c.farms++;
              else if (cat === 'town') c.town++;
            });
            S.__townCounts = c;
          }
          var c = S.__townCounts;
          r.churches = c.churches; r.houses = c.houses; r.industry = c.industry;
          r.farms = c.farms; r.town = c.town;
          if (c.tn > 0) { r.townX = c.tx / c.tn; r.townZ = c.tz / c.tn; }
        }
      });
      safe(function () {
        if (sm.military && sm.military.boats && sm.military.boats.size != null) {
          r.boats = sm.military.boats.size;
        }
        var ts = e.tradeShips;
        if (ts && ts.ships) r.boats += ts.ships.length || 0;
      });
    }

    /* terrain under the view — 7x7 probe grid over a radius tied to zoom */
    var viewR = clamp(r.dist * 0.62, 70, 300);
    var water = 0, hSum = 0, hMax = 0, n = 0;
    safe(function () {
      for (var iz = -3; iz <= 3; iz++) for (var ix = -3; ix <= 3; ix++) {
        var px = r.x + ix * viewR / 3.2, pz = r.z + iz * viewR / 3.2;
        var h = e.heightAt ? e.heightAt(px, pz) : 0;
        if (h == null || isNaN(h)) continue;
        n++;
        hSum += h;
        if (h > hMax) hMax = h;
        if (h < 0.35) water++;
      }
    });
    if (n > 0) {
      r.water = water / n;
      r.mountain = clamp((hMax - 14) / 26, 0, 1);
    }

    /* forest density (grid count in view radius, normalized to a full wood) */
    if (r.treesGrid) {
      var cnt = countTrees(r.treesGrid, r.x, r.z, viewR);
      r.forest = clamp(cnt / (Math.PI * viewR * viewR / 340), 0, 1);
    } else {
      safe(function () {
        /* lobby fallback: the world's own scatter tables */
        var w = e.world;
        if (w && w.scatter) {
          var c = 0;
          var arrs = [w.scatter.pine, w.scatter.broadleaf];
          for (var a = 0; a < arrs.length; a++) {
            var arr = arrs[a]; if (!arr) continue;
            for (var i = 0; i < arr.length; i += 3) {   /* sampled — cheap */
              var t = arr[i];
              if (t && Math.abs(t.x - r.x) < viewR && Math.abs(t.z - r.z) < viewR) c++;
            }
          }
          r.forest = clamp(c / 240, 0, 1);
        }
      });
    }

    /* zoom bands — the ear's distance from the ground */
    r.close = clamp(1 - (r.dist - 60) / 200, 0, 1);   /* 1 at ≤60u, 0 at ≥260u */
    r.far = clamp((r.dist - 260) / 220, 0, 1);        /* 1 at ≥480u */

    S.scan = r;
    return r;
  }

  /* ------------------------------------------------------------------ *
   * SECTION 5 — the ambience mixer
   * ------------------------------------------------------------------ */
  function startAmbience() { /* channels spin up lazily via setLevel */ }

  var MIX = {};   /* channel -> computed target (for the debug panel) */

  function isLobby() {
    if (S.lobbyUp === true) return true;
    if (S.lobbyUp === false) return false;
    var e = eng();
    return !(e && e.matchBegun);
  }

  function lobbyAir() {
    /* the title screen is the realm's breathing room: MUSIC ONLY. The
     * air — birds, surf, wind, crickets — belongs to the living realm
     * of play, and fades out here the way evening fades. */
    for (var name in S.elements) {
      if (name.indexOf('music_') === 0) continue;
      if (S.elements[name] && S.elements[name]._tca) S.elements[name]._tca.target = 0;
    }
    for (var k in MIX) MIX[k] = 0;
  }

  /* a slow swell per bed, so none sits still long enough to become the
   * noise a brain tunes out (a constant bed reads as static, not air) */
  var BREATH = { ocean: [41, 1.7], wind: [53, 4.1], birds: [61, 2.9], rain: [43, 0.7], snow: [47, 2.3] };
  function breathe(name) {
    var b = BREATH[name]; if (!b) return 1;
    return 0.88 + 0.12 * Math.sin((now() / 1000) * (Math.PI * 2 / b[0]) + b[1]);
  }

  function ambienceTick() {
    if (!S.unlocked || !S.dataLoaded) return;
    if (isLobby()) { lobbyAir(); return; }       /* lobby: music only */
    var r = scanWorld();
    if (!r) return;
    var night = r.night;
    var day = 1 - night;
    var dawn = clamp(1 - Math.abs(r.dayFrac - 0.24) / 0.10, 0, 1);  /* ~6am */
    var dusk = clamp(1 - Math.abs(r.dayFrac - 0.76) / 0.10, 0, 1);  /* ~6pm */
    var winter = r.season === 'winter' ? 1 : 0;
    var autumn = r.season === 'autumn' ? 1 : 0;
    var spring = r.season === 'spring' ? 1 : 0;
    var rainy = (r.weather === 'rain') ? 0.55 : (r.weather === 'storm' ? 1 : 0);
    var snowy = r.weather === 'snow' ? 1 : 0;
    var cloudy = (r.weather === 'cloudy' || r.weather === 'storm') ? 1 : 0;

    /* --- water: the sea speaks when the eye rests on it ------------- */
    var ocean = Math.pow(r.water, 1.35) * lerp(0.55, 1, r.close * 0.6 + 0.4);
    if (r.far > 0) ocean *= lerp(1, 0.7, r.far);        /* survey height: a wide hush */
    ocean *= 0.75 * breathe('ocean');
    MIX.ocean = ocean; setLevel('amb_ocean', ocean);

    /* --- wind: altitude, zoom, weather, winter ----------------------- */
    var wind = 0.09 + 0.24 * r.mountain + 0.22 * r.far + 0.12 * cloudy;
    wind *= (1 + 0.6 * winter);
    wind = clamp(wind, 0, 1) * 0.8 * breathe('wind');
    var windChan = (winter > 0.5) ? 'amb_wind_winter' : (r.mountain > 0.55 ? 'amb_wind_mountain' : 'amb_wind');
    MIX.wind = wind;
    setLevel(windChan, wind);
    if (windChan !== 'amb_wind') setLevel('amb_wind', 0);
    if (windChan !== 'amb_wind_winter') setLevel('amb_wind_winter', 0);
    if (windChan !== 'amb_wind_mountain') setLevel('amb_wind_mountain', 0);

    /* --- birds: day, forest, season, weather ------------------------- */
    var seasonBirds = winter > 0.5 ? 0.12 : (autumn > 0.5 ? 0.55 : (spring > 0.5 ? 1.0 : 0.85));
    var birds = clamp(r.forest * 0.85 + 0.08, 0, 1) * day * seasonBirds * (1 - 0.75 * Math.max(rainy, snowy));
    birds *= lerp(0.75, 1, r.close) * 0.6 * breathe('birds');   /* a hint, not a chorus */
    var birdsChan = (autumn > 0.5 && !winter) ? 'amb_birds_autumn' : 'amb_birds';
    MIX.birds = birds; setLevel(birdsChan, birds);
    if (birdsChan !== 'amb_birds') setLevel('amb_birds', 0);
    if (birdsChan !== 'amb_birds_autumn') setLevel('amb_birds_autumn', 0);

    /* --- night insects ----------------------------------------------- */
    var nightBugs = night * (1 - 0.8 * winter) * clamp(1 - r.water, 0.25, 1) * 0.6;
    MIX.night = nightBugs;
    setLevel('amb_night', nightBugs * 0.8);
    setLevel('amb_crickets', nightBugs * lerp(0.5, 1, spring));

    /* --- rain / storm / snow hush ------------------------------------- */
    MIX.rain = rainy; setLevel('amb_rain', rainy * 0.55 * breathe('rain'));
    MIX.storm = (r.weather === 'storm') ? 1 : 0; setLevel('amb_storm', r.weather === 'storm' ? 0.6 : 0);
    MIX.snow = snowy; setLevel('amb_snow', snowy * 0.35 * breathe('snow'));

    /* --- dawn mist / evening calm — the day's shoulders --------------- */
    MIX.morning = dawn * 0.38; setLevel('amb_morning', dawn * 0.38 * (1 - rainy));
    MIX.evening = dusk * 0.34; setLevel('amb_evening', dusk * 0.34 * (1 - rainy));

    /* --- fire: only while a blaze runs (event-driven) ------------------ */
    var fire = (S.fireUntil > now()) ? 0.5 : 0;
    MIX.fire = fire; setLevel('amb_fire', fire);

    /* --- detail scheduler: the close-up world speaks ------------------ */
    detailTick(r, { dawn: dawn, dusk: dusk, day: day, night: night, winter: winter });

    /* --- camera flights get a breath of air --------------------------- */
    if (S.lastCamera) {
      var dCam = Math.hypot(r.x - S.lastCamera.x, r.z - S.lastCamera.z);
      if (dCam > 150 && now() - S.lastWhoosh > 5000) {
        S.lastWhoosh = now();
        play('swing', { gain: 0.18, rate: 0.55 });
      }
    }
    S.lastCamera = { x: r.x, z: r.z };
  }

  /* ------------------------------------------------------------------ *
   * SECTION 6 — the detail scheduler (one-shots placed in the world)
   * ------------------------------------------------------------------ */
  function panFor(x, z) {
    /* pan by screen direction: rotate world offset into view space by -yaw */
    var r = S.scan; if (!r) return 0;
    var yaw = safe(function () { return (eng().strategicCamera.cur.yaw || 0); });
    var dx = x - r.x, dz = z - r.z;
    var c = Math.cos(yaw), s = Math.sin(yaw);
    var rx = dx * c - dz * s;
    return clamp(rx / (r.dist * 0.9), -0.85, 0.85);
  }
  function distGain(x, z, reach) {
    var r = S.scan; if (!r) return 0.5;
    var d = Math.hypot(x - r.x, z - r.z);
    return clamp(1 - d / (reach || 260), 0, 1);
  }

  function detailTick(r, ctx) {
    var t = now();
    if (t < S.detailNext) return;
    /* v1.1.0 — a curated playlist, not a wall of sound: one detail
     * moment every 5–11 s, each randomized in time, pitch and place,
     * so nothing ever ticks like a metronome */
    S.detailNext = t + rnd(5000, 11000);
    if (effectiveMuted()) return;
    if (isLobby()) return;

    /* single birds in the branches, when the eye is near the canopy */
    if (ctx.day > 0.3 && MIX.birds > 0.12 && r.close > 0.15) {
      if (Math.random() < 0.30 * MIX.birds) {
        play(pick(['bird1', 'bird2', 'bird3']), {
          gain: 0.20 * MIX.birds * lerp(0.5, 1, r.close),
          rate: rnd(0.92, 1.1), pan: rnd(-0.7, 0.7),
        });
      }
    }
    /* gulls over the water */
    if (r.water > 0.22 && ctx.day > 0.2) {
      if (Math.random() < 0.22 * r.water) {
        play(pick(['gull1', 'gull2', 'gull3', 'gull4']), {
          gain: 0.16 * r.water * lerp(0.4, 1, r.close), rate: rnd(0.95, 1.08), pan: rnd(-0.8, 0.8),
        });
      }
    }
    /* single waves breaking, close to shore */
    if (r.water > 0.3 && r.close > 0.1) {
      if (Math.random() < 0.20 * r.water * r.close) {
        play(pick(['wave1', 'wave2', 'wave3']), { gain: 0.26 * r.water * lerp(0.35, 1, r.close), rate: rnd(0.9, 1.05) });
      }
    }
    /* the owl owns the night woods */
    if (ctx.night > 0.5 && r.forest > 0.15 && Math.random() < 0.08) {
      play('owl', { gain: 0.22, pan: rnd(-0.6, 0.6) });
    }
    /* frogs by still water on warm nights */
    if (ctx.night > 0.4 && r.season !== 'winter' && r.water > 0.1 && r.water < 0.5 && Math.random() < 0.05) {
      play('frog', { gain: 0.14, pan: rnd(-0.5, 0.5) });
    }
    /* town life: hammers, chickens, sheep, coins — the works make noise */
    if (ctx.day > 0.25 && r.close > 0.2) {
      if (r.industry > 2 && Math.random() < 0.16) {
        play('hammer', { gain: 0.17 * lerp(0.4, 1, r.close), rate: rnd(0.9, 1.15), pan: rnd(-0.6, 0.6) });
      }
      if (r.houses > 3 && Math.random() < 0.10) {
        play('chicken', { gain: 0.12 * lerp(0.4, 1, r.close), pan: rnd(-0.6, 0.6) });
      }
      if (r.farms > 2 && Math.random() < 0.06) {
        play('sheep', { gain: 0.11 * lerp(0.4, 1, r.close), pan: rnd(-0.6, 0.6) });
      }
      if ((r.town > 2 || r.churches > 0) && Math.random() < 0.05) {
        play('coin', { gain: 0.09, pan: rnd(-0.4, 0.4) });
      }
      if (r.industry > 1 && Math.random() < 0.08) {
        play('saw', { gain: 0.12 * lerp(0.4, 1, r.close), rate: rnd(0.9, 1.2), pan: rnd(-0.6, 0.6) });
      }
    }
    /* boats creak at anchor */
    if (r.boats > 0 && r.water > 0.05 && Math.random() < 0.10) {
      play('boat_creak', { gain: 0.14, rate: rnd(0.85, 1.1), pan: rnd(-0.7, 0.7) });
    }
  }

  /* ------------------------------------------------------------------ *
   * SECTION 7 — the music director
   * ------------------------------------------------------------------ */
  var DAY_LIST = ['music_day_a', 'music_day_b'];

  function musicMode() {
    if (isLobby()) return 'menu';
    var r = S.scan;
    if (r && r.night > 0.55) return 'night';
    return 'day';
  }

  function duckMusic(amount, ms) {
    S.music.duck = amount;
    S.music.duckUntil = now() + (ms || 6000);
    /* the air steps back under the moment as well, a little less */
    S.ambDuck = Math.min(S.ambDuck, clamp((amount || 0.3) + 0.2, 0.45, 0.75));
  }

  function musicTick() {
    if (!S.unlocked || !S.dataLoaded) return;
    var m = S.music;

    var mode = musicMode();
    if (m.mode !== mode) {
      m.mode = mode;
      m.idx = 0;
      crossfadeTo(trackFor(mode));
    } else if (!m.current) {
      crossfadeTo(trackFor(mode));            /* first breath after unlock */
    } else if (m.current) {
      var el = S.elements[m.current];
      if (!el) {
        /* [v1.2.0] the data arrives in polite chunks — a track chosen before
         * its chunk landed used to wait silently for the rotation; it is
         * taken up the moment it walks in */
        el = element(m.current);
        if (el) { el._tca.up = 0.032; el._tca.down = 0.05; el._tca.target = 0.8; log('music \u2192', m.current, '(arrived late)'); }
      }
      /* rotate when a track has sung a while (loop=true keeps it breathing;
       * we still rotate every ~3.5 min so the ear never tires) */
      if (el && !el.paused && now() - (m.since || 0) > 210000) {
        m.idx = (m.idx + 1) % DAY_LIST.length;
        crossfadeTo(trackFor(mode));
      }
    }
  }

  function trackFor(mode) {
    if (mode === 'menu') return 'music_menu';
    if (mode === 'night') return 'music_night';
    return DAY_LIST[S.music.idx % DAY_LIST.length];
  }

  function crossfadeTo(name) {
    if (!name) return;
    var m = S.music;
    if (m.current === name) return;
    m.since = now();
    /* fade the old out */
    if (m.current) {
      var old = S.elements[m.current];
      if (old) { old._tca.target = 0; old._tca.down = 0.06; }
    }
    m.current = name;
    var el = element(name);
    if (el) {
      el._tca.up = 0.032; el._tca.down = 0.05;   /* ~11 s fade-in */
      el._tca.target = 0.8;
    }
    log('music →', name);
  }

  setInterval(musicTick, 4000);

  /* ------------------------------------------------------------------ *
   * SECTION 8 — events: the chronicle speaks, the realm answers
   *
   * The engine already owns an event pump — playEventSounds(renderEvents)
   * — that sees every site founded, every building raised, every tree
   * that falls (with its exact position), every settler, era and war
   * alert. We ride that pump (call-through, never replacing behavior)
   * and play REAL recordings where it used to squeeze out synthesized
   * beeps. The synth itself (gameplay.sfx) is retired: its play() now
   * routes to us, so no note-sounds remain anywhere in the realm.
   * ------------------------------------------------------------------ */
  function patchAddEvent() {
    var sm = sim();
    if (!sm || typeof sm.addEvent !== 'function') return;
    if (S.addEventPatchedFor === sm) return;
    S.addEventPatchedFor = sm;
    safe(function () {
      var orig = sm.addEvent.bind(sm);
      sm.addEvent = function () {
        try { onChronicle.apply(null, arguments); } catch (err) {}
        return orig.apply(sm, arguments);
      };
    });
  }

  function patchGameplay() {
    var gp = S.gameplay;
    if (!gp || S.eventsPatchedFor === gp) return;
    S.eventsPatchedFor = gp;
    safe(function () {
      /* 1 — ride the engine's own event pump (call-through) */
      if (typeof gp.playEventSounds === 'function') {
        var origPES = gp.playEventSounds.bind(gp);
        gp.playEventSounds = function (events) {
          safe(function () { onRenderEvents(events); });
          return origPES(events);
        };
      }
      /* 2 — retire the synthesized beeps: sfx.play routes to us now.
       *    (The engine's own "random notes" are exactly what this
       *    update replaces with real recordings.) */
      if (gp.sfx && typeof gp.sfx.play === 'function') {
        gp.sfx.play = function (name) {
          if (name === 'claim') play('coin', { gain: 0.28 });
          return undefined;
        };
        /* 3 — the engine's own HUD mute button now mutes the whole
         *    realm — one switch, both systems, always truthful. */
        if (typeof gp.sfx.setMuted === 'function') {
          var origMute = gp.sfx.setMuted.bind(gp.sfx);
          gp.sfx.setMuted = function (m) {
            var r = origMute(m);
            safe(function () {
              S.settings.muted = !!m;
              saveSettings(); applyBusGains(); applyMuteVisual();
            });
            return r;
          };
        }
        /* honour a mute chosen in an earlier session */
        if (gp.sfx.muted && !S.settings.muted) {
          S.settings.muted = true;
          saveSettings(); applyBusGains();
        }
      }
    });
  }

  function onRenderEvents(events) {
    if (!events || !events.length) return;
    for (var i = 0; i < events.length; i++) {
      var t = events[i];
      if (!t || !t.type) continue;
      switch (t.type) {
        case 'site-founded':
          if (t.kingdomId === 0) onSiteFounded(t.x, t.z);
          break;
        case 'building-complete':
          onBuildingCompleteEvent(t.buildingId);
          break;
        case 'tree-fell':
          onTreeFell(t.x, t.z);
          break;
        case 'tree-cleared':
          onTreeCleared(t.index);
          break;
        case 'settler-arrived':
          break;
        case 'level-up':
          if (t.kingdomId === 0) play('era_up', { gain: 0.26 });
          break;
        case 'era-reached':
          if (t.kingdomId === 0) {
            play('fanfare', { gain: 0.5 });
            duckMusic(0.3, 9000);
          }
          break;
        case 'res-gained':
          if (t.lucky && t.kingdomId === 0) play('coin', { gain: 0.22 });
          break;
      }
    }
  }

  function buildingAt(x, z) {
    var sm = sim();
    if (!sm || !sm.buildings) return null;
    var found = null;
    sm.buildings.forEach(function (b) {
      if (found || !b) return;
      if (Math.abs(b.x - x) < 3 && Math.abs(b.z - z) < 3) found = b;
    });
    return found;
  }

  function onSiteFounded(x, z) {
    var r = S.scan;
    if (!r || r.dist > 470) return;
    var b = buildingAt(x, z);
    var type = b ? b.type : '';
    var cat = CATEGORY[type] || '';
    var g = 0.4 * distGain(x, z, 340);
    if (g < 0.06) return;
    if (cat === 'defense') play('place_wall', { gain: g, pan: panFor(x, z), rate: rnd(0.95, 1.05) });
    else if (cat === 'industry' || cat === 'military') play('place_stone', { gain: g * 0.9, pan: panFor(x, z) });
    else play('place_wood', { gain: g, pan: panFor(x, z), rate: rnd(0.94, 1.06) });
  }

  function onBuildingCompleteEvent(id) {
    var sm = sim();
    var b = sm && sm.buildings && sm.buildings.get ? sm.buildings.get(id) : null;
    if (!b || b.kingdomId !== 0) return;
    var r = S.scan;
    if (!r || r.dist > 470) return;
    var g = 0.48 * distGain(b.x, b.z, 360);
    if (g < 0.06) return;
    var cat = CATEGORY[b.type] || '';
    if (cat === 'housing') {
      play('place_wood', { gain: g, rate: rnd(0.9, 1.05), pan: panFor(b.x, b.z) });
      play('ui_confirm', { gain: 0.15, bus: 'ui' });
      return;
    }
    if (cat === 'defense') { play('place_wall', { gain: g, pan: panFor(b.x, b.z) }); return; }
    if (cat === 'town' || cat === 'industry' || cat === 'military') {
      play('hammer', { gain: g, rate: rnd(0.9, 1.1), pan: panFor(b.x, b.z) });
      play('place_stone', { gain: g * 0.8, pan: panFor(b.x, b.z) });
      return;
    }
    play('place_wood', { gain: g, pan: panFor(b.x, b.z) });
  }

  function onTreeFell(x, z) {
    var r = S.scan;
    if (!r || r.dist > 480) return;
    var g = 0.45 * distGain(x, z, 380);
    if (g < 0.06) return;
    play(pick(['treefall1', 'treefall2']), { gain: g, pan: panFor(x, z), throttle: 1800 });
  }

  function onTreeCleared(index) {
    /* cut-box clearing: the registry keeps the tree's place */
    var sm = sim();
    var tr = sm && sm.trees && sm.trees[index | 0];
    if (tr) onTreeFell(tr.x, tr.z);
    else play(pick(['treefall1', 'treefall2']), { gain: 0.32, throttle: 1800 });
  }

  function onChronicle(kingdomId, type, text) {
    if (kingdomId !== 0 || typeof text !== 'string') return;
    var t = now();
    /* every line of the chronicle gets a soft quill */
    if (t - S.lastQuill > 2600) {
      S.lastQuill = t;
      play('chronicle', { gain: 0.22, bus: 'ui' });
    }
    var low = text.toLowerCase();

    if (/dragon/.test(low)) {
      play('dragon', { gain: 0.6 }); duckMusic(0.25, 8000);
    } else if (/fire|blaze|burn/.test(low)) {
      play('fire_burst', { gain: 0.45 });
      S.fireUntil = t + 25000;
    }
    /* [v1.1.1] war stingers are retired — war alerts, victory fanfares and
     * the defeat knell are silent by request; era fanfares still ride the
     * engine's own era-reached render event. */
  }

  /* demolition watch: the engine has no render event for a work erased
   * by the player's own hand, so the buildings map is diffed for removals
   * only (placement and completion are event-driven, above). */
  function removalsTick() {
    var sm = sim();
    if (!sm || !sm.buildings) return;
    safe(function () {
      var cur = new Map();
      sm.buildings.forEach(function (b) {
        if (b && b.kingdomId === 0) cur.set(b.id, { x: b.x, z: b.z });
      });
      if (S.prevBuild) {
        var removed = 0;
        S.prevBuild.forEach(function (v, id) {
          if (!cur.has(id) && removed < 2) {
            removed++;
            var r = S.scan;
            if (r && r.dist < 420) {
              var g = 0.38 * distGain(v.x, v.z, 300);
              if (g > 0.08) play('demolish', { gain: g, pan: panFor(v.x, v.z) });
            }
          }
        });
      }
      S.prevBuild = cur;
    });
  }

  /* the day itself: dawn rooster, the church's hours */
  function dayTick() {
    safe(function () {
      var r = S.scan;
      var sm = sim();
      if (!r || !sm) return;
      var day = Math.floor((sm.time || 0) / 150); /* daySeconds = 150 */
      if (S.prevDay >= 0 && day !== S.prevDay) {
        /* a new morning: rooster near town */
        if (r.night > 0.25 || r.dayFrac < 0.3) {
          if (r.houses > 2 && r.close > 0.1) play('chicken', { gain: 0.18 * lerp(0.4, 1, r.close), pan: rnd(-0.5, 0.5) });
        }
      }
      S.prevDay = day;
    });
  }

  /* ------------------------------------------------------------------ *
   * SECTION 9 — the hand's own tools (canvas interaction sounds)
   * ------------------------------------------------------------------ */
  function interactionMode() {
    return safe(function () {
      var gp = S.gameplay || (eng() && eng().gameplay);
      return gp && gp.interaction && gp.interaction.mode;
    }) || 'normal';
  }

  function onCanvasDrag() {
    var mode = interactionMode();
    var t = now();
    if (mode === 'road') {
      if (t - S.roadTickAt > 210) {
        S.roadTickAt = t;
        play('place_road', { gain: 0.24, rate: rnd(0.9, 1.15) });
      }
    } else if (mode === 'cut') {
      if (t - S.chopTickAt > 330) {
        S.chopTickAt = t;
        play(pick(['chop1', 'chop2', 'chop3']), { gain: 0.3, rate: rnd(0.9, 1.12) });
      }
    }
  }

  safe(function () {
    document.addEventListener('pointermove', function (ev) {
      if (!ev || ev.buttons !== 1) return;
      if (!ev.target || ev.target.tagName !== 'CANVAS') return;
      if (!S.unlocked) return;
      onCanvasDrag();
    }, { passive: true });
    document.addEventListener('pointerdown', function (ev) {
      if (!ev || !ev.target || ev.target.tagName !== 'CANVAS') return;
      if (!S.unlocked) return;
      var mode = interactionMode();
      if (mode === 'cut') play(pick(['chop1', 'chop2', 'chop3']), { gain: 0.33, rate: rnd(0.9, 1.1) });
      else if (mode === 'road') play('place_road', { gain: 0.26 });
    }, { passive: true });
  });

  /* ------------------------------------------------------------------ *
   * SECTION 10 — the interface's own voice
   * ------------------------------------------------------------------ */
  safe(function () {
    document.addEventListener('pointerdown', function (ev) {
      if (!S.unlocked || !ev || !ev.target) return;
      if (ev.target.tagName === 'CANVAS') return;
      var el = ev.target.closest ? ev.target.closest('button, [role="button"], a, summary, .tc-clickable, [class*="tab"], [class*="card"]') : null;
      if (el) play('ui_click', { gain: 0.3, bus: 'ui' });
    }, { capture: true, passive: true });
    document.addEventListener('mouseover', function (ev) {
      if (!S.unlocked || !ev || !ev.target) return;
      if (ev.target.tagName === 'CANVAS') return;
      var el = ev.target.closest ? ev.target.closest('button, [role="button"], a, summary') : null;
      if (el) play('ui_hover', { gain: 0.14, bus: 'ui' });
    }, { capture: true, passive: true });
    window.addEventListener('keydown', function (ev) {
      if (!S.unlocked) return;
      /* [v1.3.0] THE YIELDED KEY — bare M is the armies' MARCH hotkey
       * when a host stands selected; their capture-phase listener eats
       * it first, and this one fired anyway on the way, so the realm
       * marched AND went silent in one keystroke. Mute now answers
       * only when no host is selected (the armies' layer owns M then),
       * and SHIFT+M always mutes, selection or no. */
      if (ev && (ev.key === 'm' || ev.key === 'M') && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        /* never while the hand is writing — the ruler's name, the seed */
        var tgt = ev.target;
        if (tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA' || tgt.isContentEditable)) return;
        var wantMute;
        if (ev.shiftKey) {
          wantMute = !S.settings.muted;            // SHIFT+M: always ours
        } else {
          var armiesSel = false;
          try {
            var A = window.__tcArmies;
            armiesSel = !!(A && A.selection && A.selection.length);
          } catch (e) { armiesSel = false; }
          if (armiesSel) return;                   // the host hears the M
          wantMute = !S.settings.muted;
        }
        setMuted(wantMute);
        if (!wantMute) play('ui_confirm', { gain: 0.25, bus: 'ui' });
      }
    });
  });

  /* ------------------------------------------------------------------ *
   * SECTION 11 — the realm's voice, at home in the game's own UI
   *
   * The volume controls live INSIDE the engine's Options panel (Esc →
   * "World settings"), rendered in that panel's own stone-and-amber
   * language (its Cinzel crests, its Geist rows) and re-injected
   * whenever React mounts it. A small speaker toggle keeps the title
   * screen company — mute only, for the lobby is music-only. M still
   * mutes anywhere. The old floating island is retired.
   * ------------------------------------------------------------------ */
  var SECTION_ID = 'tca-sound-section';
  var LOBBY_BTN_ID = 'tca-lobby-mute';
  var STYLE_ID = 'tca-style';

  var ICON_ON =
    '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">' +
    '<path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/>' +
    '<path d="M16.5 8.5a5 5 0 0 1 0 7" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round"/>' +
    '<path d="M18.8 6.2a8.2 8.2 0 0 1 0 11.6" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round" opacity="0.55"/>' +
    '</svg>';
  var ICON_OFF =
    '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">' +
    '<path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/>' +
    '<path d="M16 9l6 6M22 9l-6 6" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round"/>' +
    '</svg>';

  function ensureUI() {
    injectOptionsSection();
    ensureLobbyMute();
  }

  /* the shared look — the Options panel's own stone & amber, its fonts */
  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = [
      /* the section, a citizen of the World-settings panel */
      '#' + SECTION_ID + '{margin-top:10px;border-top:1px solid rgba(149,61,0,.2);padding-top:8px;user-select:none;}',
      '#' + SECTION_ID + ' .tca-h{display:flex;align-items:center;gap:6px;margin-bottom:1px;',
      'font-family:Cinzel,Alegreya,Georgia,serif;font-weight:700;font-size:9px;',
      'letter-spacing:.18em;text-transform:uppercase;color:rgba(254,230,133,.6);}',
      '#' + SECTION_ID + ' .tca-h svg{color:rgba(255,210,54,.8);flex:none;}',
      '#' + SECTION_ID + ' .tca-sub{margin:0 0 2px 20px;color:#79716b;font-size:9px;letter-spacing:.04em;}',
      '#' + SECTION_ID + ' .tca-row{display:flex;align-items:center;gap:7px;margin:6px 0;}',
      '#' + SECTION_ID + ' .tca-row label{flex:0 0 84px;min-width:0;color:#d6d3d1;font-size:11px;',
      'font-family:Geist,"Geist Fallback",Arial,sans-serif;cursor:pointer;}',
      '#' + SECTION_ID + ' input[type=range]{flex:1;min-width:0;height:14px;cursor:pointer;accent-color:#dd7400;}',
      '#' + SECTION_ID + ' .tca-v{flex:0 0 24px;text-align:right;color:#79716b;font-size:10px;',
      'font-family:Geist,"Geist Fallback",Arial,sans-serif;}',
      '#' + SECTION_ID + ' .tca-foot{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:8px;}',
      '#' + SECTION_ID + ' .tca-mute{cursor:pointer;border-radius:6px;padding:2px 8px;font-size:10px;font-weight:600;',
      'letter-spacing:.08em;color:#a6a09b;border:1px solid rgba(68,64,59,.6);background:rgba(28,25,23,.6);',
      'font-family:Geist,"Geist Fallback",Arial,sans-serif;transition:color .15s,border-color .15s;}',
      '#' + SECTION_ID + ' .tca-mute:hover{color:#fee685;border-color:rgba(221,116,0,.5);}',
      '#' + SECTION_ID + ' .tca-note{color:#57534d;font-size:9px;letter-spacing:.03em;}',
      '#' + SECTION_ID + ' .tca-cred{margin:6px 0 0;color:#57534d;font-size:9px;line-height:1.45;}',
      /* the title screen's small corner switch */
      /* [v1.2.0] THE CORNER SWITCH — top right, wearing the game's own
       * icon-button dress: stone-900 glass, stone-700 edge, stone-300 sigil,
       * the amber it turns on hover — the very language of the Back buttons. */
      '#' + LOBBY_BTN_ID + '{position:fixed;top:14px;right:14px;z-index:60;width:30px;height:30px;',
      'display:none;align-items:center;justify-content:center;cursor:pointer;border-radius:6px;',
      'background:rgba(28,25,23,.7);color:#d6d3d1;border:1px solid rgba(68,64,60,.7);',
      'backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);',
      'box-shadow:0 2px 10px rgba(0,0,0,.35);transition:border-color .15s,color .15s,background-color .15s;}',
      '#' + LOBBY_BTN_ID + ':hover{border-color:rgba(245,158,11,.5);color:#fde68a;background:rgba(41,37,36,.85);}',
      '#' + LOBBY_BTN_ID + '.tca-muted{color:#78716c;}',
      '#' + LOBBY_BTN_ID + '.tca-show{display:flex;}',
    ].join('');
    safe(function () { document.head.appendChild(st); });
  }

  function row(label, key) {
    return '<div class="tca-row"><label for="tca-r-' + key + '">' + label + '</label>' +
      '<input type="range" id="tca-r-' + key + '" min="0" max="1" step="0.01" aria-label="' + label + ' volume">' +
      '<span class="tca-v" id="tca-v-' + key + '">0</span></div>';
  }

  /* inject the sound section into the engine's own Options panel */
  function injectOptionsSection() {
    safe(function () {
      var aside = document.querySelector('aside[aria-label="World settings"]');
      if (!aside) return;
      if (document.getElementById(SECTION_ID)) return;
      injectStyle();
      var sec = document.createElement('div');
      sec.id = SECTION_ID;
      sec.innerHTML = [
        '<div class="tca-h">' + ICON_ON + '<span>The realm\u2019s voice</span></div>',
        '<div class="tca-sub">volumes \u2014 saved for every visit</div>',
        row('Master', 'master'), row('Music', 'music'), row('Air &amp; nature', 'ambience'),
        row('Deeds &amp; battle', 'sfx'), row('Interface', 'ui'),
        '<div class="tca-foot"><button type="button" class="tca-mute" id="tca-mute">MUTE (M)</button>',
        '<span class="tca-note">M mutes anywhere</span></div>',
        '<p class="tca-cred">Real recordings \u2014 CC0 / CC-BY, credited in AUDIO-CREDITS.txt.</p>',
      ].join('');
      aside.appendChild(sec);

      ['master', 'music', 'ambience', 'sfx', 'ui'].forEach(function (key) {
        var input = sec.querySelector('#tca-r-' + key);
        var out = sec.querySelector('#tca-v-' + key);
        if (!input) return;
        input.value = S.settings[key];
        out.textContent = Math.round(S.settings[key] * 100);
        input.addEventListener('input', function () {
          S.settings[key] = clamp(parseFloat(input.value) || 0, 0, 1);
          out.textContent = Math.round(S.settings[key] * 100);
          saveSettings();
          applyBusGains();
        });
        input.addEventListener('change', function () { play('ui_tick', { gain: 0.22, bus: 'ui' }); });
      });
      var mute = sec.querySelector('#tca-mute');
      if (mute) mute.addEventListener('click', function () {
        setMuted(!S.settings.muted);
        play('ui_confirm', { gain: 0.2, bus: 'ui' });
      });
      applyMuteVisual();
    });
  }

  /* the title screen's small corner switch (mute only — lobby is music) */
  function ensureLobbyMute() {
    safe(function () {
      var btn = document.getElementById(LOBBY_BTN_ID);
      if (!btn) {
        injectStyle();
        btn = document.createElement('button');
        btn.id = LOBBY_BTN_ID;
        btn.type = 'button';
        btn.title = 'The realm\u2019s voice (M) \u2014 full settings live in Options during play';
        btn.setAttribute('aria-label', 'Mute sounds');
        btn.innerHTML = ICON_ON;
        btn.addEventListener('click', function (e) {
          e.stopPropagation();
          setMuted(!S.settings.muted);
          if (!S.settings.muted) play('ui_confirm', { gain: 0.2, bus: 'ui' });
        });
        document.body.appendChild(btn);
      }
      btn.classList.toggle('tca-show', !!isLobby());
      /* [v7.3] THE ROYAL COURT'S OWN CORNER: the online hub pins its
       * FRIENDS pill at this very corner (top 14, right 16). While the
       * hub stands, the mute switch steps one row beneath it — the same
       * corner, two tidy rows, nothing covered. */
      var hubUp = !!document.getElementById('tc-ol-hubwrap');
      var top = hubUp ? '58px' : '';
      if (btn.style.top !== top) btn.style.top = top;
      btn.innerHTML = effectiveMuted() ? ICON_OFF : ICON_ON;
      btn.classList.toggle('tca-muted', effectiveMuted());
      btn.setAttribute('aria-label', effectiveMuted() ? 'Unmute sounds' : 'Mute sounds');
    });
  }

  function applyBusGains() {
    safe(function () {
      if (S.buses && S.ctx) {
        var st = S.settings;
        var m = effectiveMuted() ? 0 : st.master;
        S.buses.master.gain.value = m;
        S.buses.sfx.gain.value = st.sfx;
        S.buses.ui.gain.value = st.ui;
      }
    });
  }

  function setMuted(muted) {
    S.settings.muted = !!muted;
    saveSettings();
    applyBusGains();
    applyMuteVisual();
    /* keep the engine's own HUD mute button truthful (it shows the
     * chronicle-voice icon). The patched engine setMuted writes our
     * state directly, so this cannot recurse. While the PORTAL holds
     * the mute, the engine's icon too shows silence — whatever the
     * player's own preference is, nothing is heard, and the icon
     * must not promise otherwise. */
    safe(function () {
      var gp = S.gameplay;
      var want = effectiveMuted();
      if (gp && gp.sfx && gp.sfx.muted !== want && typeof gp.sfx.setMuted === 'function') {
        gp.sfx.setMuted(want);
      }
    });
  }

  /* [v1.4.0] THE PORTAL'S WORD — one public door for tc_cloud to relay
   * game.settings.muteAudio. While it stands it overrides everything:
   *   portal mute → realm silent, whatever the player chose;
   *   portal lift → the player's own preference stands again
   *                (mute stays mute; unmute returns as it was).
   * Idempotent: same value twice changes nothing, says nothing. */
  function setPortalMute(muted) {
    var want = !!muted;
    if (S.portalMuted === want) return S.portalMuted;
    S.portalMuted = want;
    log('the portal ' + (want ? 'demands silence — obeyed' : 'releases the realm\u2019s voice'));
    applyBusGains();
    applyMuteVisual();
    safe(function () {
      var gp = S.gameplay;
      var eff = effectiveMuted();
      if (gp && gp.sfx && gp.sfx.muted !== eff && typeof gp.sfx.setMuted === 'function') {
        gp.sfx.setMuted(eff);
      }
    });
    return S.portalMuted;
  }
  function applyMuteVisual() {
    safe(function () {
      /* [v1.4.0] the icons tell the truth of what is HEARD: portal mute
       * silences too, and no icon may promise a voice that cannot play */
      var m = document.getElementById('tca-mute');
      if (m) m.textContent = effectiveMuted() ? 'UNMUTE (M)' : 'MUTE (M)';
      var lb = document.getElementById(LOBBY_BTN_ID);
      if (lb) {
        lb.innerHTML = effectiveMuted() ? ICON_OFF : ICON_ON;
        lb.classList.toggle('tca-muted', effectiveMuted());
        lb.setAttribute('aria-label', effectiveMuted() ? 'Unmute sounds' : 'Mute sounds');
      }
    });
  }

  /* ------------------------------------------------------------------ *
   * SECTION 12 — boot / teardown / debug
   * ------------------------------------------------------------------ */
  function ensurePatched() {
    var e = window.__engine;
    if (!e) return;
    if (S.engine !== e) {
      S.engine = e;
      S.addEventPatchedFor = null;   /* new engine instance → new sim */
    }
    var lobbyUp = S.lobbyUp === true || (S.lobbyUp == null && !e.matchBegun);
    var gp = safe(function () { return e.gameplay || (e.getGameplay && e.getGameplay()); });
    if (!gp || !gp.sim || lobbyUp) {
      if (S.ready) teardown();
      /* the title screen keeps its music only — the air waits for play */
      S.gameplay = null; S.sim = null;
      return;
    }
    var sm = gp.sim;
    if (S.sim === sm && S.ready) return;
    S.gameplay = gp; S.sim = sm; S.ready = true;
    S.prevBuild = null; S.eventsPatchedFor = null; S.prevDay = -1;
    patchAddEvent();
    patchGameplay();
    ensureUI();
  }

  function teardown() {
    S.ready = false;
    S.sim = null; S.gameplay = null;
    S.prevBuild = null;
  }

  window.addEventListener('tc-lobby', function (ev) {
    S.lobbyUp = !!(ev && ev.detail && ev.detail.visible);
    safe(ensureLobbyMute);          /* the corner switch follows the lobby */
  });

  /* the shared clock — everything reads one snapshot per beat */
  setInterval(function () {
    if (!S.settings) return;
    safe(ambienceTick);
  }, 620);
  setInterval(function () {
    if (!S.ready) return;
    safe(removalsTick);
    safe(dayTick);
  }, 900);

  S.settings = loadSettings();
  applyBusGains();

  var boot = function () {
    try { ensurePatched(); } catch (err) { warn('boot', err && err.message); }
    safe(ensureLobbyMute);          /* the corner switch follows the lobby */
  };
  boot();
  setInterval(boot, POLL_MS);
  window.addEventListener('load', boot);
  safe(function () { window.addEventListener('DOMContentLoaded', ensureUI); });
  safe(function () {
    if (!window.MutationObserver) return;
    /* React mounts and unmounts the Options panel as it is opened and
     * closed — the realm's voice follows it in and out, quietly */
    var pend = 0;
    var mo = new MutationObserver(function () {
      if (pend) return;
      pend = setTimeout(function () { pend = 0; safe(ensureUI); }, 50);
    });
    mo.observe(document.body, { childList: true, subtree: true });
  });

  /* debug / test surface */
  window.__tcAudio = {
    get version() { return VERSION; },
    ensureOptions: injectOptionsSection,
    get unlocked() { return S.unlocked; },
    get booted() { return S.ready; },
    settings() { return JSON.parse(JSON.stringify(S.settings)); },
    setSetting: function (k, v) {
      if (k in DEFAULTS) { S.settings[k] = clamp(v, 0, 1); saveSettings(); applyBusGains(); ensureUI(); }
      return S.settings;
    },
    mute: function (m) { setMuted(m !== false); return effectiveMuted(); },
    /* the portal's word (relayed by tc_cloud): see setPortalMute above */
    setPortalMute: function (m) { return setPortalMute(m !== false); },
    portalMuted: function () { return !!S.portalMuted; },
    effectiveMuted: function () { return effectiveMuted(); },
    play: function (name, opts) { play(name, opts || {}); return 'played ' + name; },
    scan: function () { return S.scan && JSON.parse(JSON.stringify(S.scan)); },
    mix: function () { return JSON.parse(JSON.stringify(MIX)); },
    channels: function () {
      var out = {};
      for (var n in S.elements) out[n] = { level: S.elements[n]._tca.level, target: S.elements[n]._tca.target, paused: S.elements[n].paused };
      return out;
    },
    music: function () { return { mode: S.music.mode, current: S.music.current, duck: S.music.duck }; },
    lobby: function () { return isLobby(); },
    forceMusic: function (name) { crossfadeTo(name); return '→ ' + name; },
    stinger: function (kind) {
      if (kind === 'dragon') { play('dragon', { gain: 0.6 }); duckMusic(0.25, 8000); }
      return 'stinger ' + kind;
    },
    unlock: unlock,
  };

  log('The Singing Realm v' + VERSION + ' loaded \u2014 waiting for the first click to let the realm speak');
})();
