/* =========================================================================
 * TWIN CROWNS — THE FINE GRAIN (tc_flair.js)  v1.1.0
 * =========================================================================
 * A small visual layer: four touches, no engine file touched.
 *
 *   THE GROUND   The terrain carries one vertex colour per 1.5 units, which
 *                reads as flat paint. A fine grain is added inside the
 *                terrain's own shader: soft blotches, smaller patches, a
 *                speckle and a dry-yellow tint. No texture file, no extra
 *                draw call. If the driver refuses the patched program, the
 *                plain material is restored at once (the safety valve).
 *   THE ROADS    Every road mesh gets a per-paver tone variation, so a lane
 *                reads as laid stones instead of one brown stripe.
 *   THE HOUSES   Each house draws a wall wash from a small palette (about a
 *                third keep the engine's cream) and a slightly warmer,
 *                cooler, lighter or darker roof, so neighbours no longer
 *                look cloned. The colours live in the house's own vertex
 *                buffer, so the engine's baking and batching still work.
 *   THE LOOK     The same terrain shader carries two more uniforms — a
 *                ground tint and a snow amount — that another layer may set
 *                through setLook(). THE LIVING COUNTRYSIDE (tc_living.js)
 *                uses them for the turn of the seasons. Unset, they do nothing.
 *
 * HOUSE RULES: everything runs inside safe(); a failure leaves the realm
 * exactly as the engine made it. Reachable through window.__tcFlair.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcFlair) return;

  var VERSION = '1.1.1';
  var POLL_MS = 500;
  var S = {
    gp: null, render: null, road: null, terrain: null,
    createWrapped: false, roadWrapped: false, queued: false, reverted: false,
    houses: 0, roofs: 0, rebuilt: 0, roads: 0, patched: 0,
    queue: [], watch: null,
    /* the look another layer may set: a multiplier on the ground and a snow amount 0..1 */
    look: { tint: { value: { x: 1, y: 1, z: 1 } }, snow: { value: 0 } },
  };

  function safe(fn, dflt) { try { return fn(); } catch (e) { return dflt; } }
  function log() { try { console.info('%c[tc_flair]', 'color:#7fae6a', Array.prototype.join.call(arguments, ' ')); } catch (e) {} }

  function engine() { return safe(function () { return window.__engine; }) || null; }
  function gameplay() {
    return safe(function () {
      var e = window.__engine;
      if (!e) return null;
      if (e.getGameplay) return e.getGameplay();
      return e.gameplay || null;
    }) || null;
  }
  function inWorld(gp) { return !!(gp && gp.sim && gp.sim.buildings && gp.sim.buildings.size > 0); }

  function hashId(id) {
    var h = 0, s = String(id);
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return h;
  }
  function hash2(x, z, seed) {
    var h = (Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263) + Math.imul(seed | 0, 2246822519)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function rngFrom(seed) {
    var a = seed | 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function clamp01(v, lo, hi) { v = +v; return isFinite(v) ? Math.max(lo, Math.min(hi, v)) : 1; }
  function srgb2lin(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  function lum(r, g, b) { return 0.2126 * r + 0.7152 * g + 0.0722 * b; }

  /* ---- vertex colour access: float, 8-bit or 16-bit buffers all read as 0..1 ---- */
  function colorInfo(g) {
    var a = g && g.attributes && g.attributes.color;
    if (!a || !a.array || a.itemSize < 3) return null;
    var scale = 1;
    if (a.array instanceof Uint8Array) scale = 255;
    else if (a.array instanceof Uint16Array) scale = 65535;
    return { a: a, arr: a.array, n: a.count, it: a.itemSize, scale: scale };
  }
  /* never recolour a buffer another house shares: take a private copy first.
   * [v1.1.1] The copy is ALWAYS taken from the engine's pristine geometry, never
   * from an already-painted one. Before, the first house painted the engine's
   * shared roof buffer in place and every later house cloned that painted buffer
   * and painted it again — the tint compounded until roofs saturated to pure
   * yellow, white or cyan. */
  function ownGeometry(mesh) {
    var g = mesh && mesh.geometry;
    if (!g) return g;
    if (g.__tcFlairOwn === mesh) return null;          /* this mesh's own copy is already dressed */
    var src = g.__tcFlairSrc || g;
    var c = src.clone();
    c.__tcFlairSrc = src;
    c.__tcFlairOwn = mesh;
    mesh.geometry = c;
    return c;
  }

  /* ---- houses ---- */
  var WALLS = [0xece7db, 0xdcb98c, 0xd9b3a4, 0xc6c9a3, 0xd6c2a2, 0xe3d6c6];   // whitewash, ochre, rose, sage, tan, pale
  function washWalls(g, rnd) {
    var ci = colorInfo(g);
    if (!ci || ci.n < 12) return false;
    var arr = ci.arr, it = ci.it, sc = ci.scale, i, r, gr, b;
    var bins = {}, best = null, bestN = 0, isWall = new Uint8Array(ci.n);
    for (i = 0; i < ci.n; i++) {
      r = arr[i * it] / sc; gr = arr[i * it + 1] / sc; b = arr[i * it + 2] / sc;
      /* the engine's wall coats are light warm beiges; timber, glass, doors and stone are not */
      if (!(r >= 0.58 && gr >= 0.5 && b >= 0.33 && (r - b) >= 0.06 && (r - b) <= 0.34 && r >= gr - 0.015 && gr >= b - 0.015)) continue;
      isWall[i] = 1;
      var key = ((r * 31) | 0) + ',' + ((gr * 31) | 0) + ',' + ((b * 31) | 0);
      bins[key] = (bins[key] || 0) + 1;
      if (bins[key] > bestN) { bestN = bins[key]; best = [r, gr, b]; }
    }
    if (!best || bestN < 6) return false;
    var pick = Math.floor(rnd() * (WALLS.length + WALLS.length / 2));     // a third of the houses keep the engine's cream
    if (pick >= WALLS.length) return true;
    var linear = best[0] < 0.86;              /* the cream itself tells which colour space the buffer uses */
    var hx = ((WALLS[pick] >> 16) & 255) / 255, hy = ((WALLS[pick] >> 8) & 255) / 255, hz = (WALLS[pick] & 255) / 255;
    if (linear) { hx = srgb2lin(hx); hy = srgb2lin(hy); hz = srgb2lin(hz); }
    var baseL = lum(best[0], best[1], best[2]);
    for (i = 0; i < ci.n; i++) {
      if (!isWall[i]) continue;
      r = arr[i * it] / sc; gr = arr[i * it + 1] / sc; b = arr[i * it + 2] / sc;
      var f = lum(r, gr, b) / baseL;          /* keep the engine's own top-light / bottom-shade gradient */
      if (!(f > 0.5 && f < 1.6)) f = 1;
      arr[i * it] = Math.min(1, hx * f) * sc;
      arr[i * it + 1] = Math.min(1, hy * f) * sc;
      arr[i * it + 2] = Math.min(1, hz * f) * sc;
    }
    ci.a.needsUpdate = true;
    return true;
  }
  function tintRoof(g, rnd) {
    var ci = colorInfo(g);
    if (!ci) return false;
    var f = 0.92 + 0.16 * rnd(), w = -0.05 + 0.11 * rnd(), arr = ci.arr, it = ci.it, sc = ci.scale, i;
    for (i = 0; i < ci.n; i++) {
      arr[i * it] = Math.min(1, arr[i * it] / sc * f * (1 + w)) * sc;
      arr[i * it + 1] = Math.min(1, arr[i * it + 1] / sc * f) * sc;
      arr[i * it + 2] = Math.min(1, arr[i * it + 2] / sc * f * (1 - w)) * sc;
    }
    ci.a.needsUpdate = true;
    return true;
  }
  /* ---- gables: the triangle of wall under each roof is built with the roof, in one fixed
   * ochre, whatever the walls below were painted. Give every gable its own building's wall
   * colour (the largest light colour on the body's walls), keeping the light and shade. ---- */
  function vertArea(g, fn) {
    var p = g.attributes.position, ix = g.index, T = ix ? ix.count / 3 : p.count / 3, t;
    for (t = 0; t < T; t++) {
      var a = ix ? ix.getX(3 * t) : 3 * t, b = ix ? ix.getX(3 * t + 1) : 3 * t + 1, c = ix ? ix.getX(3 * t + 2) : 3 * t + 2;
      var ax = p.getX(b) - p.getX(a), ay = p.getY(b) - p.getY(a), az = p.getZ(b) - p.getZ(a), bx = p.getX(c) - p.getX(a), by = p.getY(c) - p.getY(a), bz = p.getZ(c) - p.getZ(a);
      var nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, A2 = Math.hypot(nx, ny, nz);
      if (!A2 || Math.abs(ny) / A2 > 0.3) continue;           /* walls only: faces that stand upright */
      fn(a, b, c, A2 / 2);
    }
  }
  function isGableTan(r, g, b) { return r > 0.5 && r < 0.85 && g > 0.36 && g < 0.62 && b > 0.13 && b < 0.38 && r - b > 0.3; }
  function matchGables(entry) {
    if (!entry || !entry.body || !entry.roof || !entry.body.geometry || !entry.roof.geometry) return false;
    var bg = entry.body.geometry, bc = bg.attributes.color; if (!bc || !bg.attributes.position) return false;
    var bins = {}, best = null, bestA = 0;
    vertArea(bg, function (a, b, c, A) {
      var r = bc.getX(a), gg = bc.getY(a), bb = bc.getZ(a), L = lum(r, gg, bb);
      if (L < 0.2 || L > 0.92) return;                        /* not timber, glass or a lit window */
      var k = ((r * 24) | 0) + ',' + ((gg * 24) | 0) + ',' + ((bb * 24) | 0), e = bins[k] || (bins[k] = { A: 0, c: [r, gg, bb] });
      e.A += A; if (e.A > bestA) { bestA = e.A; best = e.c; }
    });
    if (!best || bestA < 2) return false;
    var rm = entry.roof, rg = rm.geometry;
    var own = rg.__tcFlairOwn === rm ? rg : ownGeometry(rm); if (!own) own = rm.geometry;
    var rc = own.attributes.color; if (!rc) return false;
    var hit = new Uint8Array(rc.count), base = 0, n = 0, i;
    vertArea(own, function (a, b, c) {
      [a, b, c].forEach(function (v) { if (!hit[v] && isGableTan(rc.getX(v), rc.getY(v), rc.getZ(v))) { hit[v] = 1; base += lum(rc.getX(v), rc.getY(v), rc.getZ(v)); n++; } });
    });
    if (!n) return false;
    base /= n;
    var bl = lum(best[0], best[1], best[2]);
    for (i = 0; i < rc.count; i++) {
      if (!hit[i]) continue;
      var f = lum(rc.getX(i), rc.getY(i), rc.getZ(i)) / base; if (!(f > 0.6 && f < 1.5)) f = 1;
      rc.setXYZ(i, Math.min(1, best[0] * f), Math.min(1, best[1] * f), Math.min(1, best[2] * f));
    }
    rc.needsUpdate = true; own.__tcFlair = true;
    return bl > 0;
  }
  function dressHouse(entry, b) {
    if (!entry || !b || b.type !== 'house') return;
    var rnd = rngFrom(hashId(b.id)), g;
    g = ownGeometry(entry.body);
    if (g) { if (washWalls(g, rnd)) S.houses++; g.__tcFlair = true; }
    g = ownGeometry(entry.roof);
    if (g) { if (tintRoof(g, rnd)) S.roofs++; g.__tcFlair = true; }
  }

  /* ---- the renderer's own createEntry, extended for houses (the tc_decor / tc_walls pattern) ---- */
  function wrapCreateEntry() {
    var r = S.render;
    if (!r || typeof r.createEntry !== 'function') return;
    if (r.createEntry.__tcFlair) { S.createWrapped = true; return; }
    var orig = r.createEntry.bind(r);
    r.createEntry = function (b) {
      var e = orig(b);
      safe(function () { dressHouse(e, b); });
      safe(function () { if (b && b.type !== 'stone_wall' && matchGables(e)) S.gables = (S.gables || 0) + 1; });
      return e;
    };
    r.createEntry.__tcFlair = true;
    S.createWrapped = true;
    log('the painters know every house');
  }
  /* Houses that were already standing and merged before this layer arrived are raised again by
   * THE MANY HOUSES (tc_homes.js): it hands each one back to the renderer's own loop, and every
   * layer dresses a house on the way up — the wash here, the new parts there. */

  /* ---- roads ---- */
  function tintRoad(rr, k) {
    var m = rr && rr.meshes ? rr.meshes[k] : null;
    var g = m && m.geometry, pos = g && g.attributes && g.attributes.position, col = g && g.attributes && g.attributes.color;
    if (!pos || !col || g.__tcFlair) return;
    var p = pos.array, c = col.array, n = Math.min(pos.count, col.count), it = col.itemSize;
    var sc = c instanceof Uint8Array ? 255 : c instanceof Uint16Array ? 65535 : 1;
    for (var i = 0; i < n; i++) {
      var f = 0.86 + 0.24 * hash2(Math.round(p[i * 3] * 1.6), Math.round(p[i * 3 + 2] * 1.6), 911);
      c[i * it] = Math.min(sc, c[i * it] * f);
      c[i * it + 1] = Math.min(sc, c[i * it + 1] * f);
      c[i * it + 2] = Math.min(sc, c[i * it + 2] * f);
    }
    col.needsUpdate = true;
    g.__tcFlair = true;
    S.roads++;
  }
  function wrapRoad() {
    var rr = S.road;
    if (!rr || typeof rr.rebuild !== 'function') return;
    if (rr.rebuild.__tcFlair) { S.roadWrapped = true; return; }
    var orig = rr.rebuild.bind(rr);
    rr.rebuild = function () {
      var out = orig.apply(null, arguments);
      safe(function () { tintRoad(rr, arguments[0]); });
      return out;
    };
    rr.rebuild.__tcFlair = true;
    S.roadWrapped = true;
    log('the pavers lay each stone its own tone');
  }

  /* ---- the ground's fine grain ---- */
  var GLSL_NOISE =
    'float tcH(vec2 p) { vec3 a=fract(p.xyx*vec3(.1031,.11369,.13787)); a+=dot(a,a.yzx+19.19); return fract((a.x+a.y)*a.z); }\n' +
    'float tcN(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);\n' +
    '  return mix(mix(tcH(i), tcH(i + vec2(1.0, 0.0)), f.x), mix(tcH(i + vec2(0.0, 1.0)), tcH(i + vec2(1.0, 1.0)), f.x), f.y); }\n';
  var GLSL_DETAIL =
    '{ vec2 tp = vTcWPos.xz;\n' +
    '  float tb = tcN(tp * 0.055); float tm = tcN(tp * 0.21 + 7.3); float tf = tcH(floor(tp * 3.0));\n' +
    '  float tv = (tb - 0.5) * 0.20 + (tm - 0.5) * 0.12 + (tf - 0.5) * 0.10;\n' +
    '  diffuseColor.rgb *= (1.0 + tv);\n' +
    '  float dry = smoothstep(0.55, 0.8, tcN(tp * 0.035 + 31.7)) * step(1.5, vTcWPos.y);\n' +
    '  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.10, 1.00, 0.72), dry * 0.55);\n' +
    /* the look another layer sets: a tint on the ground, and snow on the heights above the beach */
    '  diffuseColor.rgb *= uTcTint;\n' +
    '  float snowLine = 4.0 - 3.5 * smoothstep(0.0, 0.5, uTcSnow);\n' +
    '  float snow = uTcSnow * smoothstep(snowLine, snowLine + 0.7, vTcWPos.y) * (0.78 + 0.22 * tcN(tp * 0.5 + 3.1));\n' +
    '  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.60, 0.65, 0.78), clamp(snow, 0.0, 1.0) * 0.8); }\n';

  function patchTerrain(mat) {
    var prev = mat.onBeforeCompile;
    var ref = {
      mat: mat, prev: prev, until: performance.now() + 20000, origErr: console.error,
      frameAt: safe(function () { var r = engine().renderer; return r && r.info ? r.info.render.frame : null; }),
    };
    S.watch = ref;
    mat.onBeforeCompile = function (sh) {
      if (typeof prev === 'function') prev.call(this, sh);
      if (!sh || typeof sh.vertexShader !== 'string' || sh.vertexShader.indexOf('#include <project_vertex>') < 0
          || sh.fragmentShader.indexOf('#include <color_fragment>') < 0) throw new Error('terrain shader shape not recognised');
      if (!sh.uniforms) throw new Error('terrain shader uniforms not found');
      sh.uniforms.uTcTint = S.look.tint;
      sh.uniforms.uTcSnow = S.look.snow;
      sh.vertexShader = 'varying vec3 vTcWPos;\n' + sh.vertexShader.replace('#include <project_vertex>',
        '#include <project_vertex>\n vTcWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = GLSL_NOISE + 'varying vec3 vTcWPos;\nuniform vec3 uTcTint;\nuniform float uTcSnow;\n'
        + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + GLSL_DETAIL);
    };
    mat.__tcFlair = true;
    mat.needsUpdate = true;
    S.patched++;
    /* THE SAFETY VALVE: a driver that cannot link the patched program says so through the console.
     * The moment it does, the plain material returns. */
    var watchErr = function () {
      try {
        if (S.watch === ref && /Shader Error|THREE\.WebGLProgram/.test(String(arguments[0]))) revertTerrain();
      } catch (e) {}
      return ref.origErr.apply(console, arguments);
    };
    watchErr.__tcFlair = true;
    console.error = watchErr;
    log('the ground wears its fine grain');
  }
  function revertTerrain() {
    var ref = S.watch;
    if (!ref) return;
    S.watch = null;
    safe(function () { ref.mat.onBeforeCompile = ref.prev; delete ref.mat.__tcFlair; ref.mat.needsUpdate = true; });
    safe(function () { if (console.error.__tcFlair) console.error = ref.origErr; });
    S.reverted = true;
    log('the driver refused the fine grain — the ground keeps its plain coat');
  }

  /* ---- follow the engine ---- */
  function reset() {
    S.render = null; S.road = null; S.terrain = null;
    S.createWrapped = false; S.roadWrapped = false; S.queued = false;
    S.queue = []; S.reverted = false;
    if (S.watch) { S.watch.until = 0; }
  }
  function ensure() {
    var gp = gameplay();
    if (!inWorld(gp)) return;
    if (gp !== S.gp) { reset(); S.gp = gp; }
    var eng = engine();
    if (!eng) return;
    if (!S.render) S.render = safe(function () { return gp.buildingRender; }) || null;
    if (S.render) wrapCreateEntry();
    if (!S.road) S.road = safe(function () { return eng.roadRender; }) || null;
    if (S.road) {
      wrapRoad();
      if (S.roadWrapped && S.road.meshes) safe(function () { tintRoad(S.road, 0); tintRoad(S.road, 1); });
    }
    var tm = safe(function () { return eng.terrainRender && eng.terrainRender.material; }) || null;
    if (tm && tm !== S.terrain && !S.reverted) { S.terrain = tm; safe(function () { patchTerrain(tm); }); }
    /* the watch on the console ends by itself: four rendered frames after the patch (the patched
     * program links on the first of them, so a refusal is already on the console), or twenty
     * seconds where nothing renders — whichever comes first */
    if (S.watch) {
      var fr = safe(function () { var r = engine().renderer; return r && r.info ? r.info.render.frame : null; });
      var proven = typeof S.watch.frameAt === 'number' && typeof fr === 'number' && fr - S.watch.frameAt >= 4;
      if (proven || performance.now() > S.watch.until) {
        var ref = S.watch; S.watch = null;
        safe(function () { if (console.error.__tcFlair) console.error = ref.origErr; });
      }
    }
  }

  function boot() { try { ensure(); } catch (err) { try { console.warn('[tc_flair] boot', err && err.message); } catch (e) {} } }
  if (typeof document !== 'undefined') {
    boot();
    setInterval(boot, POLL_MS);
    window.addEventListener('load', boot);
  }

  window.__tcFlair = {
    get version() { return VERSION; },
    get armed() { return !!(S.createWrapped && S.roadWrapped); },
    get terrainPatched() { return !!(S.terrain && S.terrain.__tcFlair); },
    get terrainReverted() { return S.reverted; },
    /* true while a shader error from the driver would still pull the fine grain back */
    get watching() { return !!S.watch; },
    /* setLook({ tint: [r, g, b], snow: 0..1 }) — the tint multiplies the ground; snow whitens the heights */
    setLook: function (o) {
      o = o || {};
      var t = S.look.tint.value;
      if (o.tint && o.tint.length >= 3) {
        t.x = clamp01(o.tint[0], 0.5, 1.5); t.y = clamp01(o.tint[1], 0.5, 1.5); t.z = clamp01(o.tint[2], 0.5, 1.5);
      }
      if (typeof o.snow === 'number') S.look.snow.value = Math.max(0, Math.min(1, o.snow));
      return !!(S.terrain && S.terrain.__tcFlair);
    },
    get look() { return { tint: [S.look.tint.value.x, S.look.tint.value.y, S.look.tint.value.z], snow: S.look.snow.value }; },
    matchGables: function (e) { return matchGables(e); },
    stats: function () { return { houses: S.houses, roofs: S.roofs, rebuilt: S.rebuilt, roads: S.roads, patched: S.patched, gables: S.gables || 0, queued: S.queue.length, reverted: S.reverted }; },
  };
  log('The Fine Grain v' + VERSION + ' loaded');
})();
