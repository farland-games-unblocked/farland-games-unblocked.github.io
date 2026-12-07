/* =========================================================================
 * TWIN CROWNS — THE ROYAL LOOK (tc_royal.js)  v1.0.0
 * =========================================================================
 * A visual layer on top of the engine, the finishes shader and THE FINE
 * GRAIN (tc_flair.js). No engine file touched.
 *
 *   THE ROOFS    Every building's roof tiles are moved to a family of deep,
 *                warm browns. Each tile keeps a little of its own hue and its
 *                own light/dark, so slopes still read as laid tiles. Beams,
 *                iron and glass on the roof are left alone. The remap is a
 *                projection (a remapped tile is too dark to be picked again),
 *                so running it twice never compounds.
 *   THE LIGHT    After the sky sets the sun and sky light each frame, the sun
 *                is made a little stronger and the flat sky fill a little
 *                weaker and cooler, for deeper, more sculpted shadows.
 *   THE GRADE    The scene is drawn into an HDR buffer and finished in one
 *                full-screen pass before tone mapping: gentle contrast, warm
 *                highlights and cool shadows, neon greens calmed toward
 *                olive, a light sharpen and a soft vignette.
 *
 * HOUSE RULES: everything runs inside safe(); if a step fails the realm keeps
 * the engine's own look. Toggle from the console:
 *   __tcRoyal.set({ grade: false })   // or { roofs:false }, { light:false }
 * The choice is remembered in localStorage.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcRoyal) return;

  var VERSION = '1.9.0';
  var POLL_MS = 500;
  var LS_KEY = 'tcRoyal.v2';   /* v2.1: fresh key — old saved toggles must not turn the colour layers back on */

  function safe(fn, dflt) { try { return fn(); } catch (e) { return dflt; } }
  function log() { try { console.info('%c[tc_royal]', 'color:#c9a25a', Array.prototype.join.call(arguments, ' ')); } catch (e) {} }

  var opts = safe(function () { return JSON.parse(localStorage.getItem(LS_KEY) || '{}'); }, {}) || {};
  var ON = {
    roofs: opts.roofs === true,          /* v2.1: off by default — the original colours are back (user request) */
    light: opts.light === true,
    grade: opts.grade === true,
    ground: opts.ground !== false,
  };

  var S = {
    engine: null, renderer: null, br: null,
    roofsWrapped: false, roofs: 0,
    lightHooked: false,
    post: null, gradeFailed: false,
  };

  /* =======================================================================
   * THE ROOFS
   * ======================================================================= */
  function srgb2lin(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  function lum(r, g, b) { return 0.2126 * r + 0.7152 * g + 0.0722 * b; }

  /* ---- v1.6 THE TERRACOTTA TOWN (after the user's reference image): warm orange clay
   * tiles in several shades, so neighbours are not copies; civic buildings sometimes get
   * slate; about a third of the roofs carry moss. Orange, not red. */
  function lin3(r, g, b) { return [srgb2lin(r / 255), srgb2lin(g / 255), srgb2lin(b / 255)]; }
  var MAT = {
    clay:     lin3(206, 102, 54),      /* fresh orange clay tile */
    burnt:    lin3(184, 84, 44),       /* deeper, kiln-dark tile */
    sunbaked: lin3(214, 124, 66),      /* sun-faded, lighter tile */
    aged:     lin3(166, 92, 58),       /* old, brown-weathered tile */
    slate:    lin3(72, 78, 88),        /* blue-grey slate, for some civic buildings */
    slateBlue: lin3(58, 76, 124),      /* v1.9: deep blue slate, as in the storybook villages */
    redtile:  lin3(176, 56, 42),       /* v1.9: rich red clay tile */
    moss:     lin3(110, 112, 60),      /* moss and lichen, for patches */
  };
  var POOLS = {
    house:  [['clay', 22], ['burnt', 12], ['sunbaked', 10], ['aged', 10], ['redtile', 18], ['slateBlue', 28]],
    civic:  [['slateBlue', 35], ['slate', 20], ['redtile', 25], ['clay', 20]],
    work:   [['clay', 25], ['burnt', 18], ['aged', 22], ['redtile', 15], ['slateBlue', 20]],
  };
  var CIVIC = { castle: 1, manor: 1, townhall: 1, church: 1, chapel: 1, cathedral: 1, keep: 1, school: 1, library: 1 };
  var PICK_MIN_L = 0.11;
  var PICK_MAX_L = 0.80;
  var MAX_OUT_L = 0.29;      /* below the finishes shader's 'pale plaster' threshold */
  var DONE_GR = 0.33;        /* a tile whose green is under a third of its red is already terracotta: never repainted */  var REF_L = 0.28;          /* the engine's typical tile lightness */

  function hashStr(s) { var h = 2166136261; s = String(s); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) { var a = seed | 0; return function () { a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function pickFrom(pool, u) { var tot = 0, i; for (i = 0; i < pool.length; i++) tot += pool[i][1]; u *= tot; for (i = 0; i < pool.length; i++) { if ((u -= pool[i][1]) < 0) return pool[i][0]; } return pool[0][0]; }
  function hash3(x, y, z) { var h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

  /* the roof a building gets: its material, its own light/dark, and how much moss it carries */
  function roofStyle(b) {
    var type = b && b.type || '', R = rng(hashStr((b && b.id) + ':roof'));
    var pool = type === 'house' ? POOLS.house : CIVIC[type] ? POOLS.civic : POOLS.work;
    var mat = pickFrom(pool, R());
    return {
      col: MAT[mat],
      gain: 0.88 + 0.22 * R(),
      moss: mat === 'slate' || mat === 'slateBlue' ? 0.10 * R() : R() < 0.35 ? 0.10 + 0.20 * R() : 0,
      seed: (R() * 1e6) | 0,
    };
  }

  function remapRoofColors(geo, st, strict) {
    var a = geo && geo.attributes && geo.attributes.color, pos = geo && geo.attributes && geo.attributes.position;
    var nrm = geo && geo.attributes && geo.attributes.normal;
    if (!a || !a.array || a.itemSize < 3) return 0;
    var arr = a.array, it = a.itemSize, n = a.count, i, r, g, b, L, k, sc = 1, hit = 0, c = st.col, out = [0, 0, 0], m, oL;
    if (arr instanceof Uint8Array) sc = 255;
    else if (arr instanceof Uint16Array) sc = 65535;
    for (i = 0; i < n; i++) {
      r = arr[i * it] / sc; g = arr[i * it + 1] / sc; b = arr[i * it + 2] / sc;
      L = lum(r, g, b);
      if (L < PICK_MIN_L || L > PICK_MAX_L) continue;
      /* warm tile tones only: red over green over blue (clay, terracotta, straw, tan) */
      if (!(r > g && g >= b - 0.02 && r - b > 0.08)) continue;
      if (g < r * DONE_GR) continue;
      /* in a building's body only saturated tile-orange on a pitched face is a roof (tower
       * cones, porch roofs); cream walls, timber and cloth are left alone */
      if (strict && !(g < r * 0.66 && r - b > 0.22 && nrm && Math.abs(nrm.getY(i)) > 0.22 && Math.abs(nrm.getY(i)) < 0.97)) continue;
      k = Math.pow(L / REF_L, 0.7);
      if (k < 0.6) k = 0.6; else if (k > 1.25) k = 1.25;
      k *= st.gain;
      out[0] = c[0] * k; out[1] = c[1] * k; out[2] = c[2] * k;
      /* moss and lichen gather in patches (about half a unit across) */
      if (st.moss > 0 && pos) {
        var hx = Math.floor(pos.getX(i) * 1.8), hy = Math.floor(pos.getY(i) * 1.8), hz = Math.floor(pos.getZ(i) * 1.8);
        var h = hash3(hx + st.seed, hy, hz);
        if (h < st.moss * 1.6) {
          m = 0.35 * (1 - h / (st.moss * 1.6));
          out[0] += (MAT.moss[0] * k - out[0]) * m; out[1] += (MAT.moss[1] * k - out[1]) * m; out[2] += (MAT.moss[2] * k - out[2]) * m;
        }
      }
      oL = lum(out[0], out[1], out[2]);
      if (oL > MAX_OUT_L) { m = MAX_OUT_L / oL; out[0] *= m; out[1] *= m; out[2] *= m; }
      /* the building shader reads very bright orange (red above 0.71) as a flame and makes it
       * glow at night: a tile must stay below that */
      if (out[0] > 0.66) { m = 0.66 / out[0]; out[0] *= m; out[1] *= m; out[2] *= m; }
      arr[i * it] = Math.min(1, out[0]) * sc;
      arr[i * it + 1] = Math.min(1, out[1]) * sc;
      arr[i * it + 2] = Math.min(1, out[2]) * sc;
      hit++;
    }
    if (hit) a.needsUpdate = true;
    return hit;
  }

  function dressRoof(entry) {
    if (!ON.roofs || !entry || !entry.roof || !entry.roof.geometry) return;
    var g = entry.roof.geometry;
    if (g.__tcRoyal) return;                                 /* this roof is already dressed */
    /* painted in place: the engine bakes from this very buffer. The remap is a projection
     * (a painted tile is too dark to be picked again), so a second pass never compounds. */
    g.__tcRoyal = true;
    var st = roofStyle(entry.building);
    if (remapRoofColors(g, st)) S.roofs++;
    var bg = entry.body && entry.body.geometry;
    if (bg && !bg.__tcRoyal && bg !== g) { bg.__tcRoyal = true; remapRoofColors(bg, st, true); }
  }

  function wrapRoofs(br) {
    if (!br || typeof br.createEntry !== 'function') return;
    if (!br.createEntry.__tcRoyal) {
      var oc = br.createEntry.bind(br);
      br.createEntry = function (b) {
        var e = oc(b);
        safe(function () { dressRoof(e); });
        return e;
      };
      br.createEntry.__tcRoyal = true;
    }
    if (typeof br.bakeEntry === 'function' && !br.bakeEntry.__tcRoyal) {
      var ob = br.bakeEntry.bind(br);
      br.bakeEntry = function (e) {
        safe(function () { dressRoof(e); });
        return ob(e);
      };
      br.bakeEntry.__tcRoyal = true;
    }
    /* entries made before this layer arrived and not yet merged */
    safe(function () {
      var list = br.entries instanceof Map ? Array.from(br.entries.values()) : Object.keys(br.entries || {}).map(function (k) { return br.entries[k]; });
      list.forEach(function (e) { if (e && !e.baked) dressRoof(e); });
    });
    S.roofsWrapped = true;
    log('the roofers lay the dark tiles');
  }

  /* =======================================================================
   * THE LIGHT
   * ======================================================================= */
  /* v1.5: soft, bright daylight — a generous sky fill so shadows stay open */
  var LIGHT = {
    sunGain: 1.25,
    hemiGain: 0.85,
    sunTint: [1.0, 0.86, 0.66],      /* v1.9: a golden sun */
    nightFloor: 0.5,                 /* v1.9: moonlight never lets the village go black */
    hemiSkyTint: [0.85, 0.95, 1.2],      /* a slightly cool sky fill */
    hemiGndTint: [1.05, 1.0, 0.85],     /* a green-gold bounce from the meadows */
  };
  /* v1.5: an airy, pale-blue haze that starts nearer, so distant islands sit in the air */
  var HAZE = { near: 1, far: 1, tint: [0.78, 0.87, 0.95], mix: 0 };   /* v1.6: no haze — the engine's own fog, untouched */
  function mixColor(col, target, amt, memo) {
    if (!col) return;
    if (memo.out && col.r === memo.out[0] && col.g === memo.out[1] && col.b === memo.out[2]) return;
    col.r += (target[0] - col.r) * amt; col.g += (target[1] - col.g) * amt; col.b += (target[2] - col.b) * amt;
    memo.out = [col.r, col.g, col.b];
  }
  /* re-apply only when the sky has changed the value since we last touched it */
  function gainScalar(obj, key, gain, memo, floor) {
    var v = obj[key];
    if (memo.out !== undefined && Math.abs(v - memo.out) < 1e-6) return;
    memo.base = v;
    memo.out = Math.max(v * gain, floor || 0);
    obj[key] = memo.out;
  }
  function gainColor(col, tint, memo) {
    if (!col) return;
    if (memo.out && col.r === memo.out[0] && col.g === memo.out[1] && col.b === memo.out[2]) return;
    col.r *= tint[0]; col.g *= tint[1]; col.b *= tint[2];
    memo.out = [col.r, col.g, col.b];
  }
  function hookLight(sky) {
    if (!sky || typeof sky.update !== 'function' || sky.update.__tcRoyal) { S.lightHooked = !!(sky && sky.update && sky.update.__tcRoyal); return; }
    var orig = sky.update;
    var memo = { sun: {}, hemi: {}, sky: {}, gnd: {}, fn: {}, ff: {}, fc: {} };
    sky.update = function () {
      var out = orig.apply(this, arguments);
      if (ON.light) safe(function () {
        var fog = S.engine && S.engine.scene && S.engine.scene.fog;
        if (fog && fog.near !== undefined) {
          gainScalar(fog, 'near', HAZE.near, memo.fn);
          gainScalar(fog, 'far', HAZE.far, memo.ff);
          mixColor(fog.color, HAZE.tint, HAZE.mix, memo.fc);
        }
        if (sky.sun) { gainScalar(sky.sun, 'intensity', LIGHT.sunGain, memo.sun); if (LIGHT.sunTint) gainColor(sky.sun.color, LIGHT.sunTint, memo.sunc || (memo.sunc = {})); }
        if (sky.hemi) {
          gainScalar(sky.hemi, 'intensity', LIGHT.hemiGain, memo.hemi, LIGHT.nightFloor);
          gainColor(sky.hemi.color, LIGHT.hemiSkyTint, memo.sky);
          gainColor(sky.hemi.groundColor, LIGHT.hemiGndTint, memo.gnd);
        }
      });
      return out;
    };
    sky.update.__tcRoyal = true;
    S.lightHooked = true;
    log('the sun is set a little lower and warmer');
  }

  /* =======================================================================
   * THE GRADE
   * ======================================================================= */
  var GRADE_VS =
    'varying vec2 vUv;\n' +
    'void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }\n';

  var GRADE_FS =
    'uniform sampler2D tScene;\n' +
    'uniform vec2 uTexel;\n' +
    'uniform float uSharp;\n' +
    'uniform float uContrast;\n' +
    'uniform float uSat;\n' +
    'uniform float uGreenSat;\n' + 'uniform float uGreenFresh;\n' + 'uniform float uSeaSat;\n' + 'uniform float uSeaTeal;\n' +
    'uniform float uLift;\n' + 'uniform float uGain;\n' + 'uniform float uHaze;\n' + 'uniform vec3 uHazeCol;\n' +
    'uniform float uSplit;\n' +
    'uniform float uVignette;\n' +
    'uniform sampler2D tDepth;\n' + 'uniform float uNear;\n' + 'uniform float uFar;\n' + 'uniform float uProj;\n' +
    'uniform float uAO;\n' + 'uniform float uAORad;\n' + 'uniform float uAOThick;\n' +
    'uniform sampler2D tBloom;\n' + 'uniform float uBloom;\n' + 'uniform sampler2D tDof;\n' + 'uniform float uDof;\n' + 'uniform float uDofRange;\n' + 'uniform float uDofScale;\n' +
    'uniform vec2 uSunUV;\n' + 'uniform float uSunVis;\n' + 'uniform float uDay;\n' + 'uniform vec3 uSunCol;\n' +
    'uniform float uRays;\n' + 'uniform float uGlare;\n' + 'uniform float uSky;\n' + 'uniform vec3 uSkyTop;\n' + 'uniform vec3 uSkyHor;\n' +
    'varying vec2 vUv;\n' +
    'const vec3 W = vec3(0.2126, 0.7152, 0.0722);\n' +
    'float rlz(vec2 uv) { float d = texture2D(tDepth, uv).x; return uNear * uFar / (uFar - d * (uFar - uNear)); }\n' +
    'void main() {\n' +
    '  vec3 c = texture2D(tScene, vUv).rgb;\n' +
    /* a light unsharp mask: crisper silhouettes on the low-poly models */
    '  if (uSharp > 0.0) {\n' +
    '    vec3 n = texture2D(tScene, vUv + vec2(uTexel.x, 0.0)).rgb + texture2D(tScene, vUv - vec2(uTexel.x, 0.0)).rgb\n' +
    '           + texture2D(tScene, vUv + vec2(0.0, uTexel.y)).rgb + texture2D(tScene, vUv - vec2(0.0, uTexel.y)).rgb;\n' +
    '    c = max(c + (c - n * 0.25) * uSharp, vec3(0.0));\n' +
    '  }\n' +
    /* v1.7 AMBIENT OCCLUSION: a soft darkening wherever surfaces crowd each other — under
     * eaves, where walls meet the ground, between trees. Screen-space, from the depth
     * buffer: 12 samples on a spiral whose world radius stays constant with distance. */
    '  if (uAO > 0.0) {\n' +
    '    float z0 = rlz(vUv);\n' +
    '    if (z0 < uFar * 0.98) {\n' +
    '      float rad = uAORad * uProj / z0;\n' +
    '      float spin = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;\n' +
    '      float occ = 0.0;\n' +
    '      for (int i = 0; i < 12; i++) {\n' +
    '        float t = (float(i) + 0.5) / 12.0;\n' +
    '        float a = spin + float(i) * 2.3999632;\n' +
    '        vec2 o = vec2(cos(a) * uTexel.x / uTexel.y, sin(a)) * rad * sqrt(t);\n' +
    '        float dz = z0 - rlz(vUv + o);\n' +
    '        occ += clamp(dz / uAOThick, 0.0, 1.0) * (1.0 - smoothstep(uAOThick * 2.0, uAOThick * 6.0, dz));\n' +
    '      }\n' +
    '      c *= 1.0 - uAO * clamp(occ / 12.0 * 1.6, 0.0, 1.0);\n' +
    '    }\n' +
    '  }\n' +
    /* v1.9 THE GOLDEN HOUR — a cinematic sky, the sun's glare and its shafts, and bloom */
    '  float zHere = rlz(vUv);\n' +
    /* v2.0 DEPTH OF FIELD: what the camera looks at stays sharp, the far land softens like a lens */
    '  if (uDof > 0.0) {\n' +
    '    float zf = rlz(vec2(0.5, 0.45));\n' +
    '    float coc = clamp((abs(zHere - zf) / max(zf, 1.0) - uDofRange) * uDofScale, 0.0, 1.0);\n' +
    '    c = mix(c, texture2D(tDof, vUv).rgb, coc * uDof);\n' +
    '  }\n' +
    '  float skyMask = smoothstep(uFar * 0.55, uFar * 0.8, zHere);\n' +
    '  vec2 asp = vec2(uTexel.y / uTexel.x, 1.0);\n' +
    '  float sd = length((vUv - uSunUV) * asp);\n' +
    /* the sky: deep blue overhead melting into warm gold at the horizon and around the sun */
    '  if (uSky > 0.0 && skyMask > 0.0) {\n' +
    '    float h = clamp(vUv.y * 1.15 - 0.05, 0.0, 1.0);\n' +
    '    vec3 grad = mix(uSkyHor, uSkyTop, smoothstep(0.0, 0.85, h));\n' +
    '    grad = mix(grad, uSkyHor * 1.3, exp(-sd * 5.0) * 0.6 * uSunVis);\n' +
    '    float keep = clamp(dot(c, W) / (dot(grad, W) + 1e-3), 0.75, 1.15);\n' +   /* keep the clouds' light and shade */
    '    c = mix(c, grad * keep, skyMask * uSky * uDay);\n' +
    '  }\n' +
    /* god rays: march toward the sun through the depth buffer, gathering open sky */
    '  if (uRays > 0.0 && uSunVis > 0.0) {\n' +
    '    vec2 dlt = (vUv - uSunUV) / 28.0; vec2 uvr = vUv; float acc = 0.0, wgt = 1.0;\n' +
    '    float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));\n' +
    '    uvr -= dlt * jit;\n' +
    '    for (int i = 0; i < 28; i++) {\n' +
    '      uvr -= dlt;\n' +
    '      vec2 cu = clamp(uvr, vec2(0.001), vec2(0.999));\n' +
    '      acc += smoothstep(uFar * 0.55, uFar * 0.8, rlz(cu)) * wgt; wgt *= 0.955;\n' +
    '    }\n' +
    '    c += uSunCol * (acc / 16.0) * uRays * uSunVis * exp(-sd * 1.6);\n' +
    '  }\n' +
    /* the sun's glare and a warm wash of light across the frame from its side */
    '  c += uSunCol * uSunVis * uGlare * (1.4 * exp(-sd * 14.0) + 0.35 * exp(-sd * 3.0));\n' +
    /* bloom: windows, lanterns, sunlit roofs and the sky near the sun bleed soft light */
    '  c += texture2D(tBloom, vUv).rgb * uBloom;\n' +
    '  float l = dot(c, W);\n' +
    /* v1.5 THE BRIGHT ISLES (after the user's reference): fresh greens, teal water,
     * soft light. Greens lose a little of their olive red and gain saturation; blues
     * gain saturation and lean teal; everything is lifted and brightened a little. */
    '  vec3 chroma = c - vec3(l);\n' +
    '  float green = clamp((c.g - max(c.r, c.b)) / (l + 1e-3) * 2.2, 0.0, 1.0);\n' +
    '  float sea = clamp((c.b - c.r) / (l + 1e-3) * 1.2, 0.0, 1.0) * (1.0 - green);\n' +
    '  c = vec3(l) + chroma * uSat * (1.0 + green * (uGreenSat - 1.0) + sea * (uSeaSat - 1.0));\n' +
    '  c = max(c, vec3(0.0));\n' +
    '  c.r *= 1.0 - green * uGreenFresh;\n' +
    '  c *= mix(vec3(1.0), vec3(0.80, 1.05, 0.97), sea * uSeaTeal);\n' +
    '  c *= uGain;\n' +
    /* lifted shadows with a cool, airy tint, as under a bright sky */
    '  c += uLift * vec3(0.010, 0.014, 0.018) * (1.0 - smoothstep(0.0, 0.25, dot(c, W)));\n' +
    /* aerial haze: the far (upper) part of the view sinks into a pale, airy blue */
    '  c = mix(c, uHazeCol, uHaze * smoothstep(0.30, 1.05, vUv.y));\n' +
    /* contrast around middle grey, in log space so the highlights stay soft */
    '  c = 0.18 * pow(max(c, vec3(1e-5)) / 0.18, vec3(uContrast));\n' +
    /* split tone: cool shadows, warm highlights */
    '  float t = smoothstep(0.02, 0.55, dot(c, W));\n' +
    '  c *= mix(vec3(1.0) + uSplit * vec3(-0.03, -0.005, 0.035), vec3(1.0) + uSplit * vec3(0.06, 0.015, -0.07), t);\n' +
    /* a soft vignette */
    '  vec2 q = (vUv - 0.5) * vec2(1.0, 0.82);\n' +
    '  c *= 1.0 - uVignette * smoothstep(0.28, 0.78, length(q) * 1.15);\n' +
    '  gl_FragColor = vec4(c, 1.0);\n' +
    '  #include <tonemapping_fragment>\n' +
    '  #include <colorspace_fragment>\n' +
    '}\n';

  /* v1.9 bloom: a bright pass at half size, then a wide two-step gaussian at quarter size */
  var BRIGHT_FS =
    'uniform sampler2D tScene; uniform vec2 uTexel; uniform float uThresh; uniform float uKnee;\n' +
    'varying vec2 vUv;\n' +
    'void main() {\n' +
    '  vec2 o = uTexel * 0.5;\n' +
    '  vec3 c = 0.25 * (texture2D(tScene, vUv + vec2(-o.x, -o.y)).rgb + texture2D(tScene, vUv + vec2(o.x, -o.y)).rgb\n' +
    '                 + texture2D(tScene, vUv + vec2(-o.x, o.y)).rgb + texture2D(tScene, vUv + vec2(o.x, o.y)).rgb);\n' +
    '  float l = max(c.r, max(c.g, c.b));\n' +
    '  float k = smoothstep(uThresh, uThresh + uKnee, l);\n' +
    '  gl_FragColor = vec4(min(c * k, vec3(8.0)), 1.0);\n' +
    '}\n';
  var BLUR_FS =
    'uniform sampler2D tSrc; uniform vec2 uDir;\n' +
    'varying vec2 vUv;\n' +
    'void main() {\n' +
    '  vec3 s = texture2D(tSrc, vUv).rgb * 0.2270270;\n' +
    '  s += (texture2D(tSrc, vUv + uDir * 1.3846153).rgb + texture2D(tSrc, vUv - uDir * 1.3846153).rgb) * 0.3162162;\n' +
    '  s += (texture2D(tSrc, vUv + uDir * 3.2307692).rgb + texture2D(tSrc, vUv - uDir * 3.2307692).rgb) * 0.0702702;\n' +
    '  gl_FragColor = vec4(s, 1.0);\n' +
    '}\n';

  var GRADE = { sharp: 0.15, contrast: 1.06, sat: 1.16, greenSat: 1.05, greenFresh: 0.12, seaSat: 1.15, seaTeal: 0.5, lift: 0.6, gain: 1.05, haze: 0, hazeCol: [0.55, 0.70, 0.80], split: 1.7, vignette: 0.2, ao: 0.6, aoRad: 1.4, aoThick: 0.5, bloom: 0.55, bloomThresh: 0.85, bloomKnee: 0.8, rays: 0.35, glare: 0.25, sky: 0.85, skyTop: [0.04, 0.20, 0.66], skyHor: [1.0, 0.58, 0.30], sunStrength: 1.0, dof: 0.85, dofRange: 0.35, dofScale: 1.4 };   /* v1.9: the golden hour */

  /* the engine does not export three.js: borrow the constructors from objects it already made */
  function recoverThree(engine) {
    var T = {};
    var scene = engine.scene, sky = engine.sky;
    T.Scene = scene && scene.constructor;
    var shadowRT = sky && sky.sun && sky.sun.shadow && sky.sun.shadow.map;
    T.RenderTarget = shadowRT && shadowRT.constructor;
    var anyMesh = null, shaderMat = null;
    scene.traverse(function (o) {
      if (!anyMesh && o.isMesh && o.type === 'Mesh' && o.geometry && o.geometry.attributes && o.geometry.attributes.position
        && o.geometry.attributes.position.isBufferAttribute && o.geometry.attributes.position.array instanceof Float32Array) anyMesh = o;
      if (!shaderMat && o.isMesh && o.material && o.material.type === 'ShaderMaterial') shaderMat = o.material;
    });
    if (!anyMesh || !shaderMat || !T.Scene || !T.RenderTarget) return null;
    T.Mesh = anyMesh.constructor;
    T.BufferGeometry = anyMesh.geometry.constructor;
    T.BufferAttribute = anyMesh.geometry.attributes.position.constructor;
    T.ShaderMaterial = shaderMat.constructor;
    return T;
  }

  function buildPost(engine) {
    var r = engine.renderer, T = recoverThree(engine);
    if (!T) return null;
    var size = { x: 1, y: 1 };
    size.x = r.domElement.width || 1; size.y = r.domElement.height || 1;
    var gl = r.getContext();
    var webgl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
    var aa = safe(function () { return gl.getContextAttributes().antialias; }, false);
    var rt = new T.RenderTarget(Math.max(1, size.x), Math.max(1, size.y), {
      type: 1016,               /* HalfFloatType: keep the HDR range for the grade */
      samples: webgl2 && aa ? 4 : 0,
      depthBuffer: true,
    });
    /* v1.7: the depth the occlusion reads. three.js does not hand out its DepthTexture
     * class, so a plain texture is dressed as one (the renderer only checks these fields). */
    var depthOK = false;
    safe(function () {
      var dt = new (rt.texture.constructor)();
      dt.isDepthTexture = true;
      dt.format = 1026;          /* DepthFormat */
      dt.type = 1014;            /* UnsignedIntType */
      dt.image = { width: Math.max(1, size.x), height: Math.max(1, size.y), depth: 1 };
      dt.magFilter = 1003; dt.minFilter = 1003;   /* NearestFilter */
      dt.generateMipmaps = false; dt.flipY = false;
      dt.compareFunction = null;
      rt.depthTexture = dt;
      depthOK = true;
    });
    /* the borrowed constructor may be a shape subclass (a box, a plane) that builds
     * its own index and attributes: strip it back to a bare geometry */
    var geo = new T.BufferGeometry();
    geo.setIndex(null);
    Object.keys(geo.attributes).forEach(function (k) { geo.deleteAttribute(k); });
    geo.clearGroups();
    geo.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    /* v1.9: the bloom targets and passes */
    function smallRT(div) { return new T.RenderTarget(Math.max(1, Math.floor(size.x / div)), Math.max(1, Math.floor(size.y / div)), { type: 1016, depthBuffer: false }); }
    var rtHalf = smallRT(2), rtQa = smallRT(4), rtQb = smallRT(4), rtDa = smallRT(3), rtDb = smallRT(3);
    function passMat(fs, uni) { var m = new T.ShaderMaterial({ vertexShader: GRADE_VS, fragmentShader: fs, uniforms: uni, depthTest: false, depthWrite: false }); m.toneMapped = false; return m; }
    var brightMat = passMat(BRIGHT_FS, { tScene: { value: rt.texture }, uTexel: { value: { x: 1 / size.x, y: 1 / size.y } }, uThresh: { value: GRADE.bloomThresh }, uKnee: { value: GRADE.bloomKnee } });
    var blurMat = passMat(BLUR_FS, { tSrc: { value: null }, uDir: { value: { x: 0, y: 0 } } });
    var downMat = passMat(BRIGHT_FS, { tScene: { value: rt.texture }, uTexel: { value: { x: 1 / size.x, y: 1 / size.y } }, uThresh: { value: -1 }, uKnee: { value: 0.001 } });
    var mat = new T.ShaderMaterial({
      vertexShader: GRADE_VS,
      fragmentShader: GRADE_FS,
      uniforms: {
        tBloom: { value: rtQa.texture }, uBloom: { value: GRADE.bloom },
        tDof: { value: rtDa.texture }, uDof: { value: GRADE.dof }, uDofRange: { value: GRADE.dofRange }, uDofScale: { value: GRADE.dofScale },
        uSunUV: { value: { x: 0.5, y: 2 } }, uSunVis: { value: 0 }, uDay: { value: 1 }, uSunCol: { value: { x: 1, y: 0.6, z: 0.3 } },
        uRays: { value: GRADE.rays }, uGlare: { value: GRADE.glare }, uSky: { value: GRADE.sky },
        uSkyTop: { value: { x: GRADE.skyTop[0], y: GRADE.skyTop[1], z: GRADE.skyTop[2] } }, uSkyHor: { value: { x: GRADE.skyHor[0], y: GRADE.skyHor[1], z: GRADE.skyHor[2] } },
        tScene: { value: rt.texture },
        uTexel: { value: { x: 1 / size.x, y: 1 / size.y } },
        uSharp: { value: GRADE.sharp },
        uContrast: { value: GRADE.contrast },
        uSat: { value: GRADE.sat },
        uGreenSat: { value: GRADE.greenSat },
        uGreenFresh: { value: GRADE.greenFresh },
        uSeaSat: { value: GRADE.seaSat },
        uSeaTeal: { value: GRADE.seaTeal },
        uLift: { value: GRADE.lift },
        uGain: { value: GRADE.gain },
        uHaze: { value: GRADE.haze },
        uHazeCol: { value: { x: GRADE.hazeCol[0], y: GRADE.hazeCol[1], z: GRADE.hazeCol[2] } },
        uSplit: { value: GRADE.split },
        uVignette: { value: GRADE.vignette },
        tDepth: { value: depthOK ? rt.depthTexture : null },
        uNear: { value: 1 }, uFar: { value: 1000 }, uProj: { value: 1 },
        uAO: { value: depthOK ? GRADE.ao : 0 }, uAORad: { value: GRADE.aoRad }, uAOThick: { value: GRADE.aoThick },
      },
      depthTest: false,
      depthWrite: false,
    });
    mat.toneMapped = true;
    var tri = new T.Mesh(geo, mat);
    tri.frustumCulled = false;
    var scene = new T.Scene();
    scene.add(tri);
    function passScene(m) { var t = new T.Mesh(geo, m); t.frustumCulled = false; var s = new T.Scene(); s.add(t); return s; }
    return {
      rt: rt, mat: mat, scene: scene, size: size, engine: engine, renderer: r, depthOK: depthOK,
      rtHalf: rtHalf, rtQa: rtQa, rtQb: rtQb, rtDa: rtDa, rtDb: rtDb, brightMat: brightMat, blurMat: blurMat, downMat: downMat, downScene: null,
      brightScene: passScene(brightMat), blurScene: passScene(blurMat), dofScene: passScene(downMat),
      V: new (engine.scene.position.constructor)(),
    };
  }

  function hookGrade(engine) {
    var r = engine.renderer;
    if (!r || r.render.__tcRoyal) return;
    var orig = r.render;
    var tmp = { x: 0, y: 0 };
    var failures = 0;
    r.render = function (scene, camera) {
      var P = S.post;
      if (!ON.grade || S.gradeFailed || scene !== engine.scene || r.getRenderTarget() !== null || (r.xr && r.xr.isPresenting)) {
        return orig.call(this, scene, camera);
      }
      if (!P || P.engine !== engine) {
        P = S.post = safe(function () { return buildPost(engine); });
        if (!P) { return orig.call(this, scene, camera); }
      }
      try {
        tmp.x = r.domElement.width; tmp.y = r.domElement.height;
        if (tmp.x !== P.size.x || tmp.y !== P.size.y) {
          P.size.x = tmp.x; P.size.y = tmp.y;
          if (P.rt.depthTexture && P.rt.depthTexture.image) { P.rt.depthTexture.image.width = Math.max(1, tmp.x); P.rt.depthTexture.image.height = Math.max(1, tmp.y); }
          P.rt.setSize(Math.max(1, tmp.x), Math.max(1, tmp.y));
          P.mat.uniforms.uTexel.value = { x: 1 / tmp.x, y: 1 / tmp.y };
          P.brightMat.uniforms.uTexel.value = { x: 1 / tmp.x, y: 1 / tmp.y };
          P.rtHalf.setSize(Math.max(1, tmp.x >> 1), Math.max(1, tmp.y >> 1));
          P.rtQa.setSize(Math.max(1, tmp.x >> 2), Math.max(1, tmp.y >> 2));
          P.rtQb.setSize(Math.max(1, tmp.x >> 2), Math.max(1, tmp.y >> 2));
          P.rtDa.setSize(Math.max(1, Math.floor(tmp.x / 3)), Math.max(1, Math.floor(tmp.y / 3)));
          P.rtDb.setSize(Math.max(1, Math.floor(tmp.x / 3)), Math.max(1, Math.floor(tmp.y / 3)));
          P.downMat.uniforms.uTexel.value = { x: 1 / tmp.x, y: 1 / tmp.y };
        }
        var low = engine.graphicsLevel === 'low', U = P.mat.uniforms;
        U.uSharp.value = low ? 0 : GRADE.sharp;
        U.uContrast.value = GRADE.contrast;
        U.uSat.value = GRADE.sat;
        U.uGreenSat.value = GRADE.greenSat;
        U.uGreenFresh.value = GRADE.greenFresh;
        U.uSeaSat.value = GRADE.seaSat;
        U.uSeaTeal.value = GRADE.seaTeal;
        U.uLift.value = GRADE.lift;
        U.uGain.value = GRADE.gain;
        U.uHaze.value = GRADE.haze;
        U.uHazeCol.value.x = GRADE.hazeCol[0]; U.uHazeCol.value.y = GRADE.hazeCol[1]; U.uHazeCol.value.z = GRADE.hazeCol[2];
        U.uSplit.value = GRADE.split;
        U.uVignette.value = GRADE.vignette;
        U.uAO.value = P.depthOK ? GRADE.ao : 0;
        U.uAORad.value = GRADE.aoRad; U.uAOThick.value = GRADE.aoThick;
        if (camera && camera.isPerspectiveCamera) {
          U.uNear.value = camera.near; U.uFar.value = camera.far;
          U.uProj.value = camera.projectionMatrix.elements[5] * 0.5;
        } else U.uAO.value = 0;
        /* the sun: where it stands on screen, how high, and its colour */
        var sunUV = U.uSunUV.value, day = 1, vis = 0;
        safe(function () {
          var sun = engine.sky && engine.sky.sun, V = P.V;
          if (!sun || !camera || !camera.isPerspectiveCamera) return;
          var dx = sun.position.x - sun.target.position.x, dy = sun.position.y - sun.target.position.y, dz = sun.position.z - sun.target.position.z;
          var sd0 = engine.sky.state && engine.sky.state.sunDir;
          if (sd0 && typeof sd0.x === 'number') { dx = sd0.x; dy = sd0.y; dz = sd0.z; }
          var dl = Math.hypot(dx, dy, dz) || 1; dx /= dl; dy /= dl; dz /= dl;
          day = Math.max(0, Math.min(1, (dy + 0.02) / 0.2)); day = day * day * (3 - 2 * day);
          /* at night the engine's sun light becomes the moon: read the realm's own clock instead */
          var fr = engine.sky.state && engine.sky.state.dayFrac;
          if (typeof fr === 'number') {
            var elev = fr < 0.5 ? Math.sin(fr / 0.5 * Math.PI) : 0;
            day = Math.max(0, Math.min(1, elev / 0.22)); day = day * day * (3 - 2 * day);
          }
          V.set(camera.position.x + dx * 900, camera.position.y + dy * 900, camera.position.z + dz * 900).project(camera);
          var inFront = V.z < 1;
          sunUV.x = V.x * 0.5 + 0.5; sunUV.y = V.y * 0.5 + 0.5;
          var edge = Math.max(Math.abs(V.x), Math.abs(V.y));
          vis = inFront ? day * Math.max(0, Math.min(1, (1.7 - edge) / 0.7)) : 0;
          var hiSun = Math.max(0, Math.min(1, (dy - 0.08) / 0.5)), s = GRADE.sunStrength;
          U.uSunCol.value.x = (1.0) * s; U.uSunCol.value.y = (0.42 + 0.4 * hiSun) * s; U.uSunCol.value.z = (0.14 + 0.45 * hiSun) * s;
        });
        U.uDay.value = day; U.uSunVis.value = vis;
        U.uRays.value = P.depthOK ? GRADE.rays : 0; U.uGlare.value = GRADE.glare; U.uSky.value = P.depthOK ? GRADE.sky : 0;
        U.uSkyTop.value.x = GRADE.skyTop[0]; U.uSkyTop.value.y = GRADE.skyTop[1]; U.uSkyTop.value.z = GRADE.skyTop[2];
        U.uSkyHor.value.x = GRADE.skyHor[0]; U.uSkyHor.value.y = GRADE.skyHor[1]; U.uSkyHor.value.z = GRADE.skyHor[2];
        /* the night is when the lights matter: more bloom, a lower threshold */
        U.uBloom.value = GRADE.bloom * (1 + (1 - day) * 1.4);
        P.brightMat.uniforms.uThresh.value = GRADE.bloomThresh * (0.5 + 0.5 * day); P.brightMat.uniforms.uKnee.value = GRADE.bloomKnee;
        S.day = day;

        r.setRenderTarget(P.rt);
        orig.call(this, scene, camera);
        /* bloom: bright pass at half size, two widening blurs at quarter size */
        if (GRADE.bloom > 0) {
          var B = P.blurMat.uniforms, hw = P.rtHalf.width, qw = P.rtQa.width, qh = P.rtQa.height;
          r.setRenderTarget(P.rtHalf); orig.call(this, P.brightScene, camera);
          B.tSrc.value = P.rtHalf.texture; B.uDir.value = { x: 1.5 / hw, y: 0 }; r.setRenderTarget(P.rtQb); orig.call(this, P.blurScene, camera);
          B.tSrc.value = P.rtQb.texture; B.uDir.value = { x: 0, y: 1.2 / qh }; r.setRenderTarget(P.rtQa); orig.call(this, P.blurScene, camera);
          B.tSrc.value = P.rtQa.texture; B.uDir.value = { x: 2.6 / qw, y: 0 }; r.setRenderTarget(P.rtQb); orig.call(this, P.blurScene, camera);
          B.tSrc.value = P.rtQb.texture; B.uDir.value = { x: 0, y: 2.6 / qh }; r.setRenderTarget(P.rtQa); orig.call(this, P.blurScene, camera);
        }
        /* depth of field: a softened copy of the scene at a third of the size */
        if (GRADE.dof > 0 && P.depthOK) {
          var D = P.blurMat.uniforms, dw = P.rtDa.width, dh = P.rtDa.height;
          r.setRenderTarget(P.rtDa); orig.call(this, P.dofScene, camera);
          D.tSrc.value = P.rtDa.texture; D.uDir.value = { x: 1.6 / dw, y: 0 }; r.setRenderTarget(P.rtDb); orig.call(this, P.blurScene, camera);
          D.tSrc.value = P.rtDb.texture; D.uDir.value = { x: 0, y: 1.6 / dh }; r.setRenderTarget(P.rtDa); orig.call(this, P.blurScene, camera);
        }
        U.uDof.value = P.depthOK ? GRADE.dof : 0; U.uDofRange.value = GRADE.dofRange; U.uDofScale.value = GRADE.dofScale;
        r.setRenderTarget(null);
        orig.call(this, P.scene, camera);
        failures = 0;
      } catch (err) {
        safe(function () { r.setRenderTarget(null); });
        S.lastError = String(err && (err.stack || err.message) || err).slice(0, 600);
        if (++failures > 3) {
          S.gradeFailed = true;
          try { console.warn('[tc_royal] the grade is switched off:', err && err.message); } catch (e) {}
        }
        return orig.call(this, scene, camera);
      }
    };
    r.render.__tcRoyal = true;
    log('the painter finishes every frame');
  }

  /* =======================================================================
   * v1.7 THE LIVING GROUND — smooth terrain, painted with grass, earth and rock
   * ======================================================================= */
  var TERRAIN = { paint: false, smooth: false, grass: 1.0, rock: 1.0, bump: 1.1 };   /* v1.8: the user prefers the original low-poly ground — not painted, not smoothed */
  var TU = { uRyGrass: { value: 1 }, uRyRock: { value: 1 }, uRyBump: { value: 0.45 } };
  var GLSL_RY_NOISE =
    'float ryH(vec2 p) { vec3 a = fract(p.xyx * vec3(.1031, .1030, .0973)); a += dot(a, a.yzx + 33.33); return fract((a.x + a.y) * a.z); }\n' +
    'float ryN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);\n' +
    '  return mix(mix(ryH(i), ryH(i + vec2(1.0, 0.0)), f.x), mix(ryH(i + vec2(0.0, 1.0)), ryH(i + vec2(1.0, 1.0)), f.x), f.y); }\n' +
    'float ryF(vec2 p) { return ryN(p) * .5 + ryN(p * 2.03 + 17.1) * .25 + ryN(p * 4.01 + 3.7) * .125 + ryN(p * 8.1 + 9.2) * .0625; }\n';
  var GLSL_RY_COLOR =
    '{\n' +
    '  vec2 wp = vRyWPos.xz;\n' +
    '  float slope = 1.0 - clamp(normalize(vRyN).y, 0.0, 1.0);\n' +
    '  float grassy = smoothstep(0.004, 0.05, diffuseColor.g - max(diffuseColor.r * 0.92, diffuseColor.b));\n' +
    /* meadows: broad sunny and lush patches, then a fine grain of blades */
    '  float patchv = ryF(wp * 0.07);\n' +
    '  float fine = ryN(wp * 2.6) * 0.6 + ryN(wp * 7.1 + 5.0) * 0.4;\n' +
    '  vec3 gtint = mix(vec3(0.78, 0.95, 0.86), vec3(1.10, 1.07, 0.74), smoothstep(0.32, 0.72, patchv));\n' +
    '  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * gtint * (0.86 + 0.28 * fine), grassy * uRyGrass);\n' +
    /* rock: steep ground turns to layered grey-brown stone */
    '  float strata = ryN(vec2((wp.x + wp.y) * 0.12, vRyWPos.y * 2.4));\n' +
    '  vec3 rock = mix(vec3(0.15, 0.14, 0.12), vec3(0.32, 0.30, 0.27), strata) * (0.82 + 0.36 * ryN(wp * 1.9));\n' +
    '  float rk = smoothstep(0.40, 0.60, slope + (ryN(wp * 0.55) - 0.5) * 0.18) * uRyRock;\n' +
    '  diffuseColor.rgb = mix(diffuseColor.rgb, rock, rk);\n' +
    '}\n';
  var GLSL_RY_NORMAL =
    '{\n' +
    '  vec2 wp = vRyWPos.xz; float e = 0.12;\n' +
    '  float h0 = ryN(wp * 1.6) + 0.5 * ryN(wp * 4.3);\n' +
    '  float hx = ryN((wp + vec2(e, 0.0)) * 1.6) + 0.5 * ryN((wp + vec2(e, 0.0)) * 4.3);\n' +
    '  float hz = ryN((wp + vec2(0.0, e)) * 1.6) + 0.5 * ryN((wp + vec2(0.0, e)) * 4.3);\n' +
    '  vec3 nw = normalize(normalize(vRyN) + vec3(h0 - hx, 0.0, h0 - hz) * uRyBump);\n' +
    '  normal = normalize((viewMatrix * vec4(nw, 0.0)).xyz);\n' +
    '}\n';

  function hookTerrain(e) {
    var mat = safe(function () { return e.terrainRender && e.terrainRender.material; });
    if (!mat || mat.__tcRoyalT) return;
    /* wait for THE FINE GRAIN (tc_flair) to lay its grain first, so ours chains after it */
    if (!mat.__tcFlair && !(S.terrainWaitUntil && performance.now() > S.terrainWaitUntil)) {
      if (!S.terrainWaitUntil) S.terrainWaitUntil = performance.now() + 4000;
      return;
    }
    S.terrainWaitUntil = 0;
    var prev = mat.onBeforeCompile;
    mat.onBeforeCompile = function (sh) {
      if (typeof prev === 'function') prev.call(this, sh);
      if (sh.fragmentShader.indexOf('#include <roughnessmap_fragment>') < 0 || sh.fragmentShader.indexOf('#include <normal_fragment_maps>') < 0) return;
      sh.uniforms.uRyGrass = TU.uRyGrass; sh.uniforms.uRyRock = TU.uRyRock; sh.uniforms.uRyBump = TU.uRyBump;
      sh.vertexShader = 'varying vec3 vRyWPos;\nvarying vec3 vRyN;\n' + sh.vertexShader.replace('#include <project_vertex>',
        '#include <project_vertex>\n vRyWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\n vRyN = normalize(mat3(modelMatrix) * objectNormal);');
      sh.fragmentShader = GLSL_RY_NOISE + 'varying vec3 vRyWPos;\nvarying vec3 vRyN;\nuniform float uRyGrass;\nuniform float uRyRock;\nuniform float uRyBump;\n'
        + sh.fragmentShader
          .replace('#include <roughnessmap_fragment>', GLSL_RY_COLOR + '#include <roughnessmap_fragment>')
          .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + GLSL_RY_NORMAL);
    };
    if (TERRAIN.smooth) mat.flatShading = false;
    mat.__tcRoyalT = true;
    mat.needsUpdate = true;
    log('the ground is smoothed and painted');
  }

  /* ---- THE ROUND CANOPY: foliage normals point out from the crown's heart, so low-poly
   * trees and bushes shade as soft, leafy masses instead of flat facets ---- */
  function roundFoliage(scene) {
    var n = 0;
    scene.traverse(function (o) {
      if (!o.isInstancedMesh) return;
      var g = o.geometry;
      if (!g || g.__tcRoyalF) return;
      var p = g.attributes.position, c = g.attributes.color, nr = g.attributes.normal;
      if (!p || !c || !nr || p.count > 2000) { g.__tcRoyalF = true; return; }
      var i, gy0 = 1e9, gy1 = -1e9, ng = 0;
      function leafy(k) { return c.getY(k) > c.getX(k) && c.getY(k) > c.getZ(k); }
      for (i = 0; i < p.count; i++) if (leafy(i)) { ng++; if (p.getY(i) < gy0) gy0 = p.getY(i); if (p.getY(i) > gy1) gy1 = p.getY(i); }
      g.__tcRoyalF = true;
      if (ng < p.count * 0.3) return;
      var cy = (gy0 + gy1) / 2, h = Math.max(0.2, gy1 - gy0);
      for (i = 0; i < p.count; i++) {
        if (!leafy(i)) continue;
        var dx = p.getX(i), dy = (p.getY(i) - cy) / h * 1.2, dz = p.getZ(i), l = Math.hypot(dx, dy, dz) || 1;
        dx /= l; dy /= l; dz /= l;
        var fx = nr.getX(i) * 0.25 + dx * 0.75, fy = nr.getY(i) * 0.25 + dy * 0.75 + 0.18, fz = nr.getZ(i) * 0.25 + dz * 0.75;
        l = Math.hypot(fx, fy, fz) || 1;
        nr.setXYZ(i, fx / l, fy / l, fz / l);
      }
      nr.needsUpdate = true;
      if (o.material && o.material.flatShading) { o.material.flatShading = false; o.material.needsUpdate = true; }
      n++;
    });
    return n;
  }

  /* =======================================================================
   * BOOT — follow the engine across world loads
   * ======================================================================= */
  function tick() {
    var e = safe(function () { return window.__engine; });
    if (!e || !e.renderer || !e.scene) return;
    if (e !== S.engine) {
      S.engine = e;
      if (S.post && S.post.engine !== e) {
        safe(function () { S.post.rt.dispose(); S.post.mat.dispose(); });
        S.post = null;
      }
    }
    if (ON.grade) hookGrade(e);
    if (e.sky) hookLight(e.sky);
    var br = safe(function () { return e.gameplay && e.gameplay.buildingRender; });
    if (br && br !== S.br) { S.br = br; S.roofsWrapped = false; }
    if (br && !S.roofsWrapped) wrapRoofs(br);
    if (ON.ground) {
      TU.uRyGrass.value = TERRAIN.grass; TU.uRyRock.value = TERRAIN.rock; TU.uRyBump.value = TERRAIN.bump;
      if (TERRAIN.paint) safe(function () { hookTerrain(e); });
      if (!(S.foliageTick = (S.foliageTick || 0) + 1) || S.foliageTick % 4 === 1) safe(function () { roundFoliage(e.scene); });
    }
  }
  setInterval(function () { safe(tick); }, POLL_MS);
  safe(tick);

  window.__tcRoyal = {
    get version() { return VERSION; },
    get state() {
      return {
        roofs: ON.roofs, light: ON.light, grade: ON.grade && !S.gradeFailed,
        roofsDressed: S.roofs, lightHooked: S.lightHooked, postReady: !!S.post,
        lastError: S.lastError || null,
      };
    },
    grade: GRADE,
    light: LIGHT,
    haze: HAZE,
    terrain: TERRAIN,
    get _post() { return S.post; },
    get day() { return S.day == null ? 1 : S.day; },
    set: function (o) {
      o = o || {};
      ['roofs', 'light', 'grade', 'ground'].forEach(function (k) { if (k in o) ON[k] = !!o[k]; });
      safe(function () { localStorage.setItem(LS_KEY, JSON.stringify(ON)); });
      return this.state;
    },
  };
})();
