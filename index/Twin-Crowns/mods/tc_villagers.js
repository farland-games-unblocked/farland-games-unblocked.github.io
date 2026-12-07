/* Twin Crowns — daily routines and the villager panel. Movement and jobs use the native simulation. */
(() => {
  'use strict';

  const DAY = 150;
  const HISTORY_LIMIT = 18;
  const TARGET = 'tc-life';
  const ACTION = {
    meal: { travel: '', task: 'Eating a meal', duration: 2.6 },
    sleep: { travel: 'Heading home to sleep', task: 'Sleeping at home', duration: 9 },
    visit: { travel: 'Going to see a neighbor', duration: 7.5 },
    errand: { duration: 3.2 }
  };
  const ERRANDS = {
    well: ['Going to the well', 'Drawing water at the well', 'Drew water at the well.'],
    market: ['Going to the market', 'Browsing the market stalls', 'Visited the market.'],
    tavern: ['Going to the tavern', 'Taking a break at the tavern', 'Stopped by the tavern.'],
    chapel: ['Going to the chapel', 'Praying at the chapel', 'Visited the chapel.'],
    church: ['Going to church', 'Praying at the church', 'Visited the church.']
  };
  const WORK_STATES = new Set(['chop', 'mine', 'harvest', 'fish', 'build', 'process', 'patrol']);
  const GOODS = { wood: 'wood', stone: 'stone', food: 'food', bread: 'bread', planks: 'planks',
    cutstone: 'cut stone', tools: 'tools', iron: 'iron', coal: 'coal', gold: 'gold' };

  const dayAt = time => Math.floor(time / DAY);
  const clockAt = time => Math.floor((time % DAY) / DAY * 1440 + 360) % 1440;
  const clampNeed = amount => Math.max(0, Math.min(100, amount));
  const ready = place => place?.state === 'complete';
  const turn = (person, x, z) => { person.heading = Math.atan2(x - person.x, z - person.z); };

  function hash(id) {
    let value = 2166136261;
    for (let i = 0; i < id.length; i++) value = Math.imul(value ^ id.charCodeAt(i), 16777619);
    return value >>> 0;
  }

  /* ---- THE MIND: a temperament, a mood, friends, a thought, and something to talk about ---- */
  const TRAITS = ['cheerful', 'gruff', 'gossip', 'shy', 'dreamer', 'hardworking'];
  const TRAIT_LABEL = { cheerful: 'Cheerful', gruff: 'Gruff', gossip: 'A gossip', shy: 'Shy', dreamer: 'A dreamer', hardworking: 'Hard-working' };
  const pickOf = (list, n) => list[Math.abs(n | 0) % list.length];
  const first = name => String(name || '').split(' ')[0];
  const GREET = { cheerful: ['Good day to you!', 'Well met!'], gruff: ['Hm. You again.', 'Morning.'], gossip: ['Have you heard?', 'Come here, come here!'],
    shy: ['Oh — hello.', '...hello.'], dreamer: ['Ah, a friend!', 'Lovely to see you.'], hardworking: ['Quick word, then.', 'Morning — busy day.'] };
  const TOPICS = {
    weather: { label: 'the weather', lines: [['Fine day for it.', 'Rain by evening, mark me.'], ['Cold wind off the sea.', 'My knees say storm.'], ['Sun on the fields at last.', 'Good for the barley.']] },
    work: { label: 'work', lines: [['Hard going today.', 'It always is.'], ['Nearly done with my lot.', 'Lucky you.'], ['The foreman wants it by dusk.', 'He always does.']] },
    stores: { label: 'the full stores', lines: [['The store is full again.', 'Then we rest, I suppose.'], ['Nowhere to put a thing!', 'They should build another.'], ['I stand about all day.', 'Same here.']] },
    food: { label: 'food', lines: [['I could eat a horse.', 'There is bread at the bakery.'], ['Supper cannot come soon enough.', 'Stew tonight, I hope.'], ['Bread is dear this week.', 'Dearer next week.']] },
    crown: { label: 'the crown', lines: [['They say the crown is pleased.', 'Pleased enough to lower the tithe?'], ['The keep has new banners.', 'And we have new taxes.'], ['Long live the crown!', 'Aye, long may it.']] },
    gossip: { label: 'the neighbours', lines: [['Did you see {who} this morning?', 'Never! Tell me everything.'], ['{who} was at the tavern late.', 'Again? Well I never.'], ['{who} has a new hat.', 'On their wages?']] },
    market: { label: 'the market', lines: [['Apples are good at the stall.', 'I will buy some later.'], ['A cart came in with cloth.', 'Blue cloth? I want blue.'], ['The fish stall is busy.', 'Fresh catch this morning.']] },
    home: { label: 'home', lines: [['We patched the roof at last.', 'About time, too.'], ['The little ones are well.', 'Glad to hear it.'], ['Our street is growing.', 'New neighbours soon.']] },
    friends: { label: 'old times', lines: [['Remember the spring fair?', 'How could I forget!'], ['You and me, eh?', 'Like always.'], ['Supper at mine soon?', 'I would like that.']] }
  };
  const TRAIT_SPICE = { cheerful: ' Ha!', gruff: ' Hmph.', gossip: ' I swear it.', shy: '', dreamer: ' ...', hardworking: '' };
  function mindOf(life) {
    if (!life.trait) { life.trait = TRAITS[(life.seed >>> 3) % TRAITS.length]; life.mood = 60; life.friends = {}; }
    if (!life.friends) life.friends = {};
    return life;
  }
  function topicFor(sim, a, b) {
    const la = mindOf(a.tcLife), lb = mindOf(b.tcLife), w = [];
    const blocked = p => /full|exhausted|waiting/i.test(p.task || '');
    if (blocked(a) || blocked(b)) w.push('stores', 'stores');
    if (la.hunger > 60 || lb.hunger > 60) w.push('food', 'food');
    if ((la.friends[b.id]?.n || 0) > 2) w.push('friends', 'friends');
    if (la.trait === 'gossip' || lb.trait === 'gossip') w.push('gossip', 'gossip', 'gossip');
    w.push('weather', 'work', 'crown', 'market', 'home', 'gossip');
    const key = pickOf(w, la.seed + lb.seed + Math.floor(sim.time / 7));
    const set = pickOf(TOPICS[key].lines, la.seed + Math.floor(sim.time));
    let who = '';
    if (key === 'gossip') { const ids = sim.kingdoms[a.kingdomId]?.citizens || []; const o = sim.citizens.get(pickOf(ids, la.seed + lb.seed)); who = o && o !== a && o !== b ? first(o.name) : 'the miller'; }
    const fill = s => s.replace('{who}', who);
    return { key, a: [pickOf(GREET[la.trait], la.seed), fill(set[0]) + (TRAIT_SPICE[la.trait] || '')], b: [pickOf(GREET[lb.trait], lb.seed + 1), fill(set[1]) + (TRAIT_SPICE[lb.trait] || '')] };
  }
  const JOB_THOUGHT = { woodcutter: 'Good oak in the north wood.', farmer: 'The furrows want weeding.', quarryman: 'Stone, stone and more stone.', miner: 'Dark down there today.',
    builder: 'One more course and the wall is up.', sawyer: 'Mind the fingers.', stonemason: 'Square and true.', smith: 'The forge runs hot.', baker: 'Dough rising nicely.',
    guard: 'All quiet on my watch.', innkeep: 'Ale is running low.', fisher: 'The fish are biting.', trader: 'Prices are up again.' };
  function thinkOf(sim, p, life) {
    mindOf(life);
    const task = p.task || '';
    if (/full/i.test(task)) return 'The store is full. Nothing to do but wait.';
    if (/exhausted/i.test(task)) return 'This seam is spent. Where now?';
    if (life.hunger > 72) return 'So hungry... when is supper?';
    if (life.energy < 25) return 'I could sleep standing up.';
    const fr = Object.entries(life.friends).sort((x, y) => y[1].n - x[1].n)[0];
    if (life.mood > 74) return pickOf(['What a fine day.', 'Life is good in this town.', 'I should sing.', 'Everything is going well.'], life.seed + life.day);
    if (life.mood < 35) return pickOf(['Nothing goes right today.', 'Leave me be.', 'I need a proper meal and a bed.'], life.seed + life.day);
    if (fr && (life.seed + life.day) % 3 === 0) return 'I should see ' + first(fr[1].name) + ' later.';
    return JOB_THOUGHT[p.role] || pickOf(['I wonder what is for supper.', 'Maybe the market later.', 'The crown keeps us safe.', 'Our street is getting busy.'], life.seed + life.day);
  }
  function remember(life, time, text, tone = '') {
    life.history.push({ time, text, tone });
    if (life.history.length > HISTORY_LIMIT) life.history.shift();
  }

  function init(sim, person) {
    if (person.tcLife?.version === 1) return person.tcLife;
    const seed = hash(person.id);
    const life = {
      version: 1, seed, slot: seed % 10, day: -1,
      lastUpdate: sim.time, hunger: 12 + seed % 16, energy: 78 + (seed >>> 9) % 20,
      home: person.homeId, job: null, workToday: false, delivered: false, meals: 0, slept: false, visited: false,
      nextErrand: sim.time + 4 + seed % 14, action: null, neighbor: null, history: []
    };
    const joined = person.tcSettledAt;
    if (Number.isFinite(joined)) {
      remember(life, joined, joined < .1 ? 'Helped found the settlement.' : 'Settled in the kingdom.');
    } else {
      remember(life, sim.time, 'Life journal opened.');
    }
    person.tcLife = life;
    return life;
  }

  function warmUp(sim, person, life, label) {
    const day = dayAt(sim.time);
    if (life.day !== day) {
      life.day = day;
      life.meals = 0;
      life.slept = false;
      life.visited = false;
      life.workToday = false;
      life.delivered = false;
      life.chatsToday = 0;
    }
    const elapsed = sim.time - life.lastUpdate;
    if (elapsed < 0.9) return;
    life.lastUpdate = sim.time;
    life.hunger = clampNeed(life.hunger + elapsed * 0.87);
    mindOf(life);
    {
      const home = sim.buildings.get(person.homeId), tier = home?.tier || 0;
      const target = 46 + (100 - life.hunger - 50) * 0.32 + (life.energy - 50) * 0.22 + tier * 7 + (home ? 4 : -14) - (/full|exhausted/i.test(person.task || '') ? 9 : 0) + ({ cheerful: 8, gruff: -6, dreamer: 3 }[life.trait] || 0) + Math.min(10, (life.chatsToday || 0) * 3);
      life.mood = clampNeed(life.mood + (target - life.mood) * Math.min(1, elapsed * 0.04));
      if (!life.thoughtAt || sim.time - life.thoughtAt > 8) { life.thought = (window.__tcMinds?.thought && window.__tcMinds.thought(sim, person, life)) || thinkOf(sim, person, life); life.thoughtAt = sim.time; }
    }
    if (life.action?.type !== 'sleep' || life.action.phase !== 'doing') {
      life.energy = clampNeed(life.energy - elapsed * 0.5);
    }
    if (life.home !== person.homeId) {
      life.home = person.homeId;
      const home = sim.buildings.get(person.homeId);
      remember(life, sim.time, home ? `Moved into ${label(home)}.` : 'Lost their home.', home ? 'good' : 'bad');
    }
    const job = person.jobId || person.builderSiteId;
    if (life.job !== job) {
      life.job = job;
      if (job) {
        const place = sim.buildings.get(job);
        remember(life, sim.time, place ? `Took up work at ${label(place)}.` : 'Took up a new job.');
      }
    }
  }

  function foodOf(sim, person) {
    const stores = sim.kingdoms[person.kingdomId].resources;
    if (stores.bread > .01) return 'bread';
    if (stores.food > .01 || sim.creative.noHunger) return 'a meal';
    return '';
  }

  function settle(sim, person, life, action, task, duration) {
    action.phase = 'doing';
    action.until = sim.time + duration;
    person.state = TARGET;
    action.task = task;
    person.task = task;
    person.stateTimer = 0;
    person.path = null;
    person.pathIndex = 0;
    person.targetKind = TARGET;
    person.waitFails = 0;
    life.action = action;
  }

  function reset(person, life) {
    life.action = null;
    person.state = 'idle';
    person.stateTimer = 0;
    person.targetKind = null;
    person.targetId = null;
    person.targetIndex = -1;
    person.path = null;
    person.pathIndex = 0;
  }

  /* free for a word, a walk or an errand: on a break, idle, or held up at work (a full store, a
   * spent seam) - never someone tending their work (a farmer minding the crop, a smith waiting
   * on the forge): the realm's food and goods come first */
  const ON_BREAK = /break|full|exhausted|nothing to|no work|neighborhood/i;
  function onBreak(person) { return person.state === 'idle' || person.state === 'wander' || (person.state === 'wait' && (!person.jobId || ON_BREAK.test(person.task || ''))); }
  /* v8.20: the user does not want villagers to talk - no visits, no chats, no speech bubbles */
  const TALK_OFF = true;
  function freeToChat(person) {
    if (TALK_OFF) return false;
    return person && !(person.carry?.amount > 0) && !person.tcLife?.action && !person.builderSiteId && onBreak(person);
  }

  function pickNeighbor(sim, person, life) {
    const household = sim.buildings.get(person.homeId)?.residents;
    const realm = sim.kingdoms[person.kingdomId].citizens;
    if (freeToChat(sim.citizens.get(life.neighbor?.id))) {
      const friend = sim.citizens.get(life.neighbor.id);
      if (Math.hypot(friend.x - person.x, friend.z - person.z) < 12 && !friend.tcLife?.visited) return friend;
    }
    const street = window.__tcStreets?.connected(sim,sim.buildings.get(person.homeId));
    if (street?.homes.length > 1) {
      const start = (life.seed + life.day) % street.homes.length;
      for (let i=0; i<Math.min(8,street.homes.length); i++) {
        const house=street.homes[(start+i)%street.homes.length];
        if (house.id===person.homeId) continue;
        for (const id of house.residents) {
          const other=sim.citizens.get(id);
          if (freeToChat(other) && !other.tcLife?.visited && Math.hypot(person.x-other.x,person.z-other.z)<16) return other;
        }
      }
    }
    // A few household members and nearby residents suffice. Avoid a population-wide scan.
    let neighbor = null;
    let distance = 11;
    for (const group of [household, realm]) {
      if (!group?.length) continue;
      const start = (life.seed + life.day) % group.length;
      for (let i = 0; i < Math.min(group.length, 8); i++) {
        const other = sim.citizens.get(group[(start + i) % group.length]);
        if (other === person || !freeToChat(other) || other.tcLife?.visited) continue;
        const range = Math.hypot(other.x - person.x, other.z - person.z);
        if (range >= distance) continue;
        distance = range;
        neighbor = other;
      }
      if (neighbor) break;
    }
    return neighbor;
  }

  /* the nearest neighbour within reach who is free for a word (a bounded look, no realm-wide sweep) */
  function closeBy(sim, person, reach) {
    const ids = sim.kingdoms[person.kingdomId]?.citizens;
    if (!ids?.length) return null;
    let best = null, bestD = reach;
    const start = (person.tcLife?.seed || 0) % ids.length, n = Math.min(ids.length, 60);
    for (let i = 0; i < n; i++) {
      const other = sim.citizens.get(ids[(start + i) % ids.length]);
      if (!other || other === person || !freeToChat(other)) continue;
      const d = Math.hypot(other.x - person.x, other.z - person.z);
      if (d < bestD) { bestD = d; best = other; }
    }
    return best;
  }

  function beginTravel(person, life, action, route) {
    route();
    if (person.state !== 'travel' || person.targetKind !== TARGET) return false;
    action.phase = 'travel';
    life.action = action;
    person.task = action.travel || ACTION[action.type].travel;
    return true;
  }

  function decide(sim, person, toBuilding, toPoint, label) {
    const life = init(sim, person);
    warmUp(sim, person, life, label);
    if (life.action || person.carry?.amount > 0) return false;

    const hour = sim.time % DAY;
    const offset = life.seed % 13;
    const meal = hour >= 79 + offset && hour < 110 ? 2 : hour >= 25 + offset && hour < 60 ? 1 : 0;
    if (meal && !(life.meals & meal)) {
      life.meals |= meal;
      const food = foodOf(sim, person);
      if (food) {
        settle(sim, person, life, { type: 'meal' }, food === 'bread' ? 'Eating bread' : ACTION.meal.task, ACTION.meal.duration);
      } else {
        life.hunger = Math.max(72, life.hunger);
        settle(sim, person, life, { type: 'meal', missed: true }, 'Looking for a meal', 1.2);
      }
      return true;
    }

    if (!life.slept && hour >= 116 + offset && hour < 142) {
      life.slept = true;
      const home = sim.buildings.get(person.homeId);
      const deadline = Math.min(life.day * DAY + 147, sim.time + 10);
      const action = { type: 'sleep', place: home?.id, deadline };
      if (ready(home) && Math.hypot(home.x - person.x, home.z - person.z) < 47 &&
          beginTravel(person, life, action, () => toBuilding(sim, person, home, TARGET))) return true;
      settle(sim, person, life, action, 'Sleeping under the stars', 7);
      return true;
    }

    if (!life.visited && hour >= 66 + offset && hour < 94 && freeToChat(person) &&
        !person.builderSiteId && (!person.jobId || life.day % 2 === life.seed % 2) &&
        sim.tick % 10 === life.slot) {
      const neighbor = pickNeighbor(sim, person, life);
      // Schedule once for the day even if the road is blocked or the neighbor gets back to work.
      life.visited = true;
      if (neighbor) {
        const distance = Math.hypot(person.x - neighbor.x, person.z - neighbor.z);
        const x = neighbor.x + (person.x - neighbor.x) * 1.2 / (distance || 1);
        const z = neighbor.z + (person.z - neighbor.z) * 1.2 / (distance || 1);
        const action = { type: 'visit', peer: neighbor.id, deadline: sim.time + 5 };
        if (beginTravel(person, life, action, () => toPoint(sim, person, x, z, TARGET, null))) return true;
      }
    }
    return false;
  }

  /* A word with whoever is close: folk on a break, or held up at work (storage full, a seam
   * worked out), do not stand alone for long. */
  /* the nearest free bench seat within reach: walk over and sit a while */
  function trySit(sim, person, life, toPoint) {
    const seats = window.__tcVillage?.benches;
    let best = -1, bd = 18;
    if (seats) for (let i = 0; i < seats.length; i++) {
      const s = seats[i];
      if ((s.busy || 0) > sim.time) continue;
      const d = Math.hypot(s.ax - person.x, s.az - person.z);
      if (d < bd) { bd = d; best = i; }
    }
    if (best < 0) return false;
    const s = seats[best];
    s.busy = sim.time + 40;
    const sit = { type: 'sit', seat: best, sx: s.x, sz: s.z, sy: s.y, syaw: s.yaw, travel: 'Going to sit a while', deadline: sim.time + 16 };
    if (sim.grid.isWalkableAt(s.ax, s.az) && beginTravel(person, life, sit, () => toPoint(sim, person, s.ax, s.az, TARGET, null))) return true;
    s.busy = 0;
    return false;
  }

  /* two people start talking: with the minds, a real exchange (tc_minds/talk.js) */
  function beginTalk(sim, a, la, b, lb, act) {
    const Mi = window.__tcMinds;
    if (Mi?.converse) {
      const cv = Mi.converse(sim, a, b);
      act.lines = cv.lines; act.t0 = sim.time; act.dt = cv.dt; act.topic = cv.topic; act.label = cv.label; act.good = cv.good;
      settle(sim, a, la, act, `Talking with ${b.name}`, cv.dur);
      settle(sim, b, lb, { type: 'visit', peer: a.id, lines: cv.lines, t0: sim.time, dt: cv.dt, topic: cv.topic, label: cv.label, good: cv.good }, `Talking with ${a.name}`, cv.dur);
    } else {
      const tp = topicFor(sim, a, b);
      act.topic = tp.key; act.say = tp.a;
      settle(sim, a, la, act, `Talking with ${b.name}`, ACTION.visit.duration);
      settle(sim, b, lb, { type: 'visit', peer: a.id, topic: tp.key, say: tp.b }, `Talking with ${a.name}`, ACTION.visit.duration);
    }
    lb.nextChat = sim.time + 14;
    turn(a, b.x, b.z); turn(b, a.x, a.z);
  }
  function chatNow(sim, person, life, toPoint, toBuilding) {
    if (sim.time < (life.nextChat || 0)) return false;
    const Mi = window.__tcMinds;
    if (Mi?.choose && toBuilding) {
      /* THE MINDS decide: company, a friend, something new to see, the market, the tavern, a bench, a walk */
      life.nextChat = sim.time + 6 + (life.seed % 9);
      const api = {
        free: freeToChat,
        closeBy: (s, p, reach) => closeBy(s, p, reach),
        chatWith: (p, mate) => {
          const d = Math.hypot(p.x - mate.x, p.z - mate.z) || 1;
          if (d < 1.6) { beginTalk(sim, p, life, mate, init(sim, mate), { type: 'visit', peer: mate.id }); return true; }
          const x = mate.x + (p.x - mate.x) * 1.15 / d, z = mate.z + (p.z - mate.z) * 1.15 / d;
          return sim.grid.isWalkableAt(x, z) && beginTravel(p, life, { type: 'visit', peer: mate.id, deadline: sim.time + 8, travel: 'Going over for a word' }, () => toPoint(sim, p, x, z, TARGET, null));
        },
        walkTo: (p, x, z, act) => sim.grid.isWalkableAt(x, z) && beginTravel(p, life, act, () => toPoint(sim, p, x, z, TARGET, null)),
        goTo: (p, b, act) => !!b && beginTravel(p, life, act, () => toBuilding(sim, p, b, TARGET)),
        sit: p => trySit(sim, p, life, toPoint)
      };
      return Mi.choose(sim, person, life, api);
    }
    {
      life.nextChat = sim.time + 16 + (life.seed + life.day * 7) % 21;
      /* a third of the time, a bench close by wins over company */
      if ((life.seed + Math.floor(sim.time / 30)) % 3 === 0 && trySit(sim, person, life, toPoint)) return true;
      const mate = closeBy(sim, person, 10);
      if (mate) {
        const distance = Math.hypot(person.x - mate.x, person.z - mate.z) || 1;
        const x = mate.x + (person.x - mate.x) * 1.15 / distance;
        const z = mate.z + (person.z - mate.z) * 1.15 / distance;
        const chat = { type: 'visit', peer: mate.id, deadline: sim.time + 6, travel: 'Going over for a word' };
        if (distance < 1.6) {
          beginTalk(sim, person, life, mate, init(sim, mate), chat);
          return true;
        }
        if (sim.grid.isWalkableAt(x, z) && beginTravel(person, life, chat, () => toPoint(sim, person, x, z, TARGET, null))) return true;
      } else if (trySit(sim, person, life, toPoint)) return true;
    }
    return false;
  }

  function offDuty(sim, person, toBuilding, toPoint) {
    const life = person.tcLife;
    if (!life || person.carry?.amount > 0) return false;

    if (sim.time >= life.nextErrand && sim.time % DAY < 115) {
      life.nextErrand = sim.time + 32 + (life.seed + life.day) % 17;
      const home = sim.buildings.get(person.homeId);
      const originX = home?.x ?? person.x;
      const originZ = home?.z ?? person.z;
      let distance = 27;
      let service = null;
      const lane = window.__tcStreets?.connected(sim,home);
      if (lane?.services.length) {
        const start=(life.seed+Math.floor(sim.time/30))%lane.services.length;
        for (let i=0;i<Math.min(lane.services.length,8);i++) {
          const stop=lane.services[(start+i)%lane.services.length];
          if (Math.hypot(person.x-stop.x,person.z-stop.z)<25) { service=stop; break; }
        }
      }
      if (!service) for (const id of sim.kingdoms[person.kingdomId].buildings) {
        const place = sim.buildings.get(id);
        if (!ready(place) || !ERRANDS[place.type]) continue;
        const range = Math.hypot(originX - place.x, originZ - place.z);
        if (range >= distance) continue;
        distance = range;
        service = place;
      }
      if (service) {
        const action = { type: 'errand', place: service.id, travel: ERRANDS[service.type][0], deadline: sim.time + 10 };
        if (beginTravel(person, life, action, () => toBuilding(sim, person, service, TARGET))) return true;
      }

      // In a new settlement, take a short walk just outside the home instead.
      const angle = (life.seed % 17 + Math.floor(sim.time / 22) * 15) * Math.PI / 8.5;
      const x = originX + Math.cos(angle) * 8;
      const z = originZ + Math.sin(angle) * 8;
      const walk = { type: 'errand', travel: 'Walking the neighborhood', deadline: sim.time + 6 };
      if (sim.grid.isWalkableAt(x, z) && Math.hypot(x - person.x, z - person.z) > 3 &&
          beginTravel(person, life, walk, () => toPoint(sim, person, x, z, TARGET, null))) return true;
    }
    if (chatNow(sim, person, life, toPoint, toBuilding)) return true;
    person.state = 'wait';
    person.task = 'Taking a break';
    person.stateTimer = 0;
    return true;
  }

  function arrive(sim, person, label) {
    const life = person.tcLife;
    const action = life?.action;
    if (!action || action.phase !== 'travel') return false;
    const reached = Math.hypot(person.targetX - person.x, person.targetZ - person.z) <= 2.15;
    if (action.type === 'sleep') {
      const home = sim.buildings.get(action.place);
      action.atHome = reached && ready(home) && person.homeId === action.place;
      settle(sim, person, life, action, action.atHome ? ACTION.sleep.task : 'Sleeping under the stars', ACTION.sleep.duration);
      if (action.atHome) turn(person, home.x, home.z);
      return true;
    }
    if (action.type === 'errand') {
      const place = sim.buildings.get(action.place);
      if (reached && (!action.place || ready(place))) {
        const visit = place ? ERRANDS[place.type] : null;
        action.note = visit?.[2];
        settle(sim, person, life, action, action.doing || visit?.[1] || 'Taking in the neighborhood', action.doing ? 5 + life.seed % 4 : ACTION.errand.duration);
        if (place && action.doing) turn(person, place.x, place.z);
        return true;
      }
      reset(person, life);
      return false;
    }
    if (action.type === 'sit') {
      if (reached) {
        settle(sim, person, life, action, 'Sitting on a bench', 9 + life.seed % 7);
        person.heading = action.syaw;
        const s = window.__tcVillage?.benches?.[action.seat];
        if (s) s.busy = sim.time + 20;
        return true;
      }
      reset(person, life);
      return false;
    }
    const peer = sim.citizens.get(action.peer);
    if (reached && freeToChat(peer) && Math.hypot(peer.x - person.x, peer.z - person.z) <= 3.4) {
      const other = init(sim, peer);
      warmUp(sim, peer, other, label);
      other.visited = true;
      beginTalk(sim, person, life, peer, other, action);
      return true;
    }
    reset(person, life);
    return false;
  }

  function step(sim, person, toBuilding, toPoint, label) {
    const life = person.tcLife;
    if (!life) return false;
    if (window.__tcMinds?.sense && sim.tick % 10 === life.slot) window.__tcMinds.sense(sim, person);
    const action = life.action;
    if (!action) {
      if (sim.tick % 10 !== life.slot) return false;
      warmUp(sim, person, life, label);
      if (!life.workToday && WORK_STATES.has(person.state)) {
        life.workToday = true;
        remember(life, sim.time, `On duty · ${person.task}.`);
      }
      if (person.state === 'wait' || person.state === 'build') {
        if (decide(sim, person, toBuilding, toPoint, label)) return true;
        /* held up at work: storage full, the seam worked out, nothing to carry - pass the time with a neighbour */
        if (person.state === 'wait' && !person.builderSiteId && !(person.carry?.amount > 0) && onBreak(person) && chatNow(sim, person, life, toPoint, toBuilding)) return true;
        return false;
      }
      return false;
    }
    if (action.phase === 'travel') {
      if (person.targetKind === TARGET && person.state === 'travel' && sim.time < action.deadline) return false;
      if (action.type === 'sleep') {
        const home = sim.buildings.get(action.place);
        if (action.resume && ready(home) && sim.time < action.deadline) {
          action.resume = false;
          if (beginTravel(person, life, action, () => toBuilding(sim, person, home, TARGET))) return false;
        }
        return arrive(sim, person, label);
      }
      reset(person, life);
      return false;
    }
    if (sim.time < action.until) {
      person.task = action.task;
      return true;
    }
    warmUp(sim, person, life, label);
    if (action.type === 'meal') {
      const food = action.missed ? '' : foodOf(sim, person);
      if (food) {
        // The kingdom's normal per-capita rations account for these meals.
        life.hunger = Math.max(0, life.hunger - 60);
        remember(life, sim.time, food === 'bread' ? 'Ate bread.' : 'Stopped for a meal.', 'good');
      } else {
        life.hunger = Math.max(72, life.hunger);
        remember(life, sim.time, 'Missed a meal because the stores were empty.', 'bad');
      }
    } else if (action.type === 'sleep') {
      life.energy = clampNeed(life.energy + (action.atHome ? 77 : 62));
      remember(life, sim.time, action.atHome ? 'Woke up at home.' : 'Woke up after sleeping outdoors.');
    } else if (action.type === 'errand') {
      const learnt = window.__tcMinds?.errandDone?.(sim, person, life, action);
      if (learnt || action.note) remember(life, sim.time, learnt || action.note, learnt ? 'good' : '');
    } else {
      const peer = sim.citizens.get(action.peer);
      if (peer) {
        const visits = life.neighbor?.id === peer.id ? life.neighbor.visits + 1 : 1;
        life.neighbor = { id: peer.id, name: peer.name, visits };
        mindOf(life);
        const f = life.friends[peer.id] || (life.friends[peer.id] = { name: peer.name, n: 0 });
        f.n++; f.name = peer.name; life.chatsToday = (life.chatsToday || 0) + 1;
        const keys = Object.keys(life.friends); if (keys.length > 12) delete life.friends[keys.sort((x, y) => life.friends[x].n - life.friends[y].n)[0]];
        const heard = window.__tcMinds?.talkDone ? window.__tcMinds.talkDone(sim, person, peer, action) : [];
        heard.forEach(h => remember(life, sim.time, h, 'good'));
        remember(life, sim.time, action.label ? `Talked about ${action.label} with ${peer.name}.` : action.topic ? `Talked about ${TOPICS[action.topic]?.label || action.topic} with ${peer.name}.` : `Spent time with ${peer.name}.`, f.n >= 4 ? 'good' : '');
      }
    }
    reset(person, life);
    return false;
  }

  function delivery(sim, person, type, amount) {
    const life = person.tcLife;
    if (life && !life.delivered && amount >= .05) {
      life.delivered = true;
      remember(life, sim.time, `Delivered ${Math.round(amount * 10) / 10} ${GOODS[type] || type}.`, 'good');
    }
  }

  let panel;
  let selectedGameplay;
  let selectedId;
  let following = false;
  let trackedX;
  let trackedZ;
  let lastPaint = '';
  let paintedJournal;
  let paintedEntry;
  const motionKeys = ['w', 'a', 's', 'd', 'arrowup', 'arrowleft', 'arrowdown', 'arrowright'];

  function placeView(engine, person, first = false) {
    const camera = engine.strategicCamera;
    const gp = engine.getGameplay();
    const blend = gp.speed ? Math.max(0, Math.min(1, gp.lastAlpha || 0)) : 1;
    trackedX = person.px + (person.x - person.px) * blend;
    trackedZ = person.pz + (person.z - person.pz) * blend;
    camera.goal.targetX = trackedX;
    camera.goal.targetZ = trackedZ;
    if (first) camera.focus({ distance: Math.min(26, camera.goal.distance) });
    camera.tcFollowAim = -4.3;
  }

  function cameraTick(engine) {
    const camera = engine.strategicCamera;
    if (!following) {
      if (camera.tcFollowAim) camera.tcFollowAim = 0;
      return;
    }
    const gp = engine.getGameplay();
    const person = gp?.sim.citizens.get(selectedId);
    if (!engine.matchBegun || gp !== selectedGameplay || !person || gp.getSelection()?.id !== selectedId ||
        Math.hypot(camera.goal.targetX - trackedX, camera.goal.targetZ - trackedZ) > .08 ||
        motionKeys.some(key => camera.keys.has(key))) {
      following = false;
      camera.tcFollowAim = 0;
      return;
    }
    placeView(engine, person);
  }

  function clockLabel(time) {
    const clock = clockAt(time);
    const hours = String(Math.floor(clock / 60)).padStart(2, '0');
    const minutes = String(clock % 60).padStart(2, '0');
    return `${hours}:${minutes}`;
  }

  function mount() {
    if (panel) return;
    panel = document.createElement('aside');
    panel.id = 'tc-villager';
    panel.setAttribute('aria-label', 'Villager life');
    panel.hidden = true;
    panel.innerHTML = `
      <header><div><p data-part="role"></p><h2 data-part="name"></h2></div>
        <button type="button" data-part="close" aria-label="Close villager panel">×</button></header>
      <div class="tc-villager-now"><span data-part="time"></span><strong data-part="task"></strong></div>
      <button type="button" data-part="follow" aria-pressed="false">Follow villager</button>
      <dl class="tc-villager-places"><div><dt>Home</dt><dd data-part="home"></dd></div>
        <div><dt>Workplace</dt><dd data-part="work"></dd></div></dl>
      <p class="tc-villager-neighbor" data-part="neighbor" hidden></p>
      <p class="tc-villager-mind" data-part="mind"></p>
      <p class="tc-villager-friends" data-part="friends" hidden></p>
      <div class="tc-villager-needs"><label>Fed <meter min="0" max="100" low="30" high="65" optimum="100" data-part="fed"></meter></label>
        <label>Rested <meter min="0" max="100" low="30" high="65" optimum="100" data-part="rested"></meter></label>
        <label>Mood <meter min="0" max="100" low="35" high="65" optimum="100" data-part="mood"></meter></label></div>
      <section><h3>Life journal</h3><ol data-part="journal"></ol></section>`;
    for (const el of panel.querySelectorAll('[data-part]')) parts[el.dataset.part] = el;
    parts.follow.addEventListener('click', () => {
      const engine = window.__engine;
      const person = selectedGameplay?.sim.citizens.get(selectedId);
      if (!person || selectedGameplay !== engine?.getGameplay()) return;
      following = !following;
      if (following) placeView(engine, person, true);
      refreshPanel();
    });
    parts.close.addEventListener('click', () => selectedGameplay?.select(null));
    document.body.appendChild(panel);
  }

  const parts = Object.create(null);
  function refreshPanel() {
    if (!document.documentElement.classList.contains('tch-world') ||
        document.body.classList.contains('tc-watch')) {
      if (panel) panel.hidden = true;
      if (!document.documentElement.classList.contains('tch-world')) following = false;
      return;
    }
    const gp = window.__engine?.getGameplay();
    const selection = gp?.getSelection();
    const person = selection?.kind === 'citizen' ? gp.sim.citizens.get(selection.id) : null;
    if (selectedGameplay !== gp || selectedId !== person?.id) {
      selectedGameplay = gp;
      selectedId = person?.id;
      following = false;
      lastPaint = '';
    }
    if (!person) {
      if (panel) panel.hidden = true;
      return;
    }

    mount();
    const info = gp.citizenInfo(person.id);
    const life = person.tcLife;
    const time = gp.sim.time;
    const day = dayAt(time) + 1;
    const now = `Day ${day} · ${clockLabel(time)}`;
    const role = `${info.roleLabel} · Age ${info.age} · ${person.kingdomId === 0 ? 'Your kingdom' : 'Rival kingdom'}`;
    const home = info.home === '—' ? 'Unhoused' : info.home;
    const work = info.workplace;
    const activity = life?.action;
    const task = activity?.task || activity?.travel || ACTION[activity?.type]?.travel || info.task;
    const fed = life ? Math.round(100 - life.hunger) : 86;
    const rested = life ? Math.round(life.energy) : 90;
    const neighbor = life?.neighbor && gp.sim.citizens.has(life.neighbor.id) ?
      `Neighbor · ${life.neighbor.name}` : '';
    if (life) mindOf(life);
    const mind = life ? `${TRAIT_LABEL[life.trait] || life.trait} · thinking: “${life.thought || thinkOf(gp.sim, person, life)}”` : '';
    const plan = life?.mind?.plan ? ` · plans: ${life.mind.plan}` : '';
    const knows = life?.mind ? Object.keys(life.mind.know || {}).length : 0;
    const friends = life ? Object.values(life.friends || {}).sort((a, b) => b.n - a.n).slice(0, 4).map(f => `${first(f.name)} (${f.n})`).join(', ') : '';
    const history = life?.history ?? [];
    const newest = history.at(-1);
    const moodV = life ? Math.round(life.mood) : 60;
    const key = [selectedId, now, role, home, work, task, fed, rested, following, neighbor, newest?.time, newest?.text, mind, friends, moodV].join('|');
    panel.hidden = false;
    if (key === lastPaint) return;
    lastPaint = key;
    parts.name.textContent = info.name;
    parts.role.textContent = role;
    parts.time.textContent = now;
    parts.task.textContent = task;
    parts.follow.textContent = following ? 'Stop following' : 'Follow villager';
    parts.follow.setAttribute('aria-pressed', String(following));
    parts.home.textContent = home;
    parts.work.textContent = work;
    parts.neighbor.textContent = neighbor;
    parts.neighbor.hidden = !neighbor;
    parts.fed.value = fed;
    parts.rested.value = rested;
    if (parts.mood) parts.mood.value = moodV;
    if (parts.mind) parts.mind.textContent = mind + plan + (knows ? ` · knows ${knows} piece${knows > 1 ? 's' : ''} of news` : '');
    if (parts.friends) { parts.friends.textContent = friends ? 'Friends · ' + friends : ''; parts.friends.hidden = !friends; }

    if (paintedJournal === selectedId && paintedEntry === newest) return;
    paintedJournal = selectedId;
    paintedEntry = newest;
    const entries = history.slice().reverse().map(entry => {
      const item = document.createElement('li');
      const timeLabel = document.createElement('span');
      timeLabel.textContent = `Day ${dayAt(entry.time) + 1} · ${clockLabel(entry.time)}`;
      const message = document.createElement('span');
      message.textContent = entry.text;
      item.className = entry.tone;
      item.append(timeLabel, message);
      return item;
    });
    if (!entries.length) {
      const empty = document.createElement('li');
      empty.textContent = 'This journal will fill as the villager goes about their day.';
      entries.push(empty);
    }
    parts.journal.replaceChildren(...entries);
  }

  function restore(sim) {
    for (const person of sim.citizens.values()) {
      if (person.tcLife?.version === 1) {
        // The native save spreads citizen records. Detach nested journal state from the saved object.
        person.tcLife = JSON.parse(JSON.stringify(person.tcLife));
        const action = person.tcLife.action;
        if (action?.phase === 'travel' && action.type === 'sleep') action.resume = true;
      }
    }
  }

  function save(raw, person) {
    if (person.tcLife) raw.tcLife = JSON.parse(JSON.stringify(person.tcLife));
    return raw;
  }

  /* ---- WHAT THEY SAY: bubbles only for the villager you clicked (and whoever they are talking
   * to), or - with the Talk button on - for the folk near the camera. Off by default. ---- */
  const TALK = { on: false, root: null, pill: null, els: new Map(), V: null };
  function talkMount() {
    if (TALK.root) return;
    const css = document.createElement('style'); css.id = 'tc-folk-css';
    css.textContent = '#tc-folk{position:fixed;left:0;top:0;width:0;height:0;pointer-events:none;z-index:28}' +
      '#tc-folk .tcf-b{visibility:visible;opacity:1;position:fixed;left:0;top:0;max-width:190px;padding:5px 9px;border-radius:10px;background:rgba(250,242,222,.95);color:#3a2a18;' +
      'font:600 12px/1.3 Alegreya,Georgia,serif;box-shadow:0 3px 10px rgba(0,0,0,.28);border:1px solid rgba(120,86,40,.45);white-space:normal;transform-origin:50% 100%}' +
      '#tc-folk .tcf-b:after{content:"";position:absolute;left:50%;bottom:-6px;margin-left:-6px;border:6px solid transparent;border-bottom:0;border-top-color:rgba(250,242,222,.95)}' +
      '#tc-folk .tcf-b.think{font-style:italic;font-weight:500;background:rgba(236,232,222,.92);border-style:dashed}' +
      '#tc-folk .tcf-b.think:after{border:0;width:6px;height:6px;border-radius:50%;background:rgba(236,232,222,.92);bottom:-9px;margin-left:-3px}' +
      '#tc-folk .tcf-b .who{display:block;font:700 9px/1.2 Cinzel,Alegreya,Georgia,serif;letter-spacing:.06em;color:#8a6a3a;text-transform:uppercase}' +
      '#tc-folk-pill{position:fixed;right:14px;bottom:52px;z-index:31;display:flex;align-items:center;gap:6px;padding:6px 12px;border-radius:8px;cursor:pointer;' +
      'font-family:Alegreya,Georgia,serif;font-size:12px;font-weight:700;letter-spacing:.04em;color:#f3e6c8;background:rgba(58,38,20,.92);border:1px solid rgba(214,170,96,.6);box-shadow:0 6px 20px rgba(0,0,0,.35)}' +
      '#tc-folk-pill:hover,#tc-folk-pill.on{border-color:#e3c26a;background:rgba(98,66,30,.95)}' +
      'html.tch-on #tc-folk .tcf-b[data-tch-off],html.tch-on #tc-folk[data-tch-off] .tcf-b{visibility:visible !important}';
    document.head.appendChild(css);
    TALK.root = document.createElement('div'); TALK.root.id = 'tc-folk'; document.body.appendChild(TALK.root);
    TALK.pill = document.createElement('button'); TALK.pill.id = 'tc-folk-pill'; TALK.pill.type = 'button';
    TALK.pill.innerHTML = '<span>\u{1F4AC}</span><span>Talk</span>';
    TALK.pill.title = 'Show what the villagers near the camera are saying and thinking (click a villager to see just them)';
    TALK.pill.addEventListener('click', ev => { ev.stopPropagation(); TALK.on = !TALK.on; TALK.pill.classList.toggle('on', TALK.on); });
    document.body.appendChild(TALK.pill);
  }
  function talkBubble(id) {
    let el = TALK.els.get(id);
    if (!el) { el = document.createElement('div'); el.className = 'tcf-b'; TALK.root.appendChild(el); TALK.els.set(id, el); }
    return el;
  }
  function talkFrame() {
    requestAnimationFrame(talkFrame);
    const world = document.documentElement.classList.contains('tch-world') && !document.body.classList.contains('tc-watch');
    if (!world) { if (TALK.pill) TALK.pill.style.display = 'none'; if (TALK.root) TALK.root.style.display = 'none'; return; }
    talkMount();
    TALK.pill.style.display = ''; TALK.root.style.display = '';
    const e = window.__engine, gp = e?.getGameplay?.(), sim = gp?.sim, cam = e?.strategicCamera?.camera;
    if (!sim || !cam) return;
    if (!TALK.V) TALK.V = new cam.position.constructor();
    const sel = gp.getSelection?.(), selId = sel?.kind === 'citizen' ? sel.id : null, focus = new Set();
    if (selId) { focus.add(selId); const a = sim.citizens.get(selId)?.tcLife?.action; if (a?.type === 'visit' && a.peer) focus.add(a.peer); }
    const cp = cam.position, rect = e.renderer.domElement.getBoundingClientRect(), talk = window.__tcTalk, want = [];
    if (TALK.on) {
      for (const p of sim.citizens.values()) {
        if (p.kingdomId !== 0 || focus.has(p.id)) continue;
        const d = Math.hypot(p.x - cp.x, p.z - cp.z);
        if (d < 48) want.push([d, p]);
      }
      want.sort((a, b) => a[0] - b[0]);
    }
    const list = [...focus].map(id => sim.citizens.get(id)).filter(Boolean).concat(want.slice(0, 12).map(w => w[1]));
    const seen = new Set();
    for (const p of list) {
      const life = p.tcLife, a = life?.action; if (!life) continue;
      let text = '', think = false;
      if (a?.type === 'visit' && a.phase === 'doing' && a.lines && window.__tcMinds) {
        const ln = window.__tcMinds.lineAt(sim, a);
        if (ln && ln.who === p.id) text = ln.text; else if (focus.has(p.id)) text = '...';
      } else if (a?.type === 'visit' && a.phase === 'doing' && a.say) {
        const s = talk?.get(p.id);
        if (s === 2) text = a.say[0]; else if (s === 1) text = a.say[1]; else if (focus.has(p.id)) text = '...';
      } else if (a?.type === 'sleep' && a.phase === 'doing') { if (a.atHome) continue; text = 'Zzz...'; think = true; }
      else if (focus.has(p.id) || p.state === 'wait' || a?.type === 'sit') { mindOf(life); text = life.thought || thinkOf(sim, p, life); think = true; }
      if (!text) continue;
      const sitting = a?.type === 'sit' && a.phase === 'doing', x = sitting ? a.sx : p.x, z = sitting ? a.sz : p.z;
      const gy = e.heightAt(x, z);
      TALK.V.set(x, gy + 1.95, z).project(cam);
      if (TALK.V.z > 1 || Math.abs(TALK.V.x) > 1.05 || Math.abs(TALK.V.y) > 1.05) continue;
      const el = talkBubble(p.id); seen.add(p.id);
      const html = (focus.has(p.id) ? '<span class="who">' + first(p.name).replace(/[<>&]/g, '') + '</span>' : '') + String(text).replace(/[<>&]/g, '');
      if (el.__h !== html) { el.innerHTML = html; el.__h = html; }
      el.classList.toggle('think', think);
      if (el.hasAttribute('data-tch-off')) el.removeAttribute('data-tch-off');
      const sx = rect.left + (TALK.V.x * 0.5 + 0.5) * rect.width, sy = rect.top + (-TALK.V.y * 0.5 + 0.5) * rect.height;
      const dist = Math.hypot(x - cp.x, z - cp.z, gy - cp.y), sc = Math.max(0.6, Math.min(1.05, 30 / dist));
      el.style.display = '';
      el.style.transform = 'translate(' + sx.toFixed(1) + 'px,' + sy.toFixed(1) + 'px) translate(-50%,-100%) scale(' + sc.toFixed(2) + ')';
      el.style.zIndex = String(1000 - Math.round(dist));
    }
    TALK.els.forEach((el, id) => { if (!seen.has(id)) { el.style.display = 'none'; if (!sim.citizens.has(id)) { el.remove(); TALK.els.delete(id); } } });
  }
  if (!TALK_OFF) requestAnimationFrame(talkFrame);

  const isPanelOpen = () => !!panel && !panel.hidden;
  const followedId = () => following ? selectedId : null;
  window.__tcVillagers = { decide, offDuty, step, arrive, delivery, cameraTick, refreshPanel, isPanelOpen, followedId, restore, save };
})();
