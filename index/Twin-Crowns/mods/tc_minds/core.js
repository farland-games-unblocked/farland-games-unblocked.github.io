/* =========================================================================
 * TWIN CROWNS - THE MINDS (tc_minds/)                          core.js v1.0
 * =========================================================================
 * Every villager has a mind: what they have SEEN, what they KNOW, whom they
 * LIKE, which places they have come to like, and what they PLAN to do next.
 *
 *   core.js    the shared memory: the town's news (new buildings, a house
 *              grown a floor, settlers, warnings from the realm's own event
 *              log), and each villager's senses - who and what is around
 *              them right now - and their memory of it.
 *   talk.js    conversations as real exchanges built from what the two of
 *              them know: news passes from one to the other (the listener
 *              LEARNS it), they ask after people, agree or grumble.
 *   brain.js   what to do with free time: weighed choices with a place to go
 *              (a friend, a new building they heard of, the market, the
 *              tavern at dusk, a bench, a walk to the square), and learning
 *              from how it went.
 *
 * A mind is plain data inside the villager's own journal (person.tcLife.mind),
 * so it is saved and loaded with the realm. Nothing here moves anyone by
 * itself: tc_villagers.js asks, and walks them with the engine's own paths.
 * ========================================================================= */
(function () {
  'use strict';
  var M = window.__tcMinds = window.__tcMinds || {};
  M.version = '1.0.0';
  M.DAY = 150;

  /* ---- small helpers ---- */
  M.hash = function (s) { var h = 2166136261; s = String(s); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  M.pick = function (list, n) { return list[Math.abs(n | 0) % list.length]; };
  M.first = function (name) { return String(name || '').split(' ')[0]; };
  M.dist = function (a, b) { return Math.hypot(a.x - b.x, a.z - b.z); };
  M.hour = function (sim) { return ((sim.time % M.DAY) / M.DAY * 24 + 6) % 24; };      /* the same clock as the villager panel */
  M.part = function (sim) { var h = M.hour(sim); return h < 5 ? 'night' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : h < 21 ? 'evening' : 'night'; };
  var NAMES = { house: 'house', bakery: 'bakery', tavern: 'tavern', blacksmith: 'smithy', woodcutter: "woodcutter's hut", sawmill: 'sawmill', farm: 'farm',
    orchard: 'orchard', granary: 'granary', warehouse: 'warehouse', stockpile: 'stockpile', chapel: 'chapel', church: 'church', well: 'well', market: 'market',
    quarry: 'quarry', mine: 'mine', barracks: 'barracks', watchtower: 'watchtower', fishing_hut: "fisher's hut", mill: 'mill', windmill: 'windmill', townhall: 'town hall',
    manor: 'manor', townhouse: 'town house', stonecutter: "stonecutter's yard", castle: 'keep' };
  M.label = function (type) { return NAMES[type] || String(type || 'place').replace(/^tc_/, '').replace(/_/g, ' '); };

  /* where something is, the way a villager would say it */
  M.where = function (sim, x, z, listener) {
    var home = listener && sim.buildings.get(listener.homeId);
    if (home && Math.hypot(home.x - x, home.z - z) < 14) return 'on our street';
    var keep = null; sim.buildings.forEach(function (b) { if (!keep && b.type === 'castle' && b.kingdomId === (listener ? listener.kingdomId : 0)) keep = b; });
    if (!keep) return 'in town';
    var dx = x - keep.x, dz = z - keep.z, d = Math.hypot(dx, dz);
    if (d < 16) return 'by the keep';
    if (Math.abs(dx) > Math.abs(dz)) return dx > 0 ? 'on the east side' : 'on the west side';
    return dz > 0 ? 'down the south road' : 'up the north road';
  };

  /* ---- a villager's mind (plain data, saved with the realm) ---- */
  M.mind = function (person) {
    var life = person.tcLife; if (!life) return null;
    var m = life.mind;
    if (!m || m.v !== 1) m = life.mind = { v: 1, know: {}, seen: {}, likes: {}, places: {}, plan: '', planAt: 0, lastTalk: 0, lastSense: 0, crown: 0, talked: 0 };
    return m;
  };
  M.trait = function (person) {
    var life = person.tcLife;
    if (!life.trait) life.trait = ['cheerful', 'gruff', 'gossip', 'shy', 'dreamer', 'hardworking'][(life.seed >>> 3) % 6];
    return life.trait;
  };
  M.likes = function (a, bId) { var m = M.mind(a); return m && m.likes[bId] ? m.likes[bId] : 0; };
  M.befriend = function (a, b, by) {
    var m = M.mind(a); if (!m) return;
    m.likes[b.id] = Math.max(-6, Math.min(12, (m.likes[b.id] || 0) + by));
    var life = a.tcLife; if (!life.friends) life.friends = {};
    var f = life.friends[b.id] || (life.friends[b.id] = { name: b.name, n: 0 });
    f.name = b.name; f.like = m.likes[b.id];
    var ids = Object.keys(m.likes); if (ids.length > 16) { ids.sort(function (x, y) { return Math.abs(m.likes[x]) - Math.abs(m.likes[y]); }); delete m.likes[ids[0]]; }
  };

  /* ---- THE TOWN'S NEWS: what has happened that people could know ---- */
  var TOWN = new WeakMap();
  M.town = function (sim) {
    var T = TOWN.get(sim);
    if (!T) { T = { at: -1e9, seen: new Map(), tiers: new Map(), facts: [], evSeen: 0, primed: false }; TOWN.set(sim, T); }
    if (sim.time - T.at < 3) return T;
    T.at = sim.time;
    /* buildings finished, houses grown a floor */
    sim.buildings.forEach(function (b) {
      if (b.kingdomId !== 0 && b.kingdomId !== 1) return;
      var was = T.seen.get(b.id), tier = b.tier || 0;
      if (b.state === 'complete' && was !== 'complete') {
        T.seen.set(b.id, 'complete');
        if (T.primed && b.type !== 'road' && b.type !== 'stone_wall') M.fact(T, { k: 'built', id: 'built:' + b.id, b: b.id, type: b.type, x: b.x, z: b.z, kd: b.kingdomId, t: sim.time });
      } else if (b.state !== 'complete') T.seen.set(b.id, b.state);
      var tp = T.tiers.get(b.id);
      if (tp !== undefined && tier > tp && b.type === 'house') M.fact(T, { k: 'grown', id: 'grown:' + b.id + ':' + tier, b: b.id, type: b.type, tier: tier, x: b.x, z: b.z, kd: b.kingdomId, t: sim.time });
      T.tiers.set(b.id, tier);
    });
    /* the realm's own event log: settlers, warnings, a new era, the seasons */
    var ev = sim.events || [];
    for (var i = 0; i < ev.length; i++) {
      var e = ev[i]; if (!e || e.id <= T.evSeen) continue;
      T.evSeen = Math.max(T.evSeen, e.id || 0);
      if (!T.primed) continue;
      var msg = String(e.message || '');
      if (e.type === 'settler-arrived') { var nm = msg.split(' has settled')[0]; M.fact(T, { k: 'settler', id: 'settler:' + e.id, name: nm, kd: e.kingdomId, t: e.time }); }
      else if (e.type === 'food-warning' || e.type === 'tcn-fooddays') M.fact(T, { k: 'food', id: 'food:' + Math.floor(e.time / 300), kd: e.kingdomId, t: e.time });
      else if (e.type === 'storage-full') M.fact(T, { k: 'full', id: 'full:' + Math.floor(e.time / 300), kd: e.kingdomId, t: e.time });
      else if (e.type === 'era-reached' || e.type === 'level-up') M.fact(T, { k: 'era', id: 'era:' + e.id, text: msg, kd: e.kingdomId, t: e.time });
      else if (e.type === 'household-formed') M.fact(T, { k: 'household', id: 'house:' + e.id, text: msg, kd: e.kingdomId, t: e.time });
      else if (e.type === 'event') {
        var s = /^(SPRING|SUMMER|AUTUMN|WINTER)/i.exec(msg);
        if (s) { T.season = s[1].toLowerCase(); M.fact(T, { k: 'season', id: 'season:' + e.id, season: T.season, kd: -1, t: e.time }); }
      }
    }
    if (!T.primed) {
      T.primed = true;
      /* what stood before anyone was watching is simply "the town": a little of it is still news */
      sim.buildings.forEach(function (b) { if (b.state === 'complete' && b.type !== 'house' && b.type !== 'castle' && b.type !== 'stone_wall') M.fact(T, { k: 'built', id: 'built:' + b.id, b: b.id, type: b.type, x: b.x, z: b.z, kd: b.kingdomId, t: sim.time - 400 }); });
    }
    return T;
  };
  M.fact = function (T, f) {
    if (T.facts.some(function (q) { return q.id === f.id; })) return;
    T.facts.push(f); if (T.facts.length > 80) T.facts.shift();
  };

  /* ---- LEARNING A FACT: from the eyes, or from someone's mouth ---- */
  M.learn = function (sim, person, f, from) {
    var m = M.mind(person); if (!m || !f) return false;
    var had = m.know[f.id];
    if (had && (had.from === 'saw' || from !== 'saw')) return false;
    var k = {}; for (var key in f) k[key] = f[key];
    k.from = from || 'saw'; k.at = sim.time; k.told = had ? had.told : 0;
    m.know[f.id] = k;
    var ids = Object.keys(m.know);
    if (ids.length > 24) { ids.sort(function (x, y) { return m.know[x].at - m.know[y].at; }); delete m.know[ids[0]]; }
    return true;
  };
  M.knows = function (person, id) { var m = M.mind(person); return !!(m && m.know[id]); };
  M.fresh = function (sim, k) { return sim.time - k.t < M.DAY * 3; };

  /* ---- THE SENSES: every couple of seconds, each villager looks about ---- */
  M.sense = function (sim, person) {
    var m = M.mind(person); if (!m || sim.time - m.lastSense < 2) return;
    m.lastSense = sim.time;
    var T = M.town(sim);
    /* the buildings and happenings in sight, and town-wide news everybody hears soon enough */
    for (var i = 0; i < T.facts.length; i++) {
      var f = T.facts[i];
      if (f.kd !== -1 && f.kd !== person.kingdomId) continue;
      if (f.x != null) { if (Math.hypot(f.x - person.x, f.z - person.z) < 16) M.learn(sim, person, f, 'saw'); }
      else if (f.k === 'season' || ((f.k === 'food' || f.k === 'full') && (M.hash(person.id + f.id) % 3 === 0))) M.learn(sim, person, f, 'saw');
      else if (f.k === 'settler' && M.hash(person.id + f.id) % 4 === 0) M.learn(sim, person, f, 'saw');
    }
    /* the people in sight: who, doing what, where */
    var ids = sim.kingdoms[person.kingdomId] && sim.kingdoms[person.kingdomId].citizens || [];
    var start = (person.tcLife.seed + Math.floor(sim.time)) % Math.max(1, ids.length), n = Math.min(ids.length, 40);
    for (var j = 0; j < n; j++) {
      var o = sim.citizens.get(ids[(start + j) % ids.length]);
      if (!o || o === person) continue;
      var d = Math.hypot(o.x - person.x, o.z - person.z);
      if (d > 11) continue;
      var place = null, best = 18;
      sim.buildings.forEach(function (b) { if (b.state !== 'complete' || b.type === 'road' || b.type === 'stone_wall') return; var dd = Math.hypot(b.x - o.x, b.z - o.z); if (dd < best) { best = dd; place = b; } });
      m.seen[o.id] = { name: o.name, t: sim.time, task: String(o.task || '').slice(0, 60), role: o.role, at: place ? M.label(place.type) : null, x: o.x, z: o.z };
    }
    var sids = Object.keys(m.seen);
    if (sids.length > 14) { sids.sort(function (x, y) { return m.seen[x].t - m.seen[y].t; }); delete m.seen[sids[0]]; }
  };
})();
