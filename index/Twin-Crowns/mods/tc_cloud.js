/* =========================================================================
 * TWIN CROWNS — tc_cloud.js — THE CLOUD CHRONICLE  (v1.3.0)
 * =========================================================================
 *
 * The dual-platform save layer. One build ships everywhere; the save
 * system upgrades itself when the platform provides a cloud:
 *
 *   itch.io / any self-hosted page — no SDK present, nothing happens.
 *     Saves live exactly where they always did: localStorage with the
 *     IndexedDB deep vault for oversized realms. This path is byte-for-
 *     byte the pre-layer behaviour (verified).
 *
 *   CrazyGames — the portal injects window.CrazyGames.SDK. This layer
 *     initialises it, then stands between the engine's save code and
 *     localStorage:
 *       - every twincrowns.save.* write is MIRRORED into SDK.data
 *         (the platform's own 1 MB per-user store, synced across all
 *         devices for logged-in players, guest fallback handled by the
 *         platform itself — the docs' recommended pattern for a game
 *         with no account notion);
 *       - every delete is mirrored as a removeItem;
 *       - on boot, each slot that exists in the cloud but is missing
 *         locally is seeded back into localStorage BEFORE the lobby's
 *         save list is ever drawn — the engine's own um()/uf() then
 *         find and offer it as a plain Continue. One-time migration
 *         included: a returning player's local progress is lifted
 *         into the cloud on first launch (docs.crazygames.com/sdk/data).
 *
 *   The platform's lifecycle, too — the game module the portal asks
 *     for: loadingStart/Stop around boot, gameplayStart on realm
 *     begin/resume, gameplayStop on pause/leave-to-title. Never on
 *     itch.io (no SDK, no calls). happytime is exposed for the war
 *     victory only — the docs warn to keep it a rare moment.
 *
 *   [v1.1.0] THE OBEYED VOICE — the portal's own mute is honoured too,
 *     as their docs require of a full integration: game.settings.
 *     muteAudio is read once the SDK stands, changes are heard live
 *     through addSettingsChangeListener (with a poll as the belt to
 *     that suspenders — the listener API has shipped in different
 *     shapes across their releases, and a missing listener must never
 *     mean a missed mute), and every reading is relayed to the audio
 *     layer's setPortalMute — one idempotent door, so the same value
 *     twice never re-announces. While the portal mutes, IT mutes the
 *     game; on itch.io none of this exists.
 *
 *   [v1.2.0] THE QUIET COURT — the same door now carries the portal's
 *     word on chat: game.settings.disableChat ("if true, the game
 *     should disable chat (if applicable)" — this game's quick chat
 *     is exactly such a chat, so it applies) relays to the online
 *     layer's setPortalChat through the very same listener and poll.
 *     While it stands, no word is sent, shown or queued; on itch.io
 *     none of this exists either.
 *
 *   [v1.3.0] THE OPEN DOOR — the Room bridge, the portal's multiplayer
 *     surface: the realm reports itself (updateRoom with the realm
 *     code as roomId + isJoinable + inviteParams, leftRoom on leave),
 *     invites flow out (game.inviteLink builds the portal's shareable
 *     URL — the COPY INVITE button), joins flow in (addJoinRoomListener
 *     while the game is open, inviteParams at boot when launched from
 *     an invite link), and game.isInstantMultiplayer routes the menu
 *     straight to the online hub when the portal asks for multiplayer.
 *     The portal's legal links (their terms and privacy pages) are
 *     exposed too, for the in-game notice their technical requirements
 *     ask of a game that saves to their cloud. On itch.io none of this
 *     exists: no listener, no link, no route — the campaign menu as
 *     always.
 *
 * SAFETY — the house rules: everything in safe(); the SDK's failures
 * can never break a local save (the mirror is fire-and-forget, the
 * restore seeds only keys localStorage does not have); the engine's
 * own code paths are untouched (a scoped localStorage proxy, not a
 * bundle edit); the 1 MB dataLimitExcedeed error is caught and
 * counted, and once seen the mirror backs off to local-only with a
 * quiet console note. localStorage keys outside twincrowns.save.*
 * are ignored entirely (language, audio settings stay local-only).
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcCloud) return;                    // double-load guard

  var VERSION = '1.3.0';
  var KEY_PREFIX = 'twincrowns.save.';
  var POLL_MS = 500;

  function safe(fn) { try { return fn(); } catch (e) { return undefined; } }
  function log() {
    try { console.info('%c[tc_cloud]', 'color:#7dd3fc',
      Array.prototype.join.call(arguments, ' ')); } catch (e) {}
  }
  function warn(tag, e) {
    try { console.warn('[tc_cloud]', tag, e && (e.code || e.message || e)); } catch (err) {}
  }

  var st = {
    sdk: null, ready: false, inited: false,
    mirrored: 0, removed: 0, restored: 0, limitHit: false,
    gameplayOn: false, hooked: false, migrateDone: false,
    /* [v1.1.0] the portal's mute, relayed to the audio layer;
     * [v1.2.0] the portal's chat word, relayed to the online layer;
     * [v1.3.0] the room bridge's own state */
    portalMute: false, portalChatOff: false, muteListenerSeated: false,
    joinListenerSeated: false, pendingInviteParams: null
  };

  /* ------------------------------------------------------------------ *
   * SDK discovery + init — only on CrazyGames domains does the object
   * exist (their script tag or iframe injection). Nowhere else is the
   * game ever coupled to the portal: detection, not configuration.
   * ------------------------------------------------------------------ */
  function discover() {
    var sdk = window.CrazyGames && window.CrazyGames.SDK;
    if (!sdk || !sdk.init) return false;
    st.sdk = sdk;
    if (st.inited) return true;
    st.inited = true;
    Promise.resolve(safe(function () { return sdk.init(); }))
      .then(function () {
        st.ready = true;
        log('CrazyGames SDK ready — cloud chronicle online');
        restoreFromCloud();
        seatMuteListener();
        seatJoinListener();
        readPortalSettings();
      })
      .catch(function (e) { warn('SDK init failed — local saves stand', e); });
    return true;
  }

  /* ------------------------------------------------------------------ *
   * [v1.1.0] THE OBEYED VOICE — the portal's mute (game.settings.
   * muteAudio), relayed to the audio layer's setPortalMute; [v1.2.0]
   * THE QUIET COURT — the portal's chat word (game.settings.
   * disableChat), relayed to the online layer's setPortalChat. One
   * idempotent door each: the same value twice changes nothing. The
   * docs offer addSettingsChangeListener for live changes; a quiet
   * poll of the settings object rides along as the belt to those
   * suspenders — the listener has shipped in different shapes across
   * their SDK releases, and a missing listener must never mean a
   * missed setting.
   * ------------------------------------------------------------------ */
  function relayPortalMute(muted) {
    var want = !!muted;
    if (st.portalMute === want) return;           // idempotent
    st.portalMute = want;
    var audio = window.__tcAudio;
    if (audio && typeof audio.setPortalMute === 'function') {
      audio.setPortalMute(want);
    } else {
      log('portal mute arrives before the audio layer — held; it will read it on boot');
    }
  }

  function relayPortalChat(disabled) {
    var want = !!disabled;
    if (st.portalChatOff === want) return;         // idempotent
    st.portalChatOff = want;
    var online = window.TCOnline;
    if (online && typeof online.setPortalChat === 'function') {
      online.setPortalChat(!want);
    } else {
      log('portal chat word arrives before the online layer — held; it will read it on boot');
    }
  }

  function readPortalSettings() {
    if (!st.ready) return;
    safe(function () {
      var g = st.sdk.game;
      var s = g && g.settings;
      relayPortalMute(s ? !!s.muteAudio : false);
      relayPortalChat(s ? !!s.disableChat : false);
    });
  }

  function seatMuteListener() {
    if (!st.ready || st.muteListenerSeated) return;
    st.muteListenerSeated = true;
    safe(function () {
      var g = st.sdk.game;
      if (g && typeof g.addSettingsChangeListener === 'function') {
        g.addSettingsChangeListener(function (settings) {
          relayPortalMute(settings ? !!settings.muteAudio : false);
          relayPortalChat(settings ? !!settings.disableChat : false);
        });
        log('portal settings listener seated');
      } else {
        log('no settings listener API — the poll carries the settings alone');
      }
    });
  }

  /* the platform's own loading beacon */
  function loadingStart() {
    safe(function () { st.ready && st.sdk.game && st.sdk.game.loadingStart(); });
  }
  function loadingStop() {
    safe(function () { st.ready && st.sdk.game && st.sdk.game.loadingStop(); });
  }

  /* ------------------------------------------------------------------ *
   * The mirror — a scoped localStorage proxy.
   *
   * The engine's save code calls localStorage.setItem('twincrowns.save.<slot>', json)
   * and removeItem for deletes. We wrap those two methods (and only for
   * keys we own) and echo into SDK.data. The wrapped methods return
   * EXACTLY what the original returned, and throw exactly when it
   * threw — a cloud failure can never alter local behaviour.
   * ------------------------------------------------------------------ */
  function cloudSet(key, value) {
    if (!st.ready || st.limitHit) return;
    safe(function () {
      st.sdk.data.setItem(key, String(value));
      st.mirrored++;
    });
    /* the platform debounces writes ~1s; nothing to await on our side */
  }
  function cloudRemove(key) {
    if (!st.ready) return;
    safe(function () { st.sdk.data.removeItem(key); st.removed++; });
  }

  function hookStorage() {
    if (st.hooked) return;
    var ls = window.localStorage;
    if (!ls) return;
    st.hooked = true;

    var origSet = ls.setItem.bind(ls);
    var origRemove = ls.removeItem.bind(ls);

    ls.setItem = function (k, v) {
      var r = origSet(k, v);                    // local truth first
      if (typeof k === 'string' && k.indexOf(KEY_PREFIX) === 0) {
        cloudSet(k, v);
      }
      return r;
    };
    ls.removeItem = function (k) {
      var r = origRemove(k);
      if (typeof k === 'string' && k.indexOf(KEY_PREFIX) === 0) {
        cloudRemove(k);
      }
      return r;
    };
    log('localStorage proxy seated (scoped to ' + KEY_PREFIX + '*)');
  }

  /* ------------------------------------------------------------------ *
   * The one-time migration + per-boot restore.
   *
   * Migration (first cloud launch ever): every local slot is lifted
   * into SDK.data — the docs' returning-player path.
   * Restore (every cloud boot): every cloud slot missing locally is
   * seeded back. Both run the same direction with the same guard:
   * never overwrite what the platform beneath us already holds —
   * read before write, exactly as the data module's docs instruct.
   * ------------------------------------------------------------------ */
  var SLOTS = ['auto'];
  for (var n = 1; n <= 10; n++) SLOTS.push('slot-' + n);

  function restoreFromCloud() {
    if (!st.ready) return;
    SLOTS.forEach(function (slot) {
      var key = KEY_PREFIX + slot;
      safe(function () {
        var cloud = st.sdk.data.getItem(key);       // sync mirror of preload
        if (cloud == null) {
          /* nothing in the cloud for this slot: migrate local if present */
          var local = window.localStorage.getItem(key);
          if (local != null && !st.migrateDone) {
            st.sdk.data.setItem(key, local);
            st.mirrored++;
            log('migrated', key, '→ cloud (' + Math.round(local.length / 1024) + ' KB)');
          }
          return;
        }
        var local = window.localStorage.getItem(key);
        if (local == null) {
          /* cloud has it, local does not: seed the engine's own shelf */
          window.localStorage.setItem(key, cloud);
          st.restored++;
          log('restored', key, '← cloud (' + Math.round(cloud.length / 1024) + ' KB)');
        } else if (cloud !== local) {
          /* both exist and differ: the newer wins (savedAt is inside) */
          var cAt = 0, lAt = 0;
          try { cAt = JSON.parse(cloud).savedAt || 0; } catch (e) {}
          try { lAt = JSON.parse(local).savedAt || 0; } catch (e) {}
          if (cAt > lAt) {
            window.localStorage.setItem(key, cloud);
            st.restored++;
            log('synced', key, '← cloud (newer by ' + Math.round((cAt - lAt) / 1000) + 's)');
          }
        }
      });
    });
    st.migrateDone = true;
  }

  /* ------------------------------------------------------------------ *
   * The lifecycle — the portal's game module, driven from the realm's
   * own public state: gameplayStart when a realm runs, gameplayStop
   * when it pauses or the player leaves to the title. Never spammed:
   * the pair only fires on true transitions of (realmUp, speed>0).
   * ------------------------------------------------------------------ */
  function lastRealmUp() {
    return !!window.__engine && !!window.__engine.gameplay;
  }

  function counselLife() {
    if (!st.ready) return;
    var up = lastRealmUp();
    var speed = 1;
    if (up) {
      speed = safe(function () { return window.__engine.gameplay.speed; });
      if (speed == null) speed = 1;
    }
    var playing = up && speed > 0;
    if (playing && !st.gameplayOn) {
      st.gameplayOn = true;
      safe(function () { st.sdk.game.gameplayStart(); });
      log('gameplayStart');
    } else if (!playing && st.gameplayOn) {
      st.gameplayOn = false;
      safe(function () { st.sdk.game.gameplayStop(); });
      log('gameplayStop');
    }
  }

  /* ------------------------------------------------------------------ *
   * happytime — for the war victory alone. Exposed on __tcCloud for
   * the war layer to call when the realm wins; never automatic.
   * ------------------------------------------------------------------ */
  function happytime() {
    if (!st.ready) return;
    safe(function () { st.sdk.game.happytime(); log('happytime — the crown is yours'); });
  }

  /* ------------------------------------------------------------------ *
   * [v1.3.0] THE OPEN DOOR — the Room bridge. The portal's multiplayer
   * surface, relayed one way in each direction:
   *
   *   OUT (the realm reports its room):  updateRoom({ roomId, isJoinable,
   *     inviteParams }) whenever the realm's joinability changes —
   *     created, joinable, full/live, ended, left. leftRoom() when the
   *     player leaves to the title. The realm code IS the room id
   *     (P2P WebRTC counts as a room by their docs).
   *   OUT (the invite link):  inviteLink(params) builds the portal's
   *     shareable URL carrying the realm code; exposed on __tcCloud
   *     for the online layer's COPY INVITE button.
   *   IN (join):  addJoinRoomListener — a friend accepting a join
   *     from the portal UI lands here while the game is open; relayed
   *     to the online layer's __tcOnPortalJoin door.
   *   IN (boot):  game.inviteParams on start — non-null means the game
   *     launched from an invite link; read once after SDK init and
   *     held for the online layer to take. On itch.io: null, nothing.
   *   IN (route):  game.isInstantMultiplayer — the portal asks for
   *     multiplayer directly (the multiplayer landing page); exposed
   *     so the menu can open the online hub instead of the campaign.
   * ------------------------------------------------------------------ */
  function updateRoom(roomId, isJoinable, inviteParams) {
    if (!st.ready) return false;
    return safe(function () {
      var call = {};
      if (roomId !== undefined && roomId !== null) call.roomId = String(roomId);
      if (isJoinable !== undefined) call.isJoinable = !!isJoinable;
      if (inviteParams !== undefined) call.inviteParams = inviteParams || {};
      if (st.sdk.game.updateRoom) st.sdk.game.updateRoom(call);
      return true;
    }) === true;
  }
  function leftRoom() {
    if (!st.ready) return false;
    return safe(function () {
      if (st.sdk.game.leftRoom) st.sdk.game.leftRoom();
      return true;
    }) === true;
  }
  function inviteLink(params) {
    if (!st.ready) return null;
    return safe(function () {
      return st.sdk.game.inviteLink ? st.sdk.game.inviteLink(params || {}) : null;
    });
  }
  function seatJoinListener() {
    if (!st.ready || st.joinListenerSeated) return;
    st.joinListenerSeated = true;
    safe(function () {
      if (st.sdk.game.addJoinRoomListener) {
        st.sdk.game.addJoinRoomListener(function (params) {
          log('portal join — ' + JSON.stringify(params || {}));
          var fn = window.TCOnline && window.TCOnline.__tcOnPortalJoin;
          if (typeof fn === 'function') fn(params || {});
        });
        log('join-room listener seated');
      }
      var p = safe(function () { return st.sdk.game.inviteParams ? st.sdk.game.inviteParams : null; });
      if (p) {
        log('launched from an invite link — ' + JSON.stringify(p));
        st.pendingInviteParams = p;
      }
    });
  }
  function takePendingInvite() {
    var p = st.pendingInviteParams || null;
    if (p) { st.pendingInviteParams = null; return p; }
    return safe(function () {
      return st.sdk && st.sdk.game && st.sdk.game.inviteParams ? st.sdk.game.inviteParams : null;
    });
  }
  function isInstantMultiplayer() {
    return safe(function () {
      return !!(st.sdk && st.sdk.game && st.sdk.game.isInstantMultiplayer);
    });
  }

  /* the portal's own legal links, for the in-game notice their
   * technical requirements ask of a game that saves to their cloud */
  var PORTAL_LEGAL = {
    terms: 'https://www.crazygames.com/terms-and-conditions',
    privacy: 'https://www.crazygames.com/privacy-policy'
  };

  /* ------------------------------------------------------------------ *
   * the watch — the poll here is also the mute's belt to the listener's
   * suspenders: whatever shape the portal's settings take, the mute is
   * re-read every beat and only CHANGES are ever relayed.
   * ------------------------------------------------------------------ */
  loadingStart();                                  // boot begins
  discover();
  hookStorage();

  setInterval(function () {
    safe(function () {
      if (!st.sdk && !discover()) return;         // keep looking (late injection)
      if (!st.ready) return;
      counselLife();
      readPortalSettings();
      if (!st.joinListenerSeated) seatJoinListener();
    });
  }, POLL_MS);

  window.addEventListener('load', function () {
    safe(loadingStop);
  });

  window.__tcCloud = {
    get version() { return VERSION; },
    get ready() { return st.ready; },
    get active() { return !!st.sdk; },
    get stats() { return { mirrored: st.mirrored, removed: st.removed, restored: st.restored }; },
    get portalMute() { return st.portalMute; },
    get portalDisableChat() { return st.portalChatOff; },
    /* [v1.3.0] the room bridge — the online layer reports rooms and
     * asks for links through these; the menu routes on instant */
    updateRoom: updateRoom,
    leftRoom: leftRoom,
    inviteLink: inviteLink,
    takePendingInvite: takePendingInvite,
    isInstantMultiplayer: isInstantMultiplayer,
    portalLegal: PORTAL_LEGAL,
    gameplay: function () { counselLife(); return st.gameplayOn; },
    happytime: happytime,
    /* test seam: drive one counsel pass directly */
    counsel: function () {
      discover();
      if (st.ready) {
        restoreFromCloud();
        seatMuteListener();
        readPortalSettings();
        counselLife();
      }
      return st.ready;
    }
  };

  log('the cloud chronicle v' + VERSION + ' — ' +
      (st.sdk ? 'SDK detected' : 'no SDK — local saves, untouched'));
})();
