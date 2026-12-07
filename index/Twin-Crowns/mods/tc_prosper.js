/* =========================================================================
 * TWIN CROWNS — THE PROSPERITY VIEW  (tc_prosper.js)  v1.0.0
 * =========================================================================
 * The engine already lets a street rise: every house reads five needs from
 * the buildings around it — WATER (a well, or the castle), JOY (market,
 * tavern, town hall, orchard), FAITH (chapel, church), SAFETY (barracks) and
 * QUIET (no sawmill, stonecutter, smithy, quarry, mine or port close by) —
 * and once its desirability passes 55% (and the realm has reached the
 * Village era) a Cottage becomes a Lofted house; past 72% (Township era) a
 * Fine house. None of that was visible on the map.
 *
 * Press O (or the Prosperity pill) and every one of your homes wears a small
 * badge: its rank, how close it is to the next one, and which of the five
 * needs its street still lacks. A legend says what to build for each need.
 * Everything is read from the engine's own numbers; nothing is changed.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcProsper) return;

  var NEEDS = [
    { k: 'water', icon: '💧', name: 'Water', from: 'a Well (or the castle)' },
    { k: 'joy', icon: '🍺', name: 'Joy', from: 'a Market, Tavern, Town Hall or Orchard' },
    { k: 'faith', icon: '⛪', name: 'Faith', from: 'a Chapel or Church' },
    { k: 'safety', icon: '🛡️', name: 'Safety', from: 'Barracks' },
    { k: 'quiet', icon: '🌿', name: 'Quiet', from: 'keeping sawmills, smithies, quarries, mines and ports away' }
  ];
  var TIERS = [{ name: 'Cottage', next: 'Lofted house', need: 0.55, era: 1 }, { name: 'Lofted house', next: 'Fine house', need: 0.72, era: 2 }, { name: 'Fine house', next: null }];
  var ERAS = ['Founding', 'Village', 'Township', 'Kingdom'];
  var S = { on: false, root: null, legend: null, pill: null, badges: new Map(), raf: 0, V: null };

  function safe(fn, d) { try { return fn(); } catch (e) { return d; } }
  function eng() { return window.__engine; }

  var CSS = '' +
    '#tc-prosper{position:fixed;inset:0;pointer-events:none;z-index:30;font-family:Alegreya,Georgia,"Times New Roman",serif}' +
    '#tc-prosper .tcp-b{position:absolute;left:0;top:0;transform:translate(-50%,-100%);min-width:84px;padding:3px 6px 4px;border-radius:7px;' +
    'background:rgba(46,30,16,.86);border:1px solid rgba(214,170,96,.55);box-shadow:0 3px 10px rgba(0,0,0,.35);color:#f3e6c8;font-size:10.5px;line-height:1.25;text-align:center;white-space:nowrap}' +
    '#tc-prosper .tcp-b.fine{border-color:#e3c26a;box-shadow:0 0 10px rgba(227,194,106,.45),0 3px 10px rgba(0,0,0,.35)}' +
    '#tc-prosper .tcp-t{font-weight:700;letter-spacing:.02em}' +
    '#tc-prosper .tcp-s{color:#e3c26a;margin-right:3px;letter-spacing:-1px}' +
    '#tc-prosper .tcp-bar{position:relative;height:5px;margin:3px 1px 3px;border-radius:3px;background:rgba(255,255,255,.14);overflow:visible}' +
    '#tc-prosper .tcp-fill{position:absolute;left:0;top:0;bottom:0;border-radius:3px;background:linear-gradient(90deg,#b8792f,#e3c26a)}' +
    '#tc-prosper .tcp-mark{position:absolute;top:-2px;bottom:-2px;width:2px;background:#fff;border-radius:1px;opacity:.85}' +
    '#tc-prosper .tcp-i{font-size:12px;letter-spacing:1px}' +
    '#tc-prosper .tcp-i span{display:inline-block;margin:0 1px}' +
    '#tc-prosper .tcp-i span.no{filter:grayscale(1);opacity:.32}' +
    '#tc-prosper .tcp-n{font-size:9.5px;color:#f0c27a;margin-top:1px}' +
    '#tc-prosper-legend{position:fixed;left:12px;bottom:76px;z-index:31;pointer-events:auto;max-width:300px;padding:9px 12px 10px;border-radius:10px;' +
    'background:rgba(46,30,16,.92);border:1px solid rgba(214,170,96,.6);box-shadow:0 8px 26px rgba(0,0,0,.4);color:#f3e6c8;font-family:Alegreya,Georgia,serif;font-size:12px;line-height:1.35}' +
    '#tc-prosper-legend h4{margin:0 0 5px;font-family:Cinzel,Alegreya,Georgia,serif;font-size:13px;letter-spacing:.08em;color:#e3c26a}' +
    '#tc-prosper-legend .row{display:flex;gap:7px;align-items:baseline;margin:2px 0}' +
    '#tc-prosper-legend .row b{min-width:44px}' +
    '#tc-prosper-legend .foot{margin-top:6px;font-size:11px;color:#d9c9a6;opacity:.9}' +
    '#tc-prosper-pill{position:fixed;right:14px;bottom:14px;z-index:31;display:flex;align-items:center;gap:6px;padding:6px 12px;border-radius:8px;cursor:pointer;' +
    'font-family:Alegreya,Georgia,serif;font-size:12px;font-weight:700;letter-spacing:.04em;color:#f3e6c8;background:rgba(58,38,20,.92);border:1px solid rgba(214,170,96,.6);box-shadow:0 6px 20px rgba(0,0,0,.35)}' +
    '#tc-prosper-pill:hover,#tc-prosper-pill.on{border-color:#e3c26a;background:rgba(98,66,30,.95)}' +
    '#tc-prosper-pill kbd{font-family:inherit;font-size:10px;padding:0 4px;border:1px solid rgba(214,170,96,.5);border-radius:3px;opacity:.85}';

  function inWorld() {
    var e = eng();
    if (!e || !e.gameplay || !e.gameplay.sim || !e.matchBegun) return false;
    return safe(function () { return !window.__tcUI || typeof window.__tcUI.zone !== 'function' || window.__tcUI.zone() === 'world'; }, true);
  }
  function ensureDom() {
    if (S.root && document.body.contains(S.root)) return;
    if (!document.getElementById('tc-prosper-css')) { var st = document.createElement('style'); st.id = 'tc-prosper-css'; st.textContent = CSS; document.head.appendChild(st); }
    S.root = document.createElement('div'); S.root.id = 'tc-prosper'; S.root.style.display = 'none'; document.body.appendChild(S.root);
    S.legend = document.createElement('div'); S.legend.id = 'tc-prosper-legend'; S.legend.style.display = 'none';
    S.legend.innerHTML = '<h4>PROSPERITY</h4>' + NEEDS.map(function (n) { return '<div class="row"><span>' + n.icon + '</span><b>' + n.name + '</b><span>' + n.from + '</span></div>'; }).join('') +
      '<div class="foot">A home with 55% becomes a <b>Lofted house</b> (Village era), with 72% a <b>Fine house</b> (Township era). Greyed needs are what its street lacks. Press <b>O</b> to close.</div>';
    document.body.appendChild(S.legend);
    S.pill = document.createElement('button'); S.pill.id = 'tc-prosper-pill'; S.pill.type = 'button';
    S.pill.innerHTML = '<span>✦</span><span>Prosperity</span><kbd>O</kbd>';
    S.pill.title = 'Show what each home needs to rise';
    S.pill.addEventListener('click', function (ev) { ev.stopPropagation(); toggle(); });
    document.body.appendChild(S.pill);
  }
  function toggle(v) {
    S.on = v === undefined ? !S.on : !!v;
    ensureDom();
    S.root.style.display = S.on ? '' : 'none';
    S.legend.style.display = S.on ? '' : 'none';
    S.pill.classList.toggle('on', S.on);
    if (S.on && !S.raf) S.raf = requestAnimationFrame(frame);
    if (!S.on) S.badges.forEach(function (b) { b.el.style.display = 'none'; });
  }
  function badgeFor(id) {
    var b = S.badges.get(id);
    if (b) return b;
    var el = document.createElement('div'); el.className = 'tcp-b';
    el.innerHTML = '<div class="tcp-t"><span class="tcp-s"></span><span class="tcp-l"></span></div><div class="tcp-bar"><div class="tcp-fill"></div><div class="tcp-mark"></div></div><div class="tcp-i"></div><div class="tcp-n"></div>';
    S.root.appendChild(el);
    b = { el: el, s: el.querySelector('.tcp-s'), l: el.querySelector('.tcp-l'), bar: el.querySelector('.tcp-bar'), fill: el.querySelector('.tcp-fill'), mark: el.querySelector('.tcp-mark'), i: el.querySelector('.tcp-i'), n: el.querySelector('.tcp-n'), key: '' };
    S.badges.set(id, b);
    return b;
  }
  function fill(b, h, era) {
    var a = h.aura || {}, tier = Math.min(2, h.tier || 0), T = TIERS[tier], d = a.desirability || 0;
    var have = NEEDS.map(function (n) { return n.k === 'quiet' ? (a.quiet || 0) >= 0.85 : !!a[n.k]; });
    var key = tier + '|' + Math.round(d * 100) + '|' + have.join('') + '|' + era;
    if (key === b.key) return;
    b.key = key;
    b.s.innerHTML = [0, 1, 2].map(function (k) { return k <= tier ? '★' : '<i style="color:rgba(243,230,200,.25);font-style:normal">★</i>'; }).join('');
    b.l.textContent = T.name;
    b.el.classList.toggle('fine', tier >= 2);
    if (T.next) {
      b.bar.style.display = '';
      b.fill.style.width = Math.round(Math.min(1, d) * 100) + '%';
      b.mark.style.left = 'calc(' + Math.round(T.need * 100) + '% - 1px)';
    } else b.bar.style.display = 'none';
    b.i.innerHTML = NEEDS.map(function (n, k) { return '<span class="' + (have[k] ? '' : 'no') + '" title="' + n.name + (have[k] ? '' : ': needs ' + n.from) + '">' + n.icon + '</span>'; }).join('');
    var note = '';
    if (T.next) {
      if (d < T.need) {
        var miss = NEEDS.filter(function (n, k) { return !have[k]; }).map(function (n) { return n.name.toLowerCase(); });
        note = Math.round(d * 100) + '% of ' + Math.round(T.need * 100) + '%' + (miss.length ? ' · needs ' + miss.slice(0, 2).join(', ') : '');
      } else if (era < T.era) note = 'ready · awaits the ' + ERAS[T.era] + ' era';
      else note = 'rising to ' + T.next + '…';
    } else note = 'the pride of the street';
    b.n.textContent = note;
  }
  function frame() {
    S.raf = 0;
    if (!S.on) return;
    S.raf = requestAnimationFrame(frame);
    var e = eng();
    if (!inWorld()) { S.root.style.display = 'none'; S.legend.style.display = 'none'; return; }
    S.root.style.display = ''; S.legend.style.display = '';
    var sim = e.gameplay.sim, cam = e.strategicCamera.camera, dom = e.renderer.domElement;
    if (!S.V) S.V = new cam.position.constructor();
    var rect = dom.getBoundingClientRect(), mine = safe(function () { return e.gameplay.playerKingdom ?? sim.playerKingdom ?? 0; }, 0) || 0;
    var era = safe(function () { return sim.eraOf(mine); }, 0) || 0;
    var seen = new Set(), shown = 0;
    var cand = [];
    sim.buildings.forEach(function (h) {
      if (h.type !== 'house' || h.state !== 'complete' || h.kingdomId !== mine) return;
      cand.push(h);
    });
    var cp = cam.position;
    cand.sort(function (a, b) { return Math.hypot(a.x - cp.x, a.z - cp.z) - Math.hypot(b.x - cp.x, b.z - cp.z); });
    for (var i = 0; i < cand.length && shown < 60; i++) {
      var h = cand[i];
      var gy = safe(function () { return e.heightAt(h.x, h.z); }, h.y || 0);
      S.V.set(h.x, gy + 3.4, h.z).project(cam);
      if (S.V.z > 1 || S.V.x < -1.1 || S.V.x > 1.1 || S.V.y < -1.1 || S.V.y > 1.1) continue;
      var b = badgeFor(h.id); seen.add(h.id); shown++;
      fill(b, h, era);
      var x = rect.left + (S.V.x * 0.5 + 0.5) * rect.width, y = rect.top + (-S.V.y * 0.5 + 0.5) * rect.height;
      var dist = Math.hypot(h.x - cp.x, h.z - cp.z, gy - cp.y), sc = Math.max(0.62, Math.min(1.05, 34 / dist));
      b.el.style.display = '';
      b.el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) translate(-50%,-100%) scale(' + sc.toFixed(2) + ')';
      b.el.style.zIndex = String(1000 - Math.round(dist));
    }
    S.badges.forEach(function (b, id) {
      if (!seen.has(id)) { b.el.style.display = 'none'; if (!sim.buildings.has(id)) { b.el.remove(); S.badges.delete(id); } }
    });
  }
  /* the pill shows only in the living world */
  setInterval(function () {
    safe(function () {
      ensureDom();
      var w = inWorld();
      S.pill.style.display = w ? '' : 'none';
      if (!w && S.on) { S.root.style.display = 'none'; S.legend.style.display = 'none'; }
    });
  }, 700);
  window.addEventListener('keydown', function (ev) {
    if (ev.key !== 'o' && ev.key !== 'O') return;
    var t = ev.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (ev.ctrlKey || ev.metaKey || ev.altKey || !inWorld()) return;
    toggle();
  });
  window.__tcProsper = { toggle: toggle, get on() { return S.on; }, version: '1.0.0' };
})();
