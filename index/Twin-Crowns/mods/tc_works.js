/* =========================================================================
 * TWIN CROWNS - THE BOOK OF WORKS (tc_works.js)                         v1.0
 * =========================================================================
 * A book of every work the realm can raise, opened by the player alone
 * (the "Book of Works" button, bottom right, or B). Nothing pops up.
 *
 *   EACH PAGE      what the work does, where it likes to stand, what it costs
 *                  and where those materials come from, what it makes and
 *                  from what, what it does for the homes around it, which
 *                  works it leads to, and how many stand in your realm.
 *                  Every line is read from the game's own registry
 *                  (window.__tcWorksData, exposed by the engine) - nothing
 *                  is a copy, so the book can never drift from the game.
 *   THE DRAWINGS   every work is drawn from its true 3D model:
 *                    not yet reached   - a faded silhouette of its shape
 *                    open to you       - a pencil sketch: the plan
 *                    raised in realm   - the full-colour likeness
 *                  Homes show all three ranks: Cottage, Lofted, Fine house.
 *   DISCOVERY      a work your realm has just reached is marked new: a gold
 *                  dot on its build button, on its tab and in the book, until
 *                  you read its page or raise one. The works you start with
 *                  are known already. The marks are saved with the realm.
 *   THE ERA LINE   how far the realm stands from the next era (works and
 *                  souls), so you can see what is coming.
 *
 * Reachable as window.__tcWorks.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcWorks) return;

  var RES = { wood: 'wood', stone: 'stone', planks: 'planks', cutstone: 'cut stone', tools: 'tools', coal: 'coal', iron: 'iron', gold: 'gold', food: 'food', bread: 'bread' };
  /* what the gatherers bring in (the engine's brains carry no output field; the recipe works do) */
  var MAKES = { woodcutter: 'wood', quarry: 'stone', coal_mine: 'coal', iron_mine: 'iron', gold_mine: 'gold', farm: 'food', orchard: 'food', fishing_hut: 'food' };
  var FACTOR = { water: 'water', joy: 'joy', faith: 'faith', safety: 'safety' };
  /* the wall family lives in tc_walls' cube system: never raise a stand-in, draw one that stands */
  var NO_STUDIO = { wood_wall: 1, stone_wall: 1, gate: 1, gatehouse: 1, walltower: 1, watchtower: 1 };
  var CHAPTERS = [['housing', 'Homes'], ['food', 'Food'], ['industry', 'Industry & crafts'], ['town', 'Town'], ['culture', 'Faith'], ['ornament', 'Ornaments'], ['arms', 'Defence & arms']];
  var TAB = { housing: 'Housing', food: 'Food', industry: 'Industry', town: 'Town', culture: 'Culture', war: 'War', defense: 'Defence' };
  var CAT_NAME = { housing: 'Homes', food: 'Food', industry: 'Industry', town: 'Town', culture: 'Faith', war: 'Arms', defense: 'Defence' };

  var S = {
    open: false, sim: null, seen: null, pending: null, sel: null, art: new Map(), queue: [], queued: {}, R: null, lights: null,
    ui: {}, saveHooked: false, loadHooked: false, lastTick: 0, order: null, listSig: '', pageSig: ''
  };

  function eng() { return window.__engine; }
  function sim() { var e = eng(), gp = e && e.gameplay; return gp && gp.sim; }
  function D() { return window.__tcWorksData; }
  function inWorld() { return document.documentElement.classList.contains('tch-world') && !document.body.classList.contains('tc-watch'); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function creative(s) { return !!(s && s.rules && s.rules.unlockAllBuildings); }
  function eraNow(s) { try { return s.eraOf(0) || 0; } catch (e) { return 0; } }
  function realmName(s) { return (s && s.kingdoms && s.kingdoms[0] && s.kingdoms[0].name) || 'your realm'; }
  function available(s, t) { var d = D().o8[t]; return creative(s) || (d.era || 0) <= eraNow(s); }
  function chapterOf(t) { var d = D().o8[t]; if (/^tc_/.test(t)) return 'ornament'; if (d.category === 'war' || d.category === 'defense') return 'arms'; return d.category; }
  function eraName(i) { return (D().eras[i] || 'Founding'); }

  /* the works in the engine's own menu order, then anything mods added */
  function ordered() {
    if (S.order) return S.order;
    var d = D(), seen = {}, out = [];
    function push(t) { if (d.o8[t] && !seen[t]) { seen[t] = 1; out.push(t); } }
    [d.cats.housing, ['castle'], d.cats.food, d.cats.industry, d.cats.town, d.cats.culture, d.cats.defense, d.cats.war].forEach(function (l) { (l || []).forEach(push); });
    Object.keys(d.o8).sort(function (a, b) { return (d.o8[a].era || 0) - (d.o8[b].era || 0) || String(d.o8[a].label).localeCompare(d.o8[b].label); }).forEach(push);
    return (S.order = out);
  }
  function counts(s) {
    var c = {};
    s.buildings.forEach(function (b) { if (b.kingdomId !== 0) return; var o = c[b.type] || (c[b.type] = { done: 0, building: 0 }); if (b.state === 'complete') o.done++; else o.building++; });
    return c;
  }
  function outputsOf(t) {
    var d = D().o8[t], out = [];
    if (MAKES[t]) out.push(MAKES[t]);
    if (d.recipe && d.recipe.out) Object.keys(d.recipe.out).forEach(function (r) { if (d.recipe.out[r] > 0 && out.indexOf(r) < 0) out.push(r); });
    return out;
  }
  function producersOf(r) { return ordered().filter(function (t) { return outputsOf(t).indexOf(r) >= 0; }); }
  function consumersOf(r, self) {
    var o8 = D().o8;
    return ordered().filter(function (t) {
      if (t === self) return false;
      var d = o8[t];
      return (d.cost && d.cost[r] > 0) || (d.recipe && d.recipe.in && d.recipe.in[r] > 0) || (d.service && d.service.supplies && d.service.supplies[r] > 0);
    });
  }
  function amounts(o) { return Object.keys(o || {}).filter(function (k) { return o[k] > 0; }).map(function (k) { return o[k] + ' ' + (RES[k] || k); }).join(', '); }

  /* ---- discovery: what this realm has read ---- */
  function hookSave() {
    var e = eng(); if (!e) return;
    if (!e.__tcWorksSave && typeof e.saveGame === 'function') {
      e.__tcWorksSave = true; S.saveHooked = true; var os = e.saveGame.bind(e);
      /* catch up with a world that was just loaded before writing: the game may save before this layer's next frame */
      e.saveGame = function (label) { var r = os(label); try { var s0 = sim(); if (s0) { follow(s0); initSeen(s0); } } catch (err) {} try { if (r && typeof r === 'object' && r.sim && S.seen) r.tcWorks = { seen: Array.from(S.seen) }; } catch (err) {} return r; };
    }
    if (!e.__tcWorksLoad && typeof e.loadSave === 'function') {
      e.__tcWorksLoad = true; S.loadHooked = true; var ol = e.loadSave.bind(e);
      e.loadSave = function (save) { try { S.pending = save && save.tcWorks && Array.isArray(save.tcWorks.seen) ? save.tcWorks.seen : null; S.lastLoad = { data: S.pending, at: performance.now(), seed: save && save.setup && save.setup.seed, time: save && save.sim && typeof save.sim.time === 'number' ? save.sim.time : null }; } catch (err) {} return ol(save); };
    }
  }
  /* a load may raise its world more than once: a world that appears soon after a load, on the same seed
   * and the save's clock, is that same realm (a new game starts its clock at nought) */
  function sameLoad(s, L) {
    if (!L || !L.data || performance.now() - L.at > 20000 || L.time == null || !(s.time > 1)) return false;
    if (L.seed != null && s.world && s.world.seed != null && String(s.world.seed) !== String(L.seed)) return false;
    return Math.abs(s.time - L.time) < 90;
  }
  function follow(s) {
    if (s === S.sim) return;
    if (!S.pending && sameLoad(s, S.lastLoad)) S.pending = S.lastLoad.data;
    S.sim = s; S.seen = S.pending ? new Set(S.pending) : null; S.pending = null; S.sel = null; S.listSig = ''; S.pageSig = '';
  }
  /* the works a realm starts with (or already had, in a save from before the book) are known */
  function initSeen(s) { if (!S.seen) S.seen = new Set(ordered().filter(function (t) { return available(s, t); })); }
  function unread(s) { return ordered().filter(function (t) { return available(s, t) && !S.seen.has(t); }); }
  function markSeen(t) { if (S.seen && !S.seen.has(t)) { S.seen.add(t); S.listSig = ''; } }

  /* the gold dot on the build bar: the engine's own buttons carry the work's description as their title */
  function typeByTitle(ti) {
    var o8 = D().o8;
    for (var t in o8) { var d = o8[t]; if (d.desc && ti.indexOf(d.desc) === 0) return t; }
    return null;
  }
  function markBar(list) {
    var set = {}, cats = {}, o8 = D().o8;
    list.forEach(function (t) { set[t] = 1; cats[o8[t].category] = 1; });
    document.querySelectorAll('button[title]').forEach(function (b) {
      var t = typeByTitle(b.getAttribute('title') || '');
      if (!t) return;
      if (set[t]) { if (!b.hasAttribute('data-tcw-new')) b.setAttribute('data-tcw-new', ''); }
      else if (b.hasAttribute('data-tcw-new')) b.removeAttribute('data-tcw-new');
    });
    /* the new HUD's cards (tc_hud) mirror the engine's buttons: matched by the work's exact name */
    document.querySelectorAll('.tch-card').forEach(function (b) {
      var nm = b.querySelector('.tch-card-name'), lbl = nm ? (nm.textContent || '').trim() : '', t = null;
      for (var k in o8) if (o8[k].label === lbl) { t = k; break; }
      if (!t) return;
      if (set[t]) { if (!b.hasAttribute('data-tcw-new')) b.setAttribute('data-tcw-new', ''); }
      else if (b.hasAttribute('data-tcw-new')) b.removeAttribute('data-tcw-new');
    });
    document.querySelectorAll('button[aria-pressed]').forEach(function (b) {
      var txt = (b.textContent || '').trim(), hit = null;
      for (var k in TAB) if (TAB[k] === txt) hit = k;
      if (!hit) return;
      if (cats[hit]) { if (!b.hasAttribute('data-tcw-new')) b.setAttribute('data-tcw-new', ''); }
      else if (b.hasAttribute('data-tcw-new')) b.removeAttribute('data-tcw-new');
    });
  }

  /* ---- the drawings: every work from its true model ---- */
  function studioReady() {
    var e = eng(), br = e && e.gameplay && e.gameplay.buildingRender;
    if (!br) return null;
    if (!S.R) {
      var R = new e.renderer.constructor({ antialias: true, alpha: true, preserveDrawingBuffer: true });
      R.setPixelRatio(1); R.toneMapping = e.renderer.toneMapping; R.toneMappingExposure = e.renderer.toneMappingExposure; R.outputColorSpace = e.renderer.outputColorSpace;
      S.R = R;
    }
    if (!S.lights) {
      var root = br.group; while (root.parent) root = root.parent;
      var Dir = null, Hemi = null;
      root.traverse(function (o) { if (o.isDirectionalLight && !Dir) Dir = o.constructor; if (o.isHemisphereLight && !Hemi) Hemi = o.constructor; });
      if (!Dir || !Hemi) return null;
      S.lights = { Scene: root.constructor, Dir: Dir, Hemi: Hemi };
    }
    return br;
  }
  function shoot(meshes, W, H) {
    var e = eng(), V3 = e.strategicCamera.camera.position.constructor, L = S.lights;
    var scene = new L.Scene();
    scene.add(new L.Hemi(0xe9eef0, 0x8a7458, 1.05));
    var sun = new L.Dir(0xfff0d8, 2.3); scene.add(sun); scene.add(sun.target);
    meshes.forEach(function (m) { scene.add(m); });
    scene.updateMatrixWorld(true);
    var mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9], v = new V3();
    meshes.forEach(function (o) {
      var p = o.geometry && o.geometry.attributes && o.geometry.attributes.position; if (!p) return;
      var st = Math.max(1, Math.floor(p.count / 900));
      for (var i = 0; i < p.count; i += st) {
        v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
        if (!isFinite(v.x) || !isFinite(v.y) || !isFinite(v.z) || v.y < -400) continue;
        if (v.x < mn[0]) mn[0] = v.x; if (v.y < mn[1]) mn[1] = v.y; if (v.z < mn[2]) mn[2] = v.z;
        if (v.x > mx[0]) mx[0] = v.x; if (v.y > mx[1]) mx[1] = v.y; if (v.z > mx[2]) mx[2] = v.z;
      }
    });
    if (mn[0] > mx[0]) return null;
    var c = new V3((mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2), r = Math.hypot(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) / 2;
    sun.position.set(c.x + 26, c.y + 48, c.z + 34); sun.target.position.copy(c); sun.target.updateMatrixWorld();
    var cam = new e.strategicCamera.camera.constructor(26, W / H, 0.1, 4000);
    cam.position.copy(c).addScaledVector(new V3(0.58, 0.52, 0.78).normalize(), r / Math.sin(13 * Math.PI / 180) * 0.86);
    cam.lookAt(c);
    S.R.setSize(W, H, false); S.R.setClearColor(0x000000, 0); S.R.render(scene, cam);
    return S.R.domElement.toDataURL('image/webp', 0.9);
  }
  function castleOf(s) { var c = null; s.buildings.forEach(function (b) { if (!c && b.kingdomId === 0 && b.type === 'castle') c = b; }); return c; }
  function draw(t, tier) {
    var s = sim(), br = studioReady(), d = D().o8[t]; if (!br || !s || !d) return null;
    var W = 320, H = 240, meshes = [];
    if (NO_STUDIO[t]) {
      var real = null;
      br.entries.forEach(function (en) { if (!real && en.building.type === t && en.building.kingdomId === 0 && en.building.state === 'complete' && en.__tcBed) real = en; });
      var sl = real && window.__tcPerfMod && window.__tcPerfMod.sliceGeometry && window.__tcPerfMod.sliceGeometry(real.building.id);
      if (!sl) return null;
      var m = new sl.Mesh(sl.geometry, sl.material); m.frustumCulled = false; meshes.push(m);
      var url = shoot(meshes, W, H); sl.geometry.dispose(); return url;
    }
    var c = castleOf(s); if (!c) return null;
    var fake = { id: '__tcw_' + t + '_' + (tier || 0), type: t, kingdomId: 0, x: c.x, z: c.z, y: c.y, rot: 0, w: d.cells.w, d: d.cells.d, state: 'complete', tier: tier || 0,
      progress: 1, builders: [], workers: [], residents: [], production: {}, stock: {}, input: {}, needs: {}, inbound: {} };
    var en = br.createEntry(fake), out = null;
    try {
      en.group.updateMatrixWorld(true);
      en.group.traverse(function (o) {
        if (!o.isMesh || !o.visible || !o.geometry || o.isInstancedMesh) return;
        /* the engine parks empty parts as a 3-vertex stub far below the world - leave them out of the picture */
        var pa = o.geometry.attributes && o.geometry.attributes.position; if (!pa || pa.count <= 3) return;
        var k = new o.constructor(o.geometry, o.material); k.matrixAutoUpdate = false; k.matrix.copy(o.matrixWorld); k.frustumCulled = false; meshes.push(k);
      });
      out = shoot(meshes, W, H);
    } finally {
      try { br.disposeEntry(en); } catch (err) { try { br.group.remove(en.group); } catch (e2) {} }
    }
    return out;
  }
  function artKey(t, tier) { return t + '|' + (tier || 0); }
  function artImg(t, tier, cls) {
    var k = artKey(t, tier), u = S.art.get(k);
    if (u === undefined && !S.queued[k]) { S.queued[k] = 1; S.queue.push({ t: t, tier: tier || 0, k: k }); }
    return '<img class="' + (cls || '') + '" data-art="' + k + '"' + (u ? ' src="' + u + '"' : '') + ' alt="">';
  }
  function drawSome(budgetMs) {
    var t0 = performance.now();
    while (S.queue.length && performance.now() - t0 < budgetMs) {
      var j = S.queue.shift(), u = null;
      try { u = draw(j.t, j.tier); } catch (err) { u = null; }
      /* a wall-family work not yet raised is retried once one stands */
      if (!u && NO_STUDIO[j.t]) { delete S.queued[j.k]; S.art.delete(j.k); }
      else S.art.set(j.k, u || '');
      if (u) S.ui.root.querySelectorAll('img[data-art="' + j.k + '"]').forEach(function (im) { im.src = u; });
    }
  }

  /* the drawings fill in on their own short loop, not on the game's frames (a busy realm may draw few frames) */
  function pump() {
    if (S.pumping) return; S.pumping = true;
    (function step() {
      if (!S.open || !S.queue.length) { S.pumping = false; return; }
      drawSome(28); setTimeout(step, 0);
    })();
  }

  /* ---- the book ---- */
  function css() {
    return [
      '#tc-works{position:fixed;inset:0;z-index:45;display:none;align-items:center;justify-content:center;background:rgba(14,9,4,.55)}',
      '#tc-works.on{display:flex}',
      '#tc-works *{box-sizing:border-box}',
      '#tc-works .bk{position:relative;display:flex;width:min(980px,95vw);height:min(650px,88vh);padding:12px;border-radius:12px;background:linear-gradient(160deg,#4d321b,#34210f);border:1px solid #8a6a3a;box-shadow:0 22px 60px rgba(0,0,0,.6),inset 0 0 0 3px rgba(227,194,106,.22)}',
      '#tc-works .pg{min-width:0;display:flex;flex-direction:column;color:#3b2a18;font:14px/1.42 Alegreya,Georgia,serif;padding:18px 20px 16px;background-color:#efe3c6;background-image:radial-gradient(ellipse at 20% 10%,rgba(255,250,236,.55),rgba(255,250,236,0) 55%),radial-gradient(ellipse at 85% 90%,rgba(176,136,80,.16),rgba(176,136,80,0) 60%)}',
      '#tc-works .pg.l{flex:0 0 38%;border-radius:6px 0 0 6px;box-shadow:inset -16px 0 18px -14px rgba(90,60,20,.5)}',
      '#tc-works .pg.r{flex:1;border-radius:0 6px 6px 0;box-shadow:inset 16px 0 18px -14px rgba(90,60,20,.5);overflow-y:auto}',
      '#tc-works h2{margin:0;font:700 19px Cinzel,Alegreya,Georgia,serif;letter-spacing:.12em;color:#5e3613}',
      '#tc-works .era{margin:6px 0 4px;font-size:12.5px;color:#5a4428}',
      '#tc-works .era b{font-family:Cinzel,Alegreya,Georgia,serif;letter-spacing:.06em;color:#6b3f17}',
      '#tc-works .bar{height:5px;margin-top:5px;border-radius:3px;background:rgba(120,86,40,.18);overflow:hidden}',
      '#tc-works .bar i{display:block;height:100%;background:linear-gradient(90deg,#a8742c,#d8ae55)}',
      '#tc-works .list{flex:1;overflow-y:auto;margin-top:8px;padding-right:6px}',
      '#tc-works h5{margin:12px 0 4px;padding-bottom:2px;font:700 11px Cinzel,Alegreya,Georgia,serif;letter-spacing:.16em;color:#8a5a22;border-bottom:1px solid rgba(138,90,34,.35)}',
      '#tc-works .row{display:flex;align-items:center;gap:9px;padding:3px 6px;border-radius:6px;cursor:pointer}',
      '#tc-works .row:hover{background:rgba(139,94,40,.12)}#tc-works .row.sel{background:rgba(139,94,40,.24)}',
      '#tc-works .row .th{flex:none;width:52px;height:39px;display:flex;align-items:center;justify-content:center}',
      '#tc-works .row .th img{max-width:52px;max-height:39px}',
      '#tc-works .row .nm{flex:1;min-width:0;font-weight:700;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '#tc-works .row .st{flex:none;font-size:11px;color:#7a6446;font-style:italic}',
      '#tc-works .row.locked .nm{color:#8d7c62;font-weight:600}',
      '#tc-works .row.new .nm:after{content:"";display:inline-block;width:7px;height:7px;margin-left:6px;border-radius:50%;background:#c8902a;box-shadow:0 0 6px #e3b04a;vertical-align:middle}',
      '#tc-works img.sil{filter:brightness(0) opacity(.2)}',
      '#tc-works img.sketch{filter:grayscale(1) sepia(.5) contrast(1.15) brightness(1.04);opacity:.8}',
      '#tc-works .fig{height:230px;flex:none;display:flex;align-items:center;justify-content:center;gap:8px;border:1px solid rgba(138,90,34,.28);border-radius:6px;background:radial-gradient(ellipse at 50% 62%,rgba(255,251,240,.75),rgba(239,227,198,0) 72%)}',
      '#tc-works .fig img{max-height:220px;max-width:100%}',
      '#tc-works .fig.tiers img{max-height:150px;max-width:32%}',
      '#tc-works .tiers-cap{display:flex;justify-content:space-around;font-size:11.5px;color:#6b5434;font-style:italic;margin-top:2px}',
      '#tc-works .cap{text-align:center;font-size:12px;font-style:italic;color:#6b5434;margin:4px 0 8px}',
      '#tc-works h3{margin:2px 0 0;font:700 20px Cinzel,Alegreya,Georgia,serif;letter-spacing:.06em;color:#4a2a10}',
      '#tc-works .sub{font-size:12px;color:#7a6446;letter-spacing:.04em;text-transform:uppercase;margin-bottom:6px}',
      '#tc-works .desc{margin:4px 0 8px;font-size:14.5px}',
      '#tc-works h4{margin:10px 0 3px;font:700 11.5px Cinzel,Alegreya,Georgia,serif;letter-spacing:.14em;color:#8a5a22}',
      '#tc-works ul{margin:0;padding-left:18px}#tc-works li{margin:1px 0}',
      '#tc-works .lnk{color:#7a3d10;font-weight:700;cursor:pointer;border-bottom:1px dotted rgba(122,61,16,.55)}',
      '#tc-works .lnk:hover{color:#a04f12}#tc-works .lnk.locked{color:#8d7c62;font-weight:600}',
      '#tc-works .note{font-style:italic;color:#6b5434}',
      '#tc-works .x{position:absolute;top:-12px;right:-12px;width:30px;height:30px;border-radius:50%;border:1px solid #8a6a3a;background:#4d321b;color:#f3e6c8;font:700 16px/1 Georgia,serif;cursor:pointer;box-shadow:0 4px 12px rgba(0,0,0,.5)}',
      '#tc-works .x:hover{background:#6a4423}',
      '#tc-works .list::-webkit-scrollbar,#tc-works .pg.r::-webkit-scrollbar{width:8px}',
      '#tc-works .list::-webkit-scrollbar-thumb,#tc-works .pg.r::-webkit-scrollbar-thumb{background:rgba(138,90,34,.35);border-radius:4px}',
      '#tc-works-pill{position:fixed;right:14px;bottom:90px;z-index:31;display:flex;align-items:center;gap:6px;padding:6px 12px;border-radius:8px;cursor:pointer;font-family:Alegreya,Georgia,serif;font-size:12px;font-weight:700;letter-spacing:.04em;color:#f3e6c8;background:rgba(58,38,20,.92);border:1px solid rgba(214,170,96,.6);box-shadow:0 6px 20px rgba(0,0,0,.35)}',
      '#tc-works-pill:hover,#tc-works-pill.on{border-color:#e3c26a;background:rgba(98,66,30,.95)}',
      '#tc-works-pill .n{display:none;min-width:16px;height:16px;padding:0 4px;border-radius:8px;background:#c8902a;color:#2a1a0a;font-size:10.5px;line-height:16px;text-align:center}',
      '#tc-works-pill.has .n{display:inline-block}',
      '#tc-works-pill kbd{font-family:inherit;font-size:10px;padding:0 4px;border:1px solid rgba(214,170,96,.5);border-radius:3px;opacity:.85}',
      'button[data-tcw-new]{position:relative}',
      'button[data-tcw-new]::after{content:"";position:absolute;top:5px;right:6px;width:8px;height:8px;border-radius:50%;background:#f1c75b;box-shadow:0 0 0 2px rgba(40,26,14,.9),0 0 8px #f1c75b;pointer-events:none}',
      'html.tch-on #tc-works [data-tch-off],html.tch-on #tc-works[data-tch-off] *{visibility:visible !important}'
    ].join('');
  }
  function mount() {
    if (S.ui.root) return;
    var st = document.createElement('style'); st.textContent = css(); document.head.appendChild(st);
    var root = S.ui.root = document.createElement('div'); root.id = 'tc-works';
    root.innerHTML = '<div class="bk"><button class="x" title="Close (Esc)">×</button><div class="pg l"><h2>Book of Works</h2><div class="era"></div><div class="list"></div></div><div class="pg r"></div></div>';
    document.body.appendChild(root);
    S.ui.era = root.querySelector('.era'); S.ui.list = root.querySelector('.list'); S.ui.page = root.querySelector('.pg.r');
    root.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); if (ev.target === root) setOpen(false); });
    root.addEventListener('wheel', function (ev) { ev.stopPropagation(); }, { passive: true });
    root.querySelector('.x').addEventListener('click', function () { setOpen(false); });
    root.addEventListener('click', function (ev) {
      var row = ev.target.closest('[data-t]'); if (!row) return;
      select(row.getAttribute('data-t'));
    });
    var pill = S.ui.pill = document.createElement('button'); pill.id = 'tc-works-pill'; pill.type = 'button';
    pill.innerHTML = '<span>\u{1F4D6}</span><span>Book of Works</span><span class="n"></span><kbd>B</kbd>';
    pill.title = 'Every work of the realm - what it does, what it needs, what it leads to (B)';
    pill.addEventListener('click', function (ev) { ev.stopPropagation(); setOpen(!S.open); });
    document.body.appendChild(pill);
  }
  function setOpen(v) {
    mount(); S.open = !!v;
    S.ui.root.classList.toggle('on', S.open); S.ui.pill.classList.toggle('on', S.open);
    if (S.open) {
      var s = sim(); if (!s) return;
      initSeen(s);
      if (!S.sel) { var u = unread(s); S.sel = u[0] || 'castle'; }
      S.listSig = ''; S.pageSig = ''; render(true);
    }
  }
  function select(t) { S.sel = t; var s = sim(); if (s && available(s, t)) markSeen(t); S.pageSig = ''; render(true); var r = S.ui.list.querySelector('.row.sel'); if (r && r.scrollIntoViewIfNeeded) r.scrollIntoViewIfNeeded(false); S.ui.page.scrollTop = 0; }
  window.addEventListener('keydown', function (ev) {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    var tg = ev.target, typing = tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.isContentEditable);
    if (typing) return;
    if (S.open && ev.key === 'Escape') { setOpen(false); ev.stopPropagation(); ev.preventDefault(); return; }
    if ((ev.key === 'b' || ev.key === 'B') && inWorld()) { setOpen(!S.open); ev.stopPropagation(); }
  }, true);

  function eraLine(s) {
    if (creative(s)) return '<b>Creative</b> · every work stands open to you.';
    var e = eraNow(s), th = D().era.thresholds;
    if (e >= th.length) return '<b>The ' + esc(eraName(e)) + ' era</b> · every work of the realm is open to you.';
    var need = th[e], works = 0, pop = 0;
    try { works = s.completedWorks(0); } catch (err) {}
    pop = s.kingdoms[0].citizens.length;
    var f = Math.min(1, (Math.min(works, need.works) / need.works + Math.min(pop, need.pop) / need.pop) / 2);
    return '<b>The ' + esc(eraName(e)) + ' era</b> · toward the ' + esc(eraName(e + 1)) + ': ' + Math.min(works, need.works) + '/' + need.works + ' works · ' + Math.min(pop, need.pop) + '/' + need.pop + ' souls' +
      '<div class="bar"><i style="width:' + Math.round(f * 100) + '%"></i></div>';
  }
  function stateOf(s, t, cnt) {
    if (!available(s, t)) return 'locked';
    return cnt[t] && cnt[t].done ? 'built' : 'open';
  }
  function thumbCls(state) { return state === 'locked' ? 'sil' : state === 'open' ? 'sketch' : ''; }
  function listHtml(s, cnt) {
    var o8 = D().o8, by = {}, html = '', newSet = {};
    unread(s).forEach(function (t) { newSet[t] = 1; });
    ordered().forEach(function (t) { var ch = chapterOf(t); (by[ch] || (by[ch] = [])).push(t); });
    CHAPTERS.forEach(function (c) {
      var l = by[c[0]]; if (!l || !l.length) return;
      html += '<h5>' + esc(c[1]) + '</h5>';
      l.forEach(function (t) {
        var st = stateOf(s, t, cnt), d = o8[t], n = cnt[t] || { done: 0, building: 0 };
        var note = st === 'locked' ? esc(eraName(d.era)) + ' era' : st === 'built' ? '×' + n.done : n.building ? 'being raised' : 'not yet raised';
        html += '<div class="row ' + st + (S.sel === t ? ' sel' : '') + (newSet[t] ? ' new' : '') + '" data-t="' + t + '"><span class="th">' + artImg(t, 0, thumbCls(st)) + '</span><span class="nm">' + esc(d.label) + '</span><span class="st">' + note + '</span></div>';
      });
    });
    return html;
  }
  function link(s, t) {
    var d = D().o8[t]; if (!d) return '';
    return '<span class="lnk' + (available(s, t) ? '' : ' locked') + '" data-t="' + t + '">' + esc(d.label) + '</span>';
  }
  function links(s, list) { return list.map(function (t) { return link(s, t); }).join(', '); }
  function pageHtml(s, t, cnt) {
    var d0 = D(), o8 = d0.o8, d = o8[t]; if (!d) return '';
    var st = stateOf(s, t, cnt), n = cnt[t] || { done: 0, building: 0 }, realm = esc(realmName(s)), html = '';
    /* the drawing */
    if (t === 'house') {
      var labels = (d0.homes && d0.homes.labels) || ['Cottage', 'Lofted house', 'Fine house'];
      html += '<div class="fig tiers">' + [0, 1, 2].map(function (k) { return artImg('house', k, thumbCls(st)); }).join('') + '</div>' +
        '<div class="tiers-cap">' + labels.map(function (l) { return '<span>' + esc(l) + '</span>'; }).join('') + '</div>';
    } else {
      html += '<div class="fig">' + artImg(t, 0, thumbCls(st)) + '</div>';
    }
    html += '<div class="cap">' + (st === 'locked' ? 'Not yet within reach of ' + realm + '.' : st === 'open' ? 'A plan — not yet raised in ' + realm + '.' : 'Raised in ' + realm + '.') + '</div>';
    html += '<h3>' + esc(d.label) + '</h3><div class="sub">' + esc(CAT_NAME[d.category] || d.category) + ' · the ' + esc(eraName(d.era || 0)) + ' era</div>';
    if (st === 'locked') {
      var th = d0.era.thresholds[(d.era || 1) - 1], works = 0;
      try { works = s.completedWorks(0); } catch (err) {}
      var pop = s.kingdoms[0].citizens.length;
      html += '<p class="desc note">Its use is written here once ' + realm + ' reaches the ' + esc(eraName(d.era)) + ' era' +
        (th ? ': ' + Math.max(0, th.works - works) + ' more works and ' + Math.max(0, th.pop - pop) + ' more souls.' : '.') + '</p>';
      if (amounts(d.cost)) html += '<h4>It will ask for</h4><div>' + esc(amounts(d.cost)) + '</div>';
      return html;
    }
    html += '<p class="desc">' + esc(d.desc) + '</p>';
    if (d.siting) html += '<div class="note">' + esc(d.siting) + '.</div>';
    /* to raise it, and where the materials come from */
    var cost = Object.keys(d.cost || {}).filter(function (k) { return d.cost[k] > 0; });
    if (cost.length) {
      html += '<h4>To raise it</h4><ul>' + cost.map(function (k) {
        var p = producersOf(k);
        return '<li>' + d.cost[k] + ' ' + esc(RES[k] || k) + (p.length ? ' — from ' + links(s, p) : '') + '</li>';
      }).join('') + '</ul>';
    } else if (t !== 'castle') html += '<h4>To raise it</h4><div>Nothing — it costs no materials.</div>';
    /* its work */
    var work = [];
    if (d.housing > 0) work.push('Houses ' + d.housing + ' people.');
    if (d.maxWorkers > 0) work.push('Up to ' + d.maxWorkers + ' worker' + (d.maxWorkers > 1 ? 's' : '') + '.');
    if (MAKES[t]) work.push('Brings in ' + esc(RES[MAKES[t]]) + (d.crop ? ' — ' + d.crop.yieldPerHarvest + ' ' + esc(String(d.crop.cropLabel || 'crop').toLowerCase()) + ' a harvest, after ' + d.crop.growthSeconds + ' s of growing' : '') + '.');
    if (d.recipe) work.push('Turns ' + esc(amounts(d.recipe.in)) + ' into ' + esc(amounts(d.recipe.out)) + (d.recipe.workSeconds ? ', every ' + d.recipe.workSeconds + ' s of work' : '') + '.');
    if (d.storage) work.push('Adds storage: ' + esc(Object.keys(d.storage).map(function (k) { return '+' + d.storage[k] + ' ' + (RES[k] || k); }).join(', ')) + '.');
    if (d.service) work.push('Serves up to ' + d.service.capacity + ' folk at a time' + (d.service.supplies && amounts(d.service.supplies) ? ', stocked with ' + esc(amounts(d.service.supplies)) : '') + '.');
    if (work.length) html += '<h4>Its work</h4><ul>' + work.map(function (w) { return '<li>' + w + '</li>'; }).join('') + '</ul>';
    /* the homes around it */
    var a = d0.aura && d0.aura[t];
    if (a) html += '<h4>Near homes</h4><div>' + (a.nuisance ? 'Noisy — homes within ' + a.radius + ' m lose some of their quiet.' : 'Homes within ' + a.radius + ' m gain ' + esc(FACTOR[a.factor] || a.factor) + '.') + '</div>';
    /* house ranks */
    if (t === 'house' && d0.homes && d0.homes.tiers) {
      var L = d0.homes.labels || ['Cottage', 'Lofted house', 'Fine house'];
      html += '<h4>Growing up</h4><ul>' + d0.homes.tiers.map(function (tr, i) {
        return '<li>' + esc(L[i]) + ' → <b>' + esc(L[i + 1]) + '</b>: once its street stays pleasant (' + Math.round(tr.desirability * 100) + '%) for ' + tr.dwell + ' s, from the ' + esc(eraName(tr.era)) + ' era' + (amounts(tr.cost) ? ', for ' + esc(amounts(tr.cost)) : '') + '. Sleeps ' + tr.beds + ' more.</li>';
      }).join('') + '</ul>';
      /* what makes a street pleasant, read from the engine's own aura table (weights as the engine sums them) */
      var by = { quiet: [], water: [], joy: [], safety: [], faith: [] };
      Object.keys(d0.aura || {}).forEach(function (k) { var A = d0.aura[k], to = A.nuisance ? 'quiet' : A.factor; if (by[to] && o8[k]) by[to].push(k); });
      var part = function (f, lead) { return by[f].length ? lead + ' (' + links(s, by[f]) + ')' : ''; };
      html += '<div class="note">A street’s pleasantness: quiet counts most — keep ' + links(s, by.quiet) + ' away; then ' +
        [part('water', 'water'), part('joy', 'joy'), part('safety', 'safety'), part('faith', 'faith')].filter(Boolean).join(', ') +
        '. Homes joined by road into a street earn a little more.</div>';
    }
    /* made from / leads to */
    var ins = d.recipe && d.recipe.in ? Object.keys(d.recipe.in).filter(function (r) { return d.recipe.in[r] > 0; }) : [];
    var from = []; ins.forEach(function (r) { producersOf(r).forEach(function (p) { if (from.indexOf(p) < 0) from.push(p); }); });
    if (from.length) html += '<h4>Made from the work of</h4><div>' + links(s, from) + '</div>';
    /* leads to: per good, the works that turn it into something or hand it out first, then the works built with it */
    var lead = [];
    outputsOf(t).forEach(function (r) {
      var all = consumersOf(r, t), worked = [], served = [], builds = [];
      all.forEach(function (c) {
        var dc = o8[c];
        if (dc.recipe && dc.recipe.in && dc.recipe.in[r] > 0) worked.push(c);
        else if (dc.service && dc.service.supplies && dc.service.supplies[r] > 0) served.push(c);
        if (dc.cost && dc.cost[r] > 0) builds.push(c);
      });
      var bits = [];
      if (worked.length) bits.push('worked into ' + worked.map(function (c) { var o = o8[c].recipe.out; return Object.keys(o).filter(function (k) { return o[k] > 0; }).map(function (k) { return esc(RES[k] || k); }).join(' and ') + ' at the ' + link(s, c); }).join(', '));
      if (served.length) bits.push('served at the ' + links(s, served));
      if (builds.length > 14) bits.push('most works are built with it (' + builds.length + ' of them)');
      else if (builds.length) bits.push('needed to build ' + links(s, builds));
      /* house ranks spend goods too */
      var H = d0.homes, ranks = [];
      if (H && H.tiers) H.tiers.forEach(function (tr, i) { if (tr.cost && tr.cost[r] > 0) ranks.push((H.labels || [])[i + 1] || 'a finer house'); });
      if (ranks.length) bits.push('a ' + link(s, 'house') + ' needs it to grow into a ' + esc(ranks.join(' or a ').toLowerCase()));
      if (bits.length) lead.push('<li><b>' + esc(RES[r].charAt(0).toUpperCase() + RES[r].slice(1)) + '</b> — ' + bits.join('; ') + '.</li>');
    });
    if (lead.length) html += '<h4>Leads to</h4><ul>' + lead.join('') + '</ul>';
    /* in the realm */
    html += '<h4>In ' + realm + '</h4><div>' + (n.done ? n.done + ' standing' + (n.building ? ' · ' + n.building + ' being raised' : '') : n.building ? n.building + ' being raised' : 'None yet — find it in the build bar under ' + esc(TAB[d.category] || d.category) + '.') + '</div>';
    return html;
  }
  function render(force) {
    var s = sim(); if (!s || !S.open || !D()) return;
    var cnt = counts(s);
    var sig = eraNow(s) + '|' + JSON.stringify(cnt) + '|' + S.sel + '|' + (S.seen ? S.seen.size : 0);
    S.ui.era.innerHTML = eraLine(s);
    if (force || sig !== S.listSig) { var y = S.ui.list.scrollTop; S.ui.list.innerHTML = listHtml(s, cnt); S.ui.list.scrollTop = y; S.listSig = sig; }
    var psig = sig + '|' + (S.sel || '');
    if (force || psig !== S.pageSig) { var py = S.ui.page.scrollTop; S.ui.page.innerHTML = pageHtml(s, S.sel || 'castle', cnt); S.ui.page.scrollTop = force ? 0 : py; S.pageSig = psig; }
  }

  /* ---- the heartbeat ---- */
  function frame(now) {
    requestAnimationFrame(frame);
    hookSave();
    var s = sim();
    if (!D() || !s || !inWorld()) { if (S.ui.pill) S.ui.pill.style.display = 'none'; if (S.open) setOpen(false); return; }
    follow(s); mount(); S.ui.pill.style.display = '';
    if (S.open && S.queue.length) pump();
    if (now - S.lastTick < 400) return;
    S.lastTick = now;
    initSeen(s);
    /* raising a work counts as reading of it */
    var cnt = counts(s); Object.keys(cnt).forEach(function (t) { if (D().o8[t] && available(s, t)) markSeen(t); });
    var u = unread(s);
    S.ui.pill.classList.toggle('has', u.length > 0); S.ui.pill.querySelector('.n').textContent = u.length ? String(u.length) : '';
    markBar(u);
    if (S.open) render(false);
  }
  requestAnimationFrame(frame);
  /* the save hooks must be in place before the player can press Continue: a slow page may draw
   * few frames, so they are also tried on a short timer until they hold */
  /* a new game may bring a new engine that calls loadSave the moment it is mounted: wrap every engine
   * the instant it is assigned (chaining any accessor another layer already set), and keep a light
   * timer as a backstop. 'Hooked' is remembered on each engine, never once for all. */
  (function () {
    if (window.__tcWorksEngineProp) return; window.__tcWorksEngineProp = true;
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

  window.__tcWorks = {
    get open() { return S.open; }, setOpen: setOpen, select: select,
    unread: function () { var s = sim(); return s && S.seen ? unread(s) : []; },
    get seen() { return S.seen ? Array.from(S.seen) : []; },
    draw: draw, _art: S.art
  };
})();
