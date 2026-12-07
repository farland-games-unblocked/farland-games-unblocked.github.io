/* =========================================================================
 * TWIN CROWNS - THE MINDS                                      brain.js v1.0
 * =========================================================================
 * What a villager does with a free moment, weighed like a person would:
 *   company (how long since they talked to anyone; a friend they like, seen
 *   nearby lately), curiosity (a new building they have only heard about),
 *   hunger (the market or the bakery), the hour (the tavern at dusk, the
 *   well in the morning, the chapel), tiredness (a bench), or simply a walk
 *   to somewhere in town they like. Temperament tilts every weight: a gossip
 *   seeks company, the shy sit apart, a dreamer wanders to look at things,
 *   the hard-working keep their breaks short.
 * Places LEARN: a place that gave them what they went for is liked more and
 * chosen again; a place they have just been loses its pull for a while.
 * The choice becomes a plan they can say aloud ("To see the new bakery on
 * the east side.") - and then do.
 * ========================================================================= */
(function () {
  'use strict';
  var M = window.__tcMinds = window.__tcMinds || {};
  var BIAS = {
    gossip: { talk: 1.5, friend: 1.3, curious: 1.4, tavern: 1.3, walk: 0.9, bench: 0.7 },
    shy: { talk: 0.55, friend: 0.9, curious: 0.9, tavern: 0.5, walk: 1.1, bench: 1.5 },
    dreamer: { talk: 0.9, friend: 1, curious: 1.6, tavern: 0.9, walk: 1.5, bench: 1.1 },
    gruff: { talk: 0.7, friend: 0.8, curious: 0.7, tavern: 1.4, walk: 0.8, bench: 1.2 },
    cheerful: { talk: 1.3, friend: 1.2, curious: 1.1, tavern: 1.2, walk: 1.1, bench: 0.9 },
    hardworking: { talk: 0.8, friend: 0.9, curious: 0.8, tavern: 0.7, walk: 0.7, bench: 0.8 }
  };
  function placeValue(m, id, sim) {
    var p = m.places[id]; if (!p) return 0.2;                                   /* somewhere new: a little pull */
    var fresh = sim.time - (p.last || -1e9) < 90 ? -0.6 : 0;                     /* just been: go elsewhere */
    return p.v + fresh;
  }
  M.placeDone = function (sim, person, act, reward) {
    var m = M.mind(person); if (!m || !act || !act.place) return;
    var p = m.places[act.place] || (m.places[act.place] = { v: 0.3, n: 0, last: 0 });
    p.v = p.v * 0.75 + reward * 0.25; p.n++; p.last = sim.time;
    var ids = Object.keys(m.places); if (ids.length > 12) { ids.sort(function (a, b) { return m.places[a].last - m.places[b].last; }); delete m.places[ids[0]]; }
  };

  /* the choices, weighed. api: tools from tc_villagers (travel, settle, a chat, a bench) */
  M.choose = function (sim, person, life, api) {
    var m = M.mind(person); if (!m) return false;
    M.sense(sim, person);
    var t = M.trait(person), B = BIAS[t] || BIAS.cheerful, hour = M.hour(sim), r = M.hash(person.id + Math.floor(sim.time / 9)) / 4294967296;
    var social = Math.min(1.6, (sim.time - (m.lastTalk || 0)) / 70), opts = [];
    var add = function (score, kind, fn) { opts.push({ s: score * (0.85 + 0.3 * ((M.hash(kind + person.id + Math.floor(sim.time / 13)) % 100) / 100)), kind: kind, fn: fn }); };
    var free = api.free, home = sim.buildings.get(person.homeId);
    /* company close by */
    var mate = api.closeBy(sim, person, 12);
    if (mate) add((0.45 + social) * B.talk + M.likes(person, mate.id) * 0.08 - (M.likes(person, mate.id) < -1 ? 0.6 : 0), 'talk', function () { return api.chatWith(person, mate); });
    /* a friend seen lately: go and find them */
    var bestF = null, bfs = 0;
    for (var id in m.likes) {
      var like = m.likes[id], s = m.seen[id], o = sim.citizens.get(id);
      if (like < 3 || !s || !o || sim.time - s.t > 90 || !free(o)) continue;
      var d = Math.hypot(o.x - person.x, o.z - person.z); if (d > 45 || d < 3) continue;
      var sc = like * 0.1 + social * 0.8 - d / 90; if (sc > bfs) { bfs = sc; bestF = o; }
    }
    if (bestF) add((0.3 + bfs) * B.friend, 'friend', function () {
      var o = bestF, dd = Math.hypot(person.x - o.x, person.z - o.z) || 1, x = o.x + (person.x - o.x) * 1.15 / dd, z = o.z + (person.z - o.z) * 1.15 / dd;
      m.plan = 'To find ' + M.first(o.name) + '.';
      return api.walkTo(person, x, z, { type: 'visit', peer: o.id, deadline: sim.time + 30, travel: 'Going to find ' + M.first(o.name) });
    });
    /* curiosity: a new building only heard of */
    var cur = null;
    for (var kid in m.know) {
      var k = m.know[kid];
      if (k.k !== 'built' || k.from === 'saw' || k.x == null) continue;
      var dk = Math.hypot(k.x - person.x, k.z - person.z); if (dk > 80) continue;
      if (!cur || dk < cur.d) cur = { k: k, d: dk };
    }
    if (cur) add(0.75 * B.curious + (cur.k.k === 'built' ? 0.2 : 0), 'curious', function () {
      var b = sim.buildings.get(cur.k.b); if (!b) { delete m.know[cur.k.id]; return false; }
      var where = M.where(sim, b.x, b.z, person);
      m.plan = 'To see the new ' + M.label(b.type) + ' ' + where + '.';
      return api.goTo(person, b, { type: 'errand', place: b.id, look: cur.k.id, travel: 'Going to see the new ' + M.label(b.type), doing: 'Looking over the new ' + M.label(b.type), deadline: sim.time + 40 });
    });
    /* places in town: the market or bakery when hungry, the tavern at dusk, the chapel, the well */
    var near = function (types, reach) {
      var best = null, bd = reach;
      sim.buildings.forEach(function (b) { if (b.state !== 'complete' || b.kingdomId !== person.kingdomId || types.indexOf(b.type) < 0) return; var d = Math.hypot(b.x - person.x, b.z - person.z) - placeValue(m, b.id, sim) * 8; if (d < bd) { bd = d; best = b; } });
      return best;
    };
    var go = function (b, plan, travel, doing, kind) {
      return function () { m.plan = plan; return api.goTo(person, b, { type: 'errand', place: b.id, kind: kind, travel: travel, doing: doing, deadline: sim.time + 40 }); };
    };
    if (life.hunger > 48) { var food = near(['bakery', 'market'], 55); if (food) add(life.hunger / 100 * 1.3 + placeValue(m, food.id, sim) * 0.4, 'food', go(food, food.type === 'bakery' ? 'To the bakery, before the bread is gone.' : 'To the market for something to eat.', food.type === 'bakery' ? 'Going for bread' : 'Going to the market', food.type === 'bakery' ? 'Buying a loaf' : 'Haggling at the stalls', 'food')); }
    if (hour >= 17 && hour < 22.5) { var tav = near(['tavern'], 60); if (tav) add((0.75 + placeValue(m, tav.id, sim) * 0.4) * B.tavern, 'tavern', go(tav, 'To the tavern for an ale.', 'Off to the tavern', 'Sharing an ale at the tavern', 'tavern')); }
    if (hour >= 6 && hour < 11) { var well = near(['well'], 45); if (well) add(0.35 + placeValue(m, well.id, sim) * 0.3, 'well', go(well, 'To the well for water.', 'Fetching water', 'Drawing water at the well', 'well')); }
    if ((life.mood || 60) < 45 || life.day % 7 === (life.seed % 7)) { var ch = near(['chapel', 'church'], 60); if (ch) add(0.45 + (60 - (life.mood || 60)) / 80, 'pray', go(ch, 'To the chapel, to say a prayer.', 'Going to pray', 'Praying quietly', 'pray')); }
    /* tired: a bench */
    if (life.energy < 55 || t === 'shy') add((0.25 + (60 - life.energy) / 90) * B.bench, 'bench', function () { m.plan = 'Just a sit-down on the bench.'; return api.sit(person); });
    /* home, at day's end, for the homely */
    if (home && hour >= 19 && (t === 'shy' || t === 'hardworking' || life.energy < 40)) add(0.6, 'home', function () { m.plan = 'Home, to put my feet up.'; return api.goTo(person, home, { type: 'errand', place: home.id, kind: 'home', travel: 'Heading home', doing: 'Resting by the door', deadline: sim.time + 40 }); });
    /* a walk to somewhere in town they like: always on the list, so nobody stands about */
    var spots = [];
    sim.buildings.forEach(function (b) { if (b.state === 'complete' && b.kingdomId === person.kingdomId && /well|market|tavern|chapel|church|bakery|castle|townhall/.test(b.type)) { var d = Math.hypot(b.x - person.x, b.z - person.z); if (d > 10 && d < 45) spots.push(b); } });
    if (spots.length) {
      spots.sort(function (a, b) { return placeValue(m, b.id, sim) - placeValue(m, a.id, sim); });
      var spot = spots[Math.floor(r * Math.min(3, spots.length))];
      add(0.38 * B.walk, 'walk', go(spot, 'Just a walk down to the ' + M.label(spot.type) + '.', 'Walking to the ' + M.label(spot.type), 'Taking in the square', 'walk'));
    }
    opts.sort(function (a, b) { return b.s - a.s; });
    for (var i = 0; i < opts.length && i < 3; i++) if (safe(opts[i].fn)) { m.lastChoice = opts[i].kind; m.planAt = sim.time; return true; }
    return false;
  };
  function safe(fn) { try { return !!fn(); } catch (e) { return false; } }

  /* what a place gave them, when they leave it */
  M.errandDone = function (sim, person, life, act) {
    if (!act || act.type !== 'errand') return null;
    var reward = 0.5, note = null;
    if (act.kind === 'food') { reward = life.hunger > 40 ? 1.6 : 0.8; life.hunger = Math.max(0, life.hunger - 25); note = 'Bought something to eat.'; }
    else if (act.kind === 'tavern') { reward = (M.mind(person).lastTalk || 0) > (act.until || 0) - 40 ? 1.4 : 0.6; note = 'Had an ale at the tavern.'; }
    else if (act.kind === 'pray') { reward = 0.9; life.mood = Math.min(100, (life.mood || 60) + 8); note = 'Said a prayer at the chapel.'; }
    else if (act.kind === 'home') { reward = 0.8; life.energy = Math.min(100, life.energy + 8); }
    if (act.look) {
      var m = M.mind(person), k = m.know[act.look];
      if (k) { k.from = 'saw'; k.at = sim.time; reward = 1.2; note = 'Went to see the new ' + M.label(k.type) + ' with their own eyes.'; }
    }
    M.placeDone(sim, person, act, reward);
    M.mind(person).plan = '';
    return note;
  };

  /* a thought that fits the moment: the plan, the news, the worry, the friend */
  M.thought = function (sim, person, life) {
    var m = M.mind(person), task = person.task || '';
    if (/full/i.test(task)) return 'The store is full. Nothing to do but wait.';
    if (/exhausted/i.test(task)) return 'This seam is spent. Where do I dig now?';
    if (life.hunger > 72) return 'So hungry... when is supper?';
    if (life.energy < 25) return 'I could sleep standing up.';
    if (m.plan && sim.time - m.planAt < 40) return m.plan.replace(/^To /, 'Off to ').replace(/^Just /, '');
    var news = null; for (var id in m.know) { var k = m.know[id]; if (k.k === 'built' && M.fresh(sim, k) && (!news || k.at > news.at)) news = k; }
    if (news && news.from !== 'saw') return 'I wonder what the new ' + M.label(news.type) + ' is like.';
    if (news) return 'That new ' + M.label(news.type) + ' looks fine.';
    var best = null; for (var fid in m.likes) if (m.likes[fid] >= 4 && (!best || m.likes[fid] > m.likes[best])) best = fid;
    if (best && m.seen[best]) return 'I should see ' + M.first(m.seen[best].name) + ' later.';
    if ((life.mood || 60) > 74) return M.pick(['What a fine day.', 'Life is good in this town.', 'I feel like singing.'], life.seed + life.day);
    if ((life.mood || 60) < 35) return M.pick(['Nothing goes right today.', 'I need a proper meal and a bed.'], life.seed + life.day);
    return null;
  };
})();
