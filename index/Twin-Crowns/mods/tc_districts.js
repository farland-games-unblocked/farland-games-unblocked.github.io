/* =========================================================================
 * TWIN CROWNS - THE DISTRICTS (tc_districts.js)                         v2.0
 * =========================================================================
 * Mark the parts of your realm and give them names: "this is where I get my
 * wood", "this is my quarry", "these are my fields".
 *
 *   Districts button   (bottom right) - the district view: drag on the ground
 *                      to mark a district (the shape you drag on screen is
 *                      the shape you get), pick what it is for, keep or change
 *                      its name. Esc or the button again to finish.
 *   On the map         every district's name stands over it, with what it
 *                      brought home in the last day - shown in the district view,
 *                      and during play only when "Names" (on the Districts button)
 *                      is on. Click a name, or click inside a district in the
 *                      district view, to open its card.
 *   The card           (updates live) its buildings, the hands at work, the
 *                      goods brought home in the last day - and for a timber
 *                      district the trees standing and the woodcutters at work.
 *                      Rename it, change its type or remove it.
 *
 * Goods count for a district when they were GATHERED inside it (a tree felled
 * in the forest you marked) or when the worker's workplace stands inside it.
 * Districts are saved with the realm. Reachable as window.__tcDistricts.
 *
 * v2.0: screen-true shapes, gathered-where counting (timber works when you
 * mark the forest), trees and woodcutters on the timber card, names clickable
 * outside the district view, live card, better type guess, no dependence on
 * the removed feedback layer.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcDistricts) return;
  var DAY = 150;
  var KINDS = {
    lumber: { label: 'Timber', icon: '\u{1FA93}', col: '#d0a35e', types: ['woodcutter', 'sawmill', 'forester'], names: ['Oakwood', 'Ashgrove', 'Fellwood', 'Timberfold', 'Pinehollow'], suffix: 'Timber' },
    quarry: { label: 'Quarry', icon: '⛏', col: '#c4c4cc', types: ['quarry', 'stonecutter', 'stonemason'], names: ['Greystone', 'Rockfall', 'Flintrise', 'Hardcrag'], suffix: 'Quarry' },
    mines: { label: 'Mines', icon: '⚒', col: '#d0906e', types: ['mine', 'iron_mine', 'coal_mine', 'gold_mine', 'smelter', 'blacksmith'], names: ['Deepvein', 'Blackseam', 'Emberhollow', 'Irondelve'], suffix: 'Mines' },
    farmland: { label: 'Farmland', icon: '\u{1F33E}', col: '#dcc45e', types: ['farm', 'orchard', 'granary', 'mill', 'windmill'], names: ['Goldenfield', 'Barleymead', 'Southfield', 'Harrowdown'], suffix: 'Fields' },
    fishing: { label: 'Fishing', icon: '\u{1F41F}', col: '#72b0de', types: ['fishing_hut', 'shipyard', 'dock', 'port'], names: ['Saltwick', 'Gullhaven', 'Netcove', 'Driftmouth'], suffix: 'Landing' },
    market: { label: 'Market', icon: '⚖', col: '#e0936c', types: ['market', 'tavern', 'bakery', 'warehouse'], names: ['Kingsgate', 'Copper', 'Crossway', 'Fairstead'], suffix: 'Market' },
    homes: { label: 'Homes', icon: '\u{1F3E0}', col: '#e6cfa6', types: ['house', 'townhouse', 'manor', 'well', 'chapel', 'church'], names: ['Hazel', 'Willow', 'Millbrook', 'Rosehill', 'Elmstead'], suffix: 'Row' },
    barracks: { label: 'Barracks', icon: '\u{1F6E1}', col: '#d06a6a', types: ['barracks', 'archery_range', 'watchtower', 'stable'], names: ['Shieldwall', 'Redbanner', 'Spearhold', 'Watchfold'], suffix: 'Garrison' },
    other: { label: 'Other', icon: '✦', col: '#d8c8a8', types: [], names: ['New'], suffix: 'Quarter' }
  };
  var ORDER = ['lumber', 'quarry', 'mines', 'farmland', 'fishing', 'market', 'homes', 'barracks', 'other'];
  var S = { mode: false, sim: null, list: [], pending: null, prod: new Map(), drag: null, ui: {}, V: null, edit: null, saveHooked: false, loadHooked: false, from: new WeakMap(), cardAt: 0,
    /* names on the map during play: off unless the player turns them on (remembered) */
    names: (function () { try { return localStorage.getItem('tcDistricts.names') === '1'; } catch (e) { return false; } })() };

  function eng() { return window.__engine; }
  function sim() { var e = eng(), gp = e && e.gameplay; return gp && gp.sim; }
  function inWorld() { return document.documentElement.classList.contains('tch-world') && !document.body.classList.contains('tc-watch'); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  /* ---- shapes: four corners on the ground (older saves kept a box) ---- */
  function ptsOf(d) {
    if (d.pts && d.pts.length >= 3) return d.pts;
    return [[d.x0, d.z0], [d.x1, d.z0], [d.x1, d.z1], [d.x0, d.z1]];
  }
  function inside(d, x, z) {
    var p = ptsOf(d), c = false;
    for (var i = 0, j = p.length - 1; i < p.length; j = i++) {
      var xi = p[i][0], zi = p[i][1], xj = p[j][0], zj = p[j][1];
      if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / (zj - zi) + xi)) c = !c;
    }
    return c;
  }
  function centre(d) { var p = ptsOf(d), x = 0, z = 0; p.forEach(function (q) { x += q[0]; z += q[1]; }); return { x: x / p.length, z: z / p.length }; }
  function area(p) { var a = 0; for (var i = 0, j = p.length - 1; i < p.length; j = i++) a += (p[j][0] + p[i][0]) * (p[j][1] - p[i][1]); return Math.abs(a / 2); }

  /* ---- saved with the realm ---- */
  function hookSave() {
    var e = eng(); if (!e) return;
    if (!e.__tcDistSave && typeof e.saveGame === 'function') {
      e.__tcDistSave = true; S.saveHooked = true; var os = e.saveGame.bind(e);
      /* catch up with a world that was just loaded before writing: the game may save before this layer's next frame */
      e.saveGame = function (label) { var r = os(label); try { follow(); } catch (err) {} try { if (r && typeof r === 'object' && r.sim && S.list.length) r.tcDistricts = S.list.map(function (d) { return { id: d.id, name: d.name, kind: d.kind, pts: ptsOf(d).map(function (q) { return [Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100]; }) }; }); } catch (err) {} return r; };
    }
    if (!e.__tcDistLoad && typeof e.loadSave === 'function') {
      e.__tcDistLoad = true; S.loadHooked = true; var ol = e.loadSave.bind(e);
      e.loadSave = function (save) { try { S.pending = save && Array.isArray(save.tcDistricts) ? save.tcDistricts : []; S.lastLoad = loadMark(save, S.pending); } catch (err) {} return ol(save); };
    }
  }
  /* a load may raise its world more than once (the game builds it, then swaps in the restored one): any
   * world that appears soon after a load, on the same seed and the save's clock, is that same realm */
  function loadMark(save, data) { return { data: data, at: performance.now(), seed: save && save.setup && save.setup.seed, time: save && save.sim && typeof save.sim.time === 'number' ? save.sim.time : null }; }
  function sameLoad(s, L) {
    if (!L || performance.now() - L.at > 20000 || L.time == null || !(s.time > 1)) return false;
    if (L.seed != null && s.world && s.world.seed != null && String(s.world.seed) !== String(L.seed)) return false;
    return Math.abs(s.time - L.time) < 90;
  }
  function follow() {
    var s = sim(); if (!s || s === S.sim) return;
    S.sim = s; S.prod = new Map(); S.from = new WeakMap();
    if (!S.pending && sameLoad(s, S.lastLoad)) S.pending = S.lastLoad.data;
    S.list = (S.pending || []).map(function (d) { var o = Object.assign({}, d); o.pts = ptsOf(d); delete o.x0; delete o.x1; delete o.z0; delete o.z1; return o; }); S.pending = null;
    closePanel(); render(true);
  }

  /* ---- what each district brings home ----
   * Where a load was picked up is noted the moment a worker is seen carrying it
   * (a felled tree, a quarry face, a field); when it is delivered it counts for
   * every district that holds that spot or the worker's workplace. */
  function watchCarry(s) {
    s.citizens.forEach(function (p) {
      if (p.kingdomId !== 0) return;
      if (p.carry && p.carry.amount > 0) { if (!S.from.has(p)) S.from.set(p, { x: p.x, z: p.z }); }
      else if (S.from.has(p)) S.from.delete(p);
    });
  }
  function counted(s, person, type, amount) {
    if (!person || person.kingdomId !== 0 || !(amount > 0) || !S.list.length) return;
    var b = person.jobId && s.buildings.get(person.jobId), at = S.from.get(person);
    S.from.delete(person);
    S.list.forEach(function (d) {
      if (!((at && inside(d, at.x, at.z)) || (b && inside(d, b.x, b.z)))) return;
      var a = S.prod.get(d.id) || (S.prod.set(d.id, []), S.prod.get(d.id));
      a.push({ t: s.time, type: type, n: amount });
      while (a.length && s.time - a[0].t > DAY) a.shift();
    });
  }
  function hookDelivery() {
    var V = window.__tcVillagers;
    if (!V || typeof V.delivery !== 'function' || V.delivery.__tcDist) return;
    var orig = V.delivery;
    V.delivery = function (s, person, type, amount) { try { counted(s, person, type, amount); } catch (err) {} return orig.apply(this, arguments); };
    V.delivery.__tcDist = true;
  }
  function dayTotals(d) {
    var s = sim(), a = S.prod.get(d.id) || [], out = {};
    a.forEach(function (q) { if (s && s.time - q.t <= DAY) out[q.type] = (out[q.type] || 0) + q.n; });
    return out;
  }
  function holdings(d) {
    var s = sim(), b = [], idle = 0, hands = 0, folk = 0;
    if (!s) return { list: b, idle: 0, hands: 0, folk: 0 };
    s.buildings.forEach(function (x) {
      if (x.kingdomId !== 0 || x.type === 'road' || !inside(d, x.x, x.z)) return;
      b.push(x);
      if (x.state === 'complete') {
        var w = (x.workers || []).length, want = x.desiredWorkers || 0;
        hands += w; if (want > w) idle += want - w;
        if (x.residents) folk += x.residents.length;
      }
    });
    return { list: b, idle: idle, hands: hands, folk: folk };
  }
  /* ---- a district grows: its character comes from the works standing in it or beside it ----
   * Three levels per kind, read from finished works only (so a district never flickers with the
   * day's output). The village layer (tc_village) dresses each level; production districts at
   * level 2 and 3 work a little faster (window.__tcDistrictBoost, read by the engine). */
  var GROW = {
    lumber: { core: ['woodcutter'], plus: ['sawmill'], steps: [1, 2, 2], names: ['Woodcutters’ clearing', 'Timber camp', 'Timber yard'], boost: true },
    quarry: { core: ['quarry'], plus: ['stonecutter'], steps: [1, 2, 2], names: ['Stone pit', 'Quarry', 'Stoneworks'], boost: true },
    mines: { core: ['coal_mine', 'iron_mine', 'gold_mine'], plus: ['blacksmith'], steps: [1, 2, 2], names: ['Mine head', 'Mining camp', 'Mining works'], boost: true },
    farmland: { core: ['farm', 'orchard'], plus: ['granary', 'bakery'], steps: [1, 3, 4], names: ['Fields', 'Farmstead', 'Farmland'], boost: true },
    fishing: { core: ['fishing_hut'], plus: ['port', 'shipyard'], steps: [1, 2, 2], names: ['Landing', 'Fishing hamlet', 'Harbour'], boost: true },
    market: { core: ['market', 'tavern', 'bakery', 'townhall', 'warehouse'], plus: ['market'], steps: [1, 2, 3], names: ['Corner stalls', 'Market street', 'Market square'] },
    homes: { core: ['house', 'townhouse', 'manor'], plus: ['well', 'chapel', 'church', 'tc_fountain', 'tc_garden', 'tc_statue'], steps: [2, 5, 8], names: ['Cottages', 'Lane', 'Quarter'] },
    barracks: { core: ['barracks', 'archery_range'], plus: ['watchtower', 'walltower'], steps: [1, 2, 2], names: ['Drill yard', 'Garrison', 'Stronghold'] }
  };
  var NEAR = 12;           /* a work this close to a district's edge counts as part of it (a hut beside its forest) */
  var BOOST = [0, 0, 0.05, 0.10];
  function distTo(d, x, z) {
    if (inside(d, x, z)) return 0;
    var p = ptsOf(d), m = 1e9;
    for (var i = 0; i < p.length; i++) {
      var a = p[i], b = p[(i + 1) % p.length], vx = b[0] - a[0], vz = b[1] - a[1], L2 = vx * vx + vz * vz;
      var t = L2 ? Math.max(0, Math.min(1, ((x - a[0]) * vx + (z - a[1]) * vz) / L2)) : 0;
      m = Math.min(m, Math.hypot(x - a[0] - vx * t, z - a[1] - vz * t));
    }
    return m;
  }
  function labelOf(t) { var W = window.__tcWorksData; return (W && W.o8[t] && W.o8[t].label) || t.replace(/_/g, ' '); }
  function orList(types) { var l = types.map(labelOf); return l.length < 2 ? l[0] : l.slice(0, -1).join(', ') + ' or ' + l[l.length - 1]; }
  var lvCache = new Map();
  function levelOf(d) {
    var G = GROW[d.kind], s = sim();
    if (!G || !s) return { level: 0, max: 0, name: '', next: '', boost: 0 };
    var key = s.buildingVersion + '|' + d.kind, hit = lvCache.get(d.id);
    if (hit && hit.key === key) return hit.res;
    var c = 0, p = 0;
    s.buildings.forEach(function (b) {
      if (b.kingdomId !== 0 || b.state !== 'complete') return;
      var isC = G.core.indexOf(b.type) >= 0, isP = G.plus.indexOf(b.type) >= 0;
      if (!isC && !isP) return;
      if (distTo(d, b.x, b.z) > NEAR) return;
      if (isC) c++; if (isP) p++;
    });
    var L = 0;
    if (c >= G.steps[0]) L = 1;
    if (c >= G.steps[1]) L = 2;
    if (c >= G.steps[2] && p >= 1) L = 3;
    var next = '';
    if (L < 3) {
      var want = G.steps[Math.min(L, 2)];
      if (c < want) next = 'raise ' + (want - c) + ' more ' + orList(G.core) + ' in or beside it';
      else next = 'raise a ' + orList(G.plus) + ' in or beside it';
    }
    var res = { level: L, max: 3, name: L ? G.names[L - 1] : '', next: next, boost: G.boost ? BOOST[L] : 0, core: c, plus: p };
    lvCache.set(d.id, { key: key, res: res });
    return res;
  }
  /* the faster hands: every finished work of a grown production district, by building id */
  var boostAt = 0;
  function boosts(now) {
    if (now - boostAt < 2000) return; boostAt = now;
    var s = sim(), m = new Map(); if (!s) return;
    S.list.forEach(function (d) {
      var lv = levelOf(d), G = GROW[d.kind]; if (!lv.boost) return;
      s.buildings.forEach(function (b) {
        if (b.kingdomId !== 0 || b.state !== 'complete') return;
        if (G.core.indexOf(b.type) < 0 && G.plus.indexOf(b.type) < 0) return;
        if (distTo(d, b.x, b.z) > NEAR) return;
        var v = 1 + lv.boost; if (!(m.get(b.id) >= v)) m.set(b.id, v);
      });
    });
    window.__tcDistrictBoost = m;
  }
  /* what the village layer needs to know to dress the districts again */
  function sig() {
    return S.list.map(function (d) { return d.id + ':' + d.kind + ':' + levelOf(d).level + ':' + ptsOf(d).map(function (q) { return q[0].toFixed(1) + ',' + q[1].toFixed(1); }).join(';'); }).join('|');
  }

  /* the timber card: the trees standing and the woodcutters at work in the district */
  function forest(d) {
    var s = sim(), trees = 0, felled = 0, cutters = 0;
    if (!s) return { trees: 0, felled: 0, cutters: 0 };
    (s.trees || []).forEach(function (t) { if (t && inside(d, t.x, t.z)) { if (t.alive) trees++; else felled++; } });
    s.citizens.forEach(function (p) {
      if (p.kingdomId !== 0 || !p.jobId) return;
      var b = s.buildings.get(p.jobId); if (!b || b.type !== 'woodcutter') return;
      if (inside(d, b.x, b.z) || inside(d, p.x, p.z)) cutters++;
    });
    return { trees: trees, felled: felled, cutters: cutters };
  }

  /* ---- the ground under the cursor ---- */
  function groundAt(cx, cy) {
    var e = eng(), cam = e.strategicCamera.camera, rect = e.renderer.domElement.getBoundingClientRect();
    var V = new cam.position.constructor((cx - rect.left) / rect.width * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1, 0.5).unproject(cam);
    var o = cam.position, dx = V.x - o.x, dy = V.y - o.y, dz = V.z - o.z, L = Math.hypot(dx, dy, dz); dx /= L; dy /= L; dz /= L;
    var prev = 0;
    for (var t = 0; t < 900; t += 1.5) {
      var x = o.x + dx * t, y = o.y + dy * t, z = o.z + dz * t, h = Math.max(0, e.heightAt(x, z));
      if (y <= h) {
        for (var k = 0; k < 6; k++) { var m = (prev + t) / 2, ym = o.y + dy * m, hm = Math.max(0, e.heightAt(o.x + dx * m, o.z + dz * m)); if (ym <= hm) t = m; else prev = m; }
        return { x: o.x + dx * t, z: o.z + dz * t };
      }
      prev = t;
    }
    return null;
  }
  /* the four screen corners of the drag, laid on the ground: what you drag is what you get */
  function dragShape(dr) {
    var c = [[dr.ax, dr.ay], [dr.bx, dr.ay], [dr.bx, dr.by], [dr.ax, dr.by]], out = [];
    for (var i = 0; i < 4; i++) { var g = groundAt(c[i][0], c[i][1]); if (!g) return null; out.push([g.x, g.z]); }
    return out;
  }

  /* ---- the page: button, hint, outlines, names, dialog, card ---- */
  function mount() {
    if (S.ui.root) return;
    var css = document.createElement('style');
    css.textContent = [
      '#tc-dist{position:fixed;inset:0;pointer-events:none;z-index:26}',
      '#tc-dist svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}',
      '#tc-dist .tcd-name{position:fixed;left:0;top:0;visibility:visible;pointer-events:auto;cursor:pointer;text-align:center;font:700 13px/1.15 Cinzel,Alegreya,Georgia,serif;letter-spacing:.06em;color:#fff3d8;text-shadow:0 1px 3px rgba(0,0,0,.9),0 0 8px rgba(0,0,0,.5);white-space:nowrap}',
      '#tc-dist .tcd-name:hover{color:#ffe6a0}',
      '#tc-dist .tcd-name small{display:block;font:600 11px/1.2 Alegreya,Georgia,serif;letter-spacing:.02em;color:#e8dcc0;opacity:.92}',
      '#tc-dist-pill{position:fixed;right:14px;bottom:52px;z-index:31;display:flex;align-items:center;gap:6px;padding:6px 12px;border-radius:8px;cursor:pointer;font-family:Alegreya,Georgia,serif;font-size:12px;font-weight:700;letter-spacing:.04em;color:#f3e6c8;background:rgba(58,38,20,.92);border:1px solid rgba(214,170,96,.6);box-shadow:0 6px 20px rgba(0,0,0,.35)}',
      '#tc-dist-pill:hover,#tc-dist-pill.on{border-color:#e3c26a;background:rgba(98,66,30,.95)}',
      '#tc-dist-pill .nm{margin-left:4px;padding:1px 7px;border-radius:5px;border:1px solid rgba(214,170,96,.45);font-size:10.5px;color:#cbb994;background:rgba(30,20,10,.5)}',
      '#tc-dist-pill .nm:hover{border-color:#e3c26a;color:#f3e6c8}#tc-dist-pill .nm.on{background:rgba(160,112,46,.85);border-color:#e3c26a;color:#fff3d8}',
      '#tc-dist-hint{position:fixed;left:50%;bottom:64px;transform:translateX(-50%);z-index:31;padding:7px 14px;border-radius:8px;background:rgba(46,30,16,.92);border:1px solid rgba(214,170,96,.6);color:#f3e6c8;font:600 12px Alegreya,Georgia,serif;pointer-events:none;display:none}',
      '#tc-dist-panel{position:fixed;right:150px;bottom:60px;z-index:32;width:300px;padding:12px 14px;border-radius:10px;background:rgba(46,30,16,.96);border:1px solid rgba(214,170,96,.6);box-shadow:0 10px 30px rgba(0,0,0,.45);color:#f3e6c8;font:13px/1.35 Alegreya,Georgia,serif;display:none}',
      '#tc-dist-panel h4{margin:0 0 8px;font:700 13px Cinzel,Alegreya,Georgia,serif;letter-spacing:.08em;color:#e3c26a}',
      '#tc-dist-panel input{width:100%;box-sizing:border-box;margin:0 0 8px;padding:6px 8px;border-radius:6px;border:1px solid rgba(214,170,96,.5);background:rgba(20,13,6,.7);color:#fff3d8;font:600 13px Alegreya,Georgia,serif}',
      '#tc-dist-panel .kinds{display:grid;grid-template-columns:repeat(3,1fr);gap:5px;margin-bottom:8px}',
      '#tc-dist-panel .kinds button,#tc-dist-panel .row button{padding:5px 4px;border-radius:6px;border:1px solid rgba(214,170,96,.35);background:rgba(80,54,28,.6);color:#f3e6c8;font:600 11.5px Alegreya,Georgia,serif;cursor:pointer}',
      '#tc-dist-panel .kinds button.on{border-color:#e3c26a;background:rgba(140,96,40,.75)}',
      '#tc-dist-panel .row{display:flex;gap:6px;justify-content:flex-end;margin-top:8px}',
      '#tc-dist-panel .row .go{border-color:#e3c26a;background:rgba(140,96,40,.85)}',
      '#tc-dist-panel .row .bad{border-color:rgba(200,90,80,.6);background:rgba(110,40,32,.6)}',
      '#tc-dist-panel .stat{margin:2px 0;color:#e8dcc0}#tc-dist-panel .stat b{color:#fff3d8}',
      '#tc-dist-panel .lvl{margin:0 0 6px;padding:5px 7px;border-radius:6px;background:rgba(227,194,106,.1);border:1px solid rgba(227,194,106,.25)}#tc-dist-panel .lvl .nx{color:#d8c8a8;font-size:12px}',
      'html.tch-on #tc-dist [data-tch-off],html.tch-on #tc-dist[data-tch-off] *{visibility:visible !important}'
    ].join('');
    document.head.appendChild(css);
    var root = S.ui.root = document.createElement('div'); root.id = 'tc-dist';
    root.innerHTML = '<svg></svg><div class="names"></div>';
    document.body.appendChild(root);
    S.ui.svg = root.querySelector('svg'); S.ui.names = root.querySelector('.names');
    var pill = S.ui.pill = document.createElement('button'); pill.id = 'tc-dist-pill'; pill.type = 'button';
    pill.innerHTML = '<span>⬚</span><span>Districts</span><span class="nm" title="Show or hide the district names on the map">Names</span>'; pill.title = 'Mark, name and manage the parts of your realm';
    pill.addEventListener('click', function (ev) {
      ev.stopPropagation();
      if (ev.target.closest('.nm')) { setNames(!S.names); return; }
      setMode(!S.mode);
    });
    pill.querySelector('.nm').classList.toggle('on', S.names);
    document.body.appendChild(pill);
    var hint = S.ui.hint = document.createElement('div'); hint.id = 'tc-dist-hint';
    hint.textContent = 'Drag on the ground to mark a district · click a district to see what it is · Esc to finish';
    document.body.appendChild(hint);
    var panel = S.ui.panel = document.createElement('div'); panel.id = 'tc-dist-panel';
    panel.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); });
    panel.addEventListener('keydown', function (ev) { ev.stopPropagation(); });
    document.body.appendChild(panel);
    S.ui.names.addEventListener('pointerdown', function (ev) { if (ev.target.closest('.tcd-name')) ev.stopPropagation(); });
    S.ui.names.addEventListener('click', function (ev) { var el = ev.target.closest('.tcd-name'); if (el) { ev.stopPropagation(); openCard(el.dataset.id); } });
  }
  function setMode(v) {
    S.mode = !!v; mount();
    S.ui.pill.classList.toggle('on', S.mode);
    S.ui.hint.style.display = S.mode ? 'block' : 'none';
    if (!S.mode) { if (S.edit && S.edit.rect) closePanel(); S.drag = null; }
  }
  function setNames(v) {
    S.names = !!v; try { localStorage.setItem('tcDistricts.names', S.names ? '1' : '0'); } catch (e) {}
    if (S.ui.pill) S.ui.pill.querySelector('.nm').classList.toggle('on', S.names);
    render(true);
  }
  function closePanel() { if (S.ui.panel) S.ui.panel.style.display = 'none'; S.edit = null; }

  function suggestName(kind) {
    var K = KINDS[kind], used = S.list.map(function (d) { return d.name; });
    for (var i = 0; i < K.names.length; i++) { var n = K.names[i] + ' ' + K.suffix; if (used.indexOf(n) < 0) return n; }
    return K.names[0] + ' ' + K.suffix + ' ' + (S.list.length + 1);
  }
  function kindButtons(cur) { return ORDER.map(function (k) { return '<button data-k="' + k + '" class="' + (k === cur ? 'on' : '') + '">' + KINDS[k].icon + ' ' + KINDS[k].label + '</button>'; }).join(''); }
  /* the new-district dialog: what it is for, what it is called */
  function openCreate(pts) {
    var probe = { pts: pts }, kind = guessKind(probe), panel = S.ui.panel;
    S.edit = { rect: pts, kind: kind, name: suggestName(kind), named: false };
    function draw() {
      panel.innerHTML = '<h4>A NEW DISTRICT</h4><div class="kinds">' + kindButtons(S.edit.kind) +
        '</div><input maxlength="28" value="' + esc(S.edit.name) + '"><div class="row"><button class="cancel">Cancel</button><button class="go">Found it</button></div>';
      var inp = panel.querySelector('input');
      inp.addEventListener('input', function () { S.edit.name = inp.value; S.edit.named = true; });
      inp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') panel.querySelector('.go').click(); });
      panel.querySelectorAll('.kinds button').forEach(function (b) { b.addEventListener('click', function () { S.edit.kind = b.dataset.k; if (!S.edit.named) S.edit.name = suggestName(S.edit.kind); draw(); }); });
      panel.querySelector('.cancel').addEventListener('click', closePanel);
      panel.querySelector('.go').addEventListener('click', function () {
        if (!S.edit || !S.edit.rect) return;
        var name = (S.edit.name || '').trim() || suggestName(S.edit.kind);
        S.list.push({ id: 'd' + Date.now().toString(36), name: name, kind: S.edit.kind, pts: S.edit.rect });
        closePanel(); render(true);
      });
    }
    draw(); panel.style.display = 'block';
  }
  /* what is mostly there already decides the first guess - workplaces weigh more than homes,
   * and a stand of trees counts toward timber */
  function guessKind(d) {
    var s = sim(), score = {};
    if (s) {
      s.buildings.forEach(function (b) {
        if (b.kingdomId !== 0 || !inside(d, b.x, b.z)) return;
        ORDER.forEach(function (k) { if (KINDS[k].types.indexOf(b.type) >= 0) score[k] = (score[k] || 0) + (k === 'homes' ? 0.3 : 1.5); });
      });
      var trees = 0; (s.trees || []).forEach(function (t) { if (t && t.alive && inside(d, t.x, t.z)) trees++; });
      if (trees >= 12) score.lumber = (score.lumber || 0) + Math.min(3, trees / 15);
    }
    var best = 'other', n = 0; for (var k in score) if (score[k] > n) { n = score[k]; best = k; }
    return best;
  }
  /* a district's card - it keeps itself current while it is open */
  function openCard(id) {
    var d = S.list.find(function (q) { return q.id === id; }); if (!d) return;
    mount();
    var panel = S.ui.panel; S.edit = { id: id };
    function stats() {
      var h = holdings(d), tot = dayTotals(d), kinds = {};
      h.list.forEach(function (b) { var n = b.type.replace(/_/g, ' ') + (b.state === 'complete' ? '' : ' (building)'); kinds[n] = (kinds[n] || 0) + 1; });
      var goods = Object.keys(tot).sort(function (a, b) { return tot[b] - tot[a]; }).map(function (k) { return '<b>' + Math.round(tot[k]) + '</b> ' + k; }).join(', ') || 'nothing yet';
      var lv = levelOf(d), html = '';
      if (lv.max) html += '<div class="stat lvl">' + (lv.level ? 'Level <b>' + lv.level + '</b> of 3 · <b>' + esc(lv.name) + '</b>' : 'Not grown yet') +
        (lv.boost ? ' · its workers work <b>' + Math.round(lv.boost * 100) + '%</b> faster' : '') +
        (lv.next ? '<br><span class="nx">To grow: ' + esc(lv.next) + '.</span>' : ' · fully grown') + '</div>';
      html += '<div class="stat">Brought home in the last day: ' + goods + '</div>';
      if (d.kind === 'lumber') {
        var f = forest(d);
        html += '<div class="stat">Trees standing: <b>' + f.trees + '</b>' + (f.felled ? ' · <b>' + f.felled + '</b> stumps' : '') + ' · woodcutters at work: <b>' + f.cutters + '</b></div>';
      }
      html += '<div class="stat">Buildings: ' + (Object.keys(kinds).map(function (k) { return '<b>' + kinds[k] + '</b> ' + esc(k); }).join(', ') || 'none yet') + '</div>' +
        '<div class="stat">At work here: <b>' + h.hands + '</b> hands' + (h.idle ? ' · <b>' + h.idle + '</b> places unfilled' : '') + (h.folk ? ' · <b>' + h.folk + '</b> living here' : '') + '</div>';
      return html;
    }
    function draw() {
      var K = KINDS[d.kind] || KINDS.other;
      panel.innerHTML = '<h4>' + K.icon + ' ' + esc(K.label.toUpperCase()) + '</h4><input maxlength="28" value="' + esc(d.name) + '">' +
        '<div class="live">' + stats() + '</div>' +
        '<div class="kinds" style="margin-top:8px">' + kindButtons(d.kind) + '</div>' +
        '<div class="row"><button class="bad">Remove</button><button class="go">Done</button></div>';
      var inp = panel.querySelector('input');
      inp.addEventListener('change', function () { d.name = inp.value.trim() || d.name; render(true); });
      inp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { d.name = inp.value.trim() || d.name; render(true); inp.blur(); } });
      panel.querySelectorAll('.kinds button').forEach(function (b) { b.addEventListener('click', function () { d.kind = b.dataset.k; render(true); draw(); }); });
      panel.querySelector('.bad').addEventListener('click', function () { S.list = S.list.filter(function (q) { return q !== d; }); S.prod.delete(d.id); closePanel(); render(true); });
      panel.querySelector('.go').addEventListener('click', function () { d.name = inp.value.trim() || d.name; closePanel(); render(true); });
    }
    S.edit.refresh = function () { var live = panel.querySelector('.live'); if (live && S.list.indexOf(d) >= 0) live.innerHTML = stats(); else closePanel(); };
    draw(); panel.style.display = 'block';
  }

  /* ---- drawing a district: drag on the ground while the district view is open ---- */
  function onDown(ev) {
    if (!S.mode || ev.button !== 0 || !inWorld()) return;
    var c = eng() && eng().renderer && eng().renderer.domElement; if (ev.target !== c) return;
    if (!groundAt(ev.clientX, ev.clientY)) return;
    ev.stopPropagation(); ev.preventDefault();
    if (S.edit && S.edit.rect) closePanel();
    S.drag = { ax: ev.clientX, ay: ev.clientY, bx: ev.clientX, by: ev.clientY };
  }
  function onMove(ev) { if (!S.drag) return; ev.stopPropagation(); S.drag.bx = ev.clientX; S.drag.by = ev.clientY; }
  function onUp(ev) {
    if (!S.drag) return; ev.stopPropagation();
    var dr = S.drag; S.drag = null;
    if (Math.abs(dr.bx - dr.ax) < 12 || Math.abs(dr.by - dr.ay) < 12) {
      /* a click, not a drag: open the district under the cursor (the smallest, where they overlap) */
      if (Math.abs(dr.bx - dr.ax) < 6 && Math.abs(dr.by - dr.ay) < 6) {
        var g = groundAt(dr.bx, dr.by), hit = null, ha = 1e18;
        if (g) S.list.forEach(function (d) { if (inside(d, g.x, g.z)) { var a2 = area(ptsOf(d)); if (a2 < ha) { ha = a2; hit = d; } } });
        if (hit) openCard(hit.id); else closePanel();
      }
      return;
    }
    var pts = dragShape(dr);
    if (!pts || area(pts) < 60) return;
    openCreate(pts);
  }
  window.addEventListener('pointerdown', onDown, true);
  window.addEventListener('pointermove', onMove, true);
  window.addEventListener('pointerup', onUp, true);
  window.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Escape') return;
    if (S.mode) { setMode(false); ev.stopPropagation(); }
    else if (S.edit && S.ui.panel && S.ui.panel.style.display === 'block') { closePanel(); ev.stopPropagation(); }
  }, true);

  /* ---- every frame: outlines and names over the land ---- */
  var lastNames = '';
  function render(force) { if (force) lastNames = ''; }
  function proj(x, z, lift, rect, cam) {
    var e = eng(); S.V.set(x, Math.max(0, e.heightAt(x, z)) + lift, z).project(cam);
    return S.V.z > 1 ? null : [rect.left + (S.V.x * 0.5 + 0.5) * rect.width, rect.top + (-S.V.y * 0.5 + 0.5) * rect.height];
  }
  /* ---- the borders, drawn ON the land (v2.1): a ribbon laid over the terrain along each district's
   * edge, a thin dark rim so it reads on grass, and the faintest tint inside. Real ground meshes:
   * they sit still as the camera moves and hide behind trees and houses like anything on the ground.
   * Shown only while the district view is open. ---- */
  var G3 = { T: null, scene: null, meshes: [], sig: '', drag: [], dragSig: '' };
  function three() {
    var e = eng(); if (!e || !e.scene) return null;
    if (G3.T && G3.scene === e.scene) return G3.T;
    var mesh = null, basic = null;
    e.scene.traverse(function (o) {
      if (!mesh && o.isMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position && o.geometry.index) mesh = o;
      if (!basic && o.material && o.material.type === 'MeshBasicMaterial') basic = o.material.constructor;
    });
    if (!mesh || !basic) return null;
    clearGround(G3.meshes); clearGround(G3.drag); G3.sig = ''; G3.dragSig = '';
    G3.scene = e.scene;
    /* the scene's own attribute class may be a float-only kind: the index needs the plain one, which keeps a Uint32Array */
    var A = mesh.geometry.attributes.position.constructor, IA = A;
    while (IA && !(new IA(new Uint32Array([1]), 1).array instanceof Uint32Array)) IA = Object.getPrototypeOf(IA);
    G3.T = { Mesh: mesh.constructor, Geo: mesh.geometry.constructor, Attr: A, IAttr: IA || A, Basic: basic };
    return G3.T;
  }
  function clearGround(list) {
    list.forEach(function (m) { if (m.parent) m.parent.remove(m); try { m.geometry.dispose(); m.material.dispose(); } catch (err) {} });
    list.length = 0;
  }
  function groundY(x, z) { var e = eng(); return Math.max(0.05, e.heightAt(x, z)); }
  function meshOf(T, pos, idx, col, opacity, order) {
    var g = new T.Geo();
    g.setAttribute('position', new T.Attr(new Float32Array(pos), 3));
    g.setIndex(new T.IAttr(new Uint32Array(idx), 1));
    var m = new T.Mesh(g, new T.Basic({ color: col, transparent: true, opacity: opacity, side: 2, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    m.frustumCulled = false; m.renderOrder = order; m.matrixAutoUpdate = false; m.updateMatrix();
    return m;
  }
  /* a closed ribbon along the polygon, every vertex draped on the terrain */
  function ribbon(T, p, width, lift, col, opacity, order) {
    var S2 = [], i, k;
    for (i = 0; i < p.length; i++) {
      var a = p[i], b = p[(i + 1) % p.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.6));
      for (k = 0; k < n; k++) S2.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
    }
    var N = S2.length, pos = [], idx = [], hw = width / 2;
    for (i = 0; i < N; i++) {
      var pr = S2[(i - 1 + N) % N], nx = S2[(i + 1) % N], dx = nx[0] - pr[0], dz = nx[1] - pr[1], L = Math.hypot(dx, dz) || 1;
      var ox = -dz / L * hw, oz = dx / L * hw, q = S2[i];
      pos.push(q[0] + ox, groundY(q[0] + ox, q[1] + oz) + lift, q[1] + oz, q[0] - ox, groundY(q[0] - ox, q[1] - oz) + lift, q[1] - oz);
    }
    for (i = 0; i < N; i++) { var j = (i + 1) % N, a0 = i * 2, b0 = j * 2; idx.push(a0, b0, a0 + 1, b0, b0 + 1, a0 + 1); }
    return meshOf(T, pos, idx, col, opacity, order);
  }
  /* the faint tint: a draped grid of the cells whose middles lie inside */
  function tint(T, d, col, opacity) {
    var p = ptsOf(d), x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, pos = [], idx = [], STEP = 1.5;
    p.forEach(function (q) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[1]); z1 = Math.max(z1, q[1]); });
    for (var x = x0; x < x1; x += STEP) for (var z = z0; z < z1; z += STEP) {
      if (!inside(d, x + STEP / 2, z + STEP / 2)) continue;
      var v = pos.length / 3;
      [[x, z], [x + STEP, z], [x + STEP, z + STEP], [x, z + STEP]].forEach(function (c) { pos.push(c[0], groundY(c[0], c[1]) + 0.05, c[1]); });
      idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
    }
    if (!idx.length) return null;
    return meshOf(T, pos, idx, col, opacity, 1);
  }
  function groundSig() { return S.list.map(function (d) { return d.id + ':' + d.kind + ':' + ptsOf(d).map(function (q) { return q[0].toFixed(1) + ',' + q[1].toFixed(1); }).join(';'); }).join('|'); }
  function drawGround() {
    var T = three(); if (!T) return;
    var show = S.mode && inWorld();
    if (show) {
      var sg = groundSig();
      if (sg !== G3.sig) {
        clearGround(G3.meshes); G3.sig = sg;
        S.list.forEach(function (d) {
          var K = KINDS[d.kind] || KINDS.other, p = ptsOf(d), f = tint(T, d, K.col, 0.14);
          if (f) G3.meshes.push(f);
          G3.meshes.push(ribbon(T, p, 0.9, 0.07, '#24170b', 0.4, 2));
          G3.meshes.push(ribbon(T, p, 0.52, 0.09, K.col, 0.95, 3));
        });
        G3.meshes.forEach(function (m) { G3.scene.add(m); });
      }
    }
    G3.meshes.forEach(function (m) { m.visible = show; });
    /* the district being drawn */
    var pts = S.drag && dragShape(S.drag), ds = pts ? pts.map(function (q) { return q[0].toFixed(1) + ',' + q[1].toFixed(1); }).join(';') : '';
    if (ds !== G3.dragSig) {
      clearGround(G3.drag); G3.dragSig = ds;
      if (pts) { G3.drag.push(ribbon(T, pts, 0.62, 0.07, '#24170b', 0.4, 2), ribbon(T, pts, 0.34, 0.09, '#f3e6c8', 0.95, 3)); G3.drag.forEach(function (m) { G3.scene.add(m); }); }
    }
  }
  function safe3(fn) { try { fn(); } catch (err) { if (!S.groundErr) { S.groundErr = String(err); try { console.warn('[tc_districts] ground borders:', err); } catch (e2) {} } } }
  function frame(now) {
    requestAnimationFrame(frame);
    hookSave(); hookDelivery(); follow(); boosts(now);
    var s = sim(); if (s && S.list.length) watchCarry(s);
    safe3(drawGround);
    if (!inWorld()) { if (S.ui.root) { S.ui.root.style.display = 'none'; S.ui.pill.style.display = 'none'; S.ui.hint.style.display = 'none'; S.ui.panel.style.display = 'none'; } return; }
    mount(); S.ui.root.style.display = ''; S.ui.pill.style.display = ''; if (S.mode) S.ui.hint.style.display = 'block';
    if (S.edit && S.edit.refresh && now - S.cardAt > 1000 && document.activeElement !== S.ui.panel.querySelector('input')) { S.cardAt = now; S.edit.refresh(); }
    var e = eng(), cam = e.strategicCamera.camera, rect = e.renderer.domElement.getBoundingClientRect();
    if (!S.V) S.V = new cam.position.constructor();
    var names = [];
    S.list.forEach(function (d) {
      var K = KINDS[d.kind] || KINDS.other;
      var m = centre(d), c = proj(m.x, m.z, 3.2, rect, cam);
      if (c) {
        var tot = dayTotals(d), top = Object.keys(tot).sort(function (a, b) { return tot[b] - tot[a]; }).slice(0, 2).map(function (k) { return Math.round(tot[k]) + ' ' + k; }).join(' · ');
        var dist = Math.hypot(m.x - cam.position.x, m.z - cam.position.z), sc = Math.max(0.75, Math.min(1.1, 80 / dist));
        var lvn = levelOf(d).name, sub = [lvn, top ? top + ' a day' : ''].filter(Boolean).join(' · ');
        names.push('<div class="tcd-name" data-id="' + d.id + '" style="transform:translate(' + c[0].toFixed(0) + 'px,' + c[1].toFixed(0) + 'px) translate(-50%,-100%) scale(' + sc.toFixed(2) + ')">' + K.icon + ' ' + esc(d.name) + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</div>');
      }
    });
    /* names: always in the district view; during play only when the player has turned them on */
    var html = (S.mode || S.names) ? names.join('') : '';
    if (html !== lastNames) { S.ui.names.innerHTML = html; lastNames = html; }
  }
  requestAnimationFrame(frame);
  /* the save hooks must be in place before the player can press Continue: a slow page may draw
   * few frames, so they are also tried on a short timer until they hold */
  /* a new game may bring a new engine that calls loadSave the moment it is mounted: wrap every engine
   * the instant it is assigned (chaining any accessor another layer already set), and keep a light
   * timer as a backstop. 'Hooked' is remembered on each engine, never once for all. */
  (function () {
    if (window.__tcDistEngineProp) return; window.__tcDistEngineProp = true;
    try {
      var d = Object.getOwnPropertyDescriptor(window, '__engine'), g = d && d.get, st = d && d.set, cur = d && !d.get ? d.value : undefined;
      if ((d && d.get && !d.set) || (d && d.configurable === false)) return;
      Object.defineProperty(window, '__engine', {
        configurable: true,
        get: function () { return g ? g.call(window) : cur; },
        set: function (v) { if (st) st.call(window, v); else cur = v; try { hookSave(); } catch (err) {} }
      });
    } catch (err) {}
  })();
  setInterval(function () { try { hookSave(); } catch (err) {} }, 200);

  window.__tcDistricts = {
    get list() { return S.list; }, get mode() { return S.mode; }, setMode: setMode, open: openCard,
    add: function (d) { var o = Object.assign({ id: 'd' + Date.now().toString(36) + S.list.length, kind: 'other' }, d); if (!o.name) o.name = suggestName(o.kind); o.pts = ptsOf(o); S.list.push(o); render(true); return o; },
    totals: dayTotals, holdings: holdings, forest: forest, inside: inside, KINDS: KINDS, _counted: counted,
    levelOf: levelOf, ptsOf: ptsOf, sig: sig, distTo: distTo, GROW: GROW
  };
})();
