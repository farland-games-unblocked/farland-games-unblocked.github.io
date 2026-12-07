/* =========================================================================
 * TWIN CROWNS ONLINE v4 — "THE SECOND CROWN"
 * Client overlay + P2P room server (vanilla JS; vendored peerjs for WebRTC).
 *
 * THE MODEL (no rented server, no accounts, no keys):
 *   - Every install gets a REALM CODE (6 letters, kept in storage). That
 *     code IS your address on the internet: while your game is open, your
 *     browser listens for it through the free PeerJS signalling cloud; the
 *     actual game data flows directly browser-to-browser (WebRTC, encrypted).
 *   - "My laptop is the server": the player who creates or resumes a battle
 *     runs the realm logic (rooms, standings, raids, trade, diplomacy) inside
 *     their own page. Guests connect straight to them. THE BATTLE NEVER
 *     DISSOLVES when someone goes: the remaining monarch keeps ruling (build,
 *     upgrade, grow) while the away isle sleeps, protected from every sword.
 *     When the host drops, the throne passes to the surviving player
 *     ("failover") and the old host rejoins as a guest whenever they return.
 *   - Every player still runs their own simulation on the battle's shared
 *     seed; the rival isle in your world mirrors your designated opponent's
 *     real village (builds relay through the host), exactly as the original
 *     online mode intended — now without the missing server.
 *   - SPEED (pause / 1x / 2x / 4x) is shared: a change asks the other player
 *     with a YES/NO popup and only applies to both when agreed.
 *   - THE STANDING ARMY RULE: you cannot attack (raid / declare war / betray)
 *     a rival while they are away. An army that was ALREADY sailing when the
 *     defender left lands on their isle and STANDS IN PLACE — no damage, no
 *     plunder — and springs to life the moment the ruler returns. A raid
 *     dreamed up after they left is refused outright.
 *   - THE THRONE (host role) has a lineage number, the EPOCH. It starts at 1
 *     and grows by one every time the crown passes (grace expiry failover or
 *     a graceful hand-off). If two pages ever both believe they host the same
 *     battle, the NEWER EPOCH wins: the stale page demotes itself and rejoins
 *     — its own island keeps every build (own engine save + build re-emit).
 *   - If the link is lost the match waits through a grace window (brief
 *     Wi-Fi blips are invisible — the link re-establishes itself and catches
 *     up from the backlog; your own sim PAUSES so nothing diverges). If the
 *     rival does not return before the grace runs out, the throne passes to
 *     you and you keep ruling alone until they come back.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.TCOnline) return; // double-load guard

  var VERSION = 'Twin Crowns Online v5.5 \u2014 The Royal Court';
  var NET_VERSION = 5;
  var SYNC_MS = 2000;          // power snapshot cadence (acts as heartbeat)
  var BUILD_POLL_MS = 1500;    // building relay scan
  var SEL_POLL_MS = 400;       // gate button watcher
  var AUTOSAVE_MS = 45000;     // engine world autosave while online
  var PING_MS = 3000;          // transport keepalive/RTT probe
  var HEARTBEAT_DEAD_MS = 12000;// silence that counts as "rival gone" (a busy
                               // page can stall a few seconds — be patient)
  var GRACE_MS = 45000;        // how long we wait for a lost rival
  var INVITE_TIMEOUT_MS = 40000;
  var KNOCK_INTERVAL_MS = 60000;
  var DIAL_TIMEOUT_MS = 12000;
  var SPEED_ASK_TIMEOUT_MS = 30000;
  var LOAD_EXEMPT_MS = 90000;  // a seat that just (re)bound is forging — silence means nothing
  var RECENT_RAID_MS = 10000;  // raid sent this soon after the defender left = army already sailing
  var PEER_PREFIX = 'tcz2-';   // peerjs id namespace for realm codes
  var LS_PID = 'twincrowns.online.pid';
  var LS_DM = 'twincrowns.online.dm';       // [v5.9.36] friend DM history { code: [msgs] }
  var LS_BANS = 'twincrowns.online.bans';   // [v5.9.36] barred-from-my-court list
  /* [TC v5.1] THE ROYAL COURT — every monarch is known by two names, like
   * the great courts: a display name (free, yours, changeable) and a unique
   * @handle (one living monarch at a time — the naming cloud itself is the
   * judge: only one browser on earth can hold the peer id of a handle). */
  var LS_IDENTITY = 'twincrowns.online.identity.';   // per-pid {name, handle}
  var HANDLE_RE = /^[a-z][a-z0-9_]{2,15}$/;
  var NAMES_FIRST = ['Alfred', 'Aldous', 'Rowan', 'Elara', 'Cedric', 'Maeve', 'Godfrey', 'Isolde', 'Magnus', 'Sable', 'Corvin', 'Wren', 'Thaddeus', 'Odette', 'Bertram', 'Alina'];
  var NAMES_EPITHET = ['the Bold', 'the Just', 'the Patient', 'of the West Isle', 'the Seafarer', 'the Crowned', 'the Stalwart', 'of Amber', 'the Quiet', 'the Golden'];
  var HANDLE_A = ['sable', 'iron', 'gold', 'amber', 'storm', 'misty', 'salt', 'north', 'wild', 'pale', 'deep', 'high', 'royal', 'twin'];
  var HANDLE_B = ['fox', 'lark', 'crow', 'helm', 'oak', 'tide', 'ward', 'spire', 'keep', 'wave', 'pine', 'star', 'crown', 'isle'];
  var LS_FRIENDS = 'twincrowns.online.friends.'; // per-player friend list
  var FRIEND_PROBE_MS = 22000; // presence probe cadence while FRIENDS tab open
  var LOBBY_SLOTS = 8;         // quick-match rendezvous slots
  var QUICK_OPTIONS = { treasury: 'standard', targetPower: 1000, peaceMin: 10 };
  var TREASURIES = { modest: 'A lean start', standard: 'The standard stores', rich: 'A rich treasury' };
  var CROWN_RACES = [700, 1000, 1500, 2500];
  var PEACE_WINDOWS = [0, 5, 10, 20];
  /* [TC v5] THE QUICK CHAT — no free text anywhere (safety first: no
   * stranger can ever type at a child). Every line is chosen from this
   * catalogue; many carry canned replies the other monarch can tap. */
  var QCHAT_GROUPS = ['Greetings', 'The Realms', 'Trade', 'Envoys', 'War', 'Pace', 'Sport', 'Farewell'];
  var QCHAT = [
    { id: 'g1', g: 0, t: 'Greetings, worthy rival!', r: ['g2', 'g4'] },
    { id: 'g2', g: 0, t: 'Well met!' },
    { id: 'g3', g: 0, t: 'Hello across the sea!' },
    { id: 'g4', g: 0, t: 'Good luck \u2014 may the best realm win!', r: ['g5'] },
    { id: 'g5', g: 0, t: 'And to you the same!' },
    { id: 'r1', g: 1, t: 'A fine isle you rule there.', r: ['g5'] },
    { id: 'r2', g: 1, t: 'Your village grows well.', r: ['g5'] },
    { id: 'r3', g: 1, t: 'My realm is still young \u2014 be gentle.' },
    { id: 'r4', g: 1, t: 'Look at my new district!', r: ['r2'] },
    { id: 'r5', g: 1, t: 'The isles look beautiful today.' },
    { id: 'r6', g: 1, t: 'I have big plans for this land.' },
    { id: 't1', g: 2, t: 'Wanna trade?', r: ['t2', 't3'] },
    { id: 't2', g: 2, t: 'Yes \u2014 let us strike a bargain!' },
    { id: 't3', g: 2, t: 'Not right now, my stores are thin.' },
    { id: 't4', g: 2, t: 'I need wood \u2014 any to spare?', r: ['t2', 't3'] },
    { id: 't5', g: 2, t: 'I need stone \u2014 any to spare?', r: ['t2', 't3'] },
    { id: 't6', g: 2, t: 'I need food \u2014 any to spare?', r: ['t2', 't3'] },
    { id: 't7', g: 2, t: 'I need gold \u2014 any to spare?', r: ['t2', 't3'] },
    { id: 't8', g: 2, t: 'I have spare wood to offer.', r: ['t2', 't3'] },
    { id: 't9', g: 2, t: 'I have spare stone to offer.', r: ['t2', 't3'] },
    { id: 't10', g: 2, t: 'A fair bargain \u2014 thank you!', r: ['g5'] },
    { id: 't11', g: 2, t: 'That bargain is too steep for me.', r: ['t12'] },
    { id: 't12', g: 2, t: 'Then let us agree on kinder terms.' },
    { id: 'd1', g: 3, t: 'Shall we swear an alliance?', r: ['d2', 'd3'] },
    { id: 'd2', g: 3, t: 'Yes \u2014 allies, to the end!' },
    { id: 'd3', g: 3, t: 'I would rather keep my own course.' },
    { id: 'd4', g: 3, t: 'Let there be peace between us.', r: ['d5', 'd3'] },
    { id: 'd5', g: 3, t: 'Peace it is \u2014 the war is over.' },
    { id: 'd6', g: 3, t: 'You honoured your word. Rare these days.' },
    { id: 'w1', g: 4, t: 'This means war!', r: ['w2', 'd4'] },
    { id: 'w2', g: 4, t: 'So be it \u2014 defend your isle!' },
    { id: 'w3', g: 4, t: 'My raiders sail \u2014 you are warned.', r: ['w4', 'd4'] },
    { id: 'w4', g: 4, t: 'We will be ready for you.' },
    { id: 'w5', g: 4, t: 'Well fought.', r: ['g5'] },
    { id: 'w6', g: 4, t: 'That raid hurt my realm!', r: ['w7', 'w5'] },
    { id: 'w7', g: 4, t: 'Then take your revenge \u2014 it is only fair.' },
    { id: 'p1', g: 5, t: 'Can we pick up the pace?', r: ['p2', 'p3'] },
    { id: 'p2', g: 5, t: 'Yes \u2014 full sail!' },
    { id: 'p3', g: 5, t: 'I like it calm, for now.' },
    { id: 'p4', g: 5, t: 'Can we pause for a moment?', r: ['p2', 'p3'] },
    { id: 'p5', g: 5, t: 'Back to work, my friend!' },
    { id: 's1', g: 6, t: 'Good game!', r: ['s2'] },
    { id: 's2', g: 6, t: 'A good game indeed!' },
    { id: 's3', g: 6, t: 'You are ahead \u2014 well played.', r: ['s4', 'g5'] },
    { id: 's4', g: 6, t: 'I am catching up!' },
    { id: 's5', g: 6, t: 'The crown is close for one of us!' },
    { id: 's6', g: 6, t: 'Those are fine defences.' },
    { id: 'b1', g: 7, t: 'I must go for now \u2014 my isle will sleep.', r: ['b2'] },
    { id: 'b2', g: 7, t: 'Farewell \u2014 return soon!' },
    { id: 'b3', g: 7, t: 'Shall we play again soon?', r: ['b4', 'b5'] },
    { id: 'b4', g: 7, t: 'We shall meet again.' },
    { id: 'b5', g: 7, t: 'Another time \u2014 the seas are wide.' },
    { id: 'b6', g: 7, t: 'Thank you for this match!', r: ['s2'] },
  ];
  var QCHAT_BY_ID = {};
  QCHAT.forEach(function (p) { QCHAT_BY_ID[p.id] = p; });
  var LS_CHRON = 'twincrowns.online.chronicle.';
  var LS_NAME = 'twincrowns.online.name.';
  var LS_BATTLES = 'twincrowns.online.battles.';   // per-player battle records
  var LS_SERVER = 'twincrowns.online.battle.';     // host-side realm state
  var LS_SAVE = 'twincrowns.save.ol-';             // engine world per battle+player

  // ---- state -------------------------------------------------------------
  var S = {
    phase: 'idle',          // idle | home | joining | room | resuming | live | ended
    seat: null,
    token: null,
    name: '',
    handle: null,          // [TC v5.1] the unique @handle (identity)
    pid: null,
    socket: null,           // NetSocket shim bound to host bus or guest channel
    server: null,           // RoomServer (host only)
    hosting: false,
    hostCode: null,         // realm code of the player hosting our battle
    room: null,             // last room payload
    mirrorOf: {},
    standings: [],
    relations: {},
    chat: [],
    targetPower: 1000,
    crownSeat: null,
    sentBuildings: {},      // id -> true (relay dedupe)
    lastBuildLog: [],
    demoLedger: [],         // [v5.9.15] demolitions ever emitted (capped) — the reconciliation source
    mirrorSeen: {},         // id -> true (mirror dedupe)
    awaySince: 0,           // rival-lost grace started at (0 = rival present)
    epoch: null,            // throne lineage number (grows on every hand-off)
    forging: false,         // our world is being forged/loading — watchdogs hold their fire
    promoteTries: 0,
    speedCurrent: null,
    speedPending: null,
    applyingSpeed: false,
    leaving: false,
    loadingSave: false,
    liveSeed: null,
    chatOpen: false,
    chatCat: 0,             // quick-chat category (index into QCHAT_GROUPS)
    /* [v5.9.32] THE QUIET COURT — the portal's word on chat: while
     * CrazyGames' game.settings.disableChat stands, no word is sent,
     * no word is shown, no word is even queued. The rail button hides,
     * the unread badge never appears. One truth: chatLive(). */
    portalChatOff: false,
    friends: null,          // [{code, name, addedAt}]
    friendStatus: {},       // code -> 'online' | 'offline' | 'calling'
    seeking: false,         // quick match in progress
    quickStatus: '',
    options: null,          // the laws of the current battle
    lastRoadsSent: null,    // road cells last relayed
    panel: null,            // 'home' | 'room' | 'trade' | 'diplo' | 'friends' | 'worlds' | 'quick'
    chronicle: { wins: 0, battles: 0 },
    openOffers: null,
    league: [],
    timers: { sync: null, builds: null, sel: null, inject: null, autosave: null, ping: null, beacon: null, redial: null, promote: null, friends: null, lobbyPing: null },
    engine: null,
    gp: null,
    ended: false,
    battleId: null,
    debug: {
      graceSec: 0,            // 0 = default; tests shorten it
      identify: function (name) { // tests / quick start: wear an identity now
        var id = identity();
        var h = (id && id.handle) || (normHandle(String(name || 'monarch').toLowerCase().split(' ')[0]) + Math.floor(Math.random() * 900 + 100));
        saveIdentity(String(name || 'Monarch').slice(0, 18), h);
        return identity();
      },
      autoAcceptInvites: false,
      noQuitToTitle: false,
      noBeacon: false,
      noRedial: false,        // tests: keep the grace redial quiet
      noRaidChecks: false,    // tests: skip war/soldier/cooldown validation (away logic stays)
      deaf: false,            // tests: this page answers no dials (a "dead" Wi-Fi)
      netDump: function () {  // tests: the live channel inventory + whois book
        var c = carrier();
        var out = { channels: {}, whois: (window.__tcWhoisLog || []).slice(-12) };
        Object.keys(c.channels || {}).forEach(function (k) {
          out.channels[k] = { alive: !!c.channels[k].alive, out: !!c.channels[k].outgoing, bound: !!c.channels[k].__tcBound };
        });
        out.pends = Object.keys(friendReqPendings || {});
        return out;
      },
    },
  };

  // ---- tiny DOM helpers --------------------------------------------------
  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined) e.innerHTML = html;
    return e;
  }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function root() {
    var r = document.getElementById('tc-online');
    if (!r) {
      r = el('div');
      r.id = 'tc-online';
      document.body.appendChild(r);
      var style = document.createElement('style');
      style.textContent = CSS;
      r.appendChild(style);
    }
    return r;
  }
  function safe(fn) {
    try { return fn(); } catch (e) { try { console.warn('[TCOnline]', e); } catch (e2) {} }
  }

  var CSS = [
    '#tc-online { position: fixed; inset: 0; pointer-events: none; z-index: 46; font-family:Alegreya,"TC Naskh",Georgia,"Times New Roman",serif; }',
    '#tc-online * { box-sizing: border-box; }',
    '#tc-online button { font-family: inherit; }',
    '#tc-online .tcpanel { position: absolute; pointer-events: auto; border-radius: 10px; border: 1px solid #92b2d44d; background: #151f2ffa; backdrop-filter: blur(8px); box-shadow: 0 10px 40px rgba(0,0,0,0.55), 0 0 0 1px rgba(0,0,0,0.3); color: #dde8f4; }',
    '#tc-online .tchead { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 12px; border-bottom: 1px solid #92b2d43d; }',
    '#tc-online .tchead b { font-size: 12px; letter-spacing: 0.22em; color: #bcd3ea; text-transform: uppercase; }',
    '#tc-online .tcbody { padding: 12px; max-height: min(560px, 78vh); overflow-y: auto; }',
    '#tc-online .tcbody::-webkit-scrollbar { width: 8px; }',
    '#tc-online .tcbody::-webkit-scrollbar-thumb { background: #86a8ce52; border-radius: 4px; }',
    '#tc-online .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; border-radius: 7px; border: 1px solid #86a8ce52; background: #223a5a8c; color: #f3f7fd; padding: 7px 12px; font-size: 11.5px; font-weight: 600; letter-spacing: 0.04em; cursor: pointer; transition: transform .12s ease, filter .12s ease; }',
    '#tc-online .btn:hover { filter: brightness(1.15); transform: translateY(-1px); }',
    '#tc-online .btn:disabled { opacity: .4; cursor: not-allowed; transform: none; }',
    '#tc-online .btn.gold { border-color: #84c4ff6b; background: #34669e94; color: #d6ecff; }',
    '#tc-online .btn.war { border-color: rgba(190,60,45,0.7); background: linear-gradient(180deg, rgba(190,60,45,0.35), rgba(80,20,14,0.4)); color: #ffcfc5; }',
    '#tc-online .btn.ghost { background: transparent; border-color: #92b2d43d; color: #c2d0df; }',
    '#tc-online .btn.sm { padding: 4px 9px; font-size: 10.5px; }',
    '#tc-online input, #tc-online select { background: #0d1522; border: 1px solid #92b2d44d; color: #dde8f4; border-radius: 7px; padding: 7px 10px; font-size: 12px; outline: none; width: 100%; }',
    '#tc-online input:focus, #tc-online select:focus { border-color: #84c4ff6b; }',
    '#tc-online .lbl { font-size: 9px; text-transform: uppercase; letter-spacing: 0.18em; color: #b09a6e; margin: 10px 0 4px; }',
    '#tc-online .dim { color: #a4936f; font-size: 10.5px; line-height: 1.45; }',
    '#tc-online .row { display: flex; gap: 8px; align-items: center; }',
    '#tc-online .dlg { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(430px, 92vw); }',
    '#tc-online .modal-mask { position: absolute; inset: 0; background: rgba(8,7,5,0.55); pointer-events: auto; }',
    // realm code display
    '#tc-online .bigcode { font-size: 26px; letter-spacing: .45em; text-align: center; color: #84c4ff; font-weight: 700; padding: 8px 0 2px; font-family: ui-monospace, Menlo, Consolas, monospace; text-shadow: 0 0 18px rgba(132,196,255,.35); }',
    // standings rail
    '#tc-online .rail { position: absolute; right: 10px; top: 150px; width: 248px; font-size: 11px; }',
    '#tc-online .rail .tcbody { padding: 8px 10px; }',
    '#tc-online .prow { display: flex; align-items: center; gap: 7px; padding: 5px 4px; border-radius: 6px; }',
    '#tc-online .prow.me { background: #26456e80; }',
    '#tc-online .prow .rank { width: 16px; font-weight: 700; color: #bcd3ea; }',
    '#tc-online .prow .nm { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
    '#tc-online .prow .nm .sub { display: block; font-size: 9px; color: #a4936f; }',
    '#tc-online .prow .pw { font-weight: 700; color: #d6ecff; font-variant-numeric: tabular-nums; }',
    '#tc-online .crown { color: #84c4ff; }',
    '#tc-online .relchip { font-size: 8.5px; padding: 1px 5px; border-radius: 99px; border: 1px solid #86a8ce52; letter-spacing: 0.08em; }',
    '#tc-online .relchip.allied { color: #9fe6a0; border-color: rgba(120,200,120,0.5); }',
    '#tc-online .relchip.war { color: #ff9d8f; border-color: rgba(200,90,70,0.6); }',
    // link chip in rail
    '#tc-online .linkchip { display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 9.5px; color: #bcd3ea; padding: 4px 6px; margin-bottom: 6px; border: 1px solid #92b2d43d; border-radius: 6px; background: #101a2acc; }',
    '#tc-online .linkchip .dot { width: 7px; height: 7px; border-radius: 99px; background: #5ee9b5; box-shadow: 0 0 8px #5ee9b5aa; }',
    '#tc-online .linkchip.away .dot { background: #ffb35e; box-shadow: 0 0 8px #ffb35eaa; animation: tcpulse 1.1s ease-in-out infinite; }',
    '@keyframes tcpulse { 0%,100% { opacity: 1; } 50% { opacity: .35; } }',
    // yes/no ask box (speed consent, invites, envoys)
    '#tc-online .askbox { position: absolute; left: 50%; top: 24%; transform: translateX(-50%); width: min(380px, 92vw); pointer-events: auto; animation: tcin .18s ease-out; }',
    '@keyframes tcin { from { opacity: 0; transform: translateX(-50%) translateY(8px); } to { opacity: 1; transform: translateX(-50%) translateY(0); } }',
    // grace overlay
    '#tc-online .graceov { position: absolute; left: 50%; top: 18%; transform: translateX(-50%); width: min(420px, 92vw); pointer-events: auto; border-color: #ffb35e55; }',
    '#tc-online .graceov .cnt { font-size: 22px; font-weight: 700; color: #ffb35e; text-align: center; font-variant-numeric: tabular-nums; letter-spacing: .1em; margin: 4px 0; }',
    // away banner (non-blocking — the remaining monarch keeps ruling)
    '#tc-online .awayov { position: absolute; left: 50%; top: 64px; transform: translateX(-50%); width: min(430px, 92vw); pointer-events: auto; border-color: #5ee9b544; }',
    '#tc-online .awayov .tchead b { color: #9fe6a0; }',
    // chat
    '#tc-online .chat { position: absolute; right: 10px; bottom: 86px; width: 300px; }',
    '#tc-online .chatlog { max-height: 190px; overflow-y: auto; padding: 8px 10px; display: flex; flex-direction: column; gap: 4px; }',
    '#tc-online .chatlog .ln { font-size: 10.5px; line-height: 1.4; }',
    '#tc-online .chatlog .ln b { color: #bcd3ea; }',
    '#tc-online .chatlog .ln.sys { color: #5ee9b5; font-style: italic; }',
    '#tc-online .chatlog .ln.warn { color: #ff9d8f; }',
    '#tc-online .chatbar { display: flex; gap: 6px; padding: 8px 10px; border-top: 1px solid #92b2d43d; }',
    // gate button
    '#tc-online .gatebtn { position: absolute; left: 50%; bottom: 132px; transform: translateX(-50%); }',
    // crown overlay
    '#tc-online .crownov { position: absolute; inset: 0; background: radial-gradient(ellipse at center, rgba(20,14,6,0.82), rgba(8,6,3,0.94)); pointer-events: auto; display: flex; align-items: center; justify-content: center; }',
    '#tc-online .crownov .inner { text-align: center; max-width: 480px; padding: 30px; }',
    '#tc-online .crownov h1 { font-size: 30px; letter-spacing: 0.25em; color: #84c4ff; margin: 12px 0 6px; text-shadow: 0 2px 20px rgba(255,180,40,0.45); }',
    '#tc-online .crownov .sub { color: #c2d0df; font-size: 13px; margin-bottom: 18px; }',
    '#tc-online .crownov table { margin: 0 auto 18px; border-collapse: collapse; font-size: 12px; }',
    '#tc-online .crownov td { padding: 4px 14px; color: #e7d6ad; }',
    '#tc-online .crownov tr.win td { color: #84c4ff; font-weight: 700; }',
    // [TC v5.1] the title-menu entry now wears the ENGINE'S OWN native
    // button classes (see injectMenuButton) — nothing to style here but the
    // focus ring. (The old '.menuonline' selector never even matched the
    // '.tc-menuonline' element: that mismatch is why it once rendered as a
    // plain grey browser button.)
    '#tc-online .tc-menuonline { width: 100%; font-family: inherit; cursor: pointer; }',
    '#tc-online .tc-menuonline:focus-visible { outline: 2px solid rgba(231,168,64,.65); outline-offset: 2px; }',
    // saved battle rows
    '#tc-online .battrow { padding: 8px 4px; border-bottom: 1px solid #92b2d433; }',
    '#tc-online .battrow .tt { display: flex; justify-content: space-between; align-items: baseline; }',
    '#tc-online .battrow .tt b { font-size: 12px; color: #d6ecff; letter-spacing: .12em; }',
    // flash on raid
    '#tc-online .raidflash { position: absolute; inset: 0; pointer-events: none; box-shadow: inset 0 0 140px rgba(200,50,30,0.55); animation: tcflash 1.6s ease-out forwards; }',
    '@keyframes tcflash { from { opacity: 1; } to { opacity: 0; } }',
    '@keyframes tcconfetti { 0% { transform: translateY(-10px) rotate(0deg); opacity: 1; } 100% { transform: translateY(85vh) rotate(720deg); opacity: 0; } }',
    '#tc-online .confetti { position: absolute; top: -10px; width: 7px; height: 12px; pointer-events: none; animation: tcconfetti 2.8s linear forwards; }',
    // [TC v5] the online age: tabs, friend rows, world cards, quick chat
    '#tc-online .codebox { font-size: 19px; letter-spacing: .32em; text-align: center; color: #84c4ff; font-weight: 700; padding: 7px 0 5px; font-family: ui-monospace, Menlo, Consolas, monospace; text-shadow: 0 0 14px rgba(132,196,255,.35); border: 1px dashed #86a8ce52; border-radius: 8px; }',
    '#tc-online .tabs { display: flex; gap: 5px; margin: 10px 0 8px; }',
    '#tc-online .tabs button { flex: 1; border-radius: 7px; border: 1px solid #86a8ce52; background: #1a2842a6; color: #c2d0df; padding: 7px 4px; font-size: 10.5px; font-weight: 700; letter-spacing: .1em; cursor: pointer; }',
    '#tc-online .tabs button.on { background: #34669e94; color: #d6ecff; border-color: #84c4ff6b; }',
    '#tc-online .optrow { display: flex; align-items: center; gap: 8px; margin: 5px 0; }',
    '#tc-online .optrow .olbl { width: 88px; flex: none; font-size: 9px; color: #b09a6e; text-transform: uppercase; letter-spacing: .12em; }',
    '#tc-online .optrow select { flex: 1; }',
    '#tc-online .wcard { border: 1px solid #92b2d433; border-radius: 8px; padding: 8px 10px; margin: 6px 0; background: #101a2acc; }',
    '#tc-online .wcard .live { font-size: 8.5px; color: #5ee9b5; border: 1px solid #5ee9b566; padding: 1px 6px; border-radius: 99px; letter-spacing: .12em; }',
    '#tc-online .frow { display: flex; align-items: center; gap: 8px; padding: 7px 4px; border-bottom: 1px solid #92b2d433; }',
    '#tc-online .frow .nm { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }',
    '#tc-online .frow .nm .sub { display: block; font-size: 9px; color: #a4936f; letter-spacing: .14em; }',
    '#tc-online .fdot { width: 8px; height: 8px; border-radius: 99px; background: #5a667a; flex: none; }',
    '#tc-online .fdot.on { background: #5ee9b5; box-shadow: 0 0 8px #5ee9b5aa; }',
    '#tc-online .fdot.wait { background: #ffb35e; animation: tcpulse 1.1s ease-in-out infinite; }',
    '#tc-online .chatpick { border-top: 1px solid #92b2d43d; padding: 8px 10px; }',
    '#tc-online .chatpick .ccat { padding: 3px 8px; font-size: 9.5px; }',
    '#tc-online .chatpick .qgrid { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 6px; max-height: 118px; overflow-y: auto; }',
    '#tc-online .chatlog .ln.qchat { color: #dde8f4; }',
    '#tc-online .chatlog .ln.qchat.mine b { color: #84c4ff; }',
    '#tc-online .chatlog .replies { padding: 2px 0 4px; }',
    '#tc-online .qbanner { position: absolute; left: 50%; top: 96px; transform: translateX(-50%); pointer-events: auto; }',
    '#tc-online .qbanner .cnt { color: #84c4ff; }',
    /* ============ [TC v5.1] THE ROYAL COURT — one fixed frame ============ */
    '#tc-online .hubmask { position:absolute; inset:0; background:rgba(8,7,5,.62); backdrop-filter:blur(3px); pointer-events:auto; }',
    '#tc-online .veil-enter { animation:tcfadein .22s ease-out; }',
    '@keyframes tcfadein { from { opacity:0; } to { opacity:1; } }',
    '#tc-online .hubwrap { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; pointer-events:none; }',
    '#tc-online .hub { pointer-events:auto; width:940px; height:600px; flex:none; display:flex; border-radius:14px; overflow:hidden; border:1px solid #92b2d466; background:linear-gradient(180deg,#1b2839f2,#141f2ff8); box-shadow:0 24px 80px rgba(0,0,0,.62), 0 0 0 1px rgba(0,0,0,.35), inset 0 1px 0 rgba(255,255,255,.05); transform-origin:center center; }',
    '#tc-online .hubrail { width:225px; flex:none; display:flex; flex-direction:column; background:linear-gradient(180deg,#0f1826f7,#0c1420f7); border-right:1px solid #92b2d43d; }',
    '#tc-online .hubrail .brand { padding:20px 16px 10px; }',
    '#tc-online .hubrail .brand .b1 { font-size:13px; font-weight:700; letter-spacing:.24em; color:#d6ecff; }',
    '#tc-online .hubrail .brand .b2 { font-size:8px; letter-spacing:.3em; color:#b09a6e; margin-top:4px; text-transform:uppercase; }',
    '#tc-online .hubnav { display:flex; flex-direction:column; gap:4px; padding:6px 10px; }',
    '#tc-online .hubnav button { display:flex; align-items:center; gap:11px; width:100%; padding:10px 12px; border-radius:9px; border:1px solid transparent; background:transparent; color:#c2d0df; font-size:11px; font-weight:700; letter-spacing:.16em; cursor:pointer; text-align:left; transition:background .15s ease, border-color .15s ease, color .15s ease; }',
    '#tc-online .hubnav button svg { flex:none; opacity:.7; }',
    '#tc-online .hubnav button:hover:not(:disabled) { background:#1a28427a; color:#d6ecff; }',
    '#tc-online .hubnav button.on { background:#26456ed9; border-color:#84c4ff52; color:#d6ecff; box-shadow:inset 3px 0 0 #84c4ff; }',
    '#tc-online .hubnav button.on svg { opacity:1; color:#84c4ff; }',
    '#tc-online .hubnav button .nsub { display:block; font-size:7.5px; font-weight:600; letter-spacing:.08em; color:#7e93ad; margin-top:2px; text-transform:none; }',
    '#tc-online .hubnav button.on .nsub { color:#9fc4e8; }',
    '#tc-online .hubnav button:disabled { opacity:.35; cursor:default; }',
    '#tc-online .hubrail .railspacer { flex:1; }',
    '#tc-online .profchip { margin:10px; padding:8px 10px; display:flex; gap:10px; align-items:center; border-radius:9px; border:1px solid #92b2d43d; background:#101a2acc; cursor:pointer; transition:border-color .15s ease; }',
    '#tc-online .profchip:hover { border-color:#84c4ff52; }',
    '#tc-online .profchip .ptxt { min-width:0; display:flex; flex-direction:column; }',
    '#tc-online .profchip .pn { font-size:11.5px; font-weight:700; color:#d6ecff; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }',
    '#tc-online .profchip .ph { font-size:9px; color:#84c4ff; letter-spacing:.05em; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }',
    '#tc-online .profchip .ph.none { color:#7e93ad; }',
    '#tc-online .hubmain { flex:1; min-width:0; display:flex; flex-direction:column; }',
    '#tc-online .hubhead { height:52px; flex:none; display:flex; align-items:center; justify-content:space-between; gap:10px; padding:0 18px; border-bottom:1px solid #92b2d43d; }',
    '#tc-online .hubhead .ht { font-size:12px; font-weight:700; letter-spacing:.22em; color:#bcd3ea; text-transform:uppercase; display:flex; align-items:center; gap:9px; }',
    '#tc-online .hubhead .ht .hcode { color:#84c4ff; letter-spacing:.18em; }',
    '#tc-online .hubhead .hright { display:flex; align-items:center; gap:10px; min-width:0; }',
    '#tc-online .hubhead .hs { font-size:9px; color:#a4936f; letter-spacing:.08em; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:300px; }',
    '#tc-online #tc-ol-hubstat { font-size:9.5px; color:#e7d6ad; letter-spacing:.06em; max-width:300px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; opacity:.9; transition:opacity .4s; }',
    '#tc-online .hubcontent { flex:1; min-height:0; overflow-y:auto; padding:16px 20px 26px; scrollbar-width:none; -ms-overflow-style:none; -webkit-mask-image:linear-gradient(180deg,#000 0,#000 calc(100% - 16px),transparent 100%); mask-image:linear-gradient(180deg,#000 0,#000 calc(100% - 16px),transparent 100%); }',
    '#tc-online .hubcontent::-webkit-scrollbar { display:none; width:0; height:0; }',
    '#tc-online .hubfoot { height:40px; flex:none; display:flex; align-items:center; justify-content:space-between; gap:12px; padding:0 18px; border-top:1px solid #92b2d43d; font-size:9.5px; color:#a4936f; }',
    '#tc-online .hubfoot .st { display:flex; align-items:center; gap:7px; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }',
    '#tc-online .hubfoot .sdot { width:7px; height:7px; border-radius:99px; background:#5ee9b5; box-shadow:0 0 8px #5ee9b5aa; flex:none; }',
    '#tc-online .hubfoot .sdot.off { background:#5a667a; box-shadow:none; }',
    '#tc-online .hubfoot .sdot.mid { background:#ffb35e; box-shadow:0 0 8px #ffb35eaa; animation:tcpulse 1.2s ease-in-out infinite; }',
    '#tc-online .hubfoot .fr { letter-spacing:.16em; color:#84c4ff; font-family:ui-monospace,Menlo,Consolas,monospace; }',
    '#tc-online .roomband { flex:none; display:flex; align-items:center; gap:10px; padding:7px 18px; background:linear-gradient(90deg,#34669e66,#34669e22); border-bottom:1px solid #84c4ff33; font-size:9.5px; color:#d6ecff; letter-spacing:.06em; }',
    // hub cards
    '#tc-online .hubcard { border:1px solid #92b2d433; border-radius:10px; background:#101a2ab3; padding:14px; margin-bottom:14px; }',
    '#tc-online .hubcard .ct { font-size:10px; font-weight:700; letter-spacing:.2em; color:#bcd3ea; text-transform:uppercase; margin-bottom:9px; display:flex; align-items:center; gap:8px; }',
    '#tc-online .hubcard .ct .cico { color:#84c4ff; display:inline-flex; }',
    '#tc-online .hcol2 { display:grid; grid-template-columns:1fr 1fr; gap:14px; align-items:start; }',
    '#tc-online .btn.big { width:100%; padding:11px; font-size:12px; letter-spacing:.14em; }',
    '#tc-online .btn.big + .btn.big { margin-top:8px; }',
    // the friends court
    '#tc-online .frlist { display:flex; flex-direction:column; gap:8px; }',
    '#tc-online .frrow { display:flex; gap:12px; align-items:center; border:1px solid #92b2d433; border-radius:10px; padding:10px 12px; background:#101a2ab3; transition:border-color .15s ease; }',
    '#tc-online .frrow:hover { border-color:#86a8ce52; }',
    '#tc-online .frrow .fmeta { flex:1; min-width:0; }',
    '#tc-online .frrow .fn { font-size:12.5px; font-weight:700; color:#d6ecff; display:flex; align-items:baseline; gap:8px; min-width:0; }',
    '#tc-online .frrow .fn .fh { font-size:9.5px; font-weight:600; color:#84c4ff; letter-spacing:.05em; }',
    '#tc-online .frrow .fst { display:flex; align-items:center; gap:6px; font-size:8px; color:#a4936f; letter-spacing:.14em; text-transform:uppercase; margin-top:3px; }',
    '#tc-online .fdot2 { width:7px; height:7px; border-radius:99px; background:#5a667a; flex:none; }',
    '#tc-online .fdot2.on { background:#5ee9b5; box-shadow:0 0 8px #5ee9b5aa; }',
    '#tc-online .fdot2.wait { background:#ffb35e; animation:tcpulse 1.1s ease-in-out infinite; }',
    // room player cards
    '#tc-online .plcard { display:flex; gap:12px; align-items:center; border:1px solid #92b2d433; border-radius:10px; padding:12px 14px; background:#101a2ab3; margin-bottom:10px; }',
    '#tc-online .plcard.me { border-color:#84c4ff52; background:#26456e5c; }',
    '#tc-online .plcard .pmeta { flex:1; min-width:0; }',
    '#tc-online .plcard .pn { font-size:13px; font-weight:700; color:#d6ecff; display:flex; align-items:baseline; gap:8px; }',
    '#tc-online .plcard .pn .you { font-size:8.5px; color:#a4936f; letter-spacing:.16em; font-weight:600; }',
    '#tc-online .plcard .ph2 { font-size:9.5px; color:#84c4ff; margin-top:2px; letter-spacing:.05em; }',
    '#tc-online .plcard .pchips { display:flex; flex-wrap:wrap; gap:5px; margin-top:6px; }',
    '#tc-online .islechip { font-size:8px; font-weight:700; letter-spacing:.16em; padding:2px 8px; border-radius:99px; border:1px solid #86a8ce52; color:#bcd3ea; }',
    '#tc-online .islechip.w { border-color:#84c4ff66; color:#84c4ff; }',
    '#tc-online .islechip.e { border-color:#e7d6ad66; color:#e7d6ad; }',
    '#tc-online .rdychip { font-size:8px; font-weight:700; letter-spacing:.14em; padding:2px 8px; border-radius:99px; border:1px solid #5ee9b566; color:#5ee9b5; }',
    '#tc-online .rdychip.no { border-color:#86a8ce3d; color:#8fa3bd; }',
    '#tc-online .offchip { font-size:8px; font-weight:700; letter-spacing:.14em; padding:2px 8px; border-radius:99px; border:1px solid #ffb35e55; color:#ffb35e; }',
    // the naming wizard
    '#tc-online .wiz { display:flex; flex-direction:column; align-items:center; text-align:center; padding:6px 40px; }',
    '#tc-online .wiz h2 { font-size:17px; letter-spacing:.22em; color:#d6ecff; font-weight:700; margin:4px 0 2px; }',
    '#tc-online .wiz .wsub { font-size:10.5px; color:#a4936f; line-height:1.55; max-width:420px; }',
    '#tc-online .wiz .steps { display:flex; gap:6px; margin:14px 0 2px; }',
    '#tc-online .wiz .steps i { width:30px; height:3px; border-radius:99px; background:#26456e; }',
    '#tc-online .wiz .steps i.on { background:#84c4ff; }',
    '#tc-online .wiz .steps span { font-size:7.5px; letter-spacing:.18em; color:#7e93ad; margin-top:3px; }',
    '#tc-online .wiz .field { width:360px; margin:12px 0 4px; text-align:left; }',
    '#tc-online .wiz .field .fl { font-size:9px; letter-spacing:.2em; text-transform:uppercase; color:#b09a6e; margin-bottom:6px; display:flex; justify-content:space-between; align-items:baseline; }',
    '#tc-online .wiz .field .fl .at { color:#84c4ff; font-size:12px; letter-spacing:0; }',
    '#tc-online .wiz .field input { font-size:14px; padding:10px 12px; letter-spacing:.05em; }',
    '#tc-online .wiz .field input.h { text-align:center; letter-spacing:.14em; }',
    '#tc-online .wiz .hwrap { display:flex; gap:8px; align-items:stretch; }',
    '#tc-online .wiz .hwrap .atp { display:flex; align-items:center; padding:0 12px; border:1px solid #92b2d44d; border-radius:7px; background:#0d1522; color:#84c4ff; font-size:15px; font-weight:700; }',
    '#tc-online .wiz .sugg { display:flex; gap:6px; flex-wrap:wrap; justify-content:center; margin-top:9px; }',
    '#tc-online .wiz .sugg button { border-radius:99px; border:1px solid #86a8ce52; background:#1a2842a6; color:#c2d0df; font-size:10px; padding:4px 13px; cursor:pointer; letter-spacing:.04em; transition:border-color .15s ease, color .15s ease; }',
    '#tc-online .wiz .sugg button:hover { border-color:#84c4ff6b; color:#d6ecff; }',
    '#tc-online .wiz .verdict { font-size:10px; letter-spacing:.08em; margin-top:9px; min-height:15px; }',
    '#tc-online .wiz .verdict.ok { color:#5ee9b5; }',
    '#tc-online .wiz .verdict.no { color:#ff9d8f; }',
    '#tc-online .wiz .verdict.wait { color:#ffb35e; }',
    '#tc-online .wiz .wbtns { display:flex; gap:8px; margin-top:14px; }',
    '#tc-online .wiz .skip { margin-top:12px; font-size:9px; color:#7e93ad; letter-spacing:.1em; background:none; border:none; cursor:pointer; text-decoration:underline; text-underline-offset:3px; }',
    '#tc-online .wiz .skip:hover { color:#a4936f; }',
    '#tc-online .wiz .crownline { margin:6px 0 2px; }',
    // gilded horizontal scroller (no bar, parchment fades)
    '#tc-online .hscroll { overflow-x:auto; scrollbar-width:none; -ms-overflow-style:none; padding-bottom:3px; -webkit-mask-image:linear-gradient(90deg,transparent 0,#000 14px,#000 calc(100% - 14px),transparent 100%); mask-image:linear-gradient(90deg,transparent 0,#000 14px,#000 calc(100% - 14px),transparent 100%); }',
    '#tc-online .hscroll::-webkit-scrollbar { display:none; width:0; height:0; }',
    /* ==== [v5.9.36] FRIENDS PANEL CSS (moved into the true CSS array) ==== */
    /* ==== [v5.9.36] THE FRIENDS COURT PANEL — Fortnite-style drawer ==== */
    '.tc-friendbtn { position: fixed; top: 14px; right: 16px; z-index: 60; display: flex; align-items: center; gap: 8px; padding: 9px 14px; border-radius: 99px; border: 1px solid rgba(132,196,255,.35); background: linear-gradient(180deg, rgba(34,58,90,.92), rgba(16,28,46,.94)); color: #d6ecff; font-size: 11px; font-weight: 700; letter-spacing: .12em; cursor: pointer; pointer-events: auto; box-shadow: 0 6px 22px rgba(0,0,0,.5), inset 0 1px 0 rgba(255,255,255,.08); transition: transform .18s cubic-bezier(.34,1.56,.64,1), border-color .18s ease, box-shadow .18s ease; }',
    '.tc-friendbtn:hover { transform: translateY(-2px) scale(1.04); border-color: rgba(132,196,255,.8); box-shadow: 0 10px 30px rgba(0,0,0,.6), 0 0 18px rgba(132,196,255,.25), inset 0 1px 0 rgba(255,255,255,.1); }',
    '.tc-friendbtn:active { transform: translateY(0) scale(.97); }',
    '.tc-friendbtn .fbico { display: flex; width: 18px; height: 18px; }',
    '.tc-friendbtn .fbcount { min-width: 17px; height: 17px; padding: 0 5px; border-radius: 99px; background: #3a76b8; color: #fff; font-size: 9.5px; font-weight: 800; display: flex; align-items: center; justify-content: center; letter-spacing: 0; }',
    '.tc-friendbtn .fbcount.hot { background: linear-gradient(180deg,#e05340,#a52c1d); animation: tcbpulse 1.6s ease-in-out infinite; }',
    '.tc-frscrim { position: fixed; inset: 0; z-index: 70; background: rgba(6,9,14,.45); backdrop-filter: blur(2px); opacity: 0; transition: opacity .28s ease; pointer-events: auto; }',
    '.tc-frscrim.on { opacity: 1; }',
    '.tc-frpanel { position: fixed; top: 0; right: 0; bottom: 0; z-index: 71; width: min(372px, 94vw); display: flex; flex-direction: column; background: linear-gradient(160deg, rgba(21,31,47,.98), rgba(12,18,30,.99)); border-left: 1px solid rgba(132,196,255,.28); box-shadow: -18px 0 60px rgba(0,0,0,.65), inset 1px 0 0 rgba(255,255,255,.05); transform: translateX(105%); transition: transform .38s cubic-bezier(.32,.72,.28,1); pointer-events: auto; }',
    '.tc-frpanel.on { transform: translateX(0); }',
    '.tc-frpanel .frhead { display: flex; align-items: center; gap: 10px; padding: 18px 18px 14px; border-bottom: 1px solid rgba(146,178,212,.18); }',
    '.tc-frpanel .frhead h3 { margin: 0; font-size: 15px; letter-spacing: .22em; color: #d6ecff; font-weight: 800; }',
    '.tc-frpanel .frhead .frsub { font-size: 9px; letter-spacing: .14em; color: #8fa8c4; margin-top: 3px; }',
    '.tc-frpanel .frclose { margin-left: auto; width: 30px; height: 30px; border-radius: 9px; border: 1px solid rgba(146,178,212,.25); background: transparent; color: #c2d0df; cursor: pointer; font-size: 15px; line-height: 1; display: flex; align-items: center; justify-content: center; transition: background .15s ease, transform .15s ease; }',
    '.tc-frpanel .frclose:hover { background: rgba(146,178,212,.15); transform: rotate(90deg); }',
    '.tc-frpanel .frbody { flex: 1; overflow-y: auto; padding: 14px 16px; scrollbar-width: thin; }',
    '.tc-frpanel .fradd { display: flex; gap: 7px; margin-bottom: 14px; }',
    '.tc-frpanel .fradd input { flex: 1; min-width: 0; border-radius: 8px; border: 1px solid rgba(134,168,206,.35); background: rgba(10,16,28,.7); color: #f3f7fd; padding: 8px 11px; font-size: 11px; letter-spacing: .04em; outline: none; }',
    '.tc-frpanel .fradd input:focus { border-color: rgba(132,196,255,.7); box-shadow: 0 0 0 3px rgba(132,196,255,.15); }',
    '.tc-frpanel .fradd .btn { white-space: nowrap; }',
    '.tc-frpanel .frsec { font-size: 9px; font-weight: 800; letter-spacing: .2em; color: #8fa8c4; margin: 4px 0 8px; }',
    '.tc-frpanel .frcard { display: flex; align-items: center; gap: 10px; padding: 10px 11px; border-radius: 12px; border: 1px solid rgba(146,178,212,.16); background: rgba(22,33,52,.6); margin-bottom: 8px; transition: border-color .18s ease, background .18s ease; animation: tcfrin .3s cubic-bezier(.3,.7,.3,1) backwards; }',
    '.tc-frpanel .frcard:hover { border-color: rgba(132,196,255,.4); background: rgba(28,42,64,.7); }',
    '.tc-frpanel .frcard .frmeta { flex: 1; min-width: 0; }',
    '.tc-frpanel .frcard .frname { font-size: 12.5px; font-weight: 700; color: #e7f1fb; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
    '.tc-frpanel .frcard .frname .fh { color: #84c4ff; font-size: 10px; margin-left: 5px; }',
    '.tc-frpanel .frcard .frst { font-size: 9.5px; color: #8fa8c4; margin-top: 2px; display: flex; align-items: center; gap: 5px; }',
    '.tc-frpanel .frcard .frst .dot { width: 6px; height: 6px; border-radius: 99px; background: #5b6b80; }',
    '.tc-frpanel .frcard .frst .dot.on { background: #5ee9b5; box-shadow: 0 0 8px rgba(94,233,181,.8); animation: tcbpulse 2.2s ease-in-out infinite; }',
    '.tc-frpanel .frcard .frst .dot.calling { background: #ffb35e; }',
    '.tc-frpanel .frcard .fracts { display: flex; gap: 5px; flex: none; }',
    '.tc-frpanel .frcard .fracts .btn.sm { padding: 5px 8px; font-size: 9.5px; }',
    '.tc-frpanel .frempty { text-align: center; padding: 34px 18px; color: #8fa8c4; font-size: 11px; line-height: 1.8; }',
    '.tc-frpanel .frempty svg { opacity: .4; margin-bottom: 8px; }',
    '.tc-frpanel .frfoot { padding: 10px 16px 14px; border-top: 1px solid rgba(146,178,212,.18); font-size: 9px; color: #7e93ad; letter-spacing: .06em; display: flex; justify-content: space-between; align-items: center; }',
    '.tc-frpanel .frfoot b { color: #84c4ff; letter-spacing: .18em; }',
    /* DM drawer */
    '.tc-frdm { position: fixed; right: 0; top: 0; bottom: 0; z-index: 72; width: min(340px, 94vw); display: flex; flex-direction: column; background: linear-gradient(165deg, rgba(19,29,45,.99), rgba(11,17,28,.99)); border-left: 1px solid rgba(132,196,255,.28); box-shadow: -18px 0 60px rgba(0,0,0,.7); transform: translateX(105%); transition: transform .34s cubic-bezier(.32,.72,.28,1); pointer-events: auto; }',
    '.tc-frdm.on { transform: translateX(0); }',
    '.tc-frdm .dmhead { display: flex; align-items: center; gap: 9px; padding: 15px 15px 12px; border-bottom: 1px solid rgba(146,178,212,.18); }',
    '.tc-frdm .dmhead .frname { font-size: 13px; font-weight: 800; color: #e7f1fb; }',
    '.tc-frdm .dmhead .frst { font-size: 9px; color: #8fa8c4; margin-top: 1px; display: flex; align-items: center; gap: 5px; }',
    '.tc-frdm .dmbody { flex: 1; overflow-y: auto; padding: 13px 14px; display: flex; flex-direction: column; gap: 8px; }',
    '.tc-frdm .dmb { max-width: 86%; padding: 8px 12px; border-radius: 13px; font-size: 11.5px; line-height: 1.5; word-wrap: break-word; }',
    '.tc-frdm .dmb.them { align-self: flex-start; background: rgba(52,102,158,.35); border: 1px solid rgba(132,196,255,.2); color: #e7f1fb; border-bottom-left-radius: 4px; animation: tcfrin .25s ease backwards; }',
    '.tc-frdm .dmb.me { align-self: flex-end; background: linear-gradient(180deg, rgba(60,118,184,.5), rgba(40,80,128,.5)); border: 1px solid rgba(132,196,255,.3); color: #f3f7fd; border-bottom-right-radius: 4px; animation: tcfrin .25s ease backwards; }',
    '.tc-frdm .dmb .dmt { display: block; font-size: 8px; color: rgba(216,232,247,.45); margin-top: 3px; letter-spacing: .06em; }',
    '.tc-frdm .dmsys { align-self: center; font-size: 9px; color: #7e93ad; padding: 2px 0; letter-spacing: .08em; }',
    '.tc-frdm .dmfoot { display: flex; gap: 8px; padding: 12px 14px 14px; border-top: 1px solid rgba(146,178,212,.18); }',
    '.tc-frdm .dmfoot input { flex: 1; min-width: 0; border-radius: 9px; border: 1px solid rgba(134,168,206,.35); background: rgba(10,16,28,.7); color: #f3f7fd; padding: 9px 12px; font-size: 11.5px; outline: none; }',
    '.tc-frdm .dmfoot input:focus { border-color: rgba(132,196,255,.7); box-shadow: 0 0 0 3px rgba(132,196,255,.15); }',
    '.tc-frdm .dmempty { margin: auto; text-align: center; color: #7e93ad; font-size: 10.5px; padding: 20px; line-height: 1.8; }',
    '@keyframes tcfrin { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }',
    '@keyframes tcbpulse { 0%,100% { opacity: 1; } 50% { opacity: .55; } }',
  ].join('\n');

  // ---- storage / identity ------------------------------------------------
  function lsGet(k, d) { try { var v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) {} }
  function randCode(n, alpha) {
    var a = alpha || 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    var s = '';
    for (var i = 0; i < n; i++) s += a[Math.floor(Math.random() * a.length)];
    return s;
  }
  function myPid() {
    if (S.pid) return S.pid;
    // sessionStorage pid = "second monarch on this device" (own tab identity)
    var sp = null; try { sp = sessionStorage.getItem(LS_PID); } catch (e) {}
    if (sp) { S.pid = sp; return sp; }
    var p = lsGet(LS_PID, null);
    if (!p) { p = randCode(6); lsSet(LS_PID, p); }
    S.pid = p;
    return p;
  }
  function becomeSecondMonarch() {
    safe(function () {
      var p = randCode(6);
      try { sessionStorage.setItem(LS_PID, p); } catch (e) {}
      S.pid = p;
      S.name = '';
      S.handle = null;
    });
  }
  function isSecondMonarch() { try { return !!sessionStorage.getItem(LS_PID); } catch (e) { return false; } }
  /* =====================================================================
   * [TC v5.1] IDENTITY — two names, one monarch
   *   display name : free-form, changeable, shown on cards and in chat
   *   @handle      : unique across the living game. Proof of ownership is
   *                  the signalling cloud itself (only one page can hold
   *                  the peer id 'tcz2-u-<handle>'), or — on one device —
   *                  the loopback alias registry. A handle that answers
   *                  anywhere is taken; a silent one is yours to take.
   * ===================================================================== */
  function identityKey() { return LS_IDENTITY + myPid(); }
  function identity() {
    var id = safe(function () { return JSON.parse(lsGet(identityKey(), 'null')); }) || null;
    if (!id) return null;
    return { name: String(id.name || 'Monarch').slice(0, 18), handle: id.handle ? String(id.handle).slice(0, 16) : null };
  }
  function saveIdentity(name, handle) {
    lsSet(identityKey(), JSON.stringify({ name: String(name || 'Monarch').slice(0, 18), handle: handle || null }));
    S.name = String(name || 'Monarch').slice(0, 18);
    S.handle = handle || null;
    lsSet(nameKey(), S.name);
    if (S.handle) startBeacon();
    render();
  }
  /* [v5.9.36] the quiet twin of saveIdentity: same persistence, no render
   * — the wizard persists the typed name on every keystroke without
   * tearing down the input mid-typing (hubRestore would keep it, but the
   * flicker alone would feel wrong). */
  function saveIdentityQuiet(name, handle) {
    lsSet(identityKey(), JSON.stringify({ name: String(name || 'Monarch').slice(0, 18), handle: handle || null }));
    S.name = String(name || 'Monarch').slice(0, 18);
    if (handle) S.handle = handle;
    lsSet(nameKey(), S.name);
  }
  function normHandle(h) { return String(h || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, ''); }
  function handleOk(h) { return HANDLE_RE.test(String(h || '')); }
  function handleCode(h) { return 'AT-' + String(h).toUpperCase(); }
  function hashStr(str) {
    var h = 2166136261;
    str = String(str || 'x');
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  /* the crest: a deterministic coat of arms drawn from any seed (a realm
   * code, a handle) — every monarch gets heraldry that is theirs alone */
  function crestSvg(seed, sz) {
    sz = sz || 34;
    var h = hashStr(seed);
    var pal = [['#84c4ff', '#1d3a5f'], ['#e7d6ad', '#6d5a33'], ['#9fe6a0', '#2c5a3d'], ['#ff9d8f', '#6e3a30'], ['#d6ecff', '#37506e'], ['#ffb35e', '#6e4d2a']];
    var c = pal[h % pal.length];
    var charge = (h >> 8) % 4;
    var chg = charge === 0 ? '<path d="M12 6.5v11M6.5 12h11" stroke="' + c[0] + '" stroke-width="2.4" stroke-linecap="round"/>'
      : charge === 1 ? '<path d="M7 16.5l5-8.5 5 8.5" fill="none" stroke="' + c[0] + '" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>'
      : charge === 2 ? '<circle cx="12" cy="12" r="4.2" fill="' + c[0] + '"/>'
      : '<path d="M12 5.8l1.7 3.8 4.1.4-3.1 2.8.9 4-3.6-2-3.6 2 .9-4-3.1-2.8 4.1-.4z" fill="' + c[0] + '"/>';
    return '<svg class="crest" width="' + sz + '" height="' + sz + '" viewBox="0 0 24 28" aria-hidden="true">' +
      '<path d="M12 1l10 3.2v9.4c0 6.4-4.4 10.6-10 13.4C6.4 24.2 2 20 2 13.6V4.2z" fill="' + c[1] + '" stroke="rgba(0,0,0,.35)"/>' +
      '<path d="M12 2.6l8.4 2.7v8.2c0 5.4-3.7 9-8.4 11.5-4.7-2.5-8.4-6.1-8.4-11.5V5.3z" fill="none" stroke="' + c[0] + '59" stroke-width=".8"/>' +
      chg + '</svg>';
  }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  function suggestNames() {
    var out = [], used = {};
    while (out.length < 3) {
      var n = pick(NAMES_FIRST) + ' ' + pick(NAMES_EPITHET);
      if (used[n]) continue;
      used[n] = 1; out.push(n);
    }
    return out;
  }
  function suggestHandles(name) {
    var base = normHandle(String(name || '').split(' ')[0] || '') || pick(HANDLE_A);
    if (base.length > 10) base = base.slice(0, 10);
    var out = [base + Math.floor(Math.random() * 90 + 10)];
    var used = {}; used[out[0]] = 1;
    while (out.length < 3) {
      var h = pick(HANDLE_A) + pick(HANDLE_B) + (Math.random() < 0.5 ? '' : String(Math.floor(Math.random() * 90 + 10)));
      if (used[h]) continue;
      used[h] = 1; out.push(h);
    }
    return out;
  }
  // does a handle answer anywhere? (never claims — pure availability probe)
  function checkHandle(h, cb) { // cb('free' | 'taken' | 'cloud')
    if (!handleOk(h)) { cb('invalid'); return; }
    var mine = identity();
    if (mine && mine.handle === h) { cb('free'); return; }  // our own name
    dialCode(handleCode(h), function (ch) {
      if (ch) { safe(function () { if (ch.alive && !ch.__tcBound) ch.close(); }); cb('taken'); return; }
      cb('free');
    }, 6000);
  }
  // claim it for the crown: the cloud itself is the registrar
  function claimHandle(h, cb) { // cb(ok, why) why: 'taken'|'invalid'|'cloud'
    if (!handleOk(h)) { cb(false, 'invalid'); return; }
    if (window.__tcNetForce === 'loopback') {
      checkHandle(h, function (v) {
        if (v === 'taken') { cb(false, 'taken'); return; }
        if (v === 'invalid') { cb(false, 'invalid'); return; }
        loopNet.registerAlias(handleCode(h));
        cb(true, null);
      });
      return;
    }
    if (typeof Peer !== 'function') { cb(false, 'cloud'); return; }
    safe(function () {
      var settled = false;
      var probe = new Peer('tcz2-u-' + h, { debug: 0, config: ICE });
      var to = setTimeout(function () {
        if (settled) return;
        settled = true;
        safe(function () { probe.destroy(); });
        cb(false, 'cloud');
      }, 12000);
      probe.on('open', function () {
        if (settled) { safe(function () { probe.destroy(); }); return; }
        settled = true; clearTimeout(to);
        safe(function () { probe.destroy(); });
        cb(true, null);
      });
      probe.on('error', function (err) {
        if (settled) return;
        settled = true; clearTimeout(to);
        safe(function () { probe.destroy(); });
        cb(false, (err && err.type === 'unavailable-id') ? 'taken' : 'cloud');
      });
    });
  }
  /* the handle beacon: while you play, a second tiny peer wearing your
   * handle answers 'whois' knocks — that is how friends see your light and
   * how @handles find you across the sea. Failure is never fatal (another
   * tab of yours may already wear it — the light still shines). */
  var beacon = null;
  function startBeacon() {
    var id = identity();
    if (!id || !id.handle) return;
    if (beacon && beacon.handle === id.handle && beacon.live) return;
    stopBeacon();
    beacon = { handle: id.handle, live: false };
    if (window.__tcNetForce === 'loopback') {
      loopNet.registerAlias(handleCode(id.handle));
      beacon.live = true;
      return;
    }
    if (typeof Peer !== 'function') return;
    safe(function () {
      var p = new Peer('tcz2-u-' + id.handle, { debug: 0, config: ICE });
      beacon.peer = p;
      p.on('open', function () { if (beacon && beacon.peer === p) beacon.live = true; });
      p.on('connection', function (conn) {
        conn.on('open', function () {
          conn.on('data', function (m) {
            safe(function () {
              if (!m || m.v !== NET_VERSION) return;
              if (m.t === 'whois') conn.send({ v: NET_VERSION, t: 'whois_ok', d: { code: myPid(), name: S.name || 'Monarch', handle: (identity() || {}).handle || null, n: (m.d && m.d.n) || 0 } });
            });
          });
        });
        conn.on('close', function () { safe(function () { conn.close(); }); });
        conn.on('error', function () {});
      });
      p.on('error', function () { if (beacon && beacon.peer === p) beacon.live = false; });
    });
  }
  function stopBeacon() {
    if (!beacon) return;
    if (beacon.peer) safe(function () { beacon.peer.destroy(); });
    if (window.__tcNetForce === 'loopback' && beacon.handle) loopNet.releaseAlias(handleCode(beacon.handle));
    beacon = null;
  }
  // single-flight whois (nonce matched — see the router case)
  var whoisWaiter = null, whoisSeq = 0;
  function askWhois(h, cb) {
    safe(function () { (window.__tcWhoisLog = window.__tcWhoisLog || []).push({ ask: h, waiterBusy: !!whoisWaiter, n: (whoisSeq + 1) }); });
    if (whoisWaiter) { cb(null); return; }
    var n = ++whoisSeq;
    dialCode(handleCode(h), function (ch) {
      if (!ch) { safe(function () { (window.__tcWhoisLog = window.__tcWhoisLog || []).push({ dialFail: h }); }); cb(null); return; }
      var to = setTimeout(function () {
        if (whoisWaiter && whoisWaiter.n === n) whoisWaiter = null;
        safe(function () { if (ch.alive && !ch.__tcBound) ch.close(); });
        cb(null);
      }, 9000);
      // when the answer lands, retire the alias channel too — its knock is done
      whoisWaiter = { n: n, cb: function (d) { safe(function () { if (ch.alive && !ch.__tcBound) ch.close(); }); cb(d); }, to: to };
      sendEnv(ch, { t: 'whois', d: { n: n } });
    }, 6000);
  }

  function battlesKey() { return LS_BATTLES + myPid(); }
  function nameKey() { return LS_NAME + myPid(); }
  function chronKey() { return LS_CHRON + myPid(); }
  function loadChronicle() { S.chronicle = safe(function () { return JSON.parse(lsGet(chronKey(), '{"wins":0,"battles":0}')) || { wins: 0, battles: 0 }; }) || { wins: 0, battles: 0 }; }
  function saveChronicle() { lsSet(chronKey(), JSON.stringify(S.chronicle)); }
  function battleRecords() { return safe(function () { return JSON.parse(lsGet(battlesKey(), '[]')) || []; }) || []; }
  function saveBattleRecords(list) { lsSet(battlesKey(), JSON.stringify(list.slice(0, 10))); }
  function upsertRecord(rec) {
    var list = battleRecords().filter(function (r) { return r.battleId !== rec.battleId; });
    list.unshift(rec);
    saveBattleRecords(list);
  }
  function findRecord(battleId) {
    var l = battleRecords();
    for (var i = 0; i < l.length; i++) if (l[i].battleId === battleId) return l[i];
    return null;
  }
  function saveSlotKey(battleId) { return LS_SAVE + myPid() + '-' + battleId; }
  function saveEngineWorld(label) {
    return safe(function () {
      var eng = window.__engine;
      if (!eng || !eng.canSave || !eng.canSave() || !S.battleId) return false;
      var blob = eng.saveGame(label || ('Online battle ' + S.battleId));
      if (!blob) return false;
      return lsSet(saveSlotKey(S.battleId), JSON.stringify(blob));
    });
  }
  function loadEngineBlob(battleId) {
    return safe(function () {
      var raw = lsGet(saveSlotKey(battleId), null);
      if (!raw) return null;
      var blob = JSON.parse(raw);
      return blob && blob.setup && blob.sim ? blob : null;
    });
  }

  // ---- engine bridge -----------------------------------------------------
  function currentGp() {
    // a gameplay is only CURRENT when its sim owns the engine's live world:
    // during a reforge the world swaps before the gameplay does, and acting
    // on the stale one would freeze/mutate a sim that is about to die.
    var eng = window.__engine;
    if (!eng || typeof eng.getGameplay !== 'function') return null;
    var gp = eng.getGameplay();
    if (!gp || !gp.onlineSnapshot || !gp.sim) return null;
    var w = (typeof eng.getWorld === 'function') ? eng.getWorld() : null;
    if (w && gp.sim.world !== w) return null;
    return gp;
  }
  function waitEngine(cb, tries) {
    tries = tries || 0;
    if (tries > 150) return;
    var eng = window.__engine;
    var gp = currentGp();
    if (gp) { S.engine = eng; S.gp = gp; cb(eng, gp); return; }
    setTimeout(function () { waitEngine(cb, tries + 1); }, 200);
  }
  function toast(msg) {
    safe(function () { if (S.engine && S.engine.callbacks && S.engine.callbacks.onToast) S.engine.callbacks.onToast(msg); });
  }
  function relOf(seatA, seatB) {
    var k = Math.min(seatA, seatB) + ':' + Math.max(seatA, seatB);
    return S.relations[k] || 'neutral';
  }
  function playerName(seat) {
    for (var i = 0; i < (S.standings || []).length; i++) if (S.standings[i].seat === seat) return S.standings[i].name;
    var ps = (S.room && S.room.players) || [];
    for (var j = 0; j < ps.length; j++) if (ps[j].seat === seat) return ps[j].name;
    return 'A monarch';
  }
  function mirroredSeat() {
    var m = null;
    Object.keys(S.mirrorOf).forEach(function (k) { if (S.mirrorOf[k] === S.seat) m = parseInt(k, 10); });
    return m;
  }

  /* ======================================================================
   * TRANSPORT — two interchangeable carriers with one message envelope
   *   {v:4, t:'emit'|'res'|'ack'|'ping'|'pong'|'join'|'invite'|
   *    'invite_reply'|'knock'|'knock_ok'|'not_hosting'|'busy'|'closed_by_host'}
   *   PeerCarrier  : peerjs over the free public signalling cloud; the game
   *                  data itself is direct browser-to-browser (WebRTC).
   *   LoopCarrier  : BroadcastChannel — same-device tabs and the test rig.
   * ====================================================================== */
  var ICE = {
    iceServers: [
      { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
      { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
      { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
      { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' },
    ],
  };

  function peerIdFor(code) {
    code = String(code).toUpperCase();
    // quick-match lobbies live on their own peer ids (tcz2-lobby-N)
    if (code.indexOf('LOBBY-SLOT-') === 0) return 'tcz2-lobby-' + code.slice(11);
    // [TC v5.1] @handle beacons live under their own namespace (tcz2-u-...)
    if (code.indexOf('AT-') === 0) return 'tcz2-u-' + code.slice(3).toLowerCase();
    return PEER_PREFIX + code;
  }

  // A Channel wraps one connection to one remote player.
  function Channel(opts) {
    var ch = this;
    ch.code = opts.code;            // remote realm code
    ch.outgoing = !!opts.outgoing;  // did we dial out?
    ch.lastRx = Date.now();
    ch.alive = true;
    ch.onmessage = null; ch.onclose = null;
    ch.send = opts.send;            // function(obj) -> void
    ch.raw = opts.raw;
    ch.close = function () {
      if (!ch.alive) return;
      ch.alive = false;
      safe(function () { opts.close(); });
      if (ch.onclose) ch.onclose();
    };
  }

  // ---------------- PeerJS carrier ----------------
  var peerNet = {
    peer: null,
    starting: false,
    status: 'off',   // off | starting | on | reconnecting | error
    channels: {},    // code -> Channel
    onChannel: null, // callback(Channel) for accepted (incoming) channels
    pendingDials: {},// code -> [cb] awaiting open or failure
    ensure: function (cb) {
      var net = this;
      if (net.status === 'on') { cb(true); return; }
      /* [v5.9.15] THE STANDING PEER: during a reconnect the OLD peer is
       * already re-registering its own id — minting a second one raced
       * the first on the cloud, and the loser's 'unavailable-id' handler
       * silently re-rolled the realm code out from under a live battle.
       * A reconnecting peer is waited for, never replaced. */
      if (net.status === 'reconnecting' && net.peer) {
        if (cb) net._waitCbs = (net._waitCbs || []).concat(cb);
        return;
      }
      if (net.starting) return;
      if (typeof Peer !== 'function') { cb(false, 'peerjs-missing'); return; }
      net.starting = true; net.status = 'starting';
      safe(function () {
        var p = new Peer(peerIdFor(myPid()), { debug: 0, config: ICE });
        net.peer = p;
        p.on('open', function () {
          var first = !net._everOpened;
          net._everOpened = true;
          net.starting = false; net.status = 'on'; if (cb) cb(true); render();
          /* waiters from the reconnect window ride the same open */
          var waits = net._waitCbs || []; net._waitCbs = [];
          waits.forEach(function (f) { safe(function () { f(true); }); });
          // our internet came BACK (reconnect): tell the client layer so a
          // lonely host can check whether the throne moved on without them
          if (!first && net.onReopen) safe(function () { net.onReopen(); });
        });
        p.on('connection', function (conn) {
          // remote code derived from the peer id (tcz2-XXXXXX)
          var code = String(conn.peer || '').replace(PEER_PREFIX, '').toUpperCase();
          conn.on('open', function () {
            var ch = new Channel({
              code: code, outgoing: false, raw: conn,
              send: function (o) { safe(function () { conn.send(o); }); },
              close: function () { safe(function () { conn.close(); }); },
            });
            // default router so join/invite/knock are never dropped while
            // no room socket owns the channel yet
            ch.onmessage = function (m) { if (appRouter) appRouter(ch, m); };
            conn.on('data', function (d) { ch.lastRx = Date.now(); if (ch.onmessage) ch.onmessage(d); });
            conn.on('close', function () { ch.close(); });
            conn.on('error', function () { ch.close(); });
            net.channels[code] = ch;
            if (net.onChannel) net.onChannel(ch);
          });
          conn.on('error', function () {});
        });
        p.on('disconnected', function () {
          // lost the signalling socket (our own Wi-Fi blinked) — re-register id
          net.status = 'reconnecting';
          safe(function () { p.reconnect(); });
        });
        p.on('error', function (err) {
          var t = err && err.type;
          if (t === 'unavailable-id') {
            // our realm code is taken on the cloud (fresh install on a copied
            // folder) — the old peer must DIE before a new one rises, or two
            // peers fight over one id and the loser keeps firing errors
            safe(function () { try { p.destroy(); } catch (e) {} });
            lsSet(LS_PID, randCode(6));
            try { sessionStorage.removeItem(LS_PID); } catch (e) {}
            S.pid = null;
            net.peer = null; net.starting = false; net.status = 'off';
            net.ensure(cb);
            return;
          }
          if (t === 'peer-unavailable') {
            // the id we dialed is not online — wake the waiting dialers
            var msg = String((err && err.message) || '');
            Object.keys(net.pendingDials).forEach(function (code) {
              if (msg.indexOf(peerIdFor(code)) >= 0) {
                var cbs = net.pendingDials[code] || [];
                net.pendingDials[code] = [];
                cbs.forEach(function (f) { f(null, 'unreachable'); });
              }
            });
            return;
          }
          net.starting = false; net.status = 'error';
          var waits = net._waitCbs || []; net._waitCbs = [];
          waits.forEach(function (f) { safe(function () { f(false, t); }); });
          if (cb) cb(false, t);
        });
      });
    },
    dial: function (code, cb, timeoutMs) {
      var net = this;
      code = String(code).toUpperCase();
      if (net.channels[code] && net.channels[code].alive) { cb(net.channels[code]); return; }
      net.ensure(function (ok, why) {
        if (!ok) { cb(null, why || 'cloud-unreachable'); return; }
        if (!net.peer) { cb(null, 'no-peer'); return; }
        var done = false;
        net.pendingDials[code] = net.pendingDials[code] || [];
        var fail = function (whyFail) {
          if (done) return;
          done = true;
          var cbs = net.pendingDials[code] || [];
          net.pendingDials[code] = [];
          cbs.forEach(function (f) { f(null, whyFail); });
        };
        net.pendingDials[code].push(function (ch2, why2) {
          if (ch2) return; // success handled below
          cb(null, why2 || 'unreachable');
        });
        var conn = safe(function () { return net.peer.connect(peerIdFor(code), { reliable: true }); });
        if (!conn) { fail('dial-failed'); return; }
        var to = setTimeout(function () { fail('timeout'); safe(function () { conn.close(); }); }, timeoutMs || DIAL_TIMEOUT_MS);
        conn.on('open', function () {
          if (done) { safe(function () { conn.close(); }); return; }
          done = true; clearTimeout(to);
          net.pendingDials[code] = [];
          var ch = new Channel({
            code: code, outgoing: true, raw: conn,
            send: function (o) { safe(function () { conn.send(o); }); },
            close: function () { safe(function () { conn.close(); }); },
          });
          ch.onmessage = function (m) { if (appRouter) appRouter(ch, m); };
          conn.on('data', function (d) { ch.lastRx = Date.now(); if (ch.onmessage) ch.onmessage(d); });
          conn.on('close', function () { ch.close(); });
          conn.on('error', function () { ch.close(); });
          net.channels[code] = ch;
          cb(ch);
        });
        conn.on('error', function () { fail('unreachable'); });
      });
    },
  };

  // ---------------- Loopback carrier (same device / tests) ----------------
  // The "wire" is a BroadcastChannel; messages are addressed {from, to, m}.
  // A connection is virtual: both sides keep a Channel for the other code.
  var loopNet = {
    bus: null,
    channels: {},
    onChannel: null,
    aliases: {},        // claimed rendezvous codes (quick-match lobbies)
    helloAcks: {},      // code -> [cb] waiting for dial acks
    ensure: function (cb) {
      var net = this;
      if (net.bus) { cb(true); return; }
      var ok = safe(function () {
        if (typeof BroadcastChannel !== 'function') return false;
        net.bus = new BroadcastChannel('tcon-bus');
        net.bus.onmessage = function (ev) {
          var pack = ev.data;
          if (!pack || !pack.from || pack.from === myPid()) return;
          if (pack.to !== 'any' && pack.to !== myPid() && !net.aliases[pack.to]) return;
          var code = String(pack.from).toUpperCase();
          var m = pack.m || {};
          if (m.t === '__hello_ack__') {
            var waiters = net.helloAcks[code] || [];
            net.helloAcks[code] = [];
            waiters.forEach(function (w) { w(true); });
            return;
          }
          var ch = net.channels[code];
          if (!ch || !ch.alive) {
            if (m.t === '__hello__') {
              if (S.debug.deaf) return; // tests: this page is "unreachable"
              // someone dials us — make sure they know we are here. The ack
              // is signed with the identity they ADDRESSED (pack.to): a realm
              // code dial hears from that realm code, a LOBBY-SLOT dial hears
              // from the lobby itself — the dialer's waiter key matches either
              // way ([TC v5] quick-match rendezvous).
              safe(function () { net.bus.postMessage({ from: pack.to, to: code, m: { t: '__hello_ack__' } }); });
              return; // probe only, no payload channel needed yet
            }
            ch = net.makeChannel(code, false);
          } else if (m.t === '__hello__') {
            safe(function () { net.bus.postMessage({ from: pack.to, to: code, m: { t: '__hello_ack__' } }); });
            return;
          }
          ch.lastRx = Date.now();
          if (m.t === '__closed__') { ch.alive = false; if (ch.onclose) ch.onclose(); return; }
          if (ch.onmessage) ch.onmessage(m);
        };
        return true;
      });
      cb(!!ok, ok ? null : 'no-broadcastchannel');
    },
    makeChannel: function (code, outgoing) {
      var net = this;
      var ch = new Channel({
        code: code, outgoing: !!outgoing, raw: null,
        send: function (o) { safe(function () { net.bus.postMessage({ from: myPid(), to: code, m: o }); }); },
        // NOTE: no alive-guard here — the Channel wrapper already flipped
        // alive to false BEFORE calling us; our whole job is to TELL the far
        // side (post __closed__), and bailing early would swallow the notice
        // and leave a ghost channel alive on their side forever.
        close: function () {
          safe(function () { net.bus.postMessage({ from: myPid(), to: code, m: { t: '__closed__' } }); });
        },
      });
      ch.onmessage = function (m) { if (appRouter) appRouter(ch, m); };
      net.channels[code] = ch;
      if (net.onChannel) net.onChannel(ch);
      return ch;
    },
    registerAlias: function (code) { this.aliases[code] = true; },
    releaseAlias: function (code) { delete this.aliases[code]; },
    dial: function (code, cb, timeoutMs) {
      var net = this;
      code = String(code).toUpperCase();
      net.ensure(function (ok, why) {
        if (!ok) { cb(null, why || 'no-broadcastchannel'); return; }
        if (net.channels[code] && net.channels[code].alive) { cb(net.channels[code]); return; }
        var ch = net.makeChannel(code, true);
        var answered = false;
        // [TC v5.1] the ack settles the dial the MOMENT it lands — a busy or
        // backgrounded page answers late, and waiting out the full window on
        // every hop stacked seconds onto multi-hop chains (whois → dial →
        // friend_req). The window is the patience, never the pace.
        var settle = function (won) {
          if (answered) return;
          answered = true;
          if (won) { cb(ch); return; }
          // nobody answered — drop the half-open channel
          ch.alive = false;
          delete net.channels[code];
          cb(null, 'timeout');
        };
        net.helloAcks[code] = net.helloAcks[code] || [];
        net.helloAcks[code].push(function () { settle(true); });
        safe(function () { net.bus.postMessage({ from: myPid(), to: code, m: { t: '__hello__' } }); });
        // a caller who is willing to wait (a promotion's mercy probe) gets a
        // longer hello window — a busy page under load may take a moment
        var helloWait = timeoutMs ? Math.min(timeoutMs, 8000) : 1500;
        setTimeout(function () { settle(false); }, helloWait);
      });
    },
  };

  function carrier() {
    var forced = (window.__tcNetForce === 'loopback');
    if (forced) return loopNet;
    return peerNet;
  }

  // unified dial with dedupe
  function dialCode(code, cb, timeoutMs) {
    var c = carrier();
    var existing = c.channels && c.channels[String(code).toUpperCase()];
    if (existing && existing.alive) { cb(existing); return; }
    c.dial(code, cb, timeoutMs);
  }

  function sendEnv(ch, obj) {
    safe(function () {
      logMsg('tx', ch, obj);
      ch.send(Object.assign({ v: NET_VERSION }, obj));
    });
  }

  /* ======================================================================
   * NET SOCKET SHIM — socket.io-shaped object over a bound channel.
   * The client UI code below keeps using emit/on exactly like before.
   * ====================================================================== */
  // [TC v5.1] channel-level envelopes that must ALWAYS reach the app router,
  // no matter which handler currently owns the channel (a fresh dial's default
  // router, a live seat binding, or a STALE socket left over from an earlier
  // match on the same wire). If a handler does not consume an envelope itself
  // it must forward it here — dropping one wedges the far side silently
  // (a 'join' swallowed by a stale socket = a reunion that never happens).
  function isRouterEnvelope(t) {
    return t === 'join' || t === 'invite' || t === 'invite_reply' || t === 'knock' ||
      t === 'knock_ok' || t === 'not_hosting' || t === 'busy' ||
      t === 'friend_req' || t === 'friend_reply' ||
      t === 'presence' || t === 'presence_ok' ||
      t === 'lobby_join' || t === 'lobby_ping' || t === 'lobby_leave' ||
      t === 'lobby_ok' || t === 'lobby_match' || t === 'lobby_pong' || t === 'lobby_busy' ||
      t === 'lobby_probe' || t === 'lobby_hosted_by' ||
      t === 'whois' || t === 'whois_ok';
  }

  function GuestSocket(ch) {
    var sock = this;
    var handlers = {};
    var queue = [];
    var acks = {};
    var rid = 1;
    var opened = ch.alive;
    sock.connected = opened;
    ch.onmessage = function (env) {
      if (!env || env.v !== NET_VERSION) return;
      if (env.t === 'res') { logMsg('rx-res:' + env.evt, ch, env); dispatch(env.evt, env.args || []); return; }
      if (env.t === 'ack') {
        var cb = acks[env.rid];
        if (cb) { delete acks[env.rid]; safe(function () { cb(env.r); }); }
        return;
      }
      if (env.t === 'ping') { sendEnv(ch, { t: 'pong' }); return; }
      if (env.t === 'pong') { sock._rtt = Date.now() - (sock._pingAt || Date.now()); return; }
      if (isRouterEnvelope(env.t)) {
        // channel-level envelopes that must reach the router even while a
        // room socket owns this channel (a dropped invite = a lost reunion,
        // a dropped join = a reunion that never happens)
        if (appRouter) appRouter(ch, env);
        return;
      }
      if (env.t === 'closed_by_host') { logMsg('rx-closed', ch, env); safe(function () { if (sock.onclosed) sock.onclosed(env.reason); }); return; }
    };
    ch.onclose = function () {
      sock.connected = false;
      safe(function () { if (sock.onclosed) sock.onclosed('connection'); });
    };
    function dispatch(evt, args) {
      var hs = handlers[evt] || [];
      for (var i = 0; i < hs.length; i++) safe(function (f) { return function () { f.apply(null, args); }; }(hs[i]));
    }
    sock.on = function (evt, fn) { handlers[evt] = handlers[evt] || []; handlers[evt].push(fn); return sock; };
    sock.off = function (evt, fn) {
      handlers[evt] = (handlers[evt] || []).filter(function (f) { return f !== fn; });
      return sock;
    };
    sock.emit = function (evt) {
      var args = Array.prototype.slice.call(arguments, 1);
      var cb = null;
      if (args.length && typeof args[args.length - 1] === 'function') cb = args.pop();
      var env = { t: 'emit', evt: evt, args: args };
      if (cb) { env.rid = ++rid; acks[rid] = cb; }
      if (!opened) { queue.push(env); return sock; }
      sendEnv(ch, env);
      return sock;
    };
    sock.connect = function () { return sock; };
    sock.flush = function () { opened = ch.alive; while (queue.length && opened) sendEnv(ch, queue.shift()); };
    sock.ping = function () { sock._pingAt = Date.now(); sendEnv(ch, { t: 'ping' }); };
    sock.channel = ch;
    return sock;
  }

  // Host-side "socket": the client UI talks to its own in-page RoomServer.
  function HostBus(server, seat) {
    var sock = this;
    var handlers = {};
    var mySeat = seat != null ? seat : 0;
    sock.connected = true;
    sock.on = function (evt, fn) { handlers[evt] = handlers[evt] || []; handlers[evt].push(fn); return sock; };
    sock.off = function (evt, fn) { handlers[evt] = (handlers[evt] || []).filter(function (f) { return f !== fn; }); return sock; };
    sock.emit = function (evt) {
      var args = Array.prototype.slice.call(arguments, 1);
      var cb = null;
      if (args.length && typeof args[args.length - 1] === 'function') cb = args.pop();
      safe(function () { server.handle(mySeat, evt, args, cb); });
      return sock;
    };
    sock.connect = function () { return sock; };
    sock.ping = function () {};
    sock.push = function (evt, args) {
      logMsg('rx-bus:' + evt, null, { t: evt });
      var hs = handlers[evt] || [];
      for (var i = 0; i < hs.length; i++) safe(function (f) { return function () { f.apply(null, args); }; }(hs[i]));
    };
    return sock;
  }

  /* ======================================================================
   * ROOM SERVER — runs inside the HOST's page. Owns the battle: seats,
   * standings, build log, raids, trades, diplomacy, crown, grace timers.
   * ====================================================================== */
  function RoomServer(battleId, state) {
    var srv = this;
    srv.battleId = battleId;
    srv.disposed = false;
    // persisted/seeded state
    srv.state = state || {
      battleId: battleId, code: battleId, state: 'lobby', hostSeat: 0,
      players: [], seed: null, mirrorOf: {}, targetPower: 1000,
      standings: [], relations: {}, openOffers: [], chatTail: [],
      buildLog: {}, crownSeat: null, speed: 1, savedAt: Date.now(), label: '',
      epoch: 1, pendingRaids: [],
      options: { treasury: 'standard', targetPower: 1000, peaceMin: 0 },
      roadLog: {},
    };
    // defensive: states persisted by older versions lack the new fields
    srv.state.roadLog = srv.state.roadLog || {};
    srv.state.options = srv.state.options || { treasury: 'standard', targetPower: srv.state.targetPower || 1000, peaceMin: 0 };
    var seats = {};        // seat -> {channel|'bus', lastRx, bus, boundAt}
    var graceTimers = {};  // seat -> timeout id (legacy, kept for dispose safety)
    var lastPersist = 0;
    var lastStandings = 0;
    var raidAt = {};       // seat -> ts of last raid
    var sessionSeen = {};  // seat -> true once connected in THIS hosting session
    var awaySeats = {};    // seat -> true once lost (reset when they rebind)
    srv.busSeat = 0;       // the seat the in-page host client plays
    var watchdog = null;

    function players() { return srv.state.players; }
    function isConnected(seat) {
      var si = seats[seat];
      return !!si && (!!si.bus || (si.channel && si.channel.alive));
    }

    srv.bindBus = function (bus, seat) {
      srv.busSeat = seat != null ? seat : 0;
      seats[srv.busSeat] = { channel: 'bus', bus: bus, lastRx: Date.now() };
    };
    srv.bindChannel = function (seat, ch) {
      var si = seats[seat] || (seats[seat] = {});
      sessionSeen[seat] = true; // they were HERE this session — losing them matters
      delete awaySeats[seat];   // they came back — the isle wakes
      si.boundAt = Date.now();  // forging grace: watchdogs hold fire while they load
      ch.__tcBound = true;      // a LIVE seat channel: never close it casually
      if (si.channel && si.channel !== 'bus' && si.channel.alive && si.channel !== ch) {
        safe(function () { si.channel.close(); });
      }
      si.channel = ch; si.lastRx = Date.now();
      ch.onmessage = function (env) {
        if (!env || env.v !== NET_VERSION) return;
        si.lastRx = Date.now();
        if (env.t === 'emit') {
          var cb = env.rid != null ? function (r) { sendEnv(ch, { t: 'ack', rid: env.rid, r: r }); } : null;
          srv.handle(seat, env.evt, env.args || [], cb);
        } else if (env.t === 'ping') {
          sendEnv(ch, { t: 'pong' });
        } else if (isRouterEnvelope(env.t)) {
          // channel-level envelopes ride bound channels too (an invite reusing
          // a live seat channel, a reply to one of OUR invites, a rejoin over
          // the still-live wire, a friend request from an old rival).
          // Dropping any of them would wedge the far side in limbo or spark
          // grace/rejoin cycles out of nowhere.
          if (appRouter) appRouter(ch, env);
        }
      };
      ch.onclose = function () { onSeatLost(seat, 'connection'); };
      if (graceTimers[seat]) { clearTimeout(graceTimers[seat]); graceTimers[seat] = null; }
    };
    srv.channelFor = function (seat) {
      var si = seats[seat];
      if (!si) return null;
      return si.channel === 'bus' ? null : si.channel;
    };
    srv.isConnected = isConnected;

    function deliver(seat, evt, args) {
      if (seat === srv.busSeat) { if (seats[srv.busSeat] && seats[srv.busSeat].bus) seats[srv.busSeat].bus.push(evt, args); return; }
      var ch = srv.channelFor(seat);
      if (ch && ch.alive) sendEnv(ch, { t: 'res', evt: evt, args: args });
    }
    function broadcast(evt, args, exceptSeat) {
      players().forEach(function (p) {
        if (p.seat === exceptSeat) return;
        deliver(p.seat, evt, args);
      });
    }

    function persist(force) {
      var now = Date.now();
      if (!force && now - lastPersist < 2000) return;
      lastPersist = now;
      srv.state.savedAt = now;
      safe(function () { lsSet(LS_SERVER + srv.battleId, JSON.stringify(srv.state)); });
    }
    srv.persist = persist;

    function standingOf(seat) {
      var st = srv.state.standings || [];
      for (var i = 0; i < st.length; i++) if (st[i].seat === seat) return st[i];
      return null;
    }
    function recomputeStandings() {
      var out = [];
      players().forEach(function (p) {
        var s = p.sync || {};
        out.push({
          seat: p.seat, name: p.name, handle: p.handle || null, code: p.code || null, power: Math.max(0, (s.power || 0) - ((srv.state.raidLoss || {})[p.seat] || 0)), era: s.era || 0,
          pop: s.population || 0, soldiers: s.soldiers || 0, gold: s.gold || 0,
          happiness: s.happiness || 0, day: s.day || 1,
          online: isConnected(p.seat),
          swap: !!(s.swap), // which isle that monarch truly rules (v5 geography)
        });
      });
      out.sort(function (a, b) { return b.power - a.power; });
      srv.state.standings = out;
      return out;
    }
    function pushStandings() {
      var now = Date.now();
      if (now - lastStandings < 1500) return;
      lastStandings = now;
      broadcast('standings', [{ standings: recomputeStandings(), crownSeat: srv.state.crownSeat }]);
    }

    // ---- seat loss: THE BATTLE LIVES ON -------------------------------
    // The remaining monarch keeps ruling (building, upgrading, growing).
    // The away seat's isle sleeps (last synced standings stand; the mirror
    // never grows), raids against it are refused, and armies already sent
    // stand in place until the ruler returns. No dissolve, no forced quits.
    function graceMs() { return (S.debug.graceSec ? S.debug.graceSec * 1000 : GRACE_MS); }
    function onSeatLost(seat, why) {
      var p = players().find(function (x) { return x.seat === seat; });
      if (!p || srv.state.state !== 'live' || srv.disposed) return;
      if (awaySeats[seat]) return; // already mourned
      awaySeats[seat] = true;
      // kill the transport too: a graceful leaver's ghost channel must not
      // keep answering heartbeats (or the isle would never show asleep)
      safe(function () {
        var ch = srv.channelFor(seat);
        if (ch && ch.alive) ch.close();
      });
      deliver(srv.busSeat, 'rival_away', [{ seat: seat, name: p.name, reason: why }]);
      broadcast('peer_event', [{ kind: 'left', text: p.name + (why === 'left' ? ' leaves the seas — their isle sleeps' : ' is lost to the waves — their isle sleeps'), seat: seat }]);
      persist(true);
    }
    function dissolve(reason) {
      if (srv.state.state === 'ended' || srv.disposed) return;
      persist(true);
      // tell everyone who is still connected (including host bus) to save & go
      players().forEach(function (p) {
        if (isConnected(p.seat)) deliver(p.seat, 'match_saved', [{ reason: reason }]);
      });
      safe(function () { if (srv.onDissolve) srv.onDissolve(reason); });
    }
    srv.onDissolve = null;

    // seat watchdog (host side). Rules of the sea:
    //   - a player who has NEVER connected this session is simply "away"
    //     (they show offline; you may rule, but not attack them) — losing
    //     them is not an event;
    //   - a seat that has never synced, or that just (re)bound its channel,
    //     is FORGING/LOADING its world: its thread is blocked, silence means
    //     nothing — give it a long leash before declaring it gone;
    //   - a seat that was live and went truly silent: close the channel,
    //     mark the isle asleep — the battle still lives on.
    watchdog = setInterval(function () {
      if (srv.state.state !== 'live' || srv.disposed) return;
      var now = Date.now();
      players().forEach(function (p) {
        if (p.seat === srv.busSeat) return;
        var si = seats[p.seat];
        var live = si && si.channel && si.channel.alive;
        var loading = !p.sync || (si && si.boundAt && now - si.boundAt < LOAD_EXEMPT_MS);
        if (live && !loading && now - si.lastRx > HEARTBEAT_DEAD_MS) {
          safe(function () { si.channel.close(); });
          live = false;
        }
        if (!live && sessionSeen[p.seat] && !awaySeats[p.seat]) onSeatLost(p.seat, 'connection');
      });
      pushStandings();
    }, 2000);
    srv.dispose = function () {
      srv.disposed = true;
      if (watchdog) clearInterval(watchdog);
      if (srv._speedTimer) clearTimeout(srv._speedTimer);
      Object.keys(graceTimers).forEach(function (k) { if (graceTimers[k]) clearTimeout(graceTimers[k]); });
    };

    // ---- the protocol -----------------------------------------------
    srv.handle = function (seat, evt, args, cb) {
      var d = args[0] || {};
      var hostOnly = function (fn) { if (seat !== srv.busSeat) { if (cb) cb({ ok: false, error: 'Only the host may do that' }); return; } fn(); };
      switch (evt) {
        case 'room_create': hostOnly(function () {
          var me = players().find(function (x) { return x.seat === srv.busSeat; });
          if (!me) {
            me = { seat: srv.busSeat, name: (d && d.name) || 'Host', handle: (d && d.handle) || null, code: myPid(), ready: false, token: randCode(10, 'abcdefghijklmnopqrstuvwxyz') };
            players().push(me);
          }
          deliver(srv.busSeat, 'your_seat', [{ seat: me.seat, token: me.token, name: me.name }]);
          broadcastRoom();
          persist(true);
          if (cb) cb({ ok: true, code: srv.battleId });
        }); break;
        case 'ready': {
          var p = players().find(function (x) { return x.seat === seat; });
          if (p) { p.ready = !!d.v; broadcastRoom(); }
          if (cb) cb({ ok: true });
          break;
        }
        case 'begin': hostOnly(function () {
          if (srv.state.state !== 'lobby') { if (cb) cb({ ok: false }); return; }
          srv.state.state = 'live';
          srv.state.seed = (d && d.seed) || Math.floor(Math.random() * 2147483647);
          // mirror pairing: each seat's world mirrors the next seat (2p: each mirrors the other)
          var ps = players().map(function (x) { return x.seat; });
          var mo = {};
          ps.forEach(function (s2, i) { mo[s2] = ps[(i + 1) % ps.length]; });
          srv.state.mirrorOf = mo;
          srv.state.startedAt = Date.now();
          persist(true);
          players().forEach(function (p) {
            deliver(p.seat, 'match_start', [{
              seed: srv.state.seed,
              roster: players().map(function (x) { return { seat: x.seat, name: x.name, handle: x.handle || null, code: x.code }; }),
              mirrorOf: mo,
              targetPower: srv.state.targetPower,
              options: srv.state.options || null,
              battleId: srv.battleId,
              epoch: srv.state.epoch || 1,
            }]);
          });
          if (cb) cb({ ok: true });
        }); break;
        case 'sync': {
          var pl = players().find(function (x) { return x.seat === seat; });
          if (!pl) { if (cb) cb({ ok: false }); break; }   // [v5.9.15] a ghost seat's stale sync once claimed the crown
          if (pl) { pl.sync = d; }
          if (srv.state.state === 'live') {
            pushStandings();
            var power = d && d.power || 0;
            /* [v5.9.36] THE CONQUEST LAW. The online duel is won by the
             * sword: a raid that grinds a rival's power to dust (< 20)
             * crowns the attacker at once. The power cap remains only as
             * the peace-time ceiling (both realms flowering untouched),
             * so a game can never stall — but battle is the true path. */
            var effPower = Math.max(0, power - ((srv.state.raidLoss || {})[seat] || 0));
            var conquest = null;
            if (effPower < 20) {
              var victor = players().find(function (x) { return x.seat !== seat; });
              if (victor) conquest = { seat: victor.seat, name: victor.name, power: (standingOf(victor.seat) || {}).power || 0 };
            }
            if ((conquest || (power >= srv.state.targetPower && srv.state.crownSeat == null))) {
              var winner = players().find(function (x) { return x.seat === (conquest ? conquest.seat : seat); });
              srv.state.crownSeat = conquest ? conquest.seat : seat;
              srv.state.state = 'ended';
              srv.state.wonBy = conquest ? 'conquest' : 'prosperity';
              persist(true);
              broadcast('crown', [{
                seat: srv.state.crownSeat, name: winner ? winner.name : 'A monarch',
                power: conquest ? conquest.power : power,
                how: srv.state.wonBy,
                standings: recomputeStandings(),
              }]);
            } else {
              persist();
            }
          }
          if (cb) cb({ ok: true });
          break;
        }
        case 'build': {
          if (srv.state.state !== 'live' || !d || !d.id) break;
          var log = srv.state.buildLog[seat] = srv.state.buildLog[seat] || [];
          var found = log.find(function (b) { return b.id === d.id; });
          if (found) Object.assign(found, d); else log.push(Object.assign({}, d));
          // relay to every seat whose world mirrors `seat`
          players().forEach(function (p) {
            if (p.seat === seat) return;
            if ((srv.state.mirrorOf || {})[seat] === p.seat) {
              deliver(p.seat, 'peer_build', [Object.assign({ seat: seat }, d)]);
            }
          });
          persist();
          if (cb) cb({ ok: true });
          break;
        }
        case 'chat': {
          // [TC v5] THE QUICK CHAT: only catalogue ids travel \u2014 no free
          // text exists anywhere in the online game, by design.
          var from = players().find(function (x) { return x.seat === seat; });
          var phrase = d && QCHAT_BY_ID[String(d.id)];
          if (!phrase || !from) break;
          var msg = { id: phrase.id, name: from.name, handle: from.handle || null, seat: seat };
          srv.state.chatTail.push(msg);
          if (srv.state.chatTail.length > 60) srv.state.chatTail.shift();
          broadcast('chat', [msg]);
          persist();
          break;
        }
        case 'road': {
          if (srv.state.state !== 'live' || !d || !Array.isArray(d.cells)) break;
          var rl = srv.state.roadLog[seat] = srv.state.roadLog[seat] || [];
          var seenR = {};
          rl.forEach(function (c) { seenR[c] = true; });
          d.cells.forEach(function (c) {
            if (typeof c === 'number' && c >= 0 && c < 19600 && !seenR[c]) { seenR[c] = true; rl.push(c); }
          });
          players().forEach(function (p) {
            if (p.seat === seat) return;
            if ((srv.state.mirrorOf || {})[seat] === p.seat) deliver(p.seat, 'peer_road', [{ cells: d.cells }]);
          });
          persist();
          if (cb) cb({ ok: true });
          break;
        }
        case 'road_clear': {
          if (srv.state.state !== 'live' || !d || !Array.isArray(d.cells)) break;
          var rl2 = srv.state.roadLog[seat] = srv.state.roadLog[seat] || [];
          var gone = {};
          d.cells.forEach(function (c) { gone[c] = true; });
          srv.state.roadLog[seat] = rl2.filter(function (c) { return !gone[c]; });
          players().forEach(function (p) {
            if (p.seat === seat) return;
            if ((srv.state.mirrorOf || {})[seat] === p.seat) deliver(p.seat, 'peer_road_clear', [{ cells: d.cells }]);
          });
          persist();
          if (cb) cb({ ok: true });
          break;
        }
        case 'laws': hostOnly(function () {
          // the host writes the laws of the world while the realm is a lobby
          if (srv.state.state !== 'lobby') { if (cb) cb({ ok: false, error: 'The world is already forged' }); return; }
          srv.state.options = normalizeOptions(d && d.options);
          srv.state.targetPower = srv.state.options.targetPower;
          broadcastRoom();
          persist(true);
          if (cb) cb({ ok: true, options: srv.state.options });
        }); break;
        case 'room_leave': {
          var leaver = players().find(function (x) { return x.seat === seat; });
          if (seat === srv.busSeat) {
            // the HOST leaves through the hand-off path, not the away path
            if (cb) cb({ ok: true });
            break;
          }
          if (leaver) {
            if (srv.state.state === 'live') {
              // they step away — their isle sleeps, the battle lives on
              onSeatLost(seat, 'left');
            } else {
              srv.state.players = players().filter(function (x) { return x.seat !== seat; });
              broadcast('peer_event', [{ kind: 'left', text: leaver.name + ' leaves the realm' }]);
              broadcastRoom();
              persist(true);
            }
          }
          if (cb) cb({ ok: true });
          break;
        }
        case 'trade_offer': {
          var offerer = players().find(function (x) { return x.seat === seat; });
          var give = d && d.give, want = d && d.want;
          if (!offerer || !give || !want || !(give.n > 0) || !(want.n > 0) || give.res === want.res) { if (cb) cb({ ok: false, error: 'The bargain makes no sense' }); return; }
          var offerId = randCode(8, 'abcdefghijklmnopqrstuvwxyz');
          var offer = { offerId: offerId, seat: seat, name: offerer.name, give: give, want: want };
          srv.state.openOffers = srv.state.openOffers.filter(function (o) { return o.seat !== seat; });
          srv.state.openOffers.push(offer);
          if (srv.state.openOffers.length > 4) srv.state.openOffers.shift();
          players().forEach(function (p) { if (p.seat !== seat) deliver(p.seat, 'trade_offer', [offer]); });
          persist();
          break;
        }
        case 'trade_accept': {
          var o = srv.state.openOffers.find(function (x) { return x.offerId === d.offerId; });
          if (!o || o.seat === seat) { if (cb) cb({ ok: false }); return; }
          srv.state.openOffers = srv.state.openOffers.filter(function (x) { return x.offerId !== o.offerId; });
          var offerer = players().find(function (x) { return x.seat === o.seat; }) || { name: '?', seat: o.seat };
          var accepter = players().find(function (x) { return x.seat === seat; }) || { name: '?', seat: seat };
          var result = { offerer: offerer, accepter: accepter, give: o.give, want: o.want };
          players().forEach(function (p) { deliver(p.seat, 'trade_result', [result]); });
          persist();
          break;
        }
        case 'diplo': {
          var from2 = players().find(function (x) { return x.seat === seat; });
          var target = players().find(function (x) { return x.seat === d.target; });
          if (!from2 || !target || seat === d.target) { if (cb) cb({ ok: false }); return; }
          var k = Math.min(seat, d.target) + ':' + Math.max(seat, d.target);
          var rel = srv.state.relations[k] || 'neutral';
          var a = d.action;
          if (a === 'ally' && rel === 'neutral') {
            deliver(d.target, 'diplo_request', [{ kind: 'ally', from: seat, fromName: from2.name }]);
            if (cb) cb({ ok: true });
          } else if (a === 'peace' && rel === 'war') {
            deliver(d.target, 'diplo_request', [{ kind: 'peace', from: seat, fromName: from2.name }]);
            if (cb) cb({ ok: true });
          } else if (a === 'war' && (rel === 'neutral' || rel === 'allied')) {
            if (peaceRefused(seat)) { if (cb) cb({ ok: false, error: 'The peace window still holds' }); return; }
            if (!isConnected(d.target)) { if (cb) cb({ ok: false, error: 'Your rival is away — the swords rest' }); return; }
            var wasAllied = rel === 'allied';
            srv.state.relations[k] = 'war';
            broadcast('diplo_event', [{ kind: 'war', a: seat, b: d.target, text: from2.name + ' declares war on ' + target.name }]);
            if (wasAllied) applyBetrayal(seat, d.target, from2, target);
            persist();
            if (cb) cb({ ok: true });
          } else if (a === 'betray' && rel === 'allied') {
            if (peaceRefused(seat)) { if (cb) cb({ ok: false, error: 'The peace window still holds' }); return; }
            if (!isConnected(d.target)) { if (cb) cb({ ok: false, error: 'Your rival is away — the swords rest' }); return; }
            srv.state.relations[k] = 'war';
            broadcast('diplo_event', [{ kind: 'betray', a: seat, b: d.target, text: from2.name + ' betrays ' + target.name + ' — the pact is ash' }]);
            applyBetrayal(seat, d.target, from2, target);
            persist();
            if (cb) cb({ ok: true });
          } else { if (cb) cb({ ok: false, error: 'The realms are not arranged so' }); }
          break;
        }
        case 'diplo_respond': {
          var kind = d.kind, from = parseInt(d.from, 10), accept = !!d.accept;
          var to = players().find(function (x) { return x.seat === seat; });
          var fromP = players().find(function (x) { return x.seat === from; });
          if (kind == null || from == null || !to || !fromP) break;
          var k = Math.min(seat, from) + ':' + Math.max(seat, from);
          if (kind === 'ally') srv.state.relations[k] = accept ? 'allied' : (srv.state.relations[k] || 'neutral');
          if (kind === 'peace') srv.state.relations[k] = accept ? 'neutral' : 'war';
          broadcast('diplo_event', [{
            kind: accept ? (kind === 'ally' ? 'allied' : 'peace') : 'refused',
            a: from, b: seat,
            text: accept
              ? (kind === 'ally' ? to.name + ' and ' + fromP.name + ' swear an alliance' : fromP.name + ' and ' + to.name + ' make peace')
              : (to.name + ' refuses the envoys of ' + fromP.name),
          }]);
          persist();
          break;
        }
        case 'raid': {
          var atk = players().find(function (x) { return x.seat === seat; });
          var def = players().find(function (x) { return x.seat === d.target; });
          if (!atk || !def || seat === d.target) { if (cb) cb({ ok: false }); return; }
          var k2 = Math.min(seat, d.target) + ':' + Math.max(seat, d.target);
          var n = parseInt(d.soldiers, 10) || 0;
          var st = standingOf(seat) || { soldiers: 0 };
          var now = Date.now();
          if (!d.replay && !S.debug.noRaidChecks) {
            if (peaceRefused(seat)) { if (cb) cb({ ok: false, error: 'The peace window still holds' }); return; }
            if ((srv.state.relations[k2] || 'neutral') !== 'war') { if (cb) cb({ ok: false, error: 'A raid needs a declared war' }); return; }
            if (n < 6 || n > (st.soldiers || 0)) { if (cb) cb({ ok: false, error: 'You need 6+ soldiers you truly have' }); return; }
            if (now - (raidAt[seat] || 0) < 180000) { if (cb) cb({ ok: false, error: 'The raiders are still catching breath (3 minutes)' }); return; }
          }
          if (!isConnected(d.target)) {
            // THE STANDING ARMY RULE — the defender is away.
            // An army that was ALREADY sailing when they left (the raid left
            // our hands within moments of their fall) lands on their isle and
            // STANDS IN PLACE — no damage, no plunder — striking the instant
            // the ruler returns. A raid dreamed up later is refused outright.
            var siT = seats[d.target];
            var lastSeen = siT ? (siT.lastRx || 0) : 0;
            if (now - lastSeen < RECENT_RAID_MS) {
              raidAt[seat] = now;
              srv.state.pendingRaids = (srv.state.pendingRaids || [])
                .filter(function (r) { return !(r.attacker === seat && r.target === d.target); });
              var dst0 = standingOf(d.target) || { gold: 0 };
              var steals0 = {};
              ['gold', 'food', 'wood', 'stone'].forEach(function (r) {
                var have = (r === 'gold' ? dst0.gold : (dst0[r] || 0));
                var v = Math.floor(have * 0.08);
                if (v > 0) steals0[r] = v;
              });
              srv.state.pendingRaids.push({
                attacker: seat, target: d.target, soldiers: n,
                hits: Math.max(1, Math.min(6, Math.ceil(n / 6))),
                steals: steals0, attackerName: atk.name, at: now,
              });
              if (srv.state.pendingRaids.length > 6) srv.state.pendingRaids.shift();
              if (st) st.soldiers = Math.max(0, (st.soldiers || 0) - n);
              deliver(seat, 'peer_event', [{ kind: 'raid', text: 'Your raiders land on the sleeping isle of ' + def.name + ' and stand in place — they strike the moment the ruler returns' }]);
              pushStandings();
              persist(true);
              if (cb) cb({ ok: true, queued: true });
              return;
            }
            if (cb) cb({ ok: false, error: 'Your rival is away — the swords rest' });
            deliver(seat, 'peer_event', [{ kind: 'raid', text: 'The swords rest — ' + def.name + ' is away from the seas' }]);
            return;
          }
          raidAt[seat] = now;
          var dst = standingOf(d.target) || { gold: 0 };
          var steals = {};
          ['gold', 'food', 'wood', 'stone'].forEach(function (r) {
            var have = (r === 'gold' ? dst.gold : (dst[r] || 0));
            var v = Math.floor(have * 0.08);
            if (v > 0) steals[r] = v;
          });
          var hits = Math.max(1, Math.min(6, Math.ceil(n / 6)));
          // a replay is a raid that stood in place while the throne passed:
          // the same waiting raiders, waking at last
          var raidText = d.replay
            ? atk.name + "'s waiting raiders spring to life — they fall upon your realm!"
            : atk.name + ' raids your realm!';
          var resultText = d.replay
            ? 'The raiders standing on ' + def.name + "'s isle strike at last — the plunder returns"
            : 'The raid on ' + def.name + ' returns with plunder';
          deliver(d.target, 'raid_incoming', [{ hits: hits, steals: steals, attacker: atk.name, resumed: !!d.replay, text: raidText }]);
          deliver(seat, 'raid_result', [{ loot: steals, text: resultText }]);
          broadcast('peer_event', [{ kind: 'raid', text: d.replay ? 'The waiting raiders on ' + def.name + "'s isle wake" : atk.name + ' raids the coast of ' + def.name }]);
          if (st) st.soldiers = Math.max(0, (st.soldiers || 0) - n);
          var d2 = standingOf(d.target);
          if (d2) { ['gold', 'food', 'wood', 'stone'].forEach(function (r) { if (steals[r]) d2[r] = Math.max(0, (d2[r] || 0) - steals[r]); }); }
          /* [v5.9.36] THE WAR-WEARINESS LEDGER: a raid is not a prank —
           * every hit leaves scars. The defender's STANDING power drops by
           * 12 + 6 per hit, permanently (it heals only as their realm
           * truly regrows). This is what makes the sword a path to the
           * crown: enough raids and the realm falls below the Conquest
           * line, and the raider takes all. */
          srv.state.raidLoss = srv.state.raidLoss || {};
          srv.state.raidLoss[d.target] = (srv.state.raidLoss[d.target] || 0) + 12 + 6 * hits;
          pushStandings();
          persist();
          break;
        }
        case 'speed_request': {
          var sp = parseInt(d.speed, 10);
          if (sp !== 0 && sp !== 1 && sp !== 2 && sp !== 4) break;
          var asker = players().find(function (x) { return x.seat === seat; });
          var asked = null;
          players().forEach(function (p) {
            if (p.seat === seat || asked != null) return;
            if (isConnected(p.seat)) { asked = p.seat; deliver(p.seat, 'speed_ask', [{ speed: sp, byName: asker ? asker.name : 'A rival' }]); }
          });
          srv._pendingSpeed = { speed: sp, seat: seat, asked: asked };
          if (asked == null) {
            // nobody connected to ask — apply straight
            srv.state.speed = sp; // the pace is only remembered once agreed
            broadcast('speed_set', [{ speed: sp }]);
            srv._pendingSpeed = null;
          } else {
            // a hung ask must not block the next one
            if (srv._speedTimer) clearTimeout(srv._speedTimer);
            srv._speedTimer = setTimeout(function () {
              if (srv.disposed) return;
              var pend = srv._pendingSpeed;
              if (pend && pend.asked === asked) {
                srv._pendingSpeed = null;
                deliver(pend.seat, 'speed_declined', [{ byName: 'the rival (no answer)' }]);
              }
            }, 35000);
          }
          persist();
          break;
        }
        case 'speed_answer': {
          var pend = srv._pendingSpeed;
          if (!pend) break;
          if (srv._speedTimer) { clearTimeout(srv._speedTimer); srv._speedTimer = null; }
          if (d.accept) {
            srv.state.speed = pend.speed; // the pace is only remembered once agreed
            broadcast('speed_set', [{ speed: pend.speed }]);
          } else {
            deliver(pend.seat, 'speed_declined', [{ byName: playerNameLocal(seat) }]);
          }
          srv._pendingSpeed = null;
          persist(true);
          break;
        }
        default: if (cb) cb({ ok: false, error: 'unknown' });
      }
      return undefined;
    };
    function playerNameLocal(seat) {
      var p = players().find(function (x) { return x.seat === seat; });
      return p ? p.name : 'A rival';
    }
    function peaceLeftMs() {
      var o = srv.state.options || {};
      var win = (parseInt(o.peaceMin, 10) || 0) * 60000;
      if (!win || !srv.state.startedAt) return 0;
      var left = win - (Date.now() - srv.state.startedAt);
      return left > 0 ? left : 0;
    }
    function peaceRefused(seat) {
      var left = peaceLeftMs();
      if (!left) return false;
      var mins = Math.max(1, Math.ceil(left / 60000));
      deliver(seat, 'peer_event', [{ kind: 'diplo', text: 'The peace window still holds \u2014 the swords rest for ' + mins + ' more minute' + (mins === 1 ? '' : 's') }]);
      return true;
    }
    function applyBetrayal(betrayerSeat, victimSeat, betrayer, victim) {
      var vs = standingOf(victimSeat) || { gold: 0 };
      var loot = Math.floor((vs.gold || 0) * 0.15);
      if (loot > 0) vs.gold = Math.max(0, (vs.gold || 0) - loot);
      deliver(betrayerSeat, 'trade_result', [{
        betrayal: true, offerer: { seat: victimSeat, name: victim.name },
        accepter: { seat: betrayerSeat, name: betrayer.name },
        give: { res: 'gold', n: loot },
      }]);
      if (loot > 0) {
        deliver(victimSeat, 'trade_result', [{
          betrayal: false, offerer: { seat: victimSeat, name: victim.name },
          accepter: { seat: betrayerSeat, name: betrayer.name },
          give: { res: 'gold', n: loot }, want: { res: 'gold', n: loot },
        }]);
      }
      pushStandings();
    }
    function broadcastRoom() {
      broadcast('room', [roomPayload()]);
    }
    function roomPayload() {
      var st = srv.state;
      return {
        code: st.battleId, state: st.state, hostSeat: st.hostSeat,
        players: players().map(function (p) {
          return { seat: p.seat, name: p.name, handle: p.handle || null, code: p.code, ready: !!p.ready, online: isConnected(p.seat) };
        }),
        seed: st.seed, mirrorOf: st.mirrorOf, targetPower: st.targetPower,
        options: st.options || null,
        crownSeat: st.crownSeat, realmCode: myPid(),
      };
    }

    // ---- joining (called by the router for channel-level 'join') ------
    srv.joinViaChannel = function (seatOrNull, d, reply) {
      void seatOrNull;
      var code = String(d.code || '').toUpperCase();
      var token = d.token || null;
      var name = String(d.name || 'Monarch').slice(0, 18);
      var handle = d.handle ? String(d.handle).slice(0, 16) : null;
      var battleId = d.battleId || null;
      if (battleId && battleId !== srv.battleId) {
        reply({ ok: false, error: 'This realm hosts another battle' });
        return;
      }
      // token / code rebind first
      var target = null;
      players().forEach(function (p) {
        if (target) return;
        if (token && p.token === token) target = p;
        else if (code && p.code === code) target = p;
      });
      if (!target) {
        if (srv.state.state === 'live') { reply({ ok: false, error: 'The battle is closed to newcomers' }); return; }
        if (players().length >= 2) { reply({ ok: false, error: 'This duel already holds its two monarchs' }); return; }
        var ns = 0;
        while (players().some(function (p) { return p.seat === ns; })) ns++;
        target = { seat: ns, name: name, handle: handle || null, code: code, ready: false, token: randCode(10, 'abcdefghijklmnopqrstuvwxyz') };
        players().push(target);
        broadcast('peer_event', [{ kind: 'joined', text: name + ' takes a throne in the realm' }]);
      } else {
        target.name = name;
        if (handle) target.handle = handle;
        if (code) target.code = code;
        if (!target.token) target.token = randCode(10, 'abcdefghijklmnopqrstuvwxyz');
      }
      var seat = target.seat;
      // bind the channel the join came in on
      if (d.__channel) srv.bindChannel(seat, d.__channel);
      reply({ ok: true, seat: seat, token: target.token, code: srv.battleId });
      deliver(seat, 'your_seat', [{ seat: seat, token: target.token, name: name }]);
      if (srv.state.state === 'live') {
        deliver(seat, 'resume_start', [resumePayload(seat)]);
        broadcast('peer_event', [{ kind: 'joined', text: name + ' returns to the battle' }]);
        broadcastRoom();
        // armies that stood in place while the defender was away now strike
        var queued = (srv.state.pendingRaids || []).filter(function (r) { return r.target === seat; });
        if (queued.length) {
          srv.state.pendingRaids = (srv.state.pendingRaids || []).filter(function (r) { return r.target !== seat; });
          queued.forEach(function (r) {
            deliver(seat, 'raid_incoming', [{ hits: r.hits, steals: r.steals, attacker: r.attackerName, resumed: true, text: r.attackerName + "'s waiting raiders spring to life — they fall upon your realm!" }]);
            deliver(r.attacker, 'raid_result', [{ loot: r.steals, text: 'The raiders standing on ' + name + "'s isle strike at last — the plunder returns" }]);
            broadcast('peer_event', [{ kind: 'raid', text: 'The waiting raiders on ' + name + "'s isle wake" }]);
            // [v5.9.36] the ledger keeps its tally here too
            srv.state.raidLoss = srv.state.raidLoss || {};
            srv.state.raidLoss[seat] = (srv.state.raidLoss[seat] || 0) + 12 + 6 * (r.hits || 1);
          });
          persist(true);
        }
      } else if (srv.state.state === 'ended' && srv.state.crownSeat != null) {
        // the crown was claimed while they were away — show them the truth
        var winner = players().find(function (x) { return x.seat === srv.state.crownSeat; });
        var wst = standingOf(srv.state.crownSeat) || { power: 0 };
        deliver(seat, 'crown', [{ seat: srv.state.crownSeat, name: winner ? winner.name : 'A monarch', power: wst.power || 0, standings: recomputeStandings() }]);
        broadcastRoom();
      } else {
        broadcastRoom();
      }
      persist(true);
    };
    function resumePayload(seat) {
      var st = srv.state;
      var mirrorSeat = null;
      Object.keys(st.mirrorOf || {}).forEach(function (k) { if (st.mirrorOf[k] === seat) mirrorSeat = parseInt(k, 10); });
      return {
        battleId: st.battleId, seed: st.seed,
        roster: players().map(function (x) { return { seat: x.seat, name: x.name, code: x.code }; }),
        mirrorOf: st.mirrorOf, targetPower: st.targetPower, speed: st.speed || 1,
        epoch: st.epoch || 1,
        options: st.options || null,
        standings: recomputeStandings(), relations: st.relations || {},
        chatTail: (st.chatTail || []).slice(-30),
        offers: st.openOffers || [],
        backlog: {
          mirror: mirrorSeat != null ? (st.buildLog[mirrorSeat] || []) : [],
          own: st.buildLog[seat] || [],
          roads: mirrorSeat != null ? ((st.roadLog || {})[mirrorSeat] || []) : [],
          ownRoads: (st.roadLog || {})[seat] || [],
        },
      };
    }
    srv.roomPayload = roomPayload;
    srv.resumePayloadFor = resumePayload;
    // graceful host leave: hand the whole authoritative state to a successor
    srv.handoffTo = function (seat, stateCopy, fromName) {
      deliver(seat, 'host_handoff', [{ state: stateCopy, successor: seat, fromName: fromName || 'A monarch' }]);
    };
    // [TC v5.1] the departing host's farewell — the survivor's chronicle must
    // note WHO left, not only that the throne moved (their isle sleeps: no
    // raids, no war, armies stand in place — say so, same as a guest leaving)
    srv.noteDeparture = function (seat, name, why) {
      broadcast('peer_event', [{
        kind: 'left', seat: seat,
        text: (name || 'A monarch') + (why === 'left' ? ' leaves the seas — their isle sleeps' : ' is lost to the waves — their isle sleeps'),
      }]);
    };
    srv.kickAll = function (reason) {
      players().forEach(function (p) {
        if (p.seat === srv.busSeat) return;
        var ch = srv.channelFor(p.seat);
        if (ch && ch.alive) { sendEnv(ch, { t: 'closed_by_host', reason: reason }); safe(function () { ch.close(); }); }
      });
    };
    srv.debugInfo = function () {
      return {
        battleId: srv.battleId, state: srv.state.state, seed: srv.state.seed,
        players: players().map(function (p) { return p.seat + ':' + p.name + ':' + (p.sync ? 'sync' : 'nosync'); }),
        seats: Object.keys(seats),
        seatAges: Object.keys(seats).map(function (k) {
          return k + ':' + Math.round((Date.now() - (seats[k].lastRx || 0)) / 1000) + 's';
        }),
        seen: Object.keys(sessionSeen),
        pendingSpeed: srv._pendingSpeed || null,
      };
    };
    persist(true);
    return srv;
  }

  /* ---- PART 2: router + client flows continues below ---- */

  /* ======================================================================
   * APP ROUTER — messages that live outside the room socket:
   * join / invite / knock / not_hosting / busy
   * ====================================================================== */
  var appRouter = null; // set below (needs the client flows)
  var dialWatchers = {};
  S.msgLog = [];        // last protocol messages (diagnostics)
  function logMsg(dir, ch, env) {
    safe(function () {
      S.msgLog.push(((Date.now() / 1000) % 1000).toFixed(1) + ' ' + dir + ' ' + (env && env.t) + ' from/' + (ch ? ch.code : '?'));
      if (S.msgLog.length > 40) S.msgLog.shift();
    });
  }

  appRouter = function (ch, env) {
    if (!env || env.v !== NET_VERSION) return;
    logMsg('rx', ch, env);
    switch (env.t) {
      case 'join': {
        // a dialed-in player wants into our battle
        if (!S.server || !S.hosting) {
          sendEnv(ch, { t: 'ack', rid: env.rid, r: { ok: false, error: 'No realm hosts that battle right now' } });
          sendEnv(ch, { t: 'not_hosting' });
          if (!ch.__tcBound) safe(function () { setTimeout(function () { if (ch.alive) ch.close(); }, 400); });
          return;
        }
        if (S.phase === 'live' || S.phase === 'room' || S.phase === 'resuming') {
          S.server.joinViaChannel(null, Object.assign({}, env.d, { __channel: ch }), function (r) {
            sendEnv(ch, { t: 'ack', rid: env.rid, r: r });
          });
        } else {
          sendEnv(ch, { t: 'ack', rid: env.rid, r: { ok: false, error: 'The realm is not ready — try again in a moment' } });
          sendEnv(ch, { t: 'not_hosting' });
          if (!ch.__tcBound) safe(function () { setTimeout(function () { if (ch.alive) ch.close(); }, 400); });
        }
        return;
      }
      case 'invite': {
        handleIncomingInvite(ch, env.d || {});
        return;
      }
      case 'invite_reply': {
        // the invited player answered — settle the matching invite
        Object.keys(invitePendings).forEach(function (code) {
          if (invitePendings[code] && invitePendings[code].channel === ch) {
            invitePendings[code].settle(env.d || {});
          }
        });
        return;
      }
      case 'knock': {
        var d = env.d || {};
        if (S.hosting && S.server && (!d.battleId || d.battleId === S.server.battleId) &&
            (S.phase === 'room' || S.phase === 'live' || S.phase === 'resuming')) {
          sendEnv(ch, {
            t: 'knock_ok',
            d: { battleId: S.server.battleId, hostName: S.name || 'A monarch', seed: S.server.state.seed, epoch: S.server.state.epoch || 1 },
          });
        } else {
          sendEnv(ch, { t: 'not_hosting' });
          if (!ch.__tcBound) safe(function () { setTimeout(function () { ch.close(); }, 400); });
        }
        return;
      }
      case 'knock_ok': {
        if (probeCtx && probeCtx.code === ch.code) {
          // a resume probe just found the live host — answer it directly
          var pc = probeCtx; probeCtx = null;
          var ans = { code: ch.code, d: env.d || {} };
          // [TC v5.1] close LATER and only if nobody took ownership: the
          // resume that starts right now may dial the cached channel and
          // bind it as its live seat wire — a blind +300ms close would snap
          // the reunion seconds after it began.
          safe(function () {
            setTimeout(function () { if (!ch.__tcOwned && !ch.__tcBound && ch.alive) ch.close(); }, 300);
          });
          pc.cb(ans);
          return;
        }
        handleKnockOk(ch, env.d || {});
        return;
      }
      case 'not_hosting': case 'busy': {
        if (env.t === 'not_hosting' && probeCtx && probeCtx.code === ch.code) {
          var pc2 = probeCtx; probeCtx = null; pc2.cb(null);
        }
        // the throne is VACANT and we are the abandoned rival — take it now
        if (env.t === 'not_hosting' && S.hostCode && ch.code === S.hostCode &&
            S.phase === 'live' && !S.hosting && S.awaySince && !S.leaving && !S.ended) {
          promoteFailover();
        }
        if (dialWatchers[ch.code]) dialWatchers[ch.code](env.t, env.d || {});
        if (!ch.__tcBound) safe(function () { setTimeout(function () { ch.close(); }, 600); });
        return;
      }
      case 'friend_req': {
        handleFriendReq(ch, env.d || {});
        return;
      }
      case 'friend_msg': {
        handleFriendMsg(ch, env.d || {});
        return;
      }
      case 'friend_bye': {
        // a friend closed their panel or went away: release the DM wire
        var dmch = friendDmChannels[ch.code];
        if (dmch === ch) { delete friendDmChannels[ch.code]; renderFriendsPanel(); }
        if (!ch.__tcBound) safe(function () { setTimeout(function () { if (ch.alive) ch.close(); }, 800); });
        return;
      }
      case 'friend_removed': {
        // they removed US: the friendship ends on both screens, no question
        // asked (matches removeFriend's silent local behaviour)
        var gone = String((env.d && env.d.code) || ch.code || '').toUpperCase();
        if (gone && gone !== myPid() && findFriend(gone)) {
          removeFriend(gone);
          toast((env.d && env.d.name) || gone + ' has ended the friendship');
        }
        return;
      }
      case 'friend_banned': {
        // they banned US: same quiet end, plus our own ban list learns them
        var bancode = String((env.d && env.d.code) || ch.code || '').toUpperCase();
        if (bancode && bancode !== myPid()) {
          if (findFriend(bancode)) removeFriend(bancode);
          addBan(bancode, (env.d && env.d.name) || null);
          toast('A door closes \u2014 ' + ((env.d && env.d.name) || bancode) + ' has barred you');
        }
        return;
      }
      case 'friend_reply': {
        handleFriendReply(ch, env.d || {});
        return;
      }
      case 'presence': {
        // a friend is asking whether we are here
        sendEnv(ch, { t: 'presence_ok', d: { name: S.name || 'Monarch' } });
        if (!ch.__tcBound) safe(function () { setTimeout(function () { ch.close(); }, 2500); });
        return;
      }
      case 'presence_ok': {
        if (dialWatchers[ch.code]) dialWatchers[ch.code]('online', env.d || {});
        if (!ch.__tcBound) safe(function () { setTimeout(function () { ch.close(); }, 1200); });
        return;
      }
      case 'lobby_join': case 'lobby_ping': case 'lobby_leave': case 'lobby_probe': {
        if (lobbyCtx && lobbyCtx.role === 'host') handleLobbyEnvelope(ch, env);
        else if (!ch.__tcBound) safe(function () { setTimeout(function () { ch.close(); }, 500); });
        return;
      }
      case 'lobby_hosted_by': {
        // [TC v5.1] the signed answer to a lobby probe - one waiter, nonce
        // matched, because loopback re-keys reply channels by sender pid.
        var pw = probeWaiter;
        if (pw && env.d && env.d.n === pw.n) {
          probeWaiter = null; clearTimeout(pw.to);
          safe(function () { pw.cb(env.d || {}, ch); });
        } else if (!ch.__tcBound) safe(function () { setTimeout(function () { ch.close(); }, 600); });
        return;
      }
      case 'lobby_ok': case 'lobby_match': case 'lobby_pong': case 'lobby_busy': {
        handleLobbyClientEnvelope(ch, env);
        return;
      }
      case 'whois': {
        // [TC v5.1] someone knocked on our handle beacon: answer with the
        // monarch behind the name. Any page may answer (pid peers answer
        // too), so handle dialing works even before beacons existed.
        var idw = identity();
        sendEnv(ch, { t: 'whois_ok', d: { code: myPid(), name: S.name || 'Monarch', handle: (idw && idw.handle) || S.handle || null, n: (env.d && env.d.n) || 0 } });
        if (!ch.__tcBound) safe(function () { setTimeout(function () { if (ch.alive && !ch.__tcBound) ch.close(); }, 2500); });
        return;
      }
      case 'whois_ok': {
        // single-flight, nonce-matched (loopback re-keys reply channels by
        // sender pid — the nonce is the only address that survives)
        safe(function () { (window.__tcWhoisLog = window.__tcWhoisLog || []).push({ gotN: env.d && env.d.n, waiter: whoisWaiter ? whoisWaiter.n : null, code: env.d && env.d.code, ch: ch.code }); });
        var ww = whoisWaiter;
        if (ww && env.d && env.d.n === ww.n) {
          whoisWaiter = null; clearTimeout(ww.to);
          safe(function () { if (ch.alive && !ch.__tcBound) ch.close(); });
          safe(function () { ww.cb(env.d || {}); });
        } else if (!ch.__tcBound) safe(function () { setTimeout(function () { ch.close(); }, 600); });
        return;
      }
      case 'ping': sendEnv(ch, { t: 'pong' }); return;
      case 'pong': return;
    }
  };

  /* ======================================================================
   * CLIENT — joining, hosting, the match itself
   * ====================================================================== */
  var joinSeq = 1;

  function bindSocketHandlers(sock) {
    sock.onclosed = function (reason) {
      // hosts never wait for themselves; a deliberate leaver already handled it
      if (S.phase === 'live' && !S.leaving && !S.hosting) beginGrace(reason || 'connection');
    };
    sock.on('your_seat', function (d) {
      S.seat = d.seat; S.token = d.token; S.name = d.name;
      lsSet(nameKey(), d.name);
    });
    sock.on('room', function (r) {
      S.room = r;
      S.battleId = r.code;
      reportRoom('room-update');
      if (r.state === 'lobby') {
        S.phase = 'room';
        // follow the room: the dialog swaps from home/joining to the room view
        if (['home', 'worlds', 'play', 'realm', 'friends', 'quick', 'joining'].indexOf(S.panel) >= 0 || !S.panel) S.panel = 'room';
      }
      else if (r.state === 'live') {
        // a rejoining rival raised the battle again — we are live once more
        if (S.phase !== 'live') S.phase = 'live';
      }
      else if (r.state === 'ended') S.phase = 'ended';
      render();
    });
    sock.on('match_start', function (d) {
      // heartbeat BEFORE the world forge blocks this thread — the host must
      // see we are alive while we are busy building the realm
      try { sock.ping(); } catch (e) {}
      if (S.seeking || lobbyCtx) stopQuickMatch(false);
      S.phase = 'live';
      reportRoom('match-start');
      S.leaving = false; // a fresh match unblocks every loop
      S.panel = null; // the realm dialog gives way to the world
      S.forging = true; // our thread is about to be busy — watchdogs hold fire
      S.epoch = d.epoch || 1;
      var dm = document.getElementById('tc-ol-dialog'); if (dm) dm.remove();
      var mk = document.getElementById('tc-ol-mask'); if (mk) mk.remove();
      S.battleId = d.battleId || S.battleId;
      S.mirrorOf = d.mirrorOf || {};
      S.options = d.options || null;
      S.targetPower = (d.options && d.options.targetPower) || d.targetPower || 1000;
      S.crownSeat = null;
      S.sentBuildings = {};
      S.lastBuildLog = [];
      S.lastRoadsSent = null;
      S.mirrorSeen = {};
      S.relations = {};
      S.chat = [];
      S.chronicle.battles++; saveChronicle();
      recordBattle(d);
      beginLocalMatch(d.seed, d.roster || [], d.options);
    });
    sock.on('resume_start', function (d) {
      try { sock.ping(); } catch (e) {}
      S.phase = 'live';
      S.leaving = false; // the battle lives again — unblock every loop
      S.panel = null;
      S.forging = true; // loading/replaying — watchdogs hold their fire
      S.epoch = d.epoch || S.epoch || 1;
      var dm = document.getElementById('tc-ol-dialog'); if (dm) dm.remove();
      var mk = document.getElementById('tc-ol-mask'); if (mk) mk.remove();
      S.battleId = d.battleId || S.battleId;
      S.mirrorOf = d.mirrorOf || {};
      S.options = d.options || S.options;
      S.targetPower = (d.options && d.options.targetPower) || d.targetPower || 1000;
      S.standings = d.standings || S.standings;
      S.relations = d.relations || {};
      S.crownSeat = null;
      S.sentBuildings = {};
      S.lastBuildLog = [];
      S.lastRoadsSent = null;
      S.mirrorSeen = {};
      S.speedCurrent = d.speed || 1;
      if (d.chatTail) {
        S.chat = d.chatTail.map(function (m) {
          if (m && m.id && QCHAT_BY_ID[m.id]) return { id: m.id, name: m.name, seat: m.seat, mine: m.seat === S.seat, t: Date.now(), seen: true };
          return { html: '<b>' + esc(m.name) + ':</b> ' + esc(m.text || ''), cls: '', t: Date.now(), seen: true };
        });
      }
      S.openOffers = d.offers || null;
      if (S._chatQueue && S._chatQueue.length) {
        /* [v5.9.32] the words that waited for the link still wait for
         * the portal's leave as well — the queue drains only when chat
         * lives; otherwise it sleeps untouched (nothing is sent while
         * the portal forbids conversation). */
        if (chatLive()) {
          var q = S._chatQueue.slice(); S._chatQueue = null;
          setTimeout(function () {
            q.forEach(function (t) {
              if (chatLive() && S.socket && S.socket.connected && !S.leaving) {
                try { S.socket.emit('chat', { id: t }); } catch (e) {}
              }
            });
          }, 3000);
        }
      }
      resumeWorld(d);
      hideGrace();
      hideAway();
      // raids our page sent before the throne passed (carried through a
      // demotion) re-fire on the new authority — the armies march again
      if (S._carryRaids && S._carryRaids.length) {
        var toSend = S._carryRaids.slice();
        S._carryRaids = null;
        setTimeout(function () {
          toSend.forEach(function (r) {
            if (S.socket && S.socket.connected && !S.leaving) {
              try { S.socket.emit('raid', { target: r.target, soldiers: r.soldiers || 6, replay: true }); } catch (e) {}
            }
          });
        }, 5000);
      }
    });
    sock.on('standings', function (d) {
      S.standings = d.standings || [];
      syncOppSwap(S.gp || (window.__engine && window.__engine.getGameplay()));
      S.crownSeat = d.crownSeat !== undefined ? d.crownSeat : S.crownSeat;
      var allIn = S.standings.length && S.standings.every(function (p) { return p.seat === S.seat || p.online !== false; });
      if (allIn && S.awaySince && !S.leaving) hideGrace();
      if (allIn) hideAway();
      render();
    });
    sock.on('chat', function (m) { pushQChat(m); });
    sock.on('peer_road', function (d) { applyPeerRoad(d && d.cells); });
    sock.on('peer_road_clear', function (d) { applyPeerRoadClear(d && d.cells); });
    sock.on('peer_event', function (e) {
      if (e.kind === 'joined' || e.kind === 'left') pushChat(esc(e.text), 'sys');
      else if (e.kind === 'raid' || e.kind === 'war') pushChat(esc(e.text), 'warn');
      else pushChat(esc(e.text), 'sys');
      toast(e.text);
      if (e.kind === 'joined') { hideGrace(); hideAway(); }
    });
    sock.on('rival_away', function (d) {
      // the other monarch is gone — their isle sleeps, WE KEEP RULING
      showAwayBanner('YOUR RIVAL IS AWAY',
        '<b>' + esc(d.name) + '</b> ' + (d.reason === 'left' ? 'leaves the seas.' : 'is lost to the waves.') +
        ' Their isle sleeps, <b style="color:#9fe6a0">protected from raids and armies</b>. You keep ruling — build, upgrade, grow. The pace is yours alone; they can return any time.');
      pushChat(esc(d.name) + ' is away — their isle sleeps, protected from every sword', 'sys');
    });
    sock.on('host_handoff', function (d) {
      // the host hands us the throne — take it seamlessly, no grace, no pause
      if (!d || !d.state || !d.state.battleId) return;
      var oldCode = S.hostCode || (sock.channel && sock.channel.code) || null;
      takeThrone(d.state, oldCode, 'handoff');
    });
    sock.on('match_saved', function (d) {
      finalize(d.reason || 'The link was lost');
    });
    sock.on('diplo_event', function (e) {
      var rk = Math.min(e.a, e.b) + ':' + Math.max(e.a, e.b);
      if (e.kind === 'allied') S.relations[rk] = 'allied';
      else if (e.kind === 'war' || e.kind === 'betray') S.relations[rk] = 'war';
      else if (e.kind === 'peace') S.relations[rk] = 'neutral';
      pushChat(esc(e.text), e.kind === 'betray' ? 'warn' : 'sys');
      toast(e.text);
      render();
    });
    sock.on('diplo_request', function (d) { showDiploRequest(d); });
    sock.on('trade_offer', function (o) { showTradeOffer(o); });
    sock.on('trade_result', function (r) { applyTradeResult(r); });
    sock.on('raid_incoming', function (r) { applyRaidIncoming(r); });
    sock.on('raid_result', function (r) { applyRaidResult(r); });
    sock.on('peer_build', function (b) { applyPeerBuild(b); });
    sock.on('crown', function (d) { showCrown(d); });
    // speed consent
    sock.on('speed_ask', function (d) {
      var label = d.speed === 0 ? 'PAUSE the realm' : 'set the pace to ' + d.speed + '\u00d7';
      askBox({
        title: 'The rival asks',
        html: '<b>' + esc(d.byName) + '</b> asks to <b>' + label + '</b>.',
        yes: 'YES', no: 'NO', timeout: SPEED_ASK_TIMEOUT_MS,
        onYes: function () { sock.emit('speed_answer', { accept: true }); },
        onNo: function () { sock.emit('speed_answer', { accept: false }); },
      });
    });
    sock.on('speed_set', function (d) {
      applySharedSpeed(d.speed);
      toast(d.speed === 0 ? 'The realm holds its breath — both courts agree' : 'The pace is ' + d.speed + '\u00d7 — both courts agree');
    });
    sock.on('speed_declined', function (d) {
      S.speedPending = null;
      toast((d && d.byName ? d.byName : 'The rival') + ' declines the new pace');
      render();
    });
  }

  // ---- match control -------------------------------------------------
  function waitBridge(cb, tries) {
    tries = tries || 0;
    if (tries > 130) return;
    if (window.__tcMatch && window.__tcMatch.begin) { cb(); return; }
    setTimeout(function () { waitBridge(cb, tries + 1); }, 200);
  }
  function beginLocalMatch(seed, roster, options) {
    waitBridge(function () {
      if (!window.__tcMatch || !window.__tcMatch.begin) {
        setStatus('The game bridge is not ready yet — reload the page and rejoin');
        return;
      }
      pushChat('The realm is forged — one sea, two isles, seed ' + seed, 'sys');
      // [TC v5] ONE SHARED GEOGRAPHY: the odd seat rules the eastern isle, so
      // each monarch truly owns a different island in BOTH worlds and the
      // rival's works mirror at the very coordinates they were built at.
      window.__tcMatch.begin({
        seed: seed,
        mode: 'kingdom',
        layout: 'duo',
        rivalPace: 'standard',
        treasury: (options && options.treasury) || 'standard',
        areaSwap: (S.seat % 2) === 1,
        rulerName: S.name || 'Monarch',
        rulerTitle: 'Monarch',
      });
      enterLiveWorld(seed, roster, null);
    });
  }
  function resumeWorld(d) {
    waitBridge(function () {
      var w = window.__engine && window.__engine.getWorld ? window.__engine.getWorld() : null;
      if (!(w && w.seed === d.seed) && !S.loadingSave) {
        // no matching world: forge from the shared seed, then replay the
        // full backlog (own village + mirror village)
        window.__tcMatch.begin({
          seed: d.seed, mode: 'kingdom', layout: 'duo',
          rivalPace: 'standard', treasury: (d.options && d.options.treasury) || 'standard',
          areaSwap: (S.seat % 2) === 1,
          rulerName: S.name || 'Monarch', rulerTitle: 'Monarch',
        });
        enterLiveWorld(d.seed, d.roster || [], { full: true, backlog: d.backlog });
      } else if (S._forgedEmpty && !S.loadingSave) {
        // the shared world was forged fresh (no engine save of ours existed):
        // the seed matches, but our OWN works must replay from the backlog
        enterLiveWorld(d.seed, d.roster || [], { full: true, backlog: d.backlog });
      } else {
        // our own engine save is restoring (or already matches) — only the
        // mirror backlog needs replaying
        enterLiveWorld(d.seed, d.roster || [], { full: false, backlog: d.backlog });
      }
      S._forgedEmpty = false;
    });
  }
  // Wait for the engine's CURRENT gameplay to belong to the given seed —
  // loadWorld/loadSave swap the GameplayController during the reforge.
  function waitForSeed(seed, tries, cb) {
    if (tries > 600) return;
    var eng = window.__engine;
    var gp = currentGp();
    var w = eng && typeof eng.getWorld === 'function' ? eng.getWorld() : null;
    if (gp && w && w.seed === seed && gp.sim.world === w) { cb(eng, gp); return; }
    setTimeout(function () { waitForSeed(seed, tries + 1, cb); }, 150);
  }
  function enterLiveWorld(seed, roster, opts) {
    waitForSeed(seed, 0, function (eng, gp) {
      S.engine = eng; S.gp = gp;
      S.loadingSave = false;
      S.liveSeed = seed;
      S.forging = false; // the world stands — watchdogs may speak again
      try { gp.onlineSetRivalFrozen(true); } catch (e) {}
      var mname = mirroredSeat() !== null ? playerName(mirroredSeat()) : 'your rival';
      toast('TWIN CROWNS ONLINE — ' + mname + ' rules the isle across the water');
      pushChat('<b>' + esc(mname) + '</b> rules their own isle across the water — every work they raise appears there, live', 'sys');
      wrapSpeedControl(gp);
      try { eng.focusKingdom(0); } catch (e) {}
      if (opts && opts.backlog) applyBacklog(opts.backlog, !!opts.full);
      if (S.speedCurrent != null) applySharedSpeed(S.speedCurrent, true);
      startMatchLoops();
      saveBattleRecordNow();
      render();
    });
  }

  function applyBacklog(backlog, full) {
    var mirror = (backlog && backlog.mirror) || [];
    var own = full ? ((backlog && backlog.own) || []) : [];
    var roads = (backlog && backlog.roads) || [];
    var ownRoads = full ? ((backlog && backlog.ownRoads) || []) : [];
    mirror.forEach(function (b) { applyPeerBuild(b, true); });
    own.forEach(function (b) { applyOwnBuild(b); });
    applyPeerRoad(roads);
    applyOwnRoadCells(ownRoads);
    pushChat('The chronicle catches up \u2014 ' + mirror.length + ' rival works, ' + own.length + ' of yours' +
      (roads.length ? ', ' + roads.length + ' rival roads' : ''), 'sys');
  }
  function applyOwnBuild(b) {
    if (!b || b.state === 'demolished') return;
    waitEngine(function (eng, gp) {
      safe(function () {
        if (gp.onlineOwnPlace) gp.onlineOwnPlace(b.type, b.x, b.z, b.rot || 0);
        else gp.sim.placeBuildingAt(b.type, 0, b.x, b.z, b.rot || 0);
      });
      S.sentBuildings[b.id] = true;
    });
  }
  function applyPeerRoad(cells) {
    if (!cells || !cells.length) return;
    waitEngine(function (eng, gp) {
      syncOppSwap(gp);
      safe(function () { if (gp.onlineMirrorRoad) gp.onlineMirrorRoad(cells); });
    });
  }
  function applyPeerRoadClear(cells) {
    if (!cells || !cells.length) return;
    waitEngine(function (eng, gp) {
      syncOppSwap(gp);
      safe(function () { if (gp.onlineMirrorRoadClear) gp.onlineMirrorRoadClear(cells); });
    });
  }
  function applyOwnRoadCells(cells) {
    if (!cells || !cells.length) return;
    waitEngine(function (eng, gp) {
      safe(function () { if (gp.onlineOwnRoad) gp.onlineOwnRoad(cells); });
    });
  }
  function relayRoads() {
    var gp = S.gp;
    if (!gp || !gp.onlineRoadLog) return;
    if (!S.socket || !S.socket.connected) return;
    var cells;
    try { cells = gp.onlineRoadLog(); } catch (e) { return; }
    if (!Array.isArray(cells)) return;
    var prev = S.lastRoadsSent || [];
    var prevSet = {};
    prev.forEach(function (c) { prevSet[c] = true; });
    var curSet = {};
    cells.forEach(function (c) { curSet[c] = true; });
    var added = cells.filter(function (c) { return !prevSet[c]; });
    var removed = prev.filter(function (c) { return !curSet[c]; });
    S.lastRoadsSent = cells;
    for (var i = 0; i < added.length; i += 250) {
      try { S.socket.emit('road', { cells: added.slice(i, i + 250) }); } catch (e) {}
    }
    for (var j = 0; j < removed.length; j += 250) {
      try { S.socket.emit('road_clear', { cells: removed.slice(j, j + 250) }); } catch (e) {}
    }
  }

  function startMatchLoops() {
    stopMatchLoops();
    S.timers.sync = setInterval(function () {
      var gp = currentGp();
      if (gp) S.gp = gp;
      if (!S.gp || !S.gp.onlineSnapshot || S.ended || S.leaving) return;
      if (!S.socket || !S.socket.connected) return;
      var snap = null;
      try { snap = S.gp.onlineSnapshot(); } catch (e) { return; }
      S.lastSnap = snap;
      syncOppSwap(S.gp);
      try { S.socket.emit('sync', snap); } catch (e) {}
    }, SYNC_MS);
    S.timers.builds = setInterval(function () {
      var gp = currentGp();
      if (gp) S.gp = gp;
      if (!S.gp || !S.gp.onlineBuildingLog || S.ended || S.leaving) return;
      if (!S.socket || !S.socket.connected) return;
      var log;
      try { log = S.gp.onlineBuildingLog(); } catch (e) { return; }
      var byId = {};
      log.forEach(function (b) { byId[b.id] = b; });
      /* [v5.9.15] THE LIVING LEDGER, part one — demolitions are spoken
       * BEFORE the standing works, and they are never forgotten: every
       * demolition joins a capped ledger, and on a periodic full pass
       * the whole ledger replays. A 'build {demolished}' that once died
       * on a dead channel left a zombie on the rival's mirror forever
       * — replayed by every future resume, because the server's own
       * ledger never heard it either. Order matters: destroy first,
       * (re)place after, so a same-spot rebuild always survives. */
      S.buildPass = (S.buildPass || 0) + 1;
      var fullPass = S.buildPass % 30 === 0;
      S.lastBuildLog.forEach(function (old) {
        if (!byId[old.id] && S.sentBuildings[old.id]) {
          S.demoLedger.push({ id: old.id, type: old.type, x: old.x, z: old.z, rot: old.rot });
          if (S.demoLedger.length > 500) S.demoLedger.shift();
        }
      });
      if (fullPass) {
        S.sentBuildings = {};
        S.demoLedger.forEach(function (d) {
          S.socket.emit('build', { id: d.id, type: d.type, x: d.x, z: d.z, rot: d.rot, state: 'demolished' });
        });
      } else {
        S.lastBuildLog.forEach(function (old) {
          if (!byId[old.id] && S.sentBuildings[old.id]) {
            S.socket.emit('build', { id: old.id, type: old.type, x: old.x, z: old.z, rot: old.rot, state: 'demolished' });
            S.sentBuildings[old.id] = undefined;
          }
        });
      }
      log.forEach(function (b) {
        if (S.sentBuildings[b.id]) return;
        if (b.type === 'castle') { S.sentBuildings[b.id] = true; return; }
        S.sentBuildings[b.id] = true;
        S.socket.emit('build', b);
      });
      S.lastBuildLog = log;
      relayRoads();
    }, BUILD_POLL_MS);
    S.timers.sel = setInterval(watchSelection, SEL_POLL_MS);
    S.timers.autosave = setInterval(function () {
      if (S.phase === 'live' && !S.leaving) { saveEngineWorld(); saveBattleRecordNow(); }
    }, AUTOSAVE_MS);
    S.timers.ping = setInterval(function () {
      // a closed socket must not keep pinging: in the loopback carrier the
      // wire is immortal, and a pinging ghost would keep the host's
      // heartbeat alive forever after a real loss
      if (S.socket && S.socket.ping && S.socket.connected !== false) S.socket.ping();
      // pace keeper: the AGREED pace is the truth — a restored world that
      // boots at its own default, or any engine-side drift, is drawn back
      // to what both courts agreed on (while the rival is present)
      if (S.speedCurrent != null && !S.applyingSpeed && S.speedPending == null
          && !rivalAway() && !S.leaving && S.phase === 'live') {
        var gpk = window.__engine && window.__engine.getGameplay();
        if (gpk && gpk.speed !== S.speedCurrent) applySharedSpeed(S.speedCurrent, true);
      }
      // guest-side watchdog: a link is dead only when OUR OWN pings go
      // unanswered for five full cycles — a silent channel while we were
      // forging (or while the rival's page stalls under load) means nothing.
      if (S.socket && S.socket.channel && !S.forging) {
        var ch = S.socket.channel;
        if (ch.alive && !S.leaving) {
          if (Date.now() - ch.lastRx > 4200) ch._misses = (ch._misses || 0) + 1;
          else ch._misses = 0;
          if (ch._misses >= 5) safe(function () { ch.close(); });
        }
      }
    }, PING_MS);
  }
  function stopMatchLoops() {
    ['sync', 'builds', 'sel', 'autosave', 'ping', 'promote'].forEach(function (k) {
      if (S.timers[k]) clearInterval(S.timers[k]);
      S.timers[k] = null;
    });
    if (S.timers.redial) { clearInterval(S.timers.redial); S.timers.redial = null; }
  }

  function mirrorTranslate(gp, x, z) {
    // [TC v5] the engine owns the math now (shared geography + legacy v4
    // worlds still translate by the isle offset) \u2014 one truth, no drift.
    try {
      if (gp && gp.onlineMirrorTranslate) return gp.onlineMirrorTranslate(x, z);
    } catch (e) {}
    var areas = gp.sim.world && gp.sim.world.startingAreas;
    var c0 = areas && areas[0] && areas[0].center, c1 = areas && areas[1] && areas[1].center;
    if (c0 && c1) return { x: x + (c1.x - c0.x), z: z + (c1.z - c0.z) };
    return { x: x, z: z };
  }
  function oppSwapNow() {
    // which isle does the RIVAL truly rule in their own world? Their
    // snapshot says so; before the first snapshot the seat rule speaks.
    var m = mirroredSeat();
    if (m === null) return false;
    var st = null;
    (S.standings || []).forEach(function (p) { if (p.seat === m) st = p; });
    if (st && st.swap !== undefined) return !!st.swap;
    return (m % 2) === 1;
  }
  function syncOppSwap(gp) {
    if (gp && gp.onlineOppSwap) { try { gp.onlineOppSwap(oppSwapNow()); } catch (e) {} }
  }
  /* [v5.9.15] THE MIRRORED GRID — the mirror dedupe once walked EVERY
   * standing work of the rival's kingdom per incoming build (a rejoin's
   * full-village replay at ten thousand works was a hundred million
   * rect tests and a many-second freeze on both ends). The rival's
   * works sit in coarse 16-unit cells keyed on the building version;
   * a question asks only the nine cells around it. Same verdicts: a
   * work within 2.5 tiles of the question is always in the nine. */
  function mirrorIndex(gp) {
    var ver = gp.sim.buildingVersion;
    var idx = S.__mirrorIdx;
    if (idx && idx.gp === gp && idx.ver === ver) return idx;
    idx = S.__mirrorIdx = { gp: gp, ver: ver, cells: {} };
    try {
      gp.sim.buildings.forEach(function (bb) {
        if (bb.kingdomId !== 1) return;
        var kx = Math.floor(bb.x / 16), kz = Math.floor(bb.z / 16);
        var key = kx + ',' + kz;
        (idx.cells[key] = idx.cells[key] || []).push(bb);
      });
    } catch (e) {}
    return idx;
  }
  function mirrorNearCandidates(gp, x, z, ring) {
    var idx = mirrorIndex(gp);
    var out = [];
    var cx = Math.floor(x / 16), cz = Math.floor(z / 16);
    for (var gx = cx - ring; gx <= cx + ring; gx++)
      for (var gz = cz - ring; gz <= cz + ring; gz++) {
        var cell = idx.cells[gx + ',' + gz];
        if (cell) out = out.concat(cell);
      }
    return out;
  }
  function mirrorHasNear(gp, type, x, z) {
    var found = false;
    try {
      mirrorNearCandidates(gp, x, z, 1).forEach(function (bb) {
        if (found || bb.type !== type) return;
        var d = (bb.x - x) * (bb.x - x) + (bb.z - z) * (bb.z - z);
        if (d < 6.25) found = true; // within 2.5 tiles
      });
    } catch (e) {}
    return found;
  }
  function applyPeerBuild(b, fromBacklog) {
    if (!b || !b.id) return;
    S.mirrorSeen = S.mirrorSeen || {};
    if (S.mirrorSeen[b.id] && b.state !== 'demolished' && fromBacklog) return;
    S.mirrorSeen[b.id] = true;
    waitEngine(function (eng, gp) {
      if (b.state === 'demolished') {
        try {
          var t = mirrorTranslate(gp, b.x, b.z);
          var best = null, bd = 26 * 26;
          mirrorNearCandidates(gp, t.x, t.z, 2).forEach(function (bb) {
            if (bb.type !== b.type) return;
            var d = (bb.x - t.x) * (bb.x - t.x) + (bb.z - t.z) * (bb.z - t.z);
            if (d < bd) { bd = d; best = bb; }
          });
          if (best) gp.sim.warDestroy(best.id);
        } catch (e) {}
        return;
      }
      var t2 = mirrorTranslate(gp, b.x, b.z);
      if (mirrorHasNear(gp, b.type, t2.x, t2.z)) return;
      syncOppSwap(gp);
      try { gp.onlineMirrorPlace(b.type, b.x, b.z, b.rot); } catch (e) {}
    });
  }

  // ---- battle records (both sides keep the full story) ------------------
  function recordBattle(d) {
    var roster = d.roster || [];
    var rec = findRecord(d.battleId) || {};
    rec.battleId = d.battleId;
    rec.mySeat = S.seat;
    rec.myName = S.name;
    rec.hostSeat = (S.room && S.room.hostSeat) || 0;
    rec.hostCode = S.hostCode || (S.room && S.room.realmCode) || myPid();
    rec.opponents = roster.filter(function (r) { return r.seat !== S.seat; })
      .map(function (r) { return { seat: r.seat, name: r.name, code: r.code || null }; });
    rec.seed = d.seed;
    rec.mirrorOf = d.mirrorOf || {};
    rec.targetPower = (d.options && d.options.targetPower) || d.targetPower || 1000;
    rec.options = d.options || null;
    rec.relations = {};
    rec.standings = [];
    rec.chatTail = [];
    rec.token = S.token;
    rec.day = 1; rec.power = 0; rec.speed = 1;
    rec.epoch = S.epoch || 1;
    rec.savedAt = Date.now();
    rec.full = roster.length <= 2;
    upsertRecord(rec);
  }
  function saveBattleRecordNow() {
    if (!S.battleId) return;
    var rec = findRecord(S.battleId);
    if (!rec) return;
    rec.mySeat = S.seat != null ? S.seat : rec.mySeat;
    rec.myName = S.name || rec.myName;
    rec.hostCode = S.hostCode || rec.hostCode || myPid();
    rec.seed = (S.liveSeed != null ? S.liveSeed : rec.seed);
    rec.mirrorOf = S.mirrorOf || rec.mirrorOf;
    rec.options = S.options || rec.options || null;
    rec.relations = S.relations || {};
    rec.standings = S.standings || [];
    rec.speed = S.speedCurrent != null ? S.speedCurrent : (rec.speed || 1);
    rec.epoch = S.epoch || (S.server && S.server.state && S.server.state.epoch) || rec.epoch || 1;
    var snap = S.lastSnap || {};
    rec.day = snap.day || rec.day || 1;
    rec.power = snap.power || rec.power || 0;
    rec.savedAt = Date.now();
    rec.token = S.token || rec.token;
    rec.full = (S.standings || []).length <= 2;
    upsertRecord(rec);
  }

  // ---- hosting / joining ------------------------------------------------
  function hostCreateRealm(options) {
    if (S.hosting) { openDialog('room'); return; }
    if (S.phase === 'live') { setStatus('Leave this battle first'); return; }
    var battleId = randCode(4);
    while (findRecord(battleId)) battleId = randCode(4);
    var server = new RoomServer(battleId, null);
    if (options) {
      server.state.options = normalizeOptions(options);
      server.state.targetPower = server.state.options.targetPower;
    }
    startHosting(server, null);
  }
  function normalizeOptions(o) {
    o = o || {};
    var treasury = TREASURIES[o.treasury] ? o.treasury : 'standard';
    var tp = parseInt(o.targetPower, 10);
    if (CROWN_RACES.indexOf(tp) < 0) tp = 1000;
    var pm = parseInt(o.peaceMin, 10);
    if (PEACE_WINDOWS.indexOf(pm) < 0) pm = 0;
    return { treasury: treasury, targetPower: tp, peaceMin: pm };
  }
  function optionsSummary(o) {
    o = normalizeOptions(o);
    return (TREASURIES[o.treasury] || TREASURIES.standard) + ' \u00b7 won by the sword' +
      (o.peaceMin ? ' \u00b7 ' + o.peaceMin + ' min of peace first' : ' \u00b7 war from the first bell');
  }
  function startHosting(server, worldBlob) {
    S.server = server;
    S.hosting = true;
    S.hostCode = myPid();
    var bus = new HostBus(server, 0);
    server.bindBus(bus, 0);
    S.socket = bus;
    bindSocketHandlers(bus);
    server.onDissolve = function () { /* host bus already got match_saved */ };
    S.phase = 'room';
    reportRoom('host-created');
    bus.emit('room_create', { name: S.name || 'Monarch', handle: S.handle || null }, function (r) { void r; });
    if (worldBlob) {
      S.loadingSave = true;
      safe(function () { window.__engine.loadSave(worldBlob); });
    }
    render();
  }
  function channelJoin(ch, d, cb) {
    var rid = 'j' + (joinSeq++);
    var prev = ch.onmessage;
    var settled = false;
    var tempHandler = function (env) {
      if (env && env.t === 'ack' && env.rid === rid) {
        settled = true;
        ch.onmessage = prev || null; // restore the socket/router handler
        if (cb) cb(env.r || { ok: false });
      } else if (prev) {
        prev(env); // meanwhile, keep routing other traffic
      }
    };
    ch.onmessage = tempHandler;
    sendEnv(ch, { t: 'join', rid: rid, d: d });
    // a join whose ack is lost must not wedge the channel's routing forever
    setTimeout(function () {
      if (settled) return;
      settled = true;
      if (ch.onmessage === tempHandler) ch.onmessage = prev || null;
      if (cb) cb({ ok: false, error: 'join-timeout' });
    }, 15000);
  }
  // role-transition ring log (diagnostics for the throne dances)
  function tlog(msg) {
    safe(function () {
      window.__tcNetLog = window.__tcNetLog || [];
      window.__tcNetLog.push(Date.now() % 100000 + ' ' + msg);
      if (window.__tcNetLog.length > 60) window.__tcNetLog.shift();
    });
  }

  function guestJoin(ch, battleId, token) {
    // create the socket FIRST so channelJoin's ack can restore its handler
    var sock = new GuestSocket(ch);
    // [TC v5.1] this socket now owns the wire — probe cleanups must not
    // close it out from under the reunion
    ch.__tcOwned = true;
    // defuse the previous socket: a late onclose from a replaced channel
    // must never re-trigger grace after we just rejoined
    if (S.socket && S.socket !== sock) { try { S.socket.onclosed = null; } catch (e) {} }
    S.socket = sock;
    bindSocketHandlers(sock);
    channelJoin(ch, {
      battleId: battleId || null,
      name: S.name || 'Monarch',
      handle: S.handle || null,
      code: myPid(),
      token: token || null,
    }, function (r) {
      if (!r || !r.ok) {
        S.phase = 'home';
        setStatus((r && r.error) || 'The realm refused');
        render();
        return;
      }
      sock.flush();
      setStatus(null);
    });
    return sock;
  }
  function joinRealm(code, battleId) {
    code = String(code || '').trim().toUpperCase();
    if (code.length < 4) { setStatus('Realm codes are 6 letters'); return; }
    if (code === myPid()) { setStatus('That is your own realm code'); return; }
    S.phase = 'joining';
    setStatus('Sailing to the realm of ' + code + '...');
    // [QA cloud run] a distant link (TURN relay) can take 15s+ to open a
    // data channel — one 12s dial gave up on a live realm. Joining gets a
    // wider window; loopback keeps the snappy default.
    dialCode(code, function (ch, why) {
      if (!ch) {
        S.phase = 'home';
        setStatus(why === 'timeout' || why === 'unreachable' || why === 'cloud-unreachable'
          ? 'No realm answers to that code — is your friend online with the game open?'
          : 'Could not reach that realm (' + (why || 'unknown') + ')');
        render();
        return;
      }
      S.hostCode = code;
      var rec = battleId ? findRecord(battleId) : null;
      guestJoin(ch, battleId || (rec && rec.battleId) || null, rec && rec.token);
    }, (window.__tcNetForce === 'loopback') ? undefined : 25000);
  }

  // ---- resume & invite ---------------------------------------------------
  function loadServerState(battleId) {
    return safe(function () {
      var raw = lsGet(LS_SERVER + battleId, null);
      if (!raw) return null;
      var st = JSON.parse(raw);
      return st && st.battleId === battleId ? st : null;
    });
  }
  function recordToServerState(rec) {
    // a guest may become the host of a saved 2-player battle: their record
    // holds the battle's identity; the engine save restores the villages
    var roster = [{ seat: rec.mySeat, name: rec.myName, code: myPid() }]
      .concat((rec.opponents || []).map(function (o) { return { seat: o.seat, name: o.name, code: o.code || null }; }));
    return {
      battleId: rec.battleId, code: rec.battleId, state: 'live',
      hostSeat: rec.mySeat,
      players: roster.map(function (p) { return { seat: p.seat, name: p.name, code: p.code, ready: true, token: null, sync: null }; }),
      seed: rec.seed, mirrorOf: rec.mirrorOf || {}, targetPower: rec.targetPower || 1000,
      standings: rec.standings || [], relations: rec.relations || {},
      openOffers: [], chatTail: [], buildLog: {}, crownSeat: null,
      speed: rec.speed || 1, savedAt: Date.now(), label: 'resumed by ' + rec.myName,
      epoch: rec.epoch || 1, pendingRaids: [],
      options: rec.options || { treasury: 'standard', targetPower: rec.targetPower || 1000, peaceMin: 0 },
      roadLog: {},
    };
  }
  // resume probe: is the battle already alive on a rival's page? Knock every
  // opponent BEFORE raising our own server — if one hosts it, we join them.
  // Each code gets THREE attempts: a busy page under load can miss a single
  // knock, and a missed probe would raise a tied-epoch throne and set off a
  // pointless dance between two live realms.
  var probeCtx = null;
  var resumeSeq = 0;
  function probeForHost(rec, cb) {
    var codes = (rec.opponents || []).map(function (o) { return o.code; })
      .filter(function (c) { return c && c !== myPid(); });
    if (!codes.length) { cb(null); return; }
    var i = 0;
    function settle(answer) {
      probeCtx = null;
      cb(answer);
    }
    function nextCode() {
      if (i >= codes.length) { settle(null); return; }
      var code = codes[i++];
      var attempt = 0;
      function tryOne() {
        probeCtx = { code: code, cb: function (answer) {
          probeCtx = null;
          if (answer) { cb(answer); return; }
          attempt++;
          if (attempt < 3) { setTimeout(tryOne, 900); return; } // busy? breathe, retry
          nextCode();
        } };
        dialCode(code, function (ch) {
          if (!ch) {
            var pc = probeCtx;
            if (pc && pc.code === code) { probeCtx = null; pc.cb(null); }
            return;
          }
          sendEnv(ch, { t: 'knock', d: { battleId: rec.battleId, code: myPid(), name: S.name || 'Monarch' } });
          setTimeout(function () {
            var pc = probeCtx;
            if (pc && pc.code === code) { probeCtx = null; pc.cb(null); }
          }, 8000);
        }, 8000);
      }
      tryOne();
    }
    nextCode();
  }
  function resumeBattle(rec) {
    if (S.hosting) { setStatus('You are already hosting a battle'); return; }
    if (S.phase === 'live') { setStatus('Leave this battle first'); return; }
    var myResume = ++resumeSeq;
    S.phase = 'resuming';
    setStatus('Calling the old courts...');
    render();
    probeForHost(rec, function (answer) {
      if (myResume !== resumeSeq || S.leaving) return; // stale answer
      tlog('probe answer=' + JSON.stringify(answer && { code: answer.code, epoch: answer.d && answer.d.epoch }));
      if (answer && (answer.d.epoch || 1) >= (rec.epoch || 1)) {
        // the battle lives on their side — rejoin as their guest, no race
        S.hostCode = answer.code;
        setStatus(null);
        prepareWorldFor({ battleId: rec.battleId, seed: answer.d.seed || rec.seed });
        dialCode(answer.code, function (ch2) {
          if (myResume !== resumeSeq) return;
          if (!ch2) { S.phase = 'home'; setStatus('Could not reach the live realm — press RESUME again'); render(); return; }
          guestJoin(ch2, rec.battleId, rec.token);
        });
        return;
      }
      if (answer) { safe(function () {}); } // stale throne: our invite will demote them
      startResumeHosting(rec);
    });
  }
  function startResumeHosting(rec) {
    var stored = loadServerState(rec.battleId);
    // a stored realm state older than our own record is a leftover from a
    // throne we already lost — hosting it would raise a stale epoch and
    // dance against the live realm. Trust the newer lineage.
    if (stored && (stored.epoch || 1) < (rec.epoch || 1)) stored = null;
    var serverState = stored || recordToServerState(rec);
    tlog('startResumeHosting epoch=' + (serverState.epoch || 1) + ' stored=' + (stored ? 'yes' : 'no'));
    // a resumed battle gets a fresh rejoin window for the rivals
    serverState.startedAt = Date.now();
    var server = new RoomServer(rec.battleId, serverState);
    S.server = server;
    var mySeat = rec.mySeat != null ? rec.mySeat : 0;
    var blob = loadEngineBlob(rec.battleId);
    if (blob && server.state.seed && blob.setup.seed !== server.state.seed) blob = null;
    S.hosting = true;
    S.hostCode = myPid();
    S.seat = mySeat;
    S.token = rec.token || null;
    S.name = rec.myName || S.name;
    S.battleId = rec.battleId;
    S.mirrorOf = server.state.mirrorOf || {};
    S.targetPower = server.state.targetPower || 1000;
    S.standings = server.state.standings || [];
    S.relations = server.state.relations || {};
    S.speedCurrent = server.state.speed || 1;
    S.epoch = server.state.epoch || 1;
    var bus = new HostBus(server, mySeat);
    server.bindBus(bus, mySeat);
    S.socket = bus;
    bindSocketHandlers(bus);
    server.onDissolve = function () {};
    S.phase = 'resuming';
    // own world: restore the engine save if we have one, else re-forge
    if (blob) {
      S.loadingSave = true;
      safe(function () { window.__engine.loadSave(blob); });
    } else if (server.state.seed) {
      waitBridge(function () {
        window.__tcMatch.begin({
          seed: server.state.seed, mode: 'kingdom', layout: 'duo',
          rivalPace: 'standard', treasury: (server.state.options && server.state.options.treasury) || 'standard',
          areaSwap: (S.seat % 2) === 1,
          rulerName: S.name || 'Monarch', rulerTitle: 'Monarch',
        });
      });
    }
    if (server.state.seed) {
      enterLiveWorld(server.state.seed, server.state.players, { full: false, backlog: null });
      pushChat('The banners rise — the battle of ' + rec.battleId + ' resumes', 'sys');
    }
    // rebuild own build log from the live engine once the world stands
    setTimeout(function () {
      safe(function () {
        var gp = window.__engine && window.__engine.getGameplay();
        if (gp && gp.onlineBuildingLog && S.server) {
          S.server.state.buildLog[mySeat] = gp.onlineBuildingLog().map(function (b) {
            return { id: b.id, type: b.type, x: b.x, z: b.z, rot: b.rot, state: b.state };
          });
          if (gp.onlineRoadLog) S.server.state.roadLog[mySeat] = gp.onlineRoadLog();
          S.server.persist(true);
        }
      });
    }, 8000);
    // call the rivals
    S.resumeStatus = {};
    (rec.opponents || []).forEach(function (o) {
      if (!o.code || o.code === myPid()) return;
      S.resumeStatus[o.code] = 'calling';
      invitePlayer(o.code, rec);
    });
    render();
  }
  var invitePendings = {};
  function invitePlayer(code, rec) {
    if (invitePendings[code]) return; // one call at a time per realm
    S.resumeStatus = S.resumeStatus || {};
    dialCode(code, function (ch, why) {
      if (!ch) {
        S.resumeStatus[code] = 'offline';
        render();
        return;
      }
      var settled = false;
      invitePendings[code] = {
        channel: ch,
        settle: function (dr) {
          if (settled) return;
          settled = true;
          delete invitePendings[code];
          var accept = !!(dr && dr.accept);
          if (!accept && dr && dr.hosting) {
            // they hold this battle's live throne — rejoin them instead
            S.resumeStatus[code] = 'join';
            render();
            var myE = (S.server && S.server.state && S.server.state.epoch) || S.epoch || 1;
            if ((dr.epoch || 1) >= myE && S.hosting && (dr.battleId === S.battleId || S.phase === 'resuming')) {
              convertToGuestOf(dr);
            }
            return;
          }
          S.resumeStatus[code] = accept ? 'ok' : 'no';
          render();
        },
      };
      sendEnv(ch, {
        t: 'invite',
        d: {
          battleId: rec.battleId, hostName: S.name || 'A monarch', hostCode: myPid(),
          seed: rec.seed, day: rec.day || 1, power: rec.power || 0,
          hostSeat: rec.mySeat != null ? rec.mySeat : 0,
          epoch: (S.server && S.server.state && S.server.state.epoch) || S.epoch || (rec.epoch || 1),
        },
      });
      setTimeout(function () {
        if (invitePendings[code] && invitePendings[code].channel === ch) {
          invitePendings[code].settle(false);
          S.resumeStatus[code] = 'offline';
          if (!ch.__tcBound) safe(function () { ch.close(); });
          render();
        }
      }, INVITE_TIMEOUT_MS);
    }, DIAL_TIMEOUT_MS);
  }
  function handleIncomingInvite(ch, d) {
    if (S.leaving) {
      // a monarch already on their way out politely declines — their box
      // is up, their save is made, and an invite must not un-leave them
      sendEnv(ch, { t: 'invite_reply', d: { accept: false } });
      return;
    }
    var liveOnIt = (S.phase === 'live' || S.phase === 'resuming') && S.battleId === d.battleId;
    if (liveOnIt || S.hosting) {
      // both of us believe we hold this battle. The NEWER EPOCH wins; on a
      // tie the ORIGINAL host wins; on a stale tie the lower seat wins.
      var rec = d.battleId ? findRecord(d.battleId) : null;
      var myEpoch = (S.server && S.server.state && S.server.state.epoch) || S.epoch || 1;
      var theirEpoch = d.epoch || 1;
      if (liveOnIt) {
        var iAmOriginalHost = !!(rec && rec.hostSeat === rec.mySeat);
        var inviterIsOriginalHost = !!(rec && rec.hostSeat != null && d.hostSeat === rec.hostSeat);
        var theyWin = theirEpoch > myEpoch
          || (theirEpoch === myEpoch && inviterIsOriginalHost && !iAmOriginalHost)
          || (theirEpoch === myEpoch && !inviterIsOriginalHost && !iAmOriginalHost
              && d.hostSeat != null && (S.seat == null || S.seat > d.hostSeat));
        tlog('invite-in theirEpoch=' + theirEpoch + ' myEpoch=' + myEpoch + ' theyWin=' + theyWin + ' liveOnIt=true');
        if (theyWin) {
          // their lineage outranks ours — demote and rejoin seamlessly
          sendEnv(ch, { t: 'invite_reply', d: { accept: true } });
          autoDemoteAndJoin(ch, d);
          return;
        }
        // we hold the throne (or already sit in their realm) — they join us
        sendEnv(ch, {
          t: 'invite_reply',
          d: {
            accept: false, hosting: true, epoch: myEpoch,
            hostCode: S.hosting ? myPid() : (S.hostCode || myPid()),
            battleId: d.battleId, hostName: S.name || 'A monarch',
          },
        });
        return;
      }
      sendEnv(ch, { t: 'busy' });
      return;
    }
    var accept = function () {
      sendEnv(ch, { t: 'invite_reply', d: { accept: true } });
      S.hostCode = d.hostCode || ch.code;
      if (d.fresh) S.options = normalizeOptions(d.options);
      else prepareWorldFor(d);
      var rec2 = findRecord(d.battleId);
      guestJoin(ch, d.battleId, rec2 && rec2.token);
    };
    var decline = function () {
      sendEnv(ch, { t: 'invite_reply', d: { accept: false } });
      if (!ch.__tcBound) safe(function () { setTimeout(function () { ch.close(); }, 400); });
    };
    if (S.debug.autoAcceptInvites) { accept(); return; }
    askBox({
      title: 'The banners are called',
      html: d.fresh
        ? '<b>' + esc(d.hostName) + '</b>' + (d.hostHandle ? ' <span style="color:#84c4ff">@' + esc(d.hostHandle) + '</span>' : '') + ' invites you to a <b style="color:#84c4ff">new world</b> \u2014 two isles, one sea.' +
          (d.options ? '<br><span class="dim">The laws: ' + esc(optionsSummary(d.options)) + '</span>' : '') +
          '<br><span class="dim">One realm code apart, browser to browser.</span>'
        : '<b>' + esc(d.hostName) + '</b>' + (d.hostHandle ? ' <span style="color:#84c4ff">@' + esc(d.hostHandle) + '</span>' : '') + ' calls you back to the battle of <b style="color:#84c4ff;letter-spacing:.2em">' + esc(d.battleId) + '</b>' +
          (d.day ? ' — day ' + d.day : '') + '.<br><span class="dim">The saved battle continues exactly where the seas took you.</span>',
      yes: 'TO BATTLE', no: 'NOT NOW', timeout: INVITE_TIMEOUT_MS,
      onYes: accept, onNo: decline,
    });
  }
  function prepareWorldFor(d) {
    // already standing in this battle's world (a demotion/rejoin while live)?
    // then there is nothing to reload — the village under our feet is real
    var w = window.__engine && window.__engine.getWorld ? window.__engine.getWorld() : null;
    if (w && d.seed && w.seed === d.seed && S.phase === 'live') return;
    var rec = findRecord(d.battleId);
    var blob = rec ? loadEngineBlob(d.battleId) : null;
    S._forgedEmpty = false;
    if (blob && d.seed && blob.setup.seed === d.seed) {
      S.loadingSave = true;
      safe(function () { window.__engine.loadSave(blob); });
    } else if (d.seed) {
      // no engine save of our own: the world is forged FRESH, and our own
      // works must later be replayed from the chronicle's backlog
      S._forgedEmpty = true;
      S.demoLedger = []; S.buildPass = 0;                  // [v5.9.15] no demolition of the old world speaks here
      waitBridge(function () {
        window.__tcMatch.begin({
          seed: d.seed, mode: 'kingdom', layout: 'duo',
          rivalPace: 'standard', treasury: (d.options && d.options.treasury) || 'standard',
          areaSwap: (S.seat % 2) === 1,
          rulerName: S.name || 'Monarch', rulerTitle: 'Monarch',
        });
      });
    }
  }
  function handleKnockOk(ch, d) {
    // we knocked, they host this battle — the EPOCH decides who keeps it
    var mySrvEpoch = (S.server && S.server.state && S.server.state.epoch) || 0;
    if ((S.phase === 'live' || S.phase === 'resuming') && S.hosting && d.battleId === S.battleId && (d.epoch || 1) > mySrvEpoch) {
      // the live realm outranks our stale throne — demote and rejoin them
      autoDemoteAndJoin(ch, { battleId: d.battleId, hostCode: ch.code, seed: d.seed, hostName: d.hostName });
      return;
    }
    if (S.hosting) { if (!ch.__tcBound) safe(function () { ch.close(); }); return; } // we keep it — our invite reaches them
    if (S.phase !== 'idle' && S.phase !== 'home' && S.phase !== 'ended') { if (!ch.__tcBound) safe(function () { ch.close(); }); return; }
    var rec = findRecord(d.battleId);
    if ((d.epoch || 1) < ((rec && rec.epoch) || 1)) {
      // their throne is stale — we hold the newer lineage; RESUME will host it
      if (!ch.__tcBound) safe(function () { ch.close(); });
      return;
    }
    var accept = function () {
      if (S.hosting) stepDown();
      S.hostCode = ch.code;
      prepareWorldFor({ battleId: d.battleId, seed: d.seed });
      var rec2 = findRecord(d.battleId);
      guestJoin(ch, d.battleId, rec2 && rec2.token);
    };
    if (S.debug.autoAcceptInvites) { accept(); return; }
    askBox({
      title: 'The banners are called',
      html: '<b>' + esc(d.hostName) + '</b>' + (d.hostHandle ? ' <span style="color:#84c4ff">@' + esc(d.hostHandle) + '</span>' : '') + ' has raised the battle of <b style="color:#84c4ff;letter-spacing:.2em">' + esc(d.battleId) + '</b> again.<br><span class="dim">Rejoin the saved battle and continue where you stood.</span>',
      yes: 'TO BATTLE', no: 'NOT NOW', timeout: 30000,
      onYes: accept, onNo: function () { if (!ch.__tcBound) safe(function () { ch.close(); }); },
    });
  }
  function dropHosting() {
    if (S.server) {
      safe(function () { if (S.server.kickAll) S.server.kickAll('host stepped down'); });
      safe(function () { if (S.server.dispose) S.server.dispose(); });
    }
    S.server = null;
    S.hosting = false;
    S.socket = null;
  }

  // ---- speed consent -----------------------------------------------------
  function wrapSpeedControl(gp) {
    if (!gp || gp.__tcSpeedHooked) return;
    gp.__tcSpeedHooked = true;
    var origSet = gp.setSpeed.bind(gp);
    var origToggle = gp.togglePause.bind(gp);
    var origCycle = gp.cycleSpeed.bind(gp);
    gp.setSpeed = function (v) {
      v = parseInt(v, 10) || 0;
      if (!gateSpeed(v)) {
        origSet(v);
        // while the rival is away the pace is OURS ALONE — no consent needed,
        // and the rejoiner adopts it (resume_start carries the host's pace)
        if (soloPace() && v !== S.speedCurrent) recordSoloPace(v);
        return;
      }
      requestSharedSpeed(v);
    };
    gp.togglePause = function () {
      var target = gp.speed === 0 ? 1 : 0;
      if (!gateSpeed(target)) {
        if (soloPace()) { gp.setSpeed(target); return; }
        origToggle(); return;
      }
      requestSharedSpeed(target);
    };
    gp.cycleSpeed = function () {
      var cur = gp.speed;
      var next = cur === 1 ? 2 : cur === 2 ? 4 : 1;
      if (!gateSpeed(next)) {
        if (soloPace()) { gp.setSpeed(next); return cur; }
        return origCycle();
      }
      requestSharedSpeed(next);
      return cur;
    };
  }
  function soloPace() {
    // rival away + we are live + not waiting ourselves → the pace is ours
    return S.phase === 'live' && !S.leaving && !S.applyingSpeed && !S.awaySince
      && !S.ended && rivalAway();
  }
  function recordSoloPace(v) {
    S.speedCurrent = v;
    if (S.hosting && S.server) { S.server.state.speed = v; S.server.persist(true); }
    toast(v === 0 ? 'The realm pauses — the pace is yours while the rival sleeps' : 'The pace is yours alone while the rival sleeps: ' + v + '\u00d7');
    render();
  }
  function gateSpeed(v) {
    if (S.phase !== 'live' || S.leaving || S.applyingSpeed) return false;
    if (!S.socket || !S.socket.connected) return false;
    if (rivalAway()) return false;      // rival gone: pace is yours alone
    if (v === (S.speedCurrent != null ? S.speedCurrent : 1)) return false;
    return true;
  }
  function requestSharedSpeed(v) {
    if (S.speedPending != null) { toast('The rival is still weighing the last request'); return; }
    S.speedPending = v;
    S.socket.emit('speed_request', { speed: v });
    toast('Asking the rival for ' + (v === 0 ? 'a pause' : v + '\u00d7') + '...');
    /* [v5.9.15] the asker's request once waited FOREVER if the rival
     * never answered (gone, frozen, or the message lost) — every later
     * pace change was refused with "still weighing". It gives up and
     * says so. */
    setTimeout(function () {
      if (S.speedPending === v) {
        S.speedPending = null;
        toast('The rival never answered — ask again when they are back');
        render();
      }
    }, 15000);
  }
  function applySharedSpeed(v, silent) {
    S.speedCurrent = v;
    S.speedPending = null;
    S.applyingSpeed = true;
    safe(function () {
      var gp = window.__engine && window.__engine.getGameplay();
      if (gp) gp.setSpeed(v); // our wrapper's gate is open while applyingSpeed
    });
    S.applyingSpeed = false;
    if (!silent) render();
  }

  // ---- rival-away / grace / THE PASSING OF THE THRONE -------------------
  function rivalAway() {
    if (S.awaySince) return true;
    var others = (S.standings || []).filter(function (p) { return p.seat !== S.seat; });
    if (others.length && others.every(function (p) { return p.online === false; })) return true;
    return false;
  }
  function attacksBlocked() { return rivalAway(); }

  // ---- away banner (the remaining monarch keeps ruling) -------------------
  function hideAway() {
    var e = document.getElementById('tc-ol-away');
    if (e) e.remove();
  }
  function showAwayBanner(title, bodyHtml) {
    hideAway();
    var e = el('div', 'tcpanel awayov');
    e.id = 'tc-ol-away';
    e.innerHTML = '<div class="tchead"><b>' + esc(title) + '</b><button class="btn ghost sm" id="tc-away-x">\u00d7</button></div>' +
      '<div class="tcbody" style="text-align:center"><div class="dim">' + bodyHtml + '</div></div>';
    root().appendChild(e);
    var x = e.querySelector('#tc-away-x');
    if (x) x.onclick = function () { e.remove(); };
  }

  // ---- grace: OUR side lost the link — pause, wait, then take the throne --
  function beginGrace(reason) {
    if (S.awaySince || S.phase !== 'live' || S.hosting) return;
    S.awaySince = Date.now();
    showGrace('your rival', Date.now() + graceMsLocal(), reason);
    pushChat('The link to the rival realm snaps — your realm pauses while we wait...', 'warn');
    // PAUSE our own simulation: nothing may change while we cannot see the
    // rival (no divergence — the rejoin restores the authoritative pace)
    S.applyingSpeed = true;
    safe(function () {
      var gp = window.__engine && window.__engine.getGameplay();
      if (gp) gp.setSpeed(0);
    });
    S.applyingSpeed = false;
    // guest side: keep trying the host; hosts get returning guests via join.
    // One dial at a time — overlapping dials would double-join, and the
    // second join closing the first channel would spark an endless
    // grace→redial→rejoin loop.
    S._redialBusy = false;
    S.timers.redial = setInterval(function () {
      if (S.debug.noRedial) return;
      if (!S.hostCode || S.hostCode === myPid()) return;
      if (S.socket && S.socket.channel && S.socket.channel.alive) return;
      if (S.leaving || S.hosting) return;
      if (S._redialBusy) return;
      S._redialBusy = true;
      dialCode(S.hostCode, function (ch) {
        S._redialBusy = false;
        if (!ch) return;
        if (!S.hosting && S.awaySince) guestJoin(ch, S.battleId, S.token);
      }, 8000);
    }, 3000);
    render();
  }
  function graceMsLocal() { return (S.debug.graceSec ? S.debug.graceSec * 1000 : GRACE_MS); }
  function hideGrace() {
    S.awaySince = 0;
    if (S.timers.redial) { clearInterval(S.timers.redial); S.timers.redial = null; }
    var e = document.getElementById('tc-ol-grace');
    if (e) e.remove();
    if (graceTick) { clearInterval(graceTick); graceTick = null; }
    // lift the pause (resume_start sets the pace it wants right after this)
    if (S.phase === 'live' && S.speedCurrent != null && !S.hosting) applySharedSpeed(S.speedCurrent, true);
    render();
  }
  var graceTick = null;
  function showGrace(name, until, reason) {
    var e = document.getElementById('tc-ol-grace');
    if (!e) {
      e = el('div', 'tcpanel graceov');
      e.id = 'tc-ol-grace';
      root().appendChild(e);
    }
    var why = reason === 'left' ? 'has left the battle' : 'is lost to the waves';
    e.innerHTML = '<div class="tchead"><b>The rival link is lost</b></div><div class="tcbody" style="text-align:center">' +
      '<div class="dim">' + esc(name) + ' ' + why + '. Your realm pauses and waits.</div>' +
      '<div class="cnt" id="tc-ol-grace-cnt"></div>' +
      '<div class="dim" style="margin-top:2px">If they return in time, the battle continues as if nothing happened.<br>After that the <b>throne passes to you</b>: you keep ruling alone while their isle sleeps, safe from every sword.</div>' +
      '<button class="btn ghost sm" id="tc-ol-grace-now" style="margin-top:10px">SAVE &amp; LEAVE NOW</button></div>';
    e.querySelector('#tc-ol-grace-now').onclick = function () { finalize(name + ' did not return', 'leave'); };
    if (graceTick) clearInterval(graceTick);
    graceTick = setInterval(function () {
      var left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      var c = document.getElementById('tc-ol-grace-cnt');
      if (c) c.textContent = left > 0 ? 'the throne passes in ' + left + 's' : '\u2014';
      if (left <= 0) {
        clearInterval(graceTick); graceTick = null;
        // grace expired with no reconnection — the throne passes to US and
        // the battle lives on under our rule
        if (S.awaySince && !S.leaving && S.phase === 'live' && !S.hosting) promoteFailover();
      }
    }, 500);
  }

  // ---- the throne: failover promotion / graceful hand-off / demotion -----
  function stepDown() {
    // quit the server role WITHOUT kicking anyone (the battle lives on)
    if (S.server) {
      safe(function () { if (S.server.persist) S.server.persist(true); });
      safe(function () { if (S.server.dispose) S.server.dispose(); });
    }
    S.server = null;
    S.hosting = false;
    S.socket = null;
  }
  function takeThrone(st, oldHostCode, how) {
    if (S.hosting || S.ended || S.leaving) return;
    tlog('takeThrone how=' + how + ' epoch=' + ((st && st.epoch) || '?'));
    hideGrace();
    S.forging = false;
    st = JSON.parse(JSON.stringify(st || {}));
    if (!st.battleId) return;
    st.hostSeat = S.seat != null ? S.seat : 0;
    if (st.state !== 'ended') { st.state = 'live'; st.startedAt = st.startedAt || Date.now(); }
    var server = new RoomServer(st.battleId, st);
    S.server = server;
    S.hosting = true;
    S.hostCode = myPid();
    S.battleId = st.battleId;
    S.mirrorOf = st.mirrorOf || S.mirrorOf || {};
    S.targetPower = st.targetPower || 1000;
    S.standings = (st.standings || []).map(function (p) {
      return p.seat === S.seat ? p : Object.assign({}, p, { online: false });
    });
    S.relations = st.relations || S.relations || {};
    S.epoch = st.epoch || (S.epoch || 1) + 1;
    S.resumeStatus = S.resumeStatus || {};
    var bus = new HostBus(server, S.seat != null ? S.seat : 0);
    server.bindBus(bus, S.seat != null ? S.seat : 0);
    if (S.socket && S.socket !== bus) { try { S.socket.onclosed = null; } catch (e) {} }
    S.socket = bus;
    bindSocketHandlers(bus);
    server.onDissolve = function () {};
    // our world is already the live battle world (same seed) — re-enter live
    if (st.seed && st.state !== 'ended') {
      enterLiveWorld(st.seed, st.players || [], { full: false, backlog: null });
    }
    if (S.speedCurrent != null) applySharedSpeed(S.speedCurrent, true);
    // rebuild our own build log from the live engine
    setTimeout(function () {
      safe(function () {
        var gp = window.__engine && window.__engine.getGameplay();
        if (gp && gp.onlineBuildingLog && S.server && S.seat != null) {
          S.server.state.buildLog[S.seat] = gp.onlineBuildingLog().map(function (b) {
            return { id: b.id, type: b.type, x: b.x, z: b.z, rot: b.rot, state: b.state };
          });
          if (gp.onlineRoadLog) S.server.state.roadLog[S.seat] = gp.onlineRoadLog();
          S.server.persist(true);
        }
      });
    }, 8000);
    // keep calling the old host — if their page still lives, they demote
    // (newer epoch wins) and rejoin us as a guest
    var rec = findRecord(st.battleId);
    if (oldHostCode && oldHostCode !== myPid() && rec) {
      S.promoteTries = 0;
      invitePlayer(oldHostCode, rec);
      S.timers.promote = setInterval(function () {
        if (!S.hosting || S.phase !== 'live' || S.promoteTries > 20) {
          if (S.timers.promote) { clearInterval(S.timers.promote); S.timers.promote = null; }
          return;
        }
        S.promoteTries++;
        invitePlayer(oldHostCode, rec);
      }, 30000);
    }
    showAwayBanner('THE THRONE IS YOURS',
      how === 'handoff'
        ? 'The host hands you the realm and steps away. Their isle sleeps, protected from every sword. Keep building and growing — the pace is yours alone.'
        : 'The rival did not return — the crown passes to you. Their isle sleeps, protected from raids; armies already sent stand in place until they return. Keep ruling.');
    pushChat('The throne passes to ' + esc(S.name || 'you') + ' — the realm lives on', 'sys');
    saveBattleRecordNow();
    render();
  }
  function promoteFailover() {
    if (S.leaving || S.ended) return;
    if (S.hosting || S.phase !== 'live') { finalize('The rival did not return'); return; }
    var rec = S.battleId ? findRecord(S.battleId) : null;
    if (!rec || !rec.seed) { finalize('The rival did not return'); return; }
    // LAST MERCY: probe the old host once more with a generous window. A
    // stalled-but-alive page usually answers within a few seconds — and
    // stealing a LIVE throne on a false alarm would invert the realm for
    // nothing. Only a truly unreachable host gives up the crown.
    var oldCode = S.hostCode;
    if (oldCode && oldCode !== myPid()) {
      dialCode(oldCode, function (ch) {
        if (S.hosting || S.leaving || !S.awaySince || S.phase !== 'live') return; // settled elsewhere
        if (ch) {
          // they live! rejoin them instead of promoting
          pushChat('The rival realm answers after all — rejoining...', 'sys');
          hideGrace();
          guestJoin(ch, S.battleId, S.token);
          return;
        }
        doPromote(rec);
      }, 9000);
      return;
    }
    doPromote(rec);
  }
  function doPromote(rec) {
    if (S.hosting || S.leaving || S.ended || S.phase !== 'live') return;
    var st = recordToServerState(rec);
    st.epoch = Math.max(S.epoch || 1, rec.epoch || 1) + 1; // freshest lineage + 1
    takeThrone(st, S.hostCode, 'failover');
  }
  function autoDemoteAndJoin(ch, d) {
    // our throne is stale — the claimant holds the newer lineage. Demote and
    // rejoin them; our own island keeps every build (own engine save + the
    // build loop re-emits it all to the new authority).
    tlog('autoDemoteAndJoin epoch=' + (d.epoch || 1) + ' hostCode=' + (d.hostCode || ch.code));
    var carry = [];
    if (S.server && S.server.state && S.server.state.pendingRaids) {
      carry = (S.server.state.pendingRaids || []).filter(function (r) { return r.attacker === S.seat && r.target !== S.seat; });
    }
    S._carryRaids = carry.length ? carry : null;
    hideGrace(); hideAway();
    pushChat('While your seas were dark the crown passed on — you rejoin the live realm', 'sys');
    toast('The throne passed on while you were away — you rejoin the live realm');
    stepDown();
    S.hostCode = d.hostCode || ch.code;
    prepareWorldFor({ battleId: d.battleId, seed: d.seed });
    var rec = d.battleId ? findRecord(d.battleId) : null;
    guestJoin(ch, d.battleId || S.battleId, rec && rec.token);
    render();
  }
  function convertToGuestOf(dr) {
    // we were trying to raise this battle, but the live realm outranks us —
    // drop our fresh hosting and join theirs instead
    if (!dr || !dr.hostCode || dr.hostCode === myPid() || !S.hosting) return;
    tlog('convertToGuestOf hostCode=' + dr.hostCode + ' epoch=' + (dr.epoch || 1));
    var battleId = dr.battleId || S.battleId;
    hideGrace(); hideAway();
    stepDown();
    S.hostCode = dr.hostCode;
    setStatus('The battle lives on — rejoining the live realm');
    var rec = battleId ? findRecord(battleId) : null;
    dialCode(dr.hostCode, function (ch) {
      if (!ch) { setStatus('Could not reach the live realm — press RESUME again'); render(); return; }
      prepareWorldFor({ battleId: battleId, seed: dr.seed || (rec && rec.seed) });
      guestJoin(ch, battleId, rec && rec.token);
    }, DIAL_TIMEOUT_MS);
    render();
  }

  var finalizing = false;
  function finalize(reason, mode) {
    if (finalizing || S.ended) return;
    finalizing = true;
    S.leaving = true;
    stopMatchLoops();
    hideGrace();
    hideAway();
    saveEngineWorld('Online battle ' + (S.battleId || ''));
    saveBattleRecordNow();
    if (S.hosting && S.server) S.server.persist(true);
    var title, html;
    if (mode === 'handoff') {
      title = 'THE THRONE PASSES ON';
      html = '<b>You leave the battle.</b><br><br>The realm is <b style="color:#9fe6a0">saved on both sides</b> and your rival now holds the throne — they may keep ruling while you are away.<br><span class="dim">Return any time: open ONLINE and press RESUME &amp; INVITE — the battle picks up exactly where the sea took you.</span>';
    } else if (mode === 'leave') {
      title = 'YOU LEAVE THE BATTLE';
      html = '<b>You step away from the seas.</b><br><br>The battle is <b style="color:#9fe6a0">saved on both sides</b> — your rival may keep ruling your sleeping isle, and nobody may attack it while you are gone.<br><span class="dim">Return any time: open ONLINE and press RESUME &amp; INVITE.</span>';
    } else {
      title = 'You can\u2019t play right now';
      html = '<b>' + esc(reason) + '.</b><br><br>The battle is <b style="color:#9fe6a0">saved on both sides</b> — the world, the villages, the standings, the day itself.<br><span class="dim">When you want to continue, open ONLINE and press RESUME — the invite will reach your rival\u2019s open game, and the battle picks up exactly where the sea took you.</span>';
    }
    askBox({
      title: title,
      html: html,
      yes: 'RETURN TO THE TITLE', no: null, timeout: 0, critical: true,
      onYes: function () { cleanupAfterBattle(); },
    });
  }
  function cleanupAfterBattle() {
    if (S.seeking || lobbyCtx) stopQuickMatch(false);
    stepDown();
    S.socket = null;
    S.room = null; S.standings = []; S.relations = {}; S.mirrorOf = {}; S.chat = [];
    S.crownSeat = null; S.ended = false; S.openOffers = null;
    S.seat = null; S.battleId = null; S.awaySince = 0; S.speedPending = null;
    S.speedCurrent = null; S.liveSeed = null; S.loadingSave = false; S.hostCode = null;
    S.mirrorSeen = {}; S.lastSnap = null; S.leaving = false;
    S.demoLedger = []; S.buildPass = 0;                    // [v5.9.15] the demolition ledger dies with the battle
    S.__mirrorIdx = null;
    S.epoch = null; S.forging = false; S._carryRaids = null; S.promoteTries = 0;
    var g = document.getElementById('tc-ol-grace'); if (g) g.remove();
    hideAway();
    finalizing = false;
    S.phase = 'idle';
    reportRoom('left');
    closeDialog();
    render();
    if (!S.debug.noQuitToTitle) quitToTitle();
  }
  function onlineLeave() {
    if (S.leaving) return;
    S.leaving = true;
    var wasHost = S.hosting;
    if (S.socket && S.socket.connected) {
      try { S.socket.emit('room_leave'); } catch (e) {}
    }
    if (wasHost && S.server) {
      // pass the throne to a connected guest before we go — the battle must
      // live on under an unbroken lineage
      var successor = null;
      (S.server.state.players || []).forEach(function (p) {
        if (!successor && p.seat !== S.seat && S.server.isConnected(p.seat)) successor = p;
      });
      // [TC v5.1] the chronicle notes the departure BEFORE the throne moves
      // (delivered while the successor's wire is still up, so the farewell
      // can never be lost to the handoff itself)
      if (S.server.noteDeparture) safe(function () { S.server.noteDeparture(S.seat, S.name || 'A monarch', 'left'); });
      if (successor) {
        var stCopy = JSON.parse(JSON.stringify(S.server.state));
        stCopy.epoch = (stCopy.epoch || 1) + 1;
        stCopy.hostSeat = successor.seat;
        S.server.handoffTo(successor.seat, stCopy, S.name || 'A monarch');
        // [TC v5.1] our own record must carry the lineage we just handed
        // away — a stale epoch would raise a tied throne on a later resume
        S.epoch = stCopy.epoch;
      }
      S.server.persist(true);
    }
    saveEngineWorld('Online battle ' + (S.battleId || ''));
    saveBattleRecordNow();
    finalize(wasHost ? 'You hand the realm over' : 'You leave the battle', wasHost ? 'handoff' : 'leave');
  }
  function quitToTitle() {
    safe(function () { closeDialog(); });
    if (S.chatOpen) toggleChat();
    var tries = 0;
    (function step() {
      safe(function () {
        if (document.querySelector('nav[aria-label="Main menu"]')) return; // already there
        if (window.__tcPauseMenu) { clickLeaveBtn(); return; }
        if (tries++ > 14) { clickLeaveBtn(); return; }
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        setTimeout(step, 260);
      });
    })();
    function clickLeaveBtn() {
      safe(function () {
        var b = Array.prototype.slice.call(document.querySelectorAll('button'))
          .find(function (x) { return (x.textContent || '').toLowerCase().indexOf('leave to title') >= 0; });
        if (b) b.click();
      });
    }
  }

  /* ---- PART 3: trade / raids / crown / UI / boot continues below ---- */

  // ---- trade -------------------------------------------------------------
  var RES_LIST = ['wood', 'stone', 'food', 'gold', 'planks', 'cutstone', 'tools', 'coal', 'iron', 'bread'];
  function applyTradeResult(r) {
    waitEngine(function (eng, gp) {
      var deltas = {};
      // The OFFERER gives `give` and receives `want`; the ACCEPTER the reverse.
      if (r.betrayal) {
        if (r.accepter && r.accepter.seat === S.seat && r.give.n > 0) deltas[r.give.res] = (deltas[r.give.res] || 0) + r.give.n;
      } else if (r.offerer && r.offerer.seat === S.seat) {
        deltas[r.give.res] = (deltas[r.give.res] || 0) - r.give.n;
        deltas[r.want.res] = (deltas[r.want.res] || 0) + r.want.n;
      } else if (r.accepter && r.accepter.seat === S.seat) {
        deltas[r.give.res] = (deltas[r.give.res] || 0) + r.give.n;
        deltas[r.want.res] = (deltas[r.want.res] || 0) - r.want.n;
      }
      var any = false;
      try { any = gp.onlineApplyTrade(deltas); } catch (e) {}
      pushChat('<b>TRADE</b> ' + esc(r.offerer ? r.offerer.name : '?') + ' \u2194 ' + esc(r.accepter ? r.accepter.name : '?') + ' — ' + r.give.n + ' ' + esc(r.give.res) + ' for ' + r.want.n + ' ' + esc(r.want.res), 'sys');
      toast(any ? 'Bargain struck — the stores move' : 'Bargain struck');
    });
  }

  // ---- raids -------------------------------------------------------------
  function applyRaidIncoming(r) {
    var flash = el('div', 'raidflash');
    root().appendChild(flash);
    setTimeout(function () { if (flash.parentNode) flash.parentNode.removeChild(flash); }, 1700);
    waitEngine(function (eng, gp) {
      try { gp.onlineApplyRaid(r.hits || 1, r.steals || {}, r.attacker || 'A rival'); } catch (e) {}
      toast(r.text || (r.attacker + ' raids your realm!'));
      pushChat('<b>RAID</b> ' + esc(r.text || (r.attacker + ' raids your realm')), 'warn');
      if (S.gp && S.gp.sfx && S.gp.sfx.play) { try { S.gp.sfx.play('war'); } catch (e) {} }
    });
  }
  function applyRaidResult(r) {
    waitEngine(function (eng, gp) {
      if (r.loot && (r.loot.gold || r.loot.food || r.loot.wood || r.loot.stone)) {
        var d = {};
        Object.keys(r.loot).forEach(function (k) { if (r.loot[k] > 0) d[k] = r.loot[k]; });
        try { gp.onlineApplyTrade(d); } catch (e) {}
      }
      toast(r.text || 'The raid returns');
      pushChat('<b>RAID</b> ' + esc(r.text || 'The raid returns'), 'warn');
    });
  }

  // ---- crown -------------------------------------------------------------
  function showCrown(d) {
    S.phase = 'ended';
    S.ended = true;
    reportRoom('crown-claimed');
    stopMatchLoops();
    var win = d.seat === S.seat;
    if (win) { S.chronicle.wins++; saveChronicle(); }
    saveEngineWorld('Crown battle ' + (S.battleId || ''));
    saveBattleRecordNow();
    var rows = (d.standings || []).map(function (p, i) {
      return '<tr class="' + (p.seat === d.seat ? 'win' : '') + '"><td>' + (i + 1) + '</td><td>' + esc(p.name) + '</td><td>' + p.power + '</td></tr>';
    }).join('');
    var conquest = d.how === 'conquest';
    var html = [
      '<div class="crownov"><div class="inner tcpanel" style="pointer-events:auto">',
      '<div style="font-size:11px;letter-spacing:.4em;color:#bcd3ea">' + (win ? (conquest ? 'CONQUEST' : 'VICTORY') : (conquest ? 'THE REALM HAS FALLEN' : 'THE CROWN IS CLAIMED')) + '</div>',
      '<h1>' + (win ? 'YOU WEAR THE TWIN CROWNS' : esc(d.name) + ' WEARS THE CROWN') + '</h1>',
      '<div class="sub">' + (win
        ? (conquest ? 'Your rival’s realm lies in ashes — the sword has spoken. The chronicle will remember it.' : 'Your realm stands first among ' + ((d.standings || []).length) + ' monarchs. The chronicle will remember it.')
        : (conquest ? 'Your realm was ground to dust by the raider’s sword — but its people live on.' : 'Power ' + d.power + ' — the race is run, but your realm lives on.')) + '</div>',
      '<table>' + rows + '</table>',
      '<div class="row" style="justify-content:center;gap:10px">',
      '<button class="btn gold" id="tc-keep">Keep ruling (sandbox)</button>',
      '<button class="btn ghost" id="tc-leave">Leave the realm</button>',
      '</div>',
      '<div class="sub" style="margin-top:6px">The same monarchs may sail again —</div>',
      '<div class="row" style="justify-content:center;gap:10px">',
      '<button class="btn" id="tc-again">SAIL AGAIN (same rivals)</button>',
      '</div></div></div>',
    ].join('');
    var box = el('div', '', html);
    box.id = 'tc-crown';
    box.style.position = 'absolute';
    box.style.inset = '0';
    box.style.pointerEvents = 'auto';
    root().appendChild(box);
    box.querySelector('#tc-keep').onclick = function () { box.remove(); toast('The realm is yours — the sea keeps no score now'); };
    box.querySelector('#tc-leave').onclick = function () { box.remove(); leaveRoom(); };
    /* [v5.3] the staying court: the host forges a NEW realm at once and
     * invites the same rival(s) — the group never walks back through
     * the portal. Guests sail to the host's new realm code directly. */
    box.querySelector('#tc-again').onclick = function () {
      box.remove();
      safe(function () {
        var rivals = (S.standings || []).filter(function (p) { return p.seat !== S.seat && p.code; })
          .map(function (p) { return p.code; });
        leaveRoom();
        setTimeout(function () {
          safe(function () {
            hostCreateRealm(null);
            openDialog('room');
            setStatus('A new realm for the same court — inviting the rivals...');
            rivals.forEach(function (code) {
              setTimeout(function () { safe(function () { inviteCodeToBattle(code, S.battleId, null, true); }); }, 800);
            });
          });
        }, 700);
      });
    };
    if (win) confetti();
    toast(d.name + ' claims the Twin Crowns');
  }
  function confetti() {
    var colors = ['#84c4ff', '#bcd3ea', '#ff8a8a', '#5ee9b5', '#dde8f4'];
    for (var i = 0; i < 90; i++) {
      var c = el('div', 'confetti');
      c.style.left = (Math.random() * 100) + 'vw';
      c.style.background = colors[i % colors.length];
      c.style.animationDelay = (Math.random() * 0.9) + 's';
      c.style.animationDuration = (2.2 + Math.random() * 1.4) + 's';
      root().appendChild(c);
      setTimeout(function (cc) { return function () { if (cc.parentNode) cc.parentNode.removeChild(cc); }; }(c), 4600);
    }
  }

  // ---- generic yes/no box -------------------------------------------------
  function askBox(o) {
    var prev = document.getElementById('tc-ol-ask');
    if (prev && prev.__tcFinish && prev.__tcCritical) {
      // a critical box (leaving the battle / crown) is never displaced — the
      // caller's own timeout settles it and later invites may try again
      return { box: null, finish: function () {} };
    }
    if (prev && prev.__tcFinish) prev.__tcFinish(false);
    var box = el('div', 'tcpanel askbox');
    box.id = 'tc-ol-ask';
    box.innerHTML = '<div class="tchead"><b>' + esc(o.title || 'The realm asks') + '</b></div><div class="tcbody">' +
      '<div style="font-size:12px;line-height:1.55">' + o.html + '</div>' +
      '<div class="row" style="margin-top:12px;gap:8px;justify-content:flex-end">' +
      (o.no ? '<button class="btn sm" id="tc-ask-no">' + esc(o.no) + '</button>' : '') +
      '<button class="btn sm gold" id="tc-ask-yes">' + esc(o.yes || 'YES') + '</button></div></div>';
    root().appendChild(box);
    var done = false;
    var to = null;
    var finish = function (accept) {
      if (done) return;
      done = true;
      if (to) clearTimeout(to);
      box.remove();
      if (accept && o.onYes) o.onYes();
      if (!accept && o.onNo) o.onNo();
    };
    box.__tcFinish = finish;
    box.__tcCritical = !!o.critical;
    if (o.timeout) to = setTimeout(function () { finish(false); }, o.timeout);
    box.querySelector('#tc-ask-yes').onclick = function () { finish(true); };
    var nb = box.querySelector('#tc-ask-no');
    if (nb) nb.onclick = function () { finish(false); };
    return { box: box, finish: finish };
  }

  // ---- [TC v5.1] the ONLINE tab of the title menu ------------------------
  function injectMenuButton() {
    var nav = document.querySelector('nav[aria-label="Main menu"]');
    document.documentElement.classList.toggle('tc-title-open', !!nav);
    if (!nav) {
      var orphan = document.querySelector('.tc-menuonline');
      if (orphan) orphan.remove();
      return;
    }
    // React owns the nav's children (reconciliation evicts appended nodes),
    // so the button rides as the nav's FOLLOWING SIBLING inside the dialog
    // column — visually part of the menu, structurally untouchable.
    var host = nav.parentElement || nav;
    var btn = host.querySelector('.tc-menuonline');
    /* [v5.9.36] THE ANCHORED TAB. Leaving a match remounts the title menu
     * and React re-appends its OWN children around our foreign node — the
     * button flipped from under the menu to above it (the "jumping" tab).
     * The seat is now owned: whatever exists after the nav, the button is
     * re-seated immediately after it on every keeper tick, so the tab is
     * always exactly where the player left it: beneath the menu. */
    if (!btn) {
      btn = el('button', 'tc-menuonline');
      btn.type = 'button';
      // A TRUE NATIVE TAB: the exact classes the engine's own menu buttons
      // wear (the stone style of NEW KINGDOM) — same border, same padding,
      // same hover lift, same focus ring. It sits under NEW KINGDOM as a
      // first-class citizen of the title screen, not a guest.
      btn.className = 'tc-menuonline flex w-full items-center gap-3 rounded-lg border border-stone-600/60 bg-stone-800/50 px-5 py-3 text-left transition-all hover:scale-[1.02] hover:border-amber-500/50 disabled:cursor-wait disabled:opacity-60';
      btn.style.marginTop = '10px'; // = the nav's own gap-2.5 rhythm
      btn.innerHTML = '<svg class="h-5 w-5 text-amber-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>' +
        '<span class="flex flex-col"><span class="font-display text-[14px] font-bold tracking-[0.14em] text-stone-100">ONLINE</span>' +
        '<span class="text-[9.5px] text-stone-400">The Royal Court — friends, quick duels, saved worlds</span></span>';
      btn.onclick = function () { openDialog('home'); };
    }
    // the anchor: always immediately after the nav (visually last in the
    // menu column). nextSibling === btn means already seated — no DOM churn.
    if (nav.nextSibling !== btn) host.insertBefore(btn, nav.nextSibling);
  }

  /* ---- [TC v5.4] THE FRONT GATE — the legal notice on the title screen
   * itself. CrazyGames' technical requirements ask that a game which
   * saves player progress to their cloud show "a Terms & Conditions
   * and/or Privacy Policy notice to new players", recommended as "a
   * simple notice rather than a pop-up blocking the user". This is that
   * notice: one quiet line under the main menu, linking THEIR official
   * pages, mounted the same React-proof way as the ONLINE button (a
   * sibling of the nav, re-seated by the 700ms interval if React
   * re-renders). SDK-gated: no portal, no notice (on itch.io there is
   * no CrazyGames policy to point at). Never a modal; never a gate. */
  function injectMenuLegal() {
    var cloud = window.__tcCloud;
    var legal = cloud && cloud.portalLegal;
    if (!legal || !cloud.active) return;
    var nav = document.querySelector('nav[aria-label="Main menu"]');
    if (!nav) return;
    var host = nav.parentElement || nav;
    var prev = host.querySelector('.tc-menulegal');
    if (prev) return;                     // already standing
    var line = el('p', 'tc-menulegal');
    line.style.cssText = 'margin:10px 0 0;padding:6px 10px;text-align:center;' +
      'font-size:10px;line-height:1.6;color:#a8a29e;letter-spacing:.04em;';
    line.innerHTML =
      'Twin Crowns saves your progress to your CrazyGames account · ' +
      '<a href="' + esc(legal.terms) + '" target="_blank" rel="noopener noreferrer" ' +
      'style="color:#d6ecff;text-decoration:underline;text-underline-offset:2px">Terms &amp; Conditions</a> · ' +
      '<a href="' + esc(legal.privacy) + '" target="_blank" rel="noopener noreferrer" ' +
      'style="color:#d6ecff;text-decoration:underline;text-underline-offset:2px">Privacy Policy</a>';
    /* the notice rides after the ONLINE button — the menu's own column,
     * visually native (the nav's own gap rhythm), structurally untouchable */
    var btn = host.querySelector('.tc-menuonline');
    if (btn && btn.nextSibling) host.insertBefore(line, btn.nextSibling);
    else if (btn) host.appendChild(line);
    else host.appendChild(line);
  }

  // ---- main dialog -------------------------------------------------------
  function closeDialog() {
    /* [v5.9.36] a close mid-wizard keeps the name: ESC or a mask click at
     * the handle step must not throw away what was already typed */
    if (S._wiz && S._wiz.name) {
      var n = String(S._wiz.name || '').trim().slice(0, 18);
      if (n) {
        S.name = n; lsSet(nameKey(), n);
        var idc = identity();
        if (!idc || idc.name !== n) saveIdentityQuiet(n, idc ? idc.handle : null);
      }
    }
    S.panel = null;
    S._editId = false;
    var d = document.getElementById('tc-ol-dialog');
    if (d) d.remove();
    var hw = document.getElementById('tc-ol-hubwrap');
    if (hw) hw.remove();
    document.documentElement.classList.remove('tc-online-open');
    var m = document.getElementById('tc-ol-mask');
    if (m) m.remove();
    render();
  }
  function openDialog(panel) {
    S.panel = hubPanelName(panel);
    render();
    /* [v5.3] launched from an invite link: sail to the realm straight
     * from the hub's first breath. One attempt — the invite is spent
     * either way, so a missed realm simply leaves the hub as found. */
    if (!S._portalInviteTried) {
      S._portalInviteTried = true;
      safe(function () {
        var inv = window.TCOnline && window.TCOnline.pendingInvite();
        if (inv && inv.realm) { __tcOnPortalJoin(inv); return; }
        // plain URL fallback: ?realm=CODE carries the same meaning
        var m = /realm=([A-Za-z]{4,10})/.exec(location.search || '');
        if (m) __tcOnPortalJoin({ realm: m[1] });
      });
    }
  }
  function setStatus(msg) {
    S._statusMsg = msg || '';
    var e = document.getElementById('tc-ol-status') || document.getElementById('tc-ol-hubstat');
    if (e) { e.textContent = msg || ''; e.style.opacity = msg ? '1' : '0.55'; if (msg) setTimeout(function () { e.style.opacity = '0.55'; }, 3500); }
    else if (msg) toast(msg);
  }

  function renderDialog() {
    // [TC v5.1] the Royal Court hub owns every "home" surface; the small
    // centered dialog survives only for the in-match trade/diplo talks.
    if (hubPanelName(S.panel) !== 'trade' && hubPanelName(S.panel) !== 'diplo') {
      // no panel = nothing to draw (closeDialog owns removal; calling it
      // from here would recurse forever through render())
      if (S.panel) renderHub();
      return;
    }
    var old = document.getElementById('tc-ol-dialog');
    var snap = null;
    if (old && S.panel === 'trade') {
      var gR = old.querySelector('#tc-g-res'), gN = old.querySelector('#tc-g-n'),
          wR = old.querySelector('#tc-w-res'), wN = old.querySelector('#tc-w-n');
      snap = {
        gr: gR ? gR.value : null, gn: gN ? gN.value : null,
        wr: wR ? wR.value : null, wn: wN ? wN.value : null,
        focus: !!(document.activeElement && old.contains(document.activeElement)),
        focusId: document.activeElement && document.activeElement.id ? document.activeElement.id : null,
      };
    }
    if (old) old.remove();
    /* [v5.9.37] the standing veil, small-dialog twin: the mask survives
     * re-renders (trade value typing re-renders constantly — the backdrop
     * must not blink with every keystroke). Raised once, removed only by
     * closeDialog. A standing veil may be a hub veil being reused for a
     * small dialog — restyle it to the small-dialog tint. */
    if (!S.panel) return;
    var mask = document.getElementById('tc-ol-mask');
    if (mask) { mask.className = 'modal-mask' + (mask.classList.contains('veil-enter') ? ' veil-enter' : ''); }   // retint only — no fade replay, and a playing entrance keeps playing
    else {
      mask = el('div', 'modal-mask veil-enter');   // freshly raised: the one-shot entrance fade
      mask.id = 'tc-ol-mask';
      root().appendChild(mask);
      mask.addEventListener('animationend', function () { safe(function () { mask.classList.remove('veil-enter'); }); }, { once: true });
    }
    mask.onclick = function () { closeDialog(); };

    var dlg = el('div', 'tcpanel dlg');
    dlg.id = 'tc-ol-dialog';
    var head = '<div class="tchead"><b>' + (S.panel === 'room' ? 'The Realm' : 'Twin Crowns Online') + '</b><span class="dim" style="font-size:9px">' + VERSION + '</span></div>';
    dlg.innerHTML = head + '<div class="tcbody" id="tc-ol-body"></div>';
    root().appendChild(dlg);
    var body = dlg.querySelector('#tc-ol-body');
    var statusLine = el('div', 'dim');
    statusLine.id = 'tc-ol-status';
    statusLine.style.cssText = 'margin-top:10px;opacity:.55;transition:opacity .4s';

    if (S.panel === 'trade') renderTrade(body);
    else if (S.panel === 'diplo') renderDiplo(body);
    if (snap && S.panel === 'trade') {
      var gR = body.querySelector('#tc-g-res'), gN = body.querySelector('#tc-g-n'),
          wR = body.querySelector('#tc-w-res'), wN = body.querySelector('#tc-w-n');
      if (gR && snap.gr !== null) gR.value = snap.gr;
      if (gN && snap.gn !== null) gN.value = snap.gn;
      if (wR && snap.wr !== null) wR.value = snap.wr;
      if (wN && snap.wn !== null) wN.value = snap.wn;
      if (snap.focus && snap.focusId) {
        var fe = body.querySelector('#' + snap.focusId);
        if (fe) fe.focus();
      }
    }
    body.appendChild(statusLine);
    setStatus(S._statusMsg || '');
  }

  /* =====================================================================
   * [TC v5.1] THE ROYAL COURT — one large fixed frame for all things online.
   * 940 x 600, never resized, never shifted: the left rail chooses the
   * wing, the footer tells the truth of the wire, the profile chip wears
   * your two names. Small viewports scale the WHOLE frame (a painting, not
   * a re-flow), so nothing ever jumps.
   * ===================================================================== */
  var HUB_TABS = [
    ['play', 'PLAY', 'forge a world \u00b7 answer a call'],
    ['friends', 'FRIENDS', 'your court across the seas'],
    ['quick', 'QUICK', 'a random monarch, right now'],
    ['realm', 'THE REALM', 'your names \u00b7 your worlds \u00b7 your chronicle'],
  ];
  function hubPanelName(p) {
    if (p === 'home') return 'play';
    if (p === 'worlds') return 'realm';
    return p;
  }
  function tabIcon(k) {
    var svgs = {
      play: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21V3l14 9-14 9z"/></svg>',
      friends: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
      quick: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>',
      realm: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
    };
    return svgs[k] || '';
  }
  function hubSnap() {
    var w = document.getElementById('tc-ol-hub');
    if (!w) return null;
    var vals = {};
    w.querySelectorAll('input[id]').forEach(function (i) { vals[i.id] = i.value; });
    var c = document.getElementById('tc-ol-hubcontent');
    var ae = document.activeElement;
    return {
      vals: vals,
      scrollTop: c ? c.scrollTop : 0,
      focusId: (ae && ae.id && w.contains(ae)) ? ae.id : null,
      selStart: (ae && ae.selectionStart != null) ? ae.selectionStart : null,
    };
  }
  function hubRestore(snap) {
    if (!snap) return;
    var w = document.getElementById('tc-ol-hub');
    if (!w) return;
    // typing survives re-renders (presence sweeps, law updates): values and
    // the caret come back exactly where they were
    Object.keys(snap.vals || {}).forEach(function (id) {
      var i = w.querySelector('#' + id);
      if (i && i.value !== snap.vals[id]) i.value = snap.vals[id];
    });
    var c = document.getElementById('tc-ol-hubcontent');
    if (c) c.scrollTop = snap.scrollTop || 0;
    if (snap.focusId) {
      var fe = w.querySelector('#' + snap.focusId);
      if (fe && fe.focus) safe(function () {
        fe.focus();
        if (snap.selStart != null && fe.setSelectionRange) try { fe.setSelectionRange(snap.selStart, snap.selStart); } catch (e) {}
      });
    }
  }
  function renderHub() {
    var snap = hubSnap();
    var oldWrap = document.getElementById('tc-ol-hubwrap');
    if (oldWrap) oldWrap.remove();
    /* [v5.9.37] THE STANDING VEIL. The mask was once torn down and rebuilt
     * on every render — and every tab click renders — so its tcfadein
     * entrance replayed each time: the backdrop flashed light, then
     * darkened again ("the background blinks"). Now the veil is raised
     * ONLY when it does not stand yet; re-renders leave it untouched, its
     * animation already spent. Only the wrap (the hub card itself) is
     * rebuilt, and it carries no entrance animation of its own. */
    var mask = document.getElementById('tc-ol-mask');
    if (mask) { mask.className = 'hubmask' + (mask.classList.contains('veil-enter') ? ' veil-enter' : ''); }   // a small-dialog veil may stand — retint it, never re-raise it (and never snuff a fade still playing)
    else {
      mask = el('div', 'hubmask veil-enter');   // freshly raised: the one-shot entrance fade
      mask.id = 'tc-ol-mask';
      root().appendChild(mask);
      /* the entrance class removes itself the moment the fade completes —
       * afterwards no render or retint can even match it again */
      mask.addEventListener('animationend', function () { safe(function () { mask.classList.remove('veil-enter'); }); }, { once: true });
    }
    mask.onclick = function () { closeDialog(); };
    var wrap = el('div', 'hubwrap');
    wrap.id = 'tc-ol-hubwrap';
    document.documentElement.classList.add('tc-online-open');
    var hub = el('div', 'hub');
    hub.id = 'tc-ol-hub';
    hub.setAttribute('role', 'dialog');
    hub.setAttribute('aria-label', 'Royal Court');
    wrap.appendChild(hub);
    root().appendChild(wrap);

    var id = identity();
    var wiz = !id || !!S._editId; // first naming, or a deliberate renaming
    var cur = hubPanelName(S.panel) || 'play';
    var inRoom = cur === 'room';
    var roomPhase = (S.phase === 'room' || S.phase === 'live' || S.phase === 'resuming') && !!S.room;

    // ---- left rail: brand, the four wings, the profile chip
    var navBtns = HUB_TABS.map(function (t) {
      var on = cur === t[0];
      var dis = (wiz || inRoom) ? ' disabled' : '';
      return '<button data-tab="' + t[0] + '"' + (on ? ' class="on"' : '') + dis + '>' +
        tabIcon(t[0]) + '<span>' + t[1] + '<span class="nsub">' + t[2] + '</span></span></button>';
    }).join('');
    var chip = '<div class="profchip" id="tc-profchip" role="button" tabindex="0" title="Your names \u2014 change them any time">' +
      crestSvg(myPid(), 30) +
      '<span class="ptxt"><span class="pn">' + (id ? esc(id.name) : 'Name yourself') + '</span>' +
      '<span class="ph' + (id && id.handle ? '' : ' none') + '">@' + esc((id && id.handle) || 'no handle yet') + '</span></span></div>';
    var rail = el('div', 'hubrail');
    rail.innerHTML =
      '<div class="brand"><div class="b1">TWIN CROWNS</div><div class="b2">The Royal Court \u00b7 Online</div></div>' +
      '<div class="hubnav">' + navBtns + '</div>' +
      '<div class="railspacer"></div>' + chip;
    hub.appendChild(rail);

    // ---- main column: head, (room band), content, foot
    var main = el('div', 'hubmain');
    var headTitle, headSub;
    if (wiz) { headTitle = 'THE NAMING'; headSub = 'every monarch is known by two names'; }
    else if (inRoom) {
      headTitle = 'THE ROOM \u00b7 <span class="hcode">' + esc((S.room && S.room.code) || S.battleId || '\u2014') + '</span>';
      headSub = 'two monarchs \u00b7 two isles \u00b7 one sea';
    } else if (cur === 'friends') { headTitle = 'FRIENDS'; headSub = 'monarchs you know \u2014 the light tells you who sails'; }
    else if (cur === 'quick') { headTitle = 'QUICK MATCH'; headSub = 'a random monarch \u00b7 standard laws \u00b7 canned words only'; }
    else if (cur === 'realm') { headTitle = 'THE REALM'; headSub = 'your names, your worlds, your chronicle'; }
    else { headTitle = 'PLAY'; headSub = 'forge a world \u00b7 answer a call \u00b7 raise your own'; }
    var head = el('div', 'hubhead');
    head.innerHTML = '<div class="ht">' + headTitle + '</div>' +
      '<div class="hright"><span id="tc-ol-hubstat"></span><span class="hs">' + headSub + '</span></div>' +
      '<div class="hubtools"><div id="tc-ol-friends-slot"></div>' +
      '<button type="button" class="btn" id="tc-ol-hub-close" aria-label="Close Royal Court">×</button></div>';
    head.querySelector('#tc-ol-hub-close').onclick = closeDialog;
    main.appendChild(head);

    // a room exists but another wing is open: a golden band brings you back
    if (roomPhase && !inRoom && !wiz) {
      var band = el('div', 'roomband');
      band.innerHTML = '<span>\u2655 The room of <b style="letter-spacing:.18em;color:#84c4ff">' + esc((S.room && S.room.code) || S.battleId || '') + '</b> waits \u2014 the duel is not begun.</span>' +
        '<button class="btn sm gold" id="tc-ol-backroom" style="margin-left:auto">RETURN TO THE ROOM</button>';
      main.appendChild(band);
    }

    var content = el('div', 'hubcontent');
    content.id = 'tc-ol-hubcontent';
    main.appendChild(content);

    // ---- the footer: the truth of the wire
    var c = carrier();
    var dotCls = '', stTxt = 'the sea is quiet';
    if (c === loopNet) { stTxt = 'the court is local \u2014 one device, two monarchs'; }
    else if (c.status === 'on') { stTxt = 'the ravens fly \u2014 you are online'; }
    else if (c.status === 'starting' || c.status === 'reconnecting') { dotCls = 'mid'; stTxt = 'raising the ravens...'; }
    else { dotCls = 'off'; stTxt = 'no signal \u2014 the cloud sleeps (matches resume when it wakes)'; }
    var chron = S.chronicle || { wins: 0, battles: 0 };
    var foot = el('div', 'hubfoot');
    foot.innerHTML = '<span class="st"><span class="sdot ' + dotCls + '"></span><span>' + stTxt + '</span></span>' +
      '<span>REALM <span class="fr">' + esc(myPid()) + '</span> · ' + chron.wins + ' crown' + (chron.wins === 1 ? '' : 's') + ' · v5.3' +
      portalLegalLine() + '</span>';
    main.appendChild(foot);
    hub.appendChild(main);

    // ---- the wing itself
    if (wiz) renderWizard(content);
    else if (inRoom) renderRoomHub(content);
    else if (cur === 'friends') renderTabFriends(content);
    else if (cur === 'quick') renderTabQuick(content);
    else if (cur === 'realm') renderTabRealm(content);
    else renderTabPlay(content);

    // ---- wiring
    rail.querySelectorAll('button[data-tab]').forEach(function (b) {
      b.onclick = function () {
        if (b.disabled) return;
        S.panel = b.getAttribute('data-tab');
        render();
      };
    });
    var pc = rail.querySelector('#tc-profchip');
    if (pc) {
      pc.onclick = function () { S.panel = 'realm'; render(); };
      pc.onkeydown = function (event) {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); pc.click(); }
      };
    }
    var br = main.querySelector('#tc-ol-backroom');
    if (br) br.onclick = function () { openDialog('room'); };
    hubRestore(snap);
    setStatus(S._statusMsg || '');
  }

  function optionsEditorHtml(p, o) {
    o = normalizeOptions(o || {});
    var tr = Object.keys(TREASURIES).map(function (k) {
      return '<option value="' + k + '"' + (k === o.treasury ? ' selected' : '') + '>' + TREASURIES[k] + '</option>';
    }).join('');
    var pm = PEACE_WINDOWS.map(function (v) {
      return '<option value="' + v + '"' + (v === o.peaceMin ? ' selected' : '') + '>' + (v === 0 ? 'War may be declared at once' : v + ' minutes of peace first') + '</option>';
    }).join('');
    /* [v5.9.36] THE CROWN IS WON BY THE SWORD. The Crown-race picker is
     * retired: online duels are settled by battle — raids grind a rival's
     * realm down until it falls — while trade and peace stay open to
     * monarchs who would rather prosper. The power cap survives only as a
     * quiet standard law so a wholly peaceful pairing still resolves. */
    return '<div class="optrow"><span class="olbl">Treasury</span><select id="' + p + '-tr">' + tr + '</select></div>' +
      '<div class="optrow"><span class="olbl">War laws</span><select id="' + p + '-pm">' + pm + '</select></div>' +
      '<div class="dim" style="margin-top:6px">Victory by the sword: grind your rival’s realm below 20 power and the crown is yours. Peace is always an offer away — allies may trade and prosper instead.</div>';
  }
  function readOptionsUI(scope, p) {
    var g = function (k) { var e = scope.querySelector('#' + p + '-' + k); return e ? e.value : null; };
    return normalizeOptions({ treasury: g('tr'), peaceMin: parseInt(g('pm'), 10) });
  }

  function renderTabPlay(body) {
    var recs = battleRecords();
    body.innerHTML = [
      '<div class="hcol2">',
      '<div class="hubcard"><div class="ct"><span class="cico"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21V3l14 9-14 9z"/></svg></span>FORGE A NEW WORLD</div>',
      optionsEditorHtml('tc-nw', S._newWorldOpts || { treasury: 'standard', targetPower: 1000, peaceMin: 0 }),
      '<button class="btn gold big" id="tc-create">FORGE THE WORLD</button>',
      '<div class="dim" style="margin-top:6px">You hold the realm: friends join by your realm code, or answer a call from the FRIENDS wing. Two monarchs, two isles, one sea.</div>',
      '</div>',
      '<div class="hubcard"><div class="ct"><span class="cico"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16c0 6-3.5 10-8 10s-8-4-8-10z"/><path d="M8 21h8"/><path d="M12 14v7"/></svg></span>ANSWER A CALL</div>',
      '<div class="lbl">Join a friend\u2019s realm by code</div>',
      '<div class="row"><input id="tc-code" maxlength="6" placeholder="FRIEND\u2019S CODE" style="text-transform:uppercase;letter-spacing:.3em;text-align:center"><button class="btn" id="tc-join" style="white-space:nowrap">JOIN</button></div>',
      '<div class="dim" style="margin-top:6px">Different Wi-Fi is fine \u2014 the link is browser to browser. Or simply wait by the sea: a friend\u2019s call finds you while your game is open.</div>',
      '<div class="lbl" style="margin-top:12px">Or be found</div>',
      '<div class="bigcode" style="font-size:16px;letter-spacing:.3em">' + esc(myPid()) + '</div>',
      '<div class="dim" style="text-align:center">your realm code \u2014 yours forever</div>',
      '</div>',
      '</div>',
      recs.length ? '<div class="hubcard"><div class="ct"><span class="cico"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg></span>YOUR WORLDS<span class="tag">EVERY ONE RESUMABLE \u00b7 NONE EVER LOST</span></div><div id="tc-recs"></div></div>'
        : '<div class="dim" style="text-align:center;margin-top:6px">No worlds yet \u2014 forge one above, or wait for a friend\u2019s call. When worlds end they rest here, ready to rise again.</div>',
    ].join('');
    body.querySelector('#tc-create').onclick = function () {
      readName(body);
      S._newWorldOpts = readOptionsUI(body, 'tc-nw');
      hostCreateRealm(S._newWorldOpts);
    };
    body.querySelector('#tc-join').onclick = function () {
      readName(body);
      var code = (body.querySelector('#tc-code').value || '').trim().toUpperCase();
      if (code.length < 4) { setStatus('Enter your friend\u2019s realm code (6 letters)'); return; }
      joinRealm(code, null);
    };
    var codeInput = body.querySelector('#tc-code');
    if (codeInput) codeInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') body.querySelector('#tc-join').click();
      e.stopPropagation();
    });
    if (recs.length) {
      var wrap = body.querySelector('#tc-recs');
      recs.slice(0, 6).forEach(function (rec) {
        var opp = (rec.opponents || []).map(function (o) { return esc(o.name || 'a rival'); }).join(', ') || 'rivals';
        var live = S.battleId === rec.battleId && (S.phase === 'live' || S.phase === 'resuming' || S.phase === 'room');
        var laws = rec.options ? optionsSummary(rec.options) : '';
        var card = el('div', 'wcard');
        card.innerHTML = '<div class="row" style="justify-content:space-between;align-items:baseline"><b style="letter-spacing:.15em;color:#d6ecff">' + esc(rec.battleId) + '</b>' +
          (live ? '<span class="live">LIVE</span>' : '') + '</div>' +
          '<div class="dim" style="font-size:9.5px;margin:2px 0">vs ' + opp + ' \u00b7 day ' + (rec.day || 1) + ' \u00b7 power ' + (rec.power || 0) +
          (laws ? ' \u00b7 ' + esc(laws) : '') + '</div>' +
          '<div class="dim" style="font-size:9px">saved ' + new Date(rec.savedAt || Date.now()).toLocaleString() + '</div>' +
          '<div class="row" style="gap:6px;margin-top:6px"><button class="btn sm gold" data-b="' + esc(rec.battleId) + '">RESUME &amp; INVITE</button>' +
          '<button class="btn sm ghost" data-f="' + esc(rec.battleId) + '">FORGET</button></div>';
        wrap.appendChild(card);
      });
      wrap.querySelectorAll('button[data-b]').forEach(function (b) {
        b.onclick = function () {
          readName(body);
          var rec = findRecord(b.getAttribute('data-b'));
          if (rec) resumeBattle(rec);
        };
      });
      wrap.querySelectorAll('button[data-f]').forEach(function (b) {
        b.onclick = function () {
          var id = b.getAttribute('data-f');
          saveBattleRecords(battleRecords().filter(function (r) { return r.battleId !== id; }));
          lsDel(LS_SERVER + id);
          lsDel(saveSlotKey(id));
          render();
        };
      });
    }
  }

  /* ---- THE NAMING WIZARD: two names, one crown --------------------------
   * Step 1 the display name (free, bards will sing it), step 2 the unique
   * @handle (the naming cloud itself is the registrar — a handle that
   * answers anywhere on earth is taken; a silent one is yours). */
  function renderWizard(body) {
    var id0 = identity();
    if (!S._wiz) S._wiz = { step: 1, name: (id0 && id0.name) || S.name || '', handle: (id0 && id0.handle) || '', v: '', vc: '', busy: false };
    var W = S._wiz;
    /* [v5.9.36] THE NAME THAT STAYS. The wizard once remembered the name
     * only when the handle step finished — quitting at step 2 (ESC, mask
     * click, a closed tab) threw the typed name away and the monarch was
     * asked to name themselves again. The name is now persisted at EVERY
     * step: typing, next, back, skip, and even a mid-wizard close. */
    var persistWizName = function () {
      var n = String(W.name || '').trim().slice(0, 18);
      if (!n) return;
      S.name = n;
      lsSet(nameKey(), n);
      var id = identity();
      if (!id || id.name !== n) saveIdentityQuiet(n, id ? id.handle : null);
    };
    var editing = !!S._editId;
    var dots = '<div class="steps"><i class="' + (W.step === 1 ? 'on' : '') + '"></i><i class="' + (W.step === 2 ? 'on' : '') + '"></i></div>';
    if (W.step === 1) {
      var sugg = suggestNames().map(function (n) { return '<button data-sn="' + esc(n) + '">' + esc(n) + '</button>'; }).join('');
      body.innerHTML = '<div class="wiz">' +
        '<div class="crownline">' + crestSvg(myPid(), 46) + '</div>' +
        '<h2>' + (editing ? 'CHANGE YOUR NAMES' : 'TAKE THE CROWN') + '</h2>' +
        '<div class="wsub">Two names, as the great courts keep them: a <b style="color:#d6ecff">name</b> every monarch will see \u2014 and a <b style="color:#84c4ff">@handle</b> that is yours alone on all the seas.</div>' +
        dots +
        '<div class="field"><div class="fl"><span>YOUR NAME</span><span>SHOWN TO EVERY MONARCH</span></div>' +
        '<input id="tc-name" maxlength="18" placeholder="Alfred the Bold" value="' + esc(W.name) + '"></div>' +
        '<div class="sugg">' + sugg + '</div>' +
        '<div class="wbtns"><button class="btn gold" id="tc-wnext" style="min-width:180px">THIS IS MY NAME</button></div>' +
        (editing ? '<button class="skip" id="tc-wcancel">keep my current names</button>' : '') +
        '</div>';
      var nin = body.querySelector('#tc-name');
      nin.addEventListener('input', function () { W.name = nin.value; persistWizName(); });
      nin.addEventListener('keydown', function (e) { e.stopPropagation(); });
      body.querySelectorAll('button[data-sn]').forEach(function (b) {
        b.onclick = function () {
          W.name = b.getAttribute('data-sn');
          var i = body.querySelector('#tc-name');
          if (i) i.value = W.name;
          persistWizName();
        };
      });
      body.querySelector('#tc-wnext').onclick = function () {
        var n = (body.querySelector('#tc-name').value || '').trim();
        if (!n) { setStatus('Every monarch needs a name'); return; }
        W.name = n.slice(0, 18);
        persistWizName();          // the name is kept the moment it is chosen
        W.step = 2;
        render();
      };
      var wc = body.querySelector('#tc-wcancel');
      if (wc) wc.onclick = function () { S._wiz = null; S._editId = false; render(); };
      return;
    }
    // ---- step 2: the unique @handle
    var suggH = suggestHandles(W.name).map(function (h) { return '<button data-sh="' + esc(h) + '">@' + esc(h) + '</button>'; }).join('');
    var verdict = W.v ? '<div class="verdict ' + (W.vc || '') + '">' + esc(W.v) + '</div>' : '<div class="verdict"></div>';
    body.innerHTML = '<div class="wiz">' +
      '<div class="crownline">' + crestSvg(myPid(), 46) + '</div>' +
      '<h2>' + esc(W.name) + '</h2>' +
      '<div class="wsub">Now the name no other monarch may hold: <b style="color:#84c4ff">@handle</b> \u2014 letters, numbers and _ , 3 to 16. If it already answers somewhere on the seas, it is taken; the cloud itself will tell you.</div>' +
      dots +
      '<div class="field"><div class="fl"><span>YOUR HANDLE</span><span>UNIQUE \u00b7 FOREVER YOURS</span></div>' +
      '<div class="hwrap"><span class="atp">@</span><input class="h" id="tc-whandle" maxlength="16" placeholder="sablefox42" value="' + esc(W.handle) + '" spellcheck="false" autocomplete="off"></div></div>' +
      '<div class="sugg">' + suggH + '</div>' +
      verdict +
      '<div class="wbtns"><button class="btn ghost" id="tc-wback">BACK</button>' +
      '<button class="btn gold" id="tc-wok" style="min-width:180px"' + (W.busy ? ' disabled' : '') + '>' + (W.busy ? 'CLAIMING\u2026' : 'CLAIM THE HANDLE') + '</button></div>' +
      '<button class="skip" id="tc-wskip">not now \u2014 play by realm code only</button>' +
      '</div>';
    var hin = body.querySelector('#tc-whandle');
    hin.addEventListener('input', function () {
      W.handle = normHandle(hin.value);
      W.v = ''; W.vc = '';
      if (W.to) clearTimeout(W.to);
      if (!handleOk(W.handle)) {
        if (W.handle) { W.v = '3-16 letters, numbers or _ \u2014 begin with a letter'; W.vc = 'no'; }
        render();
        return;
      }
      W.v = 'asking the seas\u2026'; W.vc = 'wait'; render();
      W.to = setTimeout(function () {
        checkHandle(W.handle, function (v) {
          if (v === 'free') { W.v = '\u2713 @' + W.handle + ' is yours to take'; W.vc = 'ok'; }
          else if (v === 'taken') { W.v = '@' + W.handle + ' is already in use'; W.vc = 'no'; }
          else { W.v = ''; W.vc = ''; }
          render();
        });
      }, 550);
    });
    hin.addEventListener('keydown', function (e) { e.stopPropagation(); });
    body.querySelectorAll('button[data-sh]').forEach(function (b) {
      b.onclick = function () {
        W.handle = b.getAttribute('data-sh');
        var i = body.querySelector('#tc-whandle');
        if (i) i.value = W.handle;
        if (W.to) clearTimeout(W.to);
        W.v = 'asking the seas\u2026'; W.vc = 'wait'; render();
        W.to = setTimeout(function () {
          checkHandle(W.handle, function (v) {
            if (v === 'free') { W.v = '\u2713 @' + W.handle + ' is yours to take'; W.vc = 'ok'; }
            else if (v === 'taken') { W.v = '@' + W.handle + ' is already in use'; W.vc = 'no'; }
            else { W.v = ''; W.vc = ''; }
            render();
          });
        }, 400);
      };
    });
    body.querySelector('#tc-wback').onclick = function () { persistWizName(); W.step = 1; render(); };
    body.querySelector('#tc-wok').onclick = function () {
      var h = normHandle(body.querySelector('#tc-whandle').value);
      if (!handleOk(h)) { W.v = '3-16 letters, numbers or _ \u2014 begin with a letter'; W.vc = 'no'; render(); return; }
      persistWizName();          // the name survives even if the claim never settles
      W.busy = true; W.v = 'the naming cloud weighs your claim\u2026'; W.vc = 'wait'; render();
      claimHandle(h, function (ok, why) {
        W.busy = false;
        if (ok) {
          saveIdentity(W.name || 'Monarch', h);
          S._wiz = null; S._editId = false;
          setStatus('The crown is yours \u2014 ' + (W.name || 'Monarch') + ' @' + h);
          render();
          return;
        }
        if (why === 'taken') { W.v = '@' + h + ' is already in use \u2014 another monarch holds it'; W.vc = 'no'; }
        else if (why === 'invalid') { W.v = '3-16 letters, numbers or _ \u2014 begin with a letter'; W.vc = 'no'; }
        else { W.v = 'the naming cloud sleeps \u2014 check your connection and try again'; W.vc = 'wait'; }
        render();
      });
    };
    body.querySelector('#tc-wskip').onclick = function () {
      persistWizName();
      saveIdentity(W.name || 'Monarch', null);
      S._wiz = null; S._editId = false;
      setStatus('You sail by realm code alone \u2014 choose a handle any time in THE REALM');
      render();
    };
  }

  /* ---- THE FRIENDS COURT: crests, handles, living lights ---------------- */
  function renderTabFriends(body) {
    var friends = S.friends || [];
    var rows = friends.map(function (f) {
      var st = S.friendStatus[f.code] || '';
      var dot = st === 'online' ? '<span class="fdot2 on"></span>' : st === 'calling' ? '<span class="fdot2 wait"></span>' : '<span class="fdot2"></span>';
      var label = st === 'online' ? 'online now' : st === 'calling' ? 'calling\u2026' : 'offline';
      return '<div class="frrow">' + crestSvg(f.code, 36) +
        '<span class="fmeta"><span class="fn">' + esc(f.name) +
        (f.handle ? '<span class="fh">@' + esc(f.handle) + '</span>' : '') + '</span>' +
        '<span class="fst">' + dot + '<span>' + label + '</span><span>\u00b7</span><span>' + esc(f.code) + '</span></span></span>' +
        '<span class="row" style="gap:5px;flex:none">' +
        '<button class="btn sm gold" data-inv="' + esc(f.code) + '"' + (st === 'online' ? '' : ' title="They must have the game open"') + '>CHALLENGE</button>' +
        '<button class="btn sm ghost" data-rm="' + esc(f.code) + '" title="Remove friend">\u00d7</button>' +
        '</span></div>';
    }).join('');
    body.innerHTML = [
      '<div class="hubcard"><div class="ct"><span class="cico"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg></span>GROW YOUR COURT</div>',
      '<div class="lbl">Add a friend \u2014 their @handle or realm code</div>',
      '<div class="row"><input id="tc-fcode" maxlength="18" placeholder="@handle or FRIEND\u2019S CODE" style="flex:1" spellcheck="false"><button class="btn" id="tc-fadd" style="white-space:nowrap">ADD FRIEND</button></div>',
      '<div class="dim" style="margin-top:5px">A request pops up on their screen; when they accept, you are friends forever \u2014 and can call each other to new worlds any time. Your code to share: <b style="color:#84c4ff;letter-spacing:.2em">' + esc(myPid()) + '</b>' + (S.handle ? ' \u00b7 <b style="color:#84c4ff">@' + esc(S.handle) + '</b>' : '') + '</div>',
      '</div>',
      '<div class="hubcard"><div class="ct"><span class="cico"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l3 7h7l-5.5 4.5L18 21l-6-4-6 4 1.5-7.5L2 9h7z"/></svg></span>THE TERMS OF YOUR NEXT WORLD</div>',
      optionsEditorHtml('tc-fi', S._friendOpts || { treasury: 'standard', targetPower: 1000, peaceMin: 0 }),
      '<div class="dim" style="margin-top:4px">These laws ride with every challenge you send \u2014 the challenge card your friend sees shows them before they answer.</div>',
      '</div>',
      friends.length ? '<div class="lbl" style="margin:2px 0 8px">YOUR FRIENDS (' + friends.length + ')</div><div class="frlist">' + rows + '</div>'
        : '<div class="dim">No friends yet \u2014 add them by @handle or realm code while both games are open, and their light will shine here whenever they sail.</div>',
    ].join('');
    probeFriendsThrottled();
    var fc = body.querySelector('#tc-fcode');
    body.querySelector('#tc-fadd').onclick = function () {
      readName(body);
      addFriendByCode(fc.value);
    };
    if (fc) fc.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') body.querySelector('#tc-fadd').click();
      e.stopPropagation();
    });
    body.querySelectorAll('button[data-inv]').forEach(function (b) {
      b.onclick = function () {
        readName(body);
        var opts = readOptionsUI(body, 'tc-fi');
        inviteFriendToNewWorld(b.getAttribute('data-inv'), opts);
      };
    });
    body.querySelectorAll('button[data-rm]').forEach(function (b) {
      b.onclick = function () { removeFriend(b.getAttribute('data-rm')); };
    });
  }

  function renderTabQuick(body) {
    body.innerHTML = [
      '<div class="hubcard" style="text-align:center;padding:26px 34px">',
      '<svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#84c4ff" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" style="filter:drop-shadow(0 0 10px rgba(132,196,255,.4))"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>',
      '<div class="lbl" style="margin-top:12px">PLAY A RANDOM MONARCH</div>',
      '<div class="dim" style="max-width:440px;margin:6px auto 0">Anyone else seeking a duel right now, anywhere on the seas. You are matched through free public rendezvous points \u2014 no accounts, no server of ours \u2014 and a fresh world forges at once: standard stores, victory by the sword, 10 minutes of peace first.</div>',
      '<button class="btn gold big" id="tc-quick" style="margin-top:14px;max-width:360px">' + (S.seeking ? 'SEEKING\u2026' : 'SEEK A RANDOM MONARCH') + '</button>',
      S.seeking ? '<div class="dim" style="margin-top:8px;color:#84c4ff">' + esc(S.quickStatus || 'seeking the seas\u2026') + '</div>' +
        '<button class="btn ghost sm" id="tc-qcancel" style="margin-top:8px">CANCEL THE SEARCH</button>' : '',
      '</div>',
      '<div class="hubcard" style="border-color:#ffb35e44"><div class="ct" style="color:#ffb35e">\u2694 SAFETY</div>',
      '<div class="dim">Random matches speak only in the fixed QUICK CHAT phrases: nothing to type, no free text, no way for a stranger to say anything but these words. Friend requests always ask first.</div>',
      '</div>',
    ].join('');
    body.querySelector('#tc-quick').onclick = function () {
      readName(body);
      startQuickMatch();
    };
    var qc = body.querySelector('#tc-qcancel');
    if (qc) qc.onclick = function () { stopQuickMatch('The search is called off'); };
  }

  /* ---- THE REALM: your names, your chronicle ---------------------------- */
  function renderTabRealm(body) {
    var id = identity();
    var chron = S.chronicle || { wins: 0, battles: 0 };
    var second = isSecondMonarch();
    var beaconLive = !!(beacon && beacon.live);
    body.innerHTML = [
      '<div class="hcol2">',
      '<div class="hubcard"><div class="ct"><span class="cico"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg></span>YOUR NAMES</div>',
      '<div class="row" style="gap:14px;align-items:center">' + crestSvg(myPid(), 52) +
      '<div style="flex:1;min-width:0"><div style="font-size:16px;font-weight:700;color:#d6ecff">' + esc(id ? id.name : 'Unnamed') + '</div>' +
      '<div style="font-size:11px;color:#84c4ff;margin-top:2px">' + (id && id.handle ? '@' + esc(id.handle) : '<span style="color:#7e93ad">no @handle yet \u2014 friends must use your code</span>') + '</div>' +
      '<div class="dim" style="margin-top:5px">' + (id && id.handle ? (beaconLive ? 'your handle answers across the sea \u2014 friends see your light' : 'your handle beacon sleeps \u2014 it wakes when the cloud does') : 'choose a handle and friends can find you by name') + '</div></div></div>',
      '<div class="row" style="gap:8px;margin-top:12px">',
      '<button class="btn" id="tc-eid" style="flex:1">EDIT YOUR NAMES</button>',
      (id && !id.handle ? '<button class="btn gold" id="tc-eid2" style="flex:1">CHOOSE A @HANDLE</button>' : ''),
      '</div>',
      (second ? '<div class="dim" style="margin-top:8px;color:#5ee9b5">Second monarch on this device \u2014 own names, own code, own saves.</div>' : ''),
      '</div>',
      '<div class="hubcard"><div class="ct"><span class="cico"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 21h8"/><path d="M12 17v4"/><path d="M7 4h10v6a5 5 0 0 1-10 0z"/><path d="M17 5h3a4 4 0 0 1-4 4"/><path d="M7 5H4a4 4 0 0 0 4 4"/></svg></span>THE CHRONICLE</div>',
      '<div class="row" style="gap:10px">',
      '<div style="flex:1;text-align:center;border:1px solid #92b2d433;border-radius:9px;padding:12px 6px"><div style="font-size:22px;font-weight:700;color:#84c4ff;font-variant-numeric:tabular-nums">' + chron.wins + '</div><div class="dim" style="font-size:8.5px;letter-spacing:.14em">CROWNS WON</div></div>',
      '<div style="flex:1;text-align:center;border:1px solid #92b2d433;border-radius:9px;padding:12px 6px"><div style="font-size:22px;font-weight:700;color:#d6ecff;font-variant-numeric:tabular-nums">' + chron.battles + '</div><div class="dim" style="font-size:8.5px;letter-spacing:.14em">BATTLES FOUGHT</div></div>',
      '</div>',
      '<div class="dim" style="margin-top:10px">Your realm code, should a friend ask: <b style="color:#84c4ff;letter-spacing:.2em">' + esc(myPid()) + '</b>' + (id && id.handle ? ' \u00b7 or simply <b style="color:#84c4ff">@' + esc(id.handle) + '</b>' : '') + '</div>',
      '</div>',
      '</div>',
    ].join('');
    body.querySelector('#tc-eid').onclick = function () { S._editId = true; render(); };
    var e2 = body.querySelector('#tc-eid2');
    if (e2) e2.onclick = function () { S._editId = true; render(); };
  }

  function readName(body) {
    var v = (body.querySelector('#tc-name') ? body.querySelector('#tc-name').value : S.name) || 'Monarch';
    v = v.trim().slice(0, 18) || 'Monarch';
    S.name = v;
    lsSet(nameKey(), v);
    // [TC v5.1] the bards must agree: keep the identity's name in step
    var id = identity();
    if (id && id.name !== v) saveIdentity(v, id.handle);
    return v;
  }

  /* ---- THE ROOM: player cards with crests, handles and isle badges ----- */
  function renderRoomHub(body) {
    var r = S.room;
    if (!r) { body.innerHTML = '<div class="dim">The realm dissolved.</div>'; return; }
    var amHost = r.hostSeat === S.seat;
    var lobbyState = r.state === 'lobby';
    var laws = r.options || { treasury: 'standard', targetPower: r.targetPower || 1000, peaceMin: 0 };
    var cards = (r.players || []).map(function (p) {
      var east = p.seat % 2 === 1;
      var chips = '<span class="islechip ' + (east ? 'e' : 'w') + '">' + (east ? 'EASTERN ISLE' : 'WESTERN ISLE') + '</span>';
      chips += p.seat === r.hostSeat ? '<span class="islechip" style="border-color:#84c4ff66;color:#84c4ff">\u2655 HOST</span>' : '';
      chips += p.ready ? '<span class="rdychip">READY</span>' : '<span class="rdychip no">WAITING</span>';
      if (p.online === false) chips += '<span class="offchip">OFFLINE</span>';
      return '<div class="plcard' + (p.seat === S.seat ? ' me' : '') + '">' + crestSvg(p.code || p.seat, 40) +
        '<span class="pmeta"><span class="pn">' + esc(p.name) + (p.seat === S.seat ? '<span class="you">(YOU)</span>' : '') +
        (p.handle ? '<span class="ph2">@' + esc(p.handle) + '</span>' : '') + '</span>' +
        '<span class="pchips">' + chips + '</span></span></div>';
    }).join('');
    var meReady = ((r.players || []).find(function (p) { return p.seat === S.seat; }) || {}).ready;
    var onlineFriends = (S.friends || []).filter(function (f) { return (S.friendStatus[f.code] || '') === 'online'; });
    var invRow = (amHost && lobbyState && onlineFriends.length)
      ? '<div class="hubcard"><div class="ct">CALL A FRIEND TO THIS WORLD</div><div class="hscroll row" style="gap:6px">' + onlineFriends.map(function (f) {
          return '<button class="btn sm" data-finv="' + esc(f.code) + '" style="flex:none">' + esc(f.name) + (f.handle ? ' <span style="color:#84c4ff">@' + esc(f.handle) + '</span>' : '') + '</button>';
        }).join('') + '</div></div>'
      : '';
    body.innerHTML = [
      '<div class="hcol2">',
      '<div class="hubcard"><div class="ct"><span class="cico"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></span>YOUR INVITATION</div>',
      '<div class="lbl">Your realm code \u2014 friends enter this to reach you</div>',
      '<div class="bigcode">' + esc(myPid()) + '</div>',
      '<div class="dim" style="text-align:center;margin-top:2px">World <b style="color:#84c4ff;letter-spacing:.2em">' + esc(r.code || '\u2014') + '</b> \u00b7 different Wi-Fi is fine; the link is browser-to-browser.</div>',
      '</div>',
      '<div class="hubcard"><div class="ct"><span class="cico"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l3 7h7l-5.5 4.5L18 21l-6-4-6 4 1.5-7.5L2 9h7z"/></svg></span>THE LAWS OF THE WORLD</div>',
      (amHost && lobbyState) ? optionsEditorHtml('tc-laws', laws) : '<div class="dim">' + esc(optionsSummary(laws)) + '</div>',
      '</div>',
      '</div>',
      '<div class="lbl" style="margin:2px 0 8px">MONARCHS (' + (r.players || []).length + '/2) \u2014 ONE ISLE EACH</div>',
      cards,
      '<div class="row" style="margin-top:12px;gap:8px">',
      '<button class="btn ghost sm" id="tc-copyinv" title="Copy an invitation link (works on CrazyGames and anywhere the game is hosted)">COPY INVITE</button>',
      '<button class="btn ' + (meReady ? 'gold' : '') + '" id="tc-ready">' + (meReady ? 'READY \u2713' : 'MARK READY') + '</button>',
      amHost ? '<button class="btn gold" id="tc-begin">BEGIN THE MATCH</button>' : '<span class="dim" style="font-size:10px">The host begins when all are ready</span>',
      '<button class="btn ghost sm" id="tc-rleave">LEAVE</button>',
      '</div>',
      invRow,
    ].join('');
    body.querySelector('#tc-ready').onclick = function () {
      S.socket.emit('ready', { v: !meReady });
    };
    if (amHost) {
      body.querySelector('#tc-begin').onclick = function () { S.socket.emit('begin'); };
      var ci = body.querySelector('#tc-copyinv');
      if (ci) ci.onclick = function () { copyInviteLink(); };
      ['tr', 'tp', 'pm'].forEach(function (k) {
        var sel = body.querySelector('#tc-laws-' + k);
        if (sel) sel.onchange = function () {
          var opts = readOptionsUI(body, 'tc-laws');
          S.socket.emit('laws', { options: opts });
          setStatus('The laws are proclaimed to the realm');
        };
      });
    }
    body.querySelectorAll('button[data-finv]').forEach(function (b) {
      b.onclick = function () {
        inviteCodeToBattle(b.getAttribute('data-finv'), r.code, laws, true);
        setStatus('The banners fly to your friend');
      };
    });
    body.querySelector('#tc-rleave').onclick = function () { leaveRoom(); };
  }

  /* ---- [TC v5.1] THE GILDED BUILD BAR ------------------------------------
   * The slider that sometimes appeared UNDER the structure cards is gone
   * forever: the strip still scrolls (wheel, drag, keys) but no bar is ever
   * drawn, and its edges fade like parchment. Injected globally because
   * the build bar belongs to the engine's own DOM, outside #tc-online. */
  function ensureGlobalCss() {
    try {
      if (document.getElementById('tc-global-css')) return;
      var st = document.createElement('style');
      st.id = 'tc-global-css';
      st.textContent = [
        'div[role="toolbar"][aria-label="Build menu"] { position: relative; }',
        'div[role="toolbar"][aria-label="Build menu"] > div.overflow-x-auto { scrollbar-width: none; -ms-overflow-style: none; }',
        'div[role="toolbar"][aria-label="Build menu"] > div.overflow-x-auto::-webkit-scrollbar { display: none; width: 0; height: 0; }',
        'div[role="toolbar"][aria-label="Build menu"] > div.overflow-x-auto { -webkit-mask-image: linear-gradient(90deg, transparent 0, #000 12px, #000 calc(100% - 12px), transparent 100%); mask-image: linear-gradient(90deg, transparent 0, #000 12px, #000 calc(100% - 12px), transparent 100%); }',
      ].join('\n');
      document.head.appendChild(st);
    } catch (e) {}
  }

  // ---- in-match rail -----------------------------------------------------
  function renderRail() {
    var old = document.getElementById('tc-ol-rail');
    if (old) old.remove();
    if (S.phase !== 'live' && S.phase !== 'ended' && S.phase !== 'resuming') return;
    var rail = el('div', 'tcpanel rail');
    rail.id = 'tc-ol-rail';
    var list = (S.standings || []).map(function (p, i) {
      var rel = p.seat !== S.seat ? relOf(S.seat, p.seat) : 'me';
      var relChip = rel === 'me' ? '<span style="font-size:8.5px;color:#a4936f">YOU</span>'
        : '<span class="relchip ' + rel + '">' + rel.toUpperCase() + '</span>';
      var crown = S.crownSeat === p.seat ? ' <span class="crown">\u2655</span>' : '';
      var mirror = mirroredSeat() === p.seat;
      return '<div class="prow' + (p.seat === S.seat ? ' me' : '') + '">' +
        '<span class="rank">' + (i + 1) + '</span>' +
        '<span class="nm">' + esc(p.name) + (p.handle ? ' <span style="color:#84c4ff;font-size:9px;letter-spacing:.04em">@' + esc(p.handle) + '</span>' : '') + crown + (mirror ? ' <span title="their village lives on your golden isle" style="color:#84c4ff">\u2694</span>' : '') +
        '<span class="sub">Era ' + ((p.era || 0) + 1) + ' \u00b7 ' + (p.pop || 0) + ' souls' + (p.online === false ? ' \u00b7 offline' : '') + '</span></span>' +
        '<span style="display:flex;flex-direction:column;align-items:flex-end;gap:3px"><span class="pw">' + (p.power || 0) + '</span>' + relChip + '</span></div>';
    }).join('');
    var bar = Math.min(100, Math.round(((S.standings || []).find(function (p) { return p.seat === S.seat; }) || { power: 0 }).power / S.targetPower * 100));
    var linkState = (S.awaySince || rivalAway()) ? 'away' : 'ok';
    var linkText = S.awaySince
      ? 'rival away \u00b7 waiting'
      : (rivalAway()
        ? 'rival away \u00b7 protected'
        : (S.hosting ? 'you host this realm' : 'linked to ' + esc(S.hostCode || 'the host')));
    if (S.phase === 'resuming') { linkState = 'away'; linkText = 'calling the rivals...'; }
    rail.innerHTML = [
      '<div class="tchead"><b>The Duel</b><span class="dim" style="font-size:8.5px">won by the sword</span></div>',
      '<div class="tcbody">',
      '<div class="linkchip ' + linkState + '"><span class="row" style="gap:6px"><span class="dot"></span><span>' + linkText + '</span></span><span class="dim" style="font-size:8.5px">' + (S.speedCurrent ? S.speedCurrent + '\u00d7' : '1\u00d7') + '</span></div>',
      '<div style="height:4px;border-radius:99px;background:#92b2d433;margin:2px 2px 8px"><div style="height:100%;border-radius:99px;width:' + bar + '%;background:linear-gradient(90deg,#3a76b8,#84c4ff)"></div></div>',
      list,
      '<div class="row" style="gap:6px;margin-top:10px">',
      '<button class="btn sm gold" id="tc-tradebtn">TRADE</button>',
      '<button class="btn sm" id="tc-diplobtn">ENVOYS</button>',
      (chatLive() ? '<button class="btn sm ghost" id="tc-chatbtn">CHAT</button>' : ''),
      '</div>',
      '<div class="row" style="gap:6px;margin-top:6px">',
      '<button class="btn sm ghost" id="tc-visitbtn">VISIT THE RIVAL\u2019S ISLE</button>',
      '<button class="btn sm ghost" id="tc-ol-leave" title="Leave the online realm">LEAVE</button>',
      '</div>',
      '</div>',
    ].join('');
    root().appendChild(rail);
    rail.querySelector('#tc-tradebtn').onclick = function () { openDialog('trade'); };
    rail.querySelector('#tc-diplobtn').onclick = function () { openDialog('diplo'); };
    var chatBtn = rail.querySelector('#tc-chatbtn');
    if (chatBtn) chatBtn.onclick = function () { toggleChat(); };
    rail.querySelector('#tc-visitbtn').onclick = function () {
      try { window.__engine.focusKingdom(1); toast('The rival\u2019s true isle \u2014 their real village mirrors here, live'); } catch (e) {}
    };
    rail.querySelector('#tc-ol-leave').onclick = function () { leaveRoom(); };
  }

  // ---- chat --------------------------------------------------------------
  /* [v5.9.32] THE QUIET COURT — the portal's word on chat, relayed by
   * tc_cloud from game.settings.disableChat. One truth, read by every
   * gate; one idempotent door (the same value twice changes nothing,
   * says nothing). While it stands: nothing is sent, nothing shown,
   * nothing queued — an open chat panel closes, the rail button and
   * the unread badge are not rendered, and the offline queue drains
   * nowhere. The catalogue itself stays (it is only words); away from
   * the portal none of this exists. */
  function chatLive() { return !S.portalChatOff; }

  function setPortalChat(live) {
    var off = !(live === true);            // undefined/false → chat allowed
    if (S.portalChatOff === off) return S.portalChatOff;
    S.portalChatOff = off;
    if (off && S.chatOpen) { S.chatOpen = false; renderChat(); }  // an open panel closes, quietly
    renderRail();                           // the rail button shows/hides
    renderChat();                           // the panel/badge shows/hides
    return S.portalChatOff;
  }

  /* ======================================================================
   * [v5.3] THE OPEN DOOR — the portal's multiplayer surface. The realm
   * reports itself to CrazyGames (updateRoom: the realm code IS the
   * room id; isJoinable = a seat is free and the battle not closed;
   * inviteParams carry the realm code + host name), and joins flow
   * back in through one door: a friend clicking JOIN on the portal UI
   * while the game is open, or the game itself launched from an
   * invite link (inviteParams at boot). On itch.io: no SDK, none of
   * this exists — the campaign menu exactly as before.
   * ==================================================================== */
  function reportRoom(reason) {
    safe(function () {
      var cloud = window.__tcCloud;
      if (!cloud || typeof cloud.updateRoom !== 'function') return;
      var joinable = false, roomId = null;
      if (S.phase === 'room' || S.phase === 'joining') {
        // lobby: joinable while a throne stands free
        joinable = !S.hosting || ((S.room && S.room.players || []).length < 2);
        roomId = S.hosting ? myPid() : S.hostCode;
      } else if (S.phase === 'live' || S.phase === 'resuming') {
        // mid-battle: the standing army rule protects an away rival,
        // but a REJOINING rival is always welcome (token rebind) —
        // the room stays joinable to the realm's own two monarchs
        joinable = false;
        roomId = S.hosting ? myPid() : S.hostCode;
      } else if (S.phase === 'ended') {
        // the crown is claimed: the same group may sail again
        joinable = !!S.hosting && !S.leaving;
        roomId = S.hosting ? myPid() : S.hostCode;
      }
      if (!roomId) { cloud.leftRoom(); return; }
      cloud.updateRoom(roomId, joinable, {
        realm: roomId, host: S.name || 'A monarch', battle: S.battleId || null
      });
      if (window.__tcCloudDebug) {
        (window.__tcRoomLog = window.__tcRoomLog || []).push(
          (reason || '?') + ' → ' + roomId + ' joinable=' + joinable);
      }
    });
  }

  /* the portal's join door: params carry { realm, battle } — exactly
   * what our inviteLink emits. A friend landing here while the game
   * is open sails straight to that realm. */
  function __tcOnPortalJoin(params) {
    safe(function () {
      var realm = params && (params.realm || params.roomName || params.room);
      realm = String(realm || '').trim().toUpperCase();
      if (!realm || realm.length < 4) return;
      if (S.phase === 'live' || S.phase === 'resuming') {
        // already sailing: only a different realm pulls us out (the
        // battle is saved on both sides — the docs' retention rule)
        if (realm === (S.hosting ? myPid() : S.hostCode)) { toast('A friend sails toward your realm'); return; }
        onlineLeave();
        setTimeout(function () { joinRealm(realm, params.battle || null); }, 900);
        return;
      }
      openDialog('home');
      joinRealm(realm, params.battle || null);
    });
  }

  /* COPY INVITE — the portal's own shareable link (inviteLink), with a
   * plain-URL fallback so the button still means something on itch.io */
  function copyInviteLink() {
    safe(function () {
      var realm = S.hosting ? myPid() : (S.hostCode || myPid());
      var cloud = window.__tcCloud;
      var link = cloud && typeof cloud.inviteLink === 'function'
        ? cloud.inviteLink({ realm: realm, host: S.name || 'A monarch' })
        : null;
      if (!link) link = location.origin + location.pathname + '?realm=' + realm;
      var done = function () { toast('The invitation is copied — send it to a friend'); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(link).then(done, function () { legacyCopy(link); done(); });
      } else { legacyCopy(link); done(); }
    });
  }
  function legacyCopy(text) {
    safe(function () {
      var ta = el('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;left:-9999px;top:0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (e) {}
      ta.remove();
    });
  }

  /* ======================================================================
   * [v5.3] THE QUIET NOTICE — CrazyGames' technical requirements ask
   * that a game which collects personal data beyond the SDK's own
   * events show a Terms & Conditions and/or Privacy Policy notice to
   * new players ("make this a simple notice rather than a pop-up
   * blocking the user"). This game saves progress to their cloud
   * under their account system — so the hub's footer carries the
   * line, linking THEIR pages, and only when the SDK is actually
   * live (on itch.io there is no portal and no portal policy to
   * point at). One quiet line; no modal ever blocks a monarch.
   * ==================================================================== */
  function portalLegalLine() {
    var cloud = window.__tcCloud;
    var legal = cloud && cloud.portalLegal;
    if (!legal || !cloud.active) return '';
    return ' · <a href="' + esc(legal.terms) + '" target="_blank" rel="noopener noreferrer" style="color:#84c4ff;text-decoration:none">Terms</a>' +
           ' · <a href="' + esc(legal.privacy) + '" target="_blank" rel="noopener noreferrer" style="color:#84c4ff;text-decoration:none">Privacy</a>' +
           ' · progress saves to your CrazyGames account';
  }

  function pushChat(html, cls) {
    /* the system lines (joined/left, raids, warnings) still speak — they
     * are the realm's chronicle, not conversation. Only the QUICK CHAT
     * conversation obeys the portal. */
    S.chat.push({ html: html, cls: cls || '', t: Date.now() });
    if (S.chat.length > 60) S.chat.shift();
    renderChat();
  }
  function toggleChat() {
    if (!chatLive()) return;                // the portal closed this door
    S.chatOpen = !S.chatOpen;
    renderChat();
  }
  function sendQuickChat(id) {
    if (!chatLive()) return;                // not while the portal forbids
    var ph = QCHAT_BY_ID[id];
    if (!ph) return;
    if (S.socket && S.socket.connected) {
      try { S.socket.emit('chat', { id: id }); } catch (e) {}
    } else {
      // the link is down \u2014 the words wait for the sea to calm, then sail
      S._chatQueue = S._chatQueue || [];
      S._chatQueue.push(id);
      pushChat('<i>' + esc(ph.t) + ' \u2014 waits for the link to return</i>', 'sys');
    }
  }
  function pushQChat(m) {
    if (!chatLive()) return;                // a word that may not be seen is not received
    if (!m || !m.id || !QCHAT_BY_ID[m.id]) return;
    S.chat.push({ id: m.id, name: m.name, seat: m.seat, mine: m.seat === S.seat, t: Date.now(), seen: S.chatOpen });
    if (S.chat.length > 60) S.chat.shift();
    renderChat();
  }
  function renderChat() {
    var old = document.getElementById('tc-ol-chat');
    if (old) old.remove();
    if (S.phase !== 'live' && S.phase !== 'ended' && S.phase !== 'resuming') return;
    if (!chatLive()) return;               // no panel, no badge, no unread
    if (!S.chatOpen) {
      if (S.chat.filter(function (c) { return !c.seen; }).length > 0) {
        var b = el('div', 'tcpanel');
        b.id = 'tc-ol-chat';
        b.style.cssText = 'position:absolute;right:10px;bottom:86px;padding:6px 10px;font-size:10px;cursor:pointer;pointer-events:auto;color:#bcd3ea';
        b.textContent = '\u2709 new word from the realms \u2014 CHAT';
        b.onclick = toggleChat;
        root().appendChild(b);
      }
      S.chat.forEach(function (c) { c.seen = true; });
      return;
    }
    S.chat.forEach(function (c) { c.seen = true; });
    var c = el('div', 'tcpanel chat');
    c.id = 'tc-ol-chat';
    var logHtml = S.chat.map(function (m) {
      if (m.id) {
        var ph = QCHAT_BY_ID[m.id];
        return '<div class="ln qchat' + (m.mine ? ' mine' : '') + '"><b>' + esc(m.name) + ':</b> ' + esc(ph ? ph.t : m.id) + '</div>';
      }
      return '<div class="ln ' + (m.cls || '') + '">' + m.html + '</div>';
    }).join('');
    // reply chips ride under the newest received phrase that offers them
    var replyHtml = '';
    for (var i = S.chat.length - 1; i >= 0; i--) {
      var m = S.chat[i];
      if (m.id && !m.mine) {
        var ph = QCHAT_BY_ID[m.id];
        if (ph && ph.r && ph.r.length && !m.replied && Date.now() - (m.t || 0) < 45000) {
          replyHtml = '<div class="row replies" style="gap:5px;flex-wrap:wrap">' + ph.r.map(function (rid) {
            var rp = QCHAT_BY_ID[rid];
            return rp ? '<button class="btn sm gold" data-reply="' + esc(rid) + '">' + esc(rp.t) + '</button>' : '';
          }).join('') + '</div>';
        }
        break;
      }
    }
    var cat = S.chatCat || 0;
    var catHtml = QCHAT_GROUPS.map(function (g, gi) {
      return '<button class="btn sm ccat' + (gi === cat ? ' gold' : '') + '" data-cat="' + gi + '">' + esc(g) + '</button>';
    }).join('');
    var phraseHtml = QCHAT.filter(function (p) { return p.g === cat; }).map(function (p) {
      return '<button class="btn sm qph" data-q="' + esc(p.id) + '">' + esc(p.t) + '</button>';
    }).join('');
    c.innerHTML = '<div class="tchead"><b>Word of the Realms</b><button class="btn ghost sm" id="tc-chat-x">\u00d7</button></div>' +
      '<div class="chatlog">' + logHtml + (replyHtml ? replyHtml : '') + '</div>' +
      '<div class="chatpick"><div class="row" style="gap:4px;flex-wrap:wrap">' + catHtml + '</div>' +
      '<div class="qgrid">' + phraseHtml + '</div></div>';
    root().appendChild(c);
    var logEl = c.querySelector('.chatlog');
    logEl.scrollTop = logEl.scrollHeight;
    c.querySelector('#tc-chat-x').onclick = toggleChat;
    c.querySelectorAll('button[data-cat]').forEach(function (b) {
      b.onclick = function () { S.chatCat = parseInt(b.getAttribute('data-cat'), 10) || 0; renderChat(); };
    });
    c.querySelectorAll('button[data-q]').forEach(function (b) {
      b.onclick = function () { sendQuickChat(b.getAttribute('data-q')); };
    });
    c.querySelectorAll('button[data-reply]').forEach(function (b) {
      b.onclick = function () {
        for (var i2 = S.chat.length - 1; i2 >= 0; i2--) {
          var m2 = S.chat[i2];
          if (m2.id && !m2.mine) { m2.replied = true; break; }
        }
        sendQuickChat(b.getAttribute('data-reply'));
      };
    });
  }

  // ---- trade modal -------------------------------------------------------
  function resOptions(sel) {
    return RES_LIST.map(function (r) { return '<option value="' + r + '"' + (r === sel ? ' selected' : '') + '>' + r + '</option>'; }).join('');
  }
  function renderTrade(body) {
    body.innerHTML = [
      '<div class="lbl">Offer a bargain — any monarch may accept it</div>',
      '<div class="row" style="gap:8px">',
      '<div style="flex:1"><div class="dim" style="margin-bottom:3px">You give</div><div class="row"><select id="tc-g-res">' + resOptions('wood') + '</select><input id="tc-g-n" type="number" min="1" max="999" value="20" style="width:64px"></div></div>',
      '<div style="font-size:16px;color:#bcd3ea">\u2194</div>',
      '<div style="flex:1"><div class="dim" style="margin-bottom:3px">You want</div><div class="row"><select id="tc-w-res">' + resOptions('gold') + '</select><input id="tc-w-n" type="number" min="1" max="999" value="10" style="width:64px"></div></div>',
      '</div>',
      '<button class="btn gold" id="tc-offer" style="width:100%;margin-top:12px">PROCLAIM THE BARGAIN</button>',
      '<div class="dim" style="margin-top:6px">Allies trade at the harbour with lighter hearts — and cannot raid you.</div>',
      '<div class="lbl">Open bargains</div>',
      '<div id="tc-offers"></div>',
      '<div class="row" style="margin-top:14px"><button class="btn ghost sm" id="tc-tclose">Close</button></div>',
    ].join('');
    var offers = body.querySelector('#tc-offers');
    offers.innerHTML = S.openOffers && S.openOffers.length ? S.openOffers.map(function (o) {
      return '<div class="row" style="justify-content:space-between;padding:5px 4px;border-bottom:1px solid #92b2d433"><span style="font-size:10.5px"><b>' + esc(o.name) + '</b> gives ' + (Number(o.give && o.give.n) || 0) + ' ' + esc(o.give && o.give.res) + ' for ' + (Number(o.want && o.want.n) || 0) + ' ' + esc(o.want && o.want.res) + '</span><button class="btn sm gold" data-oid="' + esc(o.offerId) + '">ACCEPT</button></div>';
    }).join('') : '<div class="dim">No bargains open. Proclaim yours above.</div>';
    offers.querySelectorAll('button[data-oid]').forEach(function (b) {
      b.onclick = function () { S.socket.emit('trade_accept', { offerId: b.getAttribute('data-oid') }); };
    });
    body.querySelector('#tc-offer').onclick = function () {
      var give = { res: body.querySelector('#tc-g-res').value, n: parseInt(body.querySelector('#tc-g-n').value, 10) || 0 };
      var want = { res: body.querySelector('#tc-w-res').value, n: parseInt(body.querySelector('#tc-w-n').value, 10) || 0 };
      if (give.res === want.res) { setStatus('A trade needs two different goods'); return; }
      if (!(give.n > 0) || !(want.n > 0)) { setStatus('Both sides need an amount'); return; }
      S.socket.emit('trade_offer', { give: give, want: want });
      setStatus('The bargain is proclaimed across the sea');
    };
    body.querySelector('#tc-tclose').onclick = closeDialog;
  }

  function showTradeOffer(o) {
    S.openOffers = S.openOffers || [];
    S.openOffers = S.openOffers.filter(function (x) { return x.seat !== o.seat; });
    S.openOffers.push(o);
    if (S.openOffers.length > 4) S.openOffers.shift();
    pushChat('<b>TRADE</b> ' + esc(o.name) + ' offers ' + o.give.n + ' ' + esc(o.give.res) + ' for ' + o.want.n + ' ' + esc(o.want.res), 'sys');
    toast(o.name + ' proclaims a bargain — TRADE to see it');
    if (S.panel === 'trade') render();
  }

  // ---- diplomacy modal ---------------------------------------------------
  function renderDiplo(body) {
    var others = (S.standings || []).filter(function (p) { return p.seat !== S.seat; });
    if (!others.length) { body.innerHTML = '<div class="dim">You alone rule these seas.</div><div class="row" style="margin-top:10px"><button class="btn ghost sm" id="tc-dclose">Close</button></div>'; body.querySelector('#tc-dclose').onclick = closeDialog; return; }
    var away = attacksBlocked();
    var rows = others.map(function (p) {
      var rel = relOf(S.seat, p.seat);
      var mirror = mirroredSeat() === p.seat;
      var btns = '';
      if (rel === 'neutral') btns += '<button class="btn sm" data-a="ally" data-s="' + p.seat + '">PROPOSE ALLIANCE</button> ';
      if (rel === 'neutral' || rel === 'war') btns += '<button class="btn sm war" data-a="war" data-s="' + p.seat + '">DECLARE WAR</button> ';
      if (rel === 'allied') btns += '<button class="btn sm war" data-a="betray" data-s="' + p.seat + '" title="Break the alliance, steal their gold, and fall upon them">BETRAY</button> ';
      if (rel === 'war') btns += '<button class="btn sm" data-a="peace" data-s="' + p.seat + '">SUE FOR PEACE</button> ';
      if (rel === 'war') btns += '<button class="btn sm gold" data-a="raid" data-s="' + p.seat + '">CROWN RAID</button>';
      return '<div style="padding:8px 4px;border-bottom:1px solid #92b2d433">' +
        '<div class="row" style="justify-content:space-between"><b style="font-size:11.5px">' + esc(p.name) + (mirror ? ' <span title="mirrored in your world" style="color:#84c4ff">\u2694</span>' : '') + '</b><span class="relchip ' + rel + '">' + rel.toUpperCase() + '</span></div>' +
        '<div class="dim" style="margin:3px 0 6px">power ' + (p.power || 0) + ' \u00b7 ' + (p.soldiers || 0) + ' soldiers \u00b7 ' + (p.gold || 0) + ' gold' + (p.online === false ? ' \u00b7 <span style="color:#ffb35e">AWAY</span>' : '') + '</div>' +
        '<div class="row" style="flex-wrap:wrap;gap:5px">' + btns + '</div></div>';
    }).join('');
    body.innerHTML = rows +
      (away ? '<div class="dim" style="margin-top:8px;color:#ffb35e">Your rival is away — wars, betrayals and raids wait for their return. Armies already sailing stand in place on their isle and strike the moment they return.</div>' : '') +
      '<div class="dim" style="margin-top:10px">ALLIANCE — no raids between you, trade flows warm.<br>BETRAY — shatter the pact, plunder 15% of their gold, war begins.<br>CROWN RAID — 3-minute cooldown, needs 6+ soldiers and a declared war.</div>' +
      '<div class="row" style="margin-top:12px"><button class="btn ghost sm" id="tc-dclose">Close</button></div>';
    body.querySelectorAll('button[data-a]').forEach(function (b) {
      b.onclick = function () {
        var a = b.getAttribute('data-a');
        var s = parseInt(b.getAttribute('data-s'), 10);
        if ((a === 'raid' || a === 'war' || a === 'betray') && attacksBlocked()) {
          toast('Your rival is away from the seas — the swords rest until they return');
          return;
        }
        if (a === 'raid') { raidPrompt(s); return; }
        if (a === 'betray' && !window.confirm('Betray ' + playerName(s) + '? The alliance shatters, you plunder their gold, and war begins.')) return;
        S.socket.emit('diplo', { action: a, target: s });
      };
    });
    body.querySelector('#tc-dclose').onclick = closeDialog;
  }

  function raidPrompt(seat) {
    var me = (S.standings || []).find(function (p) { return p.seat === S.seat; }) || { soldiers: 0 };
    var max = Math.max(6, Math.min(24, me.soldiers || 0));
    var n = window.prompt('Crown raid on ' + playerName(seat) + ' — soldiers to send (6-' + max + '). More soldiers, richer plunder:', String(max));
    if (n === null) return;
    n = Math.max(6, Math.min(max, parseInt(n, 10) || 6));
    S.socket.emit('raid', { target: seat, soldiers: n });
  }

  function showDiploRequest(d) {
    askBox({
      title: 'Envoys arrive',
      html: '<b>' + esc(d.fromName) + '</b> proposes ' + (d.kind === 'ally' ? 'an <b style="color:#9fe6a0">ALLIANCE</b>' : '<b style="color:#5ee9b5">PEACE</b>') + '.',
      yes: 'Accept', no: 'Refuse', timeout: 25000,
      onYes: function () { if (S.socket) S.socket.emit('diplo_respond', { kind: d.kind, from: d.from, accept: true }); },
      onNo: function () { if (S.socket) S.socket.emit('diplo_respond', { kind: d.kind, from: d.from, accept: false }); },
    });
  }

  // ---- gate seal button --------------------------------------------------
  var lastGateId = null;
  function watchSelection() {
    var gp = S.gp || (window.__engine && window.__engine.getGameplay());
    if (!gp || !gp.selection) { hideGateBtn(); return; }
    var sel = gp.selection;
    var b = null;
    if (sel && sel.kind === 'building') b = gp.sim && gp.sim.buildings.get(sel.id);
    if (!b || (b.type !== 'gate' && b.type !== 'gatehouse')) { hideGateBtn(); return; }
    if (b.id !== lastGateId || document.getElementById('tc-ol-gate') === null) {
      lastGateId = b.id;
      showGateBtn(b);
    } else {
      updateGateBtn(b);
    }
  }
  function hideGateBtn() {
    lastGateId = null;
    var e = document.getElementById('tc-ol-gate');
    if (e) e.remove();
  }
  function showGateBtn(b) {
    hideGateBtn();
    var btn = el('button', 'btn gold gatebtn');
    btn.id = 'tc-ol-gate';
    btn.style.pointerEvents = 'auto';
    root().appendChild(btn);
    btn.onclick = function () {
      var gp = S.gp || (window.__engine && window.__engine.getGameplay());
      if (!gp) return;
      gp.toggleGate(b.id);
      setTimeout(function () { updateGateBtn(b); }, 120);
    };
    updateGateBtn(b);
  }
  function updateGateBtn(b) {
    var btn = document.getElementById('tc-ol-gate');
    if (!btn) return;
    var sealed = b.gateOpen === false;
    btn.textContent = sealed ? '\u2694 OPEN THE GATE' : '\u2694 SEAL THE GATE';
    btn.title = sealed ? 'Raise the portcullis — traffic flows' : 'Drop the portcullis — nothing passes without a breach';
  }

  // ---- friends -----------------------------------------------------------
  function friendsKey() { return LS_FRIENDS + myPid(); }
  function loadFriends() {
    S.friends = safe(function () { return JSON.parse(lsGet(friendsKey(), '[]')) || []; }) || [];
  }
  function saveFriends() { lsSet(friendsKey(), JSON.stringify(S.friends || [])); }
  function findFriend(code) {
    code = String(code).toUpperCase();
    var list = S.friends || [];
    for (var i = 0; i < list.length; i++) if (list[i].code === code) return list[i];
    return null;
  }
  function addFriendEntry(code, name, handle) {
    code = String(code).toUpperCase();
    S.friends = (S.friends || []).filter(function (f) { return f.code !== code; });
    S.friends.push({ code: code, name: String(name || 'Monarch').slice(0, 18), handle: handle ? String(handle).slice(0, 16) : null, addedAt: Date.now() });
    S.friends.sort(function (a, b) { return String(a.name).toLowerCase() < String(b.name).toLowerCase() ? -1 : 1; });
    saveFriends();
  }
  function removeFriend(code) {
    code = String(code).toUpperCase();
    S.friends = (S.friends || []).filter(function (f) { return f.code !== code; });
    delete S.friendStatus[code];
    saveFriends();
    render();
  }
  function probeFriendsThrottled() {
    // the gate must exceed a failed probe's whole voyage (whois dial + pid
    // dial, ~12s): a gate equal to the duration made each conclusion's
    // re-render launch the next probe instantly, spinning forever and
    // stomping the 'offline' verdict the moment it landed
    if (Date.now() - (S._lastProbe || 0) < 18000) return;
    S._lastProbe = Date.now();
    probeFriends();
  }
  var friendReqPendings = {};
  // [TC v5.1] the court accepts two knocks: a realm code, or an @handle.
  function addFriendByCode(input) {
    var raw = String(input || '').trim();
    var isHandle = raw.charAt(0) === '@' || (raw && raw.toLowerCase() === raw && !/^[A-Z0-9]{4,8}$/.test(raw.toUpperCase()) && normHandle(raw) === raw.toLowerCase());
    if (isHandle) {
      var h = normHandle(raw.charAt(0) === '@' ? raw.slice(1) : raw);
      if (!handleOk(h)) { setStatus('Handles are 3-16 letters, numbers or _ \u2014 and start with a letter'); return; }
      if (identity() && identity().handle === h) { setStatus('That is your own handle'); return; }
      setStatus('Seeking @' + h + ' across the sea...');
      askWhois(h, function (d) {
        if (!d || !d.code) { setStatus('No monarch answers to @' + h + ' \u2014 they must have the game open'); render(); return; }
        if (d.code === myPid()) { setStatus('That is your own handle'); return; }
        if (findFriend(d.code)) { setStatus('@' + h + ' is already among your friends'); return; }
        addFriendByCode(d.code);
      });
      return;
    }
    var code = raw.toUpperCase();
    if (code.length < 4) { setStatus('Enter their @handle or 6-letter realm code'); return; }
    if (code === myPid()) { setStatus('That is your own realm code'); return; }
    if (findFriend(code)) { setStatus(code + ' is already among your friends'); return; }
    S.friendStatus[code] = 'calling';
    setStatus('Sailing to ' + code + '...');
    render();
    dialCode(code, function (ch, why) {
      if (!ch) {
        S.friendStatus[code] = 'offline';
        setStatus('No realm answers to ' + code + ' \u2014 friends must be added while both games are open');
        render();
        return;
      }
      var settled = false;
      var pend = {
        ch: ch,
        settle: function (d) {
          settled = true;
          delete friendReqPendings[code];
          if (d && d.accept) {
            addFriendEntry(code, d.name || 'Monarch', d.handle || null);
            S.friendStatus[code] = 'online';
            setStatus(code + ' is now your friend');
            toast('A friend is made \u2014 ' + (d.name || code));
          } else {
            S.friendStatus[code] = 'online';
            setStatus(code + ' declined the friendship');
          }
          render();
        },
      };
      friendReqPendings[code] = pend;
      sendEnv(ch, { t: 'friend_req', d: { code: myPid(), name: S.name || 'Monarch', handle: S.handle || null } });
      setTimeout(function () {
        safe(function () { (window.__tcFrLog = window.__tcFrLog || []).push({ at: Math.round(Date.now() / 100) / 10, sweep: true, code: code, stillPend: friendReqPendings[code] === pend, settled: settled }); });
        if (friendReqPendings[code] === pend) {
          delete friendReqPendings[code];
          if (!settled && !findFriend(code)) {
            S.friendStatus[code] = 'offline';
            setStatus(code + ' did not answer \u2014 try again later');
            render();
          }
        }
        if (!ch.__tcBound) safe(function () { setTimeout(function () { if (ch.alive) ch.close(); }, 1500); });
      }, 40000);
    }, 8000);
  }
  function handleFriendReq(ch, d) {
    var code = String(d.code || ch.code || '').toUpperCase();
    if (!code || code === myPid()) return;
    // [v5.9.36] a barred monarch never knocks twice: no askbox, no reply
    if (isBanned(code)) {
      sendEnv(ch, { t: 'friend_reply', d: { accept: false, banned: true } });
      if (!ch.__tcBound) safe(function () { setTimeout(function () { if (ch.alive) ch.close(); }, 500); });
      return;
    }
    var name = String(d.name || 'Monarch').slice(0, 18);
    var fhandle = d.handle ? String(d.handle).slice(0, 16) : null;
    if (findFriend(code)) {
      sendEnv(ch, { t: 'friend_reply', d: { accept: true, code: myPid(), name: S.name || 'Monarch', handle: S.handle || null } });
      if (!ch.__tcBound) safe(function () { setTimeout(function () { if (ch.alive) ch.close(); }, 1500); });
      return;
    }
    var accept = function () {
      addFriendEntry(code, name, fhandle);
      sendEnv(ch, { t: 'friend_reply', d: { accept: true, code: myPid(), name: S.name || 'Monarch', handle: S.handle || null } });
      toast('A friend is made \u2014 ' + name);
      render();
    };
    var decline = function () {
      sendEnv(ch, { t: 'friend_reply', d: { accept: false } });
      if (!ch.__tcBound) safe(function () { setTimeout(function () { if (ch.alive) ch.close(); }, 1200); });
    };
    if (S.debug.autoAcceptInvites) { accept(); return; }
    askBox({
      title: 'A hand across the sea',
      html: '<b>' + esc(name) + '</b> (<span style="letter-spacing:.2em;color:#84c4ff">' + esc(code) + '</span>) asks to be your friend.<br><span class="dim">Friends can call each other to new worlds. Nothing else changes \u2014 and you can remove them any time.</span>',
      yes: 'ACCEPT', no: 'NOT NOW', timeout: 40000,
      // [TC v5.1] never displaced: a re-sent request (their first sail was
      // lost in a storm) must not decline the one already on the table
      critical: true,
      onYes: accept, onNo: decline,
    });
  }
  function handleFriendReply(ch, d) {
    var pend = friendReqPendings[ch.code];
    safe(function () { (window.__tcFrLog = window.__tcFrLog || []).push({ at: Math.round(Date.now() / 100) / 10, code: ch.code, found: !!pend, accept: !!(d && d.accept) }); });
    if (pend && pend.settle) pend.settle(d || {});
  }
  function probeFriends() {
    (S.friends || []).forEach(function (f) {
      if (S.friendStatus[f.code] === 'calling') return;
      // re-probing a dimmed friend stays quiet: 'offline' holds until they
      // answer again — the light must not blink amber every re-check
      if (S.friendStatus[f.code] !== 'offline') S.friendStatus[f.code] = 'calling';
      // [TC v5.1] the handle beacon first: it shines whenever they play,
      // and it heals a friend who had to mint a new realm code (a fresh
      // install) — the handle still finds them.
      var byHandle = f.handle ? function (done) {
        askWhois(f.handle, function (d) {
          safe(function () { (window.__tcProbeLog = window.__tcProbeLog || []).push({ at: Math.round(Date.now() / 100) / 10, whois: f.handle, got: !!(d && d.code) }); });
          if (d && d.code && d.code !== myPid()) {
            if (d.code !== f.code) { f.code = d.code; saveFriends(); }
            if (d.name) f.name = String(d.name).slice(0, 18);
            S.friendStatus[f.code] = 'online';
            if (S.panel === 'friends' || S.panel === 'room') render();
            done(true);
          } else { done(false); }
        });
      } : function (done) { done(false); };
      byHandle(function (found) {
        if (found) return;
        safe(function () { (window.__tcProbeLog = window.__tcProbeLog || []).push({ at: Math.round(Date.now() / 100) / 10, dialPid: f.code }); });
        dialCode(f.code, function (ch) {
          safe(function () { (window.__tcProbeLog = window.__tcProbeLog || []).push({ at: Math.round(Date.now() / 100) / 10, pidResult: ch ? 'online' : 'offline' }); });
          if (ch) {
            S.friendStatus[f.code] = 'online';
            sendEnv(ch, { t: 'presence' });
            if (!ch.__tcBound) safe(function () { setTimeout(function () { if (ch.alive) ch.close(); }, 2500); });
          } else {
            S.friendStatus[f.code] = 'offline';
          }
          if (S.panel === 'friends' || S.panel === 'room') render();
        }, 6000);
      });
    });
  }
  function inviteFriendToNewWorld(code, options) {
    if (isBanned(code)) { setStatus('That monarch is barred from your court — lift the ban in FRIENDS first'); return; }
    var f = findFriend(code);
    if (!f) { setStatus('That monarch is not among your friends'); return; }
    if (S.hosting) { setStatus('You are already hosting a realm'); openDialog('room'); return; }
    if (S.phase === 'live') { setStatus('Leave this battle first'); return; }
    var opts = normalizeOptions(options || S._friendOpts || null);
    S._friendOpts = opts;
    var battleId = randCode(4);
    while (findRecord(battleId)) battleId = randCode(4);
    var server = new RoomServer(battleId, null);
    server.state.options = opts;
    server.state.targetPower = opts.targetPower;
    startHosting(server, null);
    openDialog('room');
    setStatus('Calling ' + f.name + ' to the new world...');
    inviteCodeToBattle(f.code, battleId, opts, true);
  }
  function inviteCodeToBattle(code, battleId, options, fresh) {
    dialCode(code, function (ch) {
      if (!ch) {
        setStatus('No realm answers to ' + code + ' \u2014 they must have the game open');
        render();
        return;
      }
      sendEnv(ch, {
        t: 'invite',
        d: {
          battleId: battleId, hostName: S.name || 'A monarch', hostHandle: S.handle || null, hostCode: myPid(),
          fresh: !!fresh, options: options || null,
          hostSeat: S.seat != null ? S.seat : 0,
          epoch: (S.server && S.server.state && S.server.state.epoch) || S.epoch || 1,
        },
      });
      setTimeout(function () {
        if (ch.alive && !ch.__tcBound) safe(function () { ch.close(); });
      }, 40000);
    }, 8000);
  }

  // ---- quick match: lobby rendezvous, no server of ours --------------------
  var lobbyCtx = null;   // {role:'host'|'member', slot, peer?, queue:[], ch?, lastPong}
  function lobbySlotCode(i) { return 'LOBBY-SLOT-' + i; }
  function startQuickMatch() {
    if (S.seeking) return;
    if (S.hosting) { setStatus('You are already hosting a realm'); openDialog('room'); return; }
    if (S.phase === 'live') { setStatus('Leave this battle first'); return; }
    S.seeking = true;
    S._quickPaired = false;
    S.quickStatus = 'seeking the seas...';
    render();
    tryJoinLobbies(0);
  }
  function tryJoinLobbies(slot) {
    if (!S.seeking) return;
    if (slot >= LOBBY_SLOTS) { claimALobby(0); return; }
    // loopback hellos answer in milliseconds; a peer dial needs real seconds
    // [QA cloud run] 1.5s only worked on fast home ICE — a distant link
    // (TURN relay, far coast) can take 15s+ to open a data channel, so the
    // scan gave up on live lobbies and two lonely hosts never met. Real
    // scans now wait for a real handshake; loopback keeps its snap.
    var scanMs = (window.__tcNetForce === 'loopback') ? 600 : 9000;
    dialCode(lobbySlotCode(slot), function (ch) {
      if (!S.seeking) return;
      if (ch) { becomeLobbyMember(ch, slot); return; }
      tryJoinLobbies(slot + 1);
    }, scanMs);
  }
  function claimALobby(slot) {
    if (!S.seeking) return;
    if (slot >= LOBBY_SLOTS) {
      S.quickStatus = 'the seas are crowded \u2014 press SEEK again in a moment';
      S.seeking = false;
      render();
      return;
    }
    var code = lobbySlotCode(slot);
    if (window.__tcNetForce === 'loopback') {
      // loopback claim: probe the alias first, then register it. A rival who
      // claimed in the same breath is settled by the pid law inside the
      // first sweep (see becomeLobbyHost) - never by a blind self-demote.
      dialCode(code, function (ch) {
        if (!S.seeking) return;
        if (ch) { becomeLobbyMember(ch, slot); return; }
        loopNet.registerAlias(code);
        becomeLobbyHost(slot, null);
      }, 700);
      return;
    }
    // peer claim: a second Peer instance wearing the lobby id; a taken id
    // means someone else hosts that slot \u2014 try the next
    safe(function () {
      var lp = new Peer(peerIdFor(code), { debug: 0, config: ICE });
      var settled = false;
      var to = setTimeout(function () {
        if (settled) return;
        settled = true;
        safe(function () { lp.destroy(); });
        claimALobby(slot + 1);
      }, 9000);
      lp.on('open', function () {
        if (settled) { safe(function () { lp.destroy(); }); return; }
        settled = true; clearTimeout(to);
        becomeLobbyHost(slot, lp);
      });
      lp.on('error', function (err) {
        if (settled) return;
        settled = true; clearTimeout(to);
        safe(function () { lp.destroy(); });
        if (err && err.type === 'unavailable-id') { claimALobby(slot + 1); return; }
        S.quickStatus = 'the signalling cloud is unreachable right now';
        S.seeking = false;
        render();
      });
    });
  }
  function becomeLobbyMember(ch, slot) {
    if (lobbyCtx) {
      if (!ch.__tcBound) safe(function () { ch.close(); });
      return;
    }
    stopQuickMatchLobbyPing();
    lobbyCtx = { role: 'member', slot: slot, ch: ch, lastPong: Date.now() };
    S.quickStatus = 'a lobby answers \u2014 waiting for a rival...';
    sendEnv(ch, { t: 'lobby_join', d: { code: myPid(), name: S.name || 'Monarch' } });
    ch.onclose = function () {
      if (lobbyCtx && lobbyCtx.role === 'member' && lobbyCtx.ch === ch) {
        lobbyCtx = null;
        stopQuickMatchLobbyPing();
        if (S.seeking && !S._quickPaired) {
          S.quickStatus = 'the lobby fell \u2014 seeking again...';
          render();
          setTimeout(function () { if (S.seeking && !S._quickPaired) tryJoinLobbies(0); }, 1200);
        }
      }
    };
    S.timers.lobbyPing = setInterval(function () {
      if (!lobbyCtx || lobbyCtx.role !== 'member') { stopQuickMatchLobbyPing(); return; }
      if (Date.now() - lobbyCtx.lastPong > 15000) {
        safe(function () { if (lobbyCtx.ch && lobbyCtx.ch.alive) lobbyCtx.ch.close(); });
        return;
      }
      if (lobbyCtx.ch && lobbyCtx.ch.alive) sendEnv(lobbyCtx.ch, { t: 'lobby_ping' });
    }, 5000);
    render();
  }
  function handleLobbyClientEnvelope(ch, env) {
    var d = env.d || {};
    if (env.t === 'lobby_pong' || env.t === 'lobby_ok') {
      // loopback re-keys reply channels by sender pid \u2014 track by role
      if (lobbyCtx && lobbyCtx.role === 'member') lobbyCtx.lastPong = Date.now();
      return;
    }
    if (env.t === 'lobby_match') {
      if (!d.partnerCode || S._quickPaired) return;
      S._quickPaired = true;
      var partner = String(d.partnerCode).toUpperCase();
      var pname = d.partnerName || 'A rival';
      var opts = normalizeOptions(d.options || QUICK_OPTIONS);
      stopQuickMatch(false);
      toast('A rival answers from the seas \u2014 ' + pname);
      if (partner && myPid() < partner) {
        hostCreateRealm(opts);
        openDialog('room');
        setStatus(pname + ' sails to meet you \u2014 press BEGIN when they arrive');
      } else if (partner) {
        S.quickStatus = 'sailing to ' + pname + '...';
        render();
        setStatus('Sailing to ' + pname + '...');
        setTimeout(function () { joinRealm(partner, null); }, 1600);
      }
      return;
    }
    if (env.t === 'lobby_busy') {
      if (lobbyCtx && lobbyCtx.ch === ch) safe(function () { ch.close(); });
    }
  }
  function becomeLobbyHost(slot, lobbyPeer) {
    if (!S.seeking || S._quickPaired) {
      if (lobbyPeer) safe(function () { lobbyPeer.destroy(); });
      if (window.__tcNetForce === 'loopback') loopNet.releaseAlias(lobbySlotCode(slot));
      return;
    }
    lobbyCtx = { role: 'host', slot: slot, peer: lobbyPeer || null, queue: [{ code: myPid(), name: S.name || 'Monarch', ch: null, self: true }] };
    S.quickStatus = 'you keep a lobby \u2014 waiting for a rival...';
    if (lobbyPeer) {
      lobbyPeer.on('connection', function (conn) {
        var code = String(conn.peer || '').replace(PEER_PREFIX, '').toUpperCase();
        conn.on('open', function () {
          var ch = new Channel({
            code: code, outgoing: false, raw: conn,
            send: function (o) { safe(function () { conn.send(o); }); },
            close: function () { safe(function () { conn.close(); }); },
          });
          ch.onmessage = function (m) { handleLobbyEnvelope(ch, m); };
          conn.on('data', function (dat) { ch.lastRx = Date.now(); if (ch.onmessage) ch.onmessage(dat); });
          conn.on('close', function () { ch.close(); });
          conn.on('error', function () { ch.close(); });
          ch.onclose = function () { dropLobbyMember(ch); };
        });
        conn.on('error', function () {});
      });
    }
    // [TC v5.1] a lonely host sweeps the lobbies - its own slot first in
    // loopback, where two pages can claim one alias at once. Every meeting
    // is settled by the pid law, so a slot can never be left ownerless.
    if (S.timers.lobbyScan) clearInterval(S.timers.lobbyScan);
    S.timers.lobbyScan = setInterval(lobbySweep, 9000);
    setTimeout(lobbySweep, 1200);   // settle a simultaneous claim fast
    render();
  }
  // [TC v5.1] 'who holds this lobby?' - one probe in flight at a time,
  // nonce matched, because loopback re-keys reply channels by sender pid.
  var probeWaiter = null, probeSeq = 0;
  function probeLobbySlot(code, cb) {
    if (probeWaiter) { cb(null, null); return; }
    var n = ++probeSeq;
    var loop = (window.__tcNetForce === 'loopback');
    // [QA cloud run] same slow-ICE lesson as the lobby scan: the probe dial
    // and its reply window must outlast a TURN-relayed handshake, or every
    // probe of a LIVE lobby reads "empty" and hosts never fold together.
    var probeDialMs = loop ? 2200 : 12000;
    var probeReplyMs = loop ? 2600 : 8000;
    dialCode(code, function (ch) {
      if (!ch) { cb(null, null); return; }
      var to = setTimeout(function () {
        if (probeWaiter && probeWaiter.n === n) probeWaiter = null;
        safe(function () { if (ch.alive) ch.close(); });
        cb(null, null);
      }, probeReplyMs);
      probeWaiter = { n: n, cb: cb, to: to };
      sendEnv(ch, { t: 'lobby_probe', d: { code: myPid(), n: n } });
    }, probeDialMs);
  }
  function lobbySweep() {
    if (!lobbyCtx || lobbyCtx.role !== 'host' || !S.seeking || S._quickPaired) return;
    if ((lobbyCtx.queue || []).length > 1) return;   // a pairing is in motion
    if (S._lobbySweeping) return;
    S._lobbySweeping = true;
    sweepSlot(0);
  }
  function sweepSlot(slot) {
    if (!lobbyCtx || lobbyCtx.role !== 'host' || !S.seeking || S._quickPaired ||
        (lobbyCtx.queue || []).length > 1) { S._lobbySweeping = false; return; }
    if (slot >= LOBBY_SLOTS) { S._lobbySweeping = false; return; }
    // a peer claim is atomic on the signalling cloud - our own slot cannot
    // have a co-owner; a loopback alias can (two near-simultaneous claims)
    if (slot === lobbyCtx.slot && window.__tcNetForce !== 'loopback') { sweepSlot(slot + 1); return; }
    var code = lobbySlotCode(slot);
    probeLobbySlot(code, function (info, replyCh) {
      if (!lobbyCtx || lobbyCtx.role !== 'host' || !S.seeking || S._quickPaired) { S._lobbySweeping = false; return; }
      if (!info) { sweepSlot(slot + 1); return; }
      var theirs = String(info.code || '').toUpperCase();
      if (theirs && theirs < myPid()) {
        // they keep the lobby - we fold into it as a member
        teardownLobbyHost();
        S._lobbySweeping = false;
        dialCode(code, function (ch) {
          if (!ch) return;               // the lobby fell; the next sweep retries
          becomeLobbyMember(ch, slot);
        }, (window.__tcNetForce === 'loopback') ? 2200 : 12000);
        return;
      }
      // we are the smaller (or the answer was blank) - keep ours; their own
      // sweep will fold them in
      if (replyCh && !replyCh.__tcBound) safe(function () { replyCh.close(); });
      sweepSlot(slot + 1);
    });
  }
  function teardownLobbyHost() {
    if (!lobbyCtx) return;
    if (lobbyCtx.role !== 'host') { lobbyCtx = null; return; }
    var lc = lobbyCtx;
    safe(function () {
      (lc.queue || []).forEach(function (q) {
        if (q && q.ch && q.ch.alive) { sendEnv(q.ch, { t: 'lobby_busy' }); safe(function () { q.ch.close(); }); }
      });
    });
    if (lc.peer) safe(function () { lc.peer.destroy(); });
    if (window.__tcNetForce === 'loopback') loopNet.releaseAlias(lobbySlotCode(lc.slot));
    if (S.timers.lobbyScan) { clearInterval(S.timers.lobbyScan); S.timers.lobbyScan = null; }
    if (probeWaiter) { clearTimeout(probeWaiter.to); probeWaiter = null; }
    S._lobbySweeping = false;
    lobbyCtx = null;
  }
  function dropLobbyMember(ch) {
    if (!lobbyCtx || lobbyCtx.role !== 'host') return;
    lobbyCtx.queue = (lobbyCtx.queue || []).filter(function (q) { return q.ch !== ch; });
  }
  function handleLobbyEnvelope(ch, env) {
    if (!env || env.v !== NET_VERSION || !lobbyCtx || lobbyCtx.role !== 'host') return;
    var d = env.d || {};
    if (env.t === 'lobby_probe') {
      // [TC v5.1] pid law: the smaller code keeps the lobby - both sides of
      // a simultaneous claim reach the same verdict without another word.
      sendEnv(ch, { t: 'lobby_hosted_by', d: { code: myPid(), n: (d && d.n) || 0 } });
      return;
    }
    if (env.t === 'lobby_join') {
      var code = String(d.code || ch.code || '').toUpperCase();
      var name = String(d.name || 'Monarch').slice(0, 18);
      if (!code || code === myPid()) return;
      lobbyCtx.queue = (lobbyCtx.queue || []).filter(function (q) { return q.code !== code; });
      lobbyCtx.queue.push({ code: code, name: name, ch: ch, self: false });
      sendEnv(ch, { t: 'lobby_ok', d: { pos: lobbyCtx.queue.length } });
      tryPairLobby();
      return;
    }
    if (env.t === 'lobby_ping') { sendEnv(ch, { t: 'lobby_pong' }); return; }
    if (env.t === 'lobby_leave') { dropLobbyMember(ch); return; }
  }
  function tryPairLobby() {
    if (!lobbyCtx || lobbyCtx.role !== 'host') return;
    var q = lobbyCtx.queue || [];
    while (q.length >= 2) {
      var a = q.shift(), b = q.shift();
      if (a.self && b.self) continue;
      if (a.self || b.self) {
        var member = a.self ? b : a;
        var self = a.self ? a : b;
        beginQuickWith(member, self);
      } else {
        sendEnv(a.ch, { t: 'lobby_match', d: { partnerCode: b.code, partnerName: b.name, options: QUICK_OPTIONS } });
        sendEnv(b.ch, { t: 'lobby_match', d: { partnerCode: a.code, partnerName: a.name, options: QUICK_OPTIONS } });
        safe(function () {
          setTimeout(function () {
            if (a.ch && a.ch.alive) a.ch.close();
            if (b.ch && b.ch.alive) b.ch.close();
          }, 2500);
        });
      }
    }
    if (lobbyCtx && lobbyCtx.role === 'host') lobbyCtx.queue = q;
  }
  function beginQuickWith(member, selfInfo) {
    // the lobby host itself pairs with a waiting member \u2014 and the SAME
    // law decides who hosts the duel: the smaller realm code hosts, so both
    // sides reach the very same conclusion without another word.
    sendEnv(member.ch, { t: 'lobby_match', d: { partnerCode: selfInfo.code, partnerName: selfInfo.name, options: QUICK_OPTIONS } });
    S._quickPaired = true;
    S.seeking = false;
    teardownLobbyHost();
    if (selfInfo.code < member.code) {
      hostCreateRealm(QUICK_OPTIONS);
      openDialog('room');
      setStatus(member.name + ' sails to meet you \u2014 press BEGIN when they arrive');
    } else {
      setStatus('Sailing to ' + member.name + '...');
      setTimeout(function () { joinRealm(member.code, null); }, 2200);
    }
    render();
  }
  function stopQuickMatchLobbyPing() {
    if (S.timers.lobbyPing) { clearInterval(S.timers.lobbyPing); S.timers.lobbyPing = null; }
  }
  function stopQuickMatch(statusMsg) {
    stopQuickMatchLobbyPing();
    if (probeWaiter) { clearTimeout(probeWaiter.to); probeWaiter = null; }
    S._lobbySweeping = false;
    if (lobbyCtx) {
      if (lobbyCtx.role === 'member' && lobbyCtx.ch && lobbyCtx.ch.alive) {
        sendEnv(lobbyCtx.ch, { t: 'lobby_leave' });
        safe(function () { lobbyCtx.ch.close(); });
      } else if (lobbyCtx.role === 'host') {
        teardownLobbyHost();
      }
      lobbyCtx = null;
    }
    S.seeking = false;
    S.quickStatus = '';
    if (statusMsg) setStatus(statusMsg);
    render();
  }

  // ---- leave / render dispatcher -----------------------------------------
  function leaveRoom() {
    if (S.seeking || lobbyCtx) stopQuickMatch(false);
    safe(function () { window.__tcCloud && window.__tcCloud.leftRoom(); });
    if (S.phase === 'live' && !S.ended) { onlineLeave(); return; }
    if (S.socket && S.socket.connected) { try { S.socket.emit('room_leave'); } catch (e) {} }
    stopMatchLoops();
    if (S.hosting && S.server && S.server.kickAll) safe(function () { S.server.kickAll('left the lobby'); });
    dropHosting();
    S.socket = null;
    S.phase = 'idle';
    S.room = null; S.standings = []; S.relations = {}; S.mirrorOf = {}; S.chat = [];
    S.crownSeat = null; S.ended = false; S.openOffers = null;
    S.seat = null; S.battleId = null; S.speedCurrent = null; S.liveSeed = null;
    S.epoch = null; S.forging = false; S._carryRaids = null;
    hideAway(); hideGrace();
    closeDialog();
    render();
    toast('You leave the online realm — the sea keeps no score now');
  }

  function render() {
    injectMenuButton();
    injectMenuLegal();
    renderDialog();
    renderRail();
    renderChat();
    renderFriendsPanel();   // [v5.9.36] the drawer + launcher stay in step
    renderFriendBtn();
  }

  // ---- ESC handling (overlay panels own their Escape) --------------------
  window.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var ask = document.getElementById('tc-ol-ask');
    if (ask && ask.__tcFinish) { ask.__tcFinish(false); e.stopImmediatePropagation(); e.preventDefault(); return; }
    if (friendDmOpen) { friendDmOpen = null; renderFriendsPanel(); e.stopImmediatePropagation(); e.preventDefault(); return; }   // [v5.9.36]
    if (friendPanelOpen) { toggleFriendsPanel(false); e.stopImmediatePropagation(); e.preventDefault(); return; }                // [v5.9.36]
    if (S.chatOpen) { toggleChat(); e.stopImmediatePropagation(); e.preventDefault(); return; }
    if (S.panel) { closeDialog(); e.stopImmediatePropagation(); e.preventDefault(); return; }
  }, true);

  // ---- pause-menu "Leave to title" interception (a live leave hands off) ---
  document.addEventListener('click', function (e) {
    var t = e.target;
    var b = t && t.closest ? t.closest('button') : null;
    if (!b) return;
    var txt = (b.textContent || '').toLowerCase();
    if (txt.indexOf('leave to title') >= 0 && S.phase === 'live' && !S.leaving && !S.ended) {
      e.preventDefault();
      e.stopPropagation();
      onlineLeave();
    }
  }, true);

  // ---- page close: save everything we can --------------------------------
  window.addEventListener('pagehide', function () {
    if (S.phase === 'live' && !S.leaving) {
      saveEngineWorld('Online battle ' + (S.battleId || ''));
      saveBattleRecordNow();
      if (S.hosting && S.server) S.server.persist(true);
    }
  });

  // ---- boot ---------------------------------------------------------------
  S.name = safe(function () { return lsGet(nameKey(), '') || ''; }) || '';
  // [TC v5.1] the crown has two names now: wear them (and light the beacon)
  safe(function () {
    var id = identity();
    if (id) { S.name = id.name || S.name; S.handle = id.handle || null; }
  });
  safe(startBeacon);
  // the Royal Court frame scales as one painting on small viewports
  // the gilded build bar (engine DOM) gets its polish the moment we live
  safe(ensureGlobalCss);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { safe(ensureGlobalCss); }, { once: true });
  loadChronicle();
  myPid();
  loadFriends();
  // presence: probe friends while the FRIENDS tab is open
  /* [v7.0.2] the pill's keeper: the zone can change without any online
   * event (hub closed, match left) — the pill re-asks The One Map */
  S.timers.uizone = setInterval(function () {
    safe(function () {
      var ui = window.__tcUI;
      if (!ui) return;
      var inLobby = ui.inLobby();
      if (!inLobby) {
        if (document.getElementById('tc-friendbtn')) renderFriendBtn();
        if (friendPanelOpen) toggleFriendsPanel(false);
      }
    });
  }, 700);
  S.timers.friends = setInterval(function () {
    if ((S.panel === 'friends' || friendPanelOpen) && (S.phase === 'home' || S.phase === 'idle') && !S.seeking) probeFriends();
  }, FRIEND_PROBE_MS);
  // the launcher pill lives on every screen from the first breath
  renderFriendBtn();
  // 1) keep the menu button (and the front-gate legal notice) alive —
  //    React re-renders the lobby, and the SDK may arrive after the menu
  S.timers.inject = setInterval(function () {
    injectMenuButton();
    injectMenuLegal();
  }, 700);
  // Seat the online action on the same render as React's title navigation.
  if (window.MutationObserver) {
    var titleNav = null;
    var titleObserver = new MutationObserver(function () {
      var nav = document.querySelector('nav[aria-label="Main menu"]');
      if (nav === titleNav) return;
      titleNav = nav;
      injectMenuButton();
      injectMenuLegal();
    });
    titleObserver.observe(document.body, { childList: true, subtree: true });
  }
  // [v5.3] THE INSTANT COURT: the portal asked for multiplayer directly
  // (game.isInstantMultiplayer — the Multiplayer landing page). The first
  // monarch becomes the party leader: a new private realm, default laws,
  // joinable at once. One attempt per page load; on itch.io the flag is
  // always false and the title screen behaves exactly as before.
  S.timers.instant = setInterval(function () {
    if (S._instantTried) { clearInterval(S.timers.instant); return; }
    var cloud = window.__tcCloud;
    var instant = cloud && typeof cloud.isInstantMultiplayer === 'function' && cloud.isInstantMultiplayer();
    if (!instant) return;
    var nav = document.querySelector('nav[aria-label="Main menu"]');
    if (!nav) return;                       // menu not yet on stage
    S._instantTried = true;
    clearInterval(S.timers.instant);
    safe(function () {
      openDialog('home');
      if (!S.hosting && S.phase !== 'live' && S.phase !== 'room' && S.phase !== 'joining') {
        hostCreateRealm(null);              // default laws — the leader's private realm
        setStatus('The court convenes at the portal’s word — invite a friend, or BEGIN');
      }
    });
  }, 600);
  // 2) start listening for invites/knocks as soon as the page lives
  var c = carrier();
  if (c === peerNet) {
    setTimeout(function () { safe(function () { peerNet.ensure(); }); }, 1200);
    // our internet came back — if we hold a lonely throne, check whether the
    // battle moved on without us (a newer epoch out there demotes us)
    peerNet.onReopen = function () {
      if (!S.hosting || S.phase !== 'live' || !S.server) return;
      safe(function () {
        (S.server.state.players || []).forEach(function (p) {
          if (p.seat === S.seat || !p.code || p.code === myPid()) return;
          dialCode(p.code, function (ch) {
            if (!ch) return;
            sendEnv(ch, { t: 'knock', d: { battleId: S.server.battleId, code: myPid(), name: S.name || 'Monarch' } });
            setTimeout(function () { if (ch.alive) safe(function () { ch.close(); }); }, 4000);
          }, 6000);
        });
      });
    };
  } else {
    safe(function () { loopNet.ensure(function () {}); });
  }
  // 3) beacon: while we sit at the title with saved battles, knock the old
  //    hosts — if one of them has raised the battle again, the banners call us
  S.timers.beacon = setInterval(function () {
    if (S.debug.noBeacon) return;
    if (S.phase !== 'idle' && S.phase !== 'home') return;
    if (S.hosting) return;
    var recs = battleRecords().filter(function (r) { return r.hostCode && r.hostCode !== myPid() && r.opponents && r.opponents.length; });
    var seen = {};
    recs.forEach(function (rec) {
      if (seen[rec.hostCode]) return;
      seen[rec.hostCode] = true;
      dialCode(rec.hostCode, function (ch) {
        if (!ch) return;
        sendEnv(ch, { t: 'knock', d: { battleId: rec.battleId, code: myPid(), name: S.name || 'Monarch' } });
        setTimeout(function () {
          if (ch.alive) safe(function () { ch.close(); });
        }, 5000);
      }, 8000);
    });
  }, KNOCK_INTERVAL_MS);
  /* ======================================================================
   * [v5.9.36] THE FRIENDS COURT PANEL — a Fortnite-style social drawer.
   *
   * A launcher pill pinned to the top-right corner of EVERY screen (the
   * title menu, the Royal Court hub, live battles). It opens a panel that
   * slides in from the right edge and simply COVERS the right side of the
   * screen: the game behind never shrinks, never reflows, keeps running
   * and keeps receiving input outside the drawer — exactly the feel of a
   * modern lobby social bar. Inside: your friends with live presence,
   * add-by-code, per-friend CHAT (direct messages over the same peer
   * wire, with a compact offline queue), CHALLENGE (invite to a new
   * world), UNFRIEND, and BAN (they can never knock again).
   * ====================================================================== */
  var friendDmChannels = {};     // code -> live Channel for DMs
  var friendDmStore = safe(function () { return JSON.parse(lsGet(LS_DM, '{}')) || {}; }) || {};
  var friendPanelOpen = false;
  var friendDmOpen = null;       // code of the friend whose DM view is open
  var friendUnread = 0;

  function saveDmStore() { safe(function () { lsSet(LS_DM, JSON.stringify(friendDmStore)); }); }
  function dmLog(code) {
    code = String(code).toUpperCase();
    if (!friendDmStore[code]) friendDmStore[code] = [];
    return friendDmStore[code];
  }
  /* ---- the ban list: banned codes cannot friend-req, DM or invite ---- */
  function bansKey() { return LS_BANS; }
  function loadBans() { return safe(function () { return JSON.parse(lsGet(bansKey(), '[]')) || []; }) || []; }
  function saveBans(list) { lsSet(bansKey(), JSON.stringify(list || [])); }
  function isBanned(code) {
    code = String(code || '').toUpperCase();
    return loadBans().some(function (b) { return b.code === code; });
  }
  function addBan(code, name) {
    code = String(code || '').toUpperCase();
    if (!code || code === myPid()) return;
    var bans = loadBans().filter(function (b) { return b.code !== code; });
    bans.push({ code: code, name: name || null, at: Date.now() });
    saveBans(bans);
    // end everything with them at once: friendship, DM wire, records
    removeFriend(code);
    var ch = friendDmChannels[code];
    if (ch) { sendEnv(ch, { t: 'friend_banned', d: { code: myPid(), name: S.name || 'Monarch' } }); delete friendDmChannels[code]; safe(function () { setTimeout(function () { if (ch.alive) ch.close(); }, 600); }); }
    if (friendDmOpen === code) friendDmOpen = null;
    renderFriendsPanel();
    setStatus((name || code) + ' is barred from your court');
    toast((name || code) + ' is barred — they can no longer reach you');
  }
  function removeBan(code) {
    code = String(code || '').toUpperCase();
    saveBans(loadBans().filter(function (b) { return b.code !== code; }));
    renderFriendsPanel();
  }

  /* ---- DM send: reuse a live wire or dial fresh; queue if offline ---- */
  function sendFriendDm(code, text) {
    code = String(code || '').toUpperCase();
    text = String(text || '').trim().slice(0, 300);
    if (!code || !text || isBanned(code)) return;
    var log = dmLog(code);
    log.push({ me: true, t: Date.now(), text: text });
    if (log.length > 120) log.splice(0, log.length - 120);
    saveDmStore();
    renderFriendsPanel();
    var ship = function (ch) {
      sendEnv(ch, { t: 'friend_msg', d: { code: myPid(), name: S.name || 'Monarch', text: text, at: Date.now() } });
    };
    var ch = friendDmChannels[code];
    if (ch && ch.alive) { ship(ch); return; }
    dialCode(code, function (ch2) {
      if (!ch2) {                   // they are not online: the word waits
        var q = dmLog(code);
        q.push({ sys: true, t: Date.now(), text: 'not delivered — ' + (findFriend(code) ? findFriend(code).name : code) + ' is not online' });
        saveDmStore(); renderFriendsPanel();
        return;
      }
      if (isBanned(code)) { safe(function () { if (ch2.alive) ch2.close(); }); return; }
      friendDmChannels[code] = ch2;
      ship(ch2);
    }, 10000);
  }
  function handleFriendMsg(ch, d) {
    var code = String((d && d.code) || ch.code || '').toUpperCase();
    var text = String((d && d.text) || '').slice(0, 300);
    if (!code || code === myPid() || isBanned(code) || !text) {
      // banned senders get silence, not a reply
      if (!ch.__tcBound) safe(function () { setTimeout(function () { if (ch.alive) ch.close(); }, 600); });
      return;
    }
    // remember the wire so replies ride it without a fresh dial
    friendDmChannels[code] = ch;
    var log = dmLog(code);
    log.push({ me: false, t: Date.now(), text: text, name: String((d && d.name) || 'Monarch').slice(0, 18) });
    if (log.length > 120) log.splice(0, log.length - 120);
    saveDmStore();
    if (friendDmOpen !== code || !friendPanelOpen) {
      friendUnread++;
      toast((d && d.name) || code + ' sends word — FRIENDS to read it');
    }
    renderFriendsPanel();
    renderFriendBtn();
  }

  /* ---- the launcher pill (top-right) — [v7.0.2] THE LOBBY'S OWN ---- */
  function renderFriendBtn() {
    safe(function () { root(); });   // the shared <style> rides inside #tc-online — create it on the pill's first breath, before any dialog
    var old = document.getElementById('tc-friendbtn');
    /* [v7.0.2] THE ONE PLACE: the friends pill belongs to the Royal Court
     * lobby and nowhere else. The title screen, a live world, the crown
     * overlay — none of them are the lobby; the pill stands down so UI
     * is always where its place is (the friends court lives in the lobby,
     * exactly like the friends wing of the hub itself). The One Map
     * (tc_uigate.js) answers the one question; the drawer follows the
     * pill — a lobby left is a drawer closed. */
    /* the pill reads the lobby's own DOM, not the oracle's cache: this
     * runs on every render pass, and a cached zone up to 60ms stale
     * once tore the pill down the very frame the hub was raised */
    var seat = document.getElementById('tc-ol-friends-slot');
    if (!seat) {
      if (old) old.remove();
      if (friendPanelOpen) toggleFriendsPanel(false);   // leaving the lobby closes the drawer
      return;
    }
    if (!old) {
      old = el('button', 'tc-friendbtn');
      old.id = 'tc-friendbtn';
      old.type = 'button';
      old.setAttribute('aria-label', 'Friends');
      old.onclick = function () { toggleFriendsPanel(); };
    }
    if (old.parentElement !== seat) seat.appendChild(old);
    var online = Object.keys(S.friendStatus || {}).filter(function (k) { return S.friendStatus[k] === 'online'; }).length;
    old.innerHTML = '<span class="fbico"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg></span>' +
      '<span>FRIENDS</span>' +
      (friendUnread > 0
        ? '<span class="fbcount hot">' + (friendUnread > 9 ? '9+' : friendUnread) + '</span>'
        : (online > 0 ? '<span class="fbcount">' + online + '</span>' : ''));
    old.classList.remove('hiding');
  }
  function toggleFriendsPanel(force) {
    var want = (force != null) ? force : !friendPanelOpen;
    if (want === friendPanelOpen) { renderFriendsPanel(); return; }
    friendPanelOpen = want;
    if (want) {
      friendUnread = 0;
      probeFriendsThrottled();
      renderFriendsPanel();
      safe(function () { var b = document.getElementById('tc-friendbtn'); if (b) b.focus && b.blur(); });
    } else {
      friendDmOpen = null;
      var scrim = document.getElementById('tc-frscrim');
      var panel = document.getElementById('tc-frpanel');
      var dm = document.getElementById('tc-frdm');
      if (scrim) { scrim.classList.remove('on'); setTimeout(function () { if (scrim.parentNode && !friendPanelOpen) scrim.remove(); }, 320); }
      if (panel) { panel.classList.remove('on'); setTimeout(function () { if (panel.parentNode && !friendPanelOpen) panel.remove(); }, 420); }
      if (dm) { dm.classList.remove('on'); setTimeout(function () { if (dm.parentNode && !friendPanelOpen) dm.remove(); }, 380); }
      // tell live DM partners we closed the door
      Object.keys(friendDmChannels).forEach(function (k) {
        var ch = friendDmChannels[k];
        sendEnv(ch, { t: 'friend_bye', d: { code: myPid() } });
        safe(function () { setTimeout(function () { if (ch.alive && friendDmChannels[k] !== ch) ch.close(); }, 600); });
      });
    }
  }
  function escTime(ts) {
    var d = new Date(ts || Date.now());
    return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }
  function renderFriendsPanel() {
    renderFriendBtn();
    var scrim = document.getElementById('tc-frscrim');
    var panel = document.getElementById('tc-frpanel');
    if (!friendPanelOpen) return;
    if (!scrim) {
      scrim = el('div', 'tc-frscrim');
      scrim.id = 'tc-frscrim';
      scrim.onclick = function () { toggleFriendsPanel(false); };
      document.body.appendChild(scrim);
      // double-raf: the element must exist before the class flips, or the
      // transition never runs (the classic slide-in trap)
      requestAnimationFrame(function () { requestAnimationFrame(function () { scrim.classList.add('on'); }); });
    }
    if (!panel) {
      panel = el('div', 'tc-frpanel');
      panel.id = 'tc-frpanel';
      document.body.appendChild(panel);
      requestAnimationFrame(function () { requestAnimationFrame(function () { panel.classList.add('on'); }); });
    }
    var dm = document.getElementById('tc-frdm');
    if (friendDmOpen && !dm) {
      dm = el('div', 'tc-frdm');
      dm.id = 'tc-frdm';
      document.body.appendChild(dm);
      requestAnimationFrame(function () { requestAnimationFrame(function () { dm.classList.add('on'); }); });
    }
    if (!friendDmOpen && dm) {
      dm.classList.remove('on');
      var dmEl = dm;
      setTimeout(function () { if (dmEl.parentNode && !friendDmOpen) dmEl.remove(); }, 380);
    }
    if (friendDmOpen) { renderDmView(dm); return; }

    var friends = S.friends || [];
    var bans = loadBans();
    var cards = friends.map(function (f, i) {
      var st = S.friendStatus[f.code] || '';
      var dot = st === 'online' ? 'on' : st === 'calling' ? 'calling' : '';
      var label = st === 'online' ? 'online now' : st === 'calling' ? 'calling\u2026' : 'offline';
      var unreadN = 0; // unread per friend: any inbound after last open
      return '<div class="frcard" style="animation-delay:' + (i * 40) + 'ms">' + crestSvg(f.code, 34) +
        '<div class="frmeta" data-open="' + esc(f.code) + '" style="cursor:pointer">' +
        '<div class="frname">' + esc(f.name) + (f.handle ? '<span class="fh">@' + esc(f.handle) + '</span>' : '') + '</div>' +
        '<div class="frst"><span class="dot ' + dot + '"></span><span>' + label + '</span><span>\u00b7</span><span>' + esc(f.code) + '</span></div></div>' +
        '<div class="fracts">' +
        '<button class="btn sm ghost" data-chat="' + esc(f.code) + '" title="Open chat">CHAT</button>' +
        (st === 'online' ? '<button class="btn sm gold" data-inv2="' + esc(f.code) + '" title="Invite to a new world">DUEL</button>' : '') +
        '<button class="btn sm ghost" data-un="' + esc(f.code) + '" title="Unfriend">\u2715</button>' +
        '</div></div>';
    }).join('');
    panel.innerHTML =
      '<div class="frhead">' +
      '<div><h3>FRIENDS</h3><div class="frsub">YOUR COURT ACROSS THE SEAS</div></div>' +
      '<button class="frclose" id="tc-frclose" aria-label="Close friends panel">\u2715</button></div>' +
      '<div class="frbody">' +
      '<div class="fradd"><input id="tc-fraddcode" maxlength="18" placeholder="@handle or FRIEND\u2019S CODE" spellcheck="false"><button class="btn" id="tc-fradd">ADD</button></div>' +
      (friends.length
        ? '<div class="frsec">YOUR FRIENDS \u00b7 ' + friends.length + '</div>' + cards
        : '<div class="frempty"><svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg><br>No friends yet \u2014 add them by their @handle or realm code.<br>Both games must be open for the light to shine.</div>') +
      (bans.length
        ? '<div class="frsec" style="margin-top:16px">BARRED FROM YOUR COURT \u00b7 ' + bans.length + '</div>' +
          bans.map(function (b) {
            return '<div class="frcard" style="opacity:.62"><div class="frmeta"><div class="frname">' + esc(b.name || b.code) + '</div><div class="frst"><span class="dot"></span><span>cannot knock or write</span></div></div>' +
              '<div class="fracts"><button class="btn sm ghost" data-unban="' + esc(b.code) + '" title="Lift the ban">LIFT</button></div></div>';
          }).join('')
        : '') +
      '</div>' +
      '<div class="frfoot"><span>YOUR CODE <b>' + esc(myPid()) + '</b></span><span>' + (S.handle ? '@' + esc(S.handle) : 'no @handle yet') + '</span></div>';

    panel.querySelector('#tc-frclose').onclick = function () { toggleFriendsPanel(false); };
    var addBtn = panel.querySelector('#tc-fradd');
    var addIn = panel.querySelector('#tc-fraddcode');
    addBtn.onclick = function () { addFriendByCode(addIn.value); addIn.value = ''; };
    if (addIn) {
      addIn.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { addBtn.click(); }
        e.stopPropagation();
      });
    }
    panel.querySelectorAll('button[data-chat]').forEach(function (b) {
      b.onclick = function () { friendDmOpen = b.getAttribute('data-chat'); friendUnread = 0; renderFriendsPanel(); };
    });
    panel.querySelectorAll('.frmeta[data-open]').forEach(function (m) {
      m.onclick = function () { friendDmOpen = m.getAttribute('data-open'); renderFriendsPanel(); };
    });
    panel.querySelectorAll('button[data-inv2]').forEach(function (b) {
      b.onclick = function () {
        var code = b.getAttribute('data-inv2');
        toggleFriendsPanel(false);
        inviteFriendToNewWorld(code, normalizeOptions(S._friendOpts || {}));
      };
    });
    panel.querySelectorAll('button[data-un]').forEach(function (b) {
      b.onclick = function () {
        var code = b.getAttribute('data-un');
        var f = findFriend(code);
        // tell them first (best effort), then end it here
        var ch = friendDmChannels[code];
        if (ch && ch.alive) {
          sendEnv(ch, { t: 'friend_removed', d: { code: myPid(), name: S.name || 'Monarch' } });
          delete friendDmChannels[code];
          safe(function () { setTimeout(function () { if (ch.alive) ch.close(); }, 600); });
        } else {
          dialCode(code, function (ch2) {
            if (!ch2) return;
            sendEnv(ch2, { t: 'friend_removed', d: { code: myPid(), name: S.name || 'Monarch' } });
            safe(function () { setTimeout(function () { if (ch2.alive) ch2.close(); }, 800); });
          }, 6000);
        }
        removeFriend(code);
        if (friendDmOpen === code) friendDmOpen = null;
        toast((f ? f.name : code) + ' is no longer your friend');
        renderFriendsPanel();
      };
    });
    panel.querySelectorAll('button[data-unban]').forEach(function (b) {
      b.onclick = function () { removeBan(b.getAttribute('data-unban')); toast('The ban is lifted'); };
    });
  }
  function renderDmView(dm) {
    if (!dm) return;
    var code = friendDmOpen;
    var f = findFriend(code);
    var log = dmLog(code);
    var st = S.friendStatus[code] || '';
    var label = st === 'online' ? 'online now' : st === 'calling' ? 'calling\u2026' : 'offline';
    var bubbles = log.slice(-60).map(function (m) {
      if (m.sys) return '<div class="dmsys">' + esc(m.text) + '</div>';
      return '<div class="dmb ' + (m.me ? 'me' : 'them') + '">' + esc(m.text) + '<span class="dmt">' + escTime(m.t) + (m.me ? ' \u00b7 sent' : '') + '</span></div>';
    }).join('');
    dm.innerHTML =
      '<div class="dmhead">' + crestSvg(code, 34) +
      '<div style="flex:1;min-width:0"><div class="frname">' + esc(f ? f.name : code) + (f && f.handle ? '<span class="fh" style="color:#84c4ff;font-size:10px;margin-left:5px">@' + esc(f.handle) + '</span>' : '') + '</div>' +
      '<div class="frst"><span>' + label + '</span><span>\u00b7</span><span>' + esc(code) + '</span></div></div>' +
      '<button class="frclose" id="tc-dmback" title="Back to friends">\u2039</button></div>' +
      '<div class="dmbody" id="tc-dmbody">' + (log.length ? bubbles : '<div class="dmempty">No words yet.<br>Say hello across the sea.</div>') + '</div>' +
      '<div class="dmfoot"><input id="tc-dminput" maxlength="300" placeholder="Write across the sea..." autocomplete="off"><button class="btn gold" id="tc-dmsend">SEND</button></div>';
    dm.querySelector('#tc-dmback').onclick = function () { friendDmOpen = null; renderFriendsPanel(); };
    var input = dm.querySelector('#tc-dminput');
    var send = function () { var v = input.value; if (!v.trim()) return; input.value = ''; sendFriendDm(code, v); };
    dm.querySelector('#tc-dmsend').onclick = send;
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { send(); }
      e.stopPropagation();
    });
    var body = dm.querySelector('#tc-dmbody');
    if (body) body.scrollTop = body.scrollHeight;
    setTimeout(function () { safe(function () { input.focus(); }); }, 240);
  }

  // 4) expose for tests and curious monarchs
  window.TCOnline = {
    version: VERSION,
    state: S,
    open: function (tab) { openDialog(tab || 'home'); },
    openTab: function (tab) { openDialog(tab); },
    leave: leaveRoom,
    debug: S.debug,
    pid: function () { return myPid(); },
    identity: function () { var id = identity(); return id ? { name: id.name, handle: id.handle } : null; },
    beacon: function () { return beacon ? { handle: beacon.handle, live: !!beacon.live } : null; },
    battles: battleRecords,
    hostCreate: hostCreateRealm,
    join: joinRealm,
    resume: function (battleId) { var r = findRecord(battleId); if (r) resumeBattle(r); },
    secondMonarch: becomeSecondMonarch,
    quitToTitle: quitToTitle,
    friends: function () { return (S.friends || []).slice(); },
    /* [v5.9.36] the friends side panel */
    friendsPanel: function (open) { toggleFriendsPanel(open != null ? !!open : undefined); },
    friendsPanelOpen: function () { return !!friendPanelOpen; },
    openDm: function (code) { friendDmOpen = String(code).toUpperCase(); toggleFriendsPanel(true); },
    dmLog: function (code) { return (friendDmStore[String(code).toUpperCase()] || []).slice(); },
    sendDm: function (code, text) { sendFriendDm(code, text); },
    bans: function () { return loadBans().slice(); },
    ban: function (code, name) { addBan(code, name); },
    unban: function (code) { removeBan(code); },
    friendUnread: function () { return friendUnread; },
    addFriend: addFriendByCode,
    removeFriend: removeFriend,
    inviteFriend: function (code, options) { inviteFriendToNewWorld(String(code).toUpperCase(), options); },
    quickMatch: startQuickMatch,
    cancelQuick: function () { stopQuickMatch('cancelled'); },
    options: function () { return S.options ? JSON.parse(JSON.stringify(S.options)) : null; },
    laws: function () { return S.server && S.server.state ? JSON.parse(JSON.stringify(S.server.state.options || {})) : null; },
    chatCatalog: function () { return QCHAT.slice(); },
    sendQuick: function (id) { sendQuickChat(id); },
    /* [v5.9.32] the portal's word on chat (relayed by tc_cloud from
     * game.settings.disableChat): setPortalChat(false) closes the court */
    setPortalChat: function (live) { return setPortalChat(live); },
    portalChatOff: function () { return !!S.portalChatOff; },
    chatLive: function () { return chatLive(); },
    /* [v5.3] THE OPEN DOOR: the portal's join surface */
    __tcOnPortalJoin: __tcOnPortalJoin,
    copyInviteLink: copyInviteLink,
    reportRoom: function () { reportRoom('api'); },
    pendingInvite: function () {
      var cloud = window.__tcCloud;
      return cloud && typeof cloud.takePendingInvite === 'function'
        ? cloud.takePendingInvite() : null;
    },
    lobby: function () { return lobbyCtx ? { role: lobbyCtx.role, slot: lobbyCtx.slot, queue: (lobbyCtx.queue || []).length } : null; },
    net: function () {
      var c = carrier();
      var out = { status: c.status || 'loopback', channels: {} };
      Object.keys(c.channels || {}).forEach(function (k) {
        out.channels[k] = { alive: c.channels[k].alive, outgoing: c.channels[k].outgoing };
      });
      return out;
    },
    msgLog: function () { return S.msgLog.slice(-25); },
  };
})();
