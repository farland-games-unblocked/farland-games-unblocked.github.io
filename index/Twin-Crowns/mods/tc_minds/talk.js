/* =========================================================================
 * TWIN CROWNS - THE MINDS                                       talk.js v1.0
 * =========================================================================
 * A conversation is an exchange in order: a greeting, a reply, the matter
 * worth talking about, a word on where each is going next, and a farewell.
 * The matter comes from what the two of them actually know:
 *   - NEWS one knows and the other does not (a new bakery on the east side,
 *     a house grown a floor, a newcomer, the stores running low, the season)
 *     - the listener learns it, and may pass it on to the next person;
 *   - ASKING AFTER someone the speaker likes, whom the other has just seen;
 *   - a SHARED WORRY (hungry, idle because the store is full, worn out);
 *   - their WORK, the CROWN, or the time of day.
 * How they say it follows their temperament and how they feel about each
 * other; whether it went well changes how they feel about each other.
 * ========================================================================= */
(function () {
  'use strict';
  var M = window.__tcMinds = window.__tcMinds || {};
  M.LINE = 2.5;                                     /* seconds a line is spoken for */

  function f(p) { return M.first(p.name); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function lower(s) { s = String(s || ''); return s.charAt(0).toLowerCase() + s.slice(1); }

  function greet(sim, a, b, like) {
    var t = M.trait(a), part = M.part(sim), n = f(b), r = M.hash(a.id + Math.floor(sim.time / 50));
    if (like >= 5) return M.pick([n + '! Just the person I hoped to see.', 'There you are, ' + n + '.', n + ', my friend!'], r);
    if (like <= -2) return M.pick(['Oh. ' + n + '.', n + '. Again.'], r);
    if (t === 'shy') return 'Oh — hello, ' + n + '.';
    if (t === 'gruff') return n + '.';
    if (t === 'cheerful') return n + '! Good ' + (part === 'night' ? 'evening' : part) + ' to you!';
    if (part === 'night') return M.hour(sim) < 5 && M.hour(sim) >= 3 ? 'Up early, ' + n + '?' : 'Still up, ' + n + '?';
    return M.pick(['Good ' + part + ', ' + n + '.', cap(part) + ', ' + n + '.'], r);
  }
  function answer(sim, b, a, like) {
    var t = M.trait(b), n = f(a), r = M.hash(b.id + Math.floor(sim.time / 50));
    if (like <= -2) return M.pick(['What do you want?', 'Make it quick.'], r);
    if (t === 'gruff') return M.pick(['Hm. ' + n + '.', 'Aye.'], r);
    if (t === 'shy') return 'Hello, ' + n + '...';
    if (t === 'cheerful') return n + '! Lovely to see you.';
    if (like >= 5) return 'Always good to see you, ' + n + '.';
    return M.pick(['Good to see you, ' + n + '.', 'Hello, ' + n + '.'], r);
  }

  /* telling a piece of news, and how the other takes it */
  function tell(sim, k, teller, hearer) {
    var where = k.x != null ? M.where(sim, k.x, k.z, hearer) : '', heard = k.from && k.from !== 'saw' ? k.from : null;
    var lead = heard ? M.first(heard) + ' tells me ' : '';
    switch (k.k) {
      case 'built': return heard ? lead + 'there is a new ' + M.label(k.type) + ' ' + where + '.' : 'Have you seen the new ' + M.label(k.type) + ' ' + where + '?';
      case 'grown': return heard ? lead + 'a house ' + where + ' has raised a new floor.' : 'A house ' + where + ' has raised a new floor. They must be doing well.';
      case 'settler': return heard ? lead + 'a newcomer has come — ' + M.first(k.name) + '.' : 'Did you hear? A newcomer arrived — ' + M.first(k.name) + '.';
      case 'food': return heard ? lead + 'the stores are running low.' : 'They say the food stores are running low.';
      case 'full': return heard ? lead + 'the storehouses are full to the rafters.' : 'The storehouses are full to the rafters.';
      case 'era': return 'The crown says the realm has grown greater.';
      case 'household': return 'Another family has set up house in town.';
      case 'season': return cap(k.season) + ' is upon us.';
    }
    return 'Have you heard the news?';
  }
  var REACT = {
    built: { bakery: 'Fresh bread close by, at last.', tavern: 'A tavern! Now that is good news.', well: 'Water close at hand — good.', chapel: 'Somewhere to say a prayer.', church: 'Somewhere to say a prayer.', market: 'More stalls, more trade.', house: 'New neighbours, then.', farm: 'More bread for all of us.', blacksmith: 'Good tools at last.' },
    season: { spring: 'The fields will want sowing.', summer: 'Hot work in the fields, then.', autumn: 'Harvest time — every hand is needed.', winter: 'Keep warm, friend.' }
  };
  function react(sim, k, hearer) {
    var t = M.trait(hearer), r = M.hash(hearer.id + k.id);
    if (k.k === 'built' && REACT.built[k.type] && t !== 'gruff') return REACT.built[k.type];
    if (k.k === 'season') return REACT.season[k.season] || 'So it is.';
    if (k.k === 'food') return t === 'gruff' ? 'I knew it. Tighten your belt.' : 'Then I had better not waste a crumb.';
    if (k.k === 'full') return 'So that is why there is nothing for me to carry.';
    if (k.k === 'settler') return t === 'shy' ? 'I hope they are kind.' : 'I will go and say hello.';
    if (k.k === 'grown') return t === 'gruff' ? 'Must be nice.' : 'Good for them.';
    if (t === 'gruff') return M.pick(['Hmph. More noise.', 'If you say so.'], r);
    if (t === 'gossip') return M.pick(['No! Tell me everything.', 'Really? I must go and see.'], r);
    if (t === 'shy') return 'Oh... I had not heard.';
    if (t === 'dreamer') return 'I would love to see it.';
    if (t === 'hardworking') return 'Good. We needed that.';
    return 'Well I never!';
  }

  /* what to talk about: what they know, whom they know, what troubles them */
  function matter(sim, a, b) {
    var ma = M.mind(a), mb = M.mind(b), out = null, la = a.tcLife, lb = b.tcLife;
    function news(from, to, mf, mt) {
      var best = null;
      for (var id in mf.know) {
        var k = mf.know[id];
        if (mt.know[id] || !M.fresh(sim, k) || (k.told || 0) > 4) continue;
        if (k.kd !== -1 && k.kd !== to.kingdomId) continue;
        var score = (k.from === 'saw' ? 2 : 1) + (k.k === 'built' ? 1.5 : k.k === 'food' ? 2 : 0) - (sim.time - k.t) / M.DAY;
        if (!best || score > best.s) best = { s: score, k: k };
      }
      return best && best.k;
    }
    /* 1. news, from whoever has it (a gossip always does) */
    var na = news(a, b, ma, mb), nb = news(b, a, mb, ma);
    /* news wins most talks, not all of them (a gossip can hardly hold it in) */
    var keen = M.trait(a) === 'gossip' || M.trait(b) === 'gossip' ? 0.9 : 0.62;
    if ((na || nb) && (M.hash(a.id + b.id + Math.floor(sim.time)) % 100) / 100 < keen) {
      var teller = na ? a : b, hearer = na ? b : a, k = na || nb;
      return { topic: 'news', label: k.k === 'built' ? 'the new ' + M.label(k.type) : k.k === 'settler' ? 'the newcomer' : k.k === 'season' ? 'the ' + k.season : 'the news',
        lines: [{ who: teller.id, text: tell(sim, k, teller, hearer), teach: k.id, to: hearer.id }, { who: hearer.id, text: react(sim, k, hearer) }], good: 1 };
    }
    /* 2. asking after someone the speaker likes, whom the other has seen lately */
    for (var pid in ma.likes) {
      if (ma.likes[pid] < 2 || pid === b.id) continue;
      var s = mb.seen[pid];
      if (s && sim.time - s.t < 40 && (!ma.seen[pid] || ma.seen[pid].t < s.t)) {
        var doing = lower(s.task || 'about town').replace(/talking with ([a-z]+)[^.,]*/i, function (m0, nm) { return nm.toLowerCase() === M.first(a.name).toLowerCase() ? 'talking with you' : 'talking with ' + nm.charAt(0).toUpperCase() + nm.slice(1); }),
          at = !s.at ? '' : s.at === 'house' ? ' near the houses' : ' at the ' + s.at;
        return { topic: 'friends', label: M.first(s.name),
          lines: [{ who: a.id, text: 'Have you seen ' + M.first(s.name) + ' today?' }, { who: b.id, text: 'Aye — just now' + at + ', ' + doing + '.', share: { id: pid, rec: s }, to: a.id }], good: 1 };
      }
    }
    /* 3. a worry they share */
    var blocked = /full|exhausted/i.test(a.task || '');
    if (la.hunger > 62 && lb.hunger > 55) return { topic: 'food', label: 'supper', lines: [{ who: a.id, text: 'My belly is growling.' }, { who: b.id, text: 'Mine too. Supper cannot come soon enough.' }], good: 1 };
    if (blocked) return { topic: 'work', label: 'the full stores', lines: [{ who: a.id, text: /exhausted/i.test(a.task) ? 'My seam is worked out. Nothing to dig.' : 'Nothing to carry — the store is full again.' }, { who: b.id, text: M.trait(b) === 'gruff' ? 'Then the crown should build another.' : 'Rest while you can, then.' }], good: 1 };
    if (la.energy < 30) return { topic: 'rest', label: 'being tired', lines: [{ who: a.id, text: 'I am worn to the bone.' }, { who: b.id, text: 'Sit a while on the bench. The work will keep.' }], good: 1 };
    /* 4. work, or the crown, or the weather */
    var r = M.hash(a.id + b.id + Math.floor(sim.time / 30)) % 3;
    var wp = b.jobId && sim.buildings.get(b.jobId);
    if (r === 0 && wp) {
      var moodB = lb.mood || 60, t = M.trait(b);
      var reply = t === 'hardworking' ? 'Never better — plenty to do.' : moodB < 40 ? 'Do not ask.' : moodB > 72 ? 'Busy, but it is honest work.' : 'Same as ever.';
      return { topic: 'work', label: 'work', lines: [{ who: a.id, text: 'How goes it at the ' + M.label(wp.type) + '?' }, { who: b.id, text: reply }], good: moodB < 40 ? 0 : 1 };
    }
    if (r === 1) {
      var cb = (lb.mood || 60) - 55, ca = (la.mood || 60) - 55, agree = (ca >= 0) === (cb >= 0);
      return { topic: 'crown', label: 'the crown', lines: [{ who: a.id, text: ca >= 0 ? 'The keep looks after us well enough.' : 'Taxes, and more taxes.' }, { who: b.id, text: agree ? (cb >= 0 ? 'Aye, long may the crown reign.' : 'True enough, sadly.') : (cb >= 0 ? 'Come now, it is not so bad.' : 'Easy for you to say.') }], good: agree ? 1 : -1 };
    }
    var part = M.part(sim), season = (M.town(sim).season || '');
    var sky = season === 'winter' ? 'Bitter cold today.' : season === 'summer' ? 'Warm one today.' : 'Fine ' + (part === 'night' ? 'night' : part) + ', is it not?';
    return { topic: 'weather', label: 'the weather', lines: [{ who: a.id, text: sky }, { who: b.id, text: M.trait(b) === 'gruff' ? 'It will turn. It always does.' : 'Let us hope it holds.' }], good: 1 };
  }

  /* where each is going next, from their own plans (brain.js) */
  function plans(sim, a, b) {
    var mb = M.mind(b), pb = mb.plan;
    if (!pb || sim.time - (mb.planAt || 0) > 25) return [];                   /* only a plan made just now is worth telling */
    return [{ who: a.id, text: 'Where are you off to now?' }, { who: b.id, text: pb }];
  }
  function farewell(sim, a, b, like) {
    var r = M.hash(a.id + Math.floor(sim.time / 60));
    var x = like >= 5 ? M.pick(['Come by for supper sometime.', 'Do not be a stranger, ' + f(b) + '.'], r) : M.pick(['Well, I will let you get on.', 'Back to it, then.'], r);
    var y = M.trait(b) === 'gruff' ? 'Aye.' : like >= 5 ? 'I will, ' + f(a) + '. Take care.' : 'Take care, ' + f(a) + '.';
    return [{ who: a.id, text: x }, { who: b.id, text: y }];
  }

  /* a whole conversation between a (who came over) and b */
  M.converse = function (sim, a, b) {
    M.mind(a); M.mind(b);
    var la = M.likes(a, b.id), lb = M.likes(b, a.id), mt = matter(sim, a, b);
    var lines = [{ who: a.id, text: greet(sim, a, b, la), wave: la > -2 }, { who: b.id, text: answer(sim, b, a, lb) }]
      .concat(mt.lines, M.hash(a.id + sim.time) % 2 ? plans(sim, a, b) : [], farewell(sim, a, b, la));
    return { lines: lines, topic: mt.topic, label: mt.label, good: mt.good, dt: M.LINE, dur: lines.length * M.LINE + 0.3 };
  };
  /* the line being spoken now, and by whom */
  M.lineAt = function (sim, act) {
    if (!act || !act.lines || act.t0 == null) return null;
    var i = Math.floor((sim.time - act.t0) / (act.dt || M.LINE));
    return i >= 0 && i < act.lines.length ? act.lines[i] : null;
  };
  /* when it is over: what was learned, how they feel about each other now */
  M.talkDone = function (sim, a, b, act) {
    if (!act || !act.lines || act.applied) return [];
    act.applied = true;
    var notes = [];
    act.lines.forEach(function (ln) {
      if (ln.teach && ln.to === a.id) {
        var tm = M.mind(b), k = tm && tm.know[ln.teach];
        if (k && M.learn(sim, a, k, b.name)) { k.told = (k.told || 0) + 1; notes.push('Heard about ' + (act.label || 'the news') + ' from ' + M.first(b.name) + '.'); }
      }
      if (ln.share && ln.to === a.id) { var ma = M.mind(a); ma.seen[ln.share.id] = ln.share.rec; }
    });
    var by = act.good > 0 ? 1 : act.good < 0 ? -1 : 0;
    if (M.trait(a) === M.trait(b) && by >= 0) by += 1;
    M.befriend(a, b, by);
    var m = M.mind(a); m.lastTalk = sim.time; m.talked = (m.talked || 0) + 1;
    return notes;
  };
})();
