/* Crown & Charter. Chapter objectives read the live simulation; council decisions spend real stores. */
(() => {
  'use strict';

  const DAY = 150;
  const HOLD_SECONDS = 60;
  const CHAPTERS = ['founding', 'charter', 'growth', 'crown', 'complete'];
  const GOODS = { wood: 'wood', food: 'food', bread: 'bread', stone: 'stone', gold: 'gold',
    planks: 'planks', cutstone: 'cut stone', tools: 'tools' };
  const states = new WeakMap();
  const readings = new WeakMap();
  const coastDirections = [[0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1]];
  const routeNames = { harbor: 'Harbor Charter', hearth: 'Hearth Charter' };

  const charters = {
    harbor: {
      name: routeNames.harbor,
      description: 'Turn a coastal settlement into a trade hub. Open a quay, ship a cargo and build a warehouse that can supply a growing realm.',
      patronage: { wood: 16, stone: 16 }
    },
    hearth: {
      name: routeNames.hearth,
      description: 'Build a town people want to call home. Supply clean water, grow reliable harvests and open a bakery and a gathering place.',
      patronage: { stone: 12, food: 24 }
    }
  };

  const dispatches = {
    caravan: {
      title: 'A caravan at the gates', note: 'The drivers have grain and timber. They have room for one trade before they move on.',
      offers: [
        { title: 'Buy a cart of grain', cost: { wood: 8 }, goods: { food: 24 } },
        { title: 'Trade grain for timber', cost: { food: 15 }, goods: { wood: 12 } }
      ]
    },
    masons: {
      title: 'The masons’ crossing', note: 'A crew pulled stone from an old causeway. They need either timber to rebuild it or food for the road.',
      offers: [
        { title: 'Send timber for the crossing', cost: { wood: 14 }, goods: { stone: 18 } },
        { title: 'Feed the crew', cost: { food: 16 }, goods: { stone: 10 } }
      ]
    },
    timber: {
      title: 'Timber on the road',
      note: 'Your works are running low on wood. Teamsters offer beams from a nearby forest in exchange for supplies.',
      offers: [
        { title: 'Feed the teamsters', cost: { food: 22 }, goods: { wood: 24 } },
        { title: 'Trade spare stone', cost: { stone: 12 }, goods: { wood: 20 } }
      ]
    },
    pantry: {
      title: 'A letter from the kitchens', note: 'The keep’s larder is low. Two nearby suppliers can spare provisions if you give them something their own settlements need.',
      offers: [
        { title: 'Buy spare grain', cost: { wood: 8 }, goods: { food: 30 } },
        { title: 'Buy baked bread', cost: { stone: 7 }, goods: { bread: 12 } }
      ]
    },
    joiners: {
      title: 'Tools for the workbench', note: 'Visiting joiners have dressed planks and smith’s tools. You can pay in grain or raw materials.',
      offers: [
        { title: 'Order dressed planks', cost: { wood: 12, stone: 4 }, goods: { planks: 12 } },
        { title: 'Buy the smith’s tools', cost: { food: 22 }, goods: { tools: 8 } }
      ]
    },
    waterside: {
      title: 'A bargain on the quay', note: 'The Harbor Charter brings a trader looking for building materials. Take coin now or swap for dressed stone.',
      offers: [
        { title: 'Sell a load of wood', cost: { wood: 20 }, goods: { gold: 15 } },
        { title: 'Swap planks for stonework', cost: { planks: 10 }, goods: { cutstone: 9 } }
      ]
    },
    harvest: {
      title: 'The neighbors’ harvest', note: 'The Hearth Charter brings a call from nearby kitchens. They can buy your bread or mill some of your spare grain.',
      offers: [
        { title: 'Send bread to the neighbors', cost: { bread: 8 }, goods: { stone: 14, wood: 9 } },
        { title: 'Trade grain for fresh loaves', cost: { food: 24 }, goods: { bread: 14 } }
      ]
    }
  };

  const cargoDeals = [
    { title: 'Load timber', cost: { wood: 20 }, goods: { gold: 14 } },
    { title: 'Load provisions', cost: { food: 28 }, goods: { gold: 14 } }
  ];

  function eligible(sim) {
    const phase = window.TCOnline?.state?.phase;
    return sim?.tcVillagersActive === true && sim.rules.mode === 'kingdom' && sim.military.outcome?.winner !== 1 &&
      (!phase || phase === 'idle' || phase === 'home');
  }

  function fresh(sim) {
    return {
      version: 1, chapter: 'founding', route: null, completedAt: null, heldSince: null,
      nextDispatch: sim.time + 8, dispatchCount: 0, lastDispatch: null, offer: null, shipment: null,
      voyage: null, charterCargoDelivered: false, shipmentsReceived: 0, lastMilestone: ''
    };
  }

  function stateOf(sim) {
    let state = states.get(sim);
    if (!state) {
      state = fresh(sim);
      states.set(sim, state);
    }
    return state;
  }

  function readRealm(sim) {
    const kingdom = sim.kingdoms[0];
    const buildings = Object.create(null);
    let food = 0, bread = 0, producers = 0;
    for (const id of kingdom.buildings) {
      const place = sim.buildings.get(id);
      if (place?.state !== 'complete') continue;
      buildings[place.type] = (buildings[place.type] || 0) + 1;
      if (place.type === 'farm' || place.type === 'fishing_hut' || place.type === 'orchard') {
        const output = place.production.food || 0;
        food += output;
        if (output >= 1) producers++;
      }
      if (place.type === 'bakery') bread += place.production.bread || 0;
    }
    return {
      buildings, food, bread, producers, works: sim.completedWorks(0), stock: kingdom.resources,
      provisions: kingdom.resources.food + 2.5 * kingdom.resources.bread,
      people: kingdom.citizens.length, era: sim.eraOf(0),
      trades: sim.trade.ships[0]?.totalTrades || 0,
      day: Math.floor(sim.time / DAY) + 1
    };
  }

  function objective(label, value, target, tip, tab, survey = false) {
    const done = value + .0001 >= target;
    return { label, value: done ? target : Math.floor(Math.max(0, value)), target, done, tip, tab, survey };
  }

  function built(realm, type, label, tip, tab) {
    return objective(label, realm.buildings[type] || 0, 1, tip, tab, type === 'port');
  }

  function eraGoals(realm, era) {
    const next = [
      { name: 'Village', works: 5, people: 9 },
      { name: 'Township', works: 10, people: 14 }
    ][era - 1];
    if (realm.era >= era) return [objective(`${next.name} era`, 1, 1)];
    return [
      objective(`${next.name} · completed works`, realm.works, next.works,
        'Build useful works such as farms, houses, a woodcutter or a well. Walls do not count.', 'Industry'),
      objective(`${next.name} · residents`, realm.people, next.people,
        'Leave enough empty beds for arrivals and keep food in the stores.', 'Housing')
    ];
  }

  function goalsFor(realm, state) {
    if (state.chapter === 'founding') {
      return {
        title: 'Raise a settlement', short: 'Give the next settlers a roof and put your land to work.',
        reward: { wood: 16, stone: 10 },
        rows: [
          objective('Build a home', (realm.buildings.house || 0) + (realm.buildings.townhouse || 0) + (realm.buildings.manor || 0),
            1, 'Choose a House and put it on clear ground near the keep.', 'Housing'),
          objective('Deliver food from your own land', realm.food, 10,
            'Build a Farm on fertile land near the keep and let its workers deliver two harvest loads.', 'Food')
        ]
      };
    }
    if (state.chapter === 'charter') return {
      title: 'Choose your charter', short: 'Decide what you want this kingdom to become.', rows: []
    };
    if (state.chapter === 'complete') return {
      title: state.route === 'harbor' ? 'Crowned at the Harbor' : 'Crowned at the Hearth',
      short: 'Your charter is fulfilled. Keep growing your kingdom and taking council dispatches.', rows: []
    };
    if (state.chapter === 'growth' && state.route === 'harbor') {
      return {
        title: 'Open the harbor', short: 'Make space for cargo and send the first ship out.',
        reward: { wood: 18, stone: 12, planks: 6 },
        rows: [
          ...eraGoals(realm, 1),
          built(realm, 'granary', 'Build a Granary', 'A Granary increases storage for both grain and bread.', 'Food'),
          built(realm, 'port', 'Build a Trading Port', 'Lay a road toward the coast if it lies beyond your claim. At the shore, rotate the port with R so the berth faces open water.', 'Industry'),
          objective('Complete a trade shipment', state.charterCargoDelivered || realm.trades > 0 ? 1 : 0, 1,
            'Send a charter cargo below, or wait for a passing merchant to complete a trade at the port.')
        ]
      };
    }
    if (state.chapter === 'growth') {
      return {
        title: 'Feed the village', short: 'Give every growing street water and a reliable harvest.',
        reward: { wood: 16, stone: 14, planks: 5 },
        rows: [
          ...eraGoals(realm, 1),
          built(realm, 'well', 'Build a Well', 'A well near homes improves the lives of the people who live there.', 'Town'),
          objective('Have two food producers', realm.producers, 2,
            'Keep two farms, fishing huts or orchards running until each has delivered food.', 'Food'),
          objective('Deliver food to the stores', realm.food, 35,
            'Leave room in the stores and give the farm enough workers to harvest.', 'Food')
        ]
      };
    }

    const harbor = state.route === 'harbor';
    const rows = [
      ...eraGoals(realm, 2),
      objective('Grow to 20 residents', realm.people, 20, 'Build homes with spare beds and keep food coming in.', 'Housing')
    ];
    if (harbor) {
      rows.push(
        built(realm, 'port', 'Keep a Trading Port open', 'Keep the quay in service to fulfill the charter.', 'Industry'),
        built(realm, 'warehouse', 'Build a Warehouse', 'A Warehouse needs planks. Use a Sawmill or a council dispatch to get them.', 'Industry'));
    } else {
      rows.push(
        built(realm, 'well', 'Keep a Well in service', 'Put a working well near the homes.', 'Town'),
        objective('Bake 12 bread', realm.bread, 12, 'A Bakery unlocks at Township. Its bakers haul grain from stores and bake it into bread.', 'Food'),
        objective('Open a Market or Tavern', (realm.buildings.market || 0) + (realm.buildings.tavern || 0), 1,
          'Supply its workers so the people have a place to gather.', 'Food'));
    }
    rows.push(objective('Keep 55 provisions in reserve', realm.provisions, 55,
      'Keep 55 grain-equivalent provisions in stock. One loaf counts as 2½ food.', 'Food'));
    return {
      title: 'Earn the crown', short: 'Keep the charter’s conditions met for 60 seconds of kingdom time.',
      reward: { gold: 45, tools: 10 }, rows
    };
  }

  function announce(sim, text, celebration) {
    sim.addEvent(0, celebration ? 'quest' : 'event', text);
    if (celebration) {
      const keep = sim.castlePos(0);
      sim.renderEvents.push({ type: 'quest-claimed', kingdomId: 0, x: keep.x, z: keep.z, label: celebration });
    }
  }

  function grant(sim, goods) {
    const stock = sim.kingdoms[0].resources;
    const delivered = {};
    for (const [key, quantity] of Object.entries(goods)) {
      const before = stock[key];
      sim.grantResources(0, key, quantity);
      const amount = stock[key] - before;
      if (amount > .005) delivered[key] = Math.round(amount * 10) / 10;
    }
    return delivered;
  }

  function formatGoods(goods) {
    return Object.entries(goods).map(([key, amount]) => `${Math.round(amount * 10) / 10} ${GOODS[key]}`).join(' · ');
  }

  function rewardChapter(sim, state, plan, label) {
    const delivered = grant(sim, plan.reward);
    const amount = formatGoods(delivered);
    state.lastMilestone = amount ? `${label} · ${amount} added to the stores.` : label;
    announce(sim, state.lastMilestone, label);
  }

  function advanceChapter(sim, state, plan) {
    if (!plan.rows.length || !plan.rows.every(row => row.done)) {
      state.heldSince = null;
      return false;
    }
    switch (state.chapter) {
      case 'founding':
        state.chapter = 'charter';
        rewardChapter(sim, state, plan, 'Settlement founded');
        return true;
      case 'growth':
        state.chapter = 'crown';
        rewardChapter(sim, state, plan, 'Charter secured');
        return true;
      case 'crown':
        state.heldSince ??= sim.time;
        if (sim.time - state.heldSince + .05 < HOLD_SECONDS) return false;
        state.chapter = 'complete';
        state.completedAt = sim.time;
        rewardChapter(sim, state, plan, state.route === 'harbor' ? 'Crowned at the Harbor' : 'Crowned at the Hearth');
        return true;
      default:
        return false;
    }
  }

  function pickDispatch(realm, state) {
    if (state.dispatchCount === 0) return 'caravan';
    if (realm.stock.wood < 15 && (realm.stock.food >= 36 || realm.stock.stone >= 12) && state.lastDispatch !== 'timber') return 'timber';
    if (realm.day >= 2 && realm.provisions < 46 && state.lastDispatch !== 'pantry') return 'pantry';
    const candidates = ['masons', 'caravan'];
    if (realm.era >= 1) candidates.push('joiners');
    if (state.route === 'harbor' && realm.buildings.port > 0) candidates.push('waterside');
    if (state.route === 'hearth' && realm.buildings.well > 0) candidates.push('harvest');
    const next = state.dispatchCount % candidates.length;
    return candidates[next] === state.lastDispatch ? candidates[(next + 1) % candidates.length] : candidates[next];
  }

  function deliver(sim, pending) {
    const storage = sim.kingdoms[0];
    for (const [key, quantity] of Object.entries(pending.goods)) {
      const available = Math.max(0, storage.capacity[key] - storage.resources[key]);
      const delivery = Math.min(available, quantity);
      if (delivery > 0) sim.grantResources(0, key, delivery);
      if (quantity - delivery < .0001) delete pending.goods[key];
      else pending.goods[key] = quantity - delivery;
    }
    return Object.keys(pending.goods).length === 0;
  }

  function updateDispatches(sim, realm, state) {
    if (state.voyage && sim.time >= state.voyage.arrives) {
      if (!state.charterCargoDelivered) {
        state.charterCargoDelivered = true;
        announce(sim, 'The first charter cargo arrived at its destination.', 'Trade voyage complete');
      }
      if (deliver(sim, state.voyage)) state.voyage = null;
    }
    if (state.shipment && sim.time >= state.shipment.arrives && deliver(sim, state.shipment)) {
      announce(sim, `${state.shipment.title} arrived at the stores.`, 'Dispatch delivered');
      state.shipment = null;
      state.shipmentsReceived++;
      state.nextDispatch = sim.time + 42;
    }
    if (state.offer && sim.time >= state.offer.until) {
      state.offer = null;
      state.nextDispatch = sim.time + 22;
    }
    if (state.offer || state.shipment || sim.time < state.nextDispatch) return;
    const id = pickDispatch(realm, state);
    state.offer = { id, until: sim.time + 92 };
    state.lastDispatch = id;
    state.dispatchCount++;
  }

  function surveyHarbor(sim) {
    if (!eligible(sim)) return null;
    const { grid, world } = sim;
    const terrain = world.terrain;
    const keep = sim.castlePos(0);
    sim.territoryAt(keep.x, keep.z);
    const width = grid.res;
    const size = width * width;
    const queue = new Int32Array(size);
    const previous = new Int32Array(size).fill(-2);
    let length = 0;
    for (let cell = 0; cell < size; cell++) {
      const connected = (sim.roadConnected[cell] & 1) !== 0;
      const insideKeep = (sim.castleDisk[cell] & 1) !== 0 && grid.isRoadableAt(cell, 0);
      if (!connected && !insideKeep) continue;
      previous[cell] = -1;
      queue[length++] = cell;
    }
    for (let head = 0; head < length; head++) {
      const cell = queue[head];
      const origin = grid.cellCenter(cell);
      if (terrain.heightAt(origin.x, origin.z) < 11) {
        for (let rotation = 0; rotation < coastDirections.length; rotation++) {
          const [dx, dz] = coastDirections[rotation];
          const distance = dx && dz ? 8 : 12;
          const x = origin.x + dx * distance;
          const z = origin.z + dz * distance;
          const height = terrain.heightAt(x, z);
          if (height < .15 || height > 7 || terrain.heightAt(x + dx * 16, z + dz * 16) >= -.25) continue;
          if (!sim.canSurveyPort(x, z, rotation)) continue;
          const roads = [];
          if (sim.territoryAt(x, z) !== 0) {
            for (let step = cell; step >= 0; step = previous[step]) {
              if (grid.road[step] !== 1) roads.push(step);
            }
            roads.reverse();
          }
          return { x, z, rotation, roads };
        }
      }

      const column = cell % width;
      for (const next of [column > 0 ? cell - 1 : -1, column + 1 < width ? cell + 1 : -1, cell - width, cell + width]) {
        if (next < 0 || next >= size || previous[next] !== -2 || !grid.isRoadableAt(next, 0) || sim.territory[next] === 1) continue;
        previous[next] = cell;
        queue[length++] = next;
      }
    }
    return null;
  }

  function snapshot(sim, state, realm = readRealm(sim), plan = goalsFor(realm, state)) {
    const hold = state.chapter === 'crown' && state.heldSince != null ?
      Math.min(HOLD_SECONDS, Math.floor(sim.time - state.heldSince + .05)) : 0;
    const scene = {
      chapter: state.chapter, route: state.route, plan, hold, holdTarget: HOLD_SECONDS,
      offer: state.offer, shipment: state.shipment, lastMilestone: state.lastMilestone,
      completedAt: state.completedAt, shipmentsReceived: state.shipmentsReceived, nextDispatch: state.nextDispatch,
      voyage: state.voyage, cargoAvailable: state.route === 'harbor' && state.chapter === 'growth' &&
        realm.buildings.port > 0 && !state.charterCargoDelivered && !state.voyage && realm.trades === 0
    };
    readings.set(sim, scene);
    return scene;
  }

  function tick(sim) {
    if (!eligible(sim)) return;
    const state = stateOf(sim);
    const realm = readRealm(sim);
    updateDispatches(sim, realm, state);
    const plan = goalsFor(realm, state);
    if (advanceChapter(sim, state, plan)) snapshot(sim, state, realm);
    else snapshot(sim, state, realm, plan);
  }

  function choose(sim, route) {
    if (!eligible(sim) || !Object.hasOwn(charters, route)) return false;
    const state = stateOf(sim);
    if (state.chapter !== 'charter') return false;
    state.route = route;
    state.chapter = 'growth';
    rewardChapter(sim, state, { reward: charters[route].patronage }, `${routeNames[route]} signed`);
    snapshot(sim, state);
    return true;
  }

  function canPay(sim, cost) {
    const { resources } = sim.kingdoms[0];
    return Object.entries(cost).every(([key, amount]) => resources[key] >= amount);
  }

  function order(sim, choice, title, now, wait) {
    for (const [key, quantity] of Object.entries(choice.cost)) sim.kingdoms[0].resources[key] -= quantity;
    return { title, arrives: now + wait, goods: { ...choice.goods } };
  }

  function answer(sim, id, index) {
    if (!eligible(sim)) return false;
    const state = stateOf(sim);
    if (!state.offer || state.offer.id !== id || sim.time >= state.offer.until) return false;
    if (index === -1) {
      state.offer = null;
      state.nextDispatch = sim.time + 22;
      snapshot(sim, state);
      return true;
    }
    const choice = dispatches[id].offers[index];
    if (!choice || !canPay(sim, choice.cost)) return false;
    state.offer = null;
    state.shipment = order(sim, choice, dispatches[id].title, sim.time, 14);
    announce(sim, `Council deal accepted · ${choice.title}.`);
    snapshot(sim, state);
    return true;
  }

  function sendCargo(sim, index) {
    if (!eligible(sim)) return false;
    const state = stateOf(sim);
    const choice = cargoDeals[index];
    if (!snapshot(sim, state).cargoAvailable || !choice || !canPay(sim, choice.cost)) return false;
    state.voyage = order(sim, choice, 'Charter cargo', sim.time, 24);
    announce(sim, `Charter cargo departed · ${choice.title.toLowerCase()} for 14 gold.`);
    snapshot(sim, state);
    return true;
  }

  function get(sim) {
    if (!eligible(sim)) return null;
    return readings.get(sim) || snapshot(sim, stateOf(sim));
  }

  function save(sim) {
    const state = states.get(sim);
    return state && JSON.parse(JSON.stringify(state));
  }

  function restore(sim, saved) {
    readings.delete(sim);
    states.delete(sim);
    if (saved?.version !== 1 || !CHAPTERS.includes(saved.chapter)) return;
    const requiresRoute = ['growth', 'crown', 'complete'].includes(saved.chapter);
    if (requiresRoute ? !Object.hasOwn(charters, saved.route) : saved.route !== null) return;
    const state = { ...fresh(sim), ...JSON.parse(JSON.stringify(saved)) };
    if (state.offer && !Object.hasOwn(dispatches, state.offer.id)) state.offer = null;
    states.set(sim, state);
  }

  window.__tcCampaign = {
    eligible, tick, choose, get, save, restore, answer, sendCargo, canPay, surveyHarbor,
    charters, dispatches, cargoDeals, formatGoods
  };
})();
