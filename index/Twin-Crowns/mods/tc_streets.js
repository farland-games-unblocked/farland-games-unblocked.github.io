/* Street networks are derived from the kingdom's actual roads and finished doorsteps. */
(() => {
  'use strict';

  const realms = new WeakMap();
  const homes = new Set(['house', 'townhouse', 'manor']);
  const facilities = {well: 'well', market: 'market', tavern: 'tavern'};
  const prefixes = ['Alder', 'Barley', 'Clover', 'Copper', 'Hazel', 'Maple', 'Willow', 'Wren'];
  const suffixes = ['Lane', 'Row', 'Street', 'Way', 'Walk', 'Close', 'Rise', 'End'];

  function front(sim, b) {
    if (b.stairs?.bottom) return b.stairs.bottom;
    const angle = b.rot * Math.PI / 4;
    const reach = b.type === 'well' ? 2 : 3.3;
    return {x: b.x + Math.sin(angle)*reach, z: b.z + Math.cos(angle)*reach};
  }

  function roadAtDoor(sim, b, groups) {
    const grid = sim.grid, door = front(sim, b);
    const foot = grid.cellIndex(door.x, door.z), width = grid.res;
    if (foot < 0) return;
    let best = null, limit = grid.cell * 1.75;
    const x = foot % width, z = Math.floor(foot / width);
    for (let row=Math.max(0,z-2); row<=Math.min(width-1,z+2); row++) {
      for (let col=Math.max(0,x-2); col<=Math.min(width-1,x+2); col++) {
        const id = row*width+col, group = groups.get(id);
        if (!group) continue;
        const point = grid.cellCenter(id);
        const distance = Math.hypot(door.x-point.x, door.z-point.z);
        if (distance >= limit) continue;
        // Allow stepping out of the doorway cell, which can contain the building itself.
        let clear = true;
        for (let part=1; part<=3; part++) {
          const cell=grid.cellIndex(door.x+(point.x-door.x)*part/3, door.z+(point.z-door.z)*part/3);
          if (cell !== foot && !grid.isPassable(cell)) { clear=false; break; }
        }
        if (clear) {best={group,door,point}; limit=distance;}
      }
    }
    return best;
  }

  function network(sim, side) {
    let cache = realms.get(sim);
    if (!cache) { cache=[]; realms.set(sim,cache); }
    const realm = sim.kingdoms[side], roads=realm.roadCells;
    const entry = cache[side];
    if (entry && entry.realm===realm && entry.roads===sim.roadVersion[side] &&
        entry.build===sim.__tcPlaceEpoch && entry.completed===sim.tcStreetWorks) return entry;
    const groups=new Map(), addresses=new Map(), paths=[], width=sim.grid.res;
    for (const start of roads) {
      if (groups.has(start) || !sim.grid.isPassable(start)) continue;
      const group={homes:[], services:[], seed:Infinity}, queue=[start];
      groups.set(start,group);
      for (let i=0; i<queue.length; i++) {
        const id=queue[i];
        for (const next of [id-width,id+width,id%width ? id-1 : -1,(id+1)%width ? id+1 : -1]) {
          if (groups.has(next) || !roads.has(next) || !sim.grid.isPassable(next)) continue;
          groups.set(next,group); queue.push(next);
        }
      }
    }
    for (const id of realm.buildings) {
      const b=sim.buildings.get(id);
      if (!b || b.state!=='complete' || !(b.stairs || homes.has(b.type) || facilities[b.type])) continue;
      const link=roadAtDoor(sim,b,groups);
      if (!link) continue;
      paths.push(link);
      if (!(homes.has(b.type) || facilities[b.type])) continue;
      const group=link.group;
      addresses.set(id,group);
      if (homes.has(b.type)) {
        group.homes.push(b);
        group.seed=Math.min(group.seed,Number(id.split('-').pop()) || 0);
      } else group.services.push(b);
    }
    return cache[side]={realm, roads:sim.roadVersion[side],build:sim.__tcPlaceEpoch,completed:sim.tcStreetWorks,groups,addresses,paths,reports:new Map()};
  }

  function streetName(sim, group) {
    const salt=(sim.world.seed + group.seed*37)>>>0;
    return prefixes[salt%8]+' '+suffixes[(salt>>>3)%8];
  }

  function describe(sim, b, preview=false) {
    if (!b || !homes.has(b.type)) return null;
    const net=network(sim,b.kingdomId);
    if (!preview && net.reports.has(b.id)) return net.reports.get(b.id);
    const group=preview ? roadAtDoor(sim,b,net.groups)?.group : net.addresses.get(b.id);
    const neighbors=group ? Math.max(0,group.homes.length-(preview?0:1)) : 0;
    const services=group ? [...new Set(group.services.map(s=>facilities[s.type]))] : [];
    const bonus=neighbors ? 0.06+(services.length ? 0.06 : 0) : 0;
    const name=neighbors ? streetName(sim,group) : '';
    const hint=!group ? 'Bring a road to the front steps.' : !neighbors ? 'Connect a second home along this road.' :
        !services.length ? 'Connect a well, market or tavern for another 6 points.' : '';
    const report={name,neighbors,services,bonus,hint};
    if (!preview) net.reports.set(b.id,report);
    return report;
  }

  function prefer(sim, choices) {
    let best, score=-Infinity;
    for (const home of choices) {
      const candidate=(homes.has(home.type)?2:0)+(describe(sim,home)?.bonus || 0)-home.residents.length/sim.bedsOf(home);
      if (candidate>score) {score=candidate; best=home;}
    }
    return best;
  }

  function move(sim, person, home) {
    const old=sim.buildings.get(person.homeId);
    if (old) old.residents=old.residents.filter(id=>id!==person.id);
    person.homeId=home?.id ?? null;
    if (home && !home.residents.includes(person.id)) home.residents.push(person.id);
  }

  function completed(sim, b) {
    if (!homes.has(b.type) && !facilities[b.type] && !b.stairs) return;
    sim.tcStreetWorks=(sim.tcStreetWorks || 0)+1;
    if (!homes.has(b.type)) return;
    const realm=sim.kingdoms[b.kingdomId];
    const keep=realm.buildings.map(id=>sim.buildings.get(id)).find(s=>s?.type==='castle');
    const arrivals=realm.citizens.map(id=>sim.citizens.get(id)).filter(p=>p && !sim.buildings.get(p.homeId));
    if (keep) for (const id of keep.residents.slice(2)) {
      const p=sim.citizens.get(id);
      if (p?.homeId===keep.id) arrivals.push(p);
    }
    const household=arrivals.slice(0,Math.min(2,sim.bedsOf(b)-b.residents.length));
    for (const p of household) move(sim,p,b);
    if (household.length) sim.addEvent(b.kingdomId,'household-formed',household.map(p=>p.name).join(' and ')+' moved into a newly finished '+b.type+'.');
  }

  function rehouse(sim, person, lost) {
    const choices=sim.kingdoms[lost.kingdomId].buildings.map(id=>sim.buildings.get(id)).filter(b=>
      b && b!==lost && b.state==='complete' && sim.bedsOf(b)>b.residents.length);
    move(sim,person,prefer(sim,choices));
  }

  function repair(sim) {
    for (const realm of sim.kingdoms) {
      for (const id of realm.buildings) {
        const b=sim.buildings.get(id);
        if (b) b.residents=[];
      }
      const displaced=[];
      for (const id of realm.citizens) {
        const p=sim.citizens.get(id), home=sim.buildings.get(p?.homeId);
        if (p && home?.state==='complete' && home.kingdomId===p.kingdomId && sim.bedsOf(home)>0) home.residents.push(id);
        else if (p) displaced.push(p);
      }
      for (const p of displaced) rehouse(sim,p,{kingdomId:p.kingdomId});
    }
  }

  window.__tcStreets={describe,prefer,completed,rehouse,repair,
    paths(sim,side) {return network(sim,side).paths;},
    connected(sim,b) {return b && homes.has(b.type) ? network(sim,b.kingdomId).addresses.get(b.id) : null;}};
})();
